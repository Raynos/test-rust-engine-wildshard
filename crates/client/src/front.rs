//! The start of a zone's file, opened. There are two kinds of files, and one world may hold both:
//!
//! - a **shard**: its pages lie in it as the renderer takes them, up to 16 in a segment;
//! - a **zone file** (`format::zone`): its groups lie in packs, and `format::zone::today` makes the same pages.
//!
//! Whoever has a [`Start`] needn't know which it is. All numbers of groups, pages and tiles are alike.

use std::ops::Range;
use std::sync::Arc;

use bytemuck::{cast_slice, cast_slice_mut};
use format::zone::today::Today;
use format::zone::{FIRST_BLOCK, Front, SOLIDS, TILES, ZONE_MAJOR, part};
use format::{FAR_TIER, Root, Shard};

use crate::zone::Body;

/// Fills a list with the bytes from one on, of something that has them.
type Part<'a> = dyn Fn(usize, &mut [u8]) -> Result<(), String> + 'a;

pub struct Start {
    /// Everything but the pages, as `Shard::parse_front` reads it. Made up for a zone file, and then its table of pages may be missing.
    words: Arc<Vec<u32>>,
    len: usize,
    /// Of a zone file: finds its packs.
    pub today: Option<Box<Today>>,
    /// The file's own, which the world file vouches for.
    pub hash: [u8; 32],
    /// Bytes of the whole file.
    pub size: u64,
}

/// Groups of this step and coarser are a zone's coarse look: an error of some 2 m and more. Step 6 was in it until
/// 2026-12-23, and had 14.5 of the 21.8 MB that nine zones brought before the first picture.
pub const COARSE: u8 = 7;

fn is_zone_file(start: &[u8]) -> bool {
    start.get(8..10) == Some(&ZONE_MAJOR.to_le_bytes())
}

/// Bytes at an address that records can start at.
pub(crate) fn aligned(bytes: &[u8]) -> Vec<u32> {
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
    /// Where the fields of plants begin, if nothing but them lies between there and `end`.
    plants: Option<usize>,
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
        let before = front.parts.iter().filter(|p| p.offset.get() < end);
        let last = before.max_by_key(|p| p.offset.get());
        let plants = last.filter(|p| p.tag == part::FELD);
        let plants = plants.map(|p| p.offset.get() as usize);
        let [from, to, end] = [from, to, end].map(|v| v as usize);
        Ok(Coarse {
            from,
            to,
            end,
            plants: plants.filter(|&p| p >= to),
        })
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

/// Which bytes of a zone file's start hold packs of far groups, and where its front ends.
pub struct Way {
    pub hole: Range<usize>,
    pub end: usize,
    /// Its fields of plants begin here and reach to `end`, if it has any.
    pub plants: Option<usize>,
}

/// None if more has to be there to know, or if it is no zone file.
pub fn way(start: &[u8]) -> Result<Option<Way>, format::Error> {
    if !is_zone_file(start) || front_len(start)?.is_none() {
        return Ok(None);
    }
    let Coarse {
        from,
        to,
        end,
        plants,
    } = Coarse::of(start)?;
    Ok(Some(Way {
        hole: from..to,
        end,
        plants,
    }))
}

/// The front as it goes on disk: without the coarse look, whose packs lie there as pieces like all others.
pub fn cut(front: &[u8]) -> Vec<u8> {
    match Coarse::of(front) {
        Ok(c) if is_zone_file(front) => [&front[..c.from], &front[c.to..]].concat(),
        _ => front.to_vec(),
    }
}

/// The tables in the front of a file. `today` is what came with a made-up one.
pub(crate) fn shard_of<'a>(front: &'a [u8], today: Option<&Today>) -> Result<Shard<'a>, String> {
    let is_paged = today.is_none_or(Today::is_paged);
    let shard = if is_paged { Shard::parse_front(front) } else { Shard::parse_unpaged(front) };
    shard.map_err(|e| e.to_string())
}

impl Start {
    /// Opens the start of a file. `body` needn't have more of it than `front_len` says.
    pub fn read(body: &dyn Body) -> Result<Start, String> {
        Start::read_as(body, true)
    }

    /// `paged`: the made-up front of a zone file gets its table of pages. It takes that to work out the zone's tables, and not to
    /// open a zone that has them.
    fn read_as(body: &dyn Body, paged: bool) -> Result<Start, String> {
        let bad = |e: format::Error| e.to_string();
        let mut root = vec![0; (body.size() as usize).min(16)];
        body.read(0, &mut root)?;
        if is_zone_file(&root) {
            let mut read = |at, out: &mut [u8]| body.read(at, out);
            let opened = match paged {
                true => Today::open(&mut read, body.size()),
                false => Today::open_unpaged(&mut read, body.size()),
            };
            let (words, today) = opened.map_err(|e| e.to_string())?;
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
            words: words.into(),
            len,
            today: None,
            hash: [0; 32],
            size: 0,
        };
        let head = *start.shard()?.root.header;
        (start.hash, start.size) = (head.root_hash, head.file_len.get());
        Ok(start)
    }

    /// The same for a front in memory, of a file that isn't here as a whole. Of a zone file it takes less room than `read`.
    pub fn of(front: &[u8]) -> Result<Start, String> {
        let part = |at: usize, out: &mut [u8]| {
            out.copy_from_slice(&front[at..at + out.len()]);
            Ok(())
        };
        Start::with(front.len(), &part, 0..0)
    }

    /// The same for what `cut` leaves of one.
    pub fn of_cut(cut: &dyn Body) -> Result<Start, String> {
        let len = cut.size() as usize;
        let mut root = vec![0; len.min(FIRST_BLOCK)];
        cut.read(0, &mut root)?;
        let way = way(&root).map_err(|e| e.to_string())?;
        let hole = way.map(|w| w.hole).filter(|h| h.start <= len);
        Start::with(len, &|at, out| cut.read(at as u64, out), hole.unwrap_or(0..0))
    }

    fn with(len: usize, part: &Part<'_>, hole: Range<usize>) -> Result<Start, String> {
        struct Beginning<'a> {
            len: usize,
            part: &'a Part<'a>,
            /// These aren't among them, and are read as zeros. Nobody looks at them to open a file.
            hole: Range<usize>,
        }
        impl Body for Beginning<'_> {
            /// What the file itself says. Both kinds say it there.
            fn size(&self) -> u64 {
                let at = std::mem::offset_of!(format::Header, file_len);
                let mut size = [0; 8];
                match at + 8 <= self.len && (self.part)(at, &mut size).is_ok() {
                    true => u64::from_le_bytes(size),
                    false => 0,
                }
            }
            fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
                let (at, hole) = (at as usize, &self.hole);
                let all = self.len + hole.len();
                let end = at.checked_add(out.len()).filter(|&end| end <= all);
                let end = end.ok_or("the front ends too early")?;
                // Whoever reads the start of the file reads some of the hole too, where it lies near.
                out.fill(0);
                for (from, to, moved) in [(0, hole.start, 0), (hole.end, all, hole.len())] {
                    let (from, to) = (from.max(at), to.min(end));
                    if from < to {
                        (self.part)(from - moved, &mut out[from - at..to - at])?;
                    }
                }
                Ok(())
            }
        }
        Start::read_as(&Beginning { len, part, hole }, false)
    }

    /// The front, for a shard just as it lies in the file.
    pub fn bytes(&self) -> &[u8] {
        &cast_slice(&self.words)[..self.len]
    }

    /// It was opened without its fields of plants, which the file has.
    pub fn lacks_plants(&self) -> bool {
        self.today.as_ref().is_some_and(|t| t.lacks_plants)
    }

    pub fn shard(&self) -> Result<Shard<'_>, String> {
        shard_of(self.bytes(), self.today.as_deref())
    }

    pub fn groups(&self) -> Result<u32, String> {
        match &self.today {
            Some(today) => Ok(today.group_count()),
            None => Ok(self.shard()?.tables.groups.len() as u32),
        }
    }

    /// The words of the front, how many bytes of them count, and what finds the packs.
    pub fn into_parts(self) -> (Arc<Vec<u32>>, usize, Option<Box<Today>>) {
        (self.words, self.len, self.today)
    }
}
