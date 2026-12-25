//! The queue against real servers. See `crates/engine/tests/servers.rs` to start them.

#[path = "../../engine/tests/common/mod.rs"]
mod common;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use common::*;
use stowbay_engine::names::join;
use stowbay_engine::{Connection, Listing, Problem, Server};
use stowbay_history::{History, Place};
use stowbay_queue::{Existing, Queue, Restored, Root, State, Transfer};
use tokio::runtime::Handle;

const SITE: i64 = 7;

/// Next to the database of the queue.
fn history_of(queue: &Path) -> PathBuf {
    queue.with_file_name("history.db")
}

/// Opens the queue as the app does. The server can be changed later.
fn open(path: &Path, server: &Server) -> (Queue, Arc<Mutex<Result<Server, Problem>>>) {
    let current = Arc::new(Mutex::new(Ok(server.clone())));
    let servers = current.clone();
    let history = Arc::new(History::open(&history_of(path)).unwrap());
    let servers = move |_| servers.lock().unwrap().clone();
    let queue = Queue::open(path, Handle::current(), history, servers, |_| {}).unwrap();
    (queue, current)
}

/// Waits until the only transfer there is meets a condition.
async fn until(queue: &Queue, what: &str, condition: impl Fn(&Transfer) -> bool) -> Transfer {
    let start = Instant::now();
    loop {
        let transfers = queue.transfers().unwrap();
        if let Some(found) = transfers.last().filter(|transfer| condition(transfer)) {
            return found.clone();
        }
        assert!(start.elapsed() < Duration::from_secs(50), "{what}: {transfers:?}");
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
}

async fn done(queue: &Queue) -> Transfer {
    until(queue, "it did not finish", |transfer| transfer.state == State::Done).await
}

/// The same, for all the transfers.
async fn all_done(queue: &Queue) {
    let start = Instant::now();
    while queue.transfers().unwrap().iter().any(|transfer| transfer.state != State::Done) {
        assert!(start.elapsed() < Duration::from_secs(50), "{:?}", queue.transfers());
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

/// The paths inside a folder with their content, folders included.
fn tree(folder: &Path) -> Vec<(String, Option<Vec<u8>>)> {
    let mut found = Vec::new();
    let mut folders = vec![folder.to_path_buf()];
    while let Some(next) = folders.pop() {
        for entry in fs::read_dir(next).unwrap() {
            let path = entry.unwrap().path();
            let name = path.strip_prefix(folder).unwrap().to_string_lossy().replace('\\', "/");
            found.push((name, path.is_file().then(|| fs::read(&path).unwrap())));
            if path.is_dir() {
                folders.push(path);
            }
        }
    }
    found.sort();
    found
}

async fn upload(queue: &Queue, server: &Server, path: PathBuf, to: &str, existing: Existing) {
    let listing = Connection::open(server).await.unwrap().list(to).await.unwrap();
    queue.upload(SITE, server, vec![path], to, listing, existing).await.unwrap().unwrap();
}

/// A tree goes up, survives being paused, closed and opened again, comes down the same, and is deleted.
async fn there_and_back(port: u16) {
    let server = trusted_server(port).await;
    let mut connection = Connection::open(&server).await.unwrap();
    let (local, remote) = workplace(&mut connection, "queue").await;
    let web = local.join("web");
    for folder in ["a b/[1]/empty", "wp-content/plugins", "wp-content/uploads/2025"] {
        fs::create_dir_all(web.join(folder)).unwrap();
    }
    for i in 0..120 {
        let folder = ["", "a b", "a b/[1]", "wp-content/plugins", "wp-content/uploads/2025"][i % 5];
        fs::write(web.join(folder).join(format!("menú {i}.php")), content(i * 100)).unwrap();
    }
    fs::write(web.join("backup.zip"), content(40 << 20)).unwrap();
    let database = local.join("queue.db");

    let (queue, _) = open(&database, &server);
    upload(&queue, &server, web.clone(), &remote, Existing::Replace).await;
    until(&queue, "it did not start", |t| t.active.iter().any(|a| a.done > 1 << 20)).await;
    queue.pause(None).unwrap();
    let paused = until(&queue, "it did not stop", |t| t.active.is_empty()).await;
    assert_eq!(paused.state, State::Paused);
    assert!(paused.bytes_done > 1 << 20, "what was halfway is not counted: {paused:?}");
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert_eq!(queue.transfers().unwrap()[0].files_done, paused.files_done);
    drop(queue);

    // The app opens again: nothing starts until the person says so.
    let (queue, _) = open(&database, &server);
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert_eq!(queue.transfers().unwrap()[0].state, State::Paused);
    queue.resume(None).unwrap();
    let up = done(&queue).await;
    assert_eq!((up.files, up.files_done, up.failed, up.bytes), (121, 121, 0, up.bytes_done));
    queue.remove(up.id).unwrap();
    assert!(queue.transfers().unwrap().is_empty());

    let down = local.join("down");
    fs::create_dir(&down).unwrap();
    let root = [Root { name: "web".into(), folder: true, size: 0 }];
    queue.download(SITE, &server, &remote, &root, &down).unwrap().unwrap();
    let back = done(&queue).await;
    assert_eq!((back.files_done, back.failed, back.files_skipped), (121, 0, 0));
    assert!(tree(&down.join("web")) == tree(&web), "what came back is not what went");
    // The same again does not touch what is there.
    queue
        .download(
            SITE,
            &server,
            &join(&remote, "web"),
            &[Root { name: "backup.zip".into(), folder: false, size: 12 << 20 }],
            &down.join("web"),
        )
        .unwrap();
    done(&queue).await;
    assert!(down.join("web/backup (2).zip").exists());

    queue.delete(SITE, &server, &remote, &["web".into()]).unwrap().unwrap();
    let deleted = done(&queue).await;
    // 121 files, and 8 folders counting the first.
    assert_eq!((deleted.files_done, deleted.failed), (129, 0));
    assert!(connection.list(&remote).await.unwrap().entries.is_empty());
}

mod servers {
    use super::*;

    macro_rules! there_and_back {
        ($($name:ident: $port:expr,)*) => {$(
            #[tokio::test(flavor = "multi_thread")]
            #[ignore = "needs the FTP servers"]
            async fn $name() {
                there_and_back($port).await;
            }
        )*};
    }

    there_and_back! {
        vsftpd: 2121,
        proftpd: 2122,
        pure_ftpd: 2123,
    }
}

/// Every connection breaks several times in the middle, and the file arrives whole.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the FTP servers"]
async fn cuts_do_not_damage_anything() {
    let direct = trusted_server(2121).await;
    let (port, line) = proxy(2121).await;
    let server = Server { port, ..direct.clone() };
    let mut connection = Connection::open(&direct).await.unwrap();
    let (local, remote) = workplace(&mut connection, "cuts").await;
    let web = local.join("web");
    fs::create_dir(&web).unwrap();
    for i in 0..6 {
        fs::write(web.join(format!("{i}.bin")), content((6 << 20) + i)).unwrap();
    }
    write(&mut connection, &join(&remote, "other.txt"), b"other").await;

    let (queue, _) = open(&local.join("queue.db"), &server);
    upload(&queue, &server, web.clone(), &remote, Existing::Replace).await;
    for cut in 1..=3u64 {
        until(&queue, "it did not move forward", |t| t.bytes_done > (cut * 5) << 20 || t.state == State::Done).await;
        line.send(Line::Cut).unwrap();
    }
    let up = done(&queue).await;
    assert_eq!((up.files_done, up.failed), (6, 0));
    let down = local.join("down");
    fs::create_dir(&down).unwrap();
    queue.download(SITE, &direct, &remote, &[Root { name: "web".into(), folder: true, size: 0 }], &down).unwrap();
    // It is not the server the site has now.
    let refused = until(&queue, "it went to another server", |t| t.problem.is_some()).await;
    assert_eq!((refused.state, refused.problem.unwrap().code.as_str()), (State::Paused, "serverChanged"));
    queue.remove(refused.id).unwrap();
    queue.download(SITE, &server, &remote, &[Root { name: "web".into(), folder: true, size: 0 }], &down).unwrap();
    until(&queue, "it did not start", |t| t.bytes_done > 1 << 20).await;
    line.send(Line::Cut).unwrap();
    done(&queue).await;
    assert!(tree(&down.join("web (2)")) == tree(&web), "what came back is not what went");
}

/// Another program has the file open: its size can still be read, but not its content.
fn lock(path: &Path, locked: bool) -> Option<fs::File> {
    #[cfg(windows)]
    return locked.then(|| {
        use std::os::windows::fs::OpenOptionsExt;
        fs::OpenOptions::new().read(true).share_mode(0).open(path).unwrap()
    });
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(if locked { 0 } else { 0o644 })).unwrap();
        None
    }
}

/// A file that is edited with its upload halfway arrives as it is now, and not half and half.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the FTP servers"]
async fn an_edited_file_starts_again() {
    let server = trusted_server(2121).await;
    let mut connection = Connection::open(&server).await.unwrap();
    let (local, remote) = workplace(&mut connection, "edited").await;
    let (file, there) = (local.join("big.bin"), join(&remote, "big.bin"));
    fs::write(&file, content(30 << 20)).unwrap();
    let (queue, _) = open(&local.join("queue.db"), &server);
    upload(&queue, &server, file.clone(), &remote, Existing::Replace).await;
    until(&queue, "it did not start", |t| t.bytes_done > 4 << 20).await;
    queue.pause(None).unwrap();
    until(&queue, "it did not stop", |t| t.active.is_empty()).await;

    // The new one is going to start, but it fails before a single byte of it gets there.
    let edited: Vec<u8> = content(30 << 20).into_iter().rev().chain([1, 2, 3]).collect();
    fs::write(&file, &edited).unwrap();
    let open_elsewhere = lock(&file, true);
    upload(&queue, &server, file.clone(), &remote, Existing::Replace).await;
    let failed = until(&queue, "it could read it", |t| t.failed == 1).await;
    drop(open_elsewhere);
    lock(&file, false);
    queue.retry(failed.id).unwrap();
    until(&queue, "it did not try again", |t| t.state == State::Done && t.failed == 0).await;
    assert!(read(&mut connection, &there).await.unwrap() == edited, "it is a mix of both");
    // The first one goes on, also with what there is now.
    queue.resume(None).unwrap();
    all_done(&queue).await;
    assert!(read(&mut connection, &there).await.unwrap() == edited, "it is a mix of both");
}

/// What an upload replaces can be recovered, and what is the same is not even touched.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the FTP servers"]
async fn what_is_replaced_is_kept() {
    let server = trusted_server(2122).await;
    let mut connection = Connection::open(&server).await.unwrap();
    let (local, remote) = workplace(&mut connection, "kept").await;
    let (web, there) = (local.join("web"), join(&remote, "web"));
    fs::create_dir(&web).unwrap();
    connection.make_folder(&there).await.unwrap();
    let big = content((5 << 20) + 1);
    for (name, old, new) in [
        ("changed.php", &b"one\ntwo\n"[..], &b"one\n2\n"[..]),
        ("same.php", b"same", b"same"),
        ("big.bin", &big, b"small now"),
        ("photo.jpg", b"\xFF\xD8\0", b"\xFF\xD8\0\x01"),
    ] {
        assert!(connection.put(&join(&there, name), old, Some(0o640), None).await.unwrap());
        fs::write(web.join(name), new).unwrap();
    }
    fs::write(web.join("new.php"), "new").unwrap();
    let before = connection.modified(&join(&there, "same.php")).await.unwrap().unwrap();
    // The server only tells seconds apart.
    tokio::time::sleep(Duration::from_millis(1100)).await;

    let database = local.join("queue.db");
    let (queue, _) = open(&database, &server);
    upload(&queue, &server, web, &remote, Existing::Replace).await;
    let up = done(&queue).await;
    assert_eq!((up.files_done, up.failed), (5, 0));
    assert_eq!(read(&mut connection, &join(&there, "changed.php")).await.unwrap(), b"one\n2\n");
    assert_eq!(connection.modified(&join(&there, "same.php")).await.unwrap().unwrap(), before);
    let entries = connection.list(&there).await.unwrap().entries;
    assert!(entries.iter().filter(|entry| entry.name != "new.php").all(|entry| entry.permissions == Some(0o640)));

    let history = History::open(&history_of(&database)).unwrap();
    let address = server.address();
    let kept = |name| history.versions(&Place { site: SITE, server: &address, path: &join(&there, name) }).unwrap();
    assert_eq!((kept("same.php").len(), kept("big.bin").len(), kept("new.php").len()), (0, 0, 0));
    assert_eq!(kept("photo.jpg")[0].lines, None);
    let [version] = &kept("changed.php")[..] else { panic!("it must have one version") };
    assert_eq!(version.lines, Some(1));
    assert_eq!(history.content(version.id).unwrap().unwrap(), b"one\ntwo\n");
}

/// For Windows, `Foto.bin` and `foto.bin` are the same file: both arrive, each one whole.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the FTP servers"]
async fn names_that_only_differ_in_case_do_not_mix() {
    let server = trusted_server(2123).await;
    let mut connection = Connection::open(&server).await.unwrap();
    let (local, remote) = workplace(&mut connection, "case").await;
    let contents = [content(5 << 20), content((5 << 20) + 9).split_off(9)];
    let (queue, _) = open(&local.join("queue.db"), &server);
    let down = local.join("down");
    fs::create_dir(&down).unwrap();
    for (name, content) in ["Foto.bin", "foto.bin"].iter().zip(&contents) {
        let folder = join(&remote, &format!("of {name}"));
        connection.make_folder(&folder).await.unwrap();
        write(&mut connection, &join(&folder, name), content).await;
        let root = Root { name: name.to_string(), folder: false, size: content.len() as u64 };
        queue.download(SITE, &server, &folder, &[root], &down).unwrap();
    }
    all_done(&queue).await;
    let arrived: Vec<_> = fs::read_dir(&down).unwrap().map(|entry| fs::read(entry.unwrap().path()).unwrap()).collect();
    assert_eq!(arrived.len(), 2);
    assert!(contents.iter().all(|content| arrived.contains(content)), "one was written over the other");
}

/// Cancelling leaves the server as it was, and what was going to be replaced is still there.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the FTP servers"]
async fn cancelling_leaves_nothing_behind() {
    let server = trusted_server(2122).await;
    let mut connection = Connection::open(&server).await.unwrap();
    let (local, remote) = workplace(&mut connection, "cancel").await;
    let big = local.join("big.bin");
    fs::write(&big, content(40 << 20)).unwrap();
    write(&mut connection, &join(&remote, "big.bin"), b"the good one").await;

    let (queue, _) = open(&local.join("queue.db"), &server);
    upload(&queue, &server, big, &remote, Existing::Replace).await;
    let started = until(&queue, "it did not start", |t| t.active.iter().any(|a| a.done > 1 << 20)).await;
    assert_eq!(connection.list(&remote).await.unwrap().entries.len(), 2);
    queue.remove(started.id).unwrap();
    assert!(queue.transfers().unwrap().is_empty());
    let clean = Instant::now();
    while connection.list(&remote).await.unwrap().entries.len() > 1 {
        assert!(clean.elapsed() < Duration::from_secs(20), "half a file is still there");
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    assert_eq!(read(&mut connection, &join(&remote, "big.bin")).await.unwrap(), b"the good one");
}

/// What cannot be done is said, does not stop the rest, and can be tried again.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the FTP servers"]
async fn failures_are_told_and_tried_again() {
    let server = trusted_server(2123).await;
    let mut connection = Connection::open(&server).await.unwrap();
    let (local, remote) = workplace(&mut connection, "fail").await;
    fs::write(local.join("a.txt"), "a").unwrap();
    fs::write(local.join("b.txt"), "b").unwrap();
    let (queue, current) = open(&local.join("queue.db"), &server);
    let paths = vec![local.join("a.txt"), local.join("b.txt")];
    queue.pause(None).unwrap();

    // Wrong password: everything waits for the person, without insisting.
    *current.lock().unwrap() = Ok(Server { password: "nope".into(), ..server.clone() });
    queue.upload(SITE, &server, paths, &remote, Listing::default(), Existing::Replace).await.unwrap();
    let stopped = until(&queue, "it did not stop", |t| t.problem.is_some() && t.state == State::Paused).await;
    assert_eq!(stopped.problem.unwrap().code, "login");
    *current.lock().unwrap() = Ok(server.clone());
    fs::remove_file(local.join("a.txt")).unwrap();
    queue.resume(Some(stopped.id)).unwrap();
    let finished = done(&queue).await;
    assert_eq!((finished.files_done, finished.failed), (1, 1));
    let failures = queue.failures(finished.id, 10).unwrap();
    assert_eq!(
        (failures.len(), failures[0].0.as_str(), failures[0].1.code.as_str()),
        (1, join(&remote, "a.txt").as_str(), "io")
    );

    fs::write(local.join("a.txt"), "again").unwrap();
    queue.retry(finished.id).unwrap();
    let finished = until(&queue, "it did not try again", |t| t.state == State::Done && t.failed == 0).await;
    assert_eq!(finished.files_done, 2);
    assert_eq!(read(&mut connection, &join(&remote, "a.txt")).await.unwrap(), b"again");
}

/// Files of a backup go back to folders that are not there any more, all at the same time.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the test servers"]
async fn restoring_makes_the_folders_again() {
    for port in [2121, 2122, 2123] {
        let server = trusted_server(port).await;
        let mut connection = Connection::open(&server).await.unwrap();
        let (local, remote) = workplace(&mut connection, "restore").await;
        write(&mut connection, &join(&remote, "here.php"), b"broken").await;
        let (queue, _) = open(&local.join("queue.db"), &server);
        let room = local.join("room");
        fs::create_dir(&room).unwrap();
        let names = ["here.php", "a b/one.php", "a b/two.php", "a b/deep/er/three.php", "a b/deep/er/four.php"];
        let files = names.iter().enumerate().map(|(i, name)| {
            let source = room.join(i.to_string());
            fs::write(&source, name).unwrap();
            Restored { source, target: join(&remote, name), mode: Some(0o600) }
        });
        queue.restore(SITE, &server, &remote, files.collect()).unwrap().unwrap();
        assert!(queue.needs(&room).unwrap() && !queue.needs(&local.join("roo")).unwrap());
        let up = done(&queue).await;
        assert_eq!((up.files_done, up.failed), (5, 0), "{port}: {:?}", queue.failures(up.id, 9));
        for name in names {
            assert_eq!(read(&mut connection, &join(&remote, name)).await.unwrap(), name.as_bytes());
        }
        let listing = connection.list(&remote).await.unwrap();
        let here = listing.entries.iter().find(|entry| entry.name == "here.php").unwrap();
        assert_eq!(here.permissions, Some(0o600));
        assert!(!queue.needs(&room).unwrap(), "what was uploaded is not needed any more");
        let history = History::open(&history_of(&local.join("queue.db"))).unwrap();
        let place = Place { site: SITE, server: &server.address(), path: &join(&remote, "here.php") };
        assert_eq!(history.versions(&place).unwrap().len(), 1, "what was replaced is lost");
        connection.delete_all(&remote, &Default::default()).await.unwrap();
    }
}
