//! The queue, for the interface.

use stowbay_queue::{Problem, Transfer};
use tauri::State;

use crate::commands::App;
use crate::error::Result;

/// The ones that are shown when something failed. If there are more, their number says so.
const FAILURES: usize = 200;

#[tauri::command]
pub fn list_transfers(app: State<'_, App>) -> Result<Vec<Transfer>> {
    Ok(app.queue.transfers()?)
}

/// Without `transfer`, all of them.
#[tauri::command]
pub fn pause_transfers(app: State<'_, App>, transfer: Option<i64>) -> Result<()> {
    Ok(app.queue.pause(transfer)?)
}

/// Without `transfer`, all of them.
#[tauri::command]
pub fn resume_transfers(app: State<'_, App>, transfer: Option<i64>) -> Result<()> {
    Ok(app.queue.resume(transfer)?)
}

#[tauri::command]
pub fn retry_transfer(app: State<'_, App>, transfer: i64) -> Result<()> {
    Ok(app.queue.retry(transfer)?)
}

/// Finished or not. What was halfway is cleaned.
#[tauri::command]
pub fn remove_transfers(app: State<'_, App>, transfers: Vec<i64>) -> Result<()> {
    for transfer in transfers {
        app.queue.remove(transfer)?;
    }
    Ok(())
}

/// Path and reason of what failed.
#[tauri::command]
pub fn list_failures(app: State<'_, App>, transfer: i64) -> Result<Vec<(String, Problem)>> {
    Ok(app.queue.failures(transfer, FAILURES)?)
}
