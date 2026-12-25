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

/// In the browser of the person. Only web pages: anything else would open a program.
#[tauri::command]
pub fn open_link(url: String) -> Result<()> {
    if !url.starts_with("https://") {
        return Err(Error::Unexpected(url));
    }
    tauri_plugin_opener::open_url(url, None::<&str>).map_err(|e| Error::Unexpected(e.to_string()))
}
