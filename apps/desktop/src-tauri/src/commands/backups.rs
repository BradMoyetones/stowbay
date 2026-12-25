use std::path::Path;

use stowbay_backup::{Change, Chosen, Every, LeftOut, Overview, Plan, Preview, Version};
use stowbay_history::LIMIT;
use stowbay_queue::Restored;
use tauri::State;

use crate::app::App;
use crate::error::{Error, Result};

/// The changes that are shown of one copy. If there are more, their number says so.
const CHANGES: usize = 5_000;
/// The same, for what a copy does not have.
const LEFT_OUT: usize = 500;

#[tauri::command]
pub async fn backup_overview(app: State<'_, App>, site: i64) -> Result<Overview> {
    Ok(app.backups.overview(site)?)
}

/// Prepares the copies of a site that is connected, in a new folder inside `parent`, and starts the first one.
#[tauri::command]
pub async fn create_backup(
    app: State<'_, App>,
    site: i64,
    remote: String,
    parent: String,
    every: Every,
    weekday: i8,
    minute: i16,
) -> Result<()> {
    let open = app.site(site)?;
    let name = app.sites.get(site)?.ok_or(Error::NoSite)?.name;
    // Now it is easy to correct a folder that does not exist.
    open.session.lock().await.list(&remote).await?;
    let plan = Plan { site, server: open.server.address(), remote, folder: String::new(), every, weekday, minute };
    app.backups.create(plan, Path::new(&parent), &name)?;
    Ok(app.backups.start(site, false)?)
}

#[tauri::command]
pub async fn reschedule_backup(app: State<'_, App>, site: i64, every: Every, weekday: i8, minute: i16) -> Result<()> {
    Ok(app.backups.reschedule(site, every, weekday, minute)?)
}

/// The site has another address, but the person says that it is the same server.
#[tauri::command]
pub async fn follow_backup(app: State<'_, App>, site: i64) -> Result<()> {
    Ok(app.backups.follow(site, &app.server(site)?)?)
}

/// The person says where the folder of the copies is now.
#[tauri::command]
pub async fn relocate_backup(app: State<'_, App>, site: i64, folder: String) -> Result<()> {
    Ok(app.backups.relocate(site, Path::new(&folder))?)
}

/// The files that were copied stay.
#[tauri::command]
pub async fn forget_backup(app: State<'_, App>, site: i64) -> Result<()> {
    Ok(app.backups.forget(site).await?)
}

/// `accept`, if the person knows that many files were deleted from the server.
#[tauri::command]
pub async fn start_backup(app: State<'_, App>, site: i64, accept: bool) -> Result<()> {
    Ok(app.backups.start(site, accept)?)
}

#[tauri::command]
pub async fn stop_backup(app: State<'_, App>, site: i64) -> Result<()> {
    app.backups.stop(site);
    Ok(())
}

#[tauri::command]
pub async fn list_changes(app: State<'_, App>, run: i64) -> Result<Vec<Change>> {
    Ok(app.backups.changes(run, CHANGES)?)
}

#[tauri::command]
pub async fn list_left_out(app: State<'_, App>, run: i64) -> Result<Vec<LeftOut>> {
    Ok(app.backups.left_out(run, LEFT_OUT)?)
}

/// What a copy had in a folder.
#[tauri::command]
pub async fn list_backup_folder(app: State<'_, App>, run: i64, path: String) -> Result<Vec<Version>> {
    Ok(app.backups.folder(run, &path)?)
}

/// What would change on the server. Nothing does until it is accepted.
#[tauri::command]
pub async fn prepare_restore(app: State<'_, App>, site: i64, chosen: Chosen) -> Result<Preview> {
    Ok(app.backups.prepare(site, chosen, LIMIT).await?)
}

/// Uploads what was shown. It goes on as any other transfer.
#[tauri::command]
pub async fn accept_restore(app: State<'_, App>, site: i64, preview: i64) -> Result<()> {
    let plan = app.backups.plan(site)?.ok_or(Error::NoSite)?;
    let server = app.server(site)?;
    // If it cannot be known, it stays.
    let is_needed = |folder: &Path| app.queue.needs(folder).unwrap_or(true);
    // Many files can take their time.
    let files = tokio::task::block_in_place(|| app.backups.accept(site, &server, preview, is_needed))?;
    let files = files.into_iter().map(|file| Restored { source: file.source, target: file.target, mode: file.mode });
    app.queue.restore(site, &server, &plan.remote, files.collect())?;
    Ok(())
}

/// Opens the folder of the copies in the file manager of the system.
#[tauri::command]
pub async fn reveal_backup(app: State<'_, App>, site: i64) -> Result<()> {
    let plan = app.backups.plan(site)?.ok_or(Error::NoSite)?;
    tauri_plugin_opener::open_path(plan.folder, None::<&str>).map_err(|e| Error::Unexpected(e.to_string()))
}
