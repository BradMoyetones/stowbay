//! The folder of the copies on this computer. The person can open it and change what is inside: what is not what was
//! downloaded is never deleted, it goes apart.

use std::fs::{self, File};
use std::io::{ErrorKind, Read, Result};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use stowbay_engine::names::free_name;

use crate::store::{CURRENT, HISTORY, Kind, Known, Old};

const HOUR: u64 = 60 * 60;
/// Where downloads wait until they are complete.
const PARTS: &str = "parts";
/// Where what is being restored waits to be uploaded.
pub const RESTORING: &str = "restoring";
/// What the person had put or changed where a copy needed the place. Nobody cleans it.
const YOURS: &str = "yours";

/// The folder, as one copy sees it.
#[derive(Clone)]
pub struct Disk {
    root: PathBuf,
    run: i64,
    /// The one of this copy in the history.
    past: PathBuf,
    /// And in what is of the person.
    yours: PathBuf,
}

impl Disk {
    pub fn new(root: &Path, run: i64, folder: &str) -> Self {
        Self { root: root.into(), run, past: root.join(HISTORY).join(folder), yours: root.join(YOURS).join(folder) }
    }

    /// It can be on a disk that is not plugged in.
    pub fn is_there(&self) -> bool {
        self.root.is_dir()
    }

    /// Makes a folder inside. If the person has moved all of it, it is not made again where it was.
    fn make(&self, folder: &Path) -> Result<()> {
        if !self.is_there() {
            return Err(ErrorKind::NotFound.into());
        }
        fs::create_dir_all(folder)
    }

    pub fn available(&self) -> Result<u64> {
        fs4::available_space(&self.root)
    }

    pub fn current(&self, local: &str) -> PathBuf {
        self.root.join(CURRENT).join(local)
    }

    /// Where a file is while it arrives, and once it is complete.
    pub fn part(&self, id: i64) -> Result<(PathBuf, PathBuf)> {
        let parts = self.root.join(PARTS);
        self.make(&parts)?;
        Ok((parts.join(id.to_string()), parts.join(format!("{id}-whole"))))
    }

    /// Only what `part` names.
    pub fn clean_parts(&self) -> Result<()> {
        let parts = self.root.join(PARTS);
        for part in numbered(&parts)? {
            fs::remove_file(part)?;
        }
        // With something else inside, it stays.
        let _ = fs::remove_dir(parts);
        Ok(())
    }

    /// Whether a file is still what was downloaded.
    pub fn is_intact(&self, known: &Known) -> bool {
        known.kind != Kind::File || is_intact(&self.current(&known.local), known.size, known.modified)
    }

    pub fn make_folder(&self, local: &str) -> Result<()> {
        let here = self.current(local);
        if here.is_file() {
            self.move_away(&here, local)?;
        }
        self.make(&here)
    }

    /// Takes a file out of its place, because there is another one or because it is not on the server any more.
    pub fn set_aside(&self, known: &Known) -> Result<Old> {
        // Without its folder, everything would look deleted.
        if !self.is_there() {
            return Err(ErrorKind::NotFound.into());
        }
        let (here, past) = (self.current(&known.local), self.past.join(&known.local));
        match known.kind {
            Kind::File => {}
            Kind::Folder => {
                // With something inside, that thing is of the person, or it stays for some other reason.
                let _ = fs::remove_dir(here);
                return Ok(Old::Kept);
            }
            Kind::Link => return Ok(Old::Kept),
        }
        let unseen = known.since == self.run;
        // This same copy was cut just after moving it. What is there now is not that one.
        let moved = !unseen && past.exists();
        // Looked at again: since the copy began, the person may have changed it.
        if self.is_intact(known) && !moved {
            if unseen {
                return fs::remove_file(here).map(|()| Old::Dropped);
            }
            self.make(past.parent().unwrap_or(&past))?;
            return fs::rename(here, past).map(|()| Old::Kept);
        }
        if here.exists() {
            self.move_away(&here, &known.local)?;
        }
        Ok(if moved { Old::Kept } else { Old::None })
    }

    /// Puts a complete file in its place.
    pub fn place(&self, whole: &Path, local: &str, modified: i64) -> Result<()> {
        let here = self.current(local);
        date(whole, modified)?;
        self.make(here.parent().unwrap_or(&here))?;
        if here.exists() {
            self.move_away(&here, local)?;
        }
        fs::rename(whole, here)
    }

    /// Something of the person, or that nobody knows what it is.
    fn move_away(&self, here: &Path, local: &str) -> Result<()> {
        let to = self.yours.join(local);
        let folder = to.parent().unwrap_or(&to);
        self.make(folder)?;
        let name = to.file_name().unwrap_or_default().to_string_lossy();
        let name = free_name(&name, |name| folder.join(name).exists());
        fs::rename(here, folder.join(name))
    }

    /// The list of what a copy found, for whoever opens the folder without Stowbay. It is next to what the copy keeps:
    /// inside, it could be taken for a file of the server.
    pub fn write_changes(&self, text: &str) -> Result<()> {
        self.make(&self.root.join(HISTORY))?;
        fs::write(list_of(&self.past), text)
    }

    /// Deletes what a copy had kept.
    pub fn forget(&self, folder: &str) -> Result<()> {
        // An empty name would be the whole history.
        if folder.is_empty() || folder.contains(['/', '\\']) || folder.starts_with('.') {
            return Err(ErrorKind::InvalidInput.into());
        }
        let past = self.root.join(HISTORY).join(folder);
        missing_is_fine(fs::remove_file(list_of(&past)))?;
        missing_is_fine(fs::remove_dir_all(past))
    }
}

/// The names have dots: `with_extension` would cut them.
fn list_of(past: &Path) -> PathBuf {
    let mut name = past.as_os_str().to_owned();
    name.push(".txt");
    name.into()
}

/// What Stowbay leaves for a while in one of its folders has a number for a name. The rest is of the person.
pub fn numbered(folder: &Path) -> Result<Vec<PathBuf>> {
    let is_ours = |name: &str| {
        let number = name.trim_end_matches("-whole");
        !number.is_empty() && number.bytes().all(|b| b.is_ascii_digit())
    };
    let inside = match fs::read_dir(folder) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        inside => inside?,
    };
    let mut found = Vec::new();
    for entry in inside {
        let entry = entry?;
        if entry.file_name().to_str().is_some_and(is_ours) {
            found.push(entry.path());
        }
    }
    Ok(found)
}

/// Whether two paths lead to the same folder, even if it is not there.
pub fn is_same_folder(one: &Path, other: &Path) -> bool {
    let real = |path: &Path| path.canonicalize().unwrap_or_else(|_| path.into()).to_string_lossy().to_lowercase();
    real(one) == real(other)
}

/// Dates have two seconds of margin in some disks, and one hour more or less when the clocks change.
pub fn is_intact(path: &Path, size: u64, modified: i64) -> bool {
    let Ok(about) = fs::metadata(path) else { return false };
    let date = about.modified().ok().and_then(|date| date.duration_since(SystemTime::UNIX_EPOCH).ok());
    let apart = date.unwrap_or_default().as_secs().abs_diff(modified.max(0) as u64);
    about.is_file() && about.len() == size && (apart <= 2 || apart.abs_diff(HOUR) <= 2)
}

/// The date that the file has on the server.
pub fn date(path: &Path, modified: i64) -> Result<()> {
    let date = SystemTime::UNIX_EPOCH + Duration::from_secs(modified.max(0) as u64);
    File::options().write(true).open(path)?.set_modified(date)
}

pub fn same_content(one: &Path, other: &Path) -> Result<bool> {
    const CHUNK: u64 = 256 * 1024;
    let (mut one, mut other) = (File::open(one)?, File::open(other)?);
    loop {
        let (mut a, mut b) = (Vec::new(), Vec::new());
        one.by_ref().take(CHUNK).read_to_end(&mut a)?;
        other.by_ref().take(CHUNK).read_to_end(&mut b)?;
        if a != b {
            return Ok(false);
        }
        if a.is_empty() {
            return Ok(true);
        }
    }
}

pub fn missing_is_fine(result: Result<()>) -> Result<()> {
    match result {
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const DATE: i64 = 1_700_000_000;

    fn disk(test: &str) -> Disk {
        let root = std::env::temp_dir().join(format!("stowbay-disk-{test}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        Disk::new(&root, 2, "two")
    }

    fn put(disk: &Disk, local: &str, content: &str) {
        let whole = disk.part(1).unwrap().1;
        fs::write(&whole, content).unwrap();
        disk.place(&whole, local, DATE).unwrap();
    }

    fn known(disk: &Disk, local: &str, size: u64, since: i64) -> Known {
        let mut known = Known {
            id: 1,
            path: format!("/{local}"),
            local: local.into(),
            kind: Kind::File,
            size,
            modified: DATE,
            mode: None,
            target: None,
            recent: false,
            since,
            intact: true,
        };
        known.intact = disk.is_intact(&known);
        known
    }

    fn read(path: PathBuf) -> String {
        fs::read_to_string(path).unwrap()
    }

    /// How many files there are inside.
    fn tree(folder: &Path) -> usize {
        fs::read_dir(folder)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .map(|path| if path.is_dir() { tree(&path) } else { 1 })
            .sum()
    }

    #[test]
    fn what_is_replaced_goes_to_the_history() {
        let disk = disk("replace");
        put(&disk, "web/a.php", "one");
        let old = known(&disk, "web/a.php", 3, 1);
        assert!(old.intact);
        assert!(matches!(disk.set_aside(&old).unwrap(), Old::Kept));
        put(&disk, "web/a.php", "two!");
        assert_eq!((read(disk.past.join("web/a.php")), read(disk.current("web/a.php"))), ("one".into(), "two!".into()));
        // It arrived in this copy and changed again: nobody has seen it.
        let old = known(&disk, "web/a.php", 4, 2);
        assert!(matches!(disk.set_aside(&old).unwrap(), Old::Dropped));
        assert!(!disk.current("web/a.php").exists());
        assert_eq!(fs::read_dir(disk.past.join("web")).unwrap().count(), 1);
    }

    #[test]
    fn what_the_person_changed_is_not_lost() {
        let disk = disk("person");
        put(&disk, "a.txt", "one");
        fs::write(disk.current("a.txt"), "mine").unwrap();
        let old = known(&disk, "a.txt", 3, 1);
        assert!(!old.intact);
        // The content of the server is lost, and theirs is not taken for it.
        assert!(matches!(disk.set_aside(&old).unwrap(), Old::None));
        assert_eq!(read(disk.yours.join("a.txt")), "mine");
        // Something that nobody downloaded is in the way.
        fs::write(disk.current("b.txt"), "mine too").unwrap();
        put(&disk, "b.txt", "theirs");
        assert_eq!((read(disk.yours.join("b.txt")), read(disk.current("b.txt"))), ("mine too".into(), "theirs".into()));
        // The folder that the server has now is a file here.
        fs::write(disk.current("c"), "mine again").unwrap();
        disk.make_folder("c").unwrap();
        assert_eq!(read(disk.yours.join("c")), "mine again");
        // They deleted it.
        assert!(matches!(disk.set_aside(&known(&disk, "d.txt", 3, 1)).unwrap(), Old::None));
        // They changed it while the copy was running, and it had arrived in this same one.
        put(&disk, "e.txt", "one");
        let old = known(&disk, "e.txt", 3, 2);
        assert!(old.intact);
        fs::write(disk.current("e.txt"), "mine as well").unwrap();
        assert!(matches!(disk.set_aside(&old).unwrap(), Old::None));
        assert_eq!(read(disk.yours.join("e.txt")), "mine as well");
        // Nothing of this goes away when the copy is cleaned.
        disk.forget("two").unwrap();
        assert_eq!(tree(&disk.yours), 4);
    }

    #[test]
    fn what_is_put_next_to_the_copies_stays() {
        let disk = disk("next");
        let (part, whole) = disk.part(7).unwrap();
        let theirs = disk.root.join(PARTS).join("notes.txt");
        for path in [&part, &whole, &theirs] {
            fs::write(path, "x").unwrap();
        }
        disk.clean_parts().unwrap();
        assert!(!part.exists() && !whole.exists() && theirs.exists());
        fs::remove_file(theirs).unwrap();
        disk.clean_parts().unwrap();
        disk.clean_parts().unwrap();
        assert!(!disk.root.join(PARTS).exists());
    }

    /// The person moved it while a copy was running.
    #[test]
    fn a_folder_that_was_moved_is_not_made_again() {
        let disk = disk("moved");
        put(&disk, "a.txt", "one");
        let old = known(&disk, "a.txt", 3, 1);
        let away = disk.root.with_extension("away");
        let _ = fs::remove_dir_all(&away);
        fs::rename(&disk.root, &away).unwrap();
        assert!(disk.set_aside(&old).is_err(), "it would say that the old one is lost");
        assert!(disk.part(1).is_err() && disk.make_folder("b").is_err() && disk.write_changes("+ /b").is_err());
        assert!(!disk.root.exists());
        fs::remove_dir_all(away).unwrap();
    }

    #[test]
    fn knows_when_two_paths_are_the_same_folder() {
        let disk = disk("same");
        let there = disk.root.join("There");
        fs::create_dir(&there).unwrap();
        assert!(is_same_folder(&there, &disk.root.join("There/../There")));
        assert!(!is_same_folder(&there, &disk.root));
        assert!(is_same_folder(&disk.root.join("gone"), &disk.root.join("gone")));
    }

    #[test]
    fn goes_on_after_being_cut_between_two_moves() {
        let disk = disk("cut");
        put(&disk, "a.txt", "one");
        disk.set_aside(&known(&disk, "a.txt", 3, 1)).unwrap();
        // Cut before the new one arrived to its place, and then just after.
        assert!(matches!(disk.set_aside(&known(&disk, "a.txt", 3, 1)).unwrap(), Old::Kept));
        put(&disk, "a.txt", "two!");
        assert!(matches!(disk.set_aside(&known(&disk, "a.txt", 3, 1)).unwrap(), Old::Kept));
        assert_eq!(read(disk.past.join("a.txt")), "one");
    }

    #[test]
    fn deletes_only_the_history_of_one_copy() {
        let disk = disk("forget");
        put(&disk, "a.txt", "one");
        disk.set_aside(&known(&disk, "a.txt", 3, 1)).unwrap();
        for bad in ["", ".", "..", "../current", "two/..", "a\\b"] {
            assert!(disk.forget(bad).is_err(), "{bad}");
        }
        // The server can have a file with the name of the list.
        put(&disk, "changes.txt", "one");
        disk.set_aside(&known(&disk, "changes.txt", 3, 1)).unwrap();
        disk.write_changes("- /changes.txt").unwrap();
        assert_eq!(
            (read(disk.past.join("changes.txt")), read(list_of(&disk.past))),
            ("one".into(), "- /changes.txt".into())
        );
        disk.forget("two").unwrap();
        disk.forget("two").unwrap();
        assert_eq!(fs::read_dir(disk.root.join(HISTORY)).unwrap().count(), 0);
    }

    #[test]
    fn compares_whole_files() {
        let disk = disk("compare");
        let (one, other) = (disk.root.join("one"), disk.root.join("other"));
        let mut content = vec![7u8; 600 * 1024];
        fs::write(&one, &content).unwrap();
        fs::write(&other, &content).unwrap();
        assert!(same_content(&one, &other).unwrap());
        *content.last_mut().unwrap() = 8;
        fs::write(&other, &content).unwrap();
        assert!(!same_content(&one, &other).unwrap());
    }
}
