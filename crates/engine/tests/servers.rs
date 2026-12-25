//! Real servers, the ones hosting companies use. They need Docker:
//! `docker compose -f crates/engine/tests/servers/compose.yaml up -d --build --wait`
//! `cargo test -p stowbay-engine -- --include-ignored`

use std::time::Duration;

use stowbay_engine::{Connection, Error, Fingerprint, Server};

/// Enough to notice a server that cuts TLS after a few transfers.
const TRANSFERS: usize = 12;

fn server(port: u16, trusted: Option<Fingerprint>) -> Server {
    Server { host: "127.0.0.1".into(), port, user: "demo".into(), password: "demo1234".into(), trusted }
}

async fn check(port: u16) {
    // Their certificates are self-signed: first they are refused, and then accepted by fingerprint.
    let Err(Error::UntrustedCertificate(found)) = Connection::open(&server(port, None)).await else {
        panic!("a self-signed certificate must be refused");
    };
    assert!(matches!(
        Connection::open(&server(port, Some(Fingerprint([0; 32])))).await,
        Err(Error::UntrustedCertificate(again)) if again == found
    ));

    let mut connection = Connection::open(&server(port, Some(found))).await.unwrap();
    let content = |i: usize| vec![i as u8; i * 10_000];
    for i in 0..TRANSFERS {
        let sent = connection.upload(&format!("engine-{i}.bin"), &mut content(i).as_slice()).await;
        assert_eq!(sent.unwrap_or_else(|e| panic!("upload {i}: {e}")), content(i).len() as u64);
    }
    // A refused command leaves the connection usable.
    assert!(connection.download("missing.bin", &mut Vec::new()).await.is_err());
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

async fn check_in_time(port: u16) {
    tokio::time::timeout(Duration::from_secs(60), check(port)).await.expect("the server stopped answering");
}

#[tokio::test]
#[ignore = "needs the FTP servers"]
async fn vsftpd() {
    check_in_time(2121).await;
}

#[tokio::test]
#[ignore = "needs the FTP servers"]
async fn proftpd() {
    check_in_time(2122).await;
}

#[tokio::test]
#[ignore = "needs the FTP servers"]
async fn pure_ftpd() {
    check_in_time(2123).await;
}
