//! The start of a zone's file, opened. There are two kinds of files, and one world may hold both:
//!
//! - a **shard**: its pages lie in it as the renderer takes them, up to 16 in a segment;
//! - a **zone file** (`format::zone`): its groups lie in packs, and `format::zone::today` makes the same pages.
//!
//! Whoever has a [`Start`] needn't know which it is. All numbers of groups, pages and tiles are alike.

use bytemuck::{cast_slice, cast_slice_mut};
use format::zone::today::Today;
use format::zone::{FIRST_BLOCK, Front, SOLIDS, TILES, ZONE_MAJOR, part};
use format::{FAR_TIER, Root, Shard};

use crate::zone::Body;

pub struct Start {
    /// Everything but the pages, as `Shard::parse_front` reads it. Made up for a zone file.
    words: Vec<u32>,
    len: usize,
    /// Of a zone file: finds its packs.
    pub today: Option<Box<Today>>,
    /// The file's own, which the world file vouches for.
    pub hash: [u8; 32],
    /// Bytes of the whole file.
    pub size: u64,
}

fn is_zone_file(start: &[u8]) -> bool {
    start.get(8..10) == Some(&ZONE_MAJOR.to_le_bytes())
}

/// Bytes at an address that records can start at.
fn aligned(bytes: &[u8]) -> Vec<u32> {
    let mut words = vec![0u32; bytes.len().div_ceil(4)];
    cast_slice_mut(&mut words)[..bytes.len()].copy_from_slice(bytes);
    words
}

/// How a zone file begins: the coarse packs lie from `from` to `to`, and the finer ones from `end` on. All
/// else before `end` are tables.
struct Coarse {
    from: usize,
    to: usize,
    end: usize,
}

impl Coarse {
    fn of(root: &[u8]) -> Result<Coarse, format::Error> {
        let words = aligned(&root[..root.len().min(FIRST_BLOCK)]);
        let front = Front::parse(cast_slice(&words))?;
        let data = front.parts.iter().filter(|p| p.tag == part::DATA);
        let is_coarse = |step: u8| step != TILES && step != SOLIDS && step > FAR_TIER;
        let whole = front.head.file_len.get();
        let (mut from, mut to, mut end) = (whole, 0, whole);
        for p in data {
            let at = p.offset.get();
            if is_coarse(p.step) {
                (from, to) = (from.min(at), to.max(at + p.stored as u64));
            } else {
                end = end.min(at);
            }
        }
        if to == 0 || to > end {
            // None, or not where the cook puts them: then nothing is cut out.
            (from, to) = (end, end);
        }
        let [from, to, end] = [from, to, end].map(|v| v as usize);
        Ok(Coarse { from, to, end })
    }
}

/// How many bytes hold everything but the pages. A zone file has its coarse look in there too. None if more
/// has to be there to know.
pub fn front_len(start: &[u8]) -> Result<Option<usize>, format::Error> {
    if start.len() < 16 {
        return Ok(None);
    }
    if is_zone_file(start) {
        let root = u32::from_le_bytes([start[12], start[13], start[14], start[15]]) as usize;
        if root > FIRST_BLOCK {
            return Err(format::Error::Bad("root length"));
        }
        return start
            .get(..root)
            .map(|r| Coarse::of(r).map(|c| c.end))
            .transpose();
    }
    let root = start.get(..Root::len_from_prefix(start)?);
    let len = |root| Root::parse(cast_slice(&aligned(root))).map(|r| r.front_len() as usize);
    root.map(len).transpose()
}

/// The front as it goes on disk: without the coarse look, whose packs lie there as pieces like all others.
pub fn cut(front: &[u8]) -> Vec<u8> {
    match Coarse::of(front) {
        Ok(c) if is_zone_file(front) => [&front[..c.from], &front[c.to..]].concat(),
        _ => front.to_vec(),
    }
}

/// What `cut` left, with zeros where something is missing.
pub fn mended(cut: Vec<u8>) -> Vec<u8> {
    match Coarse::of(&cut) {
        Ok(c) if is_zone_file(&cut) && c.from <= cut.len() => {
            let mut all = cut[..c.from].to_vec();
            all.resize(c.to, 0);
            all.extend_from_slice(&cut[c.from..]);
            all
        }
        _ => cut,
    }
}

impl Start {
    /// Opens the start of a file. `body` needn't have more of it than `front_len` says.
    pub fn read(body: &dyn Body) -> Result<Start, String> {
        let bad = |e: format::Error| e.to_string();
        let mut root = vec![0; (body.size() as usize).min(16)];
        body.read(0, &mut root)?;
        if is_zone_file(&root) {
            let mut read = |at, out: &mut [u8]| body.read(at, out);
            let (words, today) = Today::open(&mut read, body.size()).map_err(|e| e.to_string())?;
            return Ok(Start {
                len: words.len() * 4,
                words,
                hash: today.head.root_hash,
                size: today.head.file_len.get(),
                today: Some(Box::new(today)),
            });
        }
        root.resize(Root::len_from_prefix(&root).map_err(bad)?, 0);
        body.read(0, &mut root)?;
        let len = front_len(&root)
            .map_err(bad)?
            .ok_or("the file is too short")?;
        let mut words = vec![0u32; len.div_ceil(4)];
        body.read(0, &mut cast_slice_mut(&mut words)[..len])?;
        let mut start = Start {
            words,
            len,
            today: None,
            hash: [0; 32],
            size: 0,
        };
        let head = *start.shard()?.root.header;
        (start.hash, start.size) = (head.root_hash, head.file_len.get());
        Ok(start)
    }

    /// The same for a front in memory, of a file that isn't here as a whole.
    pub fn of(front: &[u8]) -> Result<Start, String> {
        struct Beginning<'a>(&'a [u8]);
        impl Body for Beginning<'_> {
            /// What the file itself says. Both kinds say it there.
            fn size(&self) -> u64 {
                let at = std::mem::offset_of!(format::Header, file_len);
                let size = self.0.get(at..at + 8).and_then(|b| b.try_into().ok());
                size.map_or(0, u64::from_le_bytes)
            }
            fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
                let from = self.0.get(at as usize..).and_then(|b| b.get(..out.len()));
                out.copy_from_slice(from.ok_or("the front ends too early")?);
                Ok(())
            }
        }
        Start::read(&Beginning(front))
    }

    /// The front, for a shard just as it lies in the file.
    pub fn bytes(&self) -> &[u8] {
        &cast_slice(&self.words)[..self.len]
    }

    pub fn shard(&self) -> Result<Shard<'_>, String> {
        Shard::parse_front(self.bytes()).map_err(|e| e.to_string())
    }

    /// What the front takes of this worker's memory.
    pub fn len(&self) -> usize {
        self.len
    }

    /// The words of the front, how many bytes of them count, and what finds the packs.
    pub fn into_parts(self) -> (Vec<u32>, usize, Option<Box<Today>>) {
        (self.words, self.len, self.today)
    }
}
