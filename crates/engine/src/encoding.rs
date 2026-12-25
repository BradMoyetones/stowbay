use std::io;

/// Where a byte that is not UTF-8 goes: this private character plus the byte itself.
pub(crate) const RAW: u32 = 0xF700;

/// Names in UTF-8, as almost every server sends them. Old servers send some in other encodings: their odd bytes
/// become private characters, so the same bytes go back when the file is opened. The interface decides how to show
/// them.
// shortcut: a UTF-8 name that already uses U+F780–U+F7FF would be sent wrong; none seen outside icon fonts.
#[derive(Debug)]
pub(crate) struct NameEncoding;

impl suppaftp::Encoding for NameEncoding {
    fn decode(&self, bytes: &[u8]) -> String {
        let mut text = String::with_capacity(bytes.len());
        for chunk in bytes.utf8_chunks() {
            text.push_str(chunk.valid());
            text.extend(chunk.invalid().iter().filter_map(|&byte| char::from_u32(RAW + u32::from(byte))));
        }
        text
    }

    fn encode(&self, text: &str) -> io::Result<Vec<u8>> {
        let mut bytes = Vec::with_capacity(text.len());
        for c in text.chars() {
            match u32::from(c) {
                code @ 0xF780..=0xF7FF => bytes.push((code - RAW) as u8),
                _ => bytes.extend_from_slice(c.encode_utf8(&mut [0; 4]).as_bytes()),
            }
        }
        Ok(bytes)
    }
}

#[cfg(test)]
mod tests {
    use suppaftp::Encoding;

    use super::*;

    #[test]
    fn names_go_back_exactly_as_they_came() {
        for name in [&b"men\xFA.txt"[..], "menú.txt".as_bytes(), b"\xFF\xC3", "日本.txt".as_bytes()] {
            assert_eq!(NameEncoding.encode(&NameEncoding.decode(name)).unwrap(), name);
        }
        assert_eq!(NameEncoding.decode("menú.txt".as_bytes()), "menú.txt");
    }
}
