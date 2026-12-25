use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;

use crate::error::{Error, Result};

/// What the person chose. What is missing in the file is as it comes.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Values {
    /// Closing the window leaves the app next to the clock.
    pub background: bool,
    /// It opens, hidden, with the session of the person.
    pub autostart: bool,
    pub notify_backups: bool,
    pub notify_problems: bool,
    pub notify_transfers: bool,
}

impl Default for Values {
    fn default() -> Self {
        Self { background: true, autostart: false, notify_backups: true, notify_problems: true, notify_transfers: true }
    }
}

pub struct Settings {
    path: PathBuf,
    values: Mutex<Values>,
}

impl Settings {
    pub fn open(path: PathBuf) -> Self {
        // Nothing in it is worth not opening the app.
        let values = std::fs::read(&path).ok().and_then(|text| serde_json::from_slice(&text).ok());
        Self { path, values: Mutex::new(values.unwrap_or_default()) }
    }

    fn values(&self) -> MutexGuard<'_, Values> {
        self.values.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn get(&self) -> Values {
        self.values().clone()
    }

    pub fn save(&self, app: &AppHandle, values: Values) -> Result<()> {
        let mut now = self.values();
        // In development it would open the program that is being tested.
        if values.autostart != now.autostart && !cfg!(debug_assertions) {
            let system = app.autolaunch();
            let changed = if values.autostart { system.enable() } else { system.disable() };
            changed.map_err(|e| Error::Unexpected(e.to_string()))?;
        }
        self.write(&values).map_err(Error::Settings)?;
        *now = values;
        Ok(())
    }

    fn write(&self, values: &Values) -> std::io::Result<()> {
        // In another file first, so that being cut does not leave half of them.
        let new = self.path.with_extension("new");
        std::fs::write(&new, serde_json::to_vec_pretty(values)?)?;
        std::fs::rename(new, &self.path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_of_before_or_a_broken_one_is_not_a_problem() {
        let path = std::env::temp_dir().join(format!("stowbay-settings-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&path);
        assert_eq!(Settings::open(path.clone()).get(), Values::default());
        std::fs::write(&path, r#"{ "background": false, "something_else": 1 }"#).unwrap();
        let settings = Settings::open(path.clone());
        assert_eq!(settings.get(), Values { background: false, ..Values::default() });
        settings.write(&Values { notify_backups: false, ..Values::default() }).unwrap();
        assert!(!Settings::open(path.clone()).get().notify_backups);
        std::fs::write(&path, "{ half").unwrap();
        assert_eq!(Settings::open(path.clone()).get(), Values::default());
        std::fs::remove_file(path).unwrap();
    }
}
