//! Opens a database and brings it up to date.

use std::path::Path;

use rusqlite::{Connection, Result};

/// `user_version` says how many `migrations` the database already has. To change it, add one; never edit an old one.
/// `:memory:` is a database for tests.
pub fn open(path: &Path, migrations: &[&str]) -> Result<Connection> {
    let mut db = Connection::open(path)?;
    // With the log apart, saving does not wait for the disk each time. Losing power may lose the last moments, but it
    // does not damage anything.
    db.pragma_update_and_check(None, "journal_mode", "WAL", |_| Ok(()))?;
    db.pragma_update(None, "synchronous", "NORMAL")?;
    db.pragma_update(None, "foreign_keys", true)?;
    let done: i64 = db.pragma_query_value(None, "user_version", |row| row.get(0))?;
    for (version, migration) in (1i64..).zip(migrations).skip(done as usize) {
        let step = db.transaction()?;
        step.execute_batch(migration)?;
        step.pragma_update(None, "user_version", version)?;
        step.commit()?;
    }
    Ok(db)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_migration_runs_once_and_whole() {
        let path = std::env::temp_dir().join(format!("stowbay-database-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let first = "CREATE TABLE a (x INTEGER); INSERT INTO a VALUES (1);";
        open(&path, &[first]).unwrap();
        assert!(open(&path, &[first, "INSERT INTO a VALUES (2); INSERT INTO missing VALUES (3);"]).is_err());
        let db = open(&path, &[first, "INSERT INTO a VALUES (4);"]).unwrap();
        let sum: i64 = db.query_row("SELECT sum(x) FROM a", [], |row| row.get(0)).unwrap();
        assert_eq!(sum, 5);
        drop(db);
        std::fs::remove_file(&path).unwrap();
    }
}
