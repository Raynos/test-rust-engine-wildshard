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

/// Groups of this step and coarser are a zone's coarse look: an error of some 2 m and more. Step 6 was in it until
/// 2026-12-23, and had 14.5 of the 21.8 MB that nine zones brought before the first picture.
pub const COARSE: u8 = 7;

fn is_zone_file(start: &[u8]) -> bool {
    start.get(8..10) == Some(&ZONE_MAJOR.to_le_bytes())
}

/// The page looks for "has changed since this world was made": then it loads itself anew, once for each world.
pub fn changed(url: &str) -> String {
    format!("{url} has changed since this world was made: cook the world again")
}

/// What stopped a file from being opened. One of a newer release, by its number or by the program that made its tables,
/// counts as one that has changed: this page can't read it, and the page that can is online by then.
pub fn or_changed(url: &str, why: String) -> String {
    match why.ends_with(" not supported") || why.contains(crate::links::WANTED) {
        true => format!("{url} has changed since this world was made, by a newer version ({why})"),
        false => why,
    }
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
    pub hole: std::ops::Range<usize>,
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

    /// It was opened without its fields of plants, which the file has.
    pub fn lacks_plants(&self) -> bool {
        self.today.as_ref().is_some_and(|t| t.lacks_plants)
    }

    pub fn shard(&self) -> Result<Shard<'_>, String> {
        Shard::parse_front(self.bytes()).map_err(|e| e.to_string())
    }

    /// The words of the front, how many bytes of them count, and what finds the packs.
    pub fn into_parts(self) -> (Vec<u32>, usize, Option<Box<Today>>) {
        (self.words, self.len, self.today)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_of_a_newer_release_counts_as_changed() {
        let url = "./data/village.wshard";
        // A number that no reader knows yet, on a whole front.
        let mut start = vec![0u8; 64 << 10];
        start[..8].copy_from_slice(&format::MAGIC);
        start[8..10].copy_from_slice(&9u16.to_le_bytes());
        let why = front_len(&start).unwrap_err().to_string();
        assert!(way(&start).unwrap().is_none() && Start::of(&start).is_err());
        let said = or_changed(url, why);
        // What web/loading.js looks for.
        assert!(said.contains("has changed since this world was made, by a newer version"), "{said}");
        let tables = format!("the tables of {url}: {}", crate::links::WANTED);
        assert!(or_changed(url, tables).contains("by a newer version"));
        let broke = "./data/village.wshard ends too early".to_string();
        assert_eq!(or_changed(url, broke.clone()), broke);
    }
}
