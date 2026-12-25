//! What the commands share: the sites, the ones that are connected, the queue, the versions and the backups.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};

use stowbay_backup::Backups;
use stowbay_engine::{Server, Session};
use stowbay_history::History;
use stowbay_queue::Queue;

use crate::error::{Error, Result};
use crate::passwords;
use crate::settings::Settings;
use crate::sites::{Site, Sites};

/// A site that is connected.
#[derive(Clone)]
pub struct Open {
    pub server: Server,
    pub session: Arc<tokio::sync::Mutex<Session>>,
}

pub struct App {
    pub sites: Sites,
    sessions: Mutex<HashMap<i64, Open>>,
    pub queue: Queue,
    pub history: Arc<History>,
    pub backups: Backups,
    pub settings: Settings,
}

impl App {
    pub fn new(sites: Sites, queue: Queue, history: Arc<History>, backups: Backups, settings: Settings) -> Self {
        Self { sites, sessions: Mutex::default(), queue, history, backups, settings }
    }

    /// Stowbay is about to end.
    pub fn close(&self) {
        if let Err(e) = self.backups.close() {
            eprintln!("the backups could not be closed: {e}");
        }
    }

    pub fn sessions(&self) -> MutexGuard<'_, HashMap<i64, Open>> {
        self.sessions.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn site(&self, id: i64) -> Result<Open> {
        self.sessions().get(&id).cloned().ok_or(Error::NoSite)
    }

    /// How to connect to a site, even if it is not open now.
    pub fn server(&self, id: i64) -> Result<Server> {
        if let Ok(open) = self.site(id) {
            return Ok(open.server);
        }
        let site = self.sites.get(id)?.ok_or(Error::NoSite)?;
        Ok(server(&site, passwords::get(id)?.ok_or(Error::PasswordNeeded)?))
    }
}

pub fn server(site: &Site, password: String) -> Server {
    Server {
        host: site.host.clone(),
        port: site.port,
        user: site.user.clone(),
        password,
        encrypted: site.encrypted,
        trusted: site.certificate.as_deref().and_then(|text| text.parse().ok()),
    }
}
