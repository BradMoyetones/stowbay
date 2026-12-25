use std::future::Future;
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime};

use rustls::version::{TLS12, TLS13};
use rustls::{ClientConfig, SupportedProtocolVersion};
use suppaftp::Status;
use suppaftp::tokio::{AsyncRustlsConnector, AsyncRustlsFtpStream};
use suppaftp::types::FileType;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite};
use tokio_rustls::TlsConnector;

use crate::certificate::CertificateCheck;
use crate::encoding::NameEncoding;
use crate::listing::TimeOffset;
use crate::{Error, Fingerprint, Kind, Listing, Result};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(20);
/// How long the server may stay silent before the connection counts as lost.
const SILENCE: Duration = Duration::from_secs(15);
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

/// One session with a server. It does one thing at a time.
pub struct Connection {
    ftp: AsyncRustlsFtpStream,
    /// Found out with the first recent file.
    time_offset: Option<TimeOffset>,
    /// How long the last short command took.
    latency: Duration,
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
            Error::Refused(reason) => Error::Login(reason),
            other => other,
        })?;
        ftp.transfer_type(FileType::Binary).await?;
        Ok(Self { ftp, time_offset: None, latency: Duration::ZERO })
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
        let mut listing = Listing::parse(&lines);
        listing.shift(self.time_offset(&listing).await?);
        self.follow_links(path, &mut listing).await?;
        Ok(listing)
    }

    async fn list_lines(&mut self, command: &str) -> Result<Vec<String>> {
        let ready = [Status::AboutToSend, Status::AlreadyOpen];
        let (_, mut data) = in_time(self.ftp.custom_data_command(command, &ready)).await?;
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
        let offset = match in_time(self.ftp.mdtm(&known.name)).await {
            Ok(real) => {
                let seconds = jiff::tz::Offset::UTC.to_timestamp(real).map_or(0, |time| time.as_second());
                TimeOffset::between(known.modified, SystemTime::UNIX_EPOCH + Duration::from_secs(seconds.max(0) as u64))
            }
            // It does not know the command: the hours stay as they come.
            Err(Error::Refused(_)) => TimeOffset::default(),
            Err(e) => return Err(e),
        };
        self.time_offset = Some(offset);
        Ok(offset)
    }

    /// A link does not say whether it leads to a folder: the only way to know is to try to enter.
    async fn follow_links(&mut self, path: &str, listing: &mut Listing) -> Result<()> {
        for entry in listing.entries.iter_mut().filter(|e| matches!(e.kind, Kind::Link { .. })).take(LINKS) {
            let entered = match in_time(self.ftp.cwd(join(path, &entry.name))).await {
                Ok(()) => true,
                Err(Error::Refused(_)) => false,
                Err(e) => return Err(e),
            };
            if let Kind::Link { to_folder, .. } = &mut entry.kind {
                *to_folder = entered;
            }
        }
        Ok(())
    }

    /// Returns the bytes received, once the server confirms it sent the whole file.
    pub async fn download(&mut self, path: &str, to: &mut (impl AsyncWrite + Unpin)) -> Result<u64> {
        let mut data = self.ftp.retr_as_stream(path).await?;
        let copied = tokio::io::copy(&mut data, to).await;
        // The reply is read even if copying failed: otherwise it would answer the next command.
        let confirmed = data.finish().await;
        let bytes = copied?;
        confirmed?;
        Ok(bytes)
    }

    /// Returns the bytes sent, once the server confirms it received them.
    pub async fn upload(&mut self, path: &str, from: &mut (impl AsyncRead + Unpin)) -> Result<u64> {
        let mut data = self.ftp.put_with_stream(path).await?;
        let copied = tokio::io::copy(from, &mut data).await;
        let confirmed = data.finish().await;
        let bytes = copied?;
        confirmed?;
        Ok(bytes)
    }

    pub async fn close(mut self) -> Result<()> {
        in_time(self.ftp.quit()).await
    }
}

async fn in_time<T>(command: impl Future<Output = suppaftp::FtpResult<T>>) -> Result<T> {
    Ok(tokio::time::timeout(SILENCE, command).await.map_err(|_| Error::Timeout)??)
}

fn join(folder: &str, name: &str) -> String {
    format!("{}/{name}", folder.trim_end_matches('/'))
}
