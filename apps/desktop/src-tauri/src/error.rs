use serde::Serialize;
use stowbay_engine::Problem;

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

    #[error(transparent)]
    Queue(#[from] stowbay_queue::Error),

    #[error(transparent)]
    Editor(#[from] stowbay_editor::Error),

    #[error(transparent)]
    History(#[from] stowbay_history::Error),

    #[error(transparent)]
    Backup(#[from] stowbay_backup::Error),

    #[error("the settings could not be saved: {0}")]
    Settings(std::io::Error),

    /// It was cleaned while the person was looking at the list.
    #[error("the version is not there any more")]
    NoVersion,

    /// Something else in the folder has that name.
    #[error("the name is taken")]
    Taken,

    /// A name that would not stay in its folder, or that a server cannot take.
    #[error("the name is not valid")]
    BadName,

    #[error("a new version failed: {0}")]
    Update(#[from] tauri_plugin_updater::Error),

    #[error("{0}")]
    Unexpected(String),
}

impl Error {
    /// `code` is for the interface, which writes the message. `detail` is what the server or the system said.
    pub fn problem(&self) -> Problem {
        let (code, detail) = match self {
            Self::Engine(e) | Self::Editor(stowbay_editor::Error::Engine(e)) => return Problem::from(e),
            Self::PasswordNeeded => ("passwordNeeded", String::new()),
            Self::Keychain(e) => ("keychain", e.to_string()),
            Self::Database(e) | Self::Queue(stowbay_queue::Error::Database(e)) => ("database", e.to_string()),
            Self::Queue(stowbay_queue::Error::Io(e)) => ("io", e.to_string()),
            Self::History(e) | Self::Editor(stowbay_editor::Error::History(e)) => ("history", e.to_string()),
            Self::Editor(stowbay_editor::Error::NotText) => ("notText", String::new()),
            Self::Editor(stowbay_editor::Error::TooBig) => ("tooBig", String::new()),
            Self::Editor(stowbay_editor::Error::NoSuchCharacter(c)) => ("noSuchCharacter", c.to_string()),
            Self::Backup(stowbay_backup::Error::Problem(problem)) => return problem.clone(),
            Self::Backup(stowbay_backup::Error::Database(e)) => ("database", e.to_string()),
            Self::Backup(stowbay_backup::Error::Io(e)) | Self::Settings(e) => ("io", e.to_string()),
            Self::NoVersion => ("noVersion", String::new()),
            Self::NoSite => ("noSite", String::new()),
            Self::Taken => ("taken", String::new()),
            Self::BadName => ("badName", String::new()),
            Self::Update(
                e @ (tauri_plugin_updater::Error::Reqwest(_)
                | tauri_plugin_updater::Error::Network(_)
                | tauri_plugin_updater::Error::ReleaseNotFound),
            ) => ("noDownloads", e.to_string()),
            Self::Update(e) => ("unexpected", e.to_string()),
            Self::Unexpected(e) => ("unexpected", e.clone()),
        };
        Problem { code: code.into(), detail }
    }
}

impl Serialize for Error {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        self.problem().serialize(serializer)
    }
}
