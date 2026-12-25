use std::time::{Duration, Instant};

use crate::{Connection, Fetched, Listing, Look, Result, Server, Trashed};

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

/// For what can be done twice without harm: if the connection breaks, once more with a new one. It is not a function
/// that takes a closure because the compiler does not see yet that its future is `Send`.
macro_rules! repeat {
    ($session:ident, $work:ident($($argument:expr),*)) => {{
        if let Some(mut connection) = $session.idle_connection().await {
            match connection.$work($($argument),*).await {
                Err(e) if e.is_lost_connection() => {}
                result => return $session.keep(connection, result),
            }
        }
        let mut connection = Connection::open(&$session.server).await?;
        let result = connection.$work($($argument),*).await;
        $session.keep(connection, result)
    }};
}

impl Session {
    pub async fn open(server: Server) -> Result<Self> {
        let mut connection = Connection::open(&server).await?;
        let home = connection.home().await?;
        Ok(Self { server, home, connection: Some((connection, Instant::now())) })
    }

    /// Of the server.
    pub fn address(&self) -> String {
        self.server.address()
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
        repeat!(self, list_for(path, names))
    }

    /// A file with its content, if it is not bigger than `limit`. None if it is not there.
    pub async fn fetch(&mut self, path: &str, limit: u64) -> Result<Option<Fetched>> {
        repeat!(self, fetch(path, limit))
    }

    /// What can be known of a file without reading it.
    pub async fn look(&mut self, path: &str) -> Result<Look> {
        repeat!(self, look(path))
    }

    /// Gives a file this content, all at once. With `seen`, only if it still looks like that: otherwise returns false.
    /// It also does if the line broke just after replacing it, because then it looks like this content.
    pub async fn put(
        &mut self,
        path: &str,
        content: &[u8],
        permissions: Option<u32>,
        seen: Option<Look>,
    ) -> Result<bool> {
        repeat!(self, put(path, content, permissions, seen))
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
