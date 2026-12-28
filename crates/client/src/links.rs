//! What the streamer must know of a zone before it asks for anything: how its groups hang
//! together, which textures they wear and what they cost to draw.
//!
//! Working that out means unpacking the whole file, which takes seconds. So the `tables` program
//! writes it into a file of its own, `name.tables` beside `name.wshard`, and the page only does
//! the work where that file is missing or belongs to another shard or program. It takes the pages one
//! piece after another then, as they come.

use std::io::{BufRead, Read};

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
    kids: Vec<u32>,
    /// The same for texture blocks, in runs.
    first_tex: Vec<u32>,
    tex: Vec<Run>,
    /// Plants that wait for texture tiles: see `RealZone::field_blocks`.
    pub field_blocks: Vec<[u32; 2]>,
    /// `Costs` as plain words.
    pub costs: Vec<u32>,
    /// `ModelRow::dark` of each model and then of each field, or nothing. The pages don't know it: only the
    /// `tables` program is told, in `name.shade`.
    pub dark: Vec<u32>,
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
        for g in 0..groups as u32 {
            l.first_kid.push(l.kids.len() as u32);
            for k in real.kids(g) {
                let (said, words) = (&mut l.said[k.group as usize], kid_words(k));
                if *said != [0; 8] && *said != words {
                    return Err(format!("two groups say different things of group {}", k.group));
                }
                *said = words;
                l.kids.push(k.group);
            }
            l.first_tex.push(l.tex.len() as u32);
            for t in real.tex(g) {
                runs::add(&mut l.tex, l.first_tex[g as usize] as usize, t);
            }
        }
        l.first_kid.push(l.kids.len() as u32);
        l.first_tex.push(l.tex.len() as u32);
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
            first("kids", &a.kids, &b.kids),
            first("first_tex", &a.first_tex, &b.first_tex),
            first("tex", &a.tex, &b.tex),
            first("field_blocks", &a.field_blocks, &b.field_blocks),
            first("costs", &a.costs, &b.costs),
            first("dark", &a.dark, &b.dark),
        ];
        let parts: Vec<String> = parts.into_iter().flatten().collect();
        (!parts.is_empty()).then(|| parts.join("; "))
    }

    /// The tables of a file, if they are its own and made for this program. They may be packed.
    pub fn for_start(tables: impl BufRead, start: &Start) -> Result<Links, String> {
        let groups = start.shard()?.tables.groups.len() as u32;
        Links::from_bytes(tables, &start.hash, groups).ok_or(WANTED.into())
    }

    /// Finer groups, in the order of the bits in `DrawEntry::hidden`.
    pub fn kids(&self, group: u32) -> impl ExactSizeIterator<Item = &[u32; 8]> {
        let numbers = row(&self.first_kid, &self.kids, group);
        numbers.iter().map(|&k| self.said(k))
    }

    /// What is said of a group, as `kid_from` reads it.
    pub fn said(&self, group: u32) -> &[u32; 8] {
        &self.said[group as usize]
    }

    /// `TexRef` as plain words.
    pub fn tex(&self, group: u32) -> impl Iterator<Item = [u32; 3]> {
        let all = row(&self.first_tex, &self.tex, group).iter().flat_map(Run::blocks);
        all.map(|t| [t.block, t.reach.to_bits(), t.tiles])
    }

    /// How many bytes it takes in memory.
    pub fn bytes(&self) -> usize {
        let firsts = size_of_val(&self.first_kid[..]) + size_of_val(&self.first_tex[..]);
        let lists = size_of_val(&self.said[..]) + size_of_val(&self.kids[..]) + size_of_val(&self.tex[..]);
        firsts + lists + size_of_val(&self.field_blocks[..]) + (self.costs.len() + self.dark.len()) * 4
    }

    /// Every group that is somebody's finer one.
    pub fn all_kids(&self) -> impl Iterator<Item = ChildRef> {
        self.kids.iter().map(|&k| kid_from(self.said(k)))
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
        put(cast_slice(&self.kids));
        put(cast_slice(&self.first_tex));
        put(cast_slice(&self.tex));
        put(cast_slice(&self.field_blocks));
        put(cast_slice(&self.costs));
        put(cast_slice(&self.dark));
        out
    }

    /// Reads what `to_bytes` wrote for this shard and this program. None if it is anything else.
    pub fn from_bytes(mut bytes: impl BufRead, root: &[u8; 32], groups: u32) -> Option<Links> {
        match bytes.fill_buf().ok()?.starts_with(&ZSTD) {
            true => Links::read(&mut StreamingDecoder::new(bytes).ok()?, root, groups),
            false => Links::read(&mut bytes, root, groups),
        }
    }

    /// List by list, so that nothing stands in memory twice.
    fn read(b: &mut dyn Read, root: &[u8; 32], groups: u32) -> Option<Links> {
        fn take<T: Pod>(from: &mut dyn Read) -> Option<Vec<T>> {
            let mut len = [0; 4];
            from.read_exact(&mut len).ok()?;
            let len = u32::from_le_bytes(len) as usize;
            if !len.is_multiple_of(size_of::<T>()) || len > MOST_BYTES {
                return None;
            }
            let mut list = vec![T::zeroed(); len / size_of::<T>()];
            from.read_exact(cast_slice_mut(&mut list)).ok()?;
            breathe();
            Some(list)
        }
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
            kids: take(b)?,
            first_tex: take(b)?,
            tex: take(b)?,
            field_blocks: take(b)?,
            costs: take(b)?,
            dark: take(b)?,
        };
        let fits = |first: &[u32], len: usize, most: usize| {
            first.len() == groups as usize + 1
                && first[0] == 0
                && first[groups as usize] as usize == len
                && first
                    .windows(2)
                    .all(|w| w[0] <= w[1] && (w[1] - w[0]) as usize <= most)
        };
        let ends = b.read(&mut [0]).is_ok_and(|n| n == 0);
        (ends
            && fits(&l.first_kid, l.kids.len(), MOST_KIDS)
            && fits(&l.first_tex, l.tex.len(), MAX_TEX)
            && (0..groups).all(|g| row(&l.first_tex, &l.tex, g).iter().map(Run::len).sum::<usize>() <= MAX_TEX)
            && l.said.len() == groups as usize
            && l.top[3] < groups
            && l.kids.iter().all(|&k| k < groups && l.said(k)[3] == k))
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

fn row<'a, T>(first: &[u32], all: &'a [T], group: u32) -> &'a [T] {
    &all[first[group as usize] as usize..first[group as usize + 1] as usize]
}
