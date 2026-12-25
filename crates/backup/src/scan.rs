//! Looks at what there is on the server, folder by folder.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::SystemTime;

use stowbay_engine::names::{is_ours, join, split};
use stowbay_engine::{Connection, Entry, Error, Listing, Problem};

use crate::compare::{Scan, Seen};
use crate::pool::{Failure, Halt, Line, Task, work};
use crate::progress::Meter;
use crate::skip::{Fate, fate, last_dump};
use crate::store::{Kind, LeftOut};

/// Things that are looked for one by one when a folder says that it is empty.
const WITNESSES: usize = 3;

/// Of each folder, some of the things that a copy found there.
pub type Witnesses = HashMap<String, Vec<String>>;

pub fn witnesses<'a>(paths: impl Iterator<Item = &'a str>) -> Witnesses {
    let mut found = Witnesses::new();
    for path in paths {
        let some = found.entry(split(path).0.to_string()).or_default();
        if some.len() < WITNESSES {
            some.push(path.to_string());
        }
    }
    found
}

pub struct Folder {
    path: String,
    /// Another tool leaves its copies here: only its last database is of interest.
    only_dump: bool,
}

struct Look {
    witnesses: Witnesses,
    /// Also what the folders have inside.
    deep: bool,
    meter: Arc<Meter>,
    found: Mutex<(Scan, Vec<LeftOut>)>,
}

/// Lists a folder and, if it is `deep`, all that there is inside. Returns also what is left out.
pub async fn scan(
    line: Arc<Line>,
    folder: &str,
    deep: bool,
    witnesses: Witnesses,
    meter: Arc<Meter>,
) -> Result<(Scan, Vec<LeftOut>), Halt> {
    let look = Arc::new(Look { witnesses, deep, meter, found: Mutex::default() });
    let root = Folder { path: folder.into(), only_dump: matches!(fate(folder, true), Fate::LastDump(_)) };
    work(look.clone(), line, vec![root]).await?;
    let found = std::mem::take(&mut *look.found());
    Ok(found)
}

/// Whether a folder that could not be listed is there. The ones above know it.
pub async fn is_there(line: &Arc<Line>, folder: &str) -> Result<bool, Halt> {
    let mut folder = folder;
    while folder.len() > 1 {
        let above = split(folder).0;
        let (found, _) = scan(line.clone(), above, false, Witnesses::new(), Arc::default()).await?;
        if found.seen.contains_key(folder) {
            return Ok(true);
        }
        if found.whole.contains(above) {
            return Ok(false);
        }
        folder = above;
    }
    Ok(true)
}

impl Look {
    fn found(&self) -> MutexGuard<'_, (Scan, Vec<LeftOut>)> {
        self.found.lock().unwrap_or_else(|e| e.into_inner())
    }
}

impl Task for Look {
    type Job = Folder;
    type Found = Listing;

    async fn fetch(&self, connection: &mut Connection, folder: &Folder) -> Result<Listing, Failure> {
        let listing = connection.list(&folder.path).await?;
        let Some(witnesses) = self.witnesses.get(&folder.path).filter(|_| listing.entries.is_empty()) else {
            return Ok(listing);
        };
        // There were things here. Some servers answer with an empty list to those that may not read the folder.
        let again = connection.list(&folder.path).await?;
        if again.entries.is_empty() {
            for path in witnesses {
                if connection.exists(path).await? {
                    return Err(Failure::One(Error::Unlisted));
                }
            }
        }
        Ok(again)
    }

    async fn settle(self: Arc<Self>, folder: &Folder, listing: Listing) -> Result<Vec<Folder>, Failure> {
        let mut inside = Vec::new();
        let mut files = 0;
        let mut found = self.found();
        let (scan, left_out) = &mut *found;
        if listing.truncated || listing.unreadable > 0 {
            scan.partial.insert(folder.path.clone());
            let problem = Problem::new("incompleteList");
            left_out.push(LeftOut { path: folder.path.clone(), problem, chosen: false });
        } else {
            scan.whole.insert(folder.path.clone());
        }
        let entries = if folder.only_dump { last_dump(listing.entries) } else { listing.entries };
        for entry in entries.into_iter().filter(|entry| !is_ours(&entry.name)) {
            let path = join(&folder.path, &entry.name);
            let seen = Seen::from(entry);
            let fate = fate(&path, seen.kind == Kind::Folder);
            if let (Fate::Skip(reason) | Fate::LastDump(reason), true) = (&fate, seen.kind != Kind::Link) {
                left_out.push(LeftOut { path: path.clone(), problem: Problem::new(reason), chosen: true });
                if seen.kind == Kind::File {
                    continue;
                }
            }
            files += u64::from(seen.kind == Kind::File);
            if self.deep && seen.kind == Kind::Folder && !matches!(fate, Fate::Skip(_)) {
                inside.push(Folder { path: path.clone(), only_dump: matches!(fate, Fate::LastDump(_)) });
            }
            scan.seen.insert(path, seen);
        }
        drop(found);
        self.meter.change(|progress| progress.checked += files);
        Ok(inside)
    }

    fn fail(&self, folder: &Folder, problem: Problem) {
        let mut found = self.found();
        found.0.partial.insert(folder.path.clone());
        found.1.push(LeftOut { path: folder.path.clone(), problem, chosen: false });
    }
}

impl From<Entry> for Seen {
    fn from(entry: Entry) -> Self {
        let modified = entry.modified.duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_secs() as i64;
        let (kind, size, target) = match entry.kind {
            stowbay_engine::Kind::File => (Kind::File, entry.size, None),
            stowbay_engine::Kind::Folder => (Kind::Folder, 0, None),
            stowbay_engine::Kind::Link { target, .. } => (Kind::Link, 0, Some(target)),
        };
        Self { kind, size, modified, mode: entry.permissions, target }
    }
}
