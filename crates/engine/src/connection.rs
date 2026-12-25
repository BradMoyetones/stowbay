use std::collections::HashSet;
use std::future::Future;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime};

use rustls::version::{TLS12, TLS13};
use rustls::{ClientConfig, SupportedProtocolVersion};
use suppaftp::tokio::{AsyncRustlsConnector, AsyncRustlsFtpStream, AsyncRustlsStream, TransferStream};
use suppaftp::types::FileType;
use suppaftp::{FtpError, FtpResult, Status};
use tokio::io::AsyncReadExt;
use tokio_rustls::TlsConnector;

use crate::certificate::CertificateCheck;
use crate::encoding::NameEncoding;
use crate::listing::TimeOffset;
use crate::names::{join, split};
use crate::{Entry, Error, Fingerprint, Kind, Listing, Result};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(20);
/// How long the server may stay silent before the connection counts as lost.
pub(crate) const SILENCE: Duration = Duration::from_secs(15);
/// Links of one folder that are followed to know where they lead.
const LINKS: usize = 30;

#[derive(Clone)]
pub struct Server {
    pub host: String,
    pub port: u16,
    pub user: String,
    pub password: String,
    /// False sends everything in the clear, password included. Only if the person asks for it.
    pub encrypted: bool,
    /// The certificate the person accepted for this server, when the system does not.
    pub trusted: Option<Fingerprint>,
}

impl Server {
    /// Tells apart one server from another, to never mix what belongs to each.
    pub fn address(&self) -> String {
        format!("{}@{}:{}", self.user, self.host, self.port)
    }
}

/// One session with a server. It does one thing at a time.
/// What needs another connection, for its data.
#[derive(Clone, Copy)]
pub(crate) enum Data<'a> {
    List(&'a str),
    Receive { path: &'a str, start: u64 },
    Send(&'a str),
    Append(&'a str),
}

pub struct Connection {
    pub(crate) ftp: AsyncRustlsFtpStream,
    /// Found out with the first recent file.
    time_offset: Option<TimeOffset>,
    /// How long the last short command took.
    latency: Duration,
    /// The trash is there, and closed to browsers.
    pub(crate) trash_ready: bool,
    /// Found out with the first list.
    shows_itself: Option<bool>,
}

impl Connection {
    pub async fn open(server: &Server) -> Result<Self> {
        let open = async {
            if !server.encrypted {
                return Self::log_in(Self::dial(server).await?, server).await;
            }
            // TLS 1.2 is the version where resuming sessions worked on every server tested. 1.3, only if it is refused.
            match Self::secure(server, &TLS12).await {
                Err(Error::Tls(_)) => Self::secure(server, &TLS13).await,
                result => result,
            }
        };
        tokio::time::timeout(CONNECT_TIMEOUT, open).await.unwrap_or(Err(Error::Timeout))
    }

    async fn dial(server: &Server) -> Result<AsyncRustlsFtpStream> {
        Ok(AsyncRustlsFtpStream::connect((server.host.as_str(), server.port)).await?)
    }

    async fn secure(server: &Server, version: &'static SupportedProtocolVersion) -> Result<Self> {
        #[expect(deprecated, reason = "it lacks post-quantum key exchange, which most FTP servers do not have either")]
        let provider = Arc::new(rustls::crypto::ring::default_provider());
        let check = Arc::new(CertificateCheck::new(provider.clone(), server.trusted)?);
        // Servers such as vsftpd and ProFTPD ask each data connection to resume the TLS session of its own control
        // connection, so every connection has its own configuration, and with it its own session store.
        let config = ClientConfig::builder_with_provider(provider)
            .with_protocol_versions(&[version])?
            .dangerous()
            .with_custom_certificate_verifier(check.clone())
            .with_no_client_auth();
        let connector = AsyncRustlsConnector::from(TlsConnector::from(Arc::new(config)));
        let ftp = Self::dial(server).await?.into_secure(connector, &server.host).await.map_err(|e| {
            match (check.rejected(), e.into()) {
                (Some(found), _) => Error::UntrustedCertificate(found),
                (None, Error::Refused(reason)) => Error::NoEncryption(reason),
                (None, other) => other,
            }
        })?;
        Self::log_in(ftp, server).await
    }

    async fn log_in(mut ftp: AsyncRustlsFtpStream, server: &Server) -> Result<Self> {
        // Data always goes to the server we are talking to, whatever address it announces.
        ftp.set_passive_nat_workaround(true);
        ftp.set_encoding(NameEncoding).await;
        ftp.login(&server.user, &server.password).await.map_err(|e| match e.into() {
            // ProFTPD says it with the same number as a wrong password.
            Error::Refused(reason) if says_too_many(&reason) => Error::TooMany(reason),
            Error::Refused(reason) => Error::Login(reason),
            other => other,
        })?;
        ftp.transfer_type(FileType::Binary).await?;
        Ok(Self { ftp, time_offset: None, latency: Duration::ZERO, trash_ready: false, shows_itself: None })
    }

    /// The folder the server puts us in.
    pub async fn home(&mut self) -> Result<String> {
        in_time(self.ftp.pwd()).await
    }

    pub fn latency(&self) -> Duration {
        self.latency
    }

    /// Whether it is still connected.
    pub(crate) async fn is_alive(&mut self) -> bool {
        matches!(tokio::time::timeout(Duration::from_secs(5), self.ftp.noop()).await, Ok(Ok(())))
    }

    pub async fn list(&mut self, path: &str) -> Result<Listing> {
        // Going into the folder first, instead of naming it in LIST, avoids servers taking `[`, `*` or a space as
        // part of the command.
        let started = Instant::now();
        in_time(self.ftp.cwd(path)).await?;
        self.latency = started.elapsed();

        // `-a` asks for the hidden files. There is always at least `.`: an empty answer is a server that took `-a`
        // for a name.
        let lines = match self.list_lines("LIST -a").await {
            Ok(lines) if !lines.is_empty() => lines,
            Ok(_) | Err(Error::Refused(_)) => self.list_lines("LIST").await?,
            Err(e) => return Err(e),
        };
        if lines.is_empty() {
            if self.shows_itself().await? {
                return Err(Error::Unlisted);
            }
            return Ok(Listing::default());
        }
        self.shows_itself.get_or_insert_with(|| Listing::shows_itself(&lines));
        let mut listing = Listing::parse(&lines);
        listing.shift(self.time_offset(&listing).await?);
        self.follow_links(path, &mut listing).await?;
        Ok(listing)
    }

    /// Whether the lists of this server name the folder itself, `.`. Then, one without lines is not of an empty folder:
    /// vsftpd and Pure-FTPd send it when they may not read it.
    async fn shows_itself(&mut self) -> Result<bool> {
        if self.shows_itself.is_none() {
            let lines = match known(in_time(self.ftp.cwd("/")).await)? {
                Some(()) => known(self.list_lines("LIST -a").await)?.unwrap_or_default(),
                None => Vec::new(),
            };
            self.shows_itself = Some(Listing::shows_itself(&lines));
        }
        Ok(self.shows_itself == Some(true))
    }

    /// Like `list`, to do something with these names. If they are links to files, their permissions are those of the
    /// file they lead to. If the server does not show everything, it is asked for them one by one.
    pub async fn list_for(&mut self, path: &str, names: &[&str]) -> Result<Listing> {
        let mut listing = match self.list(path).await {
            // As in the folders where anyone leaves files and nobody sees the others.
            Err(Error::Unlisted) => Listing { truncated: true, ..Listing::default() },
            listing => listing?,
        };
        for entry in &mut listing.entries {
            if let Kind::Link { target, to_folder: false } = &entry.kind
                && names.contains(&entry.name.as_str())
            {
                let target = if target.starts_with('/') { target.clone() } else { join(path, target) };
                let found = self.find(&target).await?.filter(|found| found.kind == Kind::File);
                entry.permissions = found.and_then(|found| found.permissions);
            }
        }
        if !listing.truncated && listing.unreadable == 0 {
            return Ok(listing);
        }
        let known: HashSet<_> = listing.entries.iter().map(|entry| entry.name.clone()).collect();
        for &name in names.iter().filter(|&&name| !known.contains(name)) {
            let path = join(path, name);
            let (kind, size) = match self.size(&path).await? {
                Some(size) => (Kind::File, size),
                None if self.enter(&path).await? => (Kind::Folder, 0),
                None => continue,
            };
            let modified = SystemTime::UNIX_EPOCH;
            listing.entries.push(Entry { name: name.into(), kind, size, modified, permissions: None });
        }
        Ok(listing)
    }

    /// What the folder it is in says about something.
    async fn find(&mut self, path: &str) -> Result<Option<Entry>> {
        let (folder, name) = split(path);
        let listing = known(self.list(folder).await)?.unwrap_or_default();
        Ok(listing.entries.into_iter().find(|entry| entry.name == name))
    }

    /// ProFTPD can give two sessions the same port at the same time, and then it tells one of them that it cannot (425).
    /// Nothing has been sent yet: asking again is enough.
    pub(crate) async fn open_data(&mut self, what: Data<'_>) -> Result<TransferStream<AsyncRustlsStream>> {
        let mut more = 0..2;
        loop {
            let ask = async {
                match what {
                    Data::List(command) => {
                        let ready = [Status::AboutToSend, Status::AlreadyOpen];
                        self.ftp.custom_data_command(command, &ready).await.map(|(_, data)| data)
                    }
                    Data::Receive { path, start } => {
                        self.ftp.resume_transfer(start as usize).await?;
                        self.ftp.retr_as_stream(path).await
                    }
                    Data::Send(path) => self.ftp.put_with_stream(path).await,
                    Data::Append(path) => self.ftp.append_with_stream(path).await,
                }
            };
            match tokio::time::timeout(SILENCE, ask).await.map_err(|_| Error::Timeout)? {
                Err(FtpError::UnexpectedResponse(reply))
                    if reply.status == Status::CannotOpenDataConnection && more.next().is_some() => {}
                answer => return Ok(answer?),
            }
        }
    }

    async fn list_lines(&mut self, command: &str) -> Result<Vec<String>> {
        let mut data = self.open_data(Data::List(command)).await?;
        let mut bytes = Vec::new();
        // The limit is on the silence, not on the total: a huge folder over a slow line takes its time.
        let received = loop {
            match tokio::time::timeout(SILENCE, data.read_buf(&mut bytes)).await {
                Ok(Ok(0)) => break Ok(()),
                Ok(Ok(_)) => {}
                Ok(Err(e)) => break Err(Error::Connection(e.to_string())),
                Err(_) => return Err(Error::Timeout),
            }
        };
        let confirmed = in_time(data.finish()).await;
        received?;
        confirmed?;
        Ok(bytes
            .split(|&b| b == b'\n')
            .map(|line| line.strip_suffix(b"\r").unwrap_or(line))
            .filter(|line| !line.is_empty())
            .map(|line| suppaftp::Encoding::decode(&NameEncoding, line))
            .collect())
    }

    /// Lists carry hours without saying of which time zone. `MDTM` gives the real time of one file, and the
    /// difference is worth for all the others.
    async fn time_offset(&mut self, listing: &Listing) -> Result<TimeOffset> {
        if let Some(offset) = self.time_offset {
            return Ok(offset);
        }
        let Some(known) = listing.entries.iter().find(|e| e.kind == Kind::File && e.has_hour()) else {
            return Ok(TimeOffset::default());
        };
        // Without that command, the hours stay as they come.
        let real = self.modified(&known.name).await?;
        let offset = real.map_or_else(TimeOffset::default, |real| TimeOffset::between(known.modified, real));
        self.time_offset = Some(offset);
        Ok(offset)
    }

    /// A link does not say whether it leads to a folder: the only way to know is to try to enter.
    async fn follow_links(&mut self, path: &str, listing: &mut Listing) -> Result<()> {
        for entry in listing.entries.iter_mut().filter(|e| matches!(e.kind, Kind::Link { .. })).take(LINKS) {
            let entered = self.enter(&join(path, &entry.name)).await?;
            if let Kind::Link { to_folder, .. } = &mut entry.kind {
                *to_folder = entered;
            }
        }
        Ok(())
    }

    /// Whether the folder exists and can be entered.
    pub async fn enter(&mut self, path: &str) -> Result<bool> {
        known(in_time(self.ftp.cwd(path)).await).map(|entered| entered.is_some())
    }

    /// None if there is no such file, or if the server does not say sizes.
    pub async fn size(&mut self, path: &str) -> Result<Option<u64>> {
        known(in_time(self.ftp.size(path)).await).map(|size| size.map(|size| size as u64))
    }

    pub async fn exists(&mut self, path: &str) -> Result<bool> {
        Ok(self.size(path).await?.is_some() || self.enter(path).await?)
    }

    /// What identifies the content of a file: if it has not changed, neither has the file. None if the server does
    /// not say it.
    pub async fn version(&mut self, path: &str) -> Result<Option<String>> {
        let Some(size) = self.size(path).await? else { return Ok(None) };
        Ok(self.modified(path).await?.map(|modified| format!("{size} {modified:?}")))
    }

    /// When it changed for the last time. None if there is no such file, or if the server does not say it.
    pub async fn modified(&mut self, path: &str) -> Result<Option<SystemTime>> {
        let modified = known(in_time(self.ftp.mdtm(path)).await)?;
        Ok(modified.map(|modified| {
            let seconds = jiff::tz::Offset::UTC.to_timestamp(modified).map_or(0, |time| time.as_second());
            SystemTime::UNIX_EPOCH + Duration::from_secs(seconds.max(0) as u64)
        }))
    }

    pub async fn make_folder(&mut self, path: &str) -> Result<()> {
        in_time(self.ftp.mkdir(path)).await
    }

    /// Makes the folder and those above it, if they are missing.
    pub async fn make_all_folders(&mut self, path: &str) -> Result<()> {
        let mut missing = Vec::new();
        let mut folder = path;
        while folder.len() > 1 && !self.enter(folder).await? {
            missing.push(folder);
            folder = split(folder).0;
        }
        for folder in missing.into_iter().rev() {
            match self.make_folder(folder).await {
                // Another connection of ours may have just made it.
                Err(Error::Refused(_)) if self.enter(folder).await? => {}
                result => result?,
            }
        }
        Ok(())
    }

    /// Careful: it deletes what already has the name `to`.
    pub async fn rename(&mut self, from: &str, to: &str) -> Result<()> {
        in_time(self.ftp.rename(from, to)).await
    }

    /// Also for links: it deletes the link, never where it leads.
    pub async fn delete_file(&mut self, path: &str) -> Result<()> {
        in_time(self.ftp.rm(path)).await
    }

    /// Only empty ones.
    pub async fn delete_folder(&mut self, path: &str) -> Result<()> {
        in_time(self.ftp.rmdir(path)).await
    }

    /// Deletes a folder with everything inside, or a file, and counts it in `deleted`. If it stops halfway, calling it
    /// again goes on with what is left.
    pub async fn delete_all(&mut self, path: &str, deleted: &AtomicU64) -> Result<()> {
        let mut folders = Vec::new();
        self.delete_or_open(path, &mut folders, deleted).await?;
        // It may be a link that the server does not let delete: going in would empty the folder it leads to.
        if !folders.is_empty() && self.find(path).await?.is_none_or(|entry| entry.kind != Kind::Folder) {
            return Err(about(path, Error::Refused("it is not a folder".into())));
        }
        while let Some(folder) = folders.last().cloned() {
            let (open, before) = (folders.len(), deleted.load(Ordering::Relaxed));
            let listing = match self.list(&folder).await {
                // If there is something inside, it will not let it be deleted.
                Err(Error::Unlisted) => Listing::default(),
                listing => listing?,
            };
            for entry in listing.entries {
                let path = join(&folder, &entry.name);
                if entry.kind == Kind::Folder {
                    self.delete_or_open(&path, &mut folders, deleted).await?;
                } else {
                    self.delete_file(&path).await.map_err(|e| about(&path, e))?;
                    deleted.fetch_add(1, Ordering::Relaxed);
                }
            }
            if folders.len() > open {
                continue;
            }
            // Some servers do not delete the folder one is in.
            self.enter(split(&folder).0).await?;
            match self.delete_folder(&folder).await {
                Ok(()) => {
                    deleted.fetch_add(1, Ordering::Relaxed);
                    folders.pop();
                }
                // The list was cut: there are more files.
                Err(Error::Refused(_)) if deleted.load(Ordering::Relaxed) > before => {}
                Err(e) => return Err(about(&folder, e)),
            }
        }
        Ok(())
    }

    /// Some servers show a link to a folder as if it were the folder, and going in would delete what is on the other
    /// side. Deleting it as a file removes the link, and is refused if it is really a folder.
    async fn delete_or_open(&mut self, path: &str, folders: &mut Vec<String>, deleted: &AtomicU64) -> Result<()> {
        let refused = match self.delete_file(path).await {
            Ok(()) => {
                deleted.fetch_add(1, Ordering::Relaxed);
                return Ok(());
            }
            Err(Error::Refused(reason)) => reason,
            Err(e) => return Err(e),
        };
        if !self.enter(path).await? {
            return Err(about(path, Error::Refused(refused)));
        }
        folders.push(path.to_string());
        Ok(())
    }

    /// Servers without permissions are left as they are.
    pub async fn set_permissions(&mut self, path: &str, mode: u32) -> Result<()> {
        known(in_time(self.ftp.site(format!("CHMOD {mode:o} {path}"))).await).map(drop)
    }

    pub async fn close(mut self) -> Result<()> {
        in_time(self.ftp.quit()).await
    }
}

fn says_too_many(reply: &str) -> bool {
    let reply = reply.to_ascii_lowercase();
    ["too many", "maximum number", "maximum login", "maximum client"].iter().any(|text| reply.contains(text))
}

/// Among many files, the server's reply does not say which one it is about.
fn about(path: &str, error: Error) -> Error {
    match error {
        Error::Refused(reason) => Error::Refused(format!("{path}: {reason}")),
        other => other,
    }
}

/// A refusal as an answer: there is no such thing.
pub(crate) fn known<T>(result: Result<T>) -> Result<Option<T>> {
    match result {
        Err(Error::Refused(_) | Error::Unlisted) => Ok(None),
        result => result.map(Some),
    }
}

pub(crate) async fn in_time<T>(command: impl Future<Output = FtpResult<T>>) -> Result<T> {
    Ok(tokio::time::timeout(SILENCE, command).await.map_err(|_| Error::Timeout)??)
}
