//! Real servers, the ones hosting companies use. They need Docker:
//! `docker compose -f crates/engine/tests/servers/compose.yaml up -d --build --wait`
//! `cargo test -p stowbay-engine -- --include-ignored`

use std::time::{Duration, SystemTime};

use stowbay_engine::{Connection, Entry, Error, Fingerprint, Kind, Listing, Server, Session};
use tokio::io::copy_bidirectional;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;
use tokio::time::timeout;

const VSFTPD: u16 = 2121;
const PROFTPD: u16 = 2122;
const PURE_FTPD: u16 = 2123;
/// ProFTPD again, only with TLS 1.3.
const TLS13: u16 = 2124;

/// Enough to notice a server that cuts TLS after a few transfers.
const TRANSFERS: usize = 12;

fn server(port: u16, trusted: Option<Fingerprint>) -> Server {
    Server {
        host: "127.0.0.1".into(),
        port,
        user: "demo".into(),
        password: "demo1234".into(),
        encrypted: true,
        trusted,
    }
}

/// Their certificates are self-signed: first they are refused, and then accepted by fingerprint.
async fn trusted_server(port: u16) -> Server {
    match Connection::open(&server(port, None)).await {
        Err(Error::UntrustedCertificate(found)) => server(port, Some(found)),
        Err(other) => panic!("expected an untrusted certificate: {other}"),
        Ok(_) => panic!("a self-signed certificate must be refused"),
    }
}

async fn transfers(port: u16) {
    let server = trusted_server(port).await;
    let wrong = Server { trusted: Some(Fingerprint([0; 32])), ..server.clone() };
    assert!(matches!(
        Connection::open(&wrong).await,
        Err(Error::UntrustedCertificate(found)) if Some(found) == server.trusted
    ));

    let mut connection = Connection::open(&server).await.unwrap();
    let content = |i: usize| vec![i as u8; i * 10_000];
    for i in 0..TRANSFERS {
        let sent = connection.upload(&format!("engine-{i}.bin"), &mut content(i).as_slice()).await;
        assert_eq!(sent.unwrap_or_else(|e| panic!("upload {i}: {e}")), content(i).len() as u64);
    }
    // A refused command leaves the connection usable.
    assert!(matches!(connection.download("missing.bin", &mut Vec::new()).await, Err(Error::Refused(_))));
    for i in 0..TRANSFERS {
        let mut received = Vec::new();
        connection
            .download(&format!("engine-{i}.bin"), &mut received)
            .await
            .unwrap_or_else(|e| panic!("download {i}: {e}"));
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

    // The server is in another time zone, and what it says must match the clock of this computer.
    let mut connection = Connection::open(&server).await.unwrap();
    connection.upload("just-now.txt", &mut &b"now"[..]).await.unwrap();
    let listing = session.list(&format!("{home}/")).await.unwrap();
    let modified = find(&listing, "just-now.txt").modified;
    let age = SystemTime::now().duration_since(modified).unwrap_or_else(|e| e.duration());
    assert!(age < Duration::from_secs(180), "off by {age:?}");

    // Characters that servers may take as part of the command, and a name that is not UTF-8.
    let odd = format!("{home}/raro [1] *");
    let listing = session.list(&odd).await.unwrap();
    assert_eq!(listing.entries.len(), 1);
    let mut content = Vec::new();
    connection.download(&format!("{odd}/{}", listing.entries[0].name), &mut content).await.unwrap();
    assert_eq!(content, b"hola\n");

    assert!(matches!(session.list(&format!("{home}/missing")).await, Err(Error::Refused(_))));
    let many = session.list(&format!("{home}/many")).await.unwrap();
    if port == PURE_FTPD {
        assert!(many.truncated && many.entries.len() < 10_001, "{}", many.entries.len());
    } else {
        assert_eq!((many.truncated, many.entries.len()), (false, 12_000));
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Line {
    Open,
    /// Every connection breaks. New ones work.
    Cut,
    /// Nothing passes and nobody says so, as when a router forgets a quiet connection.
    Silent,
}

/// Stands between the engine and a server, to break the control connection on purpose.
async fn proxy(port: u16) -> (u16, watch::Sender<Line>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap().port();
    let (sender, line) = watch::channel(Line::Open);
    tokio::spawn(async move {
        while let Ok((mut client, _)) = listener.accept().await {
            let mut line = line.clone();
            line.mark_unchanged();
            tokio::spawn(async move {
                let mut server = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
                tokio::select! {
                    _ = copy_bidirectional(&mut client, &mut server) => {}
                    _ = line.changed() => {
                        if *line.borrow() == Line::Silent {
                            tokio::time::sleep(Duration::from_secs(120)).await;
                        }
                    }
                }
            });
        }
    });
    (address, sender)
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
    let mut connection = Connection::open(&plain(PURE_FTPD)).await.unwrap();
    let home = connection.home().await.unwrap();
    find(&connection.list(&home).await.unwrap(), ".htaccess");
    assert!(matches!(Connection::open(&plain(VSFTPD)).await, Err(Error::Login(_))));
}

#[tokio::test]
async fn nobody_listening_is_a_connection_error() {
    assert!(matches!(Connection::open(&server(1, None)).await, Err(Error::Connection(_))));
}
