use serde::Serialize;
use serde::ser::SerializeStruct;

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error(transparent)]
    Engine(#[from] stowbay_engine::Error),

    /// There is no saved password for the site.
    #[error("the password is not saved")]
    PasswordNeeded,

    #[error("the system keychain failed: {0}")]
    Keychain(#[from] keyring::Error),

    #[error("the database failed: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("the site does not exist or is not connected")]
    NoSite,
}

/// `code` is for the interface, which writes the message. `detail` is what the server or the system said.
impl Serialize for Error {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        use stowbay_engine::Error as Engine;
        let (code, detail) = match self {
            Self::Engine(e) => match e {
                Engine::UntrustedCertificate(found) => ("untrustedCertificate", found.to_string()),
                Engine::Timeout => ("timeout", String::new()),
                Engine::Login(reason) => ("login", reason.clone()),
                Engine::Refused(reason) => ("refused", reason.clone()),
                Engine::Tls(reason) => ("tls", reason.clone()),
                Engine::NoEncryption(reason) => ("noEncryption", reason.clone()),
                Engine::Connection(reason) => ("connection", reason.clone()),
                Engine::Io(e) => ("io", e.to_string()),
            },
            Self::PasswordNeeded => ("passwordNeeded", String::new()),
            Self::Keychain(e) => ("keychain", e.to_string()),
            Self::Database(e) => ("database", e.to_string()),
            Self::NoSite => ("noSite", String::new()),
        };
        let mut error = serializer.serialize_struct("Error", 2)?;
        error.serialize_field("code", code)?;
        error.serialize_field("detail", &detail)?;
        error.end()
    }
}
