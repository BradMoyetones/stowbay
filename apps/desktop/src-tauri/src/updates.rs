//! New versions of Stowbay: whether this one has just arrived, and bringing the next one.

use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::app::App;
use crate::error::{Error, Result};

/// How long the network may stay silent.
const SILENCE: Duration = Duration::from_secs(30);

pub struct Updates {
    just_updated: bool,
    next: Mutex<Option<Next>>,
}

struct Next {
    update: Update,
    installer: Option<Vec<u8>>,
}

#[derive(Serialize)]
pub struct NewVersion {
    version: String,
    /// As they are in `releases`.
    notes: String,
}

impl Updates {
    /// `returning`: Stowbay had already been used in this computer.
    pub fn open(file: &Path, version: &str, returning: bool) -> Self {
        Self { just_updated: note(file, version) && returning, next: Mutex::default() }
    }

    fn next(&self) -> MutexGuard<'_, Option<Next>> {
        self.next.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// It is the first time that this version opens, and there was another one before.
    pub fn just_updated(&self) -> bool {
        self.just_updated
    }

    pub async fn look(&self, app: &AppHandle) -> Result<Option<NewVersion>> {
        let leaving = app.clone();
        let updater = app
            .updater_builder()
            .configure_client(|client| client.connect_timeout(SILENCE).read_timeout(SILENCE))
            // On Windows the installer ends the app right here, without going through `RunEvent::Exit`.
            .on_before_exit(move || {
                leaving.state::<App>().close();
                leaving.cleanup_before_exit();
            })
            .build()?;
        let found = updater.check().await?;
        let version = found.as_ref().map(|update| NewVersion {
            version: update.version.clone(),
            notes: update.body.clone().unwrap_or_default(),
        });
        *self.next() = found.map(|update| Next { update, installer: None });
        Ok(version)
    }

    /// Brings what `look` found. `tell` receives how much has arrived, out of 100.
    pub async fn download(&self, tell: impl Fn(u8)) -> Result<()> {
        let update = self.next().as_ref().map(|next| next.update.clone()).ok_or_else(nothing)?;
        let (mut arrived, mut told) = (0, 0);
        let on_chunk = |size: usize, total: Option<u64>| {
            arrived += size as u64;
            let percent = total.map_or(0, |total| (arrived * 100 / total.max(1)).min(100) as u8);
            if percent > told {
                told = percent;
                tell(percent);
            }
        };
        // It also checks who signed it.
        let installer = update.download(on_chunk, || {}).await?;
        *self.next() = Some(Next { update, installer: Some(installer) });
        Ok(())
    }

    /// Puts it in place of this one and opens it. It only returns if it could not.
    pub fn install(&self, app: &AppHandle) -> Result<()> {
        let next = self.next().take().ok_or_else(nothing)?;
        let installed = next.update.install(next.installer.as_ref().ok_or_else(nothing)?);
        if let Err(e) = installed {
            // To be able to try again.
            *self.next() = Some(next);
            return Err(e.into());
        }
        app.restart()
    }
}

fn nothing() -> Error {
    Error::Unexpected("there is no version to install".into())
}

/// Remembers the version that opened. Whether it was another one.
fn note(file: &Path, version: &str) -> bool {
    if std::fs::read_to_string(file).is_ok_and(|before| before == version) {
        return false;
    }
    // Without being able to remember it, every start would look like the first one.
    std::fs::write(file, version).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_has_just_arrived_only_once() {
        let file = std::env::temp_dir().join(format!("stowbay-version-{}", std::process::id()));
        let _ = std::fs::remove_file(&file);
        let just_updated = |version, returning| Updates::open(&file, version, returning).just_updated();
        // A new installation has nothing to tell.
        assert!(!just_updated("1.0.0", false));
        assert!(!just_updated("1.0.0", true));
        assert!(just_updated("1.1.0", true));
        assert!(!just_updated("1.1.0", true));
        std::fs::remove_file(&file).unwrap();
        // It comes from a version that did not remember it.
        assert!(just_updated("1.1.0", true));
        std::fs::remove_file(&file).unwrap();
        assert!(!Updates::open(&file.join("nowhere"), "1.1.0", true).just_updated());
    }
}
