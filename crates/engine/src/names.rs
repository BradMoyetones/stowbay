//! Names that come from a server and end up on this computer, and names that are already taken.

use crate::encoding::RAW;

/// Starts the name of everything that Stowbay leaves on a server for its own use.
const OURS: &str = ".stowbay-";

/// Whether it is not of the person, and has nothing to do in a list.
pub fn is_ours(name: &str) -> bool {
    name.starts_with(OURS)
}

/// The path of something of ours that goes with a file, in its same folder: `/a/.stowbay-part-b.php`. The name of the
/// file goes at the end, so that half a `wp-config.php` is still a `.php` that the web server runs, and not a text that
/// it shows to anyone.
pub(crate) fn beside(path: &str, what: &str) -> String {
    let (folder, name) = split(path);
    join(folder, &format!("{OURS}{what}-{name}"))
}

/// What Windows takes for a device, whatever the extension.
const DEVICES: [&str; 4] = ["CON", "PRN", "AUX", "NUL"];

/// A name that any system can write to disk. Servers allow names that Windows does not, and a hostile one could send
/// a name that writes somewhere else.
pub fn local_name(name: &str) -> String {
    let mut clean: String = name
        .chars()
        .map(|c| match c {
            // Almost always Latin-1, which has the same codes.
            '\u{F780}'..='\u{F7FF}' => char::from_u32(u32::from(c) - RAW).unwrap_or('_'),
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_ascii_control() => '_',
            c => c,
        })
        .collect();
    // Windows drops a final dot or space, so the file would have another name.
    if clean.ends_with(['.', ' ']) {
        clean.pop();
        clean.push('_');
    }
    let stem = clean.split('.').next().unwrap_or_default().trim_end().to_ascii_uppercase();
    let numbered = matches!(stem.as_bytes(), [b'C', b'O', b'M', b'0'..=b'9'] | [b'L', b'P', b'T', b'0'..=b'9']);
    if clean.is_empty() || numbered || DEVICES.contains(&stem.as_str()) {
        clean.insert(0, '_');
    }
    clean
}

/// The same name, or `name (2).ext` with the first number that is free.
pub fn free_name(name: &str, taken: impl Fn(&str) -> bool) -> String {
    // `.htaccess` is all name; `a.tar.gz` keeps `.gz` at the end, like Windows does.
    let (stem, extension) = match name.rfind('.') {
        Some(dot) if dot > 0 => name.split_at(dot),
        _ => (name, ""),
    };
    std::iter::once(name.to_string())
        .chain((2..).map(|n| format!("{stem} ({n}){extension}")))
        .find(|name| !taken(name))
        .expect("there is always a next number")
}

pub fn join(folder: &str, name: &str) -> String {
    format!("{}/{name}", folder.trim_end_matches('/'))
}

/// `/a/b` → (`/a`, `b`).
pub fn split(path: &str) -> (&str, &str) {
    match path.rsplit_once('/') {
        Some(("", name)) => ("/", name),
        Some(parts) => parts,
        None => ("", path),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_from_the_server_cannot_hurt_this_computer() {
        for (name, local) in [
            (".htaccess", ".htaccess"),
            ("menú.txt", "menú.txt"),
            ("men\u{F7FA}.txt", "menú.txt"),
            ("..\\..\\Startup\\a.exe", ".._.._Startup_a.exe"),
            ("..", "._"),
            ("a:b?.txt", "a_b_.txt"),
            ("fin. ", "fin._"),
            ("nul.txt", "_nul.txt"),
            ("Com1", "_Com1"),
            ("common.css", "common.css"),
        ] {
            assert_eq!(local_name(name), local, "{name}");
        }
    }

    #[test]
    fn finds_a_free_name() {
        let taken = ["foto.jpg", "foto (2).jpg", ".env", "site"];
        let free = |name| free_name(name, |name| taken.contains(&name));
        assert_eq!(free("otra.jpg"), "otra.jpg");
        assert_eq!(free("foto.jpg"), "foto (3).jpg");
        assert_eq!(free(".env"), ".env (2)");
        assert_eq!(free("site"), "site (2)");
    }

    #[test]
    fn splits_and_joins() {
        assert_eq!((split("/a/b"), split("/a"), split("a")), (("/a", "b"), ("/", "a"), ("", "a")));
        assert_eq!((join("/", "a"), join("/a", "b")), ("/a".into(), "/a/b".into()));
    }
}
