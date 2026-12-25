//! Brings back what a copy had. First it says what is going to change on the server, and only then it does it.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use stowbay_engine::names::split;

use crate::compare::{Clock, Scan, Seen};
use crate::disk::{RESTORING, is_intact, missing_is_fine, numbered};
use crate::store::{Kind, Version};
use crate::{Result, problem_about};

/// Names that are shown before restoring. The others are counted.
const SHOWN: usize = 200;

/// What to bring back.
#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Chosen {
    File {
        version: i64,
    },
    /// With everything that the copy had inside.
    Folder {
        run: i64,
        path: String,
    },
}

/// What restoring would do.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Preview {
    /// To say yes to this one.
    pub id: i64,
    /// Not on the server now.
    pub added: u64,
    /// There is another content on the server.
    pub replaced: u64,
    /// The same on both sides.
    pub same: u64,
    /// Files of the server that the copy did not have. They stay.
    pub others: u64,
    /// What there is on the server is too big to keep it before replacing it.
    pub unkept: u64,
    /// They are not on this computer as they were downloaded.
    pub lost: u64,
    /// FTP cannot make them.
    pub links: u64,
    pub bytes: u64,
    /// Some of the ones that change.
    pub paths: Vec<String>,
}

/// Something to upload.
#[derive(Clone, Debug, PartialEq)]
pub struct Restored {
    pub source: PathBuf,
    pub target: String,
    pub mode: Option<u32>,
}

/// Compares what a copy had with what there is on the server. `folder` is the one of the plan; `limit`, the size up to
/// which what is replaced is kept. Returns also the versions that have to be uploaded.
pub fn compare(wanted: Vec<Version>, scan: &Scan, folder: &Path, clock: Clock, limit: u64) -> (Preview, Vec<i64>) {
    let mut preview = Preview::default();
    let mut upload = Vec::new();
    for version in &wanted {
        match version.kind {
            Kind::File => {}
            Kind::Link => {
                preview.links += u64::from(!scan.seen.contains_key(&version.path));
                continue;
            }
            Kind::Folder => continue,
        }
        let there = scan.seen.get(&version.path);
        // If there was another one later, the one on the server is not this one, even if they have the same date.
        let is_same = |there: &Seen| {
            there.kind == Kind::File && there.size == version.size && clock.is_same(version.modified, there.modified)
        };
        if version.current && there.is_some_and(is_same) {
            preview.same += 1;
            continue;
        }
        if !is_intact(&folder.join(&version.place), version.size, version.modified) {
            preview.lost += 1;
            continue;
        }
        match there {
            Some(there) => {
                preview.replaced += 1;
                preview.unkept += u64::from(there.size > limit);
            }
            None => preview.added += 1,
        }
        preview.bytes += version.size;
        if preview.paths.len() < SHOWN {
            preview.paths.push(version.path.clone());
        }
        upload.push(version.id);
    }
    let known: HashSet<_> = wanted.iter().map(|version| version.path.as_str()).collect();
    let others = scan.seen.iter().filter(|(path, seen)| seen.kind == Kind::File && !known.contains(path.as_str()));
    preview.others = others.count() as u64;
    (preview, upload)
}

/// The folder where a restoration keeps what it is going to upload. A copy that runs meanwhile moves its files around.
pub fn waiting_room(folder: &Path, id: i64) -> PathBuf {
    folder.join(RESTORING).join(id.to_string())
}

/// Sets a version apart to be uploaded. It is a copy: with a second name for the same file, what the person writes in it
/// meanwhile would be uploaded.
pub fn set_apart(folder: &Path, version: &Version, to: &Path) -> Result<()> {
    let from = folder.join(&version.place);
    let is_whole = || is_intact(&from, version.size, version.modified);
    if is_whole() {
        std::fs::copy(&from, to)?;
    }
    // Again: they may have been writing in it while it was copied.
    if is_whole() { Ok(()) } else { problem_about("noVersion", &version.path) }
}

/// Deletes what was set apart for restorations that already ended.
pub fn clean(folder: &Path, in_use: impl Fn(&Path) -> bool) -> std::io::Result<()> {
    for room in numbered(&folder.join(RESTORING))? {
        if !in_use(&room) {
            missing_is_fine(std::fs::remove_dir_all(room))?;
        }
    }
    Ok(())
}

/// The folder to look at, and whether what it has inside matters too.
pub fn where_to_look(chosen: &Chosen, wanted: &[Version]) -> Option<(String, bool)> {
    match chosen {
        Chosen::File { .. } => Some((split(&wanted.first()?.path).0.to_string(), false)),
        Chosen::Folder { path, .. } => Some((path.clone(), true)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn says_what_would_change() {
        let folder = std::env::temp_dir().join(format!("stowbay-restore-{}", std::process::id()));
        std::fs::create_dir_all(folder.join("current")).unwrap();
        let old = 1_700_000_000;
        let version = |id, path: &str, kind, current| {
            let place = format!("current/{id}");
            if kind == Kind::File {
                std::fs::write(folder.join(&place), "12345").unwrap();
                crate::disk::date(&folder.join(&place), old).unwrap();
            }
            Version { id, path: path.into(), kind, size: 5, modified: old, mode: None, place, current }
        };
        let seen = |kind, size| Seen { kind, size, modified: old, mode: None, target: None };
        let wanted = vec![
            version(1, "/web", Kind::Folder, true),
            version(2, "/web/same", Kind::File, true),
            version(3, "/web/later-one-with-the-same-date", Kind::File, false),
            version(4, "/web/big", Kind::File, true),
            version(5, "/web/deleted", Kind::File, true),
            version(6, "/web/broken", Kind::File, true),
            version(7, "/web/www", Kind::Link, true),
        ];
        std::fs::write(folder.join("current/6"), "1234").unwrap();
        let mut scan = Scan::default();
        for (path, kind, size) in [
            ("/web/same", Kind::File, 5),
            ("/web/later-one-with-the-same-date", Kind::File, 5),
            ("/web/big", Kind::File, 900),
            ("/web/new", Kind::File, 5),
            ("/web/new-folder", Kind::Folder, 0),
        ] {
            scan.seen.insert(path.into(), seen(kind, size));
        }
        let clock = Clock { now: old + 1000, last: 0 };
        let (preview, upload) = compare(wanted, &scan, &folder, clock, 100);
        assert_eq!(upload, [3, 4, 5]);
        let expected = Preview {
            id: 0,
            added: 1,
            replaced: 2,
            same: 1,
            others: 1,
            unkept: 1,
            lost: 1,
            links: 1,
            bytes: 15,
            paths: ["/web/later-one-with-the-same-date", "/web/big", "/web/deleted"].map(String::from).into(),
        };
        assert_eq!(preview, expected);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
