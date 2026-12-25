use serde::Serialize;

use crate::Error;

/// Why something did not work: a code, for the interface to write its message, and what the server or the system said.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Problem {
    pub code: String,
    pub detail: String,
}

impl Problem {
    pub fn new(code: &str) -> Self {
        Self { code: code.into(), detail: String::new() }
    }

    pub fn with(code: &str, detail: impl ToString) -> Self {
        Self { code: code.into(), detail: detail.to_string() }
    }
}

impl From<&Error> for Problem {
    fn from(e: &Error) -> Self {
        let (code, detail) = match e {
            Error::UntrustedCertificate(found) => return Self::with("untrustedCertificate", found),
            Error::Io(e) => return Self::with("io", e),
            Error::Timeout => ("timeout", ""),
            Error::Incomplete => ("incomplete", ""),
            Error::Unlisted => ("unlisted", ""),
            Error::PathTooLong => ("pathTooLong", ""),
            Error::Login(reason) => ("login", reason.as_str()),
            Error::Refused(reason) => ("refused", reason.as_str()),
            Error::Tls(reason) => ("tls", reason.as_str()),
            Error::NoEncryption(reason) => ("noEncryption", reason.as_str()),
            Error::TooMany(reason) => ("tooMany", reason.as_str()),
            Error::Connection(reason) => ("connection", reason.as_str()),
        };
        Self::with(code, detail)
    }
}
