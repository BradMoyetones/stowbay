//! Passwords live in the system keychain (Credential Manager on Windows), one item per site. Never in the database.

use keyring::Entry;

use crate::error::Result;

const SERVICE: &str = "com.stowbay.desktop";

fn entry(site: i64) -> keyring::Result<Entry> {
    Entry::new(SERVICE, &format!("site-{site}"))
}

pub fn get(site: i64) -> Result<Option<String>> {
    match entry(site)?.get_password() {
        Ok(password) => Ok(Some(password)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

pub fn set(site: i64, password: &str) -> Result<()> {
    Ok(entry(site)?.set_password(password)?)
}

pub fn delete(site: i64) -> Result<()> {
    match entry(site)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.into()),
    }
}
