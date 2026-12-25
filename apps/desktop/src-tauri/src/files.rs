//! What is done with the files of a site, apart from looking at them.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use stowbay_engine::names::join;
use stowbay_engine::{Kind, Session, TRASH};
use stowbay_history::Place;
use stowbay_queue::{Existing, Root, conflicts};
use tauri::State;

use crate::commands::{App, seconds};
use crate::error::{Error, Result};

/// A name that stays in its folder. A line break would end the command and start another one.
fn check(name: &str) -> Result<()> {
    if name.is_empty() || name == "." || name == ".." || name.contains(['/', '\r', '\n', '\0']) {
        return Err(Error::BadName);
    }
    Ok(())
}

pub async fn check_free(session: &mut Session, folder: &str, name: &str) -> Result<()> {
    check(name)?;
    let listing = session.list_for(folder, &[name]).await?;
    if listing.entries.iter().any(|entry| entry.name == name) { Err(Error::Taken) } else { Ok(()) }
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

/// What was done before something failed is also needed: to show it and to undo it.
#[derive(Serialize)]
pub struct Moved {
    names: Vec<String>,
    problem: Option<Error>,
}

/// Moves things to the trash. Returns their names there.
#[tauri::command]
pub async fn trash(app: State<'_, App>, id: i64, folder: String, names: Vec<String>) -> Result<Moved> {
    names.iter().try_for_each(|name| check(name))?;
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    let mut moved = Moved { names: Vec::new(), problem: None };
    for name in names {
        match session.trash(&join(&folder, &name)).await {
            Ok(name) => moved.names.push(name),
            Err(e) => {
                moved.problem = Some(e.into());
                break;
            }
        }
    }
    Ok(moved)
}

#[derive(Serialize)]
pub struct Trash {
    /// Where the things in the trash are.
    folder: String,
    entries: Vec<Trashed>,
}

#[derive(Serialize)]
struct Trashed {
    /// The one it has in the trash.
    name: String,
    /// Where it was.
    path: String,
    folder: bool,
    size: u64,
    /// Seconds since 1970.
    deleted: u64,
}

#[tauri::command]
pub async fn list_trash(app: State<'_, App>, id: i64) -> Result<Trash> {
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    let entries = session.trashed().await?.into_iter().map(|trashed| Trashed {
        folder: trashed.entry.kind == Kind::Folder,
        size: trashed.entry.size,
        deleted: seconds(trashed.deleted),
        name: trashed.entry.name,
        path: trashed.path,
    });
    Ok(Trash { entries: entries.collect(), folder: join(session.home(), TRASH) })
}

/// Puts things of the trash back. Returns where.
#[tauri::command]
pub async fn restore(app: State<'_, App>, id: i64, names: Vec<String>) -> Result<Moved> {
    let site = app.site(id)?;
    let mut session = site.session.lock().await;
    let trashed = session.trashed().await?;
    let mut moved = Moved { names: Vec::new(), problem: None };
    for trashed in trashed.iter().filter(|trashed| names.contains(&trashed.entry.name)) {
        match session.restore(trashed).await {
            Ok(path) => moved.names.push(path),
            Err(e) => {
                moved.problem = Some(e.into());
                break;
            }
        }
    }
    Ok(moved)
}

/// Without going through the trash: it cannot be undone.
#[tauri::command]
pub async fn delete_forever(app: State<'_, App>, id: i64, folder: String, names: Vec<String>) -> Result<()> {
    names.iter().try_for_each(|name| check(name))?;
    app.queue.delete(id, &app.site(id)?.server, &folder, &names)?;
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

/// Shows a finished download in the file manager of the system.
#[tauri::command]
pub fn reveal(app: State<'_, App>, transfer: i64) -> Result<()> {
    let transfers = app.queue.transfers()?;
    let Some(transfer) = transfers.into_iter().find(|found| found.id == transfer) else { return Ok(()) };
    let folder = Path::new(&transfer.folder);
    let file = folder.join(&transfer.name);
    // It may have been moved since then.
    let shown = if file.exists() { &file } else { folder };
    tauri_plugin_opener::reveal_item_in_dir(shown).map_err(|e| Error::Unexpected(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_stays_in_its_folder() {
        assert!([".htaccess", "a b", "...", "ñ"].iter().all(|name| check(name).is_ok()));
        assert!(["", ".", "..", "a/b", "/", "a\r\nDELE b"].iter().all(|name| check(name).is_err()));
    }
}
