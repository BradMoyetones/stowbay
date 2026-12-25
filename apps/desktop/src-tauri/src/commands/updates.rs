use tauri::ipc::Channel;
use tauri::{AppHandle, State};

use crate::error::Result;
use crate::updates::{NewVersion, Updates};

#[tauri::command]
pub fn just_updated(updates: State<'_, Updates>) -> bool {
    updates.just_updated()
}

#[tauri::command]
pub async fn look_for_update(handle: AppHandle, updates: State<'_, Updates>) -> Result<Option<NewVersion>> {
    updates.look(&handle).await
}

/// `progress` receives how much has arrived, out of 100.
#[tauri::command]
pub async fn download_update(updates: State<'_, Updates>, progress: Channel<u8>) -> Result<()> {
    updates
        .download(|percent| {
            let _ = progress.send(percent);
        })
        .await
}

#[tauri::command]
pub async fn install_update(handle: AppHandle, updates: State<'_, Updates>) -> Result<()> {
    updates.install(&handle)
}
