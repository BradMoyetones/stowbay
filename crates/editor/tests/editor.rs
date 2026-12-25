//! Editing on real servers. See `crates/engine/tests/servers.rs` to start them.

#[path = "../../engine/tests/common/mod.rs"]
mod common;

use std::path::Path;
use std::time::Duration;

use common::*;
use stowbay_editor::{Error, Found, Opened, check, encode, open, save};
use stowbay_engine::names::join;
use stowbay_engine::{Connection, Error as Refusal, Session};
use stowbay_history::{History, Place};
use tokio::time::{sleep, timeout};

const SITE: i64 = 7;

fn history() -> History {
    History::open(Path::new(":memory:")).unwrap()
}

fn same(found: Found) -> stowbay_editor::Seen {
    match found {
        Found::Same { seen } => seen,
        other => panic!("{other:?}"),
    }
}

fn changed(found: Found) -> Opened {
    match found {
        Found::Changed { file } => file,
        other => panic!("{other:?}"),
    }
}

async fn edits(port: u16) {
    let server = trusted_server(port).await;
    let mut other = Connection::open(&server).await.unwrap();
    let (_, remote) = workplace(&mut other, "edit").await;
    let mut session = Session::open(server.clone()).await.unwrap();
    let history = history();
    let path = join(&remote, "wp-config [1].php");
    let address = server.address();
    let place = Place { site: SITE, server: &address, path: &path };
    assert!(other.put(&path, b"<?php\r\n// Espa\xF1a\r\n", Some(0o600), None).await.unwrap());

    // It is saved with its encoding, its line breaks and its permissions, and what it had is kept.
    let opened = open(&mut session, &path).await.unwrap().unwrap();
    assert_eq!((opened.text.content.as_str(), opened.seen.permissions), ("<?php\n// España\n", Some(0o600)));
    let edited = encode(&(opened.text.content + "// más\n"), opened.text.format).unwrap();
    let seen = same(save(&mut session, &history, SITE, &path, &edited, Some(&opened.seen.hash)).await.unwrap());
    assert_eq!(read(&mut other, &path).await.unwrap(), b"<?php\r\n// Espa\xF1a\r\n// m\xE1s\r\n");
    let entries = other.list(&remote).await.unwrap().entries;
    assert_eq!((entries.len(), entries[0].permissions), (1, Some(0o600)));
    let [version] = &history.versions(&place).unwrap()[..] else { panic!("it must have one version") };
    assert_eq!(history.content(version.id).unwrap().unwrap(), b"<?php\r\n// Espa\xF1a\r\n");
    assert_eq!(check(&mut session, &path, &seen).await.unwrap(), Found::Same { seen: seen.clone() });

    // Someone else changed it, with the same size: it is noticed and not touched.
    let theirs = b"<?php\r\n// Espa\xF1a\r\n// m\xEDs\r\n";
    assert!(other.put(&path, theirs, Some(0o600), None).await.unwrap());
    let mine = b"<?php mine";
    let file = changed(save(&mut session, &history, SITE, &path, mine, Some(&seen.hash)).await.unwrap());
    assert!(file.text.content.contains("mís"));
    assert_eq!(read(&mut other, &path).await.unwrap(), theirs);
    assert_eq!(history.versions(&place).unwrap().len(), 1);
    // Knowing what they did, it is.
    same(save(&mut session, &history, SITE, &path, mine, Some(&file.seen.hash)).await.unwrap());
    let last = history.versions(&place).unwrap()[0].id;
    assert_eq!(history.content(last).unwrap().unwrap(), theirs);
    assert!(other.put(&path, b"<?php another size", None, None).await.unwrap());
    changed(check(&mut session, &path, &file.seen).await.unwrap());

    // It is not there any more.
    other.delete_file(&path).await.unwrap();
    assert_eq!(check(&mut session, &path, &seen).await.unwrap(), Found::Missing);
    assert_eq!(save(&mut session, &history, SITE, &path, mine, Some(&seen.hash)).await.unwrap(), Found::Missing);
    assert!(open(&mut session, &path).await.unwrap().is_none());
    same(save(&mut session, &history, SITE, &path, mine, None).await.unwrap());
    assert_eq!(read(&mut other, &path).await.unwrap(), mine);

    let photo = join(&remote, "photo.jpg");
    assert!(other.put(&photo, b"\xFF\xD8\xFF\0", None, None).await.unwrap());
    assert!(matches!(open(&mut session, &photo).await, Err(Error::NotText)));
    assert!(other.put(&photo, &vec![b'a'; (5 << 20) + 1], None, None).await.unwrap());
    assert!(matches!(open(&mut session, &photo).await, Err(Error::TooBig)));

    // A link stays a link: what changes is the file it leads to.
    let home = session.home().to_string();
    let link = open(&mut session, &join(&home, "config")).await.unwrap().unwrap();
    assert_eq!((link.path.as_str(), link.seen.permissions), (join(&home, ".htaccess").as_str(), Some(0o644)));

    // Where nothing can be written, it fails and nothing is left behind.
    let refused = save(&mut session, &history, SITE, &join(&home, "locked/new.txt"), b"x", None).await;
    assert!(matches!(refused, Err(Error::Engine(Refusal::Refused(_)))));
    same(save(&mut session, &history, SITE, &path, b"and it goes on", None).await.unwrap());
}

/// The line breaks at any moment while saving: the file always has one content or the other, whole.
async fn cuts(port: u16) {
    const SIZE: usize = 300_000;
    let direct = trusted_server(port).await;
    let mut other = Connection::open(&direct).await.unwrap();
    let (_, remote) = workplace(&mut other, "cuts").await;
    let path = join(&remote, "index.php");
    let (address, line) = proxy(port).await;
    let server = server(address, direct.trusted);
    let address = server.address();
    let place = Place { site: SITE, server: &address, path: &path };
    let mut session = Session::open(server).await.unwrap();
    let history = history();
    let versions: Vec<Vec<u8>> = (0..16).map(|i| content(SIZE + i).split_off(i)).collect();
    assert!(other.put(&path, &versions[0], Some(0o640), None).await.unwrap());
    let mut known = open_hash(&versions[0]);

    for (i, pair) in versions.windows(2).enumerate() {
        let saving = save(&mut session, &history, SITE, &path, &pair[1], Some(&known));
        let cutting = async {
            sleep(Duration::from_millis(i as u64 * 9)).await;
            line.send(Line::Cut).unwrap();
        };
        let (saved, ()) = tokio::join!(saving, cutting);
        let there = read(&mut other, &path).await.unwrap();
        assert!(there == pair[0] || there == pair[1], "cut {i}: it is a mix");
        match saved {
            Ok(found) => assert!(same(found).hash == open_hash(&pair[1]) && there == pair[1]),
            Err(Error::Engine(e)) => assert!(e.is_lost_connection(), "cut {i}: {e}"),
            Err(e) => panic!("cut {i}: {e}"),
        }
        // The person tries again.
        same(save(&mut session, &history, SITE, &path, &pair[1], Some(&known)).await.unwrap());
        assert!(read(&mut other, &path).await.unwrap() == pair[1]);
        known = open_hash(&pair[1]);
    }
    let entries = other.list(&remote).await.unwrap().entries;
    assert_eq!((entries.len(), entries[0].permissions), (1, Some(0o640)));
    // Each content that was replaced is there, once.
    let kept = history.versions(&place).unwrap();
    assert_eq!(kept.len(), versions.len() - 1);
    for (version, content) in kept.iter().rev().zip(&versions) {
        assert!(history.content(version.id).unwrap().unwrap() == *content);
    }
}

fn open_hash(content: &[u8]) -> String {
    stowbay_engine::Fingerprint::of(content).to_string()
}

macro_rules! on_each_server {
    ($($name:ident: $port:expr,)*) => {$(
        mod $name {
            use super::*;

            #[tokio::test]
            #[ignore = "needs the FTP servers"]
            async fn edits() {
                timeout(Duration::from_secs(60), super::edits($port)).await.expect("the server stopped answering");
            }

            #[tokio::test]
            #[ignore = "needs the FTP servers"]
            async fn cuts() {
                timeout(Duration::from_secs(90), super::cuts($port)).await.expect("the server stopped answering");
            }
        }
    )*};
}

on_each_server! {
    vsftpd: 2121,
    proftpd: 2122,
    pure_ftpd: 2123,
}
