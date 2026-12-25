use std::time::{Duration, Instant};

use crate::{Connection, Error, Listing, Result, Server};

/// After this long without use, it is checked before being trusted: servers and routers drop quiet connections,
/// often without saying so.
const QUIET: Duration = Duration::from_secs(45);

/// A connection to browse that comes back on its own. Keeping it alive is not enough: servers close quiet
/// connections anyway.
pub struct Session {
    server: Server,
    home: String,
    /// Taken out while it works: if the work is cancelled halfway, that connection is not used again.
    connection: Option<(Connection, Instant)>,
}

impl Session {
    pub async fn open(server: Server) -> Result<Self> {
        let mut connection = Connection::open(&server).await?;
        let home = connection.home().await?;
        Ok(Self { server, home, connection: Some((connection, Instant::now())) })
    }

    /// The folder the server puts us in.
    pub fn home(&self) -> &str {
        &self.home
    }

    /// How long the server takes to answer. Zero until the first folder.
    pub fn latency(&self) -> Duration {
        self.connection.as_ref().map_or(Duration::ZERO, |(connection, _)| connection.latency())
    }

    pub async fn list(&mut self, path: &str) -> Result<Listing> {
        if let Some(mut connection) = self.idle_connection().await {
            match connection.list(path).await {
                // It broke: once more, with a new one. Listing twice does no harm.
                Err(Error::Timeout | Error::Connection(_) | Error::Tls(_)) => {}
                result => {
                    self.connection = Some((connection, Instant::now()));
                    return result;
                }
            }
        }
        let mut connection = Connection::open(&self.server).await?;
        let result = connection.list(path).await;
        if matches!(result, Ok(_) | Err(Error::Refused(_))) {
            self.connection = Some((connection, Instant::now()));
        }
        result
    }

    async fn idle_connection(&mut self) -> Option<Connection> {
        let (mut connection, used) = self.connection.take()?;
        (used.elapsed() < QUIET || connection.is_alive().await).then_some(connection)
    }
}
