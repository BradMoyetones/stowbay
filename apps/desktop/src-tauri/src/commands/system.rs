use tauri::{AppHandle, State};

use crate::app::App;
use crate::error::{Error, Result};
use crate::settings::Values;
use crate::window::{self, Place};

#[tauri::command]
pub fn get_settings(app: State<'_, App>) -> Values {
    app.settings.get()
}

#[tauri::command]
pub fn save_settings(handle: AppHandle, app: State<'_, App>, settings: Values) -> Result<()> {
    app.settings.save(&handle, settings)
}

/// A notice of the system. `place` is where a click on it takes.
#[tauri::command]
pub fn notify(app: AppHandle, title: String, text: String, place: Option<Place>) -> Result<()> {
    window::notify(&app, &title, &text, place).map_err(|e| Error::Unexpected(e.to_string()))
}
