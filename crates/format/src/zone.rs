//! The zone file: a small first block, then parts, each packed and checked by itself.
//! `docs/format.md` has the layout.
//!
//! [`Front`] reads the first block. It says where each part lies, and [`Front::unpack`] opens one that
//! was fetched. Groups, near parts, texture tiles and solid pages are packs, one each: [`Entries`] says
//! where they lie. [`ZoneFile`] does it all for a whole file, for tools and tests.

use crate::coder::linked::Above;
use crate::coder::{Tables, Ways};
use crate::group::{BANK, Group, MAX_GROUP_SLOTS, MAX_LINE, OWN, Slot};
use crate::read::{Bundle, Error, Result, Things, cast, finite, slice};
use crate::solid::Solid;
use crate::types::*;
use crate::world::FarRecord;
use crate::{NEVER, hash16};
use bytemuck::{Pod, Zeroable, bytes_of, cast_slice, cast_slice_mut};

pub mod half;
pub mod light;
pub mod today;

pub const ZONE_MAJOR: u16 = 3;
pub const ZONE_MINOR: u16 = 0;
/// Fetch so much first. It holds the whole root, and what fits of the look from afar.
pub const FIRST_BLOCK: usize = 16_384;
/// Steps from here on are coarse: their records, entries and packs come before the tables.
pub const COARSE_STEP: u8 = 6;
pub const STEPS: u8 = 12;
/// In place of a step: texture tiles, and pages of solid shapes.
pub const TILES: u8 = 254;
pub const SOLIDS: u8 = 255;
/// No near part.
pub const NO_NEAR: u16 = u16::MAX;
/// Most bytes that a pack takes in the file: 16 bits of its length stand by themselves, and 4 more in the
/// byte that says how it is packed.
pub const MAX_PACK: usize = (1 << 20) - 1;
/// The entries write down where every 256th pack starts.
pub const STRIDE: usize = 256;
/// Most bytes in an unpacked part.
const MAX_PART: usize = 1 << 26;

/// `Part::tag`.
pub mod part {
    /// What a zone needs to be seen from afar: `Look`.
    pub const LOOK: [u8; 4] = *b"LOOK";
    /// The records of one step's groups, then the numbers of their parents.
    pub const GRUP: [u8; 4] = *b"GRUP";
    /// Where the packs of one step (or tiles, or solid pages) lie: see `Entries`.
    pub const PACK: [u8; 4] = *b"PACK";
    /// Those packs. They have no checksum together, since each has its own.
    pub const DATA: [u8; 4] = *b"DATA";
    /// The tables that drawing needs, as a `Bundle`.
    pub const TABL: [u8; 4] = *b"TABL";
    /// The tables that only the game and tools need, as a `Bundle`.
    pub const MORE: [u8; 4] = *b"MORE";
    /// What `today` needs to make pages of 16 KiB: see today.rs. Not for a reader that takes packs.
    pub const PAGE: [u8; 4] = *b"PAGE";
    /// Fields of plants: see field.rs.
    pub const FELD: [u8; 4] = *b"FELD";
}

/// How a pack or a part is packed. A reader refuses a number it doesn't know, so a new packer takes a
/// new number and nothing else.
pub mod packing {
    /// As it is.
    pub const PLAIN: u8 = 0;
    pub const ZSTD: u8 = 1;
    /// A solid page, as `solid::Solid::unpack` takes it.
    pub const SOLID: u8 = 2;
    /// A group or a near part by [`crate::coder`], whose tables are part of the reader. Whoever changes its
    /// guesses or its tables takes the next free number, and files with this one are cooked again.
    pub const TABLES: u8 = 3;
    /// A tile by [`crate::coder::picture`]: opens to its 16,384 bytes. A number of its own, for the same reason.
    pub const PICTURE: u8 = 4;
    /// A group or a near part by [`crate::coder::linked`], with tables of its own. Whoever changes its guesses or its
    /// tables takes the next free number.
    pub const LEARNT: u8 = 5;
    /// A group by the same, written with the coarser groups in view that its slots name. No other group leads into
    /// one of these, so a reader never has to open more than those first.
    pub const LINKED: u8 = 6;
    /// A tile of `texture_form::EXACT8`: zstd of its 16,384 texels, each as it was. A number of its own, so that a
    /// reader from before refuses such a tile and doesn't show it as blocks.
    pub const EXACT: u8 = 7;
    /// A group of nothing but rectangles on walls by [`crate::coder::panels`], with tables of its own. Whoever changes its
    /// guesses or its tables takes the next free number.
    pub const PANELS: u8 = 8;
    /// A group of leaves as numbers by [`crate::leaves`], zstd over them: a reader unfolds the leaves.
    pub const LEAVES: u8 = 9;
    /// Placements whose places are whole steps of 1/1024 m, see [`crate::places`], zstd over them. The bytes say so too; the
    /// number of its own is for readers from before, which then refuse it in clear words.
    pub const PLACES: u8 = 10;
}
/// `Texture::form`.
/// Tiles that hold numbers, in one zone at most: 16 MiB on the card. The cook refuses more, so that a zone by itself never
/// lacks one: a coarser one in its place holds other numbers, not blurred ones.
pub const MOST_NUMBERS: u32 = 1_024;

pub mod texture_form {
    /// Tiles of 128 x 128 texels, ASTC 4 x 4.
    pub const ASTC4: u32 = 0;
    /// The same tiles with one byte a texel: a single channel of numbers, without loss. Shaders read it as red, green and
    /// blue alike, with 1 in the fourth. Never sRGB, and one layer.
    pub const EXACT8: u32 = 1;
    /// The same tiles, and the picture is always whole: while its zone is near, all of it lies in one plain picture on the
    /// card, and shaders read it without looking tiles up (`ws_whole` in whole.wgsl). There four of its texels side by side
    /// are one, red, green, blue and the fourth. One size, and as wide as some number of whole tiles.
    pub const WHOLE8: u32 = 2;
    /// Does it hold numbers and not colours?
    pub fn is_numbers(form: u32) -> bool {
        form == EXACT8 || form == WHOLE8
    }
}
/// What a card reads its tiles as. Files hold none but ASTC, and a reader makes the other from them.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Blocks {
    #[default]
    Astc,
    /// As large as ASTC 4 x 4: 16 bytes for 4 x 4 texels.
    Bc7,
}
/// Bits of `Record::flags` beside those of `group_flags`.
pub mod record_flags {
    /// Some of its clusters are the finest there is: they are drawn however near the camera comes.
    pub const FINEST: u8 = 16;
}

records! {
    ZoneHead = 256 {
        /// As in `Header`, so that an old reader refuses the file by its version.
        magic: [u8; 8],
        major: u16,
        minor: u16,
        /// This head and the table of parts. `root_hash` covers them. Never over `FIRST_BLOCK`.
        root_len: u32,
        file_len: U64,
        part_count: u32,
        flags: u32,
        zone_id: [u8; 16],
        bounds_min: [f32; 3],
        ground: f32,
        bounds_max: [f32; 3],
        seed: u32,
        groups: u32,
        near_parts: u32,
        tiles: u32,
        solid_pages: u32,
        models: u32,
        instances: u32,
        texture_family: u32,
        cook_commit: u32,
        cook_changed: u32,
        /// What the zone needs of a seat: `docs/architecture.md`, section 7.
        needs: [u32; 16],
        /// Its coarsest group as the streamer knows it: `stream::meta::ChildRef`, word by word. So that a world file
        /// can tell it before the zone is open.
        top: [u32; 8],
        /// Pages of groups that belong to models.
        model_pages: u32,
        reserved: [u32; 2],
        /// BLAKE3 of the first `root_len` bytes with this field zero.
        root_hash: [u8; 32],
    }

    Part = 48 {
        tag: [u8; 4],
        /// 0 to 11, `TILES` or `SOLIDS`. 0 where it has no meaning.
        step: u8,
        packing: u8,
        /// Not 0: 16-bit lanes of records this long, as `split_lanes` makes them.
        lanes: u16,
        offset: U64,
        stored: u32,
        raw: u32,
        /// Groups or packs.
        count: u32,
        /// Number of the first group or pack.
        first: u32,
        /// Start of the BLAKE3 of the stored bytes. Zero for `DATA`.
        hash: [u8; 16],
    }

    /// All that stands in memory for a zone without a seat. Its ground picture too, zero if it has none.
    Look = 4480 {
        far: FarRecord,
        space: Space,
        ground: Ground,
        ground_mips: [TextureMip; 4],
    }

    /// A group, as the streamer sees it.
    Record = 36 {
        /// A box in the frame of its model (`Reach::at`). It holds what the group draws, and so much of
        /// what is finer that no finer group is wanted without this one: see `docs/format.md`.
        low: [u16; 3],
        high: [u16; 3],
        /// Metres of error if the coarser form is shown instead, `NEVER` if there is none.
        error: f32,
        /// Metres between this group's own shape and the source, an f16.
        own_error: u16,
        triangles: u16,
        model: u16,
        /// Which of its step's near parts, or `NO_NEAR`.
        near: u16,
        /// In the zone's list of parents.
        first_parent: u32,
        parents: u8,
        clusters: u8,
        flags: u8,
        step: u8,
        /// KB on the card.
        kb: u8,
        near_kb: u8,
        /// How many clusters of coarser groups it takes the place of.
        replaces: u8,
        reserved: u8,
    }

    /// The frame of a model's boxes, and where its copies stand.
    Reach = 56 {
        frame_low: [f32; 3],
        /// Metres to one step of a box.
        frame_step: f32,
        /// Box round all copies, in zone metres. The zone's own box for model 0.
        low: [f32; 3],
        high: [f32; 3],
        /// Size of the largest copy and of the smallest.
        big: f32,
        least: f32,
        /// Largest error of the batches that place it.
        error: f32,
        reserved: u32,
    }
}

impl Reach {
    /// Metres of a corner of a box.
    pub fn at(&self, p: [u16; 3]) -> [f32; 3] {
        std::array::from_fn(|k| self.frame_low[k] + self.frame_step * p[k] as f32)
    }
}

/// Checksum of a pack. Its number is in it, so that a pack from another place is noticed.
pub fn pack_check(number: u32, stored: &[u8]) -> u32 {
    let mut h = blake3::Hasher::new();
    h.update(&number.to_le_bytes());
    h.update(stored);
    let b = h.finalize();
    let b = b.as_bytes();
    u32::from_le_bytes([b[0], b[1], b[2], b[3]])
}

/// Appends records as 16-bit lanes: each number the difference from the record before, zigzag. For each
/// lane first all low bytes, then all high ones. `stride` is even, and `raw` whole records.
pub fn split_lanes(raw: &[u8], stride: usize, out: &mut Vec<u8>) {
    let n = raw.len() / stride;
    let at = |i: usize, k: usize| u16::from_le_bytes([raw[i * stride + k], raw[i * stride + k + 1]]);
    for k in (0..stride).step_by(2) {
        let d = |i: usize| {
            let d = at(i, k).wrapping_sub(if i == 0 { 0 } else { at(i - 1, k) }) as i16;
            ((d << 1) ^ (d >> 15)) as u16
        };
        out.extend((0..n).map(|i| d(i) as u8));
        out.extend((0..n).map(|i| (d(i) >> 8) as u8));
    }
}
/// The way back. `lanes` and `out` are of one length, whole records.
pub fn join_lanes(lanes: &[u8], stride: usize, out: &mut [u8]) {
    let n = out.len() / stride;
    for k in (0..stride).step_by(2) {
        let (low, high) = lanes[k * n..(k + 2) * n].split_at(n);
        let mut v = 0u16;
        for i in 0..n {
            let d = u16::from_le_bytes([low[i], high[i]]);
            v = v.wrapping_add((d >> 1) ^ (d & 1).wrapping_neg());
            out[i * stride + k..][..2].copy_from_slice(&v.to_le_bytes());
        }
    }
}

/// Opens packs. Keep one for each worker: its buffer is reused.
pub struct Unpacker {
    room: Vec<u8>,
    tile: Vec<u8>,
    zstd: ruzstd::decoding::FrameDecoder,
}
impl Default for Unpacker {
    fn default() -> Self {
        Self { room: Vec::new(), tile: Vec::new(), zstd: ruzstd::decoding::FrameDecoder::new() }
    }
}
impl Unpacker {
    fn open<'a>(&'a mut self, how: u8, stored: &'a [u8], most: usize) -> Result<&'a [u8]> {
        match how {
            packing::PLAIN | packing::SOLID => Ok(stored),
            packing::PICTURE => self.picture(stored, Blocks::Astc),
            packing::EXACT => {
                self.room.resize(self.room.len().max(crate::PAGE_SIZE), 0);
                let to = &mut self.room[..crate::PAGE_SIZE];
                let n = self.zstd.decode_all(stored, to).map_err(|_| Error::Decode("zstd"))?;
                if n == crate::PAGE_SIZE { Ok(&self.room[..n]) } else { Err(Error::Bad("length of a tile of numbers")) }
            }
            packing::ZSTD | packing::PLACES => {
                if self.room.len() < most {
                    self.room.resize(most, 0);
                }
                let to = &mut self.room[..most];
                let n = self.zstd.decode_all(stored, to).map_err(|_| Error::Decode("zstd"))?;
                Ok(&self.room[..n])
            }
            _ => Err(Error::Decode("a way of packing that this reader doesn't know")),
        }
    }
    fn picture(&mut self, stored: &[u8], blocks: Blocks) -> Result<&[u8]> {
        let coder = crate::coder::picture::Opener::ours();
        coder.open(crate::coder::Tables::ours(), stored, blocks, &mut self.tile)?;
        Ok(&self.tile)
    }
    /// Checks and opens a tile, with its blocks as the card reads them.
    pub fn tile<'a>(&'a mut self, number: u32, e: &Entry, stored: &'a [u8], blocks: Blocks) -> Result<&'a [u8]> {
        // Numbers aren't in blocks.
        if blocks == Blocks::Astc || e.packing == packing::EXACT {
            return self.pack(number, e, stored);
        }
        e.check(number, stored)?;
        if e.packing == packing::PICTURE {
            return self.picture(stored, blocks);
        }
        let mut tile = std::mem::take(&mut self.tile);
        let made = self.open(e.packing, stored, MAX_LINE).and_then(|raw| crate::coder::bc7::from_astc(raw, &mut tile));
        self.tile = tile;
        made.map(|()| &self.tile[..])
    }
    /// Checks and opens a pack: the line form of a group, of a near part or of placements, or a tile.
    /// Refuses packs with tables, which have no line form: see [`Unpacker::group`].
    pub fn pack<'a>(&'a mut self, number: u32, e: &Entry, stored: &'a [u8]) -> Result<&'a [u8]> {
        e.check(number, stored)?;
        self.open(e.packing, stored, MAX_LINE)
    }
    /// Checks and reads a group, however it is packed. For a near part `base` is its group. Not for `packing::LINKED`: see
    /// [`Unpacker::base`].
    pub fn group(&mut self, number: u32, e: &Entry, stored: &[u8], base: Option<&Group>, to: &mut Group) -> Result<()> {
        if e.packing == packing::TABLES {
            e.check(number, stored)?;
            return crate::coder::Tables::ours().read(stored, base, to);
        }
        if e.packing == packing::LEARNT {
            e.check(number, stored)?;
            let t = Tables::linked();
            return match base {
                None => t.read_linked(stored, None, to).map(drop),
                Some(b) => t.read_near_linked(stored, b, &Ways::of_linked(b)?, to),
            };
        }
        if e.packing == packing::PANELS {
            e.check(number, stored)?;
            if base.is_some() {
                return Err(Error::Bad("a near part of panels"));
            }
            return Tables::panels().read_panels(stored, to);
        }
        if e.packing == packing::LEAVES {
            e.check(number, stored)?;
            if base.is_some() {
                return Err(Error::Bad("a near part of leaves"));
            }
            return crate::leaves::Leaves::read(self.open(packing::ZSTD, stored, crate::leaves::MAX_RAW)?)?.unfold(to);
        }
        to.read_line(self.pack(number, e, stored)?)
    }
    /// As [`Unpacker::group`] without a base, and says what [`Unpacker::near`] can use. None where the
    /// group is packed in another way. `above` has the coarser groups for `packing::LINKED`, more or none do no harm.
    pub fn base(&mut self, number: u32, e: &Entry, stored: &[u8], above: &[Above], to: &mut Group) -> Result<Option<Ways>> {
        if matches!(e.packing, packing::LEARNT | packing::LINKED) {
            e.check(number, stored)?;
            let above = (e.packing == packing::LINKED).then_some(above);
            return Tables::linked().read_linked(stored, above, to).map(Some);
        }
        if e.packing == packing::TABLES {
            e.check(number, stored)?;
            return Tables::ours().read_base(stored, to).map(Some);
        }
        self.group(number, e, stored, None, to).map(|()| None)
    }
    /// As [`Unpacker::group`] for a near part, sooner with the ways of its base.
    pub fn near(&mut self, number: u32, e: &Entry, stored: &[u8], base: (&Group, Option<&Ways>), to: &mut Group) -> Result<()> {
        if let (packing::TABLES, (base, Some(ways))) = (e.packing, base)
            && !ways.are_linked()
        {
            e.check(number, stored)?;
            return Tables::ours().read_near(stored, base, ways, to);
        }
        if let (packing::LEARNT, (base, Some(ways))) = (e.packing, base) {
            e.check(number, stored)?;
            // Its group may be packed another way, and then has other ways.
            if ways.are_linked() {
                return Tables::linked().read_near_linked(stored, base, ways, to);
            }
            return Tables::linked().read_near_linked(stored, base, &Ways::of_linked(base)?, to);
        }
        self.group(number, e, stored, Some(base.0), to)
    }
}

/// The head and the table of parts.
#[derive(Clone, Copy, Debug)]
pub struct Front<'a> {
    pub head: &'a ZoneHead,
    pub parts: &'a [Part],
}
impl<'a> Front<'a> {
    /// `bytes` is the start of the file, 4-byte aligned; more than the root is fine.
    pub fn parse(bytes: &'a [u8]) -> Result<Self> {
        let (h, rest) = bytes.split_at_checked(size_of::<ZoneHead>()).ok_or(Error::Short("header"))?;
        let head = &cast::<ZoneHead>(h)?[0];
        if head.magic != MAGIC {
            return Err(Error::Magic);
        }
        if head.major != ZONE_MAJOR {
            return Err(Error::Version { major: head.major, minor: head.minor });
        }
        let n = head.part_count.min(1024) as usize * size_of::<Part>();
        if head.root_len as usize != h.len() + n || head.root_len as usize > FIRST_BLOCK {
            return Err(Error::Bad("root length"));
        }
        let table = rest.get(..n).ok_or(Error::Short("table of parts"))?;
        if root_hash(head, table) != head.root_hash {
            return Err(Error::Hash("root"));
        }
        let f = Self { head, parts: cast(table)? };
        f.check()?;
        Ok(f)
    }

    fn check(&self) -> Result<()> {
        let h = self.head;
        if !finite(&h.bounds_min) || !finite(&h.bounds_max) || !h.ground.is_finite() {
            return Err(Error::Bad("bounds"));
        }
        let mut end = h.root_len as u64;
        for (i, p) in self.parts.iter().enumerate() {
            let twice = self.parts[..i].iter().any(|q| q.tag == p.tag && q.step == p.step);
            if p.offset.get() < end || twice {
                return Err(Error::Bad("parts overlap, or one is there twice"));
            }
            end = p.offset.get().checked_add(p.stored as u64).ok_or(Error::Bad("offset overflow"))?;
            if p.tag != part::DATA && p.raw as usize > MAX_PART || p.lanes % 2 != 0 {
                return Err(Error::Bad("part"));
            }
        }
        if end > h.file_len.get() {
            return Err(Error::Bad("file length"));
        }
        // Groups and packs are numbered without gaps, from the coarsest step to the finest.
        const BAD: Error = Error::Bad("numbers of groups or packs");
        let (mut groups, mut packs, mut near) = (0u64, 0u64, 0u64);
        for step in (0..STEPS).rev().chain([TILES, SOLIDS]) {
            let group = self.find(part::GRUP, step);
            let pack = self.find(part::PACK, step);
            let g = group.map_or(0, |p| p.count as u64);
            let n = pack.map_or(0, |p| p.count as u64);
            let most = match step {
                TILES => h.tiles as u64,
                SOLIDS => h.solid_pages as u64,
                _ => g * 2,
            };
            if group.is_some_and(|p| p.first as u64 != groups)
                || pack.is_some_and(|p| p.first as u64 != packs)
                || pack.is_some() != self.find(part::DATA, step).is_some()
                || n < g
                || n > most
                || step >= STEPS && (g > 0 || n != most)
            {
                return Err(BAD);
            }
            near += if step < STEPS { n - g } else { 0 };
            groups += g;
            packs += n;
        }
        if groups != h.groups as u64
            || near != h.near_parts as u64
            || groups >= u16::MAX as u64
            || h.models > u16::MAX as u32
            || packs > u32::MAX as u64
        {
            return Err(BAD);
        }
        for tag in [part::LOOK, part::TABL] {
            self.find(tag, 0).ok_or(Error::MissingChunk(tag))?;
        }
        Ok(())
    }

    pub fn find(&self, tag: [u8; 4], step: u8) -> Option<&'a Part> {
        self.parts.iter().find(|p| p.tag == tag && p.step == step)
    }

    /// Checks and opens a part that was fetched. `out` gets its bytes and nothing else.
    pub fn unpack(&self, p: &Part, stored: &[u8], u: &mut Unpacker, out: &mut Vec<u32>) -> Result<()> {
        unpack_part(p, stored, u, out)
    }
}

/// The part `FELD` as a shard has it. Every part is filled up to whole words, and `Fields::parse` takes no byte more
/// than there are. Where this finds something odd, it leaves that to `Fields::parse` to say.
pub(crate) fn fields_of(filled: &[u32]) -> &[u8] {
    use crate::field::{FieldBlock, FieldRow, FieldsHeader, ShapeRow};
    let bytes: &[u8] = cast_slice(filled);
    let len = || -> Option<usize> {
        let (head, rest) = bytes.split_at_checked(size_of::<FieldsHeader>())?;
        let h: FieldsHeader = *cast_slice(head).first()?;
        let rows = (h.fields as usize).checked_mul(size_of::<FieldRow>())?;
        let shapes = (h.shapes as usize).checked_mul(size_of::<ShapeRow>())?;
        let blocks = (h.fields as usize).checked_add(1)?.checked_mul(size_of::<FieldBlock>())?;
        let at = rows.checked_add(shapes)?;
        let list: &[FieldBlock] = cast_slice(rest.get(at..at.checked_add(blocks)?)?);
        let stored: u64 = list.iter().map(|b| b.stored as u64).sum();
        (size_of::<FieldsHeader>() + at + blocks).checked_add(usize::try_from(stored).ok()?)
    };
    let len = len().filter(|n| (*n..n.saturating_add(4)).contains(&bytes.len()));
    &bytes[..len.unwrap_or(bytes.len())]
}

pub(crate) fn unpack_part(p: &Part, stored: &[u8], u: &mut Unpacker, out: &mut Vec<u32>) -> Result<()> {
    if stored.len() != p.stored as usize {
        return Err(Error::Short("part"));
    }
    if hash16(stored) != p.hash {
        return Err(Error::Hash("part"));
    }
    const BAD: Error = Error::Bad("length of a part");
    let raw = u.open(p.packing, stored, p.raw as usize)?;
    if raw.len() != p.raw as usize || !raw.len().is_multiple_of(4) {
        return Err(BAD);
    }
    out.clear();
    out.resize(raw.len() / 4, 0);
    let to: &mut [u8] = cast_slice_mut(out);
    if p.lanes == 0 {
        to.copy_from_slice(raw);
        return Ok(());
    }
    let first = (p.count as usize).checked_mul(p.lanes as usize).filter(|n| *n <= raw.len()).ok_or(BAD)?;
    join_lanes(&raw[..first], p.lanes as usize, &mut to[..first]);
    join_lanes(&raw[first..], 2, &mut to[first..]);
    Ok(())
}

fn root_hash(head: &ZoneHead, table: &[u8]) -> [u8; 32] {
    let mut h = blake3::Hasher::new();
    h.update(bytes_of(&ZoneHead { root_hash: [0; 32], ..*head }));
    h.update(table);
    *h.finalize().as_bytes()
}

/// Where a pack lies in the file, and how to know that it is the right one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Entry {
    pub offset: u64,
    pub len: u32,
    pub check: u32,
    pub packing: u8,
}
fn long((low, how): (&u16, &u8)) -> u32 {
    *low as u32 | (*how as u32 >> 4) << 16
}
impl Entry {
    pub(crate) fn check(&self, number: u32, stored: &[u8]) -> Result<()> {
        if stored.len() != self.len as usize {
            return Err(Error::Short("pack"));
        }
        if pack_check(number, stored) != self.check {
            return Err(Error::Hash("pack"));
        }
        Ok(())
    }
}
/// Where the packs of one step lie. 7 bytes each.
#[derive(Clone, Copy, Debug)]
pub struct Entries<'a> {
    /// Number of the first pack.
    pub first: u32,
    data: u64,
    lengths: &'a [u16],
    checks: &'a [u32],
    packings: &'a [u8],
    /// Where every 256th starts, from the start of the packs.
    starts: &'a [u32],
}
impl<'a> Entries<'a> {
    /// `raw` is the unpacked `PACK` part of a step.
    pub fn parse(front: &Front<'_>, step: u8, raw: &'a [u32]) -> Result<Self> {
        let part = |tag| front.find(tag, step).ok_or(Error::MissingChunk(tag));
        Self::of(part(part::PACK)?, part(part::DATA)?, raw)
    }
    pub(crate) fn of(p: &Part, data: &Part, raw: &'a [u32]) -> Result<Self> {
        let n = p.count as usize;
        let sizes = [n.div_ceil(2), n, n.div_ceil(4), n.div_ceil(STRIDE)];
        if raw.len() != sizes.iter().sum::<usize>() {
            return Err(Error::Bad("length of the entries"));
        }
        let (lengths, rest) = raw.split_at(sizes[0]);
        let (checks, rest) = rest.split_at(sizes[1]);
        let (packings, starts) = rest.split_at(sizes[2]);
        let lengths = &cast_slice::<u32, u16>(lengths)[..n];
        let mut at = 0u64;
        let packings = &cast_slice::<u32, u8>(packings)[..n];
        for (i, l) in lengths.iter().zip(packings).enumerate() {
            if i.is_multiple_of(STRIDE) && at != starts[i / STRIDE] as u64 {
                return Err(Error::Bad("places of packs"));
            }
            at += long(l) as u64;
        }
        if at != data.stored as u64 {
            return Err(Error::Bad("places of packs"));
        }
        Ok(Self { first: p.first, data: data.offset.get(), lengths, checks, packings, starts })
    }
    pub fn len(&self) -> usize {
        self.lengths.len()
    }
    pub fn is_empty(&self) -> bool {
        self.lengths.is_empty()
    }
    /// All of them in their order.
    pub fn each(&self, mut f: impl FnMut(usize, Entry)) {
        let mut offset = self.data;
        for i in 0..self.len() {
            let len = long((&self.lengths[i], &self.packings[i]));
            f(i, Entry { offset, len, check: self.checks[i], packing: self.packings[i] & 15 });
            offset += len as u64;
        }
    }
    /// `i` counts within the step.
    pub fn get(&self, i: usize) -> Option<Entry> {
        let of = |r: std::ops::Range<usize>| self.lengths[r.clone()].iter().zip(&self.packings[r]).map(long);
        let len = of(i..i.checked_add(1).filter(|end| *end <= self.len())?).next()?;
        let from = i / STRIDE;
        let before: u64 = of(from * STRIDE..i).map(|l| l as u64).sum();
        let offset = self.data + self.starts[from] as u64 + before;
        Some(Entry { offset, len, check: self.checks[i], packing: self.packings[i] & 15 })
    }
}

/// All groups of a zone with their links. Steps can be added as they come, coarse ones first.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Groups {
    pub records: Vec<Record>,
    /// Coarser groups that must be loaded before a group is drawn, and stay while it is. Those of its own
    /// model hold its coarser form. For placements, the top groups of the models they place are here too.
    pub parents: Vec<u16>,
}
impl Groups {
    /// Checks and adds the next step: `p` is its `GRUP` part and `raw` that part unpacked. After an error
    /// nothing is added.
    pub fn add(&mut self, front: &Front<'_>, p: &Part, raw: &[u32]) -> Result<()> {
        let bytes: &[u8] = cast_slice(raw);
        let n = p.count as usize * size_of::<Record>();
        let (records, parents) = bytes.split_at_checked(n).ok_or(Error::Short("records"))?;
        let near = front.find(part::PACK, p.step).map_or(0, |e| e.count.saturating_sub(p.count));
        if p.first as usize != self.records.len() {
            return Err(Error::Bad("steps out of order"));
        }
        let (old, old_parents) = (self.records.len(), self.parents.len());
        self.records.extend_from_slice(cast(records)?);
        self.parents.extend_from_slice(cast(parents)?);
        let mut at = old_parents;
        let mut good = true;
        for i in old..self.records.len() {
            let r = self.records[i];
            let list = self.parents.get(at..at + r.parents as usize);
            good = r.first_parent as usize == at
                && r.step == p.step
                && (r.model as u32) < front.head.models
                && r.error > 0.0
                && r.error.is_finite()
                && r.kb > 0
                && (0..3).all(|k| r.low[k] <= r.high[k])
                && if r.near == NO_NEAR { r.near_kb == 0 } else { (r.near as u32) < near && r.near_kb > 0 }
                && list.is_some_and(|l| l.iter().all(|&q| (q as u32) < front.head.groups && self.above(i, q, &r)));
            if !good {
                break;
            }
            at += r.parents as usize;
        }
        // What placements lead to may only be known now.
        let placed = self.records.iter().enumerate().filter(|(_, r)| r.flags & group_flags::BATCH != 0);
        good &= placed.into_iter().all(|(i, r)| {
            let list = self.parents.get(r.first_parent as usize..).and_then(|l| l.get(..r.parents as usize));
            list.is_some_and(|l| l.iter().all(|&q| self.above(i, q, r)))
        });
        // One lane of zeros may follow, so that the part is whole words.
        let spare = &self.parents[at.min(self.parents.len())..];
        if !good || spare.len() > 1 || spare.iter().any(|v| *v != 0) {
            self.records.truncate(old);
            self.parents.truncate(old_parents);
            return Err(Error::Bad("group's record"));
        }
        self.parents.truncate(at);
        Ok(())
    }
    /// Coarser groups come first, so there can be no loop. Only the models that placements lead to may come
    /// later.
    fn above(&self, group: usize, parent: u16, r: &Record) -> bool {
        let batch = r.flags & group_flags::BATCH != 0;
        match self.records.get(parent as usize) {
            None => batch,
            Some(q) if q.model != r.model => batch,
            Some(q) => (parent as usize) < group && (q.error == NEVER || q.error >= 2.0 * r.error),
        }
    }
    pub fn parents(&self, group: u32) -> &[u16] {
        let r = &self.records[group as usize];
        &self.parents[r.first_parent as usize..][..r.parents as usize]
    }
}

/// A whole zone file in memory, all parts opened. For tools and tests.
pub struct ZoneFile<'a> {
    pub bytes: &'a [u8],
    pub front: Front<'a>,
    pub look: Box<Look>,
    pub groups: Groups,
    /// By step, then tiles, then solid pages: their unpacked entries.
    entries: Vec<(u8, Vec<u32>)>,
    tables: Vec<u32>,
    more: Vec<u32>,
    fields: Vec<u32>,
}
impl<'a> ZoneFile<'a> {
    /// `bytes` must be 4-byte aligned.
    pub fn read(bytes: &'a [u8]) -> Result<Self> {
        let front = Front::parse(bytes)?;
        if front.head.file_len.get() != bytes.len() as u64 {
            return Err(Error::Short("whole file"));
        }
        let mut u = Unpacker::default();
        let mut open = |tag, step| -> Result<Vec<u32>> {
            let mut out = Vec::new();
            if let Some(p) = front.find(tag, step) {
                let stored = slice(bytes, p.offset.get(), p.stored as u64, "part")?;
                front.unpack(p, stored, &mut u, &mut out)?;
            }
            Ok(out)
        };
        let raw = open(part::LOOK, 0)?;
        let look: &[Look] = cast(cast_slice(&raw))?;
        let look = Box::new(*look.first().ok_or(Error::Bad("look from afar"))?);
        look.far.check()?;
        let mut groups = Groups::default();
        let mut entries = Vec::new();
        for step in (0..STEPS).rev().chain([TILES, SOLIDS]) {
            if let Some(p) = front.find(part::GRUP, step) {
                groups.add(&front, p, &open(part::GRUP, step)?)?;
            }
            if front.find(part::PACK, step).is_some() {
                let raw = open(part::PACK, step)?;
                Entries::parse(&front, step, &raw)?;
                entries.push((step, raw));
            }
        }
        let (tables, more) = (open(part::TABL, 0)?, open(part::MORE, 0)?);
        let fields = open(part::FELD, 0)?;
        let z = Self { bytes, front, look, groups, entries, tables, more, fields };
        z.things()?.check(front.head.tiles)?;
        let models = z.models()?;
        if models.len() != front.head.models as usize || z.reaches()?.len() != models.len() {
            return Err(Error::Bad("number of models"));
        }
        let (roots, groups) = (z.roots()?, front.head.groups);
        for m in models {
            let list = roots.get(m.first_root as usize..).and_then(|l| l.get(..m.root_count as usize));
            if list.is_none_or(|l| l.iter().any(|r| *r >= groups)) || m.top != crate::NONE && m.top >= groups {
                return Err(Error::Bad("model roots"));
            }
        }
        Ok(z)
    }
    fn bundle(&self) -> Result<Bundle<'_>> {
        Bundle::parse(cast_slice(&self.tables))
    }
    /// The tables of what is solid, if anything is. Its pages are the packs of `SOLIDS`.
    pub fn solid(&self) -> Result<Option<Solid<'_>>> {
        let bytes: &[u8] = self.bundle()?.get(tag::SOLI)?;
        if bytes.is_empty() { Ok(None) } else { Solid::trusted(bytes).map(Some) }
    }
    /// Those tables as they are, for whoever keeps them.
    pub fn solid_bytes(&self) -> Result<&[u8]> {
        self.bundle()?.get(tag::SOLI)
    }
    pub fn models(&self) -> Result<&[Model]> {
        self.bundle()?.get(tag::MODL)
    }
    pub fn reaches(&self) -> Result<&[Reach]> {
        self.bundle()?.get(tag::REAC)
    }
    /// The list that `Model::first_root` counts in.
    pub fn roots(&self) -> Result<&[u32]> {
        self.bundle()?.get(tag::EDGE)
    }
    pub fn things(&self) -> Result<Things<'_>> {
        Things::of(self.bundle()?, Bundle::parse(cast_slice(&self.more))?, fields_of(&self.fields))
    }
    pub fn entries(&self, step: u8) -> Option<Entries<'_>> {
        let raw = &self.entries.iter().find(|e| e.0 == step)?.1;
        Entries::parse(&self.front, step, raw).ok()
    }
    /// Pack `i` of a step (or of `TILES`, or `SOLIDS`), checked and opened.
    pub fn pack<'b>(&'b self, step: u8, i: usize, u: &'b mut Unpacker) -> Result<&'b [u8]> {
        let list = self.entries(step).ok_or(Error::Bad("step"))?;
        let e = list.get(i).ok_or(Error::Bad("number of a pack"))?;
        u.pack(list.first + i as u32, &e, slice(self.bytes, e.offset, e.len as u64, "pack")?)
    }
    /// Texture tile `i`, checked and opened, with its blocks as the card reads them.
    pub fn tile<'b>(&'b self, i: usize, blocks: Blocks, u: &'b mut Unpacker) -> Result<&'b [u8]> {
        let list = self.entries(TILES).ok_or(Error::Bad("step"))?;
        let e = list.get(i).ok_or(Error::Bad("number of a tile"))?;
        u.tile(list.first + i as u32, &e, slice(self.bytes, e.offset, e.len as u64, "pack")?, blocks)
    }
    /// The line form of a group, or of its near part. Not for `packing::TABLES`.
    pub fn group<'b>(&'b self, group: u32, near: bool, u: &'b mut Unpacker) -> Result<&'b [u8]> {
        let (step, i) = self.place(group, near)?;
        self.pack(step, i, u)
    }
    /// Reads a group however it is packed, or its near part if `base` is there: the group itself.
    pub fn read_group(&self, group: u32, base: Option<&Group>, u: &mut Unpacker, to: &mut Group) -> Result<()> {
        let (step, i) = self.place(group, base.is_some())?;
        let list = self.entries(step).ok_or(Error::Bad("step"))?;
        let e = list.get(i).ok_or(Error::Bad("number of a pack"))?;
        let (number, stored) = (list.first + i as u32, slice(self.bytes, e.offset, e.len as u64, "pack")?);
        if e.packing != packing::LINKED || base.is_some() {
            return u.group(number, &e, stored, base, to);
        }
        let mut above = vec![];
        for &p in self.groups.parents(group) {
            let (step, i) = self.place(p as u32, false)?;
            let list = self.entries(step).ok_or(Error::Bad("step"))?;
            // One that is linked itself would never end.
            let e = list.get(i).filter(|e| e.packing != packing::LINKED).ok_or(Error::Bad("a group that leads into a linked one"))?;
            let mut g = Group::default();
            u.group(list.first + i as u32, &e, slice(self.bytes, e.offset, e.len as u64, "pack")?, None, &mut g)?;
            above.push((p, g));
        }
        let above: Vec<Above> = above.iter().map(|(number, group)| Above { number: *number, group }).collect();
        u.base(number, &e, stored, &above, to).map(drop)
    }
    /// How a group's pack is packed: see [`packing`].
    pub fn packing_of(&self, group: u32) -> Result<u8> {
        let (step, i) = self.place(group, false)?;
        self.entries(step).and_then(|l| l.get(i)).map(|e| e.packing).ok_or(Error::Bad("number of a pack"))
    }
    /// All of it as `ZoneParts::write` takes it, every pack as it is stored. For writing it again with some packed anew.
    pub fn parts(&self) -> Result<ZoneParts> {
        let stored = |step: u8, i: usize| -> Result<Pack> {
            let e = self.entries(step).and_then(|l| l.get(i)).ok_or(Error::Bad("number of a pack"))?;
            Ok(Pack { packing: e.packing, stored: slice(self.bytes, e.offset, e.len as u64, "pack")?.to_vec() })
        };
        let group = |(g, r): (usize, &Record)| -> Result<GroupPacks> {
            let of = |near| self.place(g as u32, near).and_then(|(step, i)| stored(step, i));
            let near = if r.near == NO_NEAR { None } else { Some(of(true)?) };
            Ok(GroupPacks { record: *r, parents: self.groups.parents(g as u32).to_vec(), base: of(false)?, near })
        };
        let list = |step, n: u32| (0..n as usize).map(|i| stored(step, i)).collect::<Result<Vec<_>>>();
        let bytes = |words: &[u32]| cast_slice::<u32, u8>(words).to_vec();
        let mut pages = (0, vec![]);
        if let Some(p) = self.front.find(part::PAGE, 0) {
            let mut raw = Vec::new();
            self.front.unpack(p, slice(self.bytes, p.offset.get(), p.stored as u64, "part")?, &mut Unpacker::default(), &mut raw)?;
            pages = (p.count, bytes(&raw));
        }
        Ok(ZoneParts {
            head: *self.front.head,
            look: *self.look,
            groups: self.groups.records.iter().enumerate().map(group).collect::<Result<_>>()?,
            tiles: list(TILES, self.front.head.tiles)?,
            solids: list(SOLIDS, self.front.head.solid_pages)?,
            tables: bytes(&self.tables),
            more: bytes(&self.more),
            fields: fields_of(&self.fields).to_vec(),
            pages,
        })
    }
    /// The step whose packs hold it, and which of them it is.
    fn place(&self, group: u32, near: bool) -> Result<(u8, usize)> {
        let r = self.groups.records.get(group as usize).ok_or(Error::Bad("number of a group"))?;
        let p = self.front.find(part::GRUP, r.step).ok_or(Error::Bad("step"))?;
        let i = match near {
            false => group - p.first,
            true if r.near == NO_NEAR => return Err(Error::Bad("a near part that isn't there")),
            true => p.count + r.near as u32,
        };
        Ok((r.step, i as usize))
    }
}

/// A pack as it goes into the file.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Pack {
    pub packing: u8,
    pub stored: Vec<u8>,
}
#[derive(Clone, Debug, Default)]
pub struct GroupPacks {
    /// `near`, `first_parent` and `parents` are filled in.
    pub record: Record,
    pub parents: Vec<u16>,
    pub base: Pack,
    pub near: Option<Pack>,
}
/// All of a zone, for writing.
#[derive(Clone, Debug, Default)]
pub struct ZoneParts {
    /// Counts, lengths and the hash are filled in.
    pub head: ZoneHead,
    pub look: Look,
    /// In the order of their numbers: by falling step.
    pub groups: Vec<GroupPacks>,
    pub tiles: Vec<Pack>,
    pub solids: Vec<Pack>,
    /// Bundles, as `read::write_bundle` makes them.
    pub tables: Vec<u8>,
    pub more: Vec<u8>,
    pub fields: Vec<u8>,
    /// How many pages, and the part `PAGE`: see `today::write_part`. Left out if there are none.
    pub pages: (u32, Vec<u8>),
}

pub(crate) type Made = (Part, Vec<u8>);

/// Packs a part, if that makes it smaller.
pub(crate) fn made(p: Part, raw: &[u8], zstd: &dyn Fn(&[u8]) -> Vec<u8>) -> Made {
    let mut plain = raw.to_vec();
    plain.resize(raw.len().next_multiple_of(4), 0);
    let len = plain.len() as u32;
    if p.lanes > 0 {
        let (first, rest) = plain.split_at(p.count as usize * p.lanes as usize);
        let mut v = Vec::with_capacity(plain.len());
        split_lanes(first, p.lanes as usize, &mut v);
        split_lanes(rest, 2, &mut v);
        plain = v;
    }
    let packed = zstd(&plain);
    let zipped = packed.len() < plain.len();
    let stored = if zipped { packed } else { plain };
    let packing = if zipped { packing::ZSTD } else { packing::PLAIN };
    (Part { packing, raw: len, hash: hash16(&stored), ..p }, stored)
}

/// The entries of a step's packs, and the packs.
pub(crate) fn entries(step: u8, first: u32, list: &[&Pack], zstd: &dyn Fn(&[u8]) -> Vec<u8>) -> Result<[Made; 2]> {
    let (mut lengths, mut checks, mut hows) = (vec![], vec![], vec![]);
    let (mut starts, mut data) = (vec![], vec![]);
    for (i, p) in list.iter().enumerate() {
        if p.stored.len() > MAX_PACK || p.packing > 15 {
            return Err(Error::Bad("a pack of more than 1 MB, or packed in an unknown way"));
        }
        if i % STRIDE == 0 {
            starts.extend((data.len() as u32).to_le_bytes());
        }
        lengths.extend((p.stored.len() as u16).to_le_bytes());
        checks.extend(pack_check(first + i as u32, &p.stored).to_le_bytes());
        hows.push(p.packing | (p.stored.len() >> 16 << 4) as u8);
        data.extend(&p.stored);
    }
    for v in [&mut lengths, &mut hows] {
        v.resize(v.len().next_multiple_of(4), 0);
    }
    if u32::try_from(data.len()).is_err() {
        return Err(Error::Bad("a step of more than 4 GB"));
    }
    let p = Part { step, count: list.len() as u32, first, ..Default::default() };
    let raw = [lengths, checks, hows, starts].concat();
    Ok([made(Part { tag: part::PACK, ..p }, &raw, zstd), (Part { tag: part::DATA, ..p }, data)])
}

impl ZoneParts {
    /// The file. `zstd` packs bytes, since a good packer needs a C library that this crate avoids.
    pub fn write(&self, zstd: &dyn Fn(&[u8]) -> Vec<u8>) -> Result<Vec<u8>> {
        let mut head = ZoneHead { near_parts: 0, ..self.head };
        let mut packs = 0u32;
        let mut steps: Vec<(u8, Made, [Made; 2])> = Vec::new();
        let (mut at, mut parent_at) = (0, 0u32);
        for step in (0..STEPS).rev() {
            let n = self.groups[at..].iter().take_while(|g| g.record.step == step).count();
            if n == 0 {
                continue;
            }
            let list = &self.groups[at..at + n];
            let (mut raw, mut parents) = (Vec::new(), Vec::new());
            let mut near = 0u16;
            for g in list {
                let count = u8::try_from(g.parents.len()).map_err(|_| Error::Bad("too many parents"))?;
                let r = Record {
                    first_parent: parent_at,
                    parents: count,
                    near: if g.near.is_some() { near } else { NO_NEAR },
                    ..g.record
                };
                parent_at += count as u32;
                near += g.near.is_some() as u16;
                raw.extend(bytes_of(&r));
                parents.extend(g.parents.iter().flat_map(|p| p.to_le_bytes()));
            }
            raw.extend(parents);
            let near_parts = list.iter().filter_map(|g| g.near.as_ref());
            let all: Vec<&Pack> = list.iter().map(|g| &g.base).chain(near_parts).collect();
            let lanes = size_of::<Record>() as u16;
            let p = Part { tag: part::GRUP, step, count: n as u32, first: at as u32, lanes, ..Default::default() };
            steps.push((step, made(p, &raw, zstd), entries(step, packs, &all, zstd)?));
            head.near_parts += near as u32;
            packs += all.len() as u32;
            at += n;
        }
        if at != self.groups.len() {
            return Err(Error::Bad("groups that aren't in the order of their steps"));
        }
        let mut last = Vec::new();
        for (step, list) in [(TILES, &self.tiles), (SOLIDS, &self.solids)] {
            if !list.is_empty() {
                last.push(entries(step, packs, &list.iter().collect::<Vec<_>>(), zstd)?);
                packs += list.len() as u32;
            }
        }

        // What a distant zone needs first, then the tables, then what is near.
        let whole = |tag, raw: &[u8]| made(Part { tag, ..Default::default() }, raw, zstd);
        let mut out: Vec<Made> = vec![whole(part::LOOK, bytes_of(&self.look))];
        let coarse = steps.iter().take_while(|s| s.0 >= COARSE_STEP).count();
        let fine = steps.split_off(coarse);
        let lay = |out: &mut Vec<Made>, steps: Vec<(u8, Made, [Made; 2])>| -> Vec<Made> {
            let (groups, rest): (Vec<Made>, Vec<[Made; 2]>) = steps.into_iter().map(|s| (s.1, s.2)).unzip();
            out.extend(groups);
            let (entries, data): (Vec<Made>, Vec<Made>) = rest.into_iter().map(|[e, d]| (e, d)).unzip();
            out.extend(entries);
            data
        };
        let data = lay(&mut out, steps);
        out.extend(data);
        out.push(whole(part::TABL, &self.tables));
        let mut data = lay(&mut out, fine);
        for [e, d] in last {
            out.push(e);
            data.push(d);
        }
        if self.pages.0 > 0 {
            let lanes = size_of::<today::Row>() as u16;
            let p = Part { tag: part::PAGE, count: self.pages.0, lanes, ..Default::default() };
            out.push(made(p, &self.pages.1, zstd));
        }
        for (tag, raw) in [(part::MORE, &self.more), (part::FELD, &self.fields)] {
            if !raw.is_empty() {
                out.push(whole(tag, raw));
            }
        }
        out.extend(data);

        let root = size_of::<ZoneHead>() + out.len() * size_of::<Part>();
        let mut at = root as u64;
        for (p, bytes) in &mut out {
            p.offset = U64::new(at);
            p.stored = bytes.len() as u32;
            at += bytes.len() as u64;
        }
        head.magic = MAGIC;
        (head.major, head.minor) = (ZONE_MAJOR, ZONE_MINOR);
        head.root_len = root as u32;
        head.part_count = out.len() as u32;
        head.file_len = U64::new(at);
        head.groups = self.groups.len() as u32;
        head.tiles = self.tiles.len() as u32;
        head.solid_pages = self.solids.len() as u32;
        let table: Vec<Part> = out.iter().map(|p| p.0).collect();
        head.root_hash = root_hash(&head, cast_slice(&table));
        let mut file = Vec::with_capacity(at as usize);
        file.extend(bytes_of(&head));
        file.extend(cast_slice::<Part, u8>(&table));
        for (_, bytes) in &out {
            file.extend(bytes);
        }
        Ok(file)
    }
}

/// The slot of `group` for an aim into its cluster number `cluster`, made if it isn't there yet, and the
/// cluster's place in the slot's bank. None if all slots are taken by others.
pub fn slot_for(slots: &mut Vec<Slot>, own: u16, group: u16, cluster: usize) -> Option<(u16, u16)> {
    let s = Slot { group, bank: (cluster / BANK) as u8 };
    let i = (cluster % BANK) as u16;
    if group == own && s.bank == 0 {
        return Some((OWN, i));
    }
    let at = slots.iter().position(|o| *o == s);
    if at.is_none() && slots.len() < MAX_GROUP_SLOTS {
        slots.push(s);
        return Some((slots.len() as u16 - 1, i));
    }
    Some((at? as u16, i))
}

/// A table for `read::write_bundle`.
pub fn table<T: Pod>(tag: [u8; 4], list: &[T]) -> ([u8; 4], usize, Vec<u8>) {
    (tag, size_of::<T>(), cast_slice::<T, u8>(list).to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::field::{FieldBlock, FieldRow, FieldsHeader};

    #[test]
    fn fields_get_their_own_length_back() {
        let head = FieldsHeader { version: 1, fields: 1, ..Default::default() };
        let blocks = |last| [FieldBlock { stored: 3, raw: 0 }, FieldBlock { stored: last, raw: 0 }];
        for last in 0..8 {
            let mut bytes = bytemuck::bytes_of(&head).to_vec();
            bytes.extend([0; size_of::<FieldRow>()]);
            bytes.extend(cast_slice::<_, u8>(&blocks(last)));
            bytes.extend(vec![7; 3 + last as usize]);
            let mut words = vec![0u32; bytes.len().div_ceil(4)];
            cast_slice_mut::<u32, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
            assert_eq!(fields_of(&words), bytes, "{last}");
            // Whole words too many or too few are for `Fields::parse` to find.
            words.push(0);
            assert_eq!(fields_of(&words).len(), words.len() * 4);
            words.truncate(words.len() - 2);
            assert_eq!(fields_of(&words).len(), words.len() * 4);
        }
        assert!(fields_of(&[]).is_empty() && fields_of(&[1, 2, 3]).len() == 12);
        assert_eq!(fields_of(&[u32::MAX; 9]).len(), 36);
    }
}
