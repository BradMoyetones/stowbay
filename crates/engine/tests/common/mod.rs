//! What the tests of every crate need to talk to the test servers.
#![allow(dead_code, reason = "each test file uses a part")]

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::AtomicU64;
use std::time::{Duration, SystemTime};

use stowbay_engine::{Connection, Error, Fingerprint, Result, Server, names};
use tokio::io::copy_bidirectional;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;
use tokio::time::sleep;

pub fn server(port: u16, trusted: Option<Fingerprint>) -> Server {
    Server {
        host: "127.0.0.1".into(),
        port,
        user: "demo".into(),
        password: "demo1234".into(),
        encrypted: true,
        trusted,
    }
}

/// The tests run at the same time, and together they can fill a server: they wait for their turn.
async fn open(server: &Server) -> Result<Connection> {
    for _ in 0..100 {
        match Connection::open(server).await {
            Err(Error::TooMany(_)) => sleep(Duration::from_millis(200)).await,
            other => return other,
        }
    }
    Connection::open(server).await
}

pub async fn connect(server: &Server) -> Connection {
    open(server).await.unwrap()
}

/// Their certificates are self-signed: first they are refused, and then accepted by fingerprint.
pub async fn trusted_server(port: u16) -> Server {
    match open(&server(port, None)).await {
        Err(Error::UntrustedCertificate(found)) => server(port, Some(found)),
        Err(other) => panic!("expected an untrusted certificate: {other}"),
        Ok(_) => panic!("a self-signed certificate must be refused"),
    }
}

pub async fn read(connection: &mut Connection, path: &str) -> Result<Vec<u8>> {
    let mut content = Vec::new();
    connection.receive(path, &mut content, 0, &AtomicU64::new(0)).await?;
    Ok(content)
}

pub async fn write(connection: &mut Connection, path: &str, content: &[u8]) {
    connection.send(&mut &content[..], path, 0, &AtomicU64::new(0)).await.unwrap();
}

/// A new folder on this computer and another one on the server, for one test.
pub async fn workplace(connection: &mut Connection, test: &str) -> (PathBuf, String) {
    let name = format!("{test}-{}", SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap().as_nanos());
    let local = std::env::temp_dir().join(format!("stowbay-{name}"));
    fs::create_dir_all(&local).unwrap();
    let remote = names::join(&connection.home().await.unwrap(), &name);
    connection.make_folder(&remote).await.unwrap();
    (local, remote)
}

/// Not a repeated pattern: a piece in the wrong place would show.
pub fn content(size: usize) -> Vec<u8> {
    let mut seed = 0x9E37_79B9_u32;
    std::iter::repeat_with(|| {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as u8
    })
    .take(size)
    .collect()
}

#[derive(Clone, Copy, PartialEq)]
pub enum Line {
    Open,
    /// Every connection breaks. New ones work.
    Cut,
    /// Nothing passes and nobody says so, as when a router forgets a quiet connection.
    Silent,
}

/// Stands between the engine and a server, to break the control connection on purpose.
pub async fn proxy(port: u16) -> (u16, watch::Sender<Line>) {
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
