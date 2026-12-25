//! Files that arrive whole or do not arrive: they travel under a provisional name and only get their own at the end.

use std::collections::HashSet;
use std::io::SeekFrom;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use tokio::fs::{self, File, OpenOptions};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncSeekExt, AsyncWrite, AsyncWriteExt};
use tokio::task::spawn_blocking;
use tokio::time::timeout;

use crate::connection::{Connection, SILENCE, in_time, known};
use crate::names::{beside, free_name, join, split};
use crate::{Error, Result};

/// Ends the name of a file on this computer while it is being downloaded, before the number of the download.
const LOCAL_PART: &str = ".stowbay-part";
const CHUNK: usize = 64 * 1024;

/// Where a file waits on the server until it is complete.
pub fn remote_part(path: &str) -> String {
    beside(path, "part")
}

/// Where a file waits on this computer until it is complete. Each download has its own: on Windows, `Foto.jpg` and
/// `foto.jpg` would be written to the same one.
pub fn local_part(path: &Path, download: i64) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(format!("{LOCAL_PART}{download}"));
    path.with_file_name(name)
}

/// Where the file that is going to be replaced waits, on servers that do not rename over it.
fn aside(path: &str) -> String {
    beside(path, "old")
}

impl Connection {
    /// Uploads a file that is going to be `to`: until it is given its place, it waits next to it. `permissions` are those
    /// of the file it replaces, that would be lost. With `resume`, what an earlier attempt left on the server is used, if
    /// the server allows it; only for the same content.
    pub async fn upload(
        &mut self,
        from: &Path,
        to: &str,
        permissions: Option<u32>,
        resume: bool,
        done: &AtomicU64,
    ) -> Result<()> {
        let mut file = File::open(from).await?;
        let before = file.metadata().await?;
        let size = before.len();
        let part = remote_part(to);
        let mut start = 0;
        if resume {
            start = self.size(&part).await?.filter(|&sent| sent <= size).unwrap_or(0);
        }
        done.store(start, Ordering::Relaxed);
        // Complete already: the connection broke just before giving it its name.
        if start < size || size == 0 {
            file.seek(SeekFrom::Start(start)).await?;
            match self.send(&mut file, &part, start, done).await {
                // The server does not let files be continued: ProFTPD, unless told otherwise.
                Err(Error::Refused(_)) if start > 0 => {
                    file.rewind().await?;
                    self.send(&mut file, &part, 0, done).await?;
                }
                result => result?,
            }
            if self.size(&part).await?.is_some_and(|received| received != done.load(Ordering::Relaxed)) {
                return Err(Error::Incomplete);
            }
            // Someone saved it meanwhile: what arrived may be half of each version.
            let after = fs::metadata(from).await?;
            if (after.len(), after.modified()?) != (size, before.modified()?) {
                return Err(Error::Incomplete);
            }
        }
        if let Some(permissions) = permissions {
            self.set_permissions(&part, permissions).await?;
        }
        Ok(())
    }

    /// Gives its name to a file that was uploaded. `replaces` lets it take the place of another one; otherwise, if
    /// something took the name meanwhile, it gets a free one.
    pub async fn place(&mut self, to: &str, replaces: bool) -> Result<()> {
        if replaces {
            // One that stepped aside in an earlier attempt. If this one just took the free name, it would stay there.
            self.recover(to).await?;
        }
        let part = remote_part(to);
        let (folder, name) = split(to);
        let (mut to, mut taken) = (to.to_string(), HashSet::new());
        while !replaces && self.size(&to).await?.is_some() {
            taken.insert(to);
            to = join(folder, &free_name(name, |name| taken.contains(&join(folder, name))));
        }
        self.replace(&part, &to).await
    }

    /// Cleans what an upload that will not go on left on the server.
    pub async fn discard(&mut self, to: &str) -> Result<()> {
        self.recover(to).await?;
        known(self.delete_file(&remote_part(to)).await).map(drop)
    }

    /// Puts back a file that had stepped aside, if what was going to take its place did not. Returns whether it did.
    pub(crate) async fn recover(&mut self, to: &str) -> Result<bool> {
        Ok(self.size(to).await?.is_none() && known(self.rename(&aside(to), to).await)?.is_some())
    }

    /// Gives a file the name of another one, that disappears in the same instant.
    pub(crate) async fn replace(&mut self, from: &str, to: &str) -> Result<()> {
        let refused = match self.rename(from, to).await {
            Err(Error::Refused(reason)) => reason,
            result => return result,
        };
        if self.size(to).await?.is_none() {
            return Err(Error::Refused(refused));
        }
        // Some servers, such as IIS, do not rename over a file. The old one steps aside and is only deleted once the
        // new one is in its place.
        let aside = aside(to);
        // From an earlier attempt, that did put the new one in its place.
        known(self.delete_file(&aside).await)?;
        self.rename(to, &aside).await?;
        if let Err(e) = self.rename(from, to).await {
            self.rename(&aside, to).await?;
            return Err(e);
        }
        self.delete_file(&aside).await
    }

    /// Sends everything left in `from`. `start` is what the server already has; 0 empties the file first.
    pub async fn send(
        &mut self,
        from: &mut (impl AsyncRead + Unpin),
        to: &str,
        start: u64,
        done: &AtomicU64,
    ) -> Result<()> {
        done.store(start, Ordering::Relaxed);
        let mut data = if start > 0 {
            in_time(self.ftp.append_with_stream(to)).await?
        } else {
            in_time(self.ftp.put_with_stream(to)).await?
        };
        let copied = copy(from, &mut data, done, Error::Io, lost).await;
        // The reply is read even if copying failed: otherwise it would answer the next command.
        let confirmed = in_time(data.finish()).await;
        copied?;
        confirmed
    }

    /// Downloads a file and returns where it is: `to`, or a free name next to it if something took that one meanwhile.
    /// Until it is complete it is in `part`. `expected` is the size the server announced. With `resume`, continues what
    /// an earlier attempt left there; only for the same content.
    pub async fn download(
        &mut self,
        from: &str,
        to: &Path,
        part: &Path,
        expected: u64,
        resume: bool,
        done: &AtomicU64,
    ) -> Result<PathBuf> {
        let mut file = OpenOptions::new().write(true).create(true).truncate(!resume).open(part).await?;
        let start = file.seek(SeekFrom::End(0)).await?;
        match self.receive(from, &mut file, start, done).await {
            Err(Error::Refused(_)) if start > 0 => {
                file.set_len(0).await?;
                file.rewind().await?;
                self.receive(from, &mut file, 0, done).await?;
            }
            result => result?,
        }
        file.sync_all().await?;
        drop(file);
        let received = done.load(Ordering::Relaxed);
        // Logs grow between the list and the download: what counts is the size it has now.
        if received != expected && self.size(from).await?.is_some_and(|size| size != received) {
            return Err(Error::Incomplete);
        }
        let (part, to) = (part.to_path_buf(), to.to_path_buf());
        // In one go, so that nothing takes the name between looking and renaming.
        let renamed = spawn_blocking(move || {
            let folder = to.parent().unwrap_or(Path::new(""));
            let name = to.file_name().unwrap_or_default().to_string_lossy();
            let to = folder.join(free_name(&name, |name| folder.join(name).exists()));
            std::fs::rename(part, &to).map(|()| to)
        });
        Ok(renamed.await.map_err(std::io::Error::other)??)
    }

    /// Writes to `to` the file from byte `start` on.
    pub async fn receive(
        &mut self,
        from: &str,
        to: &mut (impl AsyncWrite + Unpin),
        start: u64,
        done: &AtomicU64,
    ) -> Result<()> {
        done.store(start, Ordering::Relaxed);
        self.ftp.resume_transfer(start as usize).await?;
        let mut data = in_time(self.ftp.retr_as_stream(from)).await?;
        let copied = copy(&mut data, to, done, lost, Error::Io).await;
        let confirmed = in_time(data.finish()).await;
        copied?;
        confirmed
    }
}

fn lost(e: std::io::Error) -> Error {
    Error::Connection(e.to_string())
}

/// Like `tokio::io::copy`, but it notices when the server goes silent and tells apart which side failed.
async fn copy(
    from: &mut (impl AsyncRead + Unpin),
    to: &mut (impl AsyncWrite + Unpin),
    done: &AtomicU64,
    reading: fn(std::io::Error) -> Error,
    writing: fn(std::io::Error) -> Error,
) -> Result<()> {
    let mut buffer = vec![0; CHUNK];
    loop {
        let read = timeout(SILENCE, from.read(&mut buffer)).await.map_err(|_| Error::Timeout)?.map_err(reading)?;
        if read == 0 {
            break;
        }
        timeout(SILENCE, to.write_all(&buffer[..read])).await.map_err(|_| Error::Timeout)?.map_err(writing)?;
        done.fetch_add(read as u64, Ordering::Relaxed);
    }
    timeout(SILENCE, to.flush()).await.map_err(|_| Error::Timeout)?.map_err(writing)
}
