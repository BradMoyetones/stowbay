use std::time::{Duration, Instant};

use crate::{Connection, Listing, Result, Server, Trashed};

/// After this long without use, it is checked before being trusted: servers and routers drop quiet connections,
/// often without saying so.
const QUIET: Duration = Duration::from_secs(45);
/// Just used: when many things are done in a row, only the first one checks.
const FRESH: Duration = Duration::from_secs(2);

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
        self.list_for(path, &[]).await
    }

    /// Like `list`, making sure of whether these names are there.
    pub async fn list_for(&mut self, path: &str, names: &[&str]) -> Result<Listing> {
        if let Some(mut connection) = self.idle_connection().await {
            match connection.list_for(path, names).await {
                // It broke: once more, with a new one. Listing twice does no harm.
                Err(e) if e.is_lost_connection() => {}
                result => return self.keep(connection, result),
            }
        }
        let mut connection = Connection::open(&self.server).await?;
        let result = connection.list_for(path, names).await;
        self.keep(connection, result)
    }

    /// The name must be free: servers rename over other files without asking.
    pub async fn rename(&mut self, from: &str, to: &str) -> Result<()> {
        let mut connection = self.checked_connection().await?;
        let result = connection.rename(from, to).await;
        self.keep(connection, result)
    }

    pub async fn make_folder(&mut self, path: &str) -> Result<()> {
        let mut connection = self.checked_connection().await?;
        let result = connection.make_folder(path).await;
        self.keep(connection, result)
    }

    /// Moves something to the trash. Returns its name there.
    pub async fn trash(&mut self, path: &str) -> Result<String> {
        let mut connection = self.checked_connection().await?;
        let result = connection.trash(&self.home, path).await;
        self.keep(connection, result)
    }

    pub async fn trashed(&mut self) -> Result<Vec<Trashed>> {
        let mut connection = self.checked_connection().await?;
        let result = connection.trashed(&self.home).await;
        self.keep(connection, result)
    }

    pub async fn restore(&mut self, trashed: &Trashed) -> Result<String> {
        let mut connection = self.checked_connection().await?;
        let result = connection.restore(&self.home, trashed).await;
        self.keep(connection, result)
    }

    /// For what must not be repeated blindly: it is checked before, instead of trying again after.
    async fn checked_connection(&mut self) -> Result<Connection> {
        if let Some((mut connection, used)) = self.connection.take()
            && (used.elapsed() < FRESH || connection.is_alive().await)
        {
            return Ok(connection);
        }
        Connection::open(&self.server).await
    }

    fn keep<T>(&mut self, connection: Connection, result: Result<T>) -> Result<T> {
        if !matches!(&result, Err(e) if e.is_lost_connection()) {
            self.connection = Some((connection, Instant::now()));
        }
        result
    }

    async fn idle_connection(&mut self) -> Option<Connection> {
        let (mut connection, used) = self.connection.take()?;
        (used.elapsed() < QUIET || connection.is_alive().await).then_some(connection)
    }
}
