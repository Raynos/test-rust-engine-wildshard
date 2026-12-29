//! What the streamer must know of a zone before it asks for anything: how its groups hang
//! together, which textures they wear and what they cost to draw.
//!
//! Working that out means unpacking the whole file, which takes seconds. So the `tables` program
//! writes it into a file of its own, `name.tables` beside `name.wshard`, and the page only does
//! the work where that file is missing or belongs to another shard or program. It takes the pages one
//! piece after another then, as they come.

use std::io::{BufRead, Read};
use std::ops::Range;

use bytemuck::{Pod, cast_slice, cast_slice_mut};
use format::codec::Decoder;
use format::zone::today::Today;
use format::{NONE, PAGE_SIZE, Shard};
use ruzstd::decoding::StreamingDecoder;
use stream::meta::MAX_TEX;
use stream::runs::{self, Run};
use stream::{ChildRef, costs, real};

use crate::breath::breathe;
use crate::front::Start;
use crate::pieces::ZSTD;
use crate::slim::{Numbers, Textures};
use crate::zone::{Body, MOST_KIDS};

/// `WSTABLE1`, and then the fingerprint of the code that works these tables out: see `build.rs`.
/// Whoever steers the streamer doesn't change it.
const MAGIC: [u8; 8] = *b"WSTABLE1";
/// No list is longer. A damaged file could say that it is, and then the worker would be out of memory.
const MOST_BYTES: usize = 64 << 20;

/// Stands in the page's program as it is, so that `tables check` can look for it there.
pub const WANTED: &str = concat!(
    "this page takes tables made by ",
    env!("TABLES_MADE_BY"),
    "."
);

fn made_by() -> u64 {
    env!("TABLES_MADE_BY").parse().unwrap_or(0)
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Links {
    /// The group on top of all, as `kid_from` reads it.
    pub top: [u32; 8],
    pub far_pages: u32,
    /// The first tile of each mip of the picture of its ground, or `NONE`s.
    pub picture: [u32; 3],
    /// By group number: what is said of it wherever it is somebody's finer group. As `top` for the one on top.
    said: Vec<[u32; 8]>,
    /// By group number, and one more: where its finer groups begin in `kids`, which has their numbers.
    first_kid: Vec<u32>,
    kids: Numbers,
    /// The same for texture blocks, in runs.
    first_tex: Vec<u32>,
    tex: Textures,
    /// Plants that wait for texture tiles: see `RealZone::field_blocks`.
    pub field_blocks: Vec<[u32; 2]>,
    /// `Costs` as plain words. An open zone has none: see [`Rest`].
    pub costs: Vec<u32>,
    /// `ModelRow::dark` of each model and then of each field, or nothing. The pages don't know it: only the
    /// `tables` program is told, in `name.shade`.
    pub dark: Vec<u32>,
}

/// The end of a zone's tables: [`Links::costs`] and [`Links::dark`]. The costs are two thirds of them all, and only go through a
/// loader to whoever steers the streamer. So they come once all else of the zone is open and its front is gone.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Rest {
    pub costs: Vec<u32>,
    pub dark: Vec<u32>,
}

/// Tables that are read as far as their [`Rest`].
pub struct Later<'a>(Box<dyn Read + 'a>);

impl Later<'_> {
    /// None if they end too early or too late.
    pub fn end(mut self) -> Option<Rest> {
        let from = &mut *self.0;
        let rest = Rest { costs: take(from)?, dark: take(from)? };
        from.read(&mut [0]).is_ok_and(|n| n == 0).then_some(rest)
    }
}

/// `Links` in the making.
pub struct Making {
    decoder: Decoder,
    room: Vec<u32>,
    real: real::Making,
    costs: costs::Making,
}

impl Making {
    pub fn new(shard: &Shard) -> Making {
        Making {
            decoder: Decoder::new(),
            room: Vec::new(),
            real: real::Making::new(shard),
            costs: costs::Making::new(shard),
        }
    }

    /// Takes the pages of a segment, as they stand in the file. They have to come in order.
    pub fn add(&mut self, shard: &Shard, number: usize, stored: &[u8]) -> Result<(), String> {
        let s = shard.tables.segments.get(number as u32);
        let s = s.ok_or("no such segment")?;
        let len = s.raw as usize;
        self.room.resize(self.room.len().max(len.div_ceil(4)), 0);
        let raw = &mut cast_slice_mut::<u32, u8>(&mut self.room)[..len];
        let done = self.decoder.decode(s, stored, raw);
        done.map_err(|e| e.to_string())?;
        self.real.add(shard, s, raw)?;
        self.costs.add(shard, s, raw)?;
        breathe();
        Ok(())
    }

    /// The same for the pages of a zone file, which has no segments: they are made from its packs.
    fn add_made(
        &mut self,
        shard: &Shard,
        number: usize,
        today: &mut Today,
        body: &dyn Body,
    ) -> Result<(), String> {
        let s = shard.tables.segments.get(number as u32);
        let mut s = *s.ok_or("no such segment")?;
        s.raw = s.page_count as u32 * PAGE_SIZE as u32;
        self.room.resize(s.raw as usize / 4, 0);
        let pages = self.room.as_chunks_mut::<{ PAGE_SIZE / 4 }>().0;
        for (page, to) in (s.first_page..).zip(pages) {
            let made = today.page(page, &mut |at, out| body.read(at, out), to);
            made.map_err(|e| format!("page {page}: {e}"))?;
            breathe();
        }
        let raw = cast_slice(&self.room);
        self.real.add(shard, &s, raw)?;
        self.costs.add(shard, &s, raw)
    }

    /// Once it has all segments of pages.
    pub fn end(self, shard: &Shard) -> Result<Links, String> {
        let real = self.real.end(shard)?;
        breathe();
        let mut l = Links {
            top: kid_words(&real.info.top),
            far_pages: real.info.far_pages as u32,
            picture: real.picture.unwrap_or([NONE; 3]),
            field_blocks: real.field_blocks.clone(),
            costs: self.costs.end().to_words(),
            ..Links::default()
        };
        breathe();
        let groups = shard.tables.groups.len();
        l.said = vec![[0; 8]; groups];
        *l.said.get_mut(real.info.top.group as usize).ok_or("no such group on top")? = l.top;
        l.kids = Numbers::below(groups as u32, 0);
        let mut tex: Vec<Run> = Vec::new();
        for g in 0..groups as u32 {
            l.first_kid.push(l.kids.len() as u32);
            for k in real.kids(g) {
                let (said, words) = (&mut l.said[k.group as usize], kid_words(k));
                if *said != [0; 8] && *said != words {
                    return Err(format!("two groups say different things of group {}", k.group));
                }
                *said = words;
                l.kids.push(k.group).ok_or("no such finer group")?;
            }
            l.first_tex.push(tex.len() as u32);
            for t in real.tex(g) {
                runs::add(&mut tex, l.first_tex[g as usize] as usize, t);
            }
        }
        l.first_kid.push(l.kids.len() as u32);
        l.first_tex.push(tex.len() as u32);
        tex.iter().try_for_each(|r| l.tex.push(r)).ok_or("too many sorts of texture blocks")?;
        Ok(l)
    }
}

impl Links {
    /// Works it all out for a file that is here as a whole.
    pub fn of(start: &mut Start, body: &dyn Body) -> Result<Links, String> {
        let mut today = start.today.take();
        let shard = start.shard()?;
        let mut making = Making::new(&shard);
        let mut stored = Vec::new();
        for (i, s) in shard.tables.segments.iter().enumerate() {
            if let Some(today) = &mut today {
                making.add_made(&shard, i, today, body)?;
                continue;
            }
            stored.resize(s.stored as usize, 0);
            body.read(s.offset.get(), &mut stored)?;
            making.add(&shard, i, &stored)?;
        }
        let links = making.end(&shard);
        start.today = today;
        links
    }

    /// The first thing that isn't the same in both, for tests.
    #[cfg(test)]
    pub fn differs_from(&self, other: &Links) -> Option<String> {
        fn first<T: PartialEq + std::fmt::Debug>(what: &str, a: &[T], b: &[T]) -> Option<String> {
            let at = a.iter().zip(b).position(|(a, b)| a != b);
            let at = at.or((a.len() != b.len()).then_some(a.len().min(b.len())))?;
            let all = a.iter().zip(b).filter(|(a, b)| a != b).count();
            let (na, nb) = (a.len(), b.len());
            Some(format!(
                "{what}: {all} of {na} and {nb}, first {at}: {:?} {:?}",
                a.get(at),
                b.get(at)
            ))
        }
        let (a, b) = (self, other);
        let parts = [
            first("top", &a.top, &b.top),
            first("far pages", &[a.far_pages], &[b.far_pages]),
            first("picture", &a.picture, &b.picture),
            first("said", &a.said, &b.said),
            first("first_kid", &a.first_kid, &b.first_kid),
            first("kids", &a.kids.to_vec(), &b.kids.to_vec()),
            first("first_tex", &a.first_tex, &b.first_tex),
            first("tex", &a.tex.to_vec(), &b.tex.to_vec()),
            first("field_blocks", &a.field_blocks, &b.field_blocks),
            first("costs", &a.costs, &b.costs),
            first("dark", &a.dark, &b.dark),
        ];
        let parts: Vec<String> = parts.into_iter().flatten().collect();
        (!parts.is_empty()).then(|| parts.join("; "))
    }

    /// The tables of a file, if they are its own and made for this program. They may be packed.
    pub fn for_start(tables: impl BufRead, start: &Start) -> Result<Links, String> {
        Links::from_bytes(tables, &start.hash, start.groups()?).ok_or(WANTED.into())
    }

    /// The same without their [`Rest`], which comes from what else it returns.
    pub fn begin<'a>(tables: impl BufRead + 'a, root: &[u8; 32], groups: u32) -> Result<(Links, Later<'a>), String> {
        Links::first_of(tables, root, groups).ok_or(WANTED.into())
    }

    /// Hands over the end of tables that were read as a whole.
    pub fn take_rest(&mut self) -> Rest {
        Rest { costs: std::mem::take(&mut self.costs), dark: std::mem::take(&mut self.dark) }
    }

    /// Finer groups, in the order of the bits in `DrawEntry::hidden`.
    pub fn kids(&self, group: u32) -> impl ExactSizeIterator<Item = &[u32; 8]> {
        range(&self.first_kid, group).map(|i| self.said(self.kids.get(i)))
    }

    /// What is said of a group, as `kid_from` reads it.
    pub fn said(&self, group: u32) -> &[u32; 8] {
        &self.said[group as usize]
    }

    /// `TexRef` as plain words.
    pub fn tex(&self, group: u32) -> impl Iterator<Item = [u32; 3]> {
        let runs = range(&self.first_tex, group).map(|i| self.tex.get(i));
        let all = runs.flat_map(|r| r.blocks());
        all.map(|t| [t.block, t.reach.to_bits(), t.tiles])
    }

    /// How many bytes it takes in memory.
    pub fn bytes(&self) -> usize {
        let firsts = size_of_val(&self.first_kid[..]) + size_of_val(&self.first_tex[..]);
        let lists = size_of_val(&self.said[..]) + self.kids.bytes() + self.tex.bytes();
        firsts + lists + size_of_val(&self.field_blocks[..]) + (self.costs.len() + self.dark.len()) * 4
    }

    /// Every group that is somebody's finer one.
    pub fn all_kids(&self) -> impl Iterator<Item = ChildRef> {
        (0..self.kids.len()).map(|i| kid_from(self.said(self.kids.get(i))))
    }

    /// `root` is the shard's root hash, which leads to every other checksum in it.
    pub fn to_bytes(&self, root: &[u8; 32]) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend(MAGIC);
        out.extend(made_by().to_le_bytes());
        out.extend(root);
        let mut head = self.top.to_vec();
        head.push(self.far_pages);
        head.extend(self.picture);
        let mut put = |bytes: &[u8]| {
            out.extend((bytes.len() as u32).to_le_bytes());
            out.extend(bytes);
        };
        put(cast_slice(&head));
        put(cast_slice(&self.said));
        put(cast_slice(&self.first_kid));
        put(cast_slice(&self.kids.to_vec()));
        put(cast_slice(&self.first_tex));
        put(cast_slice(&self.tex.to_vec()));
        put(cast_slice(&self.field_blocks));
        put(cast_slice(&self.costs));
        put(cast_slice(&self.dark));
        out
    }

    /// Reads what `to_bytes` wrote for this shard and this program. None if it is anything else.
    pub fn from_bytes(bytes: impl BufRead, root: &[u8; 32], groups: u32) -> Option<Links> {
        let (mut links, later) = Links::first_of(bytes, root, groups)?;
        Rest { costs: links.costs, dark: links.dark } = later.end()?;
        Some(links)
    }

    fn first_of<'a>(mut bytes: impl BufRead + 'a, root: &[u8; 32], groups: u32) -> Option<(Links, Later<'a>)> {
        let mut from: Box<dyn Read + 'a> = match bytes.fill_buf().ok()?.starts_with(&ZSTD) {
            true => Box::new(StreamingDecoder::new(bytes).ok()?),
            false => Box::new(bytes),
        };
        let links = Links::read(&mut *from, root, groups)?;
        Some((links, Later(from)))
    }

    /// List by list, so that nothing stands in memory twice. All but the [`Rest`].
    fn read(b: &mut dyn Read, root: &[u8; 32], groups: u32) -> Option<Links> {
        let mut head = [0; 48];
        b.read_exact(&mut head).ok()?;
        if head[..] != [&MAGIC[..], &made_by().to_le_bytes(), root].concat() {
            return None;
        }
        let head: [u32; 12] = take::<u32>(b)?.try_into().ok()?;
        let l = Links {
            top: head[..8].try_into().ok()?,
            far_pages: head[8],
            picture: head[9..].try_into().ok()?,
            said: take(b)?,
            first_kid: take(b)?,
            kids: each(b, |many| Numbers::below(groups, many), |kids, k| kids.push(*k))?,
            first_tex: take(b)?,
            tex: each(b, Textures::with_room, |tex, r| tex.push(r))?,
            field_blocks: take(b)?,
            ..Links::default()
        };
        let fits = |first: &[u32], len: usize, most: usize| {
            first.len() == groups as usize + 1
                && first[0] == 0
                && first[groups as usize] as usize == len
                && first
                    .windows(2)
                    .all(|w| w[0] <= w[1] && (w[1] - w[0]) as usize <= most)
        };
        (fits(&l.first_kid, l.kids.len(), MOST_KIDS)
            && fits(&l.first_tex, l.tex.len(), MAX_TEX)
            && (0..groups).all(|g| range(&l.first_tex, g).map(|i| l.tex.get(i).len()).sum::<usize>() <= MAX_TEX)
            && l.said.len() == groups as usize
            && l.top[3] < groups
            && (0..l.kids.len()).map(|i| l.kids.get(i)).all(|k| k < groups && l.said(k)[3] == k))
        .then_some(l)
    }
}

/// `ChildRef` as plain words, because it has to travel between workers.
pub(crate) fn kid_words(k: &ChildRef) -> [u32; 8] {
    let b = k.bounds.map(|v| v as u16 as u32);
    [
        b[0] | b[1] << 16,
        b[2] | b[3] << 16,
        b[4] | b[5] << 16,
        k.group,
        k.first_page,
        k.error.to_bits(),
        k.tris as u32 | (k.pages as u32) << 16 | (k.parents as u32) << 24,
        u32::from_le_bytes([k.coarse, k.space, k.shader, k.tier]),
    ]
}

pub fn kid_from(w: &[u32; 8]) -> ChildRef {
    let [coarse, space, shader, tier] = w[7].to_le_bytes();
    ChildRef {
        bounds: std::array::from_fn(|i| (w[i / 2] >> (16 * (i % 2))) as u16 as i16),
        group: w[3],
        first_page: w[4],
        error: f32::from_bits(w[5]),
        tris: w[6] as u16,
        pages: (w[6] >> 16) as u8,
        parents: (w[6] >> 24) as u8,
        coarse,
        space,
        shader,
        tier,
    }
}

/// Where in a list the part of a group lies.
fn range(first: &[u32], group: u32) -> Range<usize> {
    first[group as usize] as usize..first[group as usize + 1] as usize
}

/// How many `T` a list has that begins here.
fn length<T>(from: &mut dyn Read) -> Option<usize> {
    let mut len = [0; 4];
    from.read_exact(&mut len).ok()?;
    let len = u32::from_le_bytes(len) as usize;
    (len.is_multiple_of(size_of::<T>()) && len <= MOST_BYTES).then_some(len / size_of::<T>())
}

fn take<T: Pod>(from: &mut dyn Read) -> Option<Vec<T>> {
    let mut list = vec![T::zeroed(); length::<T>(from)?];
    from.read_exact(cast_slice_mut(&mut list)).ok()?;
    breathe();
    Some(list)
}

/// The same for a list that is kept in another form: it never stands here as a whole. `begin` gets to know how long it is.
fn each<T: Pod, L>(from: &mut dyn Read, begin: impl FnOnce(usize) -> L, add: impl Fn(&mut L, &T) -> Option<()>) -> Option<L> {
    let mut left = length::<T>(from)?;
    let mut list = begin(left);
    let mut some = vec![T::zeroed(); left.min(4_096)];
    while left > 0 {
        let n = left.min(some.len());
        from.read_exact(cast_slice_mut(&mut some[..n])).ok()?;
        some[..n].iter().try_for_each(|t| add(&mut list, t))?;
        left -= n;
    }
    breathe();
    Some(list)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tables_are_read_in_two_parts() {
        let block = |block: u32, tiles: u32| -> Run { bytemuck::cast([block, 1.5f32.to_bits(), tiles, tiles & 0xffff]) };
        let mut tex = Textures::default();
        [block(3, 16), block(40, 2 << 16 | 1), block(99, 16)].iter().try_for_each(|r| tex.push(r)).unwrap();
        let mut kids = Numbers::below(3, 0);
        [1, 2, 2].iter().try_for_each(|&k| kids.push(k)).unwrap();
        let said = |group| [0, 0, 0, group, 5, 0, 0, 0];
        let mut whole = Links {
            top: said(0),
            far_pages: 2,
            picture: [NONE; 3],
            said: (0..3).map(said).collect(),
            first_kid: vec![0, 2, 3, 3],
            kids,
            first_tex: vec![0, 1, 3, 3],
            tex,
            field_blocks: vec![[1, 2]],
            costs: (0..20_000).collect(),
            dark: vec![7, 0],
        };
        let root = [9; 32];
        let bytes = whole.to_bytes(&root);
        let packed = ruzstd::encoding::compress_to_vec(&bytes[..], ruzstd::encoding::CompressionLevel::Fastest);
        assert_eq!(Links::from_bytes(&bytes[..], &root, 3).unwrap().differs_from(&whole), None);
        let rest = whole.take_rest();
        assert_eq!((rest.costs.len(), &rest.dark[..]), (20_000, &[7, 0][..]));
        for bytes in [&bytes, &packed] {
            let (links, later) = Links::begin(&bytes[..], &root, 3).unwrap();
            assert_eq!(links.differs_from(&whole), None);
            assert_eq!(later.end().as_ref(), Some(&rest));
        }
        // Their beginning may be good and the end isn't there, or there is more than there should be.
        let short = Links::begin(&bytes[..bytes.len() - 4], &root, 3).unwrap();
        assert_eq!(short.1.end(), None);
        let long = [&bytes[..], &[0]].concat();
        assert_eq!(Links::begin(&long[..], &root, 3).unwrap().1.end(), None);
        assert!(Links::from_bytes(&long[..], &root, 3).is_none());
        assert!(Links::begin(&bytes[..], &[8; 32], 3).is_err() && Links::begin(&bytes[..], &root, 4).is_err());
        assert_eq!(links_of(&whole), [vec![1, 2], vec![2], vec![]]);
    }

    fn links_of(links: &Links) -> [Vec<u32>; 3] {
        [0, 1, 2].map(|g| links.kids(g).map(|k| k[3]).collect())
    }
}
