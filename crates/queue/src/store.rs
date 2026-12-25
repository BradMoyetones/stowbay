//! What is left to do, on disk. Every change is one transaction: closing the app at any moment leaves it consistent.

use std::path::Path;

use rusqlite::types::{FromSql, FromSqlError, FromSqlResult, ToSql, ToSqlOutput, ValueRef};
use rusqlite::{Connection, OptionalExtension, Result, Row, params};

use crate::Problem;

const MIGRATIONS: &[&str] = &["
    CREATE TABLE transfers (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        site          INTEGER NOT NULL,
        server        TEXT NOT NULL,
        kind          TEXT NOT NULL,
        name          TEXT NOT NULL,
        roots         INTEGER NOT NULL,
        folder        TEXT NOT NULL,
        existing      TEXT NOT NULL,
        state         TEXT NOT NULL DEFAULT 'queued',
        problem       TEXT,
        detail        TEXT,
        files         INTEGER NOT NULL DEFAULT 0,
        files_done    INTEGER NOT NULL DEFAULT 0,
        files_skipped INTEGER NOT NULL DEFAULT 0,
        failed        INTEGER NOT NULL DEFAULT 0,
        bytes         INTEGER NOT NULL DEFAULT 0,
        bytes_done    INTEGER NOT NULL DEFAULT 0,
        finished      INTEGER
    );
    CREATE TABLE items (
        id       INTEGER PRIMARY KEY,
        transfer INTEGER NOT NULL REFERENCES transfers (id) ON DELETE CASCADE,
        folder   INTEGER NOT NULL,
        source   TEXT NOT NULL,
        target   TEXT NOT NULL,
        size     INTEGER NOT NULL,
        mode     INTEGER,
        version  TEXT,
        sent     INTEGER NOT NULL DEFAULT 0,
        state    TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        problem  TEXT,
        detail   TEXT
    );
    CREATE INDEX next ON items (transfer, state, folder, id);
    CREATE INDEX started ON items (target) WHERE version IS NOT NULL;
    CREATE INDEX halfway ON items (transfer) WHERE sent > 0;
"];

/// An enum that is the same word in the database and in the interface.
macro_rules! words {
    ($(#[$about:meta])* $name:ident { $($(#[$meaning:meta])* $variant:ident = $word:literal,)* }) => {
        $(#[$about])*
        #[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
        pub enum $name {
            $($(#[$meaning])* #[serde(rename = $word)] $variant,)*
        }

        impl ToSql for $name {
            fn to_sql(&self) -> Result<ToSqlOutput<'_>> {
                Ok(match self { $(Self::$variant => $word,)* }.into())
            }
        }

        impl FromSql for $name {
            fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
                match value.as_str()? { $($word => Ok(Self::$variant),)* _ => Err(FromSqlError::InvalidType) }
            }
        }
    };
}

words! { Kind { Upload = "upload", Download = "download", Delete = "delete", } }

words! {
    /// What to do with an upload whose name is taken on the server.
    Existing { Replace = "replace", KeepBoth = "keepBoth", Skip = "skip", }
}

words! {
    State {
        Queued = "queued",
        Paused = "paused",
        /// Nothing left to try, even if something failed.
        Done = "done",
        /// Only what it left halfway remains to be cleaned. The person no longer sees it.
        Cancelled = "cancelled",
    }
}

pub struct NewTransfer<'a> {
    pub site: i64,
    pub server: &'a str,
    pub kind: Kind,
    pub name: &'a str,
    pub roots: usize,
    /// Where it arrives. When deleting, where it is.
    pub folder: &'a str,
    pub existing: Existing,
}

/// A file, or a folder whose content is not known yet.
#[derive(Debug, Default, PartialEq)]
pub struct NewItem {
    pub folder: bool,
    pub source: String,
    pub target: String,
    pub size: u64,
    pub mode: Option<u32>,
    /// It is already known that it cannot be done.
    pub problem: Option<Problem>,
}

/// What there is inside a folder.
#[derive(Debug, Default, PartialEq)]
pub struct Content {
    pub items: Vec<NewItem>,
    /// Left out on purpose: links to folders, and what was already there if the person said so.
    pub skipped: usize,
}

/// A piece of work, already marked as taken.
#[derive(Clone, Debug)]
pub struct Item {
    pub id: i64,
    pub transfer: i64,
    pub site: i64,
    pub server: String,
    pub kind: Kind,
    pub existing: Existing,
    /// Its transfer was cancelled: what is left is to clean.
    pub cancelled: bool,
    pub folder: bool,
    pub source: String,
    pub target: String,
    pub size: u64,
    pub mode: Option<u32>,
    /// The content that is halfway. Empty if it cannot be continued.
    pub version: String,
    pub sent: u64,
    pub attempts: u32,
}

/// A transfer as it is on disk.
pub struct Stored {
    pub id: i64,
    pub site: i64,
    pub kind: Kind,
    pub name: String,
    pub roots: u64,
    pub folder: String,
    pub state: State,
    pub problem: Option<Problem>,
    pub files: u64,
    pub files_done: u64,
    pub files_skipped: u64,
    pub failed: u64,
    pub bytes: u64,
    pub bytes_done: u64,
    pub finished: Option<i64>,
}

pub struct Store(Connection);

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        let db = stowbay_database::open(path, MIGRATIONS)?;
        // Nothing starts on its own after opening the app: what was halfway waits for the person.
        db.execute_batch(
            "UPDATE items SET state = 'pending' WHERE state = 'taken';
             UPDATE transfers SET state = 'paused' WHERE state = 'queued';",
        )?;
        Ok(Self(db))
    }

    pub fn add(&mut self, new: &NewTransfer<'_>, content: &Content) -> Result<i64> {
        let step = self.0.transaction()?;
        step.execute(
            "INSERT INTO transfers (site, server, kind, name, roots, folder, existing) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![new.site, new.server, new.kind, new.name, new.roots as i64, new.folder, new.existing],
        )?;
        let id = step.last_insert_rowid();
        insert(&step, id, content)?;
        settle(&step, id)?;
        step.commit()?;
        Ok(id)
    }

    /// The next thing to do on a site, from the transfer with the fewest at work. `busy` says that someone is already
    /// writing to that target.
    pub fn take(&mut self, site: i64, folders_first: bool, busy: impl Fn(&Item) -> bool) -> Result<Option<Item>> {
        let step = self.0.transaction()?;
        let transfers: Vec<i64> = step
            .prepare_cached(
                "SELECT id FROM transfers WHERE site = ?1 AND state IN ('queued', 'cancelled')
                 ORDER BY (SELECT count(*) FROM items WHERE transfer = transfers.id AND state = 'taken'), id",
            )?
            .query_map([site], |row| row.get(0))?
            .collect::<Result<_>>()?;
        for (transfer, folder) in transfers.iter().flat_map(|&id| [(id, folders_first), (id, !folders_first)]) {
            let next: Vec<Item> = step
                .prepare_cached(
                    "SELECT items.*, site, server, kind, existing, transfers.state = 'cancelled' AS cancelled
                     FROM items JOIN transfers ON transfers.id = transfer
                     WHERE transfer = ?1 AND items.state = 'pending' AND items.folder = ?2 ORDER BY items.id LIMIT 8",
                )?
                .query_map(params![transfer, folder], read_item)?
                .collect::<Result<_>>()?;
            if let Some(item) = next.into_iter().find(|item| !busy(item)) {
                step.execute("UPDATE items SET state = 'taken' WHERE id = ?1", [item.id])?;
                step.commit()?;
                return Ok(Some(item));
            }
        }
        Ok(None)
    }

    /// A file starts to be written under its provisional name. What another upload had left there is no longer good.
    pub fn begin(&mut self, item: &Item, version: &str) -> Result<()> {
        let step = self.0.transaction()?;
        step.prepare_cached(
            "UPDATE items SET version = '', sent = 0 WHERE target = ?1 AND version IS NOT NULL AND id <> ?2
             AND transfer IN (SELECT id FROM transfers WHERE kind = 'upload' AND server = ?3)",
        )?
        .execute(params![item.target, item.id, item.server])?;
        step.prepare_cached("UPDATE items SET version = ?2 WHERE id = ?1")?.execute(params![item.id, version])?;
        step.commit()
    }

    /// `files` is how many were done: one, except when deleting a folder.
    pub fn finish(&mut self, item: &Item, files: u64) -> Result<()> {
        let step = self.0.transaction()?;
        step.prepare_cached("DELETE FROM items WHERE id = ?1")?.execute([item.id])?;
        step.prepare_cached(
            "UPDATE transfers SET files_done = files_done + ?2, bytes_done = bytes_done + ?3 WHERE id = ?1",
        )?
        .execute(params![item.transfer, files as i64, item.size as i64])?;
        settle(&step, item.transfer)?;
        step.commit()
    }

    /// Replaces a folder with what it has inside.
    pub fn open_folder(&mut self, item: &Item, content: &Content) -> Result<()> {
        let step = self.0.transaction()?;
        if step.execute("DELETE FROM items WHERE id = ?1", [item.id])? == 0 {
            // Its site was deleted meanwhile.
            return Ok(());
        }
        insert(&step, item.transfer, content)?;
        settle(&step, item.transfer)?;
        step.commit()
    }

    /// Back to the queue. `sent` is what is already on the other side; `again` starts it from zero.
    pub fn release(&mut self, item: &Item, sent: u64, attempts: u32, again: bool) -> Result<()> {
        let step = self.0.transaction()?;
        step.execute(
            "UPDATE items SET state = 'pending', sent = ?2, attempts = ?3, version = CASE WHEN ?4 THEN '' ELSE version END
             WHERE id = ?1",
            params![item.id, if again { 0 } else { sent as i64 }, attempts, again],
        )?;
        settle(&step, item.transfer)?;
        step.commit()
    }

    pub fn fail(&mut self, item: &Item, problem: &Problem) -> Result<()> {
        let step = self.0.transaction()?;
        step.execute(
            "UPDATE items SET state = 'failed', sent = 0, problem = ?2, detail = ?3 WHERE id = ?1",
            params![item.id, problem.code, problem.detail],
        )?;
        step.execute("UPDATE transfers SET failed = failed + 1 WHERE id = ?1", [item.transfer])?;
        settle(&step, item.transfer)?;
        step.commit()
    }

    /// One, or all of them.
    pub fn pause(&mut self, id: Option<i64>) -> Result<()> {
        self.0.execute(
            "UPDATE transfers SET state = 'paused' WHERE state = 'queued' AND (?1 IS NULL OR id = ?1)",
            [id],
        )?;
        Ok(())
    }

    /// Something that trying again does not fix: it waits for the person.
    pub fn stop(&mut self, id: i64, problem: &Problem) -> Result<()> {
        self.stop_where("id = ?1", id, problem)
    }

    pub fn stop_site(&mut self, site: i64, problem: &Problem) -> Result<()> {
        self.stop_where("site = ?1", site, problem)
    }

    fn stop_where(&mut self, which: &str, id: i64, problem: &Problem) -> Result<()> {
        self.0.execute(
            &format!(
                "UPDATE transfers SET state = 'paused', problem = ?2, detail = ?3 WHERE state = 'queued' AND {which}"
            ),
            params![id, problem.code, problem.detail],
        )?;
        Ok(())
    }

    /// One, or all of them.
    pub fn resume(&mut self, id: Option<i64>) -> Result<()> {
        self.0.execute(
            "UPDATE transfers SET state = 'queued', problem = NULL, detail = NULL
             WHERE state = 'paused' AND (?1 IS NULL OR id = ?1)",
            [id],
        )?;
        Ok(())
    }

    /// Tries again what failed.
    pub fn retry(&mut self, id: i64) -> Result<()> {
        let step = self.0.transaction()?;
        // A list that the server cuts comes cut again, and what it did show would arrive twice.
        let again = step.execute(
            "UPDATE items SET state = 'pending', attempts = 0, problem = NULL, detail = NULL
             WHERE transfer = ?1 AND state = 'failed' AND problem <> 'incompleteList' AND target <> ''",
            [id],
        )?;
        step.execute(
            "UPDATE transfers SET state = 'queued', failed = failed - ?2, finished = NULL
             WHERE id = ?1 AND state = 'done' AND ?2 > 0",
            params![id, again as i64],
        )?;
        step.commit()
    }

    /// Takes a transfer out of the queue, finished or not. What it left halfway is cleaned later.
    pub fn cancel(&mut self, id: i64) -> Result<()> {
        let step = self.0.transaction()?;
        step.execute("UPDATE transfers SET state = 'cancelled' WHERE id = ?1", [id])?;
        settle(&step, id)?;
        step.commit()
    }

    /// The site no longer exists: there is nowhere to clean.
    pub fn forget(&mut self, site: i64) -> Result<()> {
        self.0.execute("DELETE FROM transfers WHERE site = ?1", [site])?;
        Ok(())
    }

    pub fn sites_with_work(&self) -> Result<Vec<i64>> {
        self.0
            .prepare_cached("SELECT DISTINCT site FROM transfers WHERE state IN ('queued', 'cancelled')")?
            .query_map([], |row| row.get(0))?
            .collect()
    }

    /// How many things wait on a site, counting up to `most`.
    pub fn waiting(&self, site: i64, most: usize) -> Result<usize> {
        self.0
            .prepare_cached(
                "SELECT count(*) FROM (
                     SELECT 1 FROM transfers JOIN items ON transfer = transfers.id AND items.state = 'pending'
                     WHERE site = ?1 AND transfers.state IN ('queued', 'cancelled') LIMIT ?2)",
            )?
            .query_row(params![site, most as i64], |row| row.get::<_, i64>(0))
            .map(|count| count as usize)
    }

    /// The ones the person sees, the oldest first.
    pub fn transfers(&self) -> Result<Vec<Stored>> {
        self.0
            .prepare_cached(
                "SELECT *, (SELECT ifnull(sum(sent), 0) FROM items
                            WHERE transfer = transfers.id AND sent > 0 AND state = 'pending') AS halfway
                 FROM transfers WHERE state <> 'cancelled' ORDER BY id",
            )?
            .query_map([], read_transfer)?
            .collect()
    }

    /// What failed and why, up to `most`.
    pub fn failures(&self, id: i64, most: usize) -> Result<Vec<(String, Problem)>> {
        self.0
            .prepare_cached(
                "SELECT CASE WHEN target = '' THEN source ELSE target END, problem, detail FROM items
                 WHERE transfer = ?1 AND state = 'failed' ORDER BY id LIMIT ?2",
            )?
            .query_map(params![id, most as i64], |row| {
                Ok((row.get(0)?, Problem { code: row.get(1)?, detail: row.get(2)? }))
            })?
            .collect()
    }
}

fn insert(db: &Connection, transfer: i64, content: &Content) -> Result<()> {
    let mut add = db.prepare_cached(
        "INSERT INTO items (transfer, folder, source, target, size, mode, state, problem, detail)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
    )?;
    let (mut files, mut failed, mut bytes) = (0i64, 0i64, 0i64);
    for item in &content.items {
        files += i64::from(!item.folder);
        failed += i64::from(item.problem.is_some());
        bytes += item.size as i64;
        add.execute(params![
            transfer,
            item.folder,
            item.source,
            item.target,
            item.size as i64,
            item.mode,
            if item.problem.is_some() { "failed" } else { "pending" },
            item.problem.as_ref().map(|problem| &problem.code),
            item.problem.as_ref().map(|problem| &problem.detail),
        ])?;
    }
    db.execute(
        "UPDATE transfers SET files = files + ?2, failed = failed + ?3, bytes = bytes + ?4,
                              files_skipped = files_skipped + ?5 WHERE id = ?1",
        params![transfer, files, failed, bytes, content.skipped as i64],
    )?;
    Ok(())
}

/// Closes the transfer if there is nothing left to try.
fn settle(db: &Connection, transfer: i64) -> Result<()> {
    let found: Option<(State, Kind)> = db
        .prepare_cached("SELECT state, kind FROM transfers WHERE id = ?1")?
        .query_row([transfer], |row| Ok((row.get(0)?, row.get(1)?)))
        .optional()?;
    let Some((state, kind)) = found else { return Ok(()) };
    if state == State::Cancelled {
        // Only what was being written left something to clean.
        db.execute(
            "DELETE FROM items WHERE transfer = ?1 AND state <> 'taken' AND (version IS NULL OR folder OR ?2)",
            params![transfer, kind == Kind::Delete],
        )?;
        db.execute("UPDATE items SET state = 'pending' WHERE transfer = ?1 AND state = 'failed'", [transfer])?;
    }
    let left: bool = db
        .prepare_cached("SELECT EXISTS (SELECT 1 FROM items WHERE transfer = ?1 AND state IN ('pending', 'taken'))")?
        .query_row([transfer], |row| row.get(0))?;
    if left {
        return Ok(());
    }
    if state == State::Cancelled {
        db.execute("DELETE FROM transfers WHERE id = ?1", [transfer])?;
    } else {
        db.execute(
            "UPDATE transfers SET state = 'done', problem = NULL, detail = NULL, finished = unixepoch() WHERE id = ?1",
            [transfer],
        )?;
    }
    Ok(())
}

fn read_problem(row: &Row<'_>) -> Result<Option<Problem>> {
    let code: Option<String> = row.get("problem")?;
    let detail: Option<String> = row.get("detail")?;
    Ok(code.map(|code| Problem { code, detail: detail.unwrap_or_default() }))
}

fn count(row: &Row<'_>, column: &str) -> Result<u64> {
    row.get::<_, i64>(column).map(|count| count.max(0) as u64)
}

fn read_item(row: &Row<'_>) -> Result<Item> {
    Ok(Item {
        id: row.get("id")?,
        transfer: row.get("transfer")?,
        site: row.get("site")?,
        server: row.get("server")?,
        kind: row.get("kind")?,
        existing: row.get("existing")?,
        cancelled: row.get("cancelled")?,
        folder: row.get("folder")?,
        source: row.get("source")?,
        target: row.get("target")?,
        size: count(row, "size")?,
        mode: row.get("mode")?,
        version: row.get::<_, Option<String>>("version")?.unwrap_or_default(),
        sent: count(row, "sent")?,
        attempts: row.get("attempts")?,
    })
}

fn read_transfer(row: &Row<'_>) -> Result<Stored> {
    Ok(Stored {
        id: row.get("id")?,
        site: row.get("site")?,
        kind: row.get("kind")?,
        name: row.get("name")?,
        roots: count(row, "roots")?,
        folder: row.get("folder")?,
        state: row.get("state")?,
        problem: read_problem(row)?,
        files: count(row, "files")?,
        files_done: count(row, "files_done")?,
        files_skipped: count(row, "files_skipped")?,
        failed: count(row, "failed")?,
        bytes: count(row, "bytes")?,
        bytes_done: count(row, "bytes_done")? + count(row, "halfway")?,
        finished: row.get("finished")?,
    })
}
