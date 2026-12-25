use suppaftp::FtpError;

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

    #[error("TLS: {0}")]
    Tls(#[from] rustls::Error),

    #[error(transparent)]
    Ftp(#[from] FtpError),

    /// Reading or writing on this computer, or the data connection breaking halfway.
    #[error(transparent)]
    Io(#[from] std::io::Error),
}
