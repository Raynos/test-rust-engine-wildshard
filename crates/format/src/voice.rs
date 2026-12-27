//! The `.wsvoice` file: what somebody of a zone says aloud, beside its `.wslife`. It is a container as a `.wshard` is.
//! See `docs/life-format.md`.
//!
//! Everybody's first line lies at the beginning, right behind the tables, so that one request brings what can be asked
//! for first. The packets are bare Opus, one channel at 48 kHz, as `AudioDecoder` takes them.

use crate::hash16;
use crate::life::{Part, container, list, named, run, sound};
use crate::read::{Error, Known, Result, Root};
use crate::types::records;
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
    /// The packets of the first lines, and those of all others.
    pub const FRNT: [u8; 4] = *b"FRNT";
    pub const REST: [u8; 4] = *b"REST";
}
const KNOWN: &Known = &[(tag::LINE, size_of::<Line>()), (tag::PLEN, 2), (tag::FRNT, 1), (tag::REST, 1)];

records! {
    Line = 32 {
        /// `life::named` of what the page calls its recording.
        name: u32,
        first_packet: u32,
        packets: u32,
        /// Where its first packet begins, in `FRNT` and then `REST`.
        begins: u32,
        bytes: u32,
        /// Samples at its beginning that aren't heard: an encoder needs a moment.
        lead: u32,
        /// Samples that are heard, after those.
        samples: u32,
        reserved: u32,
    }
}

/// The lines, and as many of their packets as are here yet.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Voices {
    /// By name.
    lines: Vec<Line>,
    lengths: Vec<u16>,
    here: Vec<u8>,
    /// Where all others lie in the file, and their hash. None: they are here.
    rest: Option<(Range<u64>, [u8; 16])>,
}

impl Voices {
    /// How much of the file has to be here for [`Voices::read`], from the bytes of its root.
    pub fn front(root: &[u8]) -> Result<u64> {
        let root = Root::open(root, MAGIC, MAJOR, KNOWN)?;
        let rest = root.find(tag::REST, 0).map(|c| c.offset.get());
        Ok(rest.unwrap_or(root.header.file_len.get()))
    }
    /// The file, or its beginning as far as [`Voices::front`].
    pub fn read(file: &[u8]) -> Result<Self> {
        let root = Root::open(file, MAGIC, MAJOR, KNOWN)?;
        let lines: Vec<Line> = list(&root, tag::LINE, file)?;
        let lengths: Vec<u16> = list(&root, tag::PLEN, file)?;
        let here: Vec<u8> = list(&root, tag::FRNT, file)?;
        let rest = root.find(tag::REST, 0).map(|c| {
            let at = c.offset.get();
            (at..at + c.len as u64, c.hash)
        });
        let all = here.len() as u64 + rest.as_ref().map_or(0, |(r, _)| r.end - r.start);
        sound(lines.is_sorted_by(|a, b| a.name < b.name), "a line's name")?;
        for l in &lines {
            let own = &lengths[run(l.first_packet, l.packets, lengths.len(), "a line's packets")?];
            let bytes: u64 = own.iter().map(|&n| n as u64).sum();
            let ends = l.begins as u64 + bytes;
            sound(own.iter().all(|&n| n > 0) && bytes == l.bytes as u64 && ends <= all, "a line")?;
            // One that is cut in two would be there and not there.
            let split = here.len() as u64;
            sound(ends <= split || l.begins as u64 >= split, "a line")?;
            let most = l.packets as u64 * LONGEST as u64;
            sound(l.samples > 0 && l.lead as u64 + l.samples as u64 <= most, "a line's length")?;
        }
        let mut voices = Self { lines, lengths, here, rest };
        // The whole file was given.
        let end = voices.rest.as_ref().map(|(r, _)| r.end);
        if end.is_some_and(|end| end <= file.len() as u64) {
            let rest: Vec<u8> = list(&root, tag::REST, file)?;
            voices.add(&rest)?;
        }
        Ok(voices)
    }
    /// The bytes of the file that are still to come.
    pub fn rest(&self) -> Option<Range<u64>> {
        self.rest.as_ref().map(|(r, _)| r.clone())
    }
    /// They came.
    pub fn add(&mut self, bytes: &[u8]) -> Result<()> {
        let is = self.rest.as_ref().is_some_and(|(_, hash)| *hash == hash16(bytes));
        is.then_some(()).ok_or(Error::Hash("the other lines"))?;
        self.here.extend(bytes);
        self.rest = None;
        Ok(())
    }
    /// By the name that a page has for its recording. None: nobody has spoken it.
    pub fn find(&self, sound: &str) -> Option<&Line> {
        let at = self.lines.binary_search_by_key(&named(sound), |l| l.name);
        at.ok().map(|i| &self.lines[i])
    }
    /// Its packets. None: they aren't here yet.
    pub fn packets(&self, l: &Line) -> Option<impl Iterator<Item = &[u8]>> {
        let own = self.here.get(l.begins as usize..(l.begins + l.bytes) as usize)?;
        let lengths = &self.lengths[l.first_packet as usize..][..l.packets as usize];
        Some(lengths.iter().scan(own, |left, &n| {
            let (one, more) = left.split_at(n as usize);
            *left = more;
            Some(one)
        }))
    }
}

/// A line for [`write`].
pub struct Spoken {
    pub name: String,
    pub lead: u32,
    pub samples: u32,
    pub packets: Vec<Vec<u8>>,
}
/// `first`: what everybody says first. The order in `others` is the order in the file.
pub fn write(first: &[Spoken], others: &[Spoken]) -> Result<Vec<u8>> {
    let (mut lines, mut lengths, mut begins) = (Vec::new(), Vec::<u16>::new(), 0u32);
    let mut put = |all: &[Spoken]| -> Result<Vec<u8>> {
        let mut out = Vec::new();
        for s in all {
            let first_packet = lengths.len() as u32;
            for p in &s.packets {
                lengths.push(p.len().try_into().map_err(|_| Error::Bad("a packet's length"))?);
                out.extend(p);
            }
            let bytes = s.packets.iter().map(Vec::len).sum::<usize>() as u32;
            let packets = s.packets.len() as u32;
            let (lead, samples) = (s.lead, s.samples);
            let name = named(&s.name);
            lines.push(Line { name, first_packet, packets, begins, bytes, lead, samples, reserved: 0 });
            begins += bytes;
        }
        Ok(out)
    };
    let (front, rest) = (put(first)?, put(others)?);
    lines.sort_unstable_by_key(|l| l.name);
    let part = |tag, count: usize, bytes| Part { tag, count: count as u32, packed: false, bytes };
    let out = container(
        MAGIC,
        MAJOR,
        KNOWN,
        &[
            part(tag::LINE, lines.len(), bytemuck::cast_slice(&lines).to_vec()),
            part(tag::PLEN, lengths.len(), bytemuck::cast_slice(&lengths).to_vec()),
            part(tag::FRNT, front.len(), front),
            part(tag::REST, rest.len(), rest),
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
    fn heard(v: &Voices, name: &str) -> Option<Vec<Vec<u8>>> {
        Some(v.packets(v.find(name)?)?.map(<[u8]>::to_vec).collect())
    }
    fn file() -> Vec<u8> {
        let first = [says("good-day", &[b"abc", b"de"]), says("hello", &[b"f"])];
        write(&first, &[says("farewell", &[b"ghij", b"k", b"lm"])]).unwrap()
    }

    #[test]
    fn the_first_lines_are_there_before_the_others() {
        let file = file();
        let root = u32::from_le_bytes(std::array::from_fn(|i| file[12 + i])) as usize;
        let front = Voices::front(&file[..root]).unwrap() as usize;
        assert!(front < file.len());
        let mut v = Voices::read(&file[..front]).unwrap();
        assert_eq!(heard(&v, "good-day"), Some(vec![b"abc".to_vec(), b"de".to_vec()]));
        assert_eq!(heard(&v, "hello"), Some(vec![b"f".to_vec()]));
        // It is known, but not here, and that isn't the same as a line that nobody has spoken.
        assert!(v.find("farewell").is_some() && heard(&v, "farewell").is_none());
        assert!(v.find("nothing").is_none());
        let rest = v.rest().unwrap();
        v.add(&file[rest.start as usize..rest.end as usize]).unwrap();
        assert_eq!(heard(&v, "farewell"), Some(vec![b"ghij".to_vec(), b"k".to_vec(), b"lm".to_vec()]));
        assert_eq!(v, Voices::read(&file).unwrap());
    }
    #[test]
    fn a_broken_file_is_refused() {
        let good = file();
        for at in [20, 300, good.len() - 1] {
            let mut bad = good.clone();
            bad[at] ^= 1;
            assert!(Voices::read(&bad).is_err(), "{at}");
        }
        assert!(write(&[says("twice", &[b"a"]), says("twice", &[b"b"])], &[]).is_err());
        assert!(write(&[says("empty", &[b""])], &[]).is_err());
        assert!(write(&[says("too-long", &[])], &[]).is_err());
    }
    #[test]
    fn the_rest_must_be_the_rest() {
        let file = file();
        let front = Voices::front(&file).unwrap() as usize;
        let mut v = Voices::read(&file[..front]).unwrap();
        assert!(v.add(b"short").is_err());
        let mut bad = file[v.rest().unwrap().start as usize..].to_vec();
        bad[2] ^= 1;
        assert!(v.add(&bad).is_err());
        assert!(heard(&v, "farewell").is_none());
    }
}
