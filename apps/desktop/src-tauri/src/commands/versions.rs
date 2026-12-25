use stowbay_editor::{Text, decode};
use stowbay_history::{Place, Version};
use tauri::State;

use super::editor::save;
use crate::app::App;
use crate::error::{Error, Result};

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
