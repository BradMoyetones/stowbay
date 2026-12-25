//! Real servers, the ones hosting companies use. They need Docker:
//! `docker compose -f crates/engine/tests/servers/compose.yaml up -d --build --wait`
//! `cargo test -p stowbay-engine -- --include-ignored`

mod common;

use std::fs;
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::time::{Duration, SystemTime};

use common::*;
use stowbay_engine::{Connection, Entry, Error, Fingerprint, Kind, Listing, Result, Server, Session, TRASH};
use stowbay_engine::{local_part, names, remote_part};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;
use tokio::time::timeout;

const VSFTPD: u16 = 2121;
const PROFTPD: u16 = 2122;
const PURE_FTPD: u16 = 2123;
/// ProFTPD again, only with TLS 1.3.
const TLS13: u16 = 2124;

/// Enough to notice a server that cuts TLS after a few transfers.
const TRANSFERS: usize = 12;

async fn transfers(port: u16) {
    let server = trusted_server(port).await;
    let wrong = Server { trusted: Some(Fingerprint([0; 32])), ..server.clone() };
    assert!(matches!(
        Connection::open(&wrong).await,
        Err(Error::UntrustedCertificate(found)) if Some(found) == server.trusted
    ));

    let mut connection = connect(&server).await;
    let content = |i: usize| vec![i as u8; i * 10_000];
    for i in 0..TRANSFERS {
        let done = AtomicU64::new(0);
        let sent = connection.send(&mut content(i).as_slice(), &format!("engine-{i}.bin"), 0, &done).await;
        sent.unwrap_or_else(|e| panic!("upload {i}: {e}"));
        assert_eq!(done.into_inner(), content(i).len() as u64);
    }
    // A refused command leaves the connection usable.
    assert!(matches!(read(&mut connection, "missing.bin").await, Err(Error::Refused(_))));
    for i in 0..TRANSFERS {
        let received = read(&mut connection, &format!("engine-{i}.bin")).await;
        let received = received.unwrap_or_else(|e| panic!("download {i}: {e}"));
        assert!(received == content(i), "download {i} is different");
    }
    connection.close().await.unwrap();
}

fn find<'a>(listing: &'a Listing, name: &str) -> &'a Entry {
    listing.entries.iter().find(|e| e.name == name).unwrap_or_else(|| panic!("{name} is missing"))
}

async fn browsing(port: u16) {
    let server = trusted_server(port).await;
    let wrong = Server { password: "nope".into(), ..server.clone() };
    assert!(matches!(Session::open(wrong).await, Err(Error::Login(_))));

    let mut session = Session::open(server.clone()).await.unwrap();
    let home = session.home().trim_end_matches('/').to_string();
    let listing = session.list(&format!("{home}/")).await.unwrap();
    assert_eq!((listing.truncated, listing.unreadable), (false, 0));
    assert_eq!(find(&listing, ".htaccess").kind, Kind::File);
    assert_eq!(find(&listing, "site").permissions, Some(0o755));
    assert_eq!(find(&listing, "www").kind, Kind::Link { target: "site".into(), to_folder: true });
    assert_eq!(find(&listing, "config").kind, Kind::Link { target: ".htaccess".into(), to_folder: false });
    // Replacing a link changes the file it leads to, and that one keeps its permissions.
    let listing = session.list_for(&format!("{home}/"), &["config"]).await.unwrap();
    assert_eq!(find(&listing, "config").permissions, Some(0o644));

    // The server is in another time zone, and what it says must match the clock of this computer.
    let mut connection = connect(&server).await;
    write(&mut connection, "just-now.txt", b"now").await;
    let listing = session.list(&format!("{home}/")).await.unwrap();
    let modified = find(&listing, "just-now.txt").modified;
    let age = SystemTime::now().duration_since(modified).unwrap_or_else(|e| e.duration());
    assert!(age < Duration::from_secs(180), "off by {age:?}");

    // Characters that servers may take as part of the command, and a name that is not UTF-8.
    let odd = format!("{home}/raro [1] *");
    let listing = session.list(&odd).await.unwrap();
    assert_eq!(listing.entries.len(), 1);
    let content = read(&mut connection, &format!("{odd}/{}", listing.entries[0].name)).await.unwrap();
    assert_eq!(content, b"hola\n");

    assert!(matches!(session.list(&format!("{home}/missing")).await, Err(Error::Refused(_))));
    let many = session.list(&format!("{home}/many")).await.unwrap();
    if port == PURE_FTPD {
        assert!(many.truncated && many.entries.len() < 10_001, "{}", many.entries.len());
    } else {
        assert_eq!((many.truncated, many.entries.len()), (false, 12_000));
    }

    // One that may be entered but not read is not empty, even if that is the first thing that is listed.
    let (_, closed) = workplace(&mut connection, "closed").await;
    assert!(connection.list(&closed).await.unwrap().entries.is_empty());
    write(&mut connection, &format!("{closed}/inside.txt"), b"x").await;
    connection.set_permissions(&closed, 0o300).await.unwrap();
    let mut other = connect(&server).await;
    for connection in [&mut connection, &mut other] {
        let listed = connection.list(&closed).await;
        assert!(matches!(listed, Err(Error::Unlisted | Error::Refused(_))), "{listed:?}");
        // To leave something there, it is enough to ask for its name.
        let listing = connection.list_for(&closed, &["inside.txt", "other.txt"]).await;
        if matches!(listed, Err(Error::Unlisted)) {
            assert_eq!(listing.unwrap().entries.len(), 1);
        }
    }
    let deleted = AtomicU64::new(0);
    assert!(connection.delete_all(&closed, &deleted).await.is_err(), "it still has something inside");
    connection.delete_file(&format!("{closed}/inside.txt")).await.unwrap();
    connection.delete_all(&closed, &deleted).await.unwrap();
}

/// Leaves the work half done, as a broken line would, once `done` gets to `bytes`.
async fn cut_at<T>(bytes: u64, done: &AtomicU64, work: impl Future<Output = Result<T>>) {
    tokio::select! {
        biased;
        () = async { while done.load(Relaxed) < bytes { tokio::task::yield_now().await } } => {}
        result = work => panic!("it finished before the cut: {:?}", result.err()),
    }
}

async fn upload(
    connection: &mut Connection,
    from: &Path,
    to: &str,
    replaces: bool,
    permissions: Option<u32>,
    resume: bool,
    done: &AtomicU64,
) -> Result<()> {
    connection.upload(from, to, permissions, resume, done).await?;
    connection.place(to, replaces).await
}

/// A file cut halfway is continued, and until it is whole the one it replaces is still there.
async fn files_arrive_whole(port: u16) {
    const SIZE: usize = 24 << 20;
    const HALF: u64 = SIZE as u64 / 2;
    let server = trusted_server(port).await;
    let mut connection = connect(&server).await;
    let (local, remote) = workplace(&mut connection, "whole").await;
    let (here, there) = (local.join("big.php"), format!("{remote}/big [1].php"));
    let (old, new) = (b"the old one".to_vec(), content(SIZE));
    fs::write(&here, &new).unwrap();
    write(&mut connection, &there, &old).await;

    let done = AtomicU64::new(0);
    cut_at(HALF, &done, upload(&mut connection, &here, &there, true, Some(0o640), false, &done)).await;
    let mut connection = connect(&server).await;
    assert!(read(&mut connection, &there).await.unwrap() == old, "half a file took the place of the good one");
    upload(&mut connection, &here, &there, true, Some(0o640), true, &done).await.unwrap();
    assert_eq!(done.load(Relaxed), SIZE as u64);
    assert!(read(&mut connection, &there).await.unwrap() == new, "the upload is different");
    let listing = connection.list(&remote).await.unwrap();
    assert_eq!(listing.entries.len(), 1, "the provisional file is still there");
    assert_eq!(listing.entries[0].permissions, Some(0o640));

    let to = local.join("down.php");
    let part = local_part(&to, 7);
    cut_at(HALF, &done, connection.download(&there, &to, &part, SIZE as u64, false, &done)).await;
    assert!(!to.exists());
    let mut connection = connect(&server).await;
    // Something took the name meanwhile: it is not touched.
    fs::write(&to, "mine").unwrap();
    let saved = connection.download(&there, &to, &part, SIZE as u64, true, &done).await.unwrap();
    assert_eq!(saved, local.join("down (2).php"));
    assert!(fs::read(&saved).unwrap() == new, "the download is different");
    assert_eq!(fs::read(&to).unwrap(), b"mine");
    assert_eq!(fs::read_dir(&local).unwrap().count(), 3);

    // Empty files, and one that is not there.
    fs::write(&here, "").unwrap();
    upload(&mut connection, &here, &there, true, None, true, &done).await.unwrap();
    assert_eq!(connection.size(&there).await.unwrap(), Some(0));
    let missing = upload(&mut connection, &here, &format!("{remote}/missing/a"), true, None, false, &done).await;
    assert!(matches!(missing, Err(Error::Refused(_))));

    // Something took the name after it was chosen, and it was not to be replaced.
    fs::write(&here, "mine").unwrap();
    write(&mut connection, &there, b"theirs").await;
    upload(&mut connection, &here, &there, false, None, false, &done).await.unwrap();
    assert_eq!(read(&mut connection, &there).await.unwrap(), b"theirs");
    assert_eq!(read(&mut connection, &format!("{remote}/big [1] (2).php")).await.unwrap(), b"mine");

    // It broke when the old file had already stepped aside: cancelling brings it back.
    let aside = format!("{remote}/.stowbay-old-big [1].php");
    connection.rename(&there, &aside).await.unwrap();
    write(&mut connection, &remote_part(&there), b"the new one").await;
    connection.discard(&there).await.unwrap();
    assert_eq!(read(&mut connection, &there).await.unwrap(), b"theirs");
    assert_eq!(connection.list(&remote).await.unwrap().entries.len(), 2);

    // The same, but it goes on: the old one does not stay there, waiting to come back some day.
    connection.rename(&there, &aside).await.unwrap();
    upload(&mut connection, &here, &there, true, None, false, &done).await.unwrap();
    connection.rename(&there, &aside).await.unwrap();
    assert!(connection.put(&there, b"edited", None, None).await.unwrap());
    assert_eq!(read(&mut connection, &there).await.unwrap(), b"edited");
    assert_eq!(connection.list(&remote).await.unwrap().entries.len(), 2);

    // Someone else changed it since it was looked at: it stays as they left it.
    let seen = connection.look(&there).await.unwrap();
    assert!(connection.put(&there, b"by someone else", None, None).await.unwrap());
    assert!(!connection.put(&there, b"mine", None, Some(seen)).await.unwrap());
    assert_eq!(read(&mut connection, &there).await.unwrap(), b"by someone else");
    assert_eq!(connection.list(&remote).await.unwrap().entries.len(), 2);
}

/// Whatever it is, it goes to the trash whole and comes back to where it was.
async fn trash_and_back(port: u16) {
    let server = trusted_server(port).await;
    let mut connection = connect(&server).await;
    let (_, remote) = workplace(&mut connection, "trash").await;
    let mut session = Session::open(server).await.unwrap();
    let odd = format!("{remote}/100% a_b [1]");
    session.make_folder(&odd).await.unwrap();
    write(&mut connection, &format!("{odd}/.htaccess"), b"inside").await;
    let file = format!("{remote}/a.txt");
    write(&mut connection, &file, b"first").await;

    let folder_name = session.trash(&odd).await.unwrap();
    let file_name = session.trash(&file).await.unwrap();
    assert!(connection.list(&remote).await.unwrap().entries.is_empty());
    let trashed = session.trashed().await.unwrap();
    let find = |name: &str| trashed.iter().find(|t| t.entry.name == name).unwrap();
    assert_eq!((find(&folder_name).path.as_str(), &find(&folder_name).entry.kind), (odd.as_str(), &Kind::Folder));
    assert!(find(&file_name).deleted.elapsed().unwrap_or_default() < Duration::from_secs(30));
    let closed = names::join(&names::join(session.home(), TRASH), ".htaccess");
    let size = connection.size(&closed).await.unwrap();
    assert!(size.is_some_and(|size| size > 0), "anyone can read the trash");
    // It broke while closing it: the next one that uses it finishes the job.
    write(&mut connection, &closed, b"").await;
    let mut other = Session::open(trusted_server(port).await).await.unwrap();
    write(&mut connection, &format!("{remote}/b.txt"), b"x").await;
    other.trash(&format!("{remote}/b.txt")).await.unwrap();
    assert_eq!(connection.size(&closed).await.unwrap(), size);

    // Its place was taken meanwhile.
    write(&mut connection, &file, b"second").await;
    assert_eq!(session.restore(find(&file_name)).await.unwrap(), format!("{remote}/a (2).txt"));
    assert_eq!(read(&mut connection, &file).await.unwrap(), b"second");
    assert_eq!(read(&mut connection, &format!("{remote}/a (2).txt")).await.unwrap(), b"first");
    // The folder it was in is no longer there.
    let moved = format!("{remote}-moved");
    session.rename(&remote, &moved).await.unwrap();
    assert_eq!(session.restore(find(&folder_name)).await.unwrap(), odd);
    assert_eq!(read(&mut connection, &format!("{odd}/.htaccess")).await.unwrap(), b"inside");
    assert!(connection.exists(&odd).await.unwrap() && !connection.exists(&file).await.unwrap());
    assert!(matches!(session.trash(&file).await, Err(Error::Refused(_))));
}

/// Everything inside a folder goes, and nothing outside of it.
async fn deletes_only_what_is_inside(port: u16) {
    let server = trusted_server(port).await;
    let mut connection = connect(&server).await;
    let (_, remote) = workplace(&mut connection, "delete").await;
    for folder in ["/doomed", "/doomed/a b", "/doomed/a b/[1]", "/doomed/empty"] {
        connection.make_folder(&format!("{remote}{folder}")).await.unwrap();
    }
    for file in ["/safe.txt", "/doomed/.hidden", "/doomed/a b/1.txt", "/doomed/a b/[1]/*.txt"] {
        write(&mut connection, &format!("{remote}{file}"), b"x").await;
    }
    let deleted = AtomicU64::new(0);
    connection.delete_all(&format!("{remote}/doomed"), &deleted).await.unwrap();
    assert_eq!(deleted.load(Relaxed), 7);
    let left = connection.list(&remote).await.unwrap().entries;
    assert_eq!(left.iter().map(|e| e.name.as_str()).collect::<Vec<_>>(), ["safe.txt"]);
    connection.delete_all(&format!("{remote}/safe.txt"), &deleted).await.unwrap();
    assert_eq!(deleted.load(Relaxed), 8);
    let missing = connection.delete_all(&format!("{remote}/doomed"), &deleted).await;
    assert!(matches!(missing, Err(Error::Refused(reason)) if reason.contains("/doomed: ")));

    // A link to a folder that the server does not let delete: what it leads to is not touched.
    let (home, _) = names::split(&remote);
    let link = connection.delete_all(&format!("{home}/locked/link"), &deleted).await;
    assert!(matches!(link, Err(Error::Refused(_))) && deleted.load(Relaxed) == 8);
    assert_eq!(connection.list(&format!("{home}/site")).await.unwrap().entries.len(), 200);
}

async fn comes_back(port: u16, how: Line) {
    let trusted = trusted_server(port).await.trusted;
    let (address, line) = proxy(port).await;
    let mut session = Session::open(server(address, trusted)).await.unwrap();
    let folder = format!("{}/site", session.home().trim_end_matches('/'));
    assert_eq!(session.list(&folder).await.unwrap().entries.len(), 200);
    line.send(how).unwrap();
    assert_eq!(session.list(&folder).await.unwrap().entries.len(), 200);
}

macro_rules! on_each_server {
    ($($name:ident: $port:expr,)*) => {$(
        mod $name {
            use super::*;

            #[tokio::test]
            #[ignore = "needs the FTP servers"]
            async fn transfers() {
                timeout(Duration::from_secs(60), super::transfers($port)).await.expect("the server stopped answering");
            }

            #[tokio::test]
            #[ignore = "needs the FTP servers"]
            async fn browsing() {
                timeout(Duration::from_secs(60), super::browsing($port)).await.expect("the server stopped answering");
            }

            #[tokio::test]
            #[ignore = "needs the FTP servers"]
            async fn files_arrive_whole() {
                timeout(Duration::from_secs(90), super::files_arrive_whole($port)).await.expect("it took too long");
            }

            #[tokio::test]
            #[ignore = "needs the FTP servers"]
            async fn trash_and_back() {
                timeout(Duration::from_secs(60), super::trash_and_back($port)).await.expect("it took too long");
            }

            #[tokio::test]
            #[ignore = "needs the FTP servers"]
            async fn deletes_only_what_is_inside() {
                timeout(Duration::from_secs(60), super::deletes_only_what_is_inside($port)).await.expect("it took too long");
            }

            #[tokio::test]
            #[ignore = "needs the FTP servers"]
            async fn comes_back_after_a_cut() {
                timeout(Duration::from_secs(60), comes_back($port, Line::Cut)).await.expect("it did not come back");
            }
        }
    )*};
}

on_each_server! {
    vsftpd: VSFTPD,
    proftpd: PROFTPD,
    pure_ftpd: PURE_FTPD,
}

#[tokio::test]
#[ignore = "needs the FTP servers"]
async fn comes_back_after_a_silence() {
    timeout(Duration::from_secs(60), comes_back(VSFTPD, Line::Silent)).await.expect("it did not come back");
}

#[tokio::test]
#[ignore = "needs the FTP servers"]
async fn tls_1_3_when_the_server_wants_nothing_else() {
    let mut session = Session::open(trusted_server(TLS13).await).await.unwrap();
    let home = session.home().to_string();
    assert!(!session.list(&home).await.unwrap().entries.is_empty());
}

#[tokio::test]
#[ignore = "needs the FTP servers"]
async fn without_encryption_only_where_it_is_allowed() {
    let plain = |port| Server { encrypted: false, ..server(port, None) };
    let mut connection = connect(&plain(PURE_FTPD)).await;
    let home = connection.home().await.unwrap();
    find(&connection.list(&home).await.unwrap(), ".htaccess");
    assert!(matches!(Connection::open(&plain(VSFTPD)).await, Err(Error::Login(_))));
}

#[tokio::test]
async fn nobody_listening_is_a_connection_error() {
    assert!(matches!(Connection::open(&server(1, None)).await, Err(Error::Connection(_))));
}

/// A server that says that it has no port for the data the first `noes` times. It returns how many times it was asked.
async fn without_ports(noes: usize) -> (u16, Arc<AtomicUsize>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let asked = Arc::new(AtomicUsize::new(0));
    let count = asked.clone();
    tokio::spawn(async move {
        let mut control = BufReader::new(listener.accept().await.unwrap().0);
        let data = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let data_port = data.local_addr().unwrap().port();
        control.write_all(b"220 hello\r\n").await.unwrap();
        let mut line = String::new();
        while control.read_line(&mut line).await.unwrap() > 0 {
            let reply = match line.split_whitespace().next().unwrap() {
                "USER" => "331 and the password".into(),
                "PASS" => "230 come in".into(),
                "PASV" if count.fetch_add(1, Relaxed) < noes => "425 PASV: Address already in use".into(),
                "PASV" => format!("227 (127,0,0,1,{},{})", data_port >> 8, data_port & 0xFF),
                "REST" => "350 from there".into(),
                "RETR" => {
                    control.write_all(b"150 here it goes\r\n").await.unwrap();
                    data.accept().await.unwrap().0.write_all(b"content").await.unwrap();
                    "226 done".into()
                }
                _ => "200 fine".to_string(),
            };
            control.write_all(format!("{reply}\r\n").as_bytes()).await.unwrap();
            line.clear();
        }
    });
    (port, asked)
}

#[tokio::test]
async fn asks_again_when_there_is_no_port_for_the_data() {
    for (noes, times) in [(0, 1), (2, 3), (9, 3)] {
        let (port, asked) = without_ports(noes).await;
        let mut connection = connect(&Server { encrypted: false, ..server(port, None) }).await;
        let content = read(&mut connection, "/a.txt").await;
        assert_eq!(asked.load(Relaxed), times);
        assert!(if noes < times {
            content.unwrap() == b"content"
        } else {
            matches!(content, Err(Error::Connection(_)))
        });
    }
}
