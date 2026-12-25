use std::path::Path;
use std::sync::{Mutex, MutexGuard};

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use crate::error::Result;

/// `user_version` says how many of these the database already has. To change it, add one; never edit an old one.
const MIGRATIONS: &[&str] = &["
    CREATE TABLE sites (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT NOT NULL,
        host        TEXT NOT NULL,
        port        INTEGER NOT NULL,
        user        TEXT NOT NULL,
        encrypted   INTEGER NOT NULL,
        certificate TEXT
    );
"];

/// What is needed to connect, except the password: that one is in the keychain.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Site {
    /// None until it is saved.
    pub id: Option<i64>,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub user: String,
    pub encrypted: bool,
    /// Fingerprint of the certificate the person accepted, when the system does not trust it.
    pub certificate: Option<String>,
}

impl Site {
    /// The password of `saved` is only for the server and the user it was typed for, and it does not lose the
    /// encryption without being typed again.
    pub fn can_use_password_of(&self, saved: &Site) -> bool {
        (&self.host, self.port, &self.user) == (&saved.host, saved.port, &saved.user)
            && (self.encrypted || !saved.encrypted)
    }
}

pub struct Sites(Mutex<Connection>);

impl Sites {
    pub fn open(path: &Path) -> Result<Self> {
        Self::migrate(Connection::open(path)?)
    }

    fn migrate(mut db: Connection) -> Result<Self> {
        let done: i64 = db.pragma_query_value(None, "user_version", |row| row.get(0))?;
        for (version, migration) in (1i64..).zip(MIGRATIONS).skip(done as usize) {
            let step = db.transaction()?;
            step.execute_batch(migration)?;
            step.pragma_update(None, "user_version", version)?;
            step.commit()?;
        }
        Ok(Self(Mutex::new(db)))
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn all(&self) -> Result<Vec<Site>> {
        let db = self.db();
        let mut query = db.prepare("SELECT * FROM sites ORDER BY name COLLATE NOCASE, id")?;
        let sites = query.query_map([], read)?.collect::<rusqlite::Result<_>>()?;
        Ok(sites)
    }

    pub fn get(&self, id: i64) -> Result<Option<Site>> {
        get(&self.db(), id)
    }

    /// Creates it, or replaces `saved`. Returns the id, or None if meanwhile `saved` was edited or deleted.
    pub fn save(&self, site: &Site, saved: Option<&Site>) -> Result<Option<i64>> {
        let db = self.db();
        if let Some(id) = site.id
            && get(&db, id)?.as_ref() != saved
        {
            return Ok(None);
        }
        db.execute(
            "INSERT INTO sites (id, name, host, port, user, encrypted, certificate) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT (id) DO UPDATE SET name = ?2, host = ?3, port = ?4, user = ?5, encrypted = ?6, certificate = ?7",
            params![site.id, site.name, site.host, site.port, site.user, site.encrypted, site.certificate],
        )?;
        Ok(Some(site.id.unwrap_or_else(|| db.last_insert_rowid())))
    }

    pub fn delete(&self, id: i64) -> Result<()> {
        self.db().execute("DELETE FROM sites WHERE id = ?1", [id])?;
        Ok(())
    }
}

fn get(db: &Connection, id: i64) -> Result<Option<Site>> {
    Ok(db.query_row("SELECT * FROM sites WHERE id = ?1", [id], read).optional()?)
}

fn read(row: &Row<'_>) -> rusqlite::Result<Site> {
    Ok(Site {
        id: row.get("id")?,
        name: row.get("name")?,
        host: row.get("host")?,
        port: row.get("port")?,
        user: row.get("user")?,
        encrypted: row.get("encrypted")?,
        certificate: row.get("certificate")?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn site() -> Site {
        Site {
            id: None,
            name: "mitienda.com".into(),
            host: "ftp.mitienda.com".into(),
            port: 21,
            user: "demo".into(),
            encrypted: true,
            certificate: None,
        }
    }

    #[test]
    fn saves_replaces_and_deletes() {
        let sites = Sites::migrate(Connection::open_in_memory().unwrap()).unwrap();
        let mut site = site();
        let id = sites.save(&site, None).unwrap().unwrap();
        site.id = Some(id);
        assert_eq!(sites.all().unwrap(), [site.clone()]);

        let old = site.clone();
        site.certificate = Some("AB:CD".into());
        assert_eq!(sites.save(&site, Some(&old)).unwrap(), Some(id));
        assert_eq!(sites.get(id).unwrap(), Some(site.clone()));
        // A connection that started before the edit does not undo it.
        assert_eq!(sites.save(&old, Some(&old)).unwrap(), None);
        assert_eq!(sites.get(id).unwrap(), Some(site.clone()));

        sites.delete(id).unwrap();
        assert_eq!(sites.save(&site, Some(&site)).unwrap(), None);
        assert_eq!(sites.get(id).unwrap(), None);
        // An id is never used again: its password could still be in the keychain.
        site.id = None;
        assert_ne!(sites.save(&site, None).unwrap(), Some(id));
    }

    #[test]
    fn a_password_never_goes_to_another_server() {
        let saved = site();
        let renamed = Site { name: "Tienda".into(), certificate: Some("AB:CD".into()), ..site() };
        assert!(renamed.can_use_password_of(&saved));
        assert!(!Site { host: "ftp.otra.com".into(), ..site() }.can_use_password_of(&saved));
        assert!(!Site { port: 2121, ..site() }.can_use_password_of(&saved));
        assert!(!Site { user: "root".into(), ..site() }.can_use_password_of(&saved));
        let plain = Site { encrypted: false, ..site() };
        assert!(!plain.can_use_password_of(&saved));
        assert!(plain.can_use_password_of(&plain) && saved.can_use_password_of(&plain));
    }
}
