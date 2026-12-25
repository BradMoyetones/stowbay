use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::SystemTime;

use serde::Serialize;
use stowbay_engine::{Kind, Listing, Server, Session};
use tauri::State;

use crate::error::{Error, Result};
use crate::passwords;
use crate::sites::{Site, Sites};

type OpenSession = Arc<tokio::sync::Mutex<Session>>;

pub struct App {
    sites: Sites,
    sessions: Mutex<HashMap<i64, OpenSession>>,
}

impl App {
    pub fn new(sites: Sites) -> Self {
        Self { sites, sessions: Mutex::default() }
    }

    fn sessions(&self) -> MutexGuard<'_, HashMap<i64, OpenSession>> {
        self.sessions.lock().unwrap_or_else(|e| e.into_inner())
    }
}

#[derive(Serialize)]
pub struct Connected {
    site: Site,
    home: String,
    /// The keychain did not take it: it will have to be typed next time.
    password_lost: bool,
}

#[tauri::command]
pub fn list_sites(app: State<'_, App>) -> Result<Vec<Site>> {
    app.sites.all()
}

/// Connects, and only if that works saves the site. Without a password, uses the one it had, if it is still for the
/// same server.
#[tauri::command]
pub async fn save_site(app: State<'_, App>, site: Site, password: Option<String>) -> Result<Connected> {
    let saved = match site.id {
        Some(id) => Some(app.sites.get(id)?.ok_or(Error::NoSite)?),
        None => None,
    };
    open(&app, site, saved, password).await
}

/// Connects to a saved site. `password`, only if it was not in the keychain; `certificate`, if the person just
/// accepted it.
#[tauri::command]
pub async fn connect(
    app: State<'_, App>,
    id: i64,
    password: Option<String>,
    certificate: Option<String>,
) -> Result<Connected> {
    let saved = app.sites.get(id)?.ok_or(Error::NoSite)?;
    let mut site = saved.clone();
    if password.is_none() && certificate.is_none() {
        let open = app.sessions().get(&id).cloned();
        if let Some(session) = open {
            let home = session.lock().await.home().to_string();
            return Ok(Connected { site, home, password_lost: false });
        }
    }
    site.certificate = certificate.or(site.certificate);
    open(&app, site, Some(saved), password).await
}

async fn open(app: &App, mut site: Site, saved: Option<Site>, typed: Option<String>) -> Result<Connected> {
    let password = match (&typed, site.id, &saved) {
        (Some(password), ..) => password.clone(),
        (None, Some(id), Some(saved)) if site.can_use_password_of(saved) => {
            passwords::get(id)?.ok_or(Error::PasswordNeeded)?
        }
        _ => return Err(Error::PasswordNeeded),
    };
    let session = Session::open(Server {
        host: site.host.clone(),
        port: site.port,
        user: site.user.clone(),
        password,
        encrypted: site.encrypted,
        trusted: site.certificate.as_deref().and_then(|text| text.parse().ok()),
    })
    .await?;

    // Held to the end, so that deleting the site goes before or after all of this.
    let mut sessions = app.sessions();
    let id = app.sites.save(&site, saved.as_ref())?.ok_or(Error::NoSite)?;
    site.id = Some(id);
    let password_lost = typed.is_some_and(|password| passwords::set(id, &password).is_err());
    if password_lost {
        // The old one, if there was, may be of another server.
        let _ = passwords::delete(id);
    }
    let home = session.home().to_string();
    sessions.insert(id, Arc::new(tokio::sync::Mutex::new(session)));
    Ok(Connected { site, home, password_lost })
}

#[tauri::command]
pub fn delete_site(app: State<'_, App>, id: i64) -> Result<()> {
    let mut sessions = app.sessions();
    // The password first: if the keychain fails, the site is still there to try again.
    passwords::delete(id)?;
    sessions.remove(&id);
    app.sites.delete(id)
}

#[derive(Serialize)]
pub struct Folder {
    entries: Vec<Entry>,
    truncated: bool,
    unreadable: usize,
    /// Milliseconds the server takes to answer.
    latency: u128,
}

#[derive(Serialize)]
struct Entry {
    name: String,
    /// `file`, `folder` or `link`.
    kind: &'static str,
    /// Where a link leads.
    target: Option<String>,
    /// It can be entered: a folder, or a link to one.
    folder: bool,
    size: u64,
    /// Seconds since 1970.
    modified: u64,
    permissions: Option<u32>,
}

#[tauri::command]
pub async fn list_folder(app: State<'_, App>, id: i64, path: String) -> Result<Folder> {
    let session = app.sessions().get(&id).cloned().ok_or(Error::NoSite)?;
    let mut session = session.lock().await;
    let listing = session.list(&path).await?;
    Ok(Folder::from(listing, session.latency().as_millis()))
}

impl Folder {
    fn from(listing: Listing, latency: u128) -> Self {
        let entries = listing.entries.into_iter().map(|entry| {
            let (kind, target, folder) = match entry.kind {
                Kind::File => ("file", None, false),
                Kind::Folder => ("folder", None, true),
                Kind::Link { target, to_folder } => ("link", Some(target), to_folder),
            };
            let modified = entry.modified.duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_secs();
            Entry { name: entry.name, kind, target, folder, size: entry.size, modified, permissions: entry.permissions }
        });
        Self { entries: entries.collect(), truncated: listing.truncated, unreadable: listing.unreadable, latency }
    }
}
