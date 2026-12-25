use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};

use serde::Serialize;
use stowbay_engine::Problem;

/// How a copy is going.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Progress {
    /// None until it is known.
    pub run: Option<i64>,
    /// Files seen on the server.
    pub checked: u64,
    /// The ones that have to be downloaded. None while it is still looking.
    pub files: Option<u64>,
    pub files_done: u64,
    pub bytes: u64,
    pub bytes_done: u64,
    /// One that is arriving.
    pub path: Option<String>,
    /// Why nothing moves forward.
    pub problem: Option<Problem>,
}

/// What everyone that works in a copy writes down.
#[derive(Default)]
pub struct Meter {
    progress: Mutex<Progress>,
    arriving: Mutex<HashMap<String, Arc<AtomicU64>>>,
}

impl Meter {
    pub fn change(&self, change: impl FnOnce(&mut Progress)) {
        change(&mut self.progress.lock().unwrap_or_else(|e| e.into_inner()));
    }

    fn arriving(&self) -> MutexGuard<'_, HashMap<String, Arc<AtomicU64>>> {
        self.arriving.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The bytes that have arrived of a file. The same count if it had started before.
    pub fn of(&self, path: &str) -> Arc<AtomicU64> {
        self.arriving().entry(path.into()).or_default().clone()
    }

    pub fn arrived(&self, path: &str) -> u64 {
        self.arriving().get(path).map_or(0, |bytes| bytes.load(Ordering::Relaxed))
    }

    /// A file does not count as one that is arriving any more. `size` is what was expected of it.
    pub fn finish(&self, path: &str, size: u64) {
        self.arriving().remove(path);
        self.change(|progress| {
            progress.files_done += 1;
            progress.bytes_done += size;
        });
    }

    pub fn read(&self) -> Progress {
        let mut now = self.progress.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let arriving = self.arriving();
        now.bytes_done += arriving.values().map(|bytes| bytes.load(Ordering::Relaxed)).sum::<u64>();
        now.path = arriving.keys().min().cloned();
        now
    }
}
