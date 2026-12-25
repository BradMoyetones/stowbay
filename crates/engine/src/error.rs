use suppaftp::{FtpError, Status};

use crate::Fingerprint;

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// The system does not vouch for the server's certificate. Shared hosting often shows one with another
    /// name: the person can check the fingerprint and trust it from then on.
    #[error("the certificate {0} is not trusted")]
    UntrustedCertificate(Fingerprint),

    #[error("the server did not answer in time")]
    Timeout,

    /// The user or the password is wrong.
    #[error("the server rejected the login: {0}")]
    Login(String),

    /// The server answered no: the file does not exist, there is no permission… The connection is still good.
    #[error("{0}")]
    Refused(String),

    #[error("TLS: {0}")]
    Tls(String),

    /// The server does not offer encryption. Going on without it is for the person to decide.
    #[error("the server does not offer encryption: {0}")]
    NoEncryption(String),

    /// The connection broke or never started.
    #[error("{0}")]
    Connection(String),

    /// Reading or writing on this computer.
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

impl From<rustls::Error> for Error {
    fn from(e: rustls::Error) -> Self {
        Self::Tls(e.to_string())
    }
}

impl From<FtpError> for Error {
    fn from(e: FtpError) -> Self {
        match e {
            // 421 closes the connection: the server is leaving or has too many of ours.
            FtpError::UnexpectedResponse(reply) if reply.status == Status::NotAvailable => {
                Self::Connection(text(&reply.body))
            }
            FtpError::UnexpectedResponse(reply) => Self::Refused(text(&reply.body)),
            FtpError::SecureError(reason) => Self::Tls(reason),
            other => Self::Connection(other.to_string()),
        }
    }
}

fn text(body: &[u8]) -> String {
    String::from_utf8_lossy(body).trim().to_string()
}
