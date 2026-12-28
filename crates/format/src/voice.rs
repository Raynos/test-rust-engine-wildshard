//! The `.wsvoice` file: what somebody of a zone says aloud, beside its `.wslife`. It is a container as a `.wshard` is.
//! See `docs/life-format.md`.
//!
//! Its head says of each line where it lies and what its hash is, so that a page gets one line at a time, and those first
//! that somebody could hear next. The packets are bare Opus, one channel at 48 kHz, as `AudioDecoder` takes them.

use crate::hash16;
use crate::life::{Part, container, list, named, run, sound};
use crate::read::{Error, Known, Result, Root};
use crate::types::{ChunkEntry, records};
use bytemuck::{Pod, Zeroable};
use std::ops::Range;

pub const MAGIC: [u8; 8] = *b"WSVOICE1";
pub const MAJOR: u16 = 1;
/// Samples a second.
pub const RATE: u32 = 48_000;
/// The longest packet there can be: 120 ms.
const LONGEST: u32 = 5_760;

pub mod tag {
    pub const LINE: [u8; 4] = *b"LINE";
    /// The length of each packet.
    pub const PLEN: [u8; 4] = *b"PLEN";
    /// All packets, line by line.
    pub const SAID: [u8; 4] = *b"SAID";
}
const KNOWN: &Known = &[(tag::LINE, size_of::<Line>()), (tag::PLEN, 2), (tag::SAID, 1)];

records! {
    Line = 32 {
        /// `life::named` of what the page calls its recording.
        name: u32,
        first_packet: u32,
        packets: u32,
        /// Where its first packet begins in `SAID`.
        begins: u32,
        bytes: u32,
        /// Samples at its beginning that aren't heard: an encoder needs a moment.
        lead: u32,
        /// Samples that are heard, after those.
        samples: u32,
        /// The first four bytes of the hash of its packets.
        hash: u32,
    }
}
fn hash_of(packets: &[u8]) -> u32 {
    let [a, b, c, d, ..] = hash16(packets);
    u32::from_le_bytes([a, b, c, d])
}

/// The root, and where all that is said lies.
fn open(file: &[u8]) -> Result<(Root<'_>, &ChunkEntry)> {
    // Files of one day had everybody's first lines in a chunk of their own.
    let root = Root::open(file, MAGIC, MAJOR, KNOWN).map_err(|e| match e {
        Error::UnknownChunk(tag) if tag == *b"FRNT" => Error::Bad("it has an older form: make it again with `wshard voice`"),
        e => e,
    })?;
    let said = root.find(tag::SAID, 0).ok_or(Error::Bad("nothing is said in it"))?;
    Ok((root, said))
}

/// The head of the file: which lines there are, and where.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Voices {
    /// By name.
    lines: Vec<Line>,
    lengths: Vec<u16>,
    /// Where the packets begin in the file.
    from: u64,
}

impl Voices {
    /// How much of the file has to be here for [`Voices::read`], from the bytes of its root.
    pub fn head(root: &[u8]) -> Result<u64> {
        Ok(open(root)?.1.offset.get())
    }
    /// From the file, or its beginning as far as [`Voices::head`].
    pub fn read(file: &[u8]) -> Result<Self> {
        let (root, said) = open(file)?;
        let lines: Vec<Line> = list(&root, tag::LINE, file)?;
        let lengths: Vec<u16> = list(&root, tag::PLEN, file)?;
        sound(lines.is_sorted_by(|a, b| a.name < b.name), "a line's name")?;
        for l in &lines {
            let own = &lengths[run(l.first_packet, l.packets, lengths.len(), "a line's packets")?];
            let bytes: u64 = own.iter().map(|&n| n as u64).sum();
            let ends = l.begins as u64 + bytes;
            sound(own.iter().all(|&n| n > 0) && bytes == l.bytes as u64 && ends <= said.len as u64, "a line")?;
            let most = l.packets as u64 * LONGEST as u64;
            sound(l.samples > 0 && l.lead as u64 + l.samples as u64 <= most, "a line's length")?;
        }
        Ok(Self { from: said.offset.get(), lines, lengths })
    }
    pub fn lines(&self) -> &[Line] {
        &self.lines
    }
    /// The number of a line, by the name that a page has for its recording. None: nobody has spoken it.
    pub fn find(&self, sound: &str) -> Option<usize> {
        self.lines.binary_search_by_key(&named(sound), |l| l.name).ok()
    }
    /// Where that line's packets lie in the file.
    pub fn place(&self, line: usize) -> Range<u64> {
        let l = &self.lines[line];
        let from = self.from + l.begins as u64;
        from..from + l.bytes as u64
    }
    /// How long each of its packets is.
    pub fn lengths(&self, line: usize) -> &[u16] {
        let l = &self.lines[line];
        &self.lengths[l.first_packet as usize..][..l.packets as usize]
    }
    /// Whether these are its packets.
    pub fn check(&self, line: usize, packets: &[u8]) -> Result<()> {
        let is = hash_of(packets) == self.lines[line].hash;
        is.then_some(()).ok_or(Error::Hash("a line"))
    }
}

/// A line for [`write`].
pub struct Spoken {
    pub name: String,
    pub lead: u32,
    pub samples: u32,
    pub packets: Vec<Vec<u8>>,
}
/// They lie in the file in this order.
pub fn write(all: &[Spoken]) -> Result<Vec<u8>> {
    let (mut lines, mut lengths, mut said) = (Vec::new(), Vec::<u16>::new(), Vec::new());
    for s in all {
        let (begins, first_packet) = (said.len(), lengths.len() as u32);
        for p in &s.packets {
            lengths.push(p.len().try_into().map_err(|_| Error::Bad("a packet's length"))?);
            said.extend(p);
        }
        lines.push(Line {
            name: named(&s.name),
            first_packet,
            packets: s.packets.len() as u32,
            begins: begins as u32,
            bytes: (said.len() - begins) as u32,
            lead: s.lead,
            samples: s.samples,
            hash: hash_of(&said[begins..]),
        });
    }
    lines.sort_unstable_by_key(|l| l.name);
    let part = |tag, count: usize, bytes| Part { tag, count: count as u32, packed: false, bytes };
    let out = container(
        MAGIC,
        MAJOR,
        KNOWN,
        &[
            part(tag::LINE, lines.len(), bytemuck::cast_slice(&lines).to_vec()),
            part(tag::PLEN, lengths.len(), bytemuck::cast_slice(&lengths).to_vec()),
            part(tag::SAID, said.len(), said),
        ],
    )?;
    Voices::read(&out)?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn says(name: &str, packets: &[&[u8]]) -> Spoken {
        let packets = packets.iter().map(|p| p.to_vec()).collect();
        Spoken { name: name.into(), lead: 312, samples: 900, packets }
    }
    fn file() -> Vec<u8> {
        write(&[says("good-day", &[b"abc", b"de"]), says("hello", &[b"f"]), says("farewell", &[b"ghij", b"k", b"lm"])]).unwrap()
    }

    #[test]
    fn each_line_can_come_by_itself() {
        let file = file();
        let root = u32::from_le_bytes(std::array::from_fn(|i| file[12 + i])) as usize;
        let head = Voices::head(&file[..root]).unwrap() as usize;
        assert!(head < file.len());
        let v = Voices::read(&file[..head]).unwrap();
        assert_eq!(v, Voices::read(&file).unwrap());
        for (name, packets, lengths) in [("farewell", &b"ghijklm"[..], &[4, 1, 2][..]), ("good-day", b"abcde", &[3, 2]), ("hello", b"f", &[1])] {
            let n = v.find(name).unwrap();
            let at = v.place(n);
            let own = &file[at.start as usize..at.end as usize];
            assert_eq!((own, v.lengths(n)), (packets, lengths));
            v.check(n, own).unwrap();
            assert!(v.check(n, &own[1..]).is_err() && v.check(n, b"something else").is_err());
        }
        assert!(v.find("nothing").is_none());
    }
    #[test]
    fn an_older_form_says_so() {
        let line = bytemuck::bytes_of(&Line::zeroed()).to_vec();
        let part = |tag, bytes: Vec<u8>, count| Part { tag, count, packed: false, bytes };
        let of = |tag| {
            let known: &Known = &[(tag::LINE, size_of::<Line>()), (tag, 1)];
            container(MAGIC, MAJOR, known, &[part(tag::LINE, line.clone(), 1), part(tag, vec![1], 1)]).unwrap()
        };
        let file = of(*b"FRNT");
        for e in [Voices::head(&file).unwrap_err(), Voices::read(&file).unwrap_err()] {
            assert!(e.to_string().contains("older form"), "{e}");
        }
    }
    #[test]
    fn a_broken_head_is_refused() {
        let good = file();
        let head = Voices::head(&good).unwrap() as usize;
        assert!(Voices::read(&good[..head - 20]).is_err());
        for at in [20, 100, 180, head - 1 - (head - 1) % 16] {
            let mut bad = good.clone();
            bad[at] ^= 1;
            assert!(Voices::read(&bad).is_err(), "{at}");
        }
        assert!(write(&[says("twice", &[b"a"]), says("twice", &[b"b"])]).is_err());
        assert!(write(&[says("empty", &[b""])]).is_err());
        assert!(write(&[says("too-long", &[])]).is_err());
    }
}
