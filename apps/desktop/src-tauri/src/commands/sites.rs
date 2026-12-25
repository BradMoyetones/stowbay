use std::sync::Arc;

use serde::Serialize;
use stowbay_engine::Session;
use tauri::State;

use crate::app::{App, Open, server};
use crate::error::{Error, Result};
use crate::passwords;
use crate::sites::Site;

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
    if password.is_none()
        && certificate.is_none()
        && let Ok(open) = app.site(id)
    {
        let home = open.session.lock().await.home().to_string();
        return Ok(Connected { site, home, password_lost: false });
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
    let server = server(&site, password);
    let session = Session::open(server.clone()).await?;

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
    sessions.insert(id, Open { server, session: Arc::new(tokio::sync::Mutex::new(session)) });
    drop(sessions);
    app.queue.connected(id)?;
    Ok(Connected { site, home, password_lost })
}

#[tauri::command]
pub async fn delete_site(app: State<'_, App>, id: i64) -> Result<()> {
    // The password first: if the keychain fails, the site and its copies are still there to try again.
    passwords::delete(id)?;
    // Its files stay on this computer.
    app.backups.forget(id).await?;
    let mut sessions = app.sessions();
    sessions.remove(&id);
    app.queue.forget(id)?;
    app.history.forget(id)?;
    app.sites.delete(id)
}
