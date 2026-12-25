//! From the bytes of a file to its text, and back to the same bytes.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Encoding {
    Utf8,
    /// With the mark that some Windows editors put at the start.
    Utf8Bom,
    Utf16Le,
    Utf16Be,
    /// The one of old Spanish sites. Any byte is a character, so whatever is not understood goes back as it came.
    Windows1252,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LineBreak {
    Lf,
    CrLf,
    Cr,
}

/// How a text is written in its file.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Format {
    pub encoding: Encoding,
    pub line_break: LineBreak,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Text {
    /// Its lines always end in `\n`.
    pub content: String,
    pub format: Format,
    /// It had more than one kind of line break. It is saved with the most common one.
    pub mixed: bool,
}

/// What Windows-1252 has where Latin-1 has nothing, from 0x80 on. The five that are free are themselves.
const WINDOWS: [char; 32] = [
    '€', '\u{81}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{8D}', 'Ž', '\u{8F}', '\u{90}', '‘', '’',
    '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', '\u{9D}', 'ž', 'Ÿ',
];
const BOM: &[u8] = b"\xEF\xBB\xBF";

/// None if it is not a text.
pub fn decode(bytes: &[u8]) -> Option<Text> {
    let utf8 = |bytes: &[u8]| std::str::from_utf8(bytes).ok().map(str::to_string);
    let (encoding, text) = match bytes {
        [0xFF, 0xFE, rest @ ..] => (Encoding::Utf16Le, utf16(rest, u16::from_le_bytes)?),
        [0xFE, 0xFF, rest @ ..] => (Encoding::Utf16Be, utf16(rest, u16::from_be_bytes)?),
        _ if bytes.contains(&0) => return None,
        [0xEF, 0xBB, 0xBF, rest @ ..] if utf8(rest).is_some() => (Encoding::Utf8Bom, utf8(rest)?),
        _ => match utf8(bytes) {
            Some(text) => (Encoding::Utf8, text),
            // Texts do not have these, and almost anything else does.
            None if bytes.iter().any(|b| matches!(b, 0..=8 | 14..=26 | 28..=31)) => return None,
            None => (Encoding::Windows1252, bytes.iter().map(|&byte| windows(byte)).collect()),
        },
    };
    let crlf = text.matches("\r\n").count();
    let lf = text.matches('\n').count() - crlf;
    let cr = text.matches('\r').count() - crlf;
    // The first one of the most common.
    let (_, line_break) = [(lf, LineBreak::Lf), (crlf, LineBreak::CrLf), (cr, LineBreak::Cr)]
        .into_iter()
        .reduce(|most, other| if other.0 > most.0 { other } else { most })?;
    Some(Text {
        content: if crlf + cr > 0 { text.replace("\r\n", "\n").replace('\r', "\n") } else { text },
        format: Format { encoding, line_break },
        mixed: [lf, crlf, cr].iter().filter(|&&count| count > 0).count() > 1,
    })
}

/// The bytes to save. If the encoding does not have some character, returns the first one.
pub fn encode(content: &str, format: Format) -> Result<Vec<u8>, char> {
    let content = match format.line_break {
        LineBreak::Lf => content.to_string(),
        LineBreak::CrLf => content.replace('\n', "\r\n"),
        LineBreak::Cr => content.replace('\n', "\r"),
    };
    let utf16 = |mark: u16, bytes: fn(u16) -> [u8; 2]| {
        std::iter::once(mark).chain(content.encode_utf16()).flat_map(bytes).collect::<Vec<_>>()
    };
    Ok(match format.encoding {
        Encoding::Utf8 => content.into_bytes(),
        Encoding::Utf8Bom => [BOM, content.as_bytes()].concat(),
        Encoding::Utf16Le => utf16(0xFEFF, u16::to_le_bytes),
        Encoding::Utf16Be => utf16(0xFEFF, u16::to_be_bytes),
        Encoding::Windows1252 => content.chars().map(|c| to_windows(c).ok_or(c)).collect::<Result<_, _>>()?,
    })
}

fn utf16(bytes: &[u8], unit: fn([u8; 2]) -> u16) -> Option<String> {
    let (pairs, []) = bytes.as_chunks::<2>() else { return None };
    char::decode_utf16(pairs.iter().map(|&pair| unit(pair))).collect::<Result<_, _>>().ok()
}

fn windows(byte: u8) -> char {
    match byte {
        0x80..=0x9F => WINDOWS[usize::from(byte - 0x80)],
        _ => char::from(byte),
    }
}

fn to_windows(c: char) -> Option<u8> {
    match u32::from(c) {
        code @ (0..=0x7F | 0xA0..=0xFF) => Some(code as u8),
        _ => WINDOWS.iter().position(|&other| other == c).map(|place| 0x80 + place as u8),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_text_goes_back_to_the_same_bytes() {
        use Encoding::*;
        use LineBreak::*;
        let every_byte: Vec<u8> = (0x20..=0xFF).collect();
        for (bytes, encoding, line_break, content) in [
            (&b""[..], Utf8, Lf, ""),
            ("<?php\n// ñandú 🦤\n".as_bytes(), Utf8, Lf, "<?php\n// ñandú 🦤\n"),
            (b"a\r\nb", Utf8, CrLf, "a\nb"),
            (b"a\rb\r", Utf8, Cr, "a\nb\n"),
            (b"\xEF\xBB\xBFa\r\n", Utf8Bom, CrLf, "a\n"),
            (b"\xEF\xBB\xBF", Utf8Bom, Lf, ""),
            (b"ma\xF1ana \x80 5\r\n", Windows1252, CrLf, "mañana € 5\n"),
            (b"\xFF\xFEa\0\n\0\xF1\0", Utf16Le, Lf, "a\nñ"),
            (b"\xFE\xFF\0a\0\r\0\n\xD8\x3E\xDD\xA4", Utf16Be, CrLf, "a\n🦤"),
            (&every_byte, Windows1252, Lf, &every_byte.iter().map(|&b| windows(b)).collect::<String>()),
        ] {
            let text = decode(bytes).unwrap();
            assert_eq!(
                (text.content.as_str(), text.format, text.mixed),
                (content, Format { encoding, line_break }, false)
            );
            assert_eq!(encode(&text.content, text.format).unwrap(), bytes);
        }
    }

    #[test]
    fn mixed_line_breaks_become_the_most_common() {
        let text = decode(b"a\r\nb\nc\r\nd").unwrap();
        assert!(text.mixed);
        assert_eq!(encode(&text.content, text.format).unwrap(), b"a\r\nb\r\nc\r\nd");
    }

    #[test]
    fn what_is_not_a_text_is_not_opened() {
        for bytes in [&b"\x89PNG\r\n\x1a\n\0\0"[..], b"\xFF\xD8\xFF\xE0\x01", b"\xFF\xFEa", b"\xFF\xFE\0\xD8", b"a\0b"]
        {
            assert_eq!(decode(bytes), None, "{bytes:?}");
        }
    }

    #[test]
    fn a_character_without_place_is_said() {
        let format = Format { encoding: Encoding::Windows1252, line_break: LineBreak::Lf };
        assert_eq!(encode("€ ñ 🦤 ł", format), Err('🦤'));
    }
}
