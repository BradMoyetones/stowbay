//! Does many small things on a server with a few connections, whatever happens to them.

use std::collections::VecDeque;
use std::pin::pin;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use stowbay_engine::retry::{ATTEMPTS, Refusal, WAITS};
use stowbay_engine::{Connection, Error, Problem, Server};
use tokio::sync::{Notify, watch};
use tokio::task::JoinSet;

/// Shared hosting allows few: Pure-FTPd, 8 per address.
const WORKERS: usize = 4;

pub type Servers = Box<dyn Fn(i64) -> Result<Server, Problem> + Send + Sync>;

/// Why everything ends before time.
#[derive(Clone, Debug, PartialEq)]
pub enum Halt {
    /// The person said so.
    Stopped,
    Problem(Problem),
}

pub enum Failure {
    /// Only of this thing.
    One(Error),
    /// There is no point in going on with the others.
    All(Problem),
}

impl From<Error> for Failure {
    fn from(e: Error) -> Self {
        Self::One(e)
    }
}

/// What is done with each thing. First on the server, that can be cut at any moment, and then on this computer, that is
/// always finished.
pub trait Task: Send + Sync + 'static {
    type Job: Send + Sync;
    type Found: Send;

    fn fetch(
        &self,
        connection: &mut Connection,
        job: &Self::Job,
    ) -> impl Future<Output = Result<Self::Found, Failure>> + Send;

    /// Returns what there is to do now that this is done.
    fn settle(
        self: Arc<Self>,
        job: &Self::Job,
        found: Self::Found,
    ) -> impl Future<Output = Result<Vec<Self::Job>, Failure>> + Send;

    /// It cannot be done.
    fn fail(&self, job: &Self::Job, problem: Problem);

    /// Bytes that have arrived, for those that go on where they were.
    fn progress(&self, _: &Self::Job) -> u64 {
        0
    }
}

/// How to reach the server, and whether it answers.
pub struct Line {
    pub site: i64,
    /// The address of the server that this is about. The site may be pointed at another one meanwhile.
    pub address: String,
    pub servers: Arc<Servers>,
    pub stop: watch::Sender<bool>,
    offline: Mutex<Option<Problem>>,
}

impl Line {
    pub fn new(site: i64, address: String, servers: Arc<Servers>) -> Self {
        Self { site, address, servers, stop: watch::Sender::new(false), offline: Mutex::default() }
    }

    pub async fn stopped(&self) {
        // It cannot fail: the sender is here.
        let _ = self.stop.subscribe().wait_for(|stop| *stop).await;
    }

    pub fn is_stopped(&self) -> bool {
        *self.stop.borrow()
    }

    /// Why nothing moves forward, if that is so.
    pub fn problem(&self) -> Option<Problem> {
        self.offline.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    fn set_problem(&self, problem: Option<Problem>) {
        *self.offline.lock().unwrap_or_else(|e| e.into_inner()) = problem;
    }

    async fn connect(&self) -> Result<Connection, Failure> {
        let server = (self.servers)(self.site).map_err(Failure::All)?;
        if server.address() != self.address {
            return Err(Failure::All(Problem::new("serverChanged")));
        }
        Ok(Connection::open(&server).await?)
    }
}

struct Pool<T: Task> {
    task: Arc<T>,
    line: Arc<Line>,
    state: Mutex<State<T::Job>>,
    wake: Notify,
}

struct State<J> {
    /// With the times that each one has failed in a row.
    waiting: VecDeque<(J, u32)>,
    busy: usize,
    workers: usize,
    halt: Option<Halt>,
}

enum Next<J> {
    Job(J, u32),
    /// The ones that are being done may bring more.
    Wait,
    Leave,
}

/// Ends when there is nothing left, or as soon as something prevents going on.
pub async fn work<T: Task>(task: Arc<T>, line: Arc<Line>, jobs: Vec<T::Job>) -> Result<(), Halt> {
    let waiting = jobs.into_iter().map(|job| (job, 0)).collect();
    let state = Mutex::new(State { waiting, busy: 0, workers: WORKERS, halt: None });
    let pool = Arc::new(Pool { task, line, state, wake: Notify::new() });
    let mut workers = JoinSet::new();
    for _ in 0..WORKERS {
        workers.spawn(pool.clone().work());
    }
    while let Some(ended) = workers.join_next().await {
        if let Err(e) = ended {
            pool.halt(Halt::Problem(Problem::with("unexpected", e)));
        }
    }
    let halt = pool.lock().halt.take();
    halt.map_or(Ok(()), Err)
}

impl<T: Task> Pool<T> {
    fn lock(&self) -> MutexGuard<'_, State<T::Job>> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn halt(&self, halt: Halt) {
        self.lock().halt.get_or_insert(halt);
        self.wake.notify_waiters();
    }

    fn take(&self) -> Next<T::Job> {
        let mut state = self.lock();
        if state.halt.is_some() {
            return Next::Leave;
        }
        if let Some((job, attempts)) = state.waiting.pop_front() {
            state.busy += 1;
            return Next::Job(job, attempts);
        }
        if state.busy > 0 { Next::Wait } else { Next::Leave }
    }

    fn finish(&self, more: Vec<T::Job>) {
        let mut state = self.lock();
        state.busy -= 1;
        // The last found first: only one branch at a time waits in memory.
        more.into_iter().rev().for_each(|job| state.waiting.push_front((job, 0)));
        drop(state);
        self.wake.notify_waiters();
    }

    fn give_back(&self, job: T::Job, attempts: u32) {
        let mut state = self.lock();
        state.busy -= 1;
        state.waiting.push_front((job, attempts));
        drop(state);
        self.wake.notify_waiters();
    }

    /// Between two attempts.
    async fn rest(&self, waits: &mut usize) {
        let time = Duration::from_secs(WAITS[*waits]);
        *waits = (*waits + 1).min(WAITS.len() - 1);
        tokio::select! {
            () = tokio::time::sleep(time) => {}
            () = self.line.stopped() => {}
        }
    }

    async fn work(self: Arc<Self>) {
        let mut connection = None;
        let mut waits = 0;
        loop {
            let mut woken = pin!(self.wake.notified());
            // From now on, so that nothing that arrives while it looks for work is missed.
            woken.as_mut().enable();
            if self.line.is_stopped() {
                self.halt(Halt::Stopped);
            }
            let (job, attempts) = match self.take() {
                Next::Job(job, attempts) => (job, attempts),
                Next::Wait => {
                    tokio::select! {
                        () = woken => {}
                        () = self.line.stopped() => {}
                    }
                    continue;
                }
                Next::Leave => break,
            };
            let mut ready = match connection.take() {
                Some(ready) => ready,
                None => {
                    let opened = tokio::select! {
                        opened = self.line.connect() => opened,
                        () = self.line.stopped() => {
                            self.give_back(job, attempts);
                            continue;
                        }
                    };
                    match opened {
                        Ok(opened) => opened,
                        Err(failure) => {
                            self.give_back(job, attempts);
                            if self.refused(failure) {
                                self.rest(&mut waits).await;
                                continue;
                            }
                            // It has already said that it leaves.
                            return;
                        }
                    }
                }
            };
            self.line.set_problem(None);
            let before = self.task.progress(&job);
            let fetched = tokio::select! {
                fetched = self.task.fetch(&mut ready, &job) => fetched,
                () = self.line.stopped() => {
                    self.give_back(job, attempts);
                    continue;
                }
            };
            let result = match fetched {
                Ok(found) => self.task.clone().settle(&job, found).await,
                Err(e) => Err(e),
            };
            match result {
                Ok(more) => {
                    waits = 0;
                    self.finish(more);
                }
                Err(Failure::All(problem)) => {
                    self.halt(Halt::Problem(problem));
                    self.give_back(job, attempts);
                }
                Err(Failure::One(e)) => {
                    let lost = e.is_lost_connection();
                    let attempts = if self.task.progress(&job) > before { 1 } else { attempts + 1 };
                    if (lost || matches!(e, Error::Incomplete)) && attempts < ATTEMPTS {
                        self.give_back(job, attempts);
                    } else {
                        self.task.fail(&job, Problem::from(&e));
                        self.finish(Vec::new());
                    }
                    if lost {
                        self.rest(&mut waits).await;
                        // Halfway through something: whatever comes next through it would be the end of that.
                        continue;
                    }
                }
            }
            connection = Some(ready);
        }
        self.lock().workers -= 1;
        if let Some(connection) = connection {
            let _ = connection.close().await;
        }
    }

    /// Returns whether it is worth trying again. Otherwise, this worker does not count any more.
    fn refused(&self, failure: Failure) -> bool {
        let halt = match failure {
            Failure::All(problem) => problem,
            Failure::One(e) => {
                let mut state = self.lock();
                match e.refusal(state.workers == 1) {
                    Refusal::Fewer => {
                        state.workers -= 1;
                        return false;
                    }
                    Refusal::Wait => {
                        drop(state);
                        self.line.set_problem(Some(Problem::from(&e)));
                        return true;
                    }
                    Refusal::Stop => Problem::from(&e),
                }
            }
        };
        self.halt(Halt::Problem(halt));
        self.lock().workers -= 1;
        false
    }
}
