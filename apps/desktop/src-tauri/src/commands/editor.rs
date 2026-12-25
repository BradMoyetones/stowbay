use stowbay_editor::{Format, Found, Opened, Seen, encode};
use tauri::State;

use crate::app::App;
use crate::error::Result;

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

/// What it replaces becomes a version.
pub(super) async fn save(app: &App, id: i64, path: &str, content: &[u8], known: Option<&str>) -> Result<Found> {
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    Ok(stowbay_editor::save(&mut session, &app.history, id, path, content, known).await?)
}
