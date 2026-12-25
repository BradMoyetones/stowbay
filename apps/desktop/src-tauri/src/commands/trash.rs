use serde::Serialize;
use stowbay_engine::names::join;
use stowbay_engine::{Kind, TRASH};
use tauri::State;

use super::{check, seconds};
use crate::app::App;
use crate::error::{Error, Result};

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
