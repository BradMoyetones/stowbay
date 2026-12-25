//! The backups against real servers. See `crates/engine/tests/servers.rs` to start them.

#[path = "../../engine/tests/common/mod.rs"]
mod common;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use common::*;
use stowbay_backup::{Backups, Chosen, Every, Plan, Progress, Report, Run, State, What};
use stowbay_engine::names::join;
use stowbay_engine::{Connection, Problem, Server};
use tokio::runtime::Handle;

const SITE: i64 = 7;
const LIMIT: u64 = 5 << 20;

/// The backups of one site, opened as the app does.
struct Lab {
    backups: Backups,
    server: Arc<Mutex<Server>>,
    reports: Arc<Mutex<Vec<Report>>>,
    local: PathBuf,
}

impl Lab {
    fn open(local: &Path, server: &Server) -> Self {
        let server = Arc::new(Mutex::new(server.clone()));
        let reports = Arc::new(Mutex::new(Vec::new()));
        let (asked, told) = (server.clone(), reports.clone());
        let backups = Backups::open(
            &local.join("backups.db"),
            Handle::current(),
            move |_| Ok(asked.lock().unwrap().clone()),
            move |report| told.lock().unwrap().push(report),
        );
        Self { backups: backups.unwrap(), server, reports, local: local.into() }
    }

    fn create(local: &Path, server: &Server, remote: &str) -> Self {
        let lab = Self::open(local, server);
        let plan = Plan {
            site: SITE,
            server: server.address(),
            remote: remote.into(),
            folder: String::new(),
            every: Every::Never,
            weekday: 1,
            minute: 0,
        };
        let plan = lab.backups.create(plan, local, "mitienda.com").unwrap();
        assert_eq!(Path::new(&plan.folder), local.join("mitienda.com"));
        lab
    }

    fn folder(&self) -> PathBuf {
        self.local.join("mitienda.com")
    }

    /// How much there is of the biggest file that is arriving. There can be small ones that have just started.
    fn halfway(&self) -> u64 {
        let parts = fs::read_dir(self.folder().join("parts")).into_iter().flatten();
        // Not from the folder: Windows does not keep that size up to date while the file is open.
        parts.filter_map(|part| fs::metadata(part.ok()?.path()).ok()).map(|part| part.len()).max().unwrap_or(0)
    }

    async fn until<T>(&self, what: &str, look: impl Fn(&[Report]) -> Option<T>) -> T {
        let start = Instant::now();
        loop {
            if let Some(found) = look(&self.reports.lock().unwrap()) {
                return found;
            }
            assert!(start.elapsed() < Duration::from_secs(50), "{what}: {:?}", self.reports.lock().unwrap().last());
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    }

    async fn end(&self) -> Run {
        self.until("it did not end", |reports| reports.last()?.ended.clone()).await
    }

    async fn progress(&self, what: &str, is: impl Fn(&Progress) -> bool) -> Progress {
        self.until(what, |reports| reports.last()?.progress.clone().filter(|progress| is(progress))).await
    }

    /// A whole copy.
    async fn copy(&self) -> Run {
        self.reports.lock().unwrap().clear();
        self.backups.start(SITE, false).unwrap();
        self.end().await
    }

    /// The paths of what changed, without the folder of the test.
    fn changes(&self, run: &Run, remote: &str) -> Vec<(What, String)> {
        let changes = self.backups.changes(run.id, 1000).unwrap();
        changes.into_iter().map(|change| (change.what, change.path.replace(remote, ""))).collect()
    }
}

/// The files inside a folder with their content.
fn tree(folder: &Path) -> Vec<(String, Vec<u8>)> {
    let mut found = Vec::new();
    let mut folders = vec![folder.to_path_buf()];
    while let Some(next) = folders.pop() {
        for entry in fs::read_dir(next).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                folders.push(path);
            } else {
                let name = path.strip_prefix(folder).unwrap().to_string_lossy().replace('\\', "/");
                found.push((name, fs::read(&path).unwrap()));
            }
        }
    }
    found.sort();
    found
}

/// What there is on the server with a normal site: some folders and `files` files.
async fn site(connection: &mut Connection, remote: &str, files: usize) -> Vec<(String, Vec<u8>)> {
    let folders = ["", "wp-content", "wp-content/uploads", "a b [1]", "menú"];
    for folder in &folders[1..] {
        connection.make_folder(&join(remote, folder)).await.unwrap();
    }
    let mut made = Vec::new();
    for i in 0..files {
        let name = join(folders[i % folders.len()], &format!("file {i}.php")).trim_start_matches('/').to_string();
        let content = content(i * 50);
        write(connection, &join(remote, &name), &content).await;
        made.push((name, content));
    }
    made.sort();
    made
}

fn is(what: What, path: &str) -> (What, String) {
    (what, path.into())
}

/// Copies, changes things on the server, copies again, and brings back what there was.
async fn there_and_back(port: u16) {
    let server = trusted_server(port).await;
    let mut connection = connect(&server).await;
    let (local, remote) = workplace(&mut connection, "backup").await;
    let made = site(&mut connection, &remote, 40).await;
    connection.make_folder(&join(&remote, "wp-content/cache")).await.unwrap();
    write(&mut connection, &join(&remote, "wp-content/cache/page.html"), b"cached").await;
    write(&mut connection, &join(&remote, "error_log"), b"oops").await;
    let lab = Lab::create(&local, &server, &remote);

    let first = lab.copy().await;
    assert_eq!((first.state, first.checked, first.added, first.failed), (State::Done, 40, 40, 0), "{first:?}");
    assert_eq!((first.skipped, first.bytes), (2, made.iter().map(|file| file.1.len() as u64).sum()));
    assert!(tree(&lab.folder().join("current")) == made, "the copy is not what there was");
    assert!(lab.folder().join("current/wp-content/cache").is_dir());
    assert!(!lab.folder().join("history").exists() && !lab.folder().join("parts").exists());

    // All of it has just been written: it is looked at again, and it is the same.
    let second = lab.copy().await;
    assert_eq!((second.state, second.added, second.changed, second.removed), (State::Done, 0, 0, 0), "{second:?}");

    // The size of this one does not change.
    let mut other = made.iter().find(|file| file.0 == "file 10.php").unwrap().1.clone();
    other.reverse();
    write(&mut connection, &join(&remote, "file 10.php"), &other).await;
    write(&mut connection, &join(&remote, "wp-content/new.php"), b"new").await;
    connection.delete_file(&join(&remote, "menú/file 4.php")).await.unwrap();
    let third = lab.copy().await;
    assert_eq!(third.state, State::Done);
    assert_eq!(
        lab.changes(&third, &remote),
        [
            is(What::Added, "/wp-content/new.php"),
            is(What::Changed, "/file 10.php"),
            is(What::Removed, "/menú/file 4.php")
        ]
    );
    let mut inside: Vec<_> =
        fs::read_dir(lab.folder().join("history")).unwrap().map(|entry| entry.unwrap().path()).collect();
    inside.sort();
    let [history, list] = &inside[..] else { panic!("{inside:?}") };
    let kept = tree(history);
    let names: Vec<_> = kept.iter().map(|file| file.0.as_str()).collect();
    assert_eq!(names, ["file 10.php", "menú/file 4.php"]);
    assert!(kept[0].1 == made.iter().find(|file| file.0 == "file 10.php").unwrap().1);
    let text = fs::read_to_string(list).unwrap().replace(&remote, "");
    assert_eq!(text, "+ /wp-content/new.php\n~ /file 10.php\n- /menú/file 4.php\n");

    // The whole site, as it was the first time.
    let everything = Chosen::Folder { run: first.id, path: remote.clone() };
    let preview = lab.backups.prepare(SITE, everything, LIMIT).await.unwrap();
    // All of it is so recent that nobody can say that it is the same.
    assert_eq!((preview.added, preview.replaced, preview.same, preview.others), (1, 39, 0, 1), "{preview:?}");
    assert_eq!((preview.unkept, preview.lost), (0, 0));
    let elsewhere = Server { user: "someone".into(), ..server.clone() };
    assert!(lab.backups.accept(SITE, &elsewhere, preview.id, |_| false).is_err(), "it was shown for another server");
    // Its disk is not plugged in: the folder is not made again where it was.
    let away = local.join("away");
    fs::rename(lab.folder(), &away).unwrap();
    assert!(lab.backups.accept(SITE, &server, preview.id, |_| false).is_err() && !lab.folder().exists());
    fs::rename(&away, lab.folder()).unwrap();
    let files = lab.backups.accept(SITE, &server, preview.id, |_| false).unwrap();
    // Even if the person changes the copy, or another one runs, before they are uploaded.
    fs::write(lab.folder().join("current/a b [1]/file 3.php"), "mine").unwrap();
    write(&mut connection, &join(&remote, "file 10.php"), b"something else").await;
    lab.copy().await;
    for file in &files {
        let content = &made.iter().find(|made| join(&remote, &made.0) == file.target).unwrap().1;
        assert!(fs::read(&file.source).unwrap() == *content, "{file:?}");
    }
    assert!(lab.backups.accept(SITE, &server, preview.id, |_| false).is_err(), "it was already accepted");

    // Only one, that changed in the third copy.
    let change = &lab.backups.changes(third.id, 9).unwrap()[1];
    let preview = lab.backups.prepare(SITE, Chosen::File { version: change.version }, 5).await.unwrap();
    assert_eq!((preview.added, preview.replaced, preview.others, preview.unkept), (0, 1, 0, 1), "{preview:?}");
    fs::write(history.join("file 10.php"), "edited").unwrap();
    assert!(lab.backups.accept(SITE, &server, preview.id, |_| true).is_err(), "it is not what was shown");
    assert_eq!(fs::read_dir(lab.folder().join("restoring")).unwrap().count(), 1);
    let preview = lab.backups.prepare(SITE, Chosen::File { version: change.version }, 5).await.unwrap();
    assert_eq!((preview.replaced, preview.lost), (0, 1), "what the person changed is not what there was");
    // The ones of before go away when nobody needs them.
    lab.backups.accept(SITE, &server, preview.id, |_| false).unwrap();
    assert_eq!(fs::read_dir(lab.folder().join("restoring")).unwrap().count(), 1);

    lab.backups.forget(SITE).await.unwrap();
    assert!(lab.backups.overview(SITE).unwrap().plan.is_none() && lab.folder().join("current").exists());
    connection.delete_all(&remote, &Default::default()).await.unwrap();
    drop(lab);
    fs::remove_dir_all(local).unwrap();
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the test servers"]
async fn there_and_back_vsftpd() {
    there_and_back(2121).await;
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the test servers"]
async fn there_and_back_proftpd() {
    there_and_back(2122).await;
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the test servers"]
async fn there_and_back_pureftpd() {
    there_and_back(2123).await;
}

/// The person stops it, the app closes, the line breaks: nothing is downloaded twice.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the test servers"]
async fn goes_on_where_it_was() {
    let server = trusted_server(2121).await;
    let mut connection = connect(&server).await;
    let (local, remote) = workplace(&mut connection, "backup-cut").await;
    let mut made = site(&mut connection, &remote, 60).await;
    let big = content(60 << 20);
    write(&mut connection, &join(&remote, "backup.zip"), &big).await;
    made.push(("backup.zip".into(), big));
    made.sort();
    let (port, line) = proxy(2121).await;
    let through = Server { port, ..server.clone() };
    let lab = Lab::create(&local, &through, &remote);

    lab.backups.start(SITE, false).unwrap();
    // Looking at the file: between two reports a fast computer has time to end it.
    let start = Instant::now();
    while lab.halfway() <= 8 << 20 {
        assert!(start.elapsed() < Duration::from_secs(50), "it did not start");
        tokio::time::sleep(Duration::from_millis(2)).await;
    }
    lab.backups.stop(SITE);
    let stopped = lab.end().await;
    assert_eq!((stopped.state, stopped.problem.clone()), (State::Stopped, None));
    let halfway = lab.halfway();
    assert!(halfway > 8 << 20, "what had arrived is lost");
    drop(lab);

    let lab = Lab::open(&local, &through);
    lab.backups.start(SITE, false).unwrap();
    let resumed = lab.progress("it did not start again", |now| now.bytes_done > 1 << 20).await;
    assert!(resumed.bytes_done >= halfway, "it started from the beginning: {resumed:?}");
    line.send(Line::Cut).unwrap();
    let run = lab.end().await;
    assert_eq!((run.id, run.state, run.added), (stopped.id, State::Done, 61), "{run:?}");
    assert!(tree(&lab.folder().join("current")) == made, "the copy is not what there was");
    assert!(!lab.folder().join("history").exists() && !lab.folder().join("parts").exists());
    connection.delete_all(&remote, &Default::default()).await.unwrap();
}

/// What the server does not show, or shows less of, is not taken for deleted.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the test servers"]
async fn doubts_before_taking_things_out() {
    let server = trusted_server(2122).await;
    let mut connection = connect(&server).await;
    let (local, remote) = workplace(&mut connection, "backup-doubt").await;
    site(&mut connection, &remote, 50).await;
    let lab = Lab::create(&local, &server, &remote);
    lab.copy().await;
    let files = tree(&lab.folder().join("current")).len();

    // Most of the site is not there: someone deleted it, or it is another account.
    for folder in ["wp-content", "a b [1]"] {
        connection.delete_all(&join(&remote, folder), &Default::default()).await.unwrap();
    }
    let run = lab.copy().await;
    assert_eq!((run.state, run.missing, run.removed), (State::Incomplete, 30, 0), "{run:?}");
    assert_eq!(tree(&lab.folder().join("current")).len(), files);
    lab.reports.lock().unwrap().clear();
    lab.backups.start(SITE, true).unwrap();
    let run = lab.end().await;
    assert_eq!((run.state, run.missing, run.removed), (State::Done, 0, 30), "{run:?}");
    assert_eq!(tree(&lab.folder().join("current")).len(), files - 30);
    assert!(!lab.folder().join("current/wp-content").exists());

    // The folder of the copies is not there: its disk is not plugged in.
    let away = local.join("away");
    fs::rename(lab.folder(), &away).unwrap();
    let run = lab.copy().await;
    assert_eq!((run.state, run.problem.unwrap().code.as_str()), (State::Stopped, "noFolder"));
    assert!(!lab.folder().exists());
    assert!(lab.backups.relocate(SITE, &local).is_err(), "that is another folder");
    lab.backups.relocate(SITE, &away).unwrap();

    // Another site with the same name. Whatever it has inside, that folder is not of this one.
    let other = Plan { site: SITE + 1, ..lab.backups.plan(SITE).unwrap().unwrap() };
    let other = PathBuf::from(lab.backups.create(other, &local, "away").unwrap().folder);
    assert_eq!(other, local.join("away (2)"));
    let date = |path: &Path| fs::metadata(path).unwrap().modified().unwrap();
    let set_date = |path: &Path, date| fs::File::options().write(true).open(path).unwrap().set_modified(date).unwrap();
    fs::copy(away.join("current/file 5.php"), other.join("current/file 5.php")).unwrap();
    set_date(&other.join("current/file 5.php"), date(&away.join("current/file 5.php")));
    assert!(lab.backups.relocate(SITE, &other).is_err(), "two sites would share it");

    // The person changed a file of the copy, and deleted another one. A third one only has another date.
    fs::write(away.join("current/file 0.php"), "mine").unwrap();
    fs::remove_file(away.join("current/file 5.php")).unwrap();
    set_date(&away.join("current/file 10.php"), std::time::SystemTime::UNIX_EPOCH);
    lab.reports.lock().unwrap().clear();
    lab.backups.start(SITE, false).unwrap();
    assert!(lab.backups.relocate(SITE, &away).is_err(), "it is being used");
    let run = lab.end().await;
    assert_eq!((run.state, run.added, run.changed, run.removed), (State::Done, 0, 0, 0), "{run:?}");
    assert_eq!(fs::read(away.join("current/file 0.php")).unwrap(), b"");
    assert_eq!(fs::read(away.join("current/file 5.php")).unwrap(), content(250));
    let yours = tree(&away.join("yours"));
    assert!(yours.len() == 1 && yours[0].0.ends_with("/file 0.php") && yours[0].1 == b"mine", "{yours:?}");

    // The site points at another server now.
    lab.server.lock().unwrap().user = "someone".into();
    let run = lab.copy().await;
    assert_eq!((run.state, run.problem.unwrap().code.as_str()), (State::Stopped, "serverChanged"));
    lab.server.lock().unwrap().user = "demo".into();

    // The folder of the server is not there.
    connection.rename(&remote, &format!("{remote}-other")).await.unwrap();
    let run = lab.copy().await;
    assert_eq!((run.state, run.removed, run.failed), (State::Incomplete, 0, 1), "{run:?}");
    let left_out = &lab.backups.left_out(run.id, 9).unwrap()[0];
    assert_eq!((left_out.path.as_str(), left_out.problem.code.as_str()), (remote.as_str(), "refused"));
    assert_eq!(tree(&away.join("current")).len(), files - 30);
    connection.delete_all(&format!("{remote}-other"), &Default::default()).await.unwrap();
}

/// A folder that may not be read says that it is empty.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the test servers"]
async fn says_what_it_cannot_see() {
    let server = trusted_server(2121).await;
    let mut connection = connect(&server).await;
    let (local, remote) = workplace(&mut connection, "backup-closed").await;
    site(&mut connection, &remote, 20).await;
    let (private, photos) = (join(&remote, "private"), join(&remote, "photos"));
    for folder in [&private, &photos, &join(&photos, "2026")] {
        connection.make_folder(folder).await.unwrap();
    }
    write(&mut connection, &join(&private, "a.txt"), b"a").await;
    write(&mut connection, &join(&photos, "2026/b.jpg"), b"b").await;
    connection.set_permissions(&private, 0o300).await.unwrap();
    let lab = Lab::create(&local, &server, &remote);
    let run = lab.copy().await;
    assert_eq!((run.state, run.checked, run.failed), (State::Incomplete, 21, 1), "{run:?}");
    connection.set_permissions(&private, 0o755).await.unwrap();
    let whole = lab.copy().await;
    assert_eq!((whole.state, whole.added), (State::Done, 1), "{whole:?}");

    // It only has folders inside.
    connection.set_permissions(&photos, 0o300).await.unwrap();
    let run = lab.copy().await;
    assert_eq!((run.state, run.removed, run.failed), (State::Incomplete, 0, 1), "{run:?}");
    let restore = |path: &str| lab.backups.prepare(SITE, Chosen::Folder { run: whole.id, path: path.into() }, LIMIT);
    let Err(stowbay_backup::Error::Problem(problem)) = restore(&remote).await else { panic!("what is there is lost") };
    assert_eq!((problem.code.as_str(), problem.detail), ("incompleteList", join(&photos, "2026")));

    // The ones that are not there are not in doubt.
    connection.set_permissions(&photos, 0o755).await.unwrap();
    connection.delete_all(&photos, &Default::default()).await.unwrap();
    for path in [&photos, &join(&photos, "2026")] {
        assert_eq!(restore(path).await.unwrap().added, 1);
    }
    connection.delete_all(&remote, &Default::default()).await.unwrap();
}

/// Without the right password it asks once and stops, so that the server does not ban the address.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs the test servers"]
async fn a_wrong_password_stops_it() {
    let server = trusted_server(2123).await;
    let mut connection = connect(&server).await;
    let (local, remote) = workplace(&mut connection, "backup-login").await;
    let lab = Lab::create(&local, &server, &remote);
    lab.server.lock().unwrap().password = "wrong".into();
    let run = lab.copy().await;
    assert_eq!((run.state, run.problem.map(|problem: Problem| problem.code)), (State::Stopped, Some("login".into())));
    lab.server.lock().unwrap().password = "demo1234".into();
    let again = lab.copy().await;
    assert_eq!((again.id, again.state, again.checked), (run.id, State::Done, 0));
    connection.delete_all(&remote, &Default::default()).await.unwrap();
}
