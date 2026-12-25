//! FTP engine of Stowbay. The interface never touches the network: everything goes through here.

mod certificate;
mod connection;
mod edit;
mod encoding;
mod error;
mod listing;
pub mod names;
mod problem;
pub mod retry;
mod session;
mod transfer;
mod trash;

pub use certificate::Fingerprint;
pub use connection::{Connection, Server};
pub use edit::{Fetched, Look};
pub use error::{Error, Result};
pub use listing::{Entry, Kind, Listing};
pub use problem::Problem;
pub use session::Session;
pub use transfer::{local_part, remote_part};
pub use trash::{TRASH, Trashed, path_before_trash};
