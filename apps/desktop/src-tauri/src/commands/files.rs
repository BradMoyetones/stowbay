use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use stowbay_engine::names::{is_ours, join};
use stowbay_engine::{Kind, Listing};
use stowbay_history::Place;
use stowbay_queue::{Existing, Root, conflicts};
use tauri::State;

use super::{check, check_free, seconds};
use crate::app::App;
use crate::error::Result;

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
    let open = app.site(id)?;
    let mut session = open.session.lock().await;
    let listing = session.list(&path).await?;
    Ok(Folder::from(listing, session.latency().as_millis()))
}

impl Folder {
    fn from(listing: Listing, latency: u128) -> Self {
        let entries = listing.entries.into_iter().filter(|entry| !is_ours(&entry.name)).map(|entry| {
            let (kind, target, folder) = match entry.kind {
                Kind::File => ("file", None, false),
                Kind::Folder => ("folder", None, true),
                Kind::Link { target, to_folder } => ("link", Some(target), to_folder),
            };
            let modified = seconds(entry.modified);
            Entry { name: entry.name, kind, target, folder, size: entry.size, modified, permissions: entry.permissions }
        });
        Self { entries: entries.collect(), truncated: listing.truncated, unreadable: listing.unreadable, latency }
    }
}

/// Uploads files and folders of this computer to a folder. If some names are taken and nobody has said what to do with
/// them, it returns those names and does nothing.
#[tauri::command]
pub async fn upload(
    app: State<'_, App>,
    id: i64,
    folder: String,
    paths: Vec<PathBuf>,
    existing: Option<Existing>,
) -> Result<Vec<String>> {
    let site = app.site(id)?;
    let names: Vec<_> = paths.iter().filter_map(|path| path.file_name()?.to_str()).collect();
    let listing = site.session.lock().await.list_for(&folder, &names).await?;
    let taken = conflicts(&paths, &listing);
    if existing.is_none() && !taken.is_empty() {
        return Ok(taken);
    }
    let existing = existing.unwrap_or(Existing::KeepBoth);
    app.queue.upload(id, &site.server, paths, &folder, listing, existing).await?;
    Ok(Vec::new())
}

#[derive(Deserialize)]
pub struct Chosen {
    name: String,
    folder: bool,
    size: u64,
}

#[tauri::command]
pub async fn download(app: State<'_, App>, id: i64, folder: String, chosen: Vec<Chosen>, to: PathBuf) -> Result<()> {
    chosen.iter().try_for_each(|chosen| check(&chosen.name))?;
    let roots = chosen.into_iter().map(|Chosen { name, folder, size }| Root { name, folder, size });
    app.queue.download(id, &app.site(id)?.server, &folder, &roots.collect::<Vec<_>>(), &to)?;
    Ok(())
}

#[tauri::command]
pub async fn rename(app: State<'_, App>, id: i64, folder: String, from: String, to: String) -> Result<()> {
    check(&from)?;
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    check_free(&mut session, &folder, &to).await?;
    let (from, to) = (join(&folder, &from), join(&folder, &to));
    session.rename(&from, &to).await?;
    let server = site.server.address();
    Ok(app.history.moved(&Place { site: id, server: &server, path: &from }, &to)?)
}

#[tauri::command]
pub async fn make_folder(app: State<'_, App>, id: i64, folder: String, name: String) -> Result<()> {
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    check_free(&mut session, &folder, &name).await?;
    Ok(session.make_folder(&join(&folder, &name)).await?)
}

/// An empty file.
#[tauri::command]
pub async fn make_file(app: State<'_, App>, id: i64, folder: String, name: String) -> Result<()> {
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    check_free(&mut session, &folder, &name).await?;
    session.put(&join(&folder, &name), b"", None, None).await?;
    Ok(())
}
