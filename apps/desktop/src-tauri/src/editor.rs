//! Editing files, and the versions of what is replaced.

use stowbay_editor::{Format, Found, Opened, Seen, Text, decode, encode};
use stowbay_engine::names::join;
use stowbay_history::{Place, Version};
use tauri::State;

use crate::commands::App;
use crate::error::{Error, Result};
use crate::files::check_free;

/// None if it is not there.
#[tauri::command]
pub async fn open_file(app: State<'_, App>, id: i64, path: String) -> Result<Option<Opened>> {
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    Ok(stowbay_editor::open(&mut session, &path).await?)
}

/// Whether a file is still as it was seen.
#[tauri::command]
pub async fn check_file(app: State<'_, App>, id: i64, path: String, known: Seen) -> Result<Found> {
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    Ok(stowbay_editor::check(&mut session, &path, &known).await?)
}

/// Without `known`, the hash of what the person saw, it takes the place of whatever there is.
#[tauri::command]
pub async fn save_file(
    app: State<'_, App>,
    id: i64,
    path: String,
    content: String,
    format: Format,
    known: Option<String>,
) -> Result<Found> {
    let content = encode(&content, format).map_err(stowbay_editor::Error::NoSuchCharacter)?;
    save(&app, id, &path, &content, known.as_deref()).await
}

async fn save(app: &App, id: i64, path: &str, content: &[u8], known: Option<&str>) -> Result<Found> {
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    Ok(stowbay_editor::save(&mut session, &app.history, id, path, content, known).await?)
}

/// An empty one.
#[tauri::command]
pub async fn make_file(app: State<'_, App>, id: i64, folder: String, name: String) -> Result<()> {
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    check_free(&mut session, &folder, &name).await?;
    session.put(&join(&folder, &name), b"", None, None).await?;
    Ok(())
}

#[tauri::command]
pub fn list_versions(app: State<'_, App>, id: i64, path: String) -> Result<Vec<Version>> {
    let server = app.site(id)?.server.address();
    Ok(app.history.versions(&Place { site: id, server: &server, path: &path })?)
}

#[tauri::command]
pub async fn read_version(app: State<'_, App>, version: i64) -> Result<Text> {
    let content = app.history.content(version)?.ok_or(Error::NoVersion)?;
    Ok(decode(&content).ok_or(stowbay_editor::Error::NotText)?)
}

/// What there is now becomes one more version.
#[tauri::command]
pub async fn restore_version(app: State<'_, App>, id: i64, path: String, version: i64) -> Result<()> {
    let content = app.history.content(version)?.ok_or(Error::NoVersion)?;
    save(&app, id, &path, &content, None).await.map(drop)
}
