//! Small files that are read and written whole, in one go.

use std::sync::atomic::AtomicU64;
use std::time::SystemTime;

use crate::connection::{Connection, known};
use crate::names::{beside, join, split};
use crate::{Entry, Error, Kind, Result};

/// Links in a row that are followed.
const HOPS: usize = 8;

/// A file as it is on the server.
pub struct Fetched {
    /// Its own, after following links.
    pub path: String,
    /// None if the server does not say it.
    pub modified: Option<SystemTime>,
    pub permissions: Option<u32>,
    /// None if it is bigger than what was asked for.
    pub content: Option<Vec<u8>>,
}

/// What can be known of a file without reading it: enough to suspect that it is another one.
#[derive(Clone, Copy, Debug, Default)]
pub struct Look {
    /// None if it is not there.
    pub size: Option<u64>,
    /// None if the server does not say it.
    pub modified: Option<SystemTime>,
}

impl Look {
    pub fn differs(&self, other: &Self) -> bool {
        (self.size, self.modified) != (other.size, other.modified)
    }
}

impl Fetched {
    pub fn look(&self) -> Look {
        Look { size: self.content.as_ref().map(|content| content.len() as u64), modified: self.modified }
    }
}

impl Connection {
    /// A file with its content, if it is not bigger than `limit`. None if it is not there.
    pub async fn fetch(&mut self, path: &str, limit: u64) -> Result<Option<Fetched>> {
        let found = match self.locate(path).await? {
            // The line broke while it was being replaced.
            None if self.recover(path).await? => self.locate(path).await?,
            found => found,
        };
        let Some((path, entry)) = found else { return Ok(None) };
        if entry.kind == Kind::Folder {
            return Err(Error::Refused(format!("{path}: it is a folder")));
        }
        // Before reading it, so that a change in between is noticed the next time.
        let modified = self.modified(&path).await?;
        let content = if entry.size > limit { None } else { Some(self.read(&path).await?) };
        Ok(Some(Fetched { path, modified, permissions: entry.permissions, content }))
    }

    pub async fn look(&mut self, path: &str) -> Result<Look> {
        let size = self.size(path).await?;
        let modified = if size.is_some() { self.modified(path).await? } else { None };
        Ok(Look { size, modified })
    }

    pub async fn read(&mut self, path: &str) -> Result<Vec<u8>> {
        let mut content = Vec::new();
        self.receive(path, &mut content, 0, &AtomicU64::new(0)).await?;
        Ok(content)
    }

    /// Where a file really is, and what its folder says about it. Writing to a link would leave a file in its place.
    async fn locate(&mut self, path: &str) -> Result<Option<(String, Entry)>> {
        let mut path = path.to_string();
        for _ in 0..HOPS {
            let (folder, name) = split(&path);
            let listing = known(self.list_for(folder, &[name]).await)?.unwrap_or_default();
            let Some(entry) = listing.entries.into_iter().find(|entry| entry.name == name) else { return Ok(None) };
            let Kind::Link { target, .. } = &entry.kind else { return Ok(Some((path, entry))) };
            path = if target.starts_with('/') { target.clone() } else { join(folder, target) };
        }
        Ok(None)
    }

    /// Gives a file this content, all at once: until everything has arrived, the one before stays in its place.
    /// `permissions` are those it had, that would be lost. With `seen`, only if it still looks like that: otherwise it is
    /// not touched, and returns false.
    pub async fn put(
        &mut self,
        path: &str,
        content: &[u8],
        permissions: Option<u32>,
        seen: Option<Look>,
    ) -> Result<bool> {
        // Not the one of the uploads: one of the same file may be on its way.
        let part = beside(path, "edit");
        let result = self.put_through(&part, path, content, permissions, seen).await;
        if matches!(result, Ok(false) | Err(Error::Refused(_) | Error::Incomplete)) {
            let _ = self.delete_file(&part).await;
        }
        result
    }

    async fn put_through(
        &mut self,
        part: &str,
        path: &str,
        content: &[u8],
        permissions: Option<u32>,
        seen: Option<Look>,
    ) -> Result<bool> {
        self.send(&mut &content[..], part, 0, &AtomicU64::new(0)).await?;
        if self.size(part).await?.is_some_and(|received| received != content.len() as u64) {
            return Err(Error::Incomplete);
        }
        if let Some(permissions) = permissions {
            self.set_permissions(part, permissions).await?;
        }
        // One that stepped aside in an earlier attempt.
        self.recover(path).await?;
        if let Some(seen) = seen
            && self.look(path).await?.differs(&seen)
        {
            return Ok(false);
        }
        self.replace(part, path).await?;
        Ok(true)
    }
}
