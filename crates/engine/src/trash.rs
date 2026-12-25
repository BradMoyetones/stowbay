//! What is deleted goes to a folder on the server itself: moving is instant, whatever the size. Each thing there is
//! called `<when>_<where it was>`, so any copy of the app can put it back, even on another computer.

use std::time::SystemTime;

use jiff::Timestamp;
use jiff::civil::DateTime;
use jiff::tz::Offset;

use crate::connection::{Connection, known};
use crate::names::{free_name, join, split};
use crate::{Entry, Error, Result};

/// Name of that folder, in the one the server puts us in.
pub const TRASH: &str = ".stowbay-trash";
/// The trash may be inside the public part of the site: nobody has to be able to read it from a browser.
const CLOSED: &str = "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n\
                      <IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n";
/// The longest name that Linux allows.
const LONGEST_NAME: usize = 255;
const WHEN: &str = "%Y%m%dT%H%M%S%.3fZ";

/// Something in the trash.
#[derive(Clone, Debug, PartialEq)]
pub struct Trashed {
    /// As it is on the server. Its name is the one in the trash.
    pub entry: Entry,
    /// Where it was.
    pub path: String,
    pub deleted: SystemTime,
}

impl Trashed {
    fn read(entry: Entry) -> Option<Self> {
        let (deleted, path) = read_name(&entry.name)?;
        Some(Self { path, deleted, entry })
    }
}

fn read_name(name: &str) -> Option<(SystemTime, String)> {
    let (when, path) = name.split_once('_')?;
    let deleted = Offset::UTC.to_timestamp(DateTime::strptime(WHEN, when).ok()?).ok()?.try_into().ok()?;
    let path = path.replace("%2F", "/").replace("%25", "%");
    path.starts_with('/').then_some((deleted, path))
}

/// Where something was, from the name it has in the trash.
pub fn path_before_trash(name: &str) -> Option<String> {
    Some(read_name(name)?.1)
}

fn name_in_trash(path: &str, now: Timestamp) -> Result<String> {
    let name = format!("{}_{}", now.strftime(WHEN), path.replace('%', "%25").replace('/', "%2F"));
    // shortcut: such a long path cannot go to the trash; keep the path in a file next to it if it ever happens.
    if name.len() > LONGEST_NAME { Err(Error::PathTooLong) } else { Ok(name) }
}

impl Connection {
    /// Moves something to the trash. Returns its name there.
    pub async fn trash(&mut self, home: &str, path: &str) -> Result<String> {
        let folder = join(home, TRASH);
        let name = name_in_trash(path, Timestamp::now())?;
        if !self.trash_ready {
            self.prepare_trash(&folder).await?;
        }
        let moved = self.rename(path, &join(&folder, &name)).await;
        // If someone took the trash away meanwhile, the next time makes it again.
        self.trash_ready = moved.is_ok();
        moved.map(|()| name)
    }

    /// Makes the trash if it is missing, and closes it to browsers before anything goes in.
    async fn prepare_trash(&mut self, folder: &str) -> Result<()> {
        let closed = join(folder, ".htaccess");
        if self.size(&closed).await? == Some(CLOSED.len() as u64) {
            return Ok(());
        }
        if !self.enter(folder).await? {
            self.make_folder(folder).await?;
        }
        // Servers that do not let anyone write this file are left as they are.
        known(self.send(&mut CLOSED.as_bytes(), &closed, 0, &Default::default()).await).map(drop)
    }

    /// What there is in the trash, the latest first.
    pub async fn trashed(&mut self, home: &str) -> Result<Vec<Trashed>> {
        let folder = join(home, TRASH);
        if !self.enter(&folder).await? {
            return Ok(Vec::new());
        }
        let mut trashed: Vec<_> = self.list(&folder).await?.entries.into_iter().filter_map(Trashed::read).collect();
        trashed.sort_by(|a, b| b.deleted.cmp(&a.deleted).then_with(|| a.path.cmp(&b.path)));
        Ok(trashed)
    }

    /// Puts something back and returns where: its old path, or a free name next to it if something is there now.
    pub async fn restore(&mut self, home: &str, trashed: &Trashed) -> Result<String> {
        let (folder, name) = split(&trashed.path);
        self.make_all_folders(folder).await?;
        let listing = self.list_for(folder, &[name]).await?;
        let path = join(folder, &free_name(name, |name| listing.entries.iter().any(|entry| entry.name == name)));
        // Renaming over a file deletes it.
        if self.exists(&path).await? {
            return Err(Error::Refused(path));
        }
        self.rename(&join(&join(home, TRASH), &trashed.entry.name), &path).await?;
        Ok(path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Kind;

    #[test]
    fn the_name_in_the_trash_says_when_and_where_from() {
        let now: Timestamp = "2026-12-25T15:45:12.381Z".parse().unwrap();
        for path in ["/public_html/wp-config.php", "/a_b/100%/%2F.txt", "/men\u{F7FA}"] {
            let name = name_in_trash(path, now).unwrap();
            assert!(!name.contains('/') && name.starts_with("20261225T154512.381Z_"), "{name}");
            let entry = Entry { name, kind: Kind::File, size: 0, modified: SystemTime::UNIX_EPOCH, permissions: None };
            let trashed = Trashed::read(entry).unwrap();
            assert_eq!((trashed.path.as_str(), trashed.deleted), (path, SystemTime::try_from(now).unwrap()));
        }
        assert!(matches!(name_in_trash(&"/a".repeat(100), now), Err(Error::PathTooLong)));
    }

    #[test]
    fn what_is_not_ours_is_not_shown() {
        for name in [".htaccess", "notas_viejas.txt", "20261225T154512.381Z_sin-barra"] {
            let entry = Entry {
                name: name.into(),
                kind: Kind::File,
                size: 0,
                modified: SystemTime::UNIX_EPOCH,
                permissions: None,
            };
            assert_eq!(Trashed::read(entry), None, "{name}");
        }
    }
}
