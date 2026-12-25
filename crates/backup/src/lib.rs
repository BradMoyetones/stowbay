//! Backups of what there is on a server, by date. The last one is a folder that anyone can open; what each one replaced
//! or took out is apart, so that it can be brought back.

mod compare;
mod disk;
mod pool;
mod progress;
mod restore;
mod run;
mod scan;
mod schedule;
mod skip;
mod store;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::{Duration, SystemTime};

use jiff::ZonedDateTime;
use serde::Serialize;
use stowbay_engine::names::{free_name, local_name, split};
use stowbay_engine::{Problem, Server};
use tokio::runtime::Handle;
use tokio::sync::watch;

use compare::Clock;
use pool::{Halt, Line, Servers};
use progress::Meter;
use run::Copy;
use store::Store;

pub use progress::Progress;
pub use restore::{Chosen, Preview, Restored};
pub use store::{Change, Every, Kind, LeftOut, Plan, Run, State, Version, What};

/// Between two looks at the clock.
const LOOK_EVERY: Duration = Duration::from_secs(30);
/// Right after opening, the interface goes first.
const FIRST_LOOK: Duration = Duration::from_secs(5);
const REPORT_EVERY: Duration = Duration::from_millis(200);

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("the database failed: {0}")]
    Database(#[from] rusqlite::Error),
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error("{0:?}")]
    Problem(Problem),
}

impl From<Halt> for Error {
    fn from(halt: Halt) -> Self {
        Self::Problem(match halt {
            Halt::Problem(problem) => problem,
            Halt::Stopped => Problem::new("stopped"),
        })
    }
}

pub type Result<T> = std::result::Result<T, Error>;

fn problem<T>(code: &str) -> Result<T> {
    problem_about(code, "")
}

fn problem_about<T>(code: &str, what: &str) -> Result<T> {
    Err(Error::Problem(Problem::with(code, what)))
}

/// Something moved in the backups of a site.
#[derive(Clone, Debug, Serialize)]
pub struct Report {
    pub site: i64,
    /// None if nothing is being copied.
    pub progress: Option<Progress>,
    /// The copy that just ended.
    pub ended: Option<Run>,
}

/// All that there is to know about the backups of a site.
#[derive(Clone, Debug, Serialize)]
pub struct Overview {
    pub plan: Option<Plan>,
    /// The last one first.
    pub runs: Vec<Run>,
    pub progress: Option<Progress>,
    /// When the next one starts on its own, in seconds since 1970.
    pub next: Option<i64>,
    /// Bytes of all that is kept.
    pub size: u64,
    /// The folder is there: its disk may not be plugged in.
    pub available: bool,
    /// The last database that some other tool left on the server: its path and date.
    pub dump: Option<(String, i64)>,
}

pub struct Backups(Arc<Shared>);

struct Shared {
    store: Arc<Mutex<Store>>,
    running: Mutex<HashMap<i64, Running>>,
    /// What was shown to the person before restoring, by site.
    prepared: Mutex<HashMap<i64, Prepared>>,
    servers: Arc<Servers>,
    report: Box<dyn Fn(Report) + Send + Sync>,
    runtime: Handle,
}

struct Running {
    line: Arc<Line>,
    meter: Arc<Meter>,
    /// Dropped when it ends.
    ended: watch::Receiver<()>,
}

struct Prepared {
    id: i64,
    versions: Vec<i64>,
}

fn now() -> i64 {
    SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_secs() as i64
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

impl Backups {
    /// `servers` says how to connect to a site, or why it is not possible. `report` is called when something changes, a
    /// few times a second at most. The copies that are due start on their own.
    pub fn open(
        path: &Path,
        runtime: Handle,
        servers: impl Fn(i64) -> std::result::Result<Server, Problem> + Send + Sync + 'static,
        report: impl Fn(Report) + Send + Sync + 'static,
    ) -> Result<Self> {
        let shared = Arc::new(Shared {
            store: Arc::new(Mutex::new(Store::open(path)?)),
            running: Mutex::default(),
            prepared: Mutex::default(),
            servers: Arc::new(Box::new(servers)),
            report: Box::new(report),
            runtime,
        });
        let weak = Arc::downgrade(&shared);
        // Apart: asking a network disk whether it is there can take its time.
        std::thread::spawn(move || keep_time(&weak));
        Ok(Self(shared))
    }

    /// Prepares the copies of a site, in a new folder inside `parent`. The first one has to be started.
    pub fn create(&self, plan: Plan, parent: &Path, name: &str) -> Result<Plan> {
        if lock(&self.0.store).plan(plan.site)?.is_some() {
            return problem("taken");
        }
        let others = lock(&self.0.store).plans()?;
        let is_free = |name: &str| {
            let folder = parent.join(name);
            // The one of another site may not be there now, and come back.
            !others.iter().any(|other| disk::is_same_folder(Path::new(&other.folder), &folder))
                && (!folder.exists() || std::fs::read_dir(folder).is_ok_and(|mut inside| inside.next().is_none()))
        };
        let folder = parent.join(free_name(&local_name(name), |name| !is_free(name)));
        let Some(text) = folder.to_str() else { return problem("badName") };
        let remote = plan.remote.trim_end_matches('/');
        let remote = if remote.is_empty() { "/".into() } else { remote.to_string() };
        let plan = Plan { folder: text.into(), remote, ..plan };
        if !folder.is_dir() {
            std::fs::create_dir(&folder)?;
        }
        // Not empty from now on: nobody else takes it.
        std::fs::create_dir(folder.join(store::CURRENT))?;
        lock(&self.0.store).save(&plan)?;
        Ok(plan)
    }

    pub fn plan(&self, site: i64) -> Result<Option<Plan>> {
        Ok(lock(&self.0.store).plan(site)?)
    }

    fn known_plan(&self, site: i64) -> Result<Plan> {
        self.plan(site)?.map_or_else(|| problem("noPlan"), Ok)
    }

    pub fn reschedule(&self, site: i64, every: Every, weekday: i8, minute: i16) -> Result<()> {
        let plan = Plan { every, weekday, minute, ..self.known_plan(site)? };
        Ok(lock(&self.0.store).save(&plan)?)
    }

    /// The site has another address now, but it is the same server as before.
    pub fn follow(&self, site: i64, server: &Server) -> Result<()> {
        let plan = Plan { server: server.address(), ..self.known_plan(site)? };
        Ok(lock(&self.0.store).save(&plan)?)
    }

    /// The person moved the folder, or its disk has another letter now.
    pub fn relocate(&self, site: i64, folder: &Path) -> Result<()> {
        let plan = self.known_plan(site)?;
        // Held to the end, so that a copy does not start in the other folder meanwhile.
        let running = lock(&self.0.running);
        if running.contains_key(&site) {
            return problem("copying");
        }
        let store = lock(&self.0.store);
        let is_taken = |other: &Plan| other.site != site && disk::is_same_folder(Path::new(&other.folder), folder);
        if store.plans()?.iter().any(is_taken) {
            return problem("otherFolder");
        }
        let mut files = store.known(site)?.into_iter().filter(|file| file.kind == Kind::File).take(500);
        let there = |file: &store::Known| {
            disk::is_intact(&folder.join(store::CURRENT).join(&file.local), file.size, file.modified)
        };
        let Some(text) = folder.to_str().filter(|_| files.any(|file| there(&file))) else {
            return problem("otherFolder");
        };
        Ok(store.save(&Plan { folder: text.into(), ..plan })?)
    }

    /// Starts a copy now, if there is not one already. `accept` says that the person knows that many files were deleted
    /// from the server.
    pub fn start(&self, site: i64, accept: bool) -> Result<()> {
        self.0.start(site, accept)
    }

    /// What has arrived stays. The next one goes on from there.
    pub fn stop(&self, site: i64) {
        if let Some(running) = lock(&self.0.running).get(&site) {
            running.line.stop.send_replace(true);
        }
    }

    /// The app is closing. What is running goes on the next time.
    pub fn close(&self) -> Result<()> {
        Ok(lock(&self.0.store).close(now())?)
    }

    /// There will not be more copies of a site. The files stay where they are.
    pub async fn forget(&self, site: i64) -> Result<()> {
        self.stop(site);
        let ended = lock(&self.0.running).get(&site).map(|running| running.ended.clone());
        if let Some(mut ended) = ended {
            let _ = ended.changed().await;
        }
        lock(&self.0.prepared).remove(&site);
        Ok(lock(&self.0.store).forget(site)?)
    }

    pub fn overview(&self, site: i64) -> Result<Overview> {
        let progress = lock(&self.0.running).get(&site).map(|running| running.meter.read());
        let store = lock(&self.0.store);
        let plan = store.plan(site)?;
        let dumps = store.dumps(site)?;
        Ok(Overview {
            runs: store.runs(site)?,
            progress,
            next: plan.as_ref().and_then(|plan| schedule::next(plan, &ZonedDateTime::now())),
            size: store.size(site)?,
            available: plan.as_ref().is_some_and(|plan| Path::new(&plan.folder).is_dir()),
            dump: dumps.into_iter().find(|(path, _)| skip::is_dump(path)),
            plan,
        })
    }

    /// What a copy found different from the one before, up to `most`.
    pub fn changes(&self, run: i64, most: usize) -> Result<Vec<Change>> {
        Ok(lock(&self.0.store).changes(run, most)?)
    }

    /// What a copy does not have and why, up to `most`. First what could not be copied.
    pub fn left_out(&self, run: i64, most: usize) -> Result<Vec<LeftOut>> {
        Ok(lock(&self.0.store).left_out(run, most)?)
    }

    /// What a copy had in a folder.
    pub fn folder(&self, run: i64, path: &str) -> Result<Vec<Version>> {
        Ok(lock(&self.0.store).folder(run, path)?)
    }

    /// Looks at the server and says what bringing something back would change there. `limit` is the size up to which
    /// what is replaced is kept.
    pub async fn prepare(&self, site: i64, chosen: Chosen, limit: u64) -> Result<Preview> {
        let plan = self.known_plan(site)?;
        let (wanted, last) = {
            let store = lock(&self.0.store);
            let wanted = match &chosen {
                Chosen::File { version } => store.version(site, *version)?.into_iter().collect(),
                Chosen::Folder { run, path } => store.inside(*run, path)?,
            };
            (wanted, store.last_done(site)?)
        };
        let Some((folder, deep)) = restore::where_to_look(&chosen, &wanted) else { return problem("noVersion") };
        let line = Arc::new(Line::new(site, plan.server, self.0.servers.clone()));
        let had = scan::witnesses(wanted.iter().map(|version| version.path.as_str()));
        let (mut scan, _) = scan::scan(line.clone(), &folder, deep, had, Arc::default()).await?;
        if scan.partial.contains(&folder) && !scan::is_there(&line, &folder).await? {
            scan.partial.remove(&folder);
            scan.whole.insert(folder);
        }
        // What cannot be seen would be replaced without having said so.
        let is_unknown = |file: &&Version| !scan.seen.contains_key(&file.path) && !scan.is_gone(&file.path);
        if let Some(unknown) = wanted.iter().filter(|version| version.kind == Kind::File).find(is_unknown) {
            return problem_about("incompleteList", split(&unknown.path).0);
        }
        if !deep {
            // The others of the folder have nothing to do with this.
            scan.seen.retain(|path, _| wanted.iter().any(|version| version.path == *path));
        }
        let root = PathBuf::from(plan.folder);
        let compare = move || restore::compare(wanted, &scan, &root, Clock { now: now(), last }, limit);
        let (mut preview, versions) = tokio::task::spawn_blocking(compare).await.map_err(std::io::Error::other)?;
        // It is also the name of a folder.
        preview.id = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_millis() as i64;
        lock(&self.0.prepared).insert(site, Prepared { id: preview.id, versions });
        Ok(preview)
    }

    /// Gets ready the files of a preview that the person accepted, for someone to upload them to `server`. `in_use` says
    /// which folders of earlier ones are still needed.
    pub fn accept(&self, site: i64, server: &Server, id: i64, in_use: impl Fn(&Path) -> bool) -> Result<Vec<Restored>> {
        let plan = self.known_plan(site)?;
        if server.address() != plan.server {
            return problem("serverChanged");
        }
        let folder = PathBuf::from(plan.folder);
        if !folder.is_dir() {
            return problem("noFolder");
        }
        let prepared = lock(&self.0.prepared).remove(&site).filter(|prepared| prepared.id == id);
        let Some(prepared) = prepared else { return problem("noVersion") };
        // It only frees space.
        let _ = restore::clean(&folder, in_use);
        let room = restore::waiting_room(&folder, id);
        std::fs::create_dir_all(&room)?;
        let set_apart = |(i, version): (usize, i64)| {
            let source = room.join(i.to_string());
            // Locked for each one: a copy that is running may move it.
            let store = lock(&self.0.store);
            let Some(version) = store.version(site, version)? else { return problem("noVersion") };
            restore::set_apart(&folder, &version, &source)?;
            Ok(Restored { source, target: version.path, mode: version.mode })
        };
        let files: Result<Vec<_>> = prepared.versions.into_iter().enumerate().map(set_apart).collect();
        if files.is_err() {
            // None of them is uploaded.
            let _ = std::fs::remove_dir_all(room);
        }
        files
    }
}

impl Shared {
    fn start(self: &Arc<Self>, site: i64, accept: bool) -> Result<()> {
        let mut running = lock(&self.running);
        if running.contains_key(&site) {
            return Ok(());
        }
        let Some(plan) = lock(&self.store).plan(site)? else { return problem("noPlan") };
        let line = Arc::new(Line::new(site, plan.server.clone(), self.servers.clone()));
        let meter = Arc::<Meter>::default();
        let (end, ended) = watch::channel(());
        running.insert(site, Running { line: line.clone(), meter: meter.clone(), ended });
        drop(running);
        let shared = self.clone();
        self.runtime.spawn(async move {
            let copy = Copy::make(plan, shared.store.clone(), line.clone(), meter.clone(), accept);
            let run = tokio::select! {
                run = copy => run,
                () = shared.follow_progress(site, &line, &meter) => unreachable!("it never ends"),
            };
            lock(&shared.running).remove(&site);
            drop(end);
            match run {
                Ok(run) => (shared.report)(Report { site, progress: None, ended: Some(run) }),
                // Its site was deleted, or the database cannot be written.
                Err(e) => {
                    eprintln!("a backup stopped: {e}");
                    (shared.report)(Report { site, progress: None, ended: None });
                }
            }
        });
        Ok(())
    }

    async fn follow_progress(&self, site: i64, line: &Line, meter: &Meter) {
        let mut last = None;
        loop {
            let problem = line.problem();
            meter.change(|progress| progress.problem = problem);
            let now = Some(meter.read());
            if now != last {
                (self.report)(Report { site, progress: now.clone(), ended: None });
                last = now;
            }
            tokio::time::sleep(REPORT_EVERY).await;
        }
    }

    /// Whether a copy has to start now: because it is its time, or it was while the app was closed, or it was closed
    /// halfway.
    fn is_due(&self, plan: &Plan) -> rusqlite::Result<bool> {
        let last = lock(&self.store).runs(plan.site)?.into_iter().next();
        let Some(last) = last else { return Ok(plan.every != Every::Never) };
        if last.state == State::Running {
            return Ok(true);
        }
        let was_unplugged = last.problem.is_some_and(|problem| problem.code == "noFolder");
        if was_unplugged && plan.every != Every::Never && Path::new(&plan.folder).is_dir() {
            return Ok(true);
        }
        Ok(schedule::last(plan, &ZonedDateTime::now()).is_some_and(|due| due > last.started))
    }

    fn look(self: &Arc<Self>) -> Result<()> {
        let plans = lock(&self.store).plans()?;
        for plan in plans {
            if self.is_due(&plan)? {
                self.start(plan.site, false)?;
            }
        }
        Ok(())
    }
}

/// Until the backups are closed.
fn keep_time(shared: &Weak<Shared>) {
    std::thread::sleep(FIRST_LOOK);
    while let Some(shared) = shared.upgrade() {
        if let Err(e) = shared.look() {
            eprintln!("the backups cannot be read: {e}");
        }
        drop(shared);
        std::thread::sleep(LOOK_EVERY);
    }
}
