use std::sync::Arc;
use std::time::Duration;

use rustls::ClientConfig;
use rustls::version::TLS12;
use suppaftp::tokio::{AsyncRustlsConnector, AsyncRustlsFtpStream};
use suppaftp::types::FileType;
use tokio::io::{AsyncRead, AsyncWrite};
use tokio_rustls::TlsConnector;

use crate::certificate::CertificateCheck;
use crate::{Error, Fingerprint, Result};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(20);

pub struct Server {
    pub host: String,
    pub port: u16,
    pub user: String,
    pub password: String,
    /// The certificate the person accepted for this server, when the system does not.
    pub trusted: Option<Fingerprint>,
}

/// One session with a server. It does one thing at a time.
pub struct Connection {
    ftp: AsyncRustlsFtpStream,
}

impl Connection {
    pub async fn open(server: &Server) -> Result<Self> {
        #[expect(deprecated, reason = "it lacks post-quantum key exchange, which TLS 1.2 does not have either")]
        let provider = Arc::new(rustls::crypto::ring::default_provider());
        let check = Arc::new(CertificateCheck::new(provider.clone(), server.trusted)?);
        // Servers such as vsftpd and ProFTPD ask each data connection to resume the TLS session of its own control
        // connection, so every connection has its own configuration, and with it its own session store.
        // shortcut: only TLS 1.2, the one where resuming worked on every server tested; add 1.3 if one refuses 1.2.
        let config = ClientConfig::builder_with_provider(provider)
            .with_protocol_versions(&[&TLS12])?
            .dangerous()
            .with_custom_certificate_verifier(check.clone())
            .with_no_client_auth();
        let connector = AsyncRustlsConnector::from(TlsConnector::from(Arc::new(config)));

        let open = async {
            let plain = AsyncRustlsFtpStream::connect((server.host.as_str(), server.port)).await?;
            let mut ftp = plain
                .into_secure(connector, &server.host)
                .await
                .map_err(|e| check.rejected().map_or(Error::Ftp(e), Error::UntrustedCertificate))?;
            // Data always goes to the server we are talking to, whatever address it announces.
            ftp.set_passive_nat_workaround(true);
            ftp.login(&server.user, &server.password).await?;
            ftp.transfer_type(FileType::Binary).await?;
            Ok(Self { ftp })
        };
        tokio::time::timeout(CONNECT_TIMEOUT, open).await.unwrap_or(Err(Error::Timeout))
    }

    /// Returns the bytes received, once the server confirms it sent the whole file.
    pub async fn download(&mut self, path: &str, to: &mut (impl AsyncWrite + Unpin)) -> Result<u64> {
        let mut data = self.ftp.retr_as_stream(path).await?;
        let copied = tokio::io::copy(&mut data, to).await;
        // The reply is read even if copying failed: otherwise it would answer the next command.
        let confirmed = data.finish().await;
        let bytes = copied?;
        confirmed?;
        Ok(bytes)
    }

    /// Returns the bytes sent, once the server confirms it received them.
    pub async fn upload(&mut self, path: &str, from: &mut (impl AsyncRead + Unpin)) -> Result<u64> {
        let mut data = self.ftp.put_with_stream(path).await?;
        let copied = tokio::io::copy(from, &mut data).await;
        let confirmed = data.finish().await;
        let bytes = copied?;
        confirmed?;
        Ok(bytes)
    }

    pub async fn close(mut self) -> Result<()> {
        Ok(self.ftp.quit().await?)
    }
}
