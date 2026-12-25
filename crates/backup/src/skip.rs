//! What is not worth copying: it is made again on its own, or it is a copy of the rest. The person sees the list.

use stowbay_engine::Entry;
use stowbay_engine::names::split;

/// Folders that are left out wherever they are, with the reason that the interface explains.
const FOLDERS: [(&str, &str); 1] = [("node_modules", "dependencies")];

/// The end of the path. A folder named `cache` alone is not enough: many plugins keep their code in one.
const PLACES: [(&str, &str); 13] = [
    ("wp-content/cache", "cache"),
    ("wp-content/et-cache", "cache"),
    ("wp-content/litespeed", "cache"),
    ("wp-content/upgrade", "cache"),
    ("storage/framework/cache", "cache"),
    ("storage/framework/sessions", "cache"),
    ("storage/framework/views", "cache"),
    ("var/cache", "cache"),
    ("var/sessions", "cache"),
    ("wp-content/ai1wm-backups", "otherBackups"),
    ("wp-content/backups-dup-lite", "otherBackups"),
    ("wp-content/updraft", "otherBackups"),
    ("wp-snapshots", "otherBackups"),
];

/// Files that only grow.
const LOGS: [&str; 2] = ["error_log", "wp-content/debug.log"];

/// The dumps of one database can come in several files, one after another.
const TOGETHER: u64 = 10 * 60;

fn is_at(path: &str, end: &str) -> bool {
    path.strip_suffix(end).is_some_and(|start| start.ends_with('/'))
}

/// Why something is left out. None if it is copied.
fn reason(path: &str, folder: bool) -> Option<&'static str> {
    if !folder {
        return LOGS.iter().any(|end| is_at(path, end)).then_some("log");
    }
    let by_name = FOLDERS.iter().find(|(name, _)| *name == split(path).1);
    by_name.or_else(|| PLACES.iter().find(|(end, _)| is_at(path, end))).map(|(_, reason)| *reason)
}

/// Whether a file is a database that some tool saved there.
pub fn is_dump(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    let packed = [".gz", ".zip", ".bz2"].iter().find_map(|end| name.strip_suffix(end));
    let inside = packed.unwrap_or(&name);
    // UpdraftPlus: `backup_2026-12-25-0300_mitienda_a1b2c3-db.gz`, and `-db1`, `-db2`… if there are more.
    inside.ends_with(".sql")
        || packed.is_some() && inside.trim_end_matches(|c: char| c.is_ascii_digit()).ends_with("-db")
}

/// What to do with something of a folder.
#[derive(Debug, PartialEq)]
pub enum Fate {
    Copy,
    /// The folder itself is copied, because there are programs that need it, but not what is inside.
    Skip(&'static str),
    /// Only its last database is copied.
    LastDump(&'static str),
}

pub fn fate(path: &str, folder: bool) -> Fate {
    match reason(path, folder) {
        Some(reason @ "otherBackups") => Fate::LastDump(reason),
        Some(reason) => Fate::Skip(reason),
        None => Fate::Copy,
    }
}

/// Of the folder where another tool leaves its copies, the files of its last database.
pub fn last_dump(entries: Vec<Entry>) -> Vec<Entry> {
    let dumps: Vec<_> = entries.into_iter().filter(|entry| is_dump(&entry.name)).collect();
    let Some(last) = dumps.iter().map(|entry| entry.modified).max() else { return dumps };
    dumps
        .into_iter()
        .filter(|entry| last.duration_since(entry.modified).is_ok_and(|before| before.as_secs() < TOGETHER))
        .collect()
}

#[cfg(test)]
mod tests {
    use std::time::{Duration, SystemTime};

    use stowbay_engine::Kind;

    use super::*;

    #[test]
    fn leaves_out_only_what_it_knows() {
        for (path, folder, expected) in [
            ("/public_html/wp-content/cache", true, Fate::Skip("cache")),
            ("/public_html/app/node_modules", true, Fate::Skip("dependencies")),
            ("/public_html/wp-content/updraft", true, Fate::LastDump("otherBackups")),
            ("/error_log", false, Fate::Skip("log")),
            ("/blog/wp-content/debug.log", false, Fate::Skip("log")),
            // The code of a plugin, and files that only share the name.
            ("/wp-content/plugins/shop/includes/cache", true, Fate::Copy),
            ("/public_html/cache", true, Fate::Copy),
            ("/public_html/my-wp-content/cache", true, Fate::Copy),
            ("/wp-content/cache", false, Fate::Copy),
            ("/public_html/php_error_log", false, Fate::Copy),
            ("/node_modules", false, Fate::Copy),
        ] {
            assert_eq!(fate(path, folder), expected, "{path}");
        }
    }

    #[test]
    fn keeps_the_last_database() {
        let at = |name: &str, minutes: u64| Entry {
            name: name.into(),
            kind: Kind::File,
            size: 1,
            modified: SystemTime::UNIX_EPOCH + Duration::from_secs(minutes * 60),
            permissions: None,
        };
        let left = last_dump(vec![
            at("backup_2026-12-24_shop_a1-db.gz", 100),
            at("backup_2026-12-25_shop_b2-db.gz", 1000),
            at("backup_2026-12-25_shop_b2-db1.gz", 1003),
            at("backup_2026-12-25_shop_b2-plugins.zip", 1004),
            at("index.html", 2000),
        ]);
        let names: Vec<_> = left.iter().map(|entry| entry.name.as_str()).collect();
        assert_eq!(names, ["backup_2026-12-25_shop_b2-db.gz", "backup_2026-12-25_shop_b2-db1.gz"]);
        assert!(last_dump(vec![at("index.html", 1)]).is_empty());
        assert!(["shop.sql", "shop.SQL.gz", "shop.sql.zip"].iter().all(|name| is_dump(name)));
        assert!(!["-db.php", "sql.php", "shop-db", "mysql.zip"].iter().any(|name| is_dump(name)));
    }
}
