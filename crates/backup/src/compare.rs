//! Decides what changed on the server since the last copy. What could not be looked at has not changed.

use std::collections::{HashMap, HashSet};

use stowbay_engine::names::{free_name, local_name, split};

use crate::store::{Kind, Known};

const MINUTE: i64 = 60;
const HOUR: i64 = 60 * MINUTE;
const DAY: i64 = 24 * HOUR;

/// Something that is on the server now.
#[derive(Clone, Debug, PartialEq)]
pub struct Seen {
    pub kind: Kind,
    pub size: u64,
    /// Seconds since 1970.
    pub modified: i64,
    pub mode: Option<u32>,
    /// Where a link leads.
    pub target: Option<String>,
}

/// All that was seen, by path.
#[derive(Default)]
pub struct Scan {
    pub seen: HashMap<String, Seen>,
    /// Folders whose list is complete: what is not in it is not on the server.
    pub whole: HashSet<String>,
    /// Folders that could not be listed, or not completely. Nothing can be said of what is missing there.
    pub partial: HashSet<String>,
}

impl Scan {
    /// Whether something that was in the last copy is no longer on the server. The closest folder that was looked at
    /// is the one that knows.
    pub fn is_gone(&self, path: &str) -> bool {
        let mut folder = split(path).0;
        loop {
            if self.partial.contains(folder) {
                return false;
            }
            if self.whole.contains(folder) {
                return true;
            }
            if folder.len() <= 1 {
                return false;
            }
            folder = split(folder).0;
        }
    }
}

/// When the last copies were made, to know how much to trust the dates.
#[derive(Clone, Copy)]
pub struct Clock {
    pub now: i64,
    /// When the last one that saw everything began. 0 if there is none.
    pub last: i64,
}

impl Clock {
    /// Whether two lists say the same date for a file that has not changed. They do not have the seconds.
    pub fn is_same(self, before: i64, listed: i64) -> bool {
        let apart = (before - listed).abs();
        if apart < MINUTE {
            return true;
        }
        // The rest is only for what was already still when the last copy looked at it.
        if before.max(listed) + DAY >= self.last {
            return false;
        }
        // Of files older than six months, lists only say the day.
        let only_day = listed + 170 * DAY < self.now && (listed - HOUR..listed + DAY + HOUR).contains(&before);
        // The other half of the year moves one hour when the clocks change.
        only_day || (apart - HOUR).abs() < MINUTE
    }
}

/// A file to download.
#[derive(Clone, Debug)]
pub struct Get {
    pub path: String,
    /// Inside `current`.
    pub local: String,
    pub seen: Seen,
    /// The one that is in the copy now.
    pub old: Option<Known>,
    /// It has not changed on the server, but what is on this computer is not what was downloaded.
    pub repair: bool,
}

#[derive(Default)]
pub struct Differences {
    pub get: Vec<Get>,
    /// Folders and links that are new: there is nothing to download.
    pub note: Vec<(String, String, Seen)>,
    /// Only their permissions changed.
    pub modes: Vec<(i64, Option<u32>)>,
    /// What another kind of thing with the same name replaces. It leaves the copy before anything arrives.
    pub replaced: Vec<Known>,
    /// Not on the server any more.
    pub gone: Vec<Known>,
}

/// `root` is the folder that is copied.
pub fn compare(known: Vec<Known>, scan: &mut Scan, root: &str, clock: Clock) -> Differences {
    let mut found = Differences::default();
    let mut locals = HashMap::from([(root.to_string(), String::new())]);
    let mut current = HashMap::new();
    // On Windows and macOS, `Foto.jpg` and `foto.jpg` are the same file.
    let mut taken = HashSet::new();
    for file in known {
        match scan.seen.get(&file.path) {
            Some(seen) if seen.kind == file.kind && (file.kind != Kind::Link || seen.target == file.target) => {
                taken.insert(file.local.to_lowercase());
                if file.kind == Kind::Folder {
                    locals.insert(file.path.clone(), file.local.clone());
                }
                current.insert(file.path.clone(), file);
            }
            Some(_) if file.kind != Kind::Folder => found.replaced.push(file),
            seen => {
                taken.insert(file.local.to_lowercase());
                match seen {
                    // What was a folder is something else now. What it had inside goes with the rest.
                    Some(_) => found.replaced.push(file),
                    None if scan.is_gone(&file.path) => found.gone.push(file),
                    None => {}
                }
            }
        }
    }
    let mut seen: Vec<_> = std::mem::take(&mut scan.seen).into_iter().collect();
    // Folders before what they have inside.
    seen.sort_by(|(a, _), (b, _)| a.cmp(b));
    for (path, seen) in seen {
        let old = current.remove(&path);
        let mut repair = false;
        if let Some(old) = &old {
            let same = old.kind != Kind::File || old.size == seen.size && clock.is_same(old.modified, seen.modified);
            repair = same && !old.intact;
            if same && old.intact && !old.recent {
                if old.mode != seen.mode {
                    found.modes.push((old.id, seen.mode));
                }
                continue;
            }
        }
        let local = old.as_ref().map(|old| old.local.clone()).unwrap_or_else(|| {
            let (folder, name) = split(&path);
            let folder = locals.get(folder).map(String::as_str).unwrap_or_default();
            let inside = |name: &str| if folder.is_empty() { name.into() } else { format!("{folder}/{name}") };
            inside(&free_name(&local_name(name), |name| taken.contains(&inside(name).to_lowercase())))
        });
        taken.insert(local.to_lowercase());
        match seen.kind {
            Kind::File => found.get.push(Get { path, local, seen, old, repair }),
            kind => {
                if kind == Kind::Folder {
                    locals.insert(path.clone(), local.clone());
                }
                found.note.push((path, local, seen));
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 2026-12-25 03:00 UTC.
    const NOW: i64 = 1_798_167_600;

    fn seen(kind: Kind, size: u64, modified: i64) -> Seen {
        Seen { kind, size, modified, mode: Some(0o644), target: None }
    }

    fn known(path: &str, kind: Kind, size: u64, modified: i64) -> Known {
        Known {
            id: path.len() as i64,
            path: path.into(),
            local: path.trim_start_matches('/').into(),
            kind,
            size,
            modified,
            mode: Some(0o644),
            target: None,
            recent: false,
            since: 1,
            intact: true,
        }
    }

    fn scan(seen: &[(&str, Seen)], whole: &[&str], partial: &[&str]) -> Scan {
        Scan {
            seen: seen.iter().map(|(path, seen)| (path.to_string(), seen.clone())).collect(),
            whole: whole.iter().map(|path| path.to_string()).collect(),
            partial: partial.iter().map(|path| path.to_string()).collect(),
        }
    }

    fn paths<T>(items: &[T], path: impl Fn(&T) -> &str) -> Vec<String> {
        let mut paths: Vec<_> = items.iter().map(|item| path(item).to_string()).collect();
        paths.sort();
        paths
    }

    const CLOCK: Clock = Clock { now: NOW, last: NOW - DAY };

    #[test]
    fn a_list_that_failed_is_not_a_deletion() {
        let old = NOW - 100 * DAY;
        let file = |path| known(path, Kind::File, 5, old);
        let folder = |path| known(path, Kind::Folder, 0, 0);
        let had = vec![
            folder("/web"),
            file("/web/a"),
            file("/web/b"),
            folder("/web/cut"),
            file("/web/cut/a"),
            folder("/web/cut/deep"),
            file("/web/cut/deep/a"),
            folder("/web/gone"),
            file("/web/gone/a"),
            folder("/web/gone/deep"),
            file("/web/gone/deep/a"),
        ];
        let there = [("/web", seen(Kind::Folder, 0, 0)), ("/web/a", seen(Kind::File, 5, old))];
        let cut = ("/web/cut", seen(Kind::Folder, 0, 0));
        let mut now = scan(&[there[0].clone(), there[1].clone(), cut], &["/", "/web"], &["/web/cut"]);
        let found = compare(had.clone(), &mut now, "/", CLOCK);
        assert_eq!(
            paths(&found.gone, |file| &file.path),
            ["/web/b", "/web/gone", "/web/gone/a", "/web/gone/deep", "/web/gone/deep/a"]
        );
        assert!(found.get.is_empty() && found.note.is_empty() && found.replaced.is_empty());

        // Not even the first folder could be listed.
        let found = compare(had, &mut scan(&[], &[], &["/"]), "/", CLOCK);
        assert!(found.gone.is_empty() && found.replaced.is_empty());
    }

    #[test]
    fn knows_when_a_file_is_the_same() {
        let recent = NOW - 2 * DAY;
        let old = NOW - 200 * DAY - 7 * HOUR;
        let day = old - old.rem_euclid(DAY);
        for (what, before, listed, same) in [
            ("the seconds", recent + 59, recent, true),
            ("a minute later", recent, recent + 60, false),
            ("only the day is left", old, day, true),
            ("only the day is left, in another time zone", old, day + 5 * HOUR, true),
            ("the day after", old, day + 2 * DAY, false),
            ("the clocks changed", recent - 90 * DAY, recent - 90 * DAY + HOUR, true),
            // The last copy may have been made between the two.
            ("an hour later, after the last copy", CLOCK.last - HOUR / 2, CLOCK.last + HOUR / 2, false),
            ("two hours later", recent - 90 * DAY, recent - 90 * DAY + 2 * HOUR, false),
        ] {
            assert_eq!(CLOCK.is_same(before, listed), same, "{what}");
        }
        // Without a copy that saw everything, there is nothing to compare dates with.
        assert!(!Clock { now: NOW, last: 0 }.is_same(old, day));
    }

    #[test]
    fn downloads_what_is_not_the_same() {
        let old = NOW - 100 * DAY;
        let had = vec![
            known("/same", Kind::File, 5, old),
            known("/bigger", Kind::File, 5, old),
            known("/newer", Kind::File, 5, old),
            Known { recent: true, ..known("/recent", Kind::File, 5, old) },
            Known { intact: false, ..known("/broken", Kind::File, 5, old) },
            known("/mode", Kind::File, 5, old),
        ];
        let mut now = scan(
            &[
                ("/same", seen(Kind::File, 5, old)),
                ("/bigger", seen(Kind::File, 6, old)),
                ("/newer", seen(Kind::File, 5, NOW)),
                ("/recent", seen(Kind::File, 5, old)),
                ("/broken", seen(Kind::File, 5, old)),
                ("/mode", Seen { mode: Some(0o600), ..seen(Kind::File, 5, old) }),
                ("/new", seen(Kind::File, 5, old)),
            ],
            &["/"],
            &[],
        );
        let found = compare(had, &mut now, "/", CLOCK);
        assert_eq!(paths(&found.get, |file| &file.path), ["/bigger", "/broken", "/new", "/newer", "/recent"]);
        assert_eq!(found.get.iter().filter(|file| file.repair).count(), 1);
        assert_eq!(found.modes, [(5, Some(0o600))]);
    }

    #[test]
    fn two_names_never_share_a_file() {
        let old = NOW - 100 * DAY;
        let file = |size| seen(Kind::File, size, old);
        let mut now = scan(
            &[
                ("/web/Foto", seen(Kind::Folder, 0, 0)),
                ("/web/Foto/a:b", file(1)),
                ("/web/Foto/a?b", file(2)),
                ("/web/foto", seen(Kind::Folder, 0, 0)),
                ("/web/foto/a", file(3)),
                ("/web/thing", seen(Kind::Folder, 0, 0)),
                ("/web/thing/a", file(4)),
            ],
            &["/web", "/web/Foto", "/web/foto", "/web/thing"],
            &[],
        );
        // It was a file until today, and the name of the folder that is there is already of another one.
        let had = vec![
            Known { local: "thing".into(), ..known("/web/thing", Kind::File, 9, old) },
            Known { local: "Foto (2)".into(), ..known("/web/foto", Kind::Folder, 0, 0) },
        ];
        let found = compare(had, &mut now, "/web", CLOCK);
        assert_eq!(paths(&found.replaced, |file| &file.path), ["/web/thing"]);
        let mut locals: Vec<_> = found.get.iter().map(|file| (file.path.as_str(), file.local.as_str())).collect();
        locals.sort();
        assert_eq!(
            locals,
            [
                ("/web/Foto/a:b", "Foto/a_b"),
                ("/web/Foto/a?b", "Foto/a_b (2)"),
                ("/web/foto/a", "Foto (2)/a"),
                ("/web/thing/a", "thing/a"),
            ]
        );
    }
}
