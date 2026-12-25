//! One copy, from the first folder to the last file.

use std::collections::HashSet;
use std::io::ErrorKind;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};

use stowbay_engine::{Connection, Error, Problem};
use tokio::task::spawn_blocking;

use crate::compare::{Clock, Differences, Get, compare};
use crate::disk::{self, Disk, missing_is_fine};
use crate::now;
use crate::pool::{Failure, Halt, Line, Task, work};
use crate::progress::Meter;
use crate::scan::{scan, witnesses};
use crate::store::{Kind, Known, LeftOut, Old, Plan, Run, State, Store, What};

const HOUR: i64 = 60 * 60;
/// From this size on, it is worth finding out whether a file can be continued.
const BIG: u64 = 1 << 20;
/// What is left free on the disk.
const MARGIN: u64 = 200 << 20;
/// If more files than these are not on the server any more, and they are more than one in ten, the person decides.
const MANY: u64 = 10;
const ONE_IN: u64 = 10;

/// What a copy needs. Everyone that works in it shares it.
pub struct Copy {
    pub plan: Plan,
    pub run: Run,
    pub store: Arc<Mutex<Store>>,
    pub disk: Disk,
    pub line: Arc<Line>,
    pub meter: Arc<Meter>,
    failed: Mutex<Vec<LeftOut>>,
}

/// How a copy ended.
struct End {
    checked: u64,
    /// So many files are not there that they were not taken out.
    missing: u64,
}

fn lock(store: &Mutex<Store>) -> MutexGuard<'_, Store> {
    store.lock().unwrap_or_else(|e| e.into_inner())
}

fn database(e: rusqlite::Error) -> Problem {
    Problem::with("database", e)
}

/// Works with the disk without holding up the network. It is always finished, even if nobody waits for it.
async fn on_disk<T: Send + 'static>(work: impl FnOnce() -> Result<T, Failure> + Send + 'static) -> Result<T, Failure> {
    spawn_blocking(work).await.unwrap_or_else(|e| Err(Failure::All(Problem::with("unexpected", e))))
}

fn halt(failure: Failure) -> Halt {
    Halt::Problem(match failure {
        Failure::One(e) => Problem::from(&e),
        Failure::All(problem) => problem,
    })
}

impl Copy {
    /// `accept` says that the person knows that many files were deleted from the server.
    pub async fn make(
        plan: Plan,
        store: Arc<Mutex<Store>>,
        line: Arc<Line>,
        meter: Arc<Meter>,
        accept: bool,
    ) -> rusqlite::Result<Run> {
        let started = now();
        let name = jiff::ZonedDateTime::now().strftime("%Y-%m-%d %H.%M.%S").to_string();
        let run = lock(&store).begin(plan.site, &name, started)?;
        meter.change(|progress| progress.run = Some(run.id));
        let disk = Disk::new(Path::new(&plan.folder), run.id, &run.folder);
        let copy = Arc::new(Self { plan, run, store, disk, line, meter, failed: Mutex::default() });
        let result = copy.clone().go(accept).await;
        copy.finish(result)
    }

    async fn go(self: Arc<Self>, accept: bool) -> Result<End, Halt> {
        let copy = self.clone();
        let (known, last) = on_disk(move || {
            if !copy.disk.is_there() {
                return Err(Failure::All(Problem::new("noFolder")));
            }
            let store = lock(&copy.store);
            let known = store.known(copy.plan.site).map_err(database).map_err(Failure::All)?;
            let last = store.last_done(copy.plan.site).map_err(database).map_err(Failure::All)?;
            drop(store);
            // What the person changed or deleted is downloaded again.
            let look = |mut file: Known| {
                file.intact = copy.disk.is_intact(&file);
                file
            };
            Ok((known.into_iter().map(look).collect::<Vec<_>>(), last))
        })
        .await
        .map_err(halt)?;

        let had = known.iter().filter(|file| file.kind == Kind::File).count() as u64;
        let had_inside = witnesses(known.iter().map(|file| file.path.as_str()));
        let seen = scan(self.line.clone(), &self.plan.remote, true, had_inside, self.meter.clone()).await;
        let (mut scan, left_out) = seen?;
        lock(&self.store).leave_out(self.run.id, &left_out).map_err(|e| Halt::Problem(database(e)))?;
        let checked = scan.seen.values().filter(|seen| seen.kind == Kind::File).count() as u64;
        let clock = Clock { now: now(), last };
        let found = compare(known, &mut scan, &self.plan.remote, clock);
        let Differences { get, mut note, modes, replaced, gone } = found;

        let copy = self.clone();
        let needed: u64 = get.iter().map(|file| file.seen.size).sum();
        on_disk(move || {
            // Only if it is known: some network disks do not say it.
            if let Ok(available) = copy.disk.available()
                && needed > 0
                && available < needed + MARGIN
            {
                return Err(Failure::All(Problem::with("noSpace", format!("{needed} {available}"))));
            }
            let stay = copy.take_out(&replaced)?;
            note.retain(|(path, ..)| !stay.contains(path));
            for (path, local, seen) in &note {
                if seen.kind == Kind::Folder
                    && let Err(e) = copy.disk.make_folder(local)
                {
                    copy.fail_on_disk(path, e)?;
                }
            }
            let noted = lock(&copy.store).note(copy.plan.site, copy.run.id, &note, &modes);
            noted.map_err(database).map_err(Failure::All)
        })
        .await
        .map_err(halt)?;

        self.meter.change(|progress| {
            progress.files = Some(get.len() as u64);
            progress.bytes = needed;
        });
        if !get.is_empty() {
            work(self.clone(), self.line.clone(), get).await?;
        }

        let files = gone.iter().filter(|file| file.kind == Kind::File).count() as u64;
        if !accept && files > MANY && files * ONE_IN > had {
            return Ok(End { checked, missing: files });
        }
        let copy = self.clone();
        on_disk(move || copy.take_out(&gone)).await.map_err(halt)?;
        Ok(End { checked, missing: 0 })
    }

    /// Takes things out of the copy. The files go to the history, before the folders that they are in. Returns the paths
    /// that it could not.
    fn take_out(&self, known: &[Known]) -> Result<HashSet<String>, Failure> {
        let mut stay = HashSet::new();
        let mut known: Vec<_> = known.iter().collect();
        known.sort_by_key(|file| (file.kind == Kind::Folder, std::cmp::Reverse(file.path.len())));
        for file in known {
            let store = lock(&self.store);
            match self.disk.set_aside(file) {
                Ok(old) => store.gone(self.run.id, file, &old).map_err(database).map_err(Failure::All)?,
                Err(e) => {
                    self.fail_on_disk(&file.path, e)?;
                    stay.insert(file.path.clone());
                }
            }
        }
        Ok(stay)
    }

    /// Only if the disk is still good for the others.
    fn fail_on_disk(&self, path: &str, e: std::io::Error) -> Result<(), Failure> {
        match self.explain(e) {
            Failure::One(e) => self.fail_path(path, Problem::from(&e)),
            all => return Err(all),
        }
        Ok(())
    }

    /// Whether an error of the disk is only of one file.
    fn explain(&self, e: std::io::Error) -> Failure {
        if e.kind() == ErrorKind::StorageFull {
            return Failure::All(Problem::with("noSpace", ""));
        }
        if !self.disk.is_there() {
            return Failure::All(Problem::new("noFolder"));
        }
        Failure::One(Error::Io(e))
    }

    fn fail_path(&self, path: &str, problem: Problem) {
        let failed = LeftOut { path: path.into(), problem, chosen: false };
        self.failed.lock().unwrap_or_else(|e| e.into_inner()).push(failed);
    }

    /// A file is complete on this computer: it goes to its place, if it is not the one that was there.
    fn receive(&self, mut file: Get, whole: &Path) -> Result<(), Failure> {
        let explain = |e| self.explain(e);
        let size = std::fs::metadata(whole).map_err(explain)?.len();
        file.seen.size = size;
        let recent = file.seen.modified > now() - HOUR;
        let (site, run) = (self.plan.site, self.run.id);
        if let Some(old) = &file.old {
            let here = self.disk.current(&old.local);
            // The power may have gone just after giving it the date that it has now.
            let is_ours = self.disk.is_intact(old) || disk::is_intact(&here, size, file.seen.modified);
            // Someone saved it again without changing it, or only its date was in doubt.
            let same = old.size == size
                && (is_ours || file.repair && here.is_file())
                && disk::same_content(&here, whole).map_err(explain)?;
            if same || file.repair && old.size == size {
                let mut store = lock(&self.store);
                // Before the file: if the power goes in between, the next copy repairs it and the ones of before keep it.
                store.same(site, run, old, &file.seen, recent, size).map_err(database).map_err(Failure::All)?;
                if !same {
                    return self.disk.place(whole, &old.local, file.seen.modified).map_err(explain);
                }
                disk::date(&here, file.seen.modified).map_err(explain)?;
                return std::fs::remove_file(whole).map_err(explain);
            }
        }
        // Held while the files move, so that what is being restored finds each one in its place.
        let mut store = lock(&self.store);
        let old = match &file.old {
            Some(old) => self.disk.set_aside(old).map_err(explain)?,
            None => Old::None,
        };
        self.disk.place(whole, &file.local, file.seen.modified).map_err(explain)?;
        store.arrived(site, run, &file, old, recent, size).map_err(database).map_err(Failure::All)
    }

    /// Writes down how it ended and, if nothing is missing, cleans what is too old.
    fn finish(&self, result: Result<End, Halt>) -> rusqlite::Result<Run> {
        let mut store = lock(&self.store);
        let id = self.run.id;
        let failed = std::mem::take(&mut *self.failed.lock().unwrap_or_else(|e| e.into_inner()));
        store.leave_out(id, &failed)?;
        match result {
            Err(halt) => {
                let problem = match &halt {
                    Halt::Stopped => None,
                    Halt::Problem(problem) => Some(problem),
                };
                store.finish(id, State::Stopped, now(), None, 0, problem)?;
            }
            Ok(End { checked, missing }) => {
                let whole = missing == 0 && store.run(id)?.is_some_and(|run| run.failed == 0);
                let state = if whole { State::Done } else { State::Incomplete };
                store.finish(id, state, now(), Some(checked), missing, None)?;
                store.forget_parts(self.plan.site)?;
                // The copy is good even if this fails.
                let _ = self.disk.clean_parts();
                let _ = self.write_changes(&store);
                if whole {
                    self.clean(&mut store)?;
                }
            }
        }
        store.run(id)?.ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    fn write_changes(&self, store: &Store) -> Result<(), Box<dyn std::error::Error>> {
        let first = store.runs(self.plan.site)?.last().is_none_or(|run| run.id == self.run.id);
        let changes = store.changes(self.run.id, usize::MAX >> 1)?;
        if first || changes.is_empty() {
            return Ok(());
        }
        let sign = |what| match what {
            What::Added => '+',
            What::Changed => '~',
            What::Removed => '-',
        };
        let lines: Vec<_> = changes.iter().map(|change| format!("{} {}", sign(change.what), change.path)).collect();
        Ok(self.disk.write_changes(&(lines.join("\n") + "\n"))?)
    }

    fn clean(&self, store: &mut Store) -> rusqlite::Result<()> {
        for (id, folder) in store.old_runs(self.plan.site, now())? {
            // The next copy tries again.
            if self.disk.forget(&folder).is_err() {
                break;
            }
            store.forget_run(id)?;
        }
        Ok(())
    }
}

/// The downloads.
impl Task for Copy {
    type Job = Get;
    type Found = std::path::PathBuf;

    async fn fetch(&self, connection: &mut Connection, file: &Get) -> Result<Self::Found, Failure> {
        let (id, version) =
            lock(&self.store).part(self.plan.site, &file.path).map_err(database).map_err(Failure::All)?;
        let (part, whole) = self.disk.part(id).map_err(|e| self.explain(e))?;
        // Of an attempt that was cut just before giving it its place: it may be old.
        missing_is_fine(std::fs::remove_file(&whole)).map_err(|e| self.explain(e))?;
        let there = if file.seen.size >= BIG {
            connection.version(&file.path).await?.unwrap_or_default()
        } else {
            String::new()
        };
        let resume = !there.is_empty() && there == version;
        if !resume {
            missing_is_fine(std::fs::remove_file(&part)).map_err(|e| self.explain(e))?;
        }
        lock(&self.store).start_part(id, &there).map_err(database).map_err(Failure::All)?;
        let done = self.meter.of(&file.path);
        let arrived = connection.download(&file.path, &whole, &part, file.seen.size, resume, &done).await;
        arrived.map_err(|e| match e {
            Error::Io(e) => self.explain(e),
            // It keeps growing or changing while it is read.
            e => Failure::One(e),
        })
    }

    async fn settle(self: Arc<Self>, file: &Get, whole: Self::Found) -> Result<Vec<Get>, Failure> {
        let (copy, arrived) = (self.clone(), file.clone());
        on_disk(move || copy.receive(arrived, &whole)).await?;
        self.meter.finish(&file.path, file.seen.size);
        Ok(Vec::new())
    }

    fn fail(&self, file: &Get, problem: Problem) {
        self.fail_path(&file.path, problem);
        self.meter.finish(&file.path, file.seen.size);
    }

    fn progress(&self, file: &Get) -> u64 {
        self.meter.arrived(&file.path)
    }
}
