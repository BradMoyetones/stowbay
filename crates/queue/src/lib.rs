//! Transfers and deletions, one after another and a few at a time. What is left to do is on disk: a lost connection
//! or a closed app only delays it.

mod plan;
mod store;
mod worker;

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::Serialize;
use stowbay_engine::names::join;
use stowbay_engine::{Entry, Kind as EntryKind, Listing, Problem, Server, path_before_trash};
use stowbay_history::History;
use tokio::runtime::Handle;
use tokio::task::spawn_blocking;

pub use plan::conflicts;
use store::{Content, NewItem, NewTransfer, Store};
pub use store::{Existing, Kind, State};
use worker::Shared;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("the database failed: {0}")]
    Database(#[from] rusqlite::Error),
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

pub type Result<T> = std::result::Result<T, Error>;

/// A transfer as the person sees it.
#[derive(Clone, Debug, Serialize)]
pub struct Transfer {
    pub id: i64,
    pub site: i64,
    pub kind: Kind,
    /// The first of the things chosen, and how many they were.
    pub name: String,
    pub roots: u64,
    /// Where it arrives. When deleting, where it is.
    pub folder: String,
    pub state: State,
    /// Why it stopped or, if it is still in the queue, why it is waiting.
    pub problem: Option<Problem>,
    /// Files known so far: folders are opened along the way.
    pub files: u64,
    pub files_done: u64,
    pub files_skipped: u64,
    pub failed: u64,
    pub bytes: u64,
    pub bytes_done: u64,
    /// Seconds since 1970.
    pub finished: Option<i64>,
    pub active: Vec<Active>,
}

/// A file that is on its way right now.
#[derive(Clone, Debug, Serialize)]
pub struct Active {
    pub target: String,
    pub size: u64,
    pub done: u64,
}

/// A file of a backup, that goes back to its place.
pub struct Restored {
    pub source: PathBuf,
    pub target: String,
    /// The permissions it had.
    pub mode: Option<u32>,
}

/// Something chosen on the server.
pub struct Root {
    pub name: String,
    pub folder: bool,
    pub size: u64,
}

#[derive(Clone, Serialize)]
pub struct Report {
    pub transfers: Vec<Transfer>,
    /// Folders of the servers whose content changed since the last report.
    pub touched: HashSet<(i64, String)>,
}

pub struct Queue(Arc<Shared>);

impl Queue {
    /// What uploads replace goes to `history`. `servers` says how to connect to a site, or why it is not possible.
    /// `report` is called when something changes, a few times a second at most.
    pub fn open(
        path: &Path,
        runtime: Handle,
        history: Arc<History>,
        servers: impl Fn(i64) -> std::result::Result<Server, Problem> + Send + Sync + 'static,
        report: impl Fn(Report) + Send + Sync + 'static,
    ) -> Result<Self> {
        let shared = Arc::new(Shared::new(Store::open(path)?, runtime.clone(), history, Box::new(servers)));
        runtime.spawn(shared.clone().report(report));
        Ok(Self(shared))
    }

    /// Uploads files and folders of this computer to the folder `to`, that now has `listing`. Returns None if there
    /// was nothing to upload.
    pub async fn upload(
        &self,
        site: i64,
        server: &Server,
        paths: Vec<PathBuf>,
        to: &str,
        listing: Listing,
        existing: Existing,
    ) -> Result<Option<i64>> {
        let folder = to.to_string();
        let plan = spawn_blocking(move || plan::upload(paths, &folder, &listing, existing, true));
        let content = plan.await.map_err(std::io::Error::other)?;
        self.add(site, server, Kind::Upload, to, existing, content)
    }

    /// Uploads files to where they were, inside `folder`. What they replace goes to the history. Returns None if there
    /// are none.
    pub fn restore(&self, site: i64, server: &Server, folder: &str, files: Vec<Restored>) -> Result<Option<i64>> {
        let item = |file: Restored| {
            let size = std::fs::metadata(&file.source)?.len();
            let source = file.source.into_os_string().into_string();
            let source = source.map_err(|_| std::io::Error::from(std::io::ErrorKind::InvalidFilename))?;
            Ok(NewItem { source, target: file.target, size, mode: file.mode, ..NewItem::default() })
        };
        let items = files.into_iter().map(item).collect::<std::io::Result<_>>()?;
        self.add(site, server, Kind::Upload, folder, Existing::Replace, Content { items, skipped: 0 })
    }

    /// Whether something that is still to be uploaded, or that failed and can be tried again, is in this folder of this
    /// computer.
    pub fn needs(&self, folder: &Path) -> Result<bool> {
        Ok(self.0.lock().store.has_source_in(&format!("{}{}", folder.display(), std::path::MAIN_SEPARATOR))?)
    }

    /// Downloads things from the folder `from` to one of this computer.
    pub fn download(&self, site: i64, server: &Server, from: &str, roots: &[Root], to: &Path) -> Result<Option<i64>> {
        let entry = |root: &Root| Entry {
            name: root.name.clone(),
            kind: if root.folder { EntryKind::Folder } else { EntryKind::File },
            size: root.size,
            modified: std::time::SystemTime::UNIX_EPOCH,
            permissions: None,
        };
        if to.to_str().is_none() {
            return Err(std::io::Error::from(std::io::ErrorKind::InvalidFilename).into());
        }
        let content = plan::download(&roots.iter().map(entry).collect::<Vec<_>>(), from, to)?;
        // Made now, so that another download of the same thing sees that the name is taken.
        for item in content.items.iter().filter(|item| item.folder) {
            std::fs::create_dir(&item.target)?;
        }
        self.add(site, server, Kind::Download, &to.to_string_lossy(), Existing::KeepBoth, content)
    }

    /// Deletes for good things of the folder `folder`, with everything inside.
    pub fn delete(&self, site: i64, server: &Server, folder: &str, names: &[String]) -> Result<Option<i64>> {
        let item = |name: &String| NewItem { target: join(folder, name), ..NewItem::default() };
        let content = Content { items: names.iter().map(item).collect(), skipped: 0 };
        self.add(site, server, Kind::Delete, folder, Existing::Replace, content)
    }

    fn add(
        &self,
        site: i64,
        server: &Server,
        kind: Kind,
        folder: &str,
        existing: Existing,
        content: Content,
    ) -> Result<Option<i64>> {
        let Some(first) = content.items.first() else { return Ok(None) };
        let path = if first.target.is_empty() { &first.source } else { &first.target };
        let last = |path: &str| path.rsplit(['/', std::path::MAIN_SEPARATOR]).next().unwrap_or(path).to_string();
        let name = last(path);
        // What was in the trash is known by the name it had.
        let name = &path_before_trash(&name).map_or(name, |path| last(&path));
        let server = server.address();
        let new = NewTransfer { site, server: &server, kind, name, roots: content.items.len(), folder, existing };
        let id = self.0.change(Some(site), |store| store.add(&new, &content))?;
        Ok(Some(id))
    }

    /// The oldest first.
    pub fn transfers(&self) -> Result<Vec<Transfer>> {
        Ok(self.0.transfers()?)
    }

    /// What failed and why, up to `most`.
    pub fn failures(&self, id: i64, most: usize) -> Result<Vec<(String, Problem)>> {
        Ok(self.0.lock().store.failures(id, most)?)
    }

    /// One, or all of them.
    pub fn pause(&self, id: Option<i64>) -> Result<()> {
        self.0.change(None, |store| store.pause(id))?;
        self.0.interrupt(|transfer, _| id.is_none_or(|id| id == transfer));
        Ok(())
    }

    /// One, or all of them.
    pub fn resume(&self, id: Option<i64>) -> Result<()> {
        self.0.go();
        Ok(self.0.change(None, |store| store.resume(id))?)
    }

    /// Tries again what failed.
    pub fn retry(&self, id: i64) -> Result<()> {
        self.0.go();
        Ok(self.0.change(None, |store| store.retry(id))?)
    }

    /// Takes a transfer out of the list, finished or not, and cleans what it left halfway.
    pub fn remove(&self, id: i64) -> Result<()> {
        self.0.change(None, |store| store.cancel(id))?;
        self.0.interrupt(|transfer, _| transfer == id);
        Ok(())
    }

    /// The site was deleted.
    pub fn forget(&self, site: i64) -> Result<()> {
        self.0.change(None, |store| store.forget(site))?;
        self.0.interrupt(|_, of| of == site);
        Ok(())
    }

    /// The person just connected to the site: what was waiting for that can go on.
    pub fn connected(&self, site: i64) -> Result<()> {
        Ok(self.0.change(Some(site), |_| Ok(()))?)
    }
}
