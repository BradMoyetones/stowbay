use std::time::{Duration, SystemTime};

use suppaftp::list::{File, ListParser, PosixPexQuery};

/// Pure-FTPd, the usual server on cPanel, sends at most this many lines and only says so in a reply the library drops.
const PURE_FTPD_LIMIT: usize = 10_000;

/// A folder as the server shows it, hidden files included.
#[derive(Clone, Debug, Default)]
pub struct Listing {
    pub entries: Vec<Entry>,
    /// The server cut the list: there are more files than these.
    pub truncated: bool,
    /// Lines that could not be understood. What they name is missing from `entries`.
    pub unreadable: usize,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Entry {
    pub name: String,
    pub kind: Kind,
    pub size: u64,
    pub modified: SystemTime,
    /// As in `chmod`: 0o644. Servers on Windows do not have them.
    pub permissions: Option<u32>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Kind {
    File,
    Folder,
    Link { target: String, to_folder: bool },
}

impl Listing {
    pub(crate) fn parse(lines: &[String]) -> Self {
        let mut listing = Self { truncated: lines.len() == PURE_FTPD_LIMIT, ..Self::default() };
        for line in lines {
            // The header of `ls`: "total 128".
            if line.strip_prefix("total ").is_some_and(|rest| rest.trim().bytes().all(|b| b.is_ascii_digit())) {
                continue;
            }
            match Entry::parse(line) {
                Some(entry) if entry.name == "." || entry.name == ".." => {}
                // A name with a path inside would point outside this folder.
                Some(entry) if !entry.name.is_empty() && !entry.name.contains(['/', '\0']) => {
                    listing.entries.push(entry);
                }
                None if is_special(line) => {}
                _ => listing.unreadable += 1,
            }
        }
        listing
    }

    /// Whether one of the lines is `.`.
    pub(crate) fn shows_itself(lines: &[String]) -> bool {
        lines.iter().any(|line| line.ends_with(" .") && Entry::parse(line).is_some_and(|entry| entry.name == "."))
    }

    pub(crate) fn shift(&mut self, offset: TimeOffset) {
        for entry in &mut self.entries {
            entry.modified = offset.apply(entry.modified);
        }
    }
}

impl Entry {
    fn parse(line: &str) -> Option<Self> {
        if let Ok(file) = ListParser::parse_posix(line) {
            let mut mode = 0;
            for who in [PosixPexQuery::Owner, PosixPexQuery::Group, PosixPexQuery::Others] {
                for allowed in [file.can_read(who), file.can_write(who), file.can_execute(who)] {
                    mode = mode << 1 | u32::from(allowed);
                }
            }
            return Some(Self::from_file(&file, Some(mode)));
        }
        ListParser::parse_dos(line).ok().map(|file| Self::from_file(&file, None))
    }

    fn from_file(file: &File, permissions: Option<u32>) -> Self {
        let kind = match file.symlink() {
            Some(target) => Kind::Link { target: target.to_string_lossy().into_owned(), to_folder: false },
            None if file.is_directory() => Kind::Folder,
            None => Kind::File,
        };
        Self { name: file.name().into(), kind, size: file.size() as u64, modified: file.modified(), permissions }
    }

    /// `ls` only gives the hour of recent files; of the others, just the day.
    pub(crate) fn has_hour(&self) -> bool {
        seconds(self.modified) % (24 * 3600) != 0
    }
}

/// Sockets, pipes and devices, as `ls` writes them: there is nothing in them to read or to copy.
fn is_special(line: &str) -> bool {
    let Some((b's' | b'p' | b'b' | b'c', rest)) = line.as_bytes().split_first() else { return false };
    rest.get(..9).is_some_and(|mode| mode.iter().all(|letter| b"rwxsStT-".contains(letter)))
}

fn seconds(time: SystemTime) -> i64 {
    time.duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_secs() as i64
}

/// Minutes to add to the hours of a list to get the real time.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct TimeOffset(i64);

impl TimeOffset {
    pub fn between(listed: SystemTime, real: SystemTime) -> Self {
        // Time zones go in quarters of an hour. The list drops the seconds: hence the rounding.
        let quarters = (seconds(real) - seconds(listed) + 450).div_euclid(900);
        // Further than any time zone: the file changed in between.
        Self(if quarters.abs() <= 14 * 4 { quarters * 15 } else { 0 })
    }

    fn apply(self, time: SystemTime) -> SystemTime {
        let shift = Duration::from_secs(self.0.unsigned_abs() * 60);
        let moved = if self.0 < 0 { time.checked_sub(shift) } else { time.checked_add(shift) };
        moved.unwrap_or(time)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(lines: &[&str]) -> Listing {
        Listing::parse(&lines.iter().map(|line| line.to_string()).collect::<Vec<_>>())
    }

    #[test]
    fn reads_what_each_server_sends() {
        let listing = parse(&[
            "total 12",
            "drwxr-xr-x    2 1001     1001         4096 Nov 12  2025 .",
            "drwxr-xr-x    2 1001     1001         4096 Nov 12  2025 ..",
            "-rw-r-----    1 demo     demo         1234 Nov 12  2025 .htaccess",
            "drwxr-xr-x    2 1001     1001         4096 Nov 12  2025 con espacios",
            "lrwxrwxrwx    1 0        0              11 Nov 12  2025 www -> public_html",
            "11-12-25  03:05PM       <DIR>          aspnet_client",
            "11-12-25  03:05PM                  512 web.config",
        ]);
        assert_eq!((listing.unreadable, listing.truncated), (0, false));
        let names: Vec<_> = listing.entries.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, [".htaccess", "con espacios", "www", "aspnet_client", "web.config"]);
        assert_eq!(listing.entries[0].permissions, Some(0o640));
        assert_eq!(listing.entries[0].size, 1234);
        assert_eq!(listing.entries[2].kind, Kind::Link { target: "public_html".into(), to_folder: false });
        assert_eq!((&listing.entries[3].kind, listing.entries[3].permissions), (&Kind::Folder, None));
    }

    #[test]
    fn a_strange_or_dangerous_line_is_counted_and_not_shown() {
        let listing = parse(&[
            "-rw-r--r--    1 0        0              11 Nov 12  2025 ../../evil",
            "srwxr-xr-x    1 0        0               0 Nov 12  2025 app.sock",
            "prw-r--r--    1 0        0               0 Nov 12  2025 fifo",
            "path with a problem",
            "hello",
        ]);
        // The socket and the pipe are not files.
        assert_eq!((listing.entries.len(), listing.unreadable), (0, 3));
    }

    #[test]
    fn finds_the_time_zone_of_the_server() {
        let at = |seconds| SystemTime::UNIX_EPOCH + Duration::from_secs(seconds);
        let listed = 1_700_000_040;
        for (difference, minutes) in [(0, 0), (5 * 3600, 300), (5 * 3600 + 1800, 330), (30 * 3600, 0)] {
            assert_eq!(TimeOffset::between(at(listed), at(listed + difference + 13)), TimeOffset(minutes));
        }
        assert_eq!(TimeOffset::between(at(listed), at(listed - 3600 + 59)), TimeOffset(-60));
        assert_eq!(TimeOffset(-60).apply(at(7200)), at(3600));
    }
}
