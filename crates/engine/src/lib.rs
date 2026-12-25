//! FTP engine of Stowbay. The interface never touches the network: everything goes through here.

mod certificate;
mod connection;
mod error;

pub use certificate::Fingerprint;
pub use connection::{Connection, Server};
pub use error::{Error, Result};
