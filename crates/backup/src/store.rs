//! What each copy had, on disk. The files are apart, in the folder that the person chose.

use std::path::Path;

use rusqlite::{Connection, OptionalExtension, Result, Row, params};
use serde::{Deserialize, Serialize};
use stowbay_database::words;
use stowbay_engine::Problem;
use stowbay_engine::names::join;

use crate::compare::{Get, Seen};

/// How long what was replaced or deleted is kept.
const DAYS: i64 = 30;
/// The last complete copies are kept anyway.
const ALWAYS: i64 = 5;

const MIGRATIONS: &[&str] = &["
    CREATE TABLE plans (
        site    INTEGER PRIMARY KEY,
        server  TEXT NOT NULL,
        remote  TEXT NOT NULL,
        folder  TEXT NOT NULL,
        every   TEXT NOT NULL,
        weekday INTEGER NOT NULL,
        minute  INTEGER NOT NULL
    );
    CREATE TABLE runs (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        site     INTEGER NOT NULL REFERENCES plans (site) ON DELETE CASCADE,
        folder   TEXT NOT NULL,
        state    TEXT NOT NULL,
        started  INTEGER NOT NULL,
        finished INTEGER,
        checked  INTEGER NOT NULL DEFAULT 0,
        bytes    INTEGER NOT NULL DEFAULT 0,
        added    INTEGER NOT NULL DEFAULT 0,
        changed  INTEGER NOT NULL DEFAULT 0,
        removed  INTEGER NOT NULL DEFAULT 0,
        missing  INTEGER NOT NULL DEFAULT 0,
        problem  TEXT,
        detail   TEXT
    );
    CREATE INDEX runs_by_site ON runs (site, id);
    -- One row for each content that a path has had. It was there from the copy `since` until the copy `until`, that is
    -- the one that found something else.
    CREATE TABLE files (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        site     INTEGER NOT NULL REFERENCES plans (site) ON DELETE CASCADE,
        path     TEXT NOT NULL,
        local    TEXT NOT NULL,
        kind     TEXT NOT NULL,
        size     INTEGER NOT NULL,
        modified INTEGER NOT NULL,
        mode     INTEGER,
        target   TEXT,
        recent   INTEGER NOT NULL,
        since    INTEGER NOT NULL,
        until    INTEGER
    );
    CREATE UNIQUE INDEX current ON files (site, path) WHERE until IS NULL;
    CREATE INDEX files_since ON files (site, since, path);
    CREATE INDEX files_until ON files (site, until, path);
    -- What a copy does not have, on purpose or not.
    CREATE TABLE left_out (
        run    INTEGER NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
        path   TEXT NOT NULL,
        code   TEXT NOT NULL,
        detail TEXT NOT NULL,
        chosen INTEGER NOT NULL
    );
    CREATE INDEX left_out_by_run ON left_out (run);
    -- Downloads that are halfway.
    CREATE TABLE parts (
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        site    INTEGER NOT NULL REFERENCES plans (site) ON DELETE CASCADE,
        path    TEXT NOT NULL,
        version TEXT NOT NULL DEFAULT '',
        UNIQUE (site, path)
    );
"];

words! { Kind { File = "file", Folder = "folder", Link = "link", } }

words! {
    /// When a copy starts on its own.
    Every { Day = "day", Week = "week", Never = "never", }
}

words! {
    State {
        Running = "running",
        /// Everything on the server is in it.
        Done = "done",
        /// It ended, but something could not be copied or looked at.
        Incomplete = "incomplete",
        /// Halfway. The next one goes on from there.
        Stopped = "stopped",
    }
}

/// What is copied of a site, where, and when.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Plan {
    pub site: i64,
    /// Its `address`: the site can be pointed at another one.
    pub server: String,
    /// The folder of the server.
    pub remote: String,
    /// The one of this computer.
    pub folder: String,
    pub every: Every,
    /// From 1, Monday, to 7. Only for the ones of each week.
    pub weekday: i8,
    /// Of the day, in the time zone of this computer.
    pub minute: i16,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Run {
    pub id: i64,
    #[serde(skip)]
    pub folder: String,
    pub state: State,
    /// In seconds since 1970.
    pub started: i64,
    pub finished: Option<i64>,
    /// Files on the server.
    pub checked: u64,
    /// Downloaded.
    pub bytes: u64,
    pub added: u64,
    pub changed: u64,
    pub removed: u64,
    /// So many files are not on the server any more that nothing was taken out of the copy.
    pub missing: u64,
    pub failed: u64,
    pub skipped: u64,
    /// Why it stopped.
    pub problem: Option<Problem>,
}

/// A file as the last copy left it.
#[derive(Clone, Debug, PartialEq)]
pub struct Known {
    pub id: i64,
    pub path: String,
    pub local: String,
    pub kind: Kind,
    pub size: u64,
    pub modified: i64,
    pub mode: Option<u32>,
    pub target: Option<String>,
    /// It had just changed when it was copied: it may have changed again without its date showing it.
    pub recent: bool,
    pub since: i64,
    /// Whether what is on this computer is still what was downloaded. The store does not know: whoever reads it looks.
    pub intact: bool,
}

/// A content that some copy had, wherever it is now.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Version {
    pub id: i64,
    pub path: String,
    pub kind: Kind,
    pub size: u64,
    pub modified: i64,
    #[serde(skip)]
    pub mode: Option<u32>,
    /// From the folder of the plan.
    #[serde(skip)]
    pub place: String,
    /// The last copy has it, and it is known to be the same on the server if its date is.
    #[serde(skip)]
    pub current: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum What {
    Added,
    Changed,
    Removed,
}

/// What a copy found different from the one before.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Change {
    pub what: What,
    /// What there is to bring back: what there was before if it changed or was deleted, and otherwise the file itself.
    pub version: i64,
    pub path: String,
    pub size: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LeftOut {
    pub path: String,
    pub problem: Problem,
    /// It is not worth copying. Otherwise, it could not be.
    pub chosen: bool,
}

/// Where the old file of a new one goes.
pub enum Old {
    /// There was none, or its content is lost.
    None,
    /// To the history.
    Kept,
    /// It arrived in this same copy: nobody has seen it.
    Dropped,
}

pub struct Store(Connection);

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        Ok(Self(stowbay_database::open(path, MIGRATIONS)?))
    }

    pub fn plan(&self, site: i64) -> Result<Option<Plan>> {
        self.0.query_row("SELECT * FROM plans WHERE site = ?1", [site], read_plan).optional()
    }

    pub fn plans(&self) -> Result<Vec<Plan>> {
        self.0.prepare("SELECT * FROM plans")?.query_map([], read_plan)?.collect()
    }

    pub fn save(&self, plan: &Plan) -> Result<()> {
        self.0.execute(
            "INSERT INTO plans (site, server, remote, folder, every, weekday, minute) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT (site) DO UPDATE SET server = ?2, folder = ?4, every = ?5, weekday = ?6, minute = ?7",
            params![plan.site, plan.server, plan.remote, plan.folder, plan.every, plan.weekday, plan.minute],
        )?;
        Ok(())
    }

    /// The files stay where they are.
    pub fn forget(&self, site: i64) -> Result<()> {
        self.0.execute("DELETE FROM plans WHERE site = ?1", [site])?;
        Ok(())
    }

    /// Starts a copy, or goes on with the last one if it did not end. `folder` is for a new one.
    pub fn begin(&mut self, site: i64, folder: &str, now: i64) -> Result<Run> {
        let step = self.0.transaction()?;
        let last: Option<(i64, State, Option<i64>)> = step
            .query_row("SELECT id, state, finished FROM runs WHERE site = ?1 ORDER BY id DESC LIMIT 1", [site], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?))
            })
            .optional()?;
        let id = if let Some((id, state @ (State::Running | State::Stopped), closed)) = last {
            if state == State::Running && closed.is_none() {
                // The computer lost power: the end of what was arriving may not have reached the disk.
                step.execute("UPDATE parts SET version = '' WHERE site = ?1", [site])?;
            }
            step.execute(
                "UPDATE runs SET state = 'running', started = ?2, finished = NULL, problem = NULL, detail = NULL,
                                 missing = 0 WHERE id = ?1",
                [id, now],
            )?;
            step.execute("DELETE FROM left_out WHERE run = ?1", [id])?;
            id
        } else {
            step.execute(
                "INSERT INTO runs (site, folder, state, started) VALUES (?1, ?2, 'running', ?3)",
                params![site, folder, now],
            )?;
            step.last_insert_rowid()
        };
        step.commit()?;
        // From here on, the files move. If the power goes, this copy and its folder have to be known.
        self.0.query_row("PRAGMA wal_checkpoint(FULL)", [], |_| Ok(()))?;
        self.run(id)?.ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    /// The app is closing. The copies that are running go on the next time, also with what was halfway.
    pub fn close(&self, now: i64) -> Result<()> {
        self.0.execute("UPDATE runs SET finished = ?1 WHERE state = 'running'", [now])?;
        Ok(())
    }

    pub fn run(&self, id: i64) -> Result<Option<Run>> {
        self.0.query_row(&format!("{RUNS} WHERE id = ?1"), [id], read_run).optional()
    }

    /// The last one first.
    pub fn runs(&self, site: i64) -> Result<Vec<Run>> {
        self.0.prepare(&format!("{RUNS} WHERE site = ?1 ORDER BY id DESC"))?.query_map([site], read_run)?.collect()
    }

    /// When the last copy that saw everything began.
    pub fn last_done(&self, site: i64) -> Result<i64> {
        self.0.query_row("SELECT ifnull(max(started), 0) FROM runs WHERE site = ?1 AND state = 'done'", [site], |row| {
            row.get(0)
        })
    }

    /// What the copy has now.
    pub fn known(&self, site: i64) -> Result<Vec<Known>> {
        self.0
            .prepare("SELECT * FROM files WHERE site = ?1 AND until IS NULL")?
            .query_map([site], |row| {
                Ok(Known {
                    id: row.get("id")?,
                    path: row.get("path")?,
                    local: row.get("local")?,
                    kind: row.get("kind")?,
                    size: count(row, "size")?,
                    modified: row.get("modified")?,
                    mode: row.get("mode")?,
                    target: row.get("target")?,
                    recent: row.get("recent")?,
                    since: row.get("since")?,
                    intact: true,
                })
            })?
            .collect()
    }

    /// The download of a file: its number, and the content that is halfway. The same one if it had started before.
    pub fn part(&self, site: i64, path: &str) -> Result<(i64, String)> {
        self.0
            .prepare_cached(
                "INSERT INTO parts (site, path) VALUES (?1, ?2)
             ON CONFLICT (site, path) DO UPDATE SET path = path RETURNING id, version",
            )?
            .query_row(params![site, path], |row| Ok((row.get(0)?, row.get(1)?)))
    }

    /// What is halfway is of this content.
    pub fn start_part(&self, id: i64, version: &str) -> Result<()> {
        self.0.prepare_cached("UPDATE parts SET version = ?2 WHERE id = ?1")?.execute(params![id, version])?;
        Ok(())
    }

    pub fn forget_parts(&self, site: i64) -> Result<()> {
        self.0.execute("DELETE FROM parts WHERE site = ?1", [site])?;
        Ok(())
    }

    /// Folders and links that are new, and permissions that changed.
    pub fn note(
        &mut self,
        site: i64,
        run: i64,
        new: &[(String, String, Seen)],
        modes: &[(i64, Option<u32>)],
    ) -> Result<()> {
        let step = self.0.transaction()?;
        for (path, local, seen) in new {
            insert(&step, site, run, path, local, seen, false)?;
        }
        for (id, mode) in modes {
            step.prepare_cached("UPDATE files SET mode = ?2 WHERE id = ?1")?.execute(params![id, mode])?;
        }
        step.commit()
    }

    /// A file arrived with another content, and is already in its place. `received` are its bytes.
    pub fn arrived(&mut self, site: i64, run: i64, file: &Get, old: Old, recent: bool, received: u64) -> Result<()> {
        let step = self.0.transaction()?;
        if let Some(known) = &file.old {
            match old {
                Old::Kept => step.execute("UPDATE files SET until = ?2 WHERE id = ?1", [known.id, run])?,
                Old::None | Old::Dropped => step.execute("DELETE FROM files WHERE id = ?1", [known.id])?,
            };
        }
        insert(&step, site, run, &file.path, &file.local, &file.seen, recent)?;
        finish_part(&step, site, run, &file.path, received)?;
        step.commit()
    }

    /// A file arrived with the same content it had.
    pub fn same(&mut self, site: i64, run: i64, known: &Known, seen: &Seen, recent: bool, received: u64) -> Result<()> {
        let step = self.0.transaction()?;
        step.execute(
            "UPDATE files SET modified = ?2, mode = ?3, recent = ?4 WHERE id = ?1",
            params![known.id, seen.modified, seen.mode, recent],
        )?;
        finish_part(&step, site, run, &known.path, received)?;
        step.commit()
    }

    /// Something is not in the copy any more.
    pub fn gone(&self, run: i64, known: &Known, old: &Old) -> Result<()> {
        match old {
            Old::Kept => {
                self.0.prepare_cached("UPDATE files SET until = ?2 WHERE id = ?1")?.execute([known.id, run])?
            }
            Old::None | Old::Dropped => {
                self.0.prepare_cached("DELETE FROM files WHERE id = ?1")?.execute([known.id])?
            }
        };
        Ok(())
    }

    pub fn leave_out(&mut self, run: i64, paths: &[LeftOut]) -> Result<()> {
        let step = self.0.transaction()?;
        for LeftOut { path, problem, chosen } in paths {
            step.prepare_cached("INSERT INTO left_out (run, path, code, detail, chosen) VALUES (?1, ?2, ?3, ?4, ?5)")?
                .execute(params![run, path, problem.code, problem.detail, chosen])?;
        }
        step.commit()
    }

    /// Writes down how a copy ended. `checked` is None if it did not get to see the whole server.
    pub fn finish(
        &mut self,
        id: i64,
        state: State,
        now: i64,
        checked: Option<u64>,
        missing: u64,
        problem: Option<&Problem>,
    ) -> Result<()> {
        let step = self.0.transaction()?;
        step.execute(
            "UPDATE runs SET state = ?2, finished = ?3, checked = ifnull(?4, checked), missing = ?5, problem = ?6,
                             detail = ?7 WHERE id = ?1",
            params![
                id,
                state,
                now,
                checked.map(|checked| checked as i64),
                missing as i64,
                problem.map(|problem| &problem.code),
                problem.map(|problem| &problem.detail)
            ],
        )?;
        for (column, what) in [("added", What::Added), ("changed", What::Changed), ("removed", What::Removed)] {
            let count = format!("UPDATE runs SET {column} = (SELECT count(*) FROM ({})) WHERE id = ?1", changes(what));
            step.execute(&count, [id])?;
        }
        step.commit()
    }

    /// What a copy found, up to `most`.
    pub fn changes(&self, run: i64, most: usize) -> Result<Vec<Change>> {
        let mut found = Vec::new();
        for what in [What::Added, What::Changed, What::Removed] {
            let query = format!("{} ORDER BY path LIMIT ?2", changes(what));
            let read =
                |row: &Row<'_>| Ok(Change { what, version: row.get(0)?, path: row.get(1)?, size: count(row, "size")? });
            let left = most - found.len();
            found.extend(self.0.prepare(&query)?.query_map([run, left as i64], read)?.collect::<Result<Vec<_>>>()?);
        }
        Ok(found)
    }

    pub fn left_out(&self, run: i64, most: usize) -> Result<Vec<LeftOut>> {
        self.0
            .prepare("SELECT * FROM left_out WHERE run = ?1 ORDER BY chosen, path LIMIT ?2")?
            .query_map([run, most as i64], |row| {
                let problem = Problem { code: row.get("code")?, detail: row.get("detail")? };
                Ok(LeftOut { path: row.get("path")?, problem, chosen: row.get("chosen")? })
            })?
            .collect()
    }

    /// What a copy had in a folder, folders first.
    pub fn folder(&self, run: i64, folder: &str) -> Result<Vec<Version>> {
        let inside = join(folder, "");
        self.0
            .prepare(&format!(
                "{VERSIONS} AND substr(path, 1, length(?2)) = ?2 AND instr(substr(path, length(?2) + 1), '/') = 0
                 ORDER BY kind <> 'folder', path COLLATE NOCASE"
            ))?
            .query_map(params![run, inside], read_version)?
            .collect()
    }

    /// Everything that a copy had inside a folder.
    pub fn inside(&self, run: i64, folder: &str) -> Result<Vec<Version>> {
        self.0
            .prepare(&format!("{VERSIONS} AND substr(path, 1, length(?2)) = ?2 ORDER BY path"))?
            .query_map(params![run, join(folder, "")], read_version)?
            .collect()
    }

    pub fn version(&self, site: i64, id: i64) -> Result<Option<Version>> {
        let query = "SELECT files.*, runs.folder FROM files LEFT JOIN runs ON runs.id = until
                     WHERE files.site = ?1 AND files.id = ?2";
        self.0.query_row(query, [site, id], read_version).optional()
    }

    /// Bytes of all that is kept.
    pub fn size(&self, site: i64) -> Result<u64> {
        self.0.query_row("SELECT ifnull(sum(size), 0) AS size FROM files WHERE site = ?1", [site], |row| {
            count(row, "size")
        })
    }

    /// The databases that other tools left on the server, the newest first.
    pub fn dumps(&self, site: i64) -> Result<Vec<(String, i64)>> {
        self.0
            .prepare(
                "SELECT path, modified FROM files WHERE site = ?1 AND until IS NULL AND kind = 'file'
                 AND (path LIKE '%.sql' OR path LIKE '%.sql.%' OR path LIKE '%-db%.%') ORDER BY modified DESC",
            )?
            .query_map([site], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect()
    }

    /// The copies that can go: the ones of more than 30 days, but never the last five complete ones nor what comes
    /// after them.
    pub fn old_runs(&self, site: i64, now: i64) -> Result<Vec<(i64, String)>> {
        self.0
            .prepare(
                "SELECT id, folder FROM runs WHERE site = ?1
                 AND id < (SELECT min(id) FROM (SELECT id FROM runs WHERE site = ?1 AND state = 'done'
                                                ORDER BY id DESC LIMIT ?2) HAVING count(*) = ?2)
                 AND NOT EXISTS (SELECT 1 FROM runs AS kept WHERE kept.site = ?1 AND kept.id <= runs.id
                                 AND kept.finished >= ?3)
                 ORDER BY id",
            )?
            .query_map([site, ALWAYS, now - DAYS * 24 * 60 * 60], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect()
    }

    /// Forgets a copy, and what only the ones before it had. The files go first.
    pub fn forget_run(&mut self, id: i64) -> Result<()> {
        let step = self.0.transaction()?;
        step.execute("DELETE FROM files WHERE site = (SELECT site FROM runs WHERE id = ?1) AND until <= ?1", [id])?;
        step.execute("DELETE FROM runs WHERE id = ?1", [id])?;
        step.commit()
    }
}

/// What the copy `?1` had. What is not in the last one is in the folder of the copy that found it was not there.
const VERSIONS: &str = "SELECT files.*, later.folder FROM files LEFT JOIN runs AS later ON later.id = until
    WHERE files.site = (SELECT site FROM runs WHERE id = ?1) AND since <= ?1 AND (until IS NULL OR until > ?1)";

const RUNS: &str = "SELECT *, (SELECT count(*) FROM left_out WHERE run = runs.id AND NOT chosen) AS failed,
    (SELECT count(*) FROM left_out WHERE run = runs.id AND chosen) AS skipped FROM runs";

/// The files that the copy `?1` found different: the version to bring back, the path and the size.
fn changes(what: What) -> &'static str {
    match what {
        What::Added => {
            "SELECT id, path, size FROM files WHERE site = (SELECT site FROM runs WHERE id = ?1) AND since = ?1
             AND kind = 'file' AND NOT EXISTS (SELECT 1 FROM files AS old WHERE old.site = files.site
             AND old.until = ?1 AND old.path = files.path AND old.kind = 'file')"
        }
        What::Changed => {
            "SELECT files.id AS id, files.path AS path, new.size AS size FROM files JOIN files AS new
             ON new.site = files.site AND new.since = ?1 AND new.path = files.path AND new.kind = 'file'
             WHERE files.site = (SELECT site FROM runs WHERE id = ?1) AND files.until = ?1 AND files.kind = 'file'"
        }
        What::Removed => {
            "SELECT id, path, size FROM files WHERE site = (SELECT site FROM runs WHERE id = ?1) AND until = ?1
             AND kind = 'file' AND NOT EXISTS (SELECT 1 FROM files AS new WHERE new.site = files.site
             AND new.since = ?1 AND new.path = files.path AND new.kind = 'file')"
        }
    }
}

fn insert(db: &Connection, site: i64, run: i64, path: &str, local: &str, seen: &Seen, recent: bool) -> Result<()> {
    db.prepare_cached(
        "INSERT INTO files (site, path, local, kind, size, modified, mode, target, recent, since)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
    )?
    .execute(params![
        site,
        path,
        local,
        seen.kind,
        seen.size as i64,
        seen.modified,
        seen.mode,
        seen.target,
        recent,
        run
    ])?;
    Ok(())
}

fn finish_part(db: &Connection, site: i64, run: i64, path: &str, received: u64) -> Result<()> {
    db.prepare_cached("DELETE FROM parts WHERE site = ?1 AND path = ?2")?.execute(params![site, path])?;
    db.prepare_cached("UPDATE runs SET bytes = bytes + ?2 WHERE id = ?1")?.execute([run, received as i64])?;
    Ok(())
}

fn count(row: &Row<'_>, column: &str) -> Result<u64> {
    row.get::<_, i64>(column).map(|count| count.max(0) as u64)
}

fn read_plan(row: &Row<'_>) -> Result<Plan> {
    Ok(Plan {
        site: row.get("site")?,
        server: row.get("server")?,
        remote: row.get("remote")?,
        folder: row.get("folder")?,
        every: row.get("every")?,
        weekday: row.get("weekday")?,
        minute: row.get("minute")?,
    })
}

fn read_run(row: &Row<'_>) -> Result<Run> {
    let code: Option<String> = row.get("problem")?;
    let detail: Option<String> = row.get("detail")?;
    Ok(Run {
        id: row.get("id")?,
        folder: row.get("folder")?,
        state: row.get("state")?,
        started: row.get("started")?,
        finished: row.get("finished")?,
        checked: count(row, "checked")?,
        bytes: count(row, "bytes")?,
        added: count(row, "added")?,
        changed: count(row, "changed")?,
        removed: count(row, "removed")?,
        missing: count(row, "missing")?,
        failed: count(row, "failed")?,
        skipped: count(row, "skipped")?,
        problem: code.map(|code| Problem { code, detail: detail.unwrap_or_default() }),
    })
}

fn read_version(row: &Row<'_>) -> Result<Version> {
    let (local, later): (String, Option<String>) = (row.get("local")?, row.get("folder")?);
    Ok(Version {
        id: row.get("id")?,
        path: row.get("path")?,
        kind: row.get("kind")?,
        size: count(row, "size")?,
        modified: row.get("modified")?,
        mode: row.get("mode")?,
        current: later.is_none() && !row.get::<_, bool>("recent")?,
        place: match later {
            Some(folder) => format!("{HISTORY}/{folder}/{local}"),
            None => format!("{CURRENT}/{local}"),
        },
    })
}

/// The mirror of the server. Anyone can open it without Stowbay.
pub const CURRENT: &str = "current";
/// What each copy replaced or took out, by date.
pub const HISTORY: &str = "history";

#[cfg(test)]
mod tests {
    use super::*;

    const DAY: i64 = 24 * 60 * 60;

    fn store() -> Store {
        let store = Store::open(Path::new(":memory:")).unwrap();
        for site in [1, 2] {
            let plan = Plan {
                site,
                server: "demo@one:21".into(),
                remote: "/".into(),
                folder: "C:/copies".into(),
                every: Every::Day,
                weekday: 1,
                minute: 180,
            };
            store.save(&plan).unwrap();
        }
        store
    }

    fn get(store: &Store, site: i64, path: &str, size: u64) -> Get {
        let seen = Seen { kind: Kind::File, size, modified: 0, mode: None, target: None };
        let old = store.known(site).unwrap().into_iter().find(|file| file.path == path);
        Get { path: path.into(), local: path[1..].into(), seen, old, repair: false }
    }

    fn put(store: &mut Store, site: i64, run: i64, path: &str, size: u64) {
        let file = get(store, site, path, size);
        store.arrived(site, run, &file, Old::Kept, false, size).unwrap();
    }

    fn remove(store: &Store, site: i64, run: i64, path: &str) {
        store.gone(run, get(store, site, path, 0).old.as_ref().unwrap(), &Old::Kept).unwrap();
    }

    fn end(store: &mut Store, run: i64, state: State, now: i64) {
        store.finish(run, state, now, Some(9), 0, None).unwrap();
    }

    fn places(versions: Vec<Version>) -> Vec<(String, u64)> {
        versions.into_iter().map(|version| (version.place, version.size)).collect()
    }

    #[test]
    fn goes_back_to_any_copy() {
        let mut store = store();
        let first = store.begin(1, "one", 100).unwrap().id;
        for (path, size) in [("/a", 1), ("/b", 1), ("/c", 1)] {
            put(&mut store, 1, first, path, size);
        }
        end(&mut store, first, State::Done, 110);
        // Another site in between.
        let other = store.begin(2, "other", 120).unwrap().id;
        put(&mut store, 2, other, "/a", 7);
        end(&mut store, other, State::Done, 130);
        let second = store.begin(1, "two", 200).unwrap().id;
        put(&mut store, 1, second, "/a", 2);
        put(&mut store, 1, second, "/d", 2);
        remove(&store, 1, second, "/b");
        end(&mut store, second, State::Done, 210);
        let third = store.begin(1, "three", 300).unwrap().id;
        put(&mut store, 1, third, "/a", 3);
        put(&mut store, 1, third, "/b", 3);
        end(&mut store, third, State::Done, 310);

        let at = |run| places(store.inside(run, "/").unwrap());
        let is = |list: &[(&str, u64)]| list.iter().map(|(place, size)| (place.to_string(), *size)).collect::<Vec<_>>();
        assert_eq!(at(first), is(&[("history/two/a", 1), ("history/two/b", 1), ("current/c", 1)]));
        assert_eq!(at(second), is(&[("history/three/a", 2), ("current/c", 1), ("current/d", 2)]));
        assert_eq!(at(third), is(&[("current/a", 3), ("current/b", 3), ("current/c", 1), ("current/d", 2)]));
        assert_eq!(at(other), is(&[("current/a", 7)]));

        let found: Vec<_> = store.changes(second, 9).unwrap().into_iter().map(|c| (c.what, c.path, c.size)).collect();
        let expected = [(What::Added, "/d", 2), (What::Changed, "/a", 2), (What::Removed, "/b", 1)];
        assert_eq!(found, expected.map(|(what, path, size)| (what, path.to_string(), size)));
        let run = store.run(second).unwrap().unwrap();
        assert_eq!((run.added, run.changed, run.removed, run.bytes), (1, 1, 1, 4));
        // What there is to bring back of something that changed is what there was before.
        let before = store.version(1, store.changes(second, 9).unwrap()[1].version).unwrap().unwrap();
        assert_eq!((before.place.as_str(), before.size), ("history/two/a", 1));
        assert_eq!(store.size(1).unwrap(), 1 + 1 + 1 + 2 + 2 + 3 + 3);
    }

    #[test]
    fn goes_on_with_the_one_that_did_not_end() {
        let mut store = store();
        let run = store.begin(1, "one", 100).unwrap();
        assert_eq!(store.part(1, "/big").unwrap(), store.part(1, "/big").unwrap());
        store.start_part(store.part(1, "/big").unwrap().0, "v1").unwrap();
        store.finish(run.id, State::Stopped, 110, None, 0, Some(&Problem::new("login"))).unwrap();
        let again = store.begin(1, "two", 200).unwrap();
        assert_eq!((again.id, again.folder.as_str(), again.started, again.problem), (run.id, "one", 200, None));
        assert_eq!(store.part(1, "/big").unwrap().1, "v1");
        end(&mut store, run.id, State::Incomplete, 210);
        assert_eq!(store.last_done(1).unwrap(), 0);
        assert_ne!(store.begin(1, "three", 300).unwrap().id, run.id);
    }

    #[test]
    fn goes_on_with_what_was_halfway_only_if_it_is_whole() {
        let mut store = store();
        let run = store.begin(1, "one", 100).unwrap().id;
        let version = |store: &Store| store.part(1, "/big").unwrap().1;
        store.start_part(store.part(1, "/big").unwrap().0, "v1").unwrap();
        store.close(110).unwrap();
        assert_eq!(store.begin(1, "two", 200).unwrap().id, run);
        assert_eq!(version(&store), "v1");
        // Nobody closed it.
        assert_eq!(store.begin(1, "three", 300).unwrap().id, run);
        assert_eq!(version(&store), "");
    }

    #[test]
    fn a_copy_that_began_is_known_without_power() {
        let folder = std::env::temp_dir().join(format!("stowbay-begin-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        let (path, left) = (folder.join("backups.db"), folder.join("left.db"));
        let mut open = Store::open(&path).unwrap();
        open.save(&store().plan(1).unwrap().unwrap()).unwrap();
        let run = open.begin(1, "one", 100).unwrap();
        // Without its log, that is what may be lost.
        std::fs::copy(&path, &left).unwrap();
        assert_eq!(Store::open(&left).unwrap().run(run.id).unwrap(), Some(run));
        drop(open);
        std::fs::remove_dir_all(folder).unwrap();
    }

    /// The person may be looking at a version while the copies go on.
    #[test]
    fn a_number_is_not_used_twice() {
        let mut store = store();
        let run = store.begin(1, "one", 100).unwrap().id;
        put(&mut store, 1, run, "/a", 1);
        let old = store.known(1).unwrap().remove(0);
        store.gone(run, &old, &Old::None).unwrap();
        put(&mut store, 1, run, "/b", 1);
        assert_eq!(store.version(1, old.id).unwrap(), None);
    }

    #[test]
    fn shows_one_folder() {
        let mut store = store();
        let run = store.begin(1, "one", 100).unwrap().id;
        for path in ["/web/b.php", "/web/A.php", "/web%/x", "/web/deep/c", "/a"] {
            put(&mut store, 1, run, path, 1);
        }
        let seen = Seen { kind: Kind::Folder, size: 0, modified: 0, mode: None, target: None };
        store.note(1, run, &[("/web/deep".into(), "web/deep".into(), seen)], &[]).unwrap();
        let names =
            |folder| store.folder(run, folder).unwrap().into_iter().map(|version| version.path).collect::<Vec<_>>();
        assert_eq!(names("/web"), ["/web/deep", "/web/A.php", "/web/b.php"]);
        assert_eq!(names("/"), ["/a"]);
        assert_eq!(store.inside(run, "/web").unwrap().len(), 4);
    }

    #[test]
    fn cleans_only_what_nobody_can_miss() {
        let mut store = store();
        let mut runs = Vec::new();
        for i in 0..8 {
            let run = store.begin(1, &format!("run {i}"), i * DAY).unwrap().id;
            put(&mut store, 1, run, "/a", i as u64 + 1);
            // The fourth one did not see everything.
            end(&mut store, run, if i == 3 { State::Incomplete } else { State::Done }, i * DAY + 1);
            runs.push(run);
        }
        let old =
            |store: &Store, now| -> Vec<_> { store.old_runs(1, now).unwrap().into_iter().map(|run| run.0).collect() };
        // All of them have less than 30 days.
        assert!(old(&store, 20 * DAY).is_empty());
        // The five complete ones are the last four and the third.
        assert_eq!(old(&store, 90 * DAY), runs[..2]);
        // Two of them have more than 30 days.
        assert_eq!(old(&store, 31 * DAY + 2), runs[..2]);
        assert_eq!(old(&store, 30 * DAY + 2), runs[..1]);
        assert!(store.old_runs(2, 90 * DAY).unwrap().is_empty());

        for run in old(&store, 90 * DAY) {
            store.forget_run(run).unwrap();
        }
        assert_eq!(places(store.inside(runs[2], "/").unwrap()), [("history/run 3/a".to_string(), 3)]);
        // What the oldest one says that changed can still be brought back.
        assert_eq!(store.changes(runs[2], 9).unwrap()[0].what, What::Changed);
        assert_eq!(store.runs(1).unwrap().len(), 6);
        // With fewer than five complete ones, there is nothing to clean.
        assert!(old(&store, 900 * DAY).is_empty());
    }
}
