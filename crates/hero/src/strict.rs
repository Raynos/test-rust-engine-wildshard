//! What a hero from outside may cost. [`Hero::read`] sees to it that a file is whole and right. Here it is also not too large, for the
//! page keeps what it unpacks for as long as somebody wears that body.

use crate::file::{CLIP, HEAD, Hero};

/// What a file says of itself at its start, with the most of each: its place there, and what we need at most.
const MOST: [(&str, usize, u32); 7] = [
    ("corners", 60, 60_000),               // 36,062
    ("corners of triangles", 64, 300_000), // 170,307
    ("levels", 68, 8),                     // 8
    ("bones", 72, 72),                     // 71
    ("paints", 76, 64),                    // 64
    ("clips", 80, 32),                     // 17
    ("tracks", 84, 2_000),                 // 745
];
/// Poses of single bones in all clips, unpacked. Ours have 63,277 at most. Tracks may share their samples in the file, but not in memory.
const POSES: u64 = 300_000;
/// Pixels along a side of its picture. Ours have 1,536 at most.
const SIDE: u32 = 2_048;

/// What is too large or doesn't fit, in a sentence for whoever made it.
pub fn fault(file: &[u8]) -> Option<String> {
    let word = |at: usize| file.get(at..at + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]));
    if file.len() < HEAD {
        return Some("this isn't a hero: it is too short".into());
    }
    // Before it is read: a small file can ask for a lot of memory.
    for (what, at, most) in MOST {
        let has = word(at)?;
        if has > most {
            return Some(format!("it has {has} {what}, and {most} are the most"));
        }
    }
    let (clips, first) = (word(80)? as usize, word(120)? as usize);
    let of_clip = |i: usize| {
        let at = first.checked_add(i * CLIP + 16)?;
        // How many samples, and how many tracks.
        Some(u64::from(word(at.checked_add(8)?)?) * u64::from(word(at.checked_add(20)?)?))
    };
    let Some(poses) = (0..clips).map(of_clip).sum::<Option<u64>>() else {
        return Some("its clips aren't all there".into());
    };
    if poses > POSES {
        return Some(format!("its clips unpack to {poses} poses of single bones, and {POSES} are the most: make them shorter, or with fewer samples"));
    }
    let hero = match Hero::read(file) {
        Ok(hero) => hero,
        Err(e) => return Some(format!("it can't be read: {e}")),
    };
    let said = hero.picture_size.map(u32::from);
    match webp_size(&file[hero.picture]) {
        None => Some("its picture is no WebP".into()),
        Some(size) if size != said => Some(format!("its picture is {} x {}, and it says {} x {}", size[0], size[1], said[0], said[1])),
        Some([w, h]) if w.max(h) > SIDE => Some(format!("its picture is {w} x {h}, and {SIDE} is the longest side")),
        _ => None,
    }
}

/// Whether a sign is one that nobody sees, or that turns the letters after it round. In a name or a line of talk it could make one text look
/// like another. The two that join or part letters stay, for some languages are written with them, and so does the end of a line.
pub fn is_hidden(sign: char) -> bool {
    let odd = matches!(sign,
        '\u{ad}' | '\u{61c}' | '\u{180e}' | '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{2069}'
        | '\u{feff}' | '\u{fff9}'..='\u{fffb}' | '\u{fffd}' | '\u{e0000}'..='\u{e007f}');
    odd || sign.is_control() && sign != '\n'
}

/// How large a WebP is, from its first bytes. A browser makes room for so much, however small the file is.
pub fn webp_size(file: &[u8]) -> Option<[u32; 2]> {
    let of = |at: usize, n: usize| Some(file.get(at..at + n)?.iter().rev().fold(0, |v, b| v << 8 | u32::from(*b)));
    if file.get(..4)? != b"RIFF" || file.get(8..12)? != b"WEBP" {
        return None;
    }
    match file.get(12..16)? {
        b"VP8X" => Some([of(24, 3)? + 1, of(27, 3)? + 1]),
        b"VP8L" if of(20, 1)? == 0x2f => {
            let bits = of(21, 4)?;
            Some([(bits & 0x3fff) + 1, (bits >> 14 & 0x3fff) + 1])
        }
        b"VP8 " if of(23, 3)? == 0x2a_019d => Some([of(26, 2)? & 0x3fff, of(28, 2)? & 0x3fff]),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn post() -> Vec<u8> {
        let mut file = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/post.wshero")).expect("the post");
        // Its own picture is three letters.
        file.truncate(Hero::read(&file).expect("a hero").picture.start);
        file.extend(b"RIFF\0\0\0\0WEBPVP8 \0\0\0\0\0\0\0\x9d\x01\x2a\x40\0\x20\0");
        let long = file.len() as u32;
        file[8..12].copy_from_slice(&long.to_le_bytes());
        file[92..96].copy_from_slice(&30u32.to_le_bytes());
        file[96..100].copy_from_slice(&[64, 0, 32, 0]);
        file
    }

    fn with(at: usize, n: u32) -> String {
        let mut file = post();
        file[at..at + 4].copy_from_slice(&n.to_le_bytes());
        fault(&file).expect("a fault")
    }

    #[test]
    fn a_small_hero_passes() {
        assert_eq!(fault(&post()), None);
    }

    #[test]
    fn there_is_a_most_of_everything() {
        for (what, at, most) in MOST {
            assert_eq!(with(at, most + 1), format!("it has {} {what}, and {most} are the most", most + 1));
        }
        let clip = u32::from_le_bytes(post()[120..124].try_into().unwrap()) as usize;
        assert!(with(clip + 24, 4_000_000_000).contains("poses of single bones"));
        assert!(with(120, u32::MAX - 8).contains("aren't all there"));
        assert!(with(96, 4096 << 16 | 1).contains("and it says 1 x 4096"));
        assert!(fault(b"").unwrap().contains("too short"));
        assert!(fault(&post()[..200]).is_some());
    }

    #[test]
    fn its_picture_is_a_webp_and_not_too_large() {
        let mut wide = post();
        let picture = Hero::read(&wide).expect("a hero").picture.start;
        wide[picture + 26..picture + 28].copy_from_slice(&4096u16.to_le_bytes());
        wide[96..98].copy_from_slice(&4096u16.to_le_bytes());
        assert_eq!(fault(&wide).unwrap(), "its picture is 4096 x 32, and 2048 is the longest side");
        let mut other = post();
        other[picture] = b'X';
        assert_eq!(fault(&other).unwrap(), "its picture is no WebP");
    }

    #[test]
    fn what_nobody_sees_is_hidden() {
        for sign in "\0\t\r\u{7f}\u{85}\u{ad}\u{61c}\u{200b}\u{200e}\u{200f}\u{2028}\u{202a}\u{202e}\u{2060}\u{2066}\u{2069}\u{feff}\u{fffd}\u{e0041}".chars() {
            assert!(is_hidden(sign), "{}", sign.escape_unicode());
        }
        for sign in "\n aZ9.,'\u{2019}\u{2014}\u{e9}\u{a0}\u{200c}\u{200d}\u{4e5d}\u{9f8d}\u{1f409}".chars() {
            assert!(!is_hidden(sign), "{}", sign.escape_unicode());
        }
    }

    #[test]
    fn a_picture_says_how_large_it_is() {
        let of = |kind: &[u8; 4], rest: &[u8]| webp_size(&[b"RIFF\0\0\0\0WEBP", &kind[..], &[0; 4], rest].concat());
        assert_eq!(of(b"VP8X", &[0, 0, 0, 0, 0xff, 3, 0, 0xff, 4, 0]), Some([1024, 1280]));
        assert_eq!(of(b"VP8L", &[0x2f, 0xff, 0xc3, 0xff, 0x00]), Some([1024, 1024]));
        assert_eq!(of(b"VP8 ", &[0, 0, 0, 0x9d, 1, 0x2a, 0, 4, 0, 6]), Some([1024, 1536]));
        assert_eq!(of(b"VP8 ", &[0; 10]), None);
        assert_eq!(webp_size(b"\x89PNG"), None);
    }
}
