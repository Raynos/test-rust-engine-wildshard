//! What the streamer must know of a zone before it asks for anything: how its groups hang
//! together, which textures they wear and what they cost to draw.
//!
//! Working that out means unpacking the whole file, which takes seconds. So the `tables` program
//! writes it into a file of its own, `name.tables` beside `name.wshard`, and the page only does
//! the work where that file is missing or belongs to another shard or program.

use bytemuck::{Pod, cast_slice};
use format::{NONE, Shard};
use stream::meta::MAX_TEX;
use stream::real::RealZone;
use stream::{ChildRef, Costs, TexRef};

use crate::zone::{MOST_KIDS, kid_words, words};

/// `WSTABLE1`, and then the fingerprint of the code: see `build.rs`.
const MAGIC: [u8; 8] = *b"WSTABLE1";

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
    /// By group number, and one more: where its finer groups begin in `kids`.
    first_kid: Vec<u32>,
    kids: Vec<[u32; 8]>,
    /// The same for texture blocks: `TexRef` as plain words.
    first_tex: Vec<u32>,
    tex: Vec<[u32; 3]>,
    /// Plants that wait for texture tiles: see `RealZone::field_blocks`.
    pub field_blocks: Vec<[u32; 2]>,
    /// `Costs` as plain words.
    pub costs: Vec<u32>,
}

impl Links {
    /// Works it all out. `file` is what `shard` was read from.
    pub fn of(file: &[u8], shard: &Shard) -> Result<Links, String> {
        let real = RealZone::read(file)?;
        let mut l = Links {
            top: kid_words(&real.info.top),
            far_pages: real.info.far_pages as u32,
            picture: real.picture.unwrap_or([NONE; 3]),
            field_blocks: real.field_blocks.clone(),
            costs: Costs::of(shard)?.to_words(),
            ..Links::default()
        };
        for g in 0..shard.tables.groups.len() as u32 {
            l.first_kid.push(l.kids.len() as u32);
            l.kids.extend(real.kids(g).iter().map(kid_words));
            l.first_tex.push(l.tex.len() as u32);
            let tex = real.tex(g).iter();
            l.tex
                .extend(tex.map(|t: &TexRef| [t.block, t.reach.to_bits(), t.tiles]));
        }
        l.first_kid.push(l.kids.len() as u32);
        l.first_tex.push(l.tex.len() as u32);
        Ok(l)
    }

    /// Finer groups, in the order of the bits in `DrawEntry::hidden`.
    pub fn kids(&self, group: u32) -> &[[u32; 8]] {
        row(&self.first_kid, &self.kids, group)
    }

    pub fn tex(&self, group: u32) -> &[[u32; 3]] {
        row(&self.first_tex, &self.tex, group)
    }

    /// Every group that is somebody's finer one.
    pub fn all_kids(&self) -> impl Iterator<Item = ChildRef> {
        self.kids.iter().map(crate::zone::kid_from)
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
        put(cast_slice(&self.first_kid));
        put(cast_slice(&self.kids));
        put(cast_slice(&self.first_tex));
        put(cast_slice(&self.tex));
        put(cast_slice(&self.field_blocks));
        put(cast_slice(&self.costs));
        out
    }

    /// Reads what `to_bytes` wrote for this shard and this program. None if it is anything else.
    pub fn from_bytes(bytes: &[u8], root: &[u8; 32], groups: u32) -> Option<Links> {
        fn take<T: Pod>(from: &mut &[u8]) -> Option<Vec<T>> {
            let (len, rest) = from.split_first_chunk::<4>()?;
            let (part, rest) = rest.split_at_checked(u32::from_le_bytes(*len) as usize)?;
            *from = rest;
            let whole = part.len().is_multiple_of(size_of::<T>());
            whole.then(|| words(part))
        }
        let mut b = bytes.strip_prefix(&MAGIC)?;
        b = b.strip_prefix(&made_by().to_le_bytes())?;
        b = b.strip_prefix(root)?;
        let b = &mut b;
        let head: [u32; 12] = take::<u32>(b)?.try_into().ok()?;
        let l = Links {
            top: head[..8].try_into().ok()?,
            far_pages: head[8],
            picture: head[9..].try_into().ok()?,
            first_kid: take(b)?,
            kids: take(b)?,
            first_tex: take(b)?,
            tex: take(b)?,
            field_blocks: take(b)?,
            costs: take(b)?,
        };
        let fits = |first: &[u32], len: usize, most: usize| {
            first.len() == groups as usize + 1
                && first[0] == 0
                && first[groups as usize] as usize == len
                && first
                    .windows(2)
                    .all(|w| w[0] <= w[1] && (w[1] - w[0]) as usize <= most)
        };
        let known = |k: &[u32; 8]| k[3] < groups;
        (b.is_empty()
            && fits(&l.first_kid, l.kids.len(), MOST_KIDS)
            && fits(&l.first_tex, l.tex.len(), MAX_TEX)
            && known(&l.top)
            && l.kids.iter().all(known))
        .then_some(l)
    }
}

fn row<'a, T>(first: &[u32], all: &'a [T], group: u32) -> &'a [T] {
    &all[first[group as usize] as usize..first[group as usize + 1] as usize]
}
