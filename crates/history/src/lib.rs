//! What was in a file before Stowbay replaced it. It is kept on this computer, so that any change can be undone.

use std::io::{Read, Write};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime};

use flate2::Compression;
use flate2::read::ZlibDecoder;
use flate2::write::ZlibEncoder;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use similar::{Algorithm, DiffOp, capture_diff_slices_deadline};

/// Bigger files are replaced without keeping what they had: all of it would have to be downloaded first.
pub const LIMIT: u64 = 5 << 20;
/// How long a version is kept.
const DAYS: i64 = 30;
/// The last ones of each file are kept anyway.
const ALWAYS: i64 = 5;
/// Counting the lines that changed is not worth more than this.
const COUNTING: Duration = Duration::from_millis(300);

const MIGRATIONS: &[&str] = &["
    CREATE TABLE versions (
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        site    INTEGER NOT NULL,
        server  TEXT NOT NULL,
        path    TEXT NOT NULL,
        kept    INTEGER NOT NULL,
        size    INTEGER NOT NULL,
        lines   INTEGER,
        content BLOB NOT NULL
    );
    CREATE INDEX versions_by_path ON versions (site, server, path, id);
"];

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("the database failed: {0}")]
    Database(#[from] rusqlite::Error),
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

pub type Result<T> = std::result::Result<T, Error>;

/// Where a file is. A site can be pointed at another server, and what one had must not end up in the other.
#[derive(Clone, Copy, Debug)]
pub struct Place<'a> {
    pub site: i64,
    /// Its `address`.
    pub server: &'a str,
    pub path: &'a str,
}

/// What a file had until it was replaced.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Version {
    pub id: i64,
    /// When it was replaced, in seconds since 1970.
    pub kept: i64,
    pub size: i64,
    /// Lines that changed then. None if it is not a text.
    pub lines: Option<i64>,
}

pub struct History(Mutex<Connection>);

impl History {
    /// Also cleans the old ones.
    pub fn open(path: &Path) -> Result<Self> {
        let db = stowbay_database::open(path, MIGRATIONS)?;
        clean(&db, now())?;
        Ok(Self(Mutex::new(db)))
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Keeps what a file has, `old`, before it is replaced. `new` is only to count what changes.
    pub fn keep(&self, place: &Place<'_>, old: &[u8], new: Option<&[u8]>) -> Result<()> {
        let lines = new.and_then(|new| changed_lines(old, new));
        let last = self.versions(place)?.first().map(|version| (version.id, version.size));
        // It is there already: replacing it failed and this is another attempt, or it had come back.
        if let Some((id, size)) = last
            && size == old.len() as i64
            && self.content(id)?.is_some_and(|content| content == old)
        {
            let query = "UPDATE versions SET kept = ?2, lines = ?3 WHERE id = ?1";
            self.db().execute(query, params![id, now(), lines])?;
            return Ok(());
        }
        let mut content = ZlibEncoder::new(Vec::new(), Compression::fast());
        content.write_all(old)?;
        self.db().execute(
            "INSERT INTO versions (site, server, path, kept, size, lines, content) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![place.site, place.server, place.path, now(), old.len() as i64, lines, content.finish()?],
        )?;
        Ok(())
    }

    /// The versions of a file, the last one first.
    pub fn versions(&self, place: &Place<'_>) -> Result<Vec<Version>> {
        let db = self.db();
        let mut query = db.prepare(
            "SELECT id, kept, size, lines FROM versions WHERE site = ?1 AND server = ?2 AND path = ?3 ORDER BY id DESC",
        )?;
        let read = |row: &rusqlite::Row<'_>| {
            Ok(Version { id: row.get(0)?, kept: row.get(1)?, size: row.get(2)?, lines: row.get(3)? })
        };
        Ok(query.query_map(params![place.site, place.server, place.path], read)?.collect::<rusqlite::Result<_>>()?)
    }

    /// None if it was cleaned meanwhile.
    pub fn content(&self, id: i64) -> Result<Option<Vec<u8>>> {
        let query = "SELECT content FROM versions WHERE id = ?1";
        let packed: Option<Vec<u8>> = self.db().query_row(query, [id], |row| row.get(0)).optional()?;
        let Some(packed) = packed else { return Ok(None) };
        let mut content = Vec::new();
        ZlibDecoder::new(packed.as_slice()).read_to_end(&mut content)?;
        Ok(Some(content))
    }

    /// A file, or a folder with everything inside, has another name now.
    pub fn moved(&self, from: &Place<'_>, to: &str) -> Result<()> {
        self.db().execute(
            "UPDATE versions SET path = ?4 || substr(path, length(?3) + 1)
             WHERE site = ?1 AND server = ?2 AND (path = ?3 OR substr(path, 1, length(?3) + 1) = ?3 || '/')",
            params![from.site, from.server, from.path, to],
        )?;
        Ok(())
    }

    /// The site was deleted.
    pub fn forget(&self, site: i64) -> Result<()> {
        self.db().execute("DELETE FROM versions WHERE site = ?1", [site])?;
        Ok(())
    }
}

fn clean(db: &Connection, now: i64) -> Result<()> {
    db.execute(
        "DELETE FROM versions WHERE kept < ?1 AND id IN (
             SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY site, server, path ORDER BY id DESC) AS place FROM versions)
             WHERE place > ?2
         )",
        [now - DAYS * 24 * 60 * 60, ALWAYS],
    )?;
    Ok(())
}

fn now() -> i64 {
    SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_secs() as i64
}

/// A line that is another now counts as one, and not as one less and one more.
fn changed_lines(old: &[u8], new: &[u8]) -> Option<i64> {
    if old.contains(&0) || new.contains(&0) {
        return None;
    }
    let (old, new): (Vec<_>, Vec<_>) = (old.split(|&b| b == b'\n').collect(), new.split(|&b| b == b'\n').collect());
    let changes = capture_diff_slices_deadline(Algorithm::Myers, &old, &new, Some(Instant::now() + COUNTING));
    let count = |change: &DiffOp| match *change {
        DiffOp::Equal { .. } => 0,
        DiffOp::Delete { old_len, .. } => old_len,
        DiffOp::Insert { new_len, .. } => new_len,
        DiffOp::Replace { old_len, new_len, .. } => old_len.max(new_len),
    };
    Some(changes.iter().map(count).sum::<usize>() as i64)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(site: i64, path: &str) -> Place<'_> {
        Place { site, server: "demo@one:21", path }
    }

    fn history() -> History {
        History::open(Path::new(":memory:")).unwrap()
    }

    #[test]
    fn keeps_what_was_there() {
        let history = history();
        history.keep(&at(1, "/a.php"), b"one\ntwo\nthree\n", Some(b"one\n2\nthree\nfour\n")).unwrap();
        // Another attempt at the same thing.
        history.keep(&at(1, "/a.php"), b"one\ntwo\nthree\n", Some(b"one\n2\nthree\nfour\n")).unwrap();
        history.keep(&at(1, "/a.php"), b"one\n2\nthree\nfour\n", Some(b"")).unwrap();
        history.keep(&at(1, "/a.php"), b"\x89PNG\0", Some(b"x")).unwrap();
        history.keep(&at(2, "/a.php"), b"of another site", None).unwrap();
        // The site was pointed at another server.
        let other = Place { server: "demo@two:21", ..at(1, "/a.php") };
        history.keep(&other, b"of another server", None).unwrap();
        assert_eq!(history.versions(&other).unwrap().len(), 1);

        let versions = history.versions(&at(1, "/a.php")).unwrap();
        assert_eq!(
            versions.iter().map(|v| (v.size, v.lines)).collect::<Vec<_>>(),
            [(5, None), (17, Some(4)), (14, Some(2))]
        );
        assert_eq!(history.content(versions[2].id).unwrap().unwrap(), b"one\ntwo\nthree\n");
        assert_eq!(history.content(versions[0].id).unwrap().unwrap(), b"\x89PNG\0");

        history.forget(1).unwrap();
        assert_eq!(history.content(versions[0].id).unwrap(), None);
        assert_eq!(history.versions(&at(2, "/a.php")).unwrap().len(), 1);
    }

    #[test]
    fn versions_follow_a_new_name() {
        let history = history();
        for path in ["/web/a.php", "/web", "/website/a.php", "/web%/a.php"] {
            history.keep(&at(1, path), path.as_bytes(), None).unwrap();
        }
        history.moved(&at(1, "/web"), "/público").unwrap();
        let count = |path| history.versions(&at(1, path)).unwrap().len();
        assert_eq!((count("/público/a.php"), count("/público"), count("/web/a.php")), (1, 1, 0));
        assert_eq!((count("/website/a.php"), count("/web%/a.php")), (1, 1));
        history.moved(&at(1, "/público/a.php"), "/b.php").unwrap();
        assert_eq!((count("/público/a.php"), count("/b.php")), (0, 1));
    }

    #[test]
    fn cleans_the_old_ones_but_the_last() {
        let history = history();
        for i in 0..8 {
            history.keep(&at(1, "/old"), &[i], None).unwrap();
            history.keep(&at(1, "/new"), &[i], None).unwrap();
        }
        let now = now();
        history.db().execute("UPDATE versions SET kept = ?1 WHERE path = '/old'", [now - 31 * 86_400]).unwrap();
        clean(&history.db(), now).unwrap();
        assert_eq!(history.versions(&at(1, "/new")).unwrap().len(), 8);
        let left = history.versions(&at(1, "/old")).unwrap();
        assert_eq!(left.len(), 5);
        assert_eq!(history.content(left[0].id).unwrap().unwrap(), [7]);
    }
}
