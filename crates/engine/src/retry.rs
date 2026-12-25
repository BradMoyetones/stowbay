//! How much to insist, for everything that works on its own with several connections.

use crate::Error;

/// Between attempts to connect, in seconds. The last one repeats.
pub const WAITS: [u64; 6] = [1, 2, 5, 10, 20, 30];
/// Times in a row that a file can break the connection without moving forward.
pub const ATTEMPTS: u32 = 5;

/// What to do when there is no way to connect.
#[derive(Debug, PartialEq)]
pub enum Refusal {
    /// The server does not admit so many connections: go on with the others.
    Fewer,
    /// It may work later.
    Wait,
    /// Trying again on its own would not help, and too many wrong passwords get the address banned.
    Stop,
}

impl Error {
    /// `alone` says that no other connection to the server is working.
    pub fn refusal(&self, alone: bool) -> Refusal {
        match self {
            // Some servers say that there are too many as if the password were wrong.
            Self::TooMany(_) | Self::Login(_) if !alone => Refusal::Fewer,
            e if e.is_lost_connection() => Refusal::Wait,
            _ => Refusal::Stop,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_last_connection_gives_up() {
        let login = Error::Login("530".into());
        assert_eq!((login.refusal(false), login.refusal(true)), (Refusal::Fewer, Refusal::Stop));
        let many = Error::TooMany("421".into());
        assert_eq!((many.refusal(false), many.refusal(true)), (Refusal::Fewer, Refusal::Wait));
        assert_eq!((Error::Timeout.refusal(false), Error::Timeout.refusal(true)), (Refusal::Wait, Refusal::Wait));
    }
}
