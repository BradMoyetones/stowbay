//! What the interface can ask for, by area.

pub mod backups;
pub mod editor;
pub mod files;
pub mod sites;
pub mod system;
pub mod transfers;
pub mod trash;
pub mod updates;
pub mod versions;

use std::time::SystemTime;

use stowbay_engine::Session;

use crate::error::{Error, Result};

/// Since 1970.
fn seconds(time: SystemTime) -> u64 {
    time.duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_secs()
}

/// A name that stays in its folder. A line break would end the command and start another one.
fn check(name: &str) -> Result<()> {
    if name.is_empty() || name == "." || name == ".." || name.contains(['/', '\r', '\n', '\0']) {
        return Err(Error::BadName);
    }
    Ok(())
}

async fn check_free(session: &mut Session, folder: &str, name: &str) -> Result<()> {
    check(name)?;
    let listing = session.list_for(folder, &[name]).await?;
    if listing.entries.iter().any(|entry| entry.name == name) { Err(Error::Taken) } else { Ok(()) }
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
