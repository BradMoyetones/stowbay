//! Decides, with the content of a folder on one side and on the other, what has to travel and with which name.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use stowbay_engine::names::{free_name, join, local_name};
use stowbay_engine::{Entry, Kind, Listing, PART, TRASH};

use crate::Problem;
use crate::store::{Content, Existing, NewItem};

/// What there is inside a folder of this computer.
pub fn read_folder(folder: &Path) -> std::io::Result<Vec<PathBuf>> {
    let mut paths = fs::read_dir(folder)?.map(|entry| Ok(entry?.path())).collect::<std::io::Result<Vec<_>>>()?;
    paths.sort();
    Ok(paths)
}

/// The name of a path, if a server can take it: a line break would end the command and start another one.
pub fn remote_name(path: &Path) -> Option<&str> {
    path.file_name()?.to_str().filter(|name| !name.contains(['\r', '\n', '\0']))
}

/// Uploads `paths` to the folder `to`, that now has `listing`. Folders merge with those of the same name; `existing`
/// is for the files. `follow` goes into links to folders, for what the person chose; inside a folder they could go
/// round in circles.
pub fn upload(paths: Vec<PathBuf>, to: &str, listing: &Listing, existing: Existing, follow: bool) -> Content {
    let there: HashMap<&str, &Entry> = listing.entries.iter().map(|entry| (entry.name.as_str(), entry)).collect();
    let mut taken: HashSet<String> = HashSet::new();
    let mut content = Content::default();
    for path in paths {
        let source = path.to_string_lossy().into_owned();
        let failed = |target, problem| {
            let source = source.clone();
            NewItem { source, target, problem: Some(problem), ..NewItem::default() }
        };
        let (name, about) = match (remote_name(&path), fs::metadata(&path)) {
            (Some(name), Ok(about)) if path.to_str().is_some() => (name, about),
            (_, Err(e)) => {
                // Trying again needs to know where it goes.
                let target = remote_name(&path).map(|name| join(to, name)).unwrap_or_default();
                content.items.push(failed(target, Problem::from(&stowbay_engine::Error::Io(e))));
                continue;
            }
            _ => {
                content.items.push(failed(String::new(), Problem::new("badName")));
                continue;
            }
        };
        let is_link = || fs::symlink_metadata(&path).is_ok_and(|about| about.is_symlink());
        // The others are devices and pipes: reading them may never end.
        if !(about.is_file() || about.is_dir() && (follow || !is_link())) {
            content.skipped += 1;
            continue;
        }
        let free = || free_name(name, |name| there.contains_key(name) || taken.contains(name));
        let (mut target, mut mode) = (join(to, name), None);
        match there.get(name).map(|entry| (&entry.kind, entry.permissions)) {
            _ if taken.contains(name) => target = join(to, &free()),
            None => {}
            Some((Kind::Folder | Kind::Link { to_folder: true, .. }, _)) if about.is_dir() => {}
            Some((Kind::File | Kind::Link { to_folder: false, .. }, permissions)) if about.is_file() => {
                match existing {
                    Existing::Skip => {
                        content.skipped += 1;
                        continue;
                    }
                    Existing::KeepBoth => target = join(to, &free()),
                    Existing::Replace => {
                        mode = permissions;
                        // The link stays, and what changes is the file it leads to.
                        if let Kind::Link { target: leads, .. } = &there[name].kind {
                            target = if leads.starts_with('/') { leads.clone() } else { join(to, leads) };
                        }
                    }
                }
            }
            // A file and a folder with the same name.
            Some(_) => target = join(to, &free()),
        }
        taken.insert(name.to_string());
        let size = if about.is_dir() { 0 } else { about.len() };
        content.items.push(NewItem { folder: about.is_dir(), source, target, size, mode, problem: None });
    }
    content
}

/// The names of `paths` that are already in the folder.
pub fn conflicts(paths: &[PathBuf], listing: &Listing) -> Vec<String> {
    let there: HashSet<&str> = listing.entries.iter().map(|entry| entry.name.as_str()).collect();
    paths.iter().filter_map(|path| remote_name(path)).filter(|name| there.contains(name)).map(Into::into).collect()
}

/// Downloads what a folder of the server has to one of this computer. Nothing that is already there is touched.
pub fn download(entries: &[Entry], from: &str, to: &Path) -> std::io::Result<Content> {
    // Windows and macOS do not tell apart upper and lower case: `Foto.jpg` and `foto.jpg` would be the same file.
    let mut taken: HashSet<String> =
        read_folder(to)?.iter().filter_map(|path| Some(path.file_name()?.to_string_lossy().to_lowercase())).collect();
    let mut content = Content::default();
    for entry in entries {
        if entry.name == TRASH || entry.name.starts_with(PART) {
            continue;
        }
        if matches!(entry.kind, Kind::Link { to_folder: true, .. }) {
            content.skipped += 1;
            continue;
        }
        let name = free_name(&local_name(&entry.name), |name| taken.contains(&name.to_lowercase()));
        taken.insert(name.to_lowercase());
        let folder = entry.kind == Kind::Folder;
        content.items.push(NewItem {
            folder,
            source: join(from, &entry.name),
            target: to.join(name).to_string_lossy().into_owned(),
            size: if folder { 0 } else { entry.size },
            ..NewItem::default()
        });
    }
    Ok(content)
}

#[cfg(test)]
mod tests {
    use std::time::SystemTime;

    use super::*;

    fn entry(name: &str, kind: Kind) -> Entry {
        Entry { name: name.into(), kind, size: 5, modified: SystemTime::UNIX_EPOCH, permissions: Some(0o600) }
    }

    fn link(target: &str, to_folder: bool) -> Kind {
        Kind::Link { target: target.into(), to_folder }
    }

    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!("stowbay-plan-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).unwrap();
        folder
    }

    #[test]
    fn an_upload_respects_what_is_there() {
        let local = folder("upload");
        for name in ["both.txt", "file-here", "link.txt", "new.txt", "abs.txt"] {
            fs::write(local.join(name), "12345").unwrap();
        }
        fs::create_dir(local.join("merge")).unwrap();
        fs::create_dir(local.join("folder-here")).unwrap();
        let listing = Listing {
            entries: vec![
                entry("both.txt", Kind::File),
                entry("both (2).txt", Kind::File),
                entry("merge", Kind::Folder),
                entry("file-here", Kind::Folder),
                entry("folder-here", Kind::File),
                entry("link.txt", link("../shared/link.txt", false)),
                entry("abs.txt", link("/etc/abs.txt", false)),
            ],
            ..Listing::default()
        };
        let plan = |existing| {
            let content = upload(read_folder(&local).unwrap(), "/web", &listing, existing, false);
            assert!(content.items.iter().all(|item| item.problem.is_none()));
            let targets: Vec<_> = content.items.into_iter().map(|item| (item.target, item.mode)).collect();
            (targets, content.skipped)
        };
        let to = |path: &str| (path.to_string(), None);
        let replaced = |path: &str| (path.to_string(), Some(0o600));
        let never = [to("/web/file-here (2)"), to("/web/folder-here (2)")];
        assert_eq!(
            plan(Existing::Replace),
            (
                vec![
                    replaced("/etc/abs.txt"),
                    replaced("/web/both.txt"),
                    never[0].clone(),
                    never[1].clone(),
                    replaced("/web/../shared/link.txt"),
                    to("/web/merge"),
                    to("/web/new.txt"),
                ],
                0
            )
        );
        assert_eq!(
            plan(Existing::KeepBoth),
            (
                vec![
                    to("/web/abs (2).txt"),
                    to("/web/both (3).txt"),
                    never[0].clone(),
                    never[1].clone(),
                    to("/web/link (2).txt"),
                    to("/web/merge"),
                    to("/web/new.txt"),
                ],
                0
            )
        );
        assert_eq!(
            plan(Existing::Skip),
            (vec![never[0].clone(), never[1].clone(), to("/web/merge"), to("/web/new.txt")], 3)
        );
        assert_eq!(conflicts(&read_folder(&local).unwrap(), &listing).len(), 6);

        // Two with the same name, from different folders, and one that is gone.
        let twice = vec![local.join("new.txt"), local.join("merge/../new.txt"), local.join("gone")];
        let content = upload(twice, "/", &Listing::default(), Existing::Replace, true);
        assert_eq!((content.items[0].target.as_str(), content.items[1].target.as_str()), ("/new.txt", "/new (2).txt"));
        assert_eq!(content.items[2].problem.as_ref().unwrap().code, "io");
        assert_eq!(content.items[2].target, "/gone");
        fs::remove_dir_all(local).unwrap();
    }

    #[test]
    fn a_download_never_lands_on_another_file() {
        let local = folder("download");
        fs::write(local.join("Foto.jpg"), "mine").unwrap();
        let entries = [
            entry("foto.jpg", Kind::File),
            entry("FOTO.jpg", Kind::File),
            entry("a:b", Kind::Folder),
            entry("a?b", Kind::Folder),
            entry("www", link("site", true)),
            entry("config", link(".htaccess", false)),
            entry(TRASH, Kind::Folder),
            entry(&format!("{PART}half.txt"), Kind::File),
        ];
        let content = download(&entries, "/web", &local).unwrap();
        let names: Vec<_> = content
            .items
            .iter()
            .map(|item| {
                (item.source.as_str(), Path::new(&item.target).file_name().unwrap().to_str().unwrap(), item.folder)
            })
            .collect();
        assert_eq!(
            names,
            [
                ("/web/foto.jpg", "foto (2).jpg", false),
                ("/web/FOTO.jpg", "FOTO (3).jpg", false),
                ("/web/a:b", "a_b", true),
                ("/web/a?b", "a_b (2)", true),
                ("/web/config", "config", false),
            ]
        );
        assert_eq!(content.skipped, 1);
        fs::remove_dir_all(local).unwrap();
    }

    #[test]
    fn a_name_cannot_carry_a_command() {
        assert_eq!(remote_name(Path::new("a/b\r\nDELE c")), None);
        assert_eq!(remote_name(Path::new("a/menú [1].txt")), Some("menú [1].txt"));
    }
}
