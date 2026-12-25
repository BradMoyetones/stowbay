//! Those who do the work: a few per site, each with its own connection, only while there is something to do.

use std::collections::{HashMap, HashSet};
use std::io::ErrorKind;
use std::path::Path;
use std::pin::pin;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use stowbay_engine::names::split;
use stowbay_engine::retry::{ATTEMPTS, Refusal, WAITS};
use stowbay_engine::{Connection, Error, Look, Problem, Server, local_part, remote_part};
use stowbay_history::{History, LIMIT, Place};
use tokio::fs;
use tokio::runtime::Handle;
use tokio::sync::Notify;
use tokio::task::spawn_blocking;
use tokio::time::{sleep, timeout};

use crate::store::{Content, Existing, Item, Kind, NewItem, Store};
use crate::{Active, Report, Transfer, plan};

/// Workers per site, besides the connection to browse. Shared hosting allows few: Pure-FTPd, 8 per address.
const WORKERS: usize = 3;
/// How long a worker without work keeps its connection, in case more comes.
const IDLE: Duration = Duration::from_secs(15);
/// From this size on, it is worth finding out whether a file can be continued.
const BIG: u64 = 1 << 20;
const REPORT_EVERY: Duration = Duration::from_millis(200);

type Servers = Box<dyn Fn(i64) -> Result<Server, Problem> + Send + Sync>;

pub struct Shared {
    state: Mutex<Inner>,
    history: Arc<History>,
    servers: Servers,
    changed: Notify,
    runtime: Handle,
}

pub struct Inner {
    pub store: Store,
    sites: HashMap<i64, Site>,
    /// By item.
    active: HashMap<i64, Work>,
    touched: HashSet<(i64, String)>,
}

/// The workers of a site.
struct Site {
    workers: usize,
    idle: usize,
    /// Lower than `WORKERS` if the server does not admit so many.
    limit: usize,
    /// Why there is no connection. Meanwhile only one worker keeps trying.
    offline: Option<Problem>,
    /// Trying again on its own would not help, and too many wrong passwords get the address banned.
    stopped: bool,
    wake: Arc<Notify>,
}

impl Default for Site {
    fn default() -> Self {
        Self { workers: 0, idle: 0, limit: WORKERS, offline: None, stopped: false, wake: Arc::default() }
    }
}

struct Work {
    transfer: i64,
    site: i64,
    server: String,
    kind: Kind,
    target: String,
    size: u64,
    done: Arc<AtomicU64>,
    stop: Arc<Notify>,
}

/// How something ended well.
enum Done {
    Files(u64),
    Folder(Content),
}

enum Failure {
    /// Paused or cancelled.
    Stopped,
    /// There is no connection, so the item is not to blame.
    NoConnection(Error),
    /// Nothing can be done on this site until the person does something.
    Site(Problem),
    /// The same, only for this transfer.
    Transfer(Problem),
    Item(Error),
}

impl From<Error> for Failure {
    fn from(e: Error) -> Self {
        Self::Item(e)
    }
}

/// What the worker does next.
enum Next {
    Continue,
    Wait,
    Leave,
}

/// It is fine if it was not there.
async fn remove(path: &Path) -> Result<(), Error> {
    match fs::remove_file(path).await {
        Err(e) if e.kind() != ErrorKind::NotFound => Err(Error::Io(e)),
        _ => Ok(()),
    }
}

impl Shared {
    pub fn new(store: Store, runtime: Handle, history: Arc<History>, servers: Servers) -> Self {
        let state = Inner { store, sites: HashMap::new(), active: HashMap::new(), touched: HashSet::new() };
        Self { state: Mutex::new(state), history, servers, changed: Notify::new(), runtime }
    }

    pub fn lock(&self) -> MutexGuard<'_, Inner> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Changes the queue and puts to work whoever is needed. `site` is one that the person has just used.
    pub fn change<T>(
        self: &Arc<Self>,
        site: Option<i64>,
        change: impl FnOnce(&mut Store) -> rusqlite::Result<T>,
    ) -> rusqlite::Result<T> {
        let mut inner = self.lock();
        let result = change(&mut inner.store)?;
        if let Some(site) = site.and_then(|site| inner.sites.get_mut(&site)) {
            site.stopped = false;
        }
        self.wake(&mut inner)?;
        drop(inner);
        self.changed.notify_one();
        Ok(result)
    }

    /// The person says to go on: sites that were given up are tried again.
    pub fn go(&self) {
        self.lock().sites.values_mut().for_each(|site| site.stopped = false);
    }

    /// Stops now what those transfers are doing.
    pub fn interrupt(&self, which: impl Fn(i64, i64) -> bool) {
        for work in self.lock().active.values().filter(|work| which(work.transfer, work.site)) {
            work.stop.notify_one();
        }
    }

    fn wake(self: &Arc<Self>, inner: &mut Inner) -> rusqlite::Result<()> {
        for id in inner.store.sites_with_work()? {
            let site = inner.sites.entry(id).or_default();
            if site.stopped {
                continue;
            }
            site.wake.notify_waiters();
            let limit = if site.offline.is_some() { 1 } else { site.limit };
            let needed = inner.store.waiting(id, limit)?.saturating_sub(site.idle);
            for _ in 0..needed.min(limit.saturating_sub(site.workers)) {
                site.workers += 1;
                // One opens the folders first, so that the total is soon known. The others, the files.
                self.runtime.spawn(self.clone().work(id, site.workers == 1));
            }
        }
        Ok(())
    }

    async fn work(self: Arc<Self>, site: i64, folders_first: bool) {
        let mut connection = None;
        let mut waits = 0;
        let wake = self.lock().sites.entry(site).or_default().wake.clone();
        loop {
            let mut woken = pin!(wake.notified());
            // From now on, so that nothing that arrives while it looks for work is missed.
            woken.as_mut().enable();
            let next = match self.take(site, folders_first) {
                Ok(Some((item, work_done, stop))) => {
                    let result = tokio::select! {
                        biased;
                        () = stop.notified() => Err(Failure::Stopped),
                        result = self.attempt(&mut connection, &item, &work_done) => result,
                    };
                    if matches!(&result, Err(Failure::Stopped))
                        || matches!(&result, Err(Failure::Item(e)) if e.is_lost_connection())
                    {
                        // Halfway through something: whatever comes next through it would be the end of that.
                        connection = None;
                    }
                    self.settle(&item, result, work_done.load(Ordering::Relaxed))
                }
                Ok(None) => {
                    self.lock().sites.entry(site).or_default().idle += 1;
                    let more = timeout(IDLE, woken).await.is_ok();
                    self.lock().sites.entry(site).or_default().idle -= 1;
                    if more {
                        continue;
                    }
                    break;
                }
                Err(e) => Err(e),
            };
            match next {
                Ok(Next::Continue) => waits = 0,
                Ok(Next::Wait) => {
                    // Not `woken`: writing down what happened has just woken everyone up.
                    let _ = timeout(Duration::from_secs(WAITS[waits]), wake.notified()).await;
                    waits = (waits + 1).min(WAITS.len() - 1);
                }
                Ok(Next::Leave) => break,
                // shortcut: a database that cannot be written leaves the queue still until the next start; tell the
                // person if it is ever seen.
                Err(e) => {
                    eprintln!("the queue stopped: {e}");
                    self.lock().sites.entry(site).or_default().stopped = true;
                    break;
                }
            }
        }
        if let Some((_, connection)) = connection {
            let _ = connection.close().await;
        }
        let mut inner = self.lock();
        inner.sites.entry(site).or_default().workers -= 1;
        // Something may have arrived just as it was leaving.
        let _ = self.wake(&mut inner);
        if inner.sites.get(&site).is_some_and(|site| site.workers == 0 && !site.stopped) {
            inner.sites.remove(&site);
        }
        drop(inner);
        self.changed.notify_one();
    }

    #[expect(clippy::type_complexity, reason = "it is only used in one place")]
    fn take(&self, site: i64, folders_first: bool) -> rusqlite::Result<Option<(Item, Arc<AtomicU64>, Arc<Notify>)>> {
        let mut inner = self.lock();
        let Inner { store, active, .. } = &mut *inner;
        let busy = |item: &Item| {
            active.values().filter(|work| work.kind == item.kind).any(|work| match item.kind {
                // On Windows and macOS it would be the same file.
                Kind::Download => work.target.to_lowercase() == item.target.to_lowercase(),
                _ => work.target == item.target && work.server == item.server,
            })
        };
        let Some(item) = store.take(site, folders_first, busy)? else { return Ok(None) };
        let done = Arc::new(AtomicU64::new(item.sent));
        let stop = Arc::new(Notify::new());
        active.insert(
            item.id,
            Work {
                transfer: item.transfer,
                site,
                server: item.server.clone(),
                kind: item.kind,
                target: item.target.clone(),
                size: item.size,
                done: done.clone(),
                stop: stop.clone(),
            },
        );
        self.changed.notify_one();
        Ok(Some((item, done, stop)))
    }

    async fn attempt(
        self: &Arc<Self>,
        connection: &mut Option<(String, Connection)>,
        item: &Item,
        done: &AtomicU64,
    ) -> Result<Done, Failure> {
        if item.cancelled && item.kind == Kind::Download {
            remove(&local_part(Path::new(&item.target), item.id)).await?;
            return Ok(Done::Files(0));
        }
        // The site may have been edited, and now be another server.
        if connection.as_ref().is_some_and(|(server, _)| *server != item.server) {
            *connection = None;
        }
        if connection.is_none() {
            *connection = Some((item.server.clone(), self.connect(item).await?));
        }
        let (_, connection) = connection.as_mut().expect("just opened");
        if item.cancelled {
            connection.discard(&item.target).await?;
            return Ok(Done::Files(0));
        }
        match (item.kind, item.folder) {
            (Kind::Upload, true) => self.open_local(connection, item).await,
            (Kind::Upload, false) => self.upload(connection, item, done).await,
            (Kind::Download, true) => self.open_remote(connection, item).await,
            (Kind::Download, false) => self.download(connection, item, done).await,
            (Kind::Delete, _) => {
                connection.delete_all(&item.target, done).await?;
                Ok(Done::Files(done.load(Ordering::Relaxed)))
            }
        }
    }

    async fn connect(self: &Arc<Self>, item: &Item) -> Result<Connection, Failure> {
        let server = (self.servers)(item.site).map_err(Failure::Site)?;
        if server.address() != item.server {
            return Err(Failure::Transfer(Problem::new("serverChanged")));
        }
        let connection = Connection::open(&server).await.map_err(Failure::NoConnection)?;
        let mut inner = self.lock();
        let site = inner.sites.entry(item.site).or_default();
        // Back online: the others can come too.
        if site.offline.take().is_some() {
            let _ = self.wake(&mut inner);
        }
        Ok(connection)
    }

    async fn open_local(&self, connection: &mut Connection, item: &Item) -> Result<Done, Failure> {
        let source = item.source.clone();
        let paths = spawn_blocking(move || plan::read_folder(Path::new(&source))).await;
        let paths = paths.unwrap_or_else(|e| Err(std::io::Error::other(e))).map_err(Error::Io)?;
        let listing = if connection.enter(&item.target).await? {
            let names: Vec<_> = paths.iter().filter_map(|path| plan::remote_name(path)).collect();
            connection.list_for(&item.target, &names).await?
        } else {
            connection.make_folder(&item.target).await?;
            Default::default()
        };
        let (target, existing) = (item.target.clone(), item.existing);
        let content = spawn_blocking(move || plan::upload(paths, &target, &listing, existing, false)).await;
        Ok(Done::Folder(content.map_err(|e| Error::Io(std::io::Error::other(e)))?))
    }

    async fn open_remote(&self, connection: &mut Connection, item: &Item) -> Result<Done, Failure> {
        let listing = connection.list(&item.source).await?;
        let (source, target) = (item.source.clone(), item.target.clone());
        let content = spawn_blocking(move || {
            std::fs::create_dir_all(&target)?;
            let mut content = plan::download(&listing.entries, &source, Path::new(&target))?;
            // It cannot be said that the folder is here if the server did not show everything it has.
            if listing.truncated || listing.unreadable > 0 {
                let problem = Some(Problem::new("incompleteList"));
                content.items.push(NewItem {
                    folder: true,
                    source: source.clone(),
                    target,
                    problem,
                    ..NewItem::default()
                });
            }
            Ok(content)
        });
        let content = content.await.unwrap_or_else(|e| Err(std::io::Error::other(e)));
        Ok(Done::Folder(content.map_err(Error::Io)?))
    }

    async fn upload(&self, connection: &mut Connection, item: &Item, done: &AtomicU64) -> Result<Done, Failure> {
        let about = fs::metadata(&item.source).await.map_err(Error::Io)?;
        let size = about.len();
        let mut version = about.modified().map(|modified| format!("{size} {modified:?}")).unwrap_or_default();
        let same = !version.is_empty() && item.version == version;
        let (part, target) = (remote_part(&item.target), &item.target);
        // The line broke just as it was getting its name, and the server did give it.
        if same
            && size > 0
            && item.sent == size
            && connection.size(&part).await?.is_none()
            && connection.size(target).await? == Some(size)
        {
            return Ok(Done::Files(1));
        }
        let resume = same && size >= BIG;
        // What an older content left there goes away before saying that what is there is this one.
        if !resume && size >= BIG {
            match connection.delete_file(&part).await {
                Err(Error::Refused(_)) if connection.size(&part).await?.is_some() => version.clear(),
                Err(Error::Refused(_)) | Ok(()) => {}
                Err(e) => return Err(e.into()),
            }
        }
        let replaces = item.existing == Existing::Replace;
        let seen = if replaces { connection.look(target).await? } else { Look::default() };
        if replaces && !self.keep(connection, item, size, seen).await? {
            return Ok(Done::Files(1));
        }
        self.begin(item, &version, resume, done)?;
        let source = Path::new(&item.source);
        match connection.upload(source, target, item.mode, resume, done).await {
            // Its folder may not be there: it was deleted meanwhile, or this is something that is being restored. If it
            // is there now, another connection may have just made it. Once more, and then it is a no.
            Err(Error::Refused(_)) => {
                connection.make_all_folders(split(target).0).await?;
                connection.upload(source, target, item.mode, false, done).await?;
            }
            result => result?,
        }
        if replaces {
            // Someone may have saved it while this one was on its way.
            let now = connection.look(target).await?;
            if now.differs(&seen) {
                self.keep(connection, item, size, now).await?;
            }
        }
        connection.place(target, replaces).await?;
        Ok(Done::Files(1))
    }

    /// Keeps in the history what an upload is going to replace. Returns whether it is still needed: it may be the same.
    async fn keep(&self, connection: &mut Connection, item: &Item, size: u64, there: Look) -> Result<bool, Failure> {
        if there.size.is_none_or(|there| there > LIMIT) {
            return Ok(true);
        }
        let old = match connection.read(&item.target).await {
            Ok(old) => old,
            // It does not let it be read, but maybe it does let it be replaced.
            Err(Error::Refused(_)) => return Ok(true),
            Err(e) => return Err(e.into()),
        };
        let new = if size > LIMIT { None } else { Some(fs::read(&item.source).await.map_err(Error::Io)?) };
        if new.as_ref() == Some(&old) {
            return Ok(false);
        }
        let place = Place { site: item.site, server: &item.server, path: &item.target };
        let kept = self.history.keep(&place, &old, new.as_deref());
        kept.map(|()| true).map_err(|e| Failure::Transfer(Problem::with("history", e)))
    }

    async fn download(&self, connection: &mut Connection, item: &Item, done: &AtomicU64) -> Result<Done, Failure> {
        let version =
            if item.size >= BIG { connection.version(&item.source).await?.unwrap_or_default() } else { String::new() };
        let resume = !version.is_empty() && item.version == version;
        let target = Path::new(&item.target);
        let part = local_part(target, item.id);
        if !resume {
            remove(&part).await?;
        }
        self.begin(item, &version, resume, done)?;
        // The person may have moved the folder meanwhile.
        fs::create_dir_all(target.parent().unwrap_or(target)).await.map_err(Error::Io)?;
        connection.download(&item.source, target, &part, item.size, resume, done).await?;
        Ok(Done::Files(1))
    }

    /// Writes down that what is going to be halfway is of this content.
    fn begin(&self, item: &Item, version: &str, resume: bool, done: &AtomicU64) -> Result<(), Failure> {
        if !resume {
            done.store(0, Ordering::Relaxed);
        }
        let begun = self.lock().store.begin(item, version);
        begun.map_err(|e| Failure::Transfer(Problem::with("database", e)))
    }

    /// Writes down how it ended.
    fn settle(self: &Arc<Self>, item: &Item, result: Result<Done, Failure>, done: u64) -> rusqlite::Result<Next> {
        let mut inner = self.lock();
        let Inner { store, sites, active, touched } = &mut *inner;
        active.remove(&item.id);
        let site = sites.entry(item.site).or_default();
        let mut next = Next::Continue;
        match result {
            Ok(Done::Files(count)) => {
                if item.kind != Kind::Download {
                    touched.insert((item.site, split(&item.target).0.to_string()));
                }
                store.finish(item, count)?;
            }
            Ok(Done::Folder(content)) => {
                if item.kind == Kind::Upload {
                    touched.insert((item.site, split(&item.target).0.to_string()));
                }
                store.open_folder(item, &content)?;
            }
            Err(Failure::Stopped) => store.release(item, done, item.attempts, false)?,
            // Cleaning is not worth insisting on.
            Err(Failure::Transfer(_)) if item.cancelled => store.finish(item, 0)?,
            Err(Failure::Transfer(problem)) => {
                store.stop(item.transfer, &problem)?;
                store.release(item, done, item.attempts, false)?;
            }
            Err(Failure::Site(problem)) => {
                store.stop_site(item.site, &problem)?;
                store.release(item, item.sent, item.attempts, false)?;
                site.stopped = true;
                next = Next::Leave;
            }
            Err(Failure::NoConnection(e)) => {
                store.release(item, item.sent, item.attempts, false)?;
                let alone = site.workers == 1;
                match e.refusal(alone) {
                    Refusal::Fewer => {
                        site.limit = site.workers - 1;
                        next = Next::Leave;
                    }
                    Refusal::Wait => {
                        site.offline = Some(Problem::from(&e));
                        next = if alone { Next::Wait } else { Next::Leave };
                    }
                    Refusal::Stop => {
                        store.stop_site(item.site, &Problem::from(&e))?;
                        site.stopped = true;
                        next = Next::Leave;
                    }
                }
            }
            Err(Failure::Item(e)) => {
                let again = matches!(e, Error::Incomplete);
                let attempts = if done > item.sent && !again { 1 } else { item.attempts + 1 };
                if matches!(&e, Error::Io(e) if e.kind() == ErrorKind::StorageFull) {
                    store.stop(item.transfer, &Problem::from(&e))?;
                    store.release(item, done, item.attempts, false)?;
                } else if (e.is_lost_connection() || again) && attempts < ATTEMPTS {
                    store.release(item, done, attempts, again)?;
                    next = if again { Next::Continue } else { Next::Wait };
                } else if item.cancelled {
                    store.finish(item, 0)?;
                } else {
                    store.fail(item, &Problem::from(&e))?;
                }
            }
        }
        self.wake(&mut inner)?;
        drop(inner);
        self.changed.notify_one();
        Ok(next)
    }

    pub fn transfers(&self) -> rusqlite::Result<Vec<Transfer>> {
        Self::see(&self.lock())
    }

    fn see(inner: &Inner) -> rusqlite::Result<Vec<Transfer>> {
        let mut transfers = Vec::new();
        for stored in inner.store.transfers()? {
            let mut active: Vec<_> = inner.active.iter().filter(|(_, work)| work.transfer == stored.id).collect();
            active.sort_by_key(|(item, _)| **item);
            let done = |work: &Work| work.done.load(Ordering::Relaxed);
            let now: u64 = active.iter().map(|(_, work)| done(work)).sum();
            let deleting = stored.kind == Kind::Delete;
            let offline = inner.sites.get(&stored.site).and_then(|site| site.offline.clone());
            transfers.push(Transfer {
                id: stored.id,
                site: stored.site,
                kind: stored.kind,
                name: stored.name,
                roots: stored.roots,
                folder: stored.folder,
                state: stored.state,
                problem: stored.problem.or(offline.filter(|_| stored.state == crate::State::Queued)),
                files: stored.files,
                // What a deletion moves forward is counted in files.
                files_done: stored.files_done + if deleting { stored.bytes_done + now } else { 0 },
                files_skipped: stored.files_skipped,
                failed: stored.failed,
                bytes: stored.bytes,
                bytes_done: stored.bytes_done + if deleting { 0 } else { now },
                finished: stored.finished,
                active: active
                    .into_iter()
                    .map(|(_, work)| Active { target: work.target.clone(), size: work.size, done: done(work) })
                    .collect(),
            });
        }
        Ok(transfers)
    }

    pub async fn report(self: Arc<Self>, report: impl Fn(Report)) {
        loop {
            let still = self.lock().active.is_empty();
            if still {
                self.changed.notified().await;
            }
            let now = {
                let mut inner = self.lock();
                let touched = std::mem::take(&mut inner.touched);
                Self::see(&inner).map(|transfers| Report { transfers, touched })
            };
            match now {
                Ok(now) => report(now),
                Err(e) => eprintln!("the queue cannot be read: {e}"),
            }
            sleep(REPORT_EVERY).await;
        }
    }
}
