//! Opens a text of a server and saves it, without stepping on what others did meanwhile.

mod text;

use std::time::SystemTime;

use serde::{Deserialize, Serialize};
use stowbay_engine::{Fetched, Fingerprint, Session};
use stowbay_history::{History, LIMIT, Place};

pub use text::{Encoding, Format, LineBreak, Text, decode, encode};

/// Times that a file can change just as it is being saved before giving up.
const ATTEMPTS: usize = 3;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error(transparent)]
    Engine(#[from] stowbay_engine::Error),
    #[error(transparent)]
    History(#[from] stowbay_history::Error),
    #[error("it is not a text")]
    NotText,
    #[error("the file is too big to edit it")]
    TooBig,
    /// The encoding of the file does not have it.
    #[error("the encoding of the file does not have {0}")]
    NoSuchCharacter(char),
}

pub type Result<T> = std::result::Result<T, Error>;

/// What is needed to know later whether a file is still as it was seen.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Seen {
    pub hash: String,
    pub size: u64,
    /// Seconds since 1970. None if the server does not say it.
    pub modified: Option<u64>,
    pub permissions: Option<u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Opened {
    /// Its own, after following links.
    pub path: String,
    #[serde(flatten)]
    pub text: Text,
    pub seen: Seen,
}

/// What there was on the server.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Found {
    /// What was expected.
    Same {
        seen: Seen,
    },
    /// Something else. When saving, it was not touched.
    Changed {
        file: Opened,
    },
    Missing,
}

/// None if it is not there.
pub async fn open(session: &mut Session, path: &str) -> Result<Option<Opened>> {
    session.fetch(path, LIMIT).await?.map(read).transpose()
}

/// Whether a file is still as it was seen.
pub async fn check(session: &mut Session, path: &str, known: &Seen) -> Result<Found> {
    let look = session.look(path).await?;
    if look.size == Some(known.size) && look.modified.map(seconds) == known.modified {
        return Ok(Found::Same { seen: known.clone() });
    }
    let Some(file) = open(session, path).await? else { return Ok(Found::Missing) };
    Ok(if file.seen.hash == known.hash { Found::Same { seen: file.seen } } else { Found::Changed { file } })
}

/// Saves a file, only if it still has what the person saw: `known`, its hash. Without it, it takes the place of
/// whatever there is, or of nothing. What is replaced is kept in the history.
pub async fn save(
    session: &mut Session,
    history: &History,
    site: i64,
    path: &str,
    content: &[u8],
    known: Option<&str>,
) -> Result<Found> {
    if content.len() as u64 > LIMIT {
        return Err(Error::TooBig);
    }
    for _ in 0..ATTEMPTS {
        let (path, permissions, look) = match session.fetch(path, LIMIT).await? {
            None if known.is_some() => return Ok(Found::Missing),
            None => (path.to_string(), None, None),
            Some(file) => {
                let there = file.content.as_deref().ok_or(Error::TooBig)?;
                // The line broke before the server said that it had been saved.
                if there == content {
                    return Ok(Found::Same { seen: seen(&file, content) });
                }
                if known.is_some_and(|known| known != hash(there)) {
                    return Ok(Found::Changed { file: read(file)? });
                }
                let server = session.address();
                history.keep(&Place { site, server: &server, path: &file.path }, there, Some(content))?;
                let look = file.look();
                (file.path, file.permissions, Some(look))
            }
        };
        if session.put(&path, content, permissions, look).await? {
            // It is saved: not knowing this does not change that.
            let modified = session.look(&path).await.unwrap_or_default().modified;
            let (hash, size) = (hash(content), content.len() as u64);
            return Ok(Found::Same { seen: Seen { hash, size, modified: modified.map(seconds), permissions } });
        }
        // It changed while the new one was on its way: from the top.
    }
    Err(stowbay_engine::Error::Refused(format!("{path}: it does not stop changing")).into())
}

fn read(file: Fetched) -> Result<Opened> {
    let content = file.content.as_deref().ok_or(Error::TooBig)?;
    let text = decode(content).ok_or(Error::NotText)?;
    Ok(Opened { seen: seen(&file, content), text, path: file.path })
}

fn seen(file: &Fetched, content: &[u8]) -> Seen {
    let (hash, modified) = (hash(content), file.modified.map(seconds));
    Seen { hash, size: content.len() as u64, modified, permissions: file.permissions }
}

fn hash(content: &[u8]) -> String {
    Fingerprint::of(content).to_string()
}

fn seconds(time: SystemTime) -> u64 {
    time.duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_secs()
}
