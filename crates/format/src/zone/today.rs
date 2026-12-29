//! Opens a zone file for a renderer that draws pages of 16 KiB: the pages are made again from the packs.
//! For as long as the renderer doesn't take packs itself. Then this file and the part `PAGE` go.
//!
//! [`Today::open`] returns a front that [`crate::Shard::parse_front`] reads, with the same numbers of groups
//! and pages as the shard that the zone file was made from, and a [`Today`] that makes any of its pages.
//! What it needs from the file it asks for through a closure, one [`Piece`] at a time. [`Today::needs`] says
//! before which pieces those will be.
//!
//! The making itself doesn't need the zone: [`Today::order`] writes down what one page takes, and a [`Maker`]
//! in any worker makes it from that, the packs and the zone's [`Kit`].

use std::ops::Range;
use std::sync::Arc;

use crate::batch::Batch;
use crate::coder::Ways;
use crate::coder::linked::Above;
use crate::zone::Blocks;
use crate::group::{self, Group, NO_AIM, NO_SOURCE, OWN, aim_parts, parts};
use super::light::{SHOWN, falling, lamps_shown, unfinish};
use crate::point::{TARGET_MAX, decode_channel, encode_channel, encode_glow};
use crate::read::{Bundle, Error, Result, Split, Things};
use crate::types::*;
use crate::write::{Lists, PackedSegment, segment_runs};
use crate::zone::{
    Entries, Entry, FIRST_BLOCK, Front, Groups, Look, NO_NEAR, SOLIDS, STEPS, TILES, Unpacker, ZoneHead,
    fields_of, packing, part, record_flags,
};
use super::half;
use crate::{BAKED, NONE, NearPoint, PAGE_SIZE, PageLimits, Point};
use bytemuck::{Pod, Zeroable, cast_slice, cast_slice_mut};

pub const PAGE_WORDS: usize = PAGE_SIZE / 4;
/// Log2 of the steps to 1 of how much a point is ground, in a cluster of the baked look.
const GROUND_LOG2: i8 = 12;
/// Log2 of the places in the table that finds equal points.
const HASH_BITS: u32 = 12;

/// A page that isn't a near page: what the packs don't say about it. `lanes` of the part `PAGE`.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct Row {
    /// How many groups start on it. 0 if it goes on with the group of the page before.
    pub groups: u16,
    pub clusters: u16,
    pub points: u16,
    pub triangles: u16,
    pub space: u8,
    /// `HAS_NEAR`.
    pub flags: u8,
}
pub const HAS_NEAR: u8 = 1;
/// The part `PAGE`: rows, then the groups' balls, the high halves of all x first, then the low ones and so on,
/// then for each material what to multiply the author's colour by for the baked one, 4 x f16.
pub fn write_part(rows: &[Row], balls: &[[f32; 4]], tints: &[[u16; 4]]) -> Vec<u8> {
    let mut out = cast_slice::<Row, u8>(rows).to_vec();
    for k in 0..4 {
        for shift in [16, 0] {
            out.extend(balls.iter().flat_map(|b| ((b[k].to_bits() >> shift) as u16).to_le_bytes()));
        }
    }
    out.extend_from_slice(cast_slice(tints));
    out
}

/// What a file is fetched and checked by. Its number is its place in [`Today::pieces`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Piece {
    pub entry: Entry,
    pub of: Of,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Of {
    /// Shape or placements of a group. Its ball, error and step are in the front, by the same number.
    Group(u32),
    /// Live values of a group, for its near page, and in coarse steps for its look from close by.
    Near(u32),
    Tile(u32),
    Solid(u32),
}

/// Why something couldn't be made.
#[derive(Clone, Debug, PartialEq)]
pub enum Trouble {
    /// The closure's own error.
    Read(String),
    /// This piece isn't what it should be. Fetch it again.
    Piece(u32, Error),
    /// The file itself is wrong, or the question.
    Bad(Error),
}
impl From<Error> for Trouble {
    fn from(e: Error) -> Self {
        Self::Bad(e)
    }
}
impl std::fmt::Display for Trouble {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Read(e) => write!(f, "{e}"),
            Self::Piece(n, e) => write!(f, "piece {n}: {e}"),
            Self::Bad(e) => write!(f, "{e}"),
        }
    }
}
type Done<T> = std::result::Result<T, Trouble>;
/// Fills a buffer from this byte of the file on.
pub type Read<'a> = dyn FnMut(u64, &mut [u8]) -> std::result::Result<(), String> + 'a;

/// A group in memory.
struct Held {
    zone: u32,
    key: u32,
    used: u64,
    bytes: usize,
    group: Group,
    /// How its points were come to, for its near part.
    ways: Option<Ways>,
    /// By `packing::LINKED`: no other group may be read with this one in view.
    linked: bool,
}

/// A [`Piece`] as it is kept, in half the room: a large zone has 90,000.
#[derive(Clone, Copy)]
struct Lies {
    offset: u32,
    /// Its length, and in the upper 4 bits its packing.
    len: u32,
    check: u32,
    /// The number in [`Of`], and in the upper 2 bits which of them.
    of: u32,
}
impl Lies {
    fn new(entry: &Entry, of: Of) -> Result<Self> {
        let offset = u32::try_from(entry.offset).map_err(|_| Error::Bad("a pack beyond 4 GB"))?;
        let (kind, number) = match of {
            Of::Group(n) => (0, n),
            Of::Near(n) => (1, n),
            Of::Tile(n) => (2, n),
            Of::Solid(n) => (3, n),
        };
        if entry.len >> 28 != 0 || entry.packing >> 4 != 0 || number >> 30 != 0 {
            return Err(Error::Bad("a pack's entry"));
        }
        Ok(Self { offset, len: entry.len | (entry.packing as u32) << 28, check: entry.check, of: kind << 30 | number })
    }
    fn piece(&self) -> Piece {
        let number = self.of & (u32::MAX >> 2);
        let of = match self.of >> 30 {
            0 => Of::Group(number),
            1 => Of::Near(number),
            2 => Of::Tile(number),
            _ => Of::Solid(number),
        };
        let (len, packing) = (self.len & (u32::MAX >> 4), (self.len >> 28) as u8);
        Piece { entry: Entry { offset: self.offset as u64, len, check: self.check, packing }, of }
    }
}

/// What is asked of a group once the zone is open. All else about it stands in the front.
#[derive(Clone, Copy)]
struct Brief {
    model: u16,
    clusters: u16,
    /// Where the coarser groups of its own model begin in `Today::coarser`, and in the upper 8 bits how many there are.
    /// `COPIES` for placements.
    coarser: u32,
    /// The first of its pages, and in the upper 8 bits how many there are.
    pages: u32,
}
const COPIES: u32 = u32::MAX;

fn briefs(groups: &Groups, made: &[crate::types::Group]) -> Result<(Vec<Brief>, Vec<u16>)> {
    let (mut out, mut coarser) = (Vec::with_capacity(groups.records.len()), Vec::new());
    for ((g, r), whole) in groups.records.iter().enumerate().zip(made) {
        let from = coarser.len();
        let copies = r.flags & group_flags::BATCH != 0;
        if !copies {
            let own = |p: &&u16| groups.records[**p as usize].model == r.model;
            coarser.extend(groups.parents(g as u32).iter().filter(own));
        }
        let many = coarser.len() - from;
        if from >> 24 != 0 || many > 254 {
            return Err(Error::Bad("too many parents"));
        }
        if whole.first_page >> 24 != 0 || whole.page_count > 255 {
            return Err(Error::Bad("too many pages"));
        }
        let coarser = if copies { COPIES } else { from as u32 | (many as u32) << 24 };
        let pages = whole.first_page | (whole.page_count as u32) << 24;
        out.push(Brief { model: r.model, clusters: r.clusters as u16, coarser, pages });
    }
    coarser.shrink_to_fit();
    Ok((out, coarser))
}

/// The page table as a shard has it.
enum Pages {
    /// In the front that `open` returned too: where in it both parts lie.
    Front(Arc<Vec<u32>>, [Range<usize>; 2]),
    /// For the cook, which changes them: see [`Today::count`].
    Own(Vec<PageEntry>),
}

/// What of a [`PageEntry`] it takes to make the page and to check it, in a third of the room. Near pages have no row of their
/// own: they say what their owners do.
#[derive(Clone, Copy)]
struct Lean {
    near_page: u32,
    first_group: u16,
    group_count: u16,
    /// Clusters, points and triangles.
    counts: [u16; 3],
    /// The step, and `PINNED_ROW` and `COPIES_ROW`.
    what: u8,
    space: u8,
}
const PINNED_ROW: u8 = 1 << 6;
const COPIES_ROW: u8 = 1 << 7;
const _: () = assert!(STEPS <= PINNED_ROW && size_of::<Lean>() == 16);

impl Lean {
    fn of(e: &PageEntry) -> Result<Self> {
        let pinned = if e.flags & page_flags::PINNED != 0 { PINNED_ROW } else { 0 };
        let copies = if e.kind == page_kind::INSTANCES { COPIES_ROW } else { 0 };
        Ok(Self {
            near_page: e.near_page,
            // `Front::parse` takes no file with more groups.
            first_group: u16::try_from(e.first_group).map_err(|_| Error::Bad("page rows"))?,
            group_count: e.group_count,
            counts: [e.cluster_count, e.point_count, e.triangle_count],
            what: e.tier | pinned | copies,
            space: e.space,
        })
    }
    fn entry(&self) -> PageEntry {
        let [cluster_count, point_count, triangle_count] = self.counts;
        PageEntry {
            near_page: self.near_page,
            first_group: self.first_group.into(),
            group_count: self.group_count,
            cluster_count,
            point_count,
            triangle_count,
            kind: if self.what & COPIES_ROW != 0 { page_kind::INSTANCES } else { page_kind::GEOMETRY },
            tier: self.what & (PINNED_ROW - 1),
            flags: if self.what & PINNED_ROW != 0 { page_flags::PINNED } else { 0 },
            space: self.space,
            ..Default::default()
        }
    }
}

/// Pages of one step and sort: first those with rows, then the near ones of them.
#[derive(Clone, Copy)]
struct RowRun {
    first_page: u32,
    first_row: u32,
    first_near: u32,
}

/// The page table, as short as it gets.
#[derive(Default)]
struct Rows {
    rows: Vec<Lean>,
    /// By row: which cluster of its first group is its first one.
    first_cluster: Vec<u16>,
    /// The rows that have near pages, in the order of those.
    near: Vec<u32>,
    runs: Vec<RowRun>,
}
enum Place {
    Row(usize),
    /// The near page of this row.
    Near(usize),
}
impl Rows {
    fn len(&self) -> usize {
        self.rows.len() + self.near.len()
    }
    /// Begins a run of so many rows. Tells the number of its first page.
    fn begin(&mut self) -> u32 {
        let run = RowRun { first_page: self.len() as u32, first_row: self.rows.len() as u32, first_near: self.near.len() as u32 };
        self.runs.push(run);
        run.first_page
    }
    fn place(&self, page: u32) -> Option<Place> {
        let at = self.runs.partition_point(|r| r.first_page <= page).checked_sub(1)?;
        let (run, next) = (self.runs[at], self.runs.get(at + 1));
        let i = (page - run.first_page) as usize;
        let rows = next.map_or(self.rows.len(), |n| n.first_row as usize) - run.first_row as usize;
        let near = next.map_or(self.near.len(), |n| n.first_near as usize) - run.first_near as usize;
        match i.checked_sub(rows) {
            None => Some(Place::Row(run.first_row as usize + i)),
            Some(k) if k < near => Some(Place::Near(self.near[run.first_near as usize + k] as usize)),
            Some(_) => None,
        }
    }
    /// What the page table says of a page, but for its ball, its error and its segment.
    fn entry(&self, page: u32) -> Option<PageEntry> {
        let row = match self.place(page)? {
            Place::Row(row) => return Some(self.rows[row].entry()),
            Place::Near(row) => row,
        };
        let e = self.rows[row].entry();
        let run = self.runs[self.runs.partition_point(|r| r.first_row as usize <= row) - 1];
        Some(PageEntry {
            near_page: NONE,
            first_group: run.first_page + (row as u32 - run.first_row),
            point_count: e.point_count,
            kind: page_kind::NEAR,
            tier: e.tier,
            flags: e.flags,
            space: e.space,
            ..Default::default()
        })
    }
    fn first_cluster(&self, page: u32) -> u16 {
        match self.place(page) {
            Some(Place::Row(row)) => self.first_cluster[row],
            _ => 0,
        }
    }
    fn bytes(&self) -> usize {
        size_of_val(&self.rows[..]) + size_of_val(&self.first_cluster[..]) + size_of_val(&self.near[..]) + size_of_val(&self.runs[..])
    }
}

/// Which bytes of a front are these records.
fn place(front: &[u8], rows: &[PageEntry]) -> Range<usize> {
    let rows: &[u8] = cast_slice(rows);
    let from = if rows.is_empty() { 0 } else { rows.as_ptr().addr() - front.as_ptr().addr() };
    from..from + rows.len()
}

pub struct Today {
    pub head: ZoneHead,
    /// The file has fields of plants, but `read` had none yet: it was opened without them.
    pub lacks_plants: bool,
    pieces: Vec<Lies>,
    /// By group: the pieces of its shape and of its near part, or `NONE`.
    of_group: Vec<[u32; 2]>,
    first_tile: u32,
    first_solid: u32,
    groups: Vec<Brief>,
    coarser: Vec<u16>,
    rows: Rows,
    /// Only after [`Self::open`], and until [`Self::let_go`].
    pages: Option<Pages>,
    kit: Kit,
    pub maker: Maker,
    stored: Vec<u8>,
}

/// The grid that the points of a model lie on.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
struct Grid {
    origin: [f32; 3],
    log2: i32,
}

/// What all pages of a zone are made with. It is small, so a worker can have it without opening the zone.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Kit {
    models: Vec<Grid>,
    materials: Vec<Material>,
    tints: Vec<[f32; 4]>,
    spaces: Vec<Space>,
    lights: Vec<Light>,
    live: Vec<LiveValue>,
}
impl Kit {
    /// For the way to another worker.
    pub fn to_words(&self) -> Vec<u32> {
        fn put<T: Pod>(out: &mut Vec<u32>, list: &[T]) {
            out.push(list.len() as u32);
            out.extend_from_slice(cast_slice(list));
        }
        let mut out = Vec::new();
        put(&mut out, &self.models);
        put(&mut out, &self.materials);
        put(&mut out, &self.tints);
        put(&mut out, &self.spaces);
        put(&mut out, &self.lights);
        put(&mut out, &self.live);
        out
    }
    pub fn from_words(mut words: &[u32]) -> Option<Self> {
        fn take<T: Pod>(from: &mut &[u32]) -> Option<Vec<T>> {
            let (n, rest) = from.split_first()?;
            let (list, rest) = rest.split_at_checked((*n as usize).checked_mul(size_of::<T>() / 4)?)?;
            *from = rest;
            let mut out = vec![T::zeroed(); *n as usize];
            cast_slice_mut::<T, u32>(&mut out).copy_from_slice(list);
            Some(out)
        }
        let w = &mut words;
        let kit = Self {
            models: take(w)?,
            materials: take(w)?,
            tints: take(w)?,
            spaces: take(w)?,
            lights: take(w)?,
            live: take(w)?,
        };
        w.is_empty().then_some(kit)
    }
}

// Here and not in check.rs, because every change of that file makes all players fetch their tables again: see the
// client's build.rs.
#[allow(clippy::derivable_impls)]
impl Default for PageLimits {
    fn default() -> Self {
        Self { groups: 0, materials: 0, spaces: 0, models: 0, movers: 0 }
    }
}
impl PartialEq for PageLimits {
    fn eq(&self, o: &Self) -> bool {
        let all = |l: &Self| [l.groups, l.materials, l.spaces, l.models, l.movers];
        all(self) == all(o)
    }
}

/// A group that a page takes: one of its own, or a coarser one that those turn into.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
struct Member {
    group: u32,
    model: u16,
    clusters: u16,
    /// `NOT_COPIES`, or 0 if nothing can turn into it.
    flags: u32,
    /// Its shape and its near part among the packs of the order, or `NONE`.
    packs: [u32; 2],
}
const NOT_COPIES: u32 = 1;

/// A pack that a page takes. `at` is where the closure finds it: in the file, or in what came with the order.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct Pack {
    pub at: crate::U64,
    pub len: u32,
    pub number: u32,
    check: u32,
    packing: u32,
}
impl Pack {
    fn entry(&self) -> Entry {
        Entry { offset: self.at.get(), len: self.len, check: self.check, packing: self.packing as u8 }
    }
}

/// All that a [`Maker`] must know to make one page.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Order {
    page: u32,
    /// The page wanted is the near page of this one.
    near: bool,
    owner: PageEntry,
    first_cluster: u16,
    /// The page's own groups first.
    members: Vec<Member>,
    pub packs: Vec<Pack>,
}
const ORDER_HEAD: usize = 4;
impl Order {
    /// The number of the page.
    pub fn page(&self) -> u32 {
        self.page
    }
    /// For the way to another worker.
    pub fn put(&self, out: &mut Vec<u32>) {
        let counts = self.members.len() as u32 | (self.packs.len() as u32) << 16;
        out.extend([self.page, self.near as u32, self.first_cluster as u32, counts]);
        out.extend_from_slice(cast_slice(&[self.owner]));
        out.extend_from_slice(cast_slice(&self.members));
        out.extend_from_slice(cast_slice(&self.packs));
    }
    /// Reads what [`Self::put`] wrote, and moves `from` past it.
    pub fn take(from: &mut &[u32]) -> Option<Self> {
        fn list<T: Pod>(from: &mut &[u32], n: usize) -> Option<Vec<T>> {
            let (words, rest) = from.split_at_checked(n * size_of::<T>() / 4)?;
            *from = rest;
            let mut out = vec![T::zeroed(); n];
            cast_slice_mut::<T, u32>(&mut out).copy_from_slice(words);
            Some(out)
        }
        let (&[page, near, first_cluster, counts], rest) = from.split_first_chunk::<ORDER_HEAD>()?;
        *from = rest;
        Some(Self {
            page,
            near: near == 1,
            first_cluster: first_cluster as u16,
            owner: *list::<PageEntry>(from, 1)?.first()?,
            members: list(from, counts as usize & 0xffff)?,
            packs: list(from, counts as usize >> 16)?,
        })
    }
}

/// Makes pages. Keep one for each worker, for all zones: opened groups stay for the next page, and buffers are
/// reused.
pub struct Maker {
    /// Bytes of opened groups that stay in memory for the next page.
    pub room: usize,
    held: Vec<Held>,
    clock: u64,
    spare: Vec<Group>,
    unpacker: Unpacker,
    stored: Vec<u8>,
    batch: Batch,
    work: Work,
}
impl Default for Maker {
    fn default() -> Self {
        Self {
            room: 16 << 20,
            held: Vec::new(),
            clock: 0,
            spare: Vec::new(),
            unpacker: Unpacker::default(),
            stored: Vec::new(),
            batch: Batch::default(),
            work: Work::default(),
        }
    }
}

/// One point of a page before its texture place is known in the page's own steps.
#[derive(Clone, Copy, Default)]
struct Seen {
    /// Without a target and without u and v.
    point: Point,
    uv: [f64; 2],
    frame: u16,
    near: [u16; 8],
    /// Its colour is finished light.
    lit: bool,
}
/// How the texture places of a material are kept on a page.
#[derive(Clone, Copy)]
struct Frame {
    material: u16,
    low: [f64; 2],
    high: [f64; 2],
    /// Log2 of the finest step that any of them comes in.
    fine: i8,
    log2: i8,
    from: [f32; 2],
}
#[derive(Default)]
struct Work {
    own: Vec<Seen>,
    /// What each own point becomes: one of the points themselves, or `NONE` for one of `ends`.
    ends: Vec<Seen>,
    /// By own point: its number if it stays, or a number in `ends` with the top bit set.
    to: Vec<u32>,
    clusters: Vec<Cluster>,
    tris: Vec<[u8; 4]>,
    frames: Vec<Frame>,
    ghosts: Vec<u32>,
    /// Which point of which group, for a cluster of which look, is which of `ends`.
    seen: Vec<(u64, u32)>,
    /// The lamps of clusters that so many reach that the renderer may leave some out.
    crowds: Vec<[u16; SHOWN]>,
    table: Vec<u16>,
}
/// Ends in one place become one on a full page only if they say the same: this many steps of a normal, of which 127
/// are 90 degrees, 255ths of light and colour, and 4096ths of a texture.
/// They are rounded already, so any step here would come on top. If that isn't enough, the cook spreads the page's
/// clusters over two.
const CLOSE: [u32; 4] = [0; 4];

/// Everything about a point, from its group and its near part together.
#[derive(Clone, Copy, Default)]
struct Raw {
    has: u8,
    p: group::Point,
    uv: [f64; 2],
    author: [f32; 4],
    extra: [f32; 4],
}

impl Today {
    /// Opens a zone file. `read` is asked for everything but the packs, in the order of the file.
    /// Returns the front of a shard with the same groups and pages too.
    pub fn open(read: &mut Read<'_>, size: u64) -> Done<(Arc<Vec<u32>>, Self)> {
        Self::open_as(read, size, true)
    }
    /// The same, but that front lacks its table of pages, which was half of it, so only `Shard::parse_unpaged` takes it. Whoever
    /// opens a zone to draw it asks [`Self::entry`] instead.
    pub fn open_unpaged(read: &mut Read<'_>, size: u64) -> Done<(Arc<Vec<u32>>, Self)> {
        Self::open_as(read, size, false)
    }
    fn open_as(read: &mut Read<'_>, size: u64, paged: bool) -> Done<(Arc<Vec<u32>>, Self)> {
        let mut start = vec![0u32; (size.min(FIRST_BLOCK as u64) as usize).div_ceil(4)];
        let len = size.min(FIRST_BLOCK as u64) as usize;
        read(0, &mut cast_slice_mut(&mut start)[..len]).map_err(Trouble::Read)?;
        let front = Front::parse(&cast_slice(&start)[..len])?;
        if front.head.file_len.get() != size {
            return Err(Error::Short("whole file").into());
        }
        let mut unpacker = Unpacker::default();
        let mut stored = Vec::new();
        let mut open = |tag, step| -> Done<Vec<u32>> {
            let mut out = Vec::new();
            if let Some(p) = front.find(tag, step) {
                stored.resize(p.stored as usize, 0);
                read(p.offset.get(), &mut stored).map_err(Trouble::Read)?;
                front.unpack(p, &stored, &mut unpacker, &mut out)?;
            }
            Ok(out)
        };
        let look = open(part::LOOK, 0)?;
        let look: &[Look] = cast_slice(&look);
        let far = look.first().ok_or(Error::Bad("look from afar"))?.far;
        let mut groups = Groups::default();
        // Room for all at once: a list that grows leaves holes as large as itself in a memory that never shrinks.
        let many = |tag| front.parts.iter().filter(|p| p.tag == tag).map(|p| p.count as usize).sum::<usize>().min(size as usize / 64);
        let mut pieces = Vec::with_capacity(many(part::PACK));
        let mut of_group = Vec::with_capacity(many(part::GRUP));
        groups.records.reserve_exact(many(part::GRUP));
        let (mut first_tile, mut first_solid) = (0, 0);
        for step in (0..STEPS).rev().chain([TILES, SOLIDS]) {
            let first = groups.records.len();
            if let Some(p) = front.find(part::GRUP, step) {
                groups.add(&front, p, &open(part::GRUP, step)?)?;
            }
            let (Some(p), Some(data)) = (front.find(part::PACK, step), front.find(part::DATA, step)) else { continue };
            let raw = open(part::PACK, step)?;
            let list = Entries::of(p, data, &raw)?;
            let base = pieces.len() as u32;
            let records = &groups.records[first..];
            let mut owners = vec![0; list.len().saturating_sub(records.len())];
            for (i, r) in records.iter().enumerate() {
                let near = if r.near == NO_NEAR { NONE } else { base + records.len() as u32 + r.near as u32 };
                if let Some(o) = owners.get_mut(r.near as usize) {
                    *o = (first + i) as u32;
                }
                of_group.push([base + i as u32, near]);
            }
            match step {
                TILES => first_tile = base,
                SOLIDS => first_solid = base,
                _ => {}
            }
            let mut good = Ok(());
            list.each(|i, entry| {
                let of = match step {
                    TILES => Of::Tile(i as u32),
                    SOLIDS => Of::Solid(i as u32),
                    _ if i < records.len() => Of::Group((first + i) as u32),
                    _ => Of::Near(owners[i - records.len()]),
                };
                match Lies::new(&entry, of) {
                    Ok(lies) => pieces.push(lies),
                    Err(e) => good = Err(e),
                }
            });
            good?;
        }
        let page = front.find(part::PAGE, 0).ok_or(Error::MissingChunk(part::PAGE))?;
        let page_part = open(part::PAGE, 0)?;
        let (tables, more) = (open(part::TABL, 0)?, open(part::MORE, 0)?);
        // They come last, and nobody sees them from afar.
        let (fields, lacks_plants) = match open(part::FELD, 0) {
            Err(Trouble::Read(_)) => (Vec::new(), true),
            fields => (fields?, false),
        };
        // Each is as large as the largest part. An opened zone lives as long as the visit, so it keeps no room
        // that it doesn't need.
        drop((unpacker, stored));
        let (near, more) = (Bundle::parse(cast_slice(&tables))?, Bundle::parse(cast_slice(&more))?);
        let things = Things::of(near, more, fields_of(&fields))?;
        things.check(front.head.tiles)?;

        let bytes: &[u8] = cast_slice(&page_part);
        let count = page.count as usize;
        let sizes = [count * size_of::<Row>(), groups.records.len() * 16, things.materials.len() * 8];
        if page.lanes as usize != size_of::<Row>() || bytes.len() != sizes.iter().sum::<usize>().next_multiple_of(4) {
            return Err(Error::Bad("length of the part PAGE").into());
        }
        let (rows, rest) = bytes.split_at(sizes[0]);
        let (balls, rest) = rest.split_at(sizes[1]);
        let halves: &[u16] = cast_slice(balls);
        let n = groups.records.len();
        let ball = |g: usize| -> [f32; 4] {
            std::array::from_fn(|k| {
                f32::from_bits((halves[2 * k * n + g] as u32) << 16 | halves[(2 * k + 1) * n + g] as u32)
            })
        };
        let tints: &[[u16; 4]] = cast_slice(&rest[..sizes[2]]);
        let tints = tints.iter().map(|t| t.map(half::decode)).collect();
        let made = tables_of(front.head, &groups, cast_slice(rows), &ball, near, paged)?;
        drop(page_part);
        let solid_len = pieces[first_solid as usize..].iter().map(Lies::piece).filter(|p| matches!(p.of, Of::Solid(_)));
        let solid_len: u64 = solid_len.map(|p| p.entry.len as u64).sum();
        let (briefs, coarser) = briefs(&groups, &made.groups)?;
        drop(groups);
        let words = Arc::new(made.front(front.head, &far, &things, more, solid_len)?);
        let pages = paged.then(|| {
            let bytes: &[u8] = cast_slice(&words);
            let table = crate::Shard::parse_front(bytes)?.tables.pages;
            Ok::<_, Error>(Pages::Front(words.clone(), [table.far, table.near].map(|rows| place(bytes, rows))))
        });
        let pages = pages.transpose()?;
        pieces.shrink_to_fit();
        of_group.shrink_to_fit();
        let today = Self {
            head: *front.head,
            lacks_plants,
            pieces,
            of_group,
            first_tile,
            first_solid,
            groups: briefs,
            coarser,
            rows: made.rows,
            pages,
            kit: Kit {
                models: made.models.iter().map(|m| Grid { origin: m.origin, log2: m.grid_log2 }).collect(),
                materials: things.materials.to_vec(),
                tints,
                spaces: things.spaces.to_vec(),
                lights: things.lights.to_vec(),
                live: things.live.to_vec(),
            },
            maker: Maker::default(),
            stored: Vec::new(),
        };
        Ok((words, today))
    }

    /// Everything that is fetched by itself, coarse first. Pieces of one step lie side by side.
    pub fn pieces(&self) -> impl ExactSizeIterator<Item = Piece> {
        self.pieces.iter().map(Lies::piece)
    }
    pub fn piece(&self, number: u32) -> Option<Piece> {
        self.pieces.get(number as usize).map(Lies::piece)
    }
    pub fn group_count(&self) -> u32 {
        self.groups.len() as u32
    }
    /// How many pages there are, near ones too.
    pub fn page_count(&self) -> u32 {
        self.rows.len() as u32
    }
    /// Whether the front that came along has its table of pages.
    pub fn is_paged(&self) -> bool {
        self.pages.is_some()
    }
    /// The page table, as in the front. Empty after [`Self::open_unpaged`] and [`Self::let_go`].
    pub fn pages(&self) -> Split<'_, PageEntry> {
        match &self.pages {
            Some(Pages::Front(front, places)) => {
                let front: &[u8] = cast_slice(front);
                let [far, near] = [0, 1].map(|k| cast_slice(&front[places[k].clone()]));
                Split { far, near }
            }
            Some(Pages::Own(own)) => Split { far: own, near: &[] },
            None => Split { far: &[], near: &[] },
        }
    }
    /// Lets go of the front, for whoever has read all else in it. From now on [`Self::entry`] knows neither the
    /// ball of a page nor its error nor its segment.
    pub fn let_go(&mut self) {
        self.pages = None;
    }
    /// What the page table says of a page.
    pub fn entry(&self, page: u32) -> Option<PageEntry> {
        match &self.pages {
            None => self.rows.entry(page),
            Some(_) => self.pages().get(page).copied(),
        }
    }
    /// The pages of a group, but for the near ones.
    pub fn pages_of(&self, group: u32) -> Option<Range<u32>> {
        let at = self.groups.get(group as usize)?.pages;
        let first = at & (u32::MAX >> 8);
        Some(first..first + (at >> 24))
    }
    /// How many bytes it holds, but for the kit.
    pub fn bytes(&self) -> usize {
        let pages = self.rows.bytes() + size_of::<PageEntry>() * self.pages().len();
        let groups = size_of_val(&self.groups[..]) + size_of_val(&self.of_group[..]) + size_of_val(&self.coarser[..]);
        pages + groups + size_of_val(&self.pieces[..])
    }
    /// The coarser groups of a group that are of its own model.
    fn coarser(&self, group: u32) -> impl Iterator<Item = u32> {
        let at = match self.groups[group as usize].coarser {
            COPIES => 0,
            at => at,
        };
        let from = (at & (u32::MAX >> 8)) as usize;
        self.coarser[from..from + (at >> 24) as usize].iter().map(|&g| g as u32)
    }
    pub fn tile_piece(&self, tile: u32) -> Option<u32> {
        (tile < self.head.tiles).then(|| self.first_tile + tile)
    }
    pub fn solid_piece(&self, page: u32) -> Option<u32> {
        (page < self.head.solid_pages).then(|| self.first_solid + page)
    }
    /// The page whose clusters a near page belongs to, or the page itself.
    fn owner(&self, page: u32) -> Result<(u32, PageEntry)> {
        const NONE_SUCH: Error = Error::Bad("no such page");
        let e = self.entry(page).ok_or(NONE_SUCH)?;
        if e.kind != page_kind::NEAR {
            return Ok((page, e));
        }
        Ok((e.first_group, self.entry(e.first_group).ok_or(NONE_SUCH)?))
    }
    /// Adds the pieces that [`Self::page`] reads for a page to `out`: those of its groups, and of the coarser
    /// groups that they turn into. Some may not be read after all. The page and its near page need the same.
    pub fn needs(&self, page: u32, out: &mut Vec<u32>) -> Result<()> {
        let (_, e) = self.owner(page)?;
        for g in e.first_group..e.first_group + e.group_count as u32 {
            out.extend(self.of_group[g as usize].iter().filter(|p| **p != NONE));
            if e.kind == page_kind::GEOMETRY {
                for p in self.coarser(g) {
                    out.extend(self.of_group[p as usize].iter().filter(|p| **p != NONE));
                }
            }
        }
        out.sort_unstable();
        out.dedup();
        Ok(())
    }
    /// Checks the bytes of a piece that was fetched.
    pub fn check(&self, piece: u32, stored: &[u8]) -> Result<()> {
        let e = self.piece(piece).ok_or(Error::Bad("no such piece"))?.entry;
        if stored.len() != e.len as usize {
            return Err(Error::Short("pack"));
        }
        e.check(piece, stored)
    }

    fn fetch(&mut self, piece: u32, read: &mut Read<'_>) -> Done<Entry> {
        let e = self.piece(piece).ok_or(Error::Bad("no such piece"))?.entry;
        self.stored.resize(e.len as usize, 0);
        read(e.offset, &mut self.stored).map_err(Trouble::Read)?;
        Ok(e)
    }

    pub fn tile(&mut self, tile: u32, read: &mut Read<'_>, out: &mut [u8]) -> Done<()> {
        let pack = self.tile_pack(tile).ok_or(Error::Bad("no such texture tile"))?;
        self.maker.tile(&pack, Blocks::Astc, read, out)
    }
    /// What [`Maker::tile`] takes to make a tile.
    pub fn tile_pack(&self, tile: u32) -> Option<Pack> {
        self.tile_piece(tile).map(|piece| self.pack(piece))
    }
    fn pack(&self, number: u32) -> Pack {
        let e = self.pieces[number as usize].piece().entry;
        Pack { at: crate::U64::new(e.offset), len: e.len, number, check: e.check, packing: e.packing as u32 }
    }
    /// The bytes of a solid page as `Solid::unpack` takes them.
    pub fn solid(&mut self, page: u32, read: &mut Read<'_>) -> Done<&[u8]> {
        let piece = self.solid_piece(page).ok_or(Error::Bad("no such solid page"))?;
        self.fetch(piece, read)?;
        self.check(piece, &self.stored).map_err(|e| Trouble::Piece(piece, e))?;
        Ok(&self.stored)
    }

    pub fn kit(&self) -> &Kit {
        &self.kit
    }
    /// For whoever keeps it elsewhere. After that [`Self::page`] makes no pages any more, only [`Maker::page`] does.
    pub fn take_kit(&mut self) -> Kit {
        std::mem::take(&mut self.kit)
    }
    /// What one page takes. Its packs lie where the file has them.
    pub fn order(&self, page: u32) -> Result<Order> {
        let (owner, of) = self.owner(page)?;
        let mut order = Order {
            page,
            near: page != owner,
            owner: of,
            first_cluster: self.rows.first_cluster(owner),
            members: Vec::with_capacity(8),
            packs: Vec::with_capacity(16),
        };
        let own = of.first_group..of.first_group + of.group_count as u32;
        own.clone().for_each(|g| self.member(&mut order, g));
        if of.kind == page_kind::GEOMETRY {
            for g in own {
                for p in self.coarser(g) {
                    if order.members.iter().all(|m| m.group != p) {
                        self.member(&mut order, p);
                    }
                }
            }
        }
        Ok(order)
    }
    fn member(&self, order: &mut Order, group: u32) {
        let r = &self.groups[group as usize];
        let packs = self.of_group[group as usize].map(|number| {
            if number == NONE {
                return NONE;
            }
            order.packs.push(self.pack(number));
            order.packs.len() as u32 - 1
        });
        let flags = if r.coarser == COPIES { 0 } else { NOT_COPIES };
        order.members.push(Member { group, model: r.model, clusters: r.clusters, flags, packs });
    }

    /// Makes one page as an old file has it, or a near page.
    pub fn page(&mut self, page: u32, read: &mut Read<'_>, out: &mut [u32; PAGE_WORDS]) -> Done<()> {
        let order = self.order(page)?;
        self.maker.page(0, &self.kit, &order, read, out)
    }
}

impl Maker {
    /// Opens a texture tile, with its blocks as the card reads them.
    pub fn tile(&mut self, pack: &Pack, blocks: Blocks, read: &mut Read<'_>, out: &mut [u8]) -> Done<()> {
        self.stored.resize(pack.len as usize, 0);
        read(pack.at.get(), &mut self.stored).map_err(Trouble::Read)?;
        let raw = self.unpacker.tile(pack.number, &pack.entry(), &self.stored, blocks).map_err(|e| Trouble::Piece(pack.number, e))?;
        if raw.len() != PAGE_SIZE || out.len() != PAGE_SIZE {
            return Err(Trouble::Piece(pack.number, Error::Bad("length of a texture tile")));
        }
        out.copy_from_slice(raw);
        Ok(())
    }

    /// Makes sure that a member's shape, or its near part, is in memory.
    fn hold(&mut self, zone: u32, order: &Order, m: &Member, near: bool, read: &mut Read<'_>) -> Done<()> {
        let key = m.group * 2 + near as u32;
        if let Some(h) = self.held.iter_mut().find(|h| (h.zone, h.key) == (zone, key)) {
            h.used = self.clock;
            return Ok(());
        }
        let pack = order.packs.get(m.packs[near as usize] as usize).ok_or(Error::Bad("order"))?;
        let (piece, e) = (pack.number, pack.entry());
        self.stored.resize(e.len as usize, 0);
        read(e.offset, &mut self.stored).map_err(Trouble::Read)?;
        let mut to = self.spare.pop().unwrap_or_default();
        let base = near.then(|| self.held.iter().find(|h| (h.zone, h.key) == (zone, key - 1))).flatten();
        let good = match base {
            Some(b) => self.unpacker.near(piece, &e, &self.stored, (&b.group, b.ways.as_ref()), &mut to).map(|()| None),
            None if near => Err(Error::Bad("order")),
            None => {
                let own = |h: &&Held| h.zone == zone && h.key & 1 == 0 && !h.linked;
                let above: Vec<Above> = match e.packing {
                    packing::LINKED => self.held.iter().filter(own).map(|h| Above { number: (h.key / 2) as u16, group: &h.group }).collect(),
                    _ => vec![],
                };
                self.unpacker.base(piece, &e, &self.stored, &above, &mut to)
            }
        };
        let base = base.map(|b| &b.group);
        let good = good.and_then(|ways| {
            let same = base.is_none_or(|b| {
                let pairs = b.clusters.iter().zip(&to.clusters);
                b.clusters.len() == to.clusters.len() && pairs.into_iter().all(|(b, n)| n.points == 0 || n.points == b.points)
            });
            if same && (to.kind == group::Kind::Near) == near { Ok(ways) } else { Err(Error::Bad("near part")) }
        });
        let ways = match good {
            Ok(ways) => ways,
            Err(e) => {
                self.spare.push(to);
                return Err(Trouble::Piece(piece, e));
            }
        };
        let bytes = to.points.capacity() * size_of::<group::Point>() + to.corners.capacity() + ways.as_ref().map_or(0, Ways::bytes) + 1024;
        self.held.push(Held { zone, key, used: self.clock, bytes, group: to, ways, linked: e.packing == packing::LINKED });
        Ok(())
    }
    /// Lets go of what was used longest ago, but never of what this page needs.
    fn let_go(&mut self) {
        let mut all: usize = self.held.iter().map(|h| h.bytes).sum();
        while all > self.room {
            let old = self.held.iter().enumerate().min_by_key(|(_, h)| h.used);
            let Some((i, _)) = old.filter(|(_, h)| h.used < self.clock) else { return };
            let h = self.held.swap_remove(i);
            all -= h.bytes;
            if self.spare.len() < 8 {
                self.spare.push(h.group);
            }
        }
    }

    /// Makes the page of an order. `zone` is any number that this worker knows the zone by; `read` gets the
    /// places that the order's packs name.
    pub fn page(&mut self, zone: u32, kit: &Kit, order: &Order, read: &mut Read<'_>, out: &mut [u32; PAGE_WORDS]) -> Done<()> {
        let of = &order.owner;
        out.fill(0);
        let own = order.members.get(..of.group_count as usize).ok_or(Error::Bad("order"))?;
        if of.kind == page_kind::INSTANCES {
            return self.placements(order, read, out);
        }
        self.clock += 1;
        // Linked groups are read with those that they lead into in view, so those come first.
        let linked = |m: &Member| order.packs.get(m.packs[0] as usize).is_some_and(|p| p.entry().packing == packing::LINKED);
        let mut first = vec![];
        if own.iter().any(linked) {
            first.extend(order.members.iter().filter(|m| m.flags & NOT_COPIES != 0 && !linked(m)));
        }
        // More than they can name are none of theirs.
        if first.len() > own.len() * (group::MAX_GROUP_SLOTS + 1) {
            return Err(Error::Bad("order").into());
        }
        let good = first.into_iter().try_for_each(|m| self.hold(zone, order, m, false, read));
        let good = good.and_then(|()| self.members(zone, order, own, read));
        // Also after a fault: a zone full of them would fill the memory.
        self.let_go();
        good?;
        let mut w = std::mem::take(&mut self.work);
        let done = Sheet { zone, kit, order, held: &self.held }.gather(&mut w).and_then(|()| lay(&mut w, order, out));
        self.work = w;
        Ok(done?)
    }
    /// The groups of a page, and those that they turn into.
    fn members(&mut self, zone: u32, order: &Order, own: &[Member], read: &mut Read<'_>) -> Done<()> {
        for m in own {
            self.whole(zone, order, m, read)?;
            // What it turns into. A group names them itself, so nothing is read in vain.
            let key = m.group * 2;
            let slots = self.held.iter().find(|h| (h.zone, h.key) == (zone, key)).map_or(vec![], |h| h.group.slots.clone());
            for s in slots {
                let coarser = order.members.iter().find(|m| m.group == s.group as u32 && m.flags & NOT_COPIES != 0);
                let coarser = coarser.ok_or(Error::Bad("a group turns into one that isn't above it"))?;
                self.whole(zone, order, coarser, read)?;
            }
        }
        Ok(())
    }
    /// A group with its near part, if it has one.
    fn whole(&mut self, zone: u32, order: &Order, m: &Member, read: &mut Read<'_>) -> Done<()> {
        self.hold(zone, order, m, false, read)?;
        if m.packs[1] != NONE {
            self.hold(zone, order, m, true, read)?;
        }
        Ok(())
    }

    fn placements(&mut self, order: &Order, read: &mut Read<'_>, out: &mut [u32; PAGE_WORDS]) -> Done<()> {
        let (page, e) = (order.page, &order.owner);
        let pack = order.packs.first().ok_or(Error::Bad("order"))?;
        let (piece, entry) = (pack.number, pack.entry());
        self.stored.resize(entry.len as usize, 0);
        read(entry.offset, &mut self.stored).map_err(Trouble::Read)?;
        let line = self.unpacker.pack(piece, &entry, &self.stored);
        line.and_then(|l| self.batch.read_line(l)).map_err(|e| Trouble::Piece(piece, e))?;
        let b = &self.batch;
        let head = size_of::<PageHeader>();
        let at = head + b.runs.len() * size_of::<InstanceRun>();
        let end = at + b.list.len() * size_of::<Instance>();
        if end > PAGE_SIZE || b.list.len() != e.point_count as usize {
            return Err(Error::Bad("placements that don't fit their page").into());
        }
        let bytes: &mut [u8] = cast_slice_mut(&mut out[..]);
        let header = PageHeader {
            kind: page_kind::INSTANCES,
            version: 1,
            tier: e.tier,
            flags: 0,
            page,
            first_group: e.first_group,
            group_count: 1,
            cluster_count: b.runs.len() as u16,
            cluster_offset: head as u16,
            point_offset: at as u16,
            point_count: b.list.len() as u16,
            mover: b.mover,
            ..Default::default()
        };
        bytes[..head].copy_from_slice(bytemuck::bytes_of(&header));
        bytes[head..at].copy_from_slice(cast_slice(&b.runs));
        bytes[at..end].copy_from_slice(cast_slice(&b.list));
        Ok(())
    }
}

/// One page on the way: all that its clusters are put together from.
struct Sheet<'a> {
    zone: u32,
    kit: &'a Kit,
    order: &'a Order,
    held: &'a [Held],
}
impl Sheet<'_> {
    fn found(&self, group: u32) -> Result<(&Group, Option<&Group>)> {
        let get = |key| self.held.iter().find(|h| (h.zone, h.key) == (self.zone, key)).map(|h| &h.group);
        Ok((get(group * 2).ok_or(Error::Bad("a group that isn't there"))?, get(group * 2 + 1)))
    }

    /// Everything on a page, but for the numbers that depend on all of it.
    fn gather(&self, w: &mut Work) -> Result<()> {
        let e = &self.order.owner;
        w.own.clear();
        w.ends.clear();
        w.to.clear();
        w.clusters.clear();
        w.tris.clear();
        w.frames.clear();
        w.seen.clear();
        w.crowds.clear();
        w.seen.resize(1 << HASH_BITS, (0, NONE));
        w.frames.push(Frame {
            material: BAKED,
            low: [0.0; 2],
            high: [0.0; 2],
            fine: -GROUND_LOG2,
            log2: GROUND_LOG2,
            from: [0.0; 2],
        });
        let first = self.order.first_cluster as usize;
        for m in &self.order.members[..e.group_count as usize] {
            let g = m.group;
            let (base, near) = self.found(g)?;
            let count = match e.group_count {
                1 => e.cluster_count as usize,
                _ => m.clusters as usize,
            };
            let list = base.clusters.get(first..first + count).ok_or(Error::Bad("clusters of a page"))?;
            let model = self.kit.models.get(m.model as usize).ok_or(Error::Bad("order"))?;
            // Slots, and what lies behind them.
            let mut there: [Option<(&Group, Option<&Group>, usize)>; 16] = [None; 16];
            for (to, s) in there.iter_mut().zip(&base.slots) {
                let (b, n) = self.found(s.group as u32)?;
                *to = Some((b, n, s.bank as usize * group::BANK));
            }
            there[OWN as usize] = Some((base, near, 0));
            for (ci, c) in list.iter().enumerate() {
                self.cluster(w, g, model, first + ci, c, base, near, &there)?;
            }
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    fn cluster(
        &self,
        w: &mut Work,
        g: u32,
        model: &Grid,
        ci: usize,
        c: &group::Cluster,
        base: &Group,
        near: Option<&Group>,
        there: &[Option<(&Group, Option<&Group>, usize)>; 16],
    ) -> Result<()> {
        const BAD: Error = Error::Bad("cluster");
        let points = base.points_of(c);
        if points.is_empty() || c.triangles == 0 {
            return Err(BAD);
        }
        let live = near.map(|n| (&n.clusters[ci], n)).filter(|n| n.0.parts != 0);
        let has = c.parts | live.map_or(0, |n| n.0.parts);
        let space = self.kit.spaces.get(c.space as usize).ok_or(BAD)?;
        let row = match c.material {
            BAKED => None,
            m => Some(self.kit.materials.get(m as usize).ok_or(BAD)?),
        };
        let ball = base.ball(c);
        // Nothing but its finished light: seen from so far away that the renderer's own light isn't missed.
        let finished = has & parts::NORMAL == 0;
        let (material, mut flags) = (c.material, c.flags);
        if finished {
            flags |= cluster_flags::UNLIT;
        }
        let laid = flags & cluster_flags::HAS_UV != 0 && has & parts::UV != 0;
        // A page's clusters of one material share a frame, as long as its numbers can be as fine as each needs.
        let own = |k: usize| {
            let unit = 2f64.powi(live.map_or(c.uv_unit, |n| n.0.uv_unit) as i32);
            let list = live.filter(|n| n.0.parts & parts::UV != 0).map_or(points, |(c, n)| n.points_of(c));
            list.iter().map(|p| p.uv[k] as f64 * unit).fold([f64::MAX, f64::MIN], |[l, h], v| [l.min(v), h.max(v)])
        };
        let span = if laid { [own(0), own(1)] } else { [[0.0; 2]; 2] };
        let holds = |f: &Frame| {
            let unit = 2f64.powi(f.fine.min(live.map_or(c.uv_unit, |n| n.0.uv_unit)) as i32);
            (0..2).all(|k| f.high[k].max(span[k][1]) - f.low[k].min(span[k][0]) <= 65000.0 * unit)
        };
        let frame = match laid {
            false => 0,
            true => match w.frames.iter().skip(1).position(|f| f.material == material && holds(f)) {
                Some(i) => i + 1,
                None => {
                    let (low, high) = ([f64::MAX; 2], [f64::MIN; 2]);
                    w.frames.push(Frame { material, low, high, fine: i8::MAX, log2: 0, from: [0.0; 2] });
                    w.frames.len() - 1
                }
            },
        } as u16;
        let metal = row.filter(|m| m.kind == 0).map_or(0.0, |m| m.metal);
        let unlit = flags & cluster_flags::UNLIT != 0;
        // The lamps that a colour is worked back from, where all there is is finished light. That may be the
        // colour a point ends with alone: the coarser form can lack one where this one has it.
        let mut lamps: [&Light; SHOWN] = [&NO_LIGHT; SHOWN];
        let mut numbers = [u16::MAX; SHOWN];
        let mut lit = 0;
        if !unlit {
            for (i, l) in lamps_shown(&self.kit.lights, ball) {
                (lamps[lit], numbers[lit]) = (l, i as u16);
                lit += 1;
            }
        }
        // With fewer than the renderer's most, every lamp that reaches a point is there, whatever the cluster.
        // With as many, some may be left out, and then an end is only for clusters that leave out the same.
        let look = match (finished, unlit, lit == SHOWN) {
            (true, ..) => 2,
            (_, true, _) => 1,
            (.., false) => 0,
            _ => {
                let known = w.crowds.iter().position(|c| *c == numbers).unwrap_or_else(|| {
                    w.crowds.push(numbers);
                    w.crowds.len() - 1
                });
                u8::try_from(3 + known).map_err(|_| Error::Bad("too many clusters on a page"))?
            }
        };
        let tint = self.kit.tints.get(c.material as usize).copied().unwrap_or([1.0; 4]);
        let unit = 2f64.powi(model.log2);
        let start = model.origin.map(|v| v as f64 * unit);
        let mut see = |raw: &Raw, unit_of: i8| -> Result<Seen> {
            let p = &raw.p;
            // Whole steps of the grid, so that points of different pages are in the very same place.
            let shift = unit_of as i32 + model.log2 - p.fine_bits as i32;
            if !(0..=40).contains(&shift) {
                return Err(Error::Bad("place"));
            }
            let mut pos = [0u32; 3];
            for k in 0..3 {
                let v = ((p.place[k] as i64) << p.fine_bits | p.fine[k] as i64) << shift;
                let v = v - start[k] as i64;
                pos[k] = u32::try_from(v).ok().filter(|v| *v <= crate::point::COORD_MAX).ok_or(Error::Bad("place"))?;
            }
            let mut out = Point::new(pos, 0);
            let normal = p.normal.map(|v| ((v as i32 * 127 + 31 * (v as i32).signum()) / 63) as i8);
            let light = p.light.map(|v| ((v as u32 * 255 + 15) / 31) as u8);
            out.set_normal(normal);
            out.set_light(light);
            let color = if raw.has & parts::COLOR != 0 && !finished {
                p.color.map(|v| ((v as u32 * 255 + 31) / 63) as u8)
            } else if raw.has & parts::LIT != 0 {
                let falls = match unlit {
                    true => [0.0; 3],
                    false => {
                        let step = 1.0 / unit as f32;
                        let at = std::array::from_fn(|k| model.origin[k] + pos[k] as f32 * step);
                        falling(space, lamps[..lit].iter().copied(), &self.kit.live, at, normal, light)
                    }
                };
                unfinish([p.lit[0], p.lit[1], p.lit[2]], falls, metal, space.sun_col[3])
            } else {
                // Nobody but a page whose near page is still on its way shows this.
                let v: [f32; 4] = std::array::from_fn(|k| raw.author[k].max(0.0) * tint[k]);
                [encode_channel(v[0]), encode_channel(v[1]), encode_channel(v[2]), encode_glow(tint[3])]
            };
            out.set_color(color);
            let uv = if laid {
                let f = &mut w.frames[frame as usize];
                for k in 0..2 {
                    f.low[k] = f.low[k].min(raw.uv[k]);
                    f.high[k] = f.high[k].max(raw.uv[k]);
                }
                raw.uv
            } else if material == BAKED {
                [p.lit[3] as f64 / 63.0, if finished { 0.0 } else { crate::far::join([p.lit[0], p.lit[1]]) as f64 / 4096.0 }]
            } else {
                [0.0; 2]
            };
            let near = if material == BAKED {
                [0; 8]
            } else if has & parts::AUTHOR == 0 {
                // Its page may have a near page because of others.
                let c = color.map(|v| half::encode(decode_channel(v)));
                [c[0], c[1], c[2], half::encode(1.0), 0, 0, 0, 0]
            } else {
                std::array::from_fn(|k| half::encode(if k < 4 { raw.author[k] } else { raw.extra[k - 4] }))
            };
            Ok(Seen { point: out, uv, frame, near, lit: unlit })
        };

        let first_point = w.own.len();
        let mut fine = i8::MAX;
        for (i, p) in points.iter().enumerate() {
            let own = raw(base, c, live, i);
            fine = fine.min(live.map_or(c.uv_unit, |n| n.0.uv_unit));
            w.own.push(see(&own, c.unit)?);
            if c.parts & parts::AIM == 0 || p.aim == NO_AIM {
                w.to.push((first_point + i) as u32);
                continue;
            }
            let [slot, cluster, point] = aim_parts(p.aim);
            let (b, n, bank) = there[slot as usize].ok_or(Error::Bad("aim"))?;
            let to = b.clusters.get(bank + cluster as usize).ok_or(Error::Bad("aim"))?;
            if point as u8 >= to.points {
                return Err(Error::Bad("aim"));
            }
            // Points that become the same one have one end, also where each would keep its own place on a texture:
            // the coarser form lacks that because it is only ever seen from too far away for it to show.
            let to_group = if slot == OWN { g as u16 } else { base.slots[slot as usize].group };
            let key = (to_group as u64) << 48
                | ((bank + cluster as usize) as u64) << 40
                | (point as u64) << 32
                | (material as u64) << 16
                | (c.space as u64) << 8
                | look as u64;
            let mut place = (key.wrapping_mul(0x9e37_79b9_7f4a_7c15) >> (64 - HASH_BITS)) as usize;
            // What the author gave for a zone's shader doesn't slide: the renderer only ever reads a point's own.
            let live = n.map(|n| (&n.clusters[bank + cluster as usize], n)).filter(|n| n.0.parts != 0);
            let of = (frame as u32) << 16;
            let known = loop {
                match w.seen[place] {
                    (_, NONE) => break None,
                    (k, end) if k == key && end & 0xffff << 16 == of => break Some(end & 0xffff),
                    _ => place = (place + 1) & ((1 << HASH_BITS) - 1),
                }
            };
            if let Some(end) = known {
                w.to.push(1 << 31 | end);
                continue;
            }
            if w.ends.len() > TARGET_MAX as usize {
                return Err(Error::Bad("too many points on a page"));
            }
            w.seen[place] = (key, w.ends.len() as u32 | of);
            let mut end = raw(b, to, live, point as usize);
            if end.has & parts::UV != 0 {
                fine = fine.min(live.map_or(to.uv_unit, |n| n.0.uv_unit));
            }
            fill(&mut end, &own);
            w.to.push(1 << 31 | w.ends.len() as u32);
            w.ends.push(see(&end, to.unit)?);
        }
        if laid {
            let f = &mut w.frames[frame as usize];
            f.fine = f.fine.min(fine);
        }
        w.clusters.push(Cluster {
            center: [ball[0], ball[1], ball[2]],
            radius: ball[3],
            origin: model.origin,
            grid_log2: model.log2 as i8,
            uv_log2: [frame as i8; 2],
            space: c.space,
            uv_offset: [0.0; 2],
            cone: cone(c.cone),
            first_point: first_point as u16,
            first_triangle: w.tris.len() as u16,
            point_count: c.points,
            triangle_count: c.triangles,
            material,
            group: g,
            source: if c.source == NO_SOURCE { NONE } else { c.source as u32 },
            flags,
        });
        w.tris.extend(base.corners_of(c).as_chunks::<3>().0.iter().map(|t| [t[0], t[1], t[2], 0]));
        Ok(())
    }
}

const NO_LIGHT: Light = Light {
    pos: [0.0; 3],
    range: 0.0,
    color: [0.0; 3],
    space: 0,
    cone_dir: [0.0; 3],
    cone_inner: 0.0,
    cone_outer: 0.0,
    pulse_period: 0.0,
    pulse_min: 0.0,
    mover: 0,
    live: -1,
    reserved: [0; 7],
};

/// Point `i` of a cluster, with what its near part says of it on top.
fn raw(base: &Group, c: &group::Cluster, live: Option<(&group::Cluster, &Group)>, i: usize) -> Raw {
    let mut out = Raw { has: c.parts & !parts::AIM, p: base.points[c.first_point as usize + i], ..Default::default() };
    let mut take = |c: &group::Cluster, g: &Group, p: &group::Point| {
        let share = |v: f32, r: [f32; 2]| r[0] + (r[1] - r[0]) * v;
        if c.parts & parts::UV != 0 {
            let step = 2f64.powi(c.uv_unit as i32);
            out.uv = p.uv.map(|v| v as f64 * step);
        }
        if c.parts & parts::AUTHOR != 0 {
            out.author = std::array::from_fn(|k| {
                let v = p.author[k] as f32 / 255.0;
                share(v * v, g.ranges[k])
            });
        }
        if c.parts & parts::EXTRA != 0 {
            out.extra = std::array::from_fn(|k| group::extra(p.extra[k], g.ranges[4 + k]));
        }
    };
    take(c, base, &base.points[c.first_point as usize + i]);
    if let Some((n, g)) = live {
        let q = &g.points[n.first_point as usize + i];
        take(n, g, q);
        if n.parts & parts::NORMAL != 0 {
            out.p.normal = q.normal;
        }
        if n.parts & parts::LIGHT != 0 {
            out.p.light = q.light;
        }
        if n.parts & parts::COLOR != 0 {
            out.p.color = q.color;
        }
        out.has |= n.parts;
    }
    out
}

/// What the end of a change lacks, because it is only ever seen from further away, stays as it is.
fn fill(end: &mut Raw, own: &Raw) {
    let lacks = own.has & !end.has;
    if lacks & parts::NORMAL != 0 {
        end.p.normal = own.p.normal;
    }
    if lacks & parts::LIGHT != 0 {
        end.p.light = own.p.light;
    }
    if lacks & parts::UV != 0 {
        end.uv = own.uv;
    }
    if lacks & parts::AUTHOR != 0 {
        end.author = own.author;
    }
    if lacks & parts::EXTRA != 0 {
        end.extra = own.extra;
    }
    if lacks & parts::COLOR != 0 && end.has & parts::LIT == 0 {
        end.p.color = own.p.color;
        end.has |= parts::COLOR;
    }
    end.has |= lacks & !parts::COLOR;
}

/// A cone in the page's form, a little wider for the rounding of its axis.
fn cone(c: [i8; 3]) -> [i8; 4] {
    const NEVER_HIDE: [i8; 4] = [0, 0, 0, 127];
    if c[2] == group::NO_CONE {
        return NEVER_HIDE;
    }
    let axis = crate::point::decode_normal([c[0], c[1]]).map(|v| (v * 127.0).round());
    let len = axis.iter().map(|v| v * v).sum::<f32>().sqrt().max(127.0);
    // Half a step on each axis turns it by no more than this.
    let cutoff = ((c[2] as f32 / 127.0 + 0.0069) * len).ceil();
    if cutoff >= 127.0 { NEVER_HIDE } else { [axis[0] as i8, axis[1] as i8, axis[2] as i8, cutoff as i8] }
}

/// Finds which points can share a number. Returns the numbers of the ends: each that of a point on the page.
/// Gives a frame the finest step it needs, or the finest that numbers of 16 bits span it with.
fn fit(f: &mut Frame) {
    let wide = (0..2).map(|k| f.high[k] - f.low[k]).fold(0.0, f64::max);
    let mut log2 = (-(f.fine as i32)).clamp(-20, 20);
    while wide * 2f64.powi(log2) > 65534.0 {
        log2 -= 1;
    }
    let step = 2f64.powi(-log2);
    f.log2 = log2.max(-127) as i8;
    f.from = f.low.map(|v| ((v / step).floor() * step) as f32);
}

/// `all`: every end may take the number of another one in its place, whatever texture it goes by.
fn number(w: &mut Work, all: bool) -> Result<Vec<u16>> {
    w.frames[1..].iter_mut().for_each(fit);
    let frames = &w.frames;
    for s in w.own.iter_mut().chain(&mut w.ends) {
        let f = &frames[s.frame as usize];
        let unit = 2f64.powi(f.log2 as i32);
        s.point.set_uv(std::array::from_fn(|k| ((s.uv[k] - f.from[k] as f64) * unit).round().clamp(0.0, 65535.0) as u16));
    }
    // Own points first, so that an end finds one of them if it can.
    w.table.clear();
    w.table.resize(1 << HASH_BITS, u16::MAX);
    let mask = (1 << HASH_BITS) - 1;
    let place = |s: &Seen| {
        let mix = |h: u32, v: u32| (h ^ v).wrapping_mul(0x9e37_79b1).rotate_left(15);
        (s.point.0.iter().fold(s.frame as u32, |h, v| mix(h, *v)).wrapping_mul(0x85eb_ca6b) >> (32 - HASH_BITS)) as usize
    };
    let alike = |a: &Seen, b: &Seen| a.point == b.point && a.frame == b.frame;
    w.ghosts.clear();
    let own = w.own.len();
    if own > TARGET_MAX as usize {
        return Err(Error::Bad("too many points on a page"));
    }
    for i in 0..own {
        let mut at = place(&w.own[i]);
        loop {
            match w.table[at] {
                u16::MAX => {
                    w.table[at] = i as u16;
                    break;
                }
                j if alike(&w.own[j as usize], &w.own[i]) => break,
                _ => at = (at + 1) & mask,
            }
        }
    }
    // Numbers of the ends: a number of a point on the page.
    let mut number = vec![0u16; w.ends.len()];
    for (i, s) in w.ends.iter().enumerate() {
        let mut at = place(s);
        number[i] = loop {
            match w.table[at] {
                u16::MAX => {
                    let n = own + w.ghosts.len();
                    if n > TARGET_MAX as usize {
                        return Err(Error::Bad("too many points on a page"));
                    }
                    w.ghosts.push(i as u32);
                    w.table[at] = n as u16;
                    break n as u16;
                }
                j => {
                    let there = match (j as usize).checked_sub(own) {
                        None => &w.own[j as usize],
                        Some(g) => &w.ends[w.ghosts[g] as usize],
                    };
                    if alike(there, s) {
                        break j;
                    }
                    at = (at + 1) & mask;
                }
            }
        };
    }
    let size = |ghosts: usize| {
        let points = (own + ghosts) * size_of::<Point>();
        size_of::<PageHeader>() + w.clusters.len() * size_of::<Cluster>() + points + w.tris.len() * 4
    };
    if size(w.ghosts.len()) > PAGE_SIZE {
        squeeze(&w.ends, own, &mut w.ghosts, &mut number);
        let over = size(w.ghosts.len()).saturating_sub(PAGE_SIZE).div_ceil(size_of::<Point>());
        if over > 0 {
            press(&w.own, &w.ends, &mut w.ghosts, &mut number, over, all);
        }
    }
    Ok(number)
}

/// Finds which points can share a number, and writes the page.
fn lay(w: &mut Work, order: &Order, out: &mut [u32; PAGE_WORDS]) -> Result<()> {
    let (page, of) = (order.page, &order.owner);
    let mut number = number(w, false)?;
    let bytes = |w: &Work| {
        let points = (w.own.len() + w.ghosts.len()) * size_of::<Point>();
        size_of::<PageHeader>() + w.clusters.len() * size_of::<Cluster>() + points + w.tris.len() * 4
    };
    if bytes(w) > PAGE_SIZE {
        // Then one frame for the coordinates of all its textures, so that ends of clusters with different ones can
        // be the same. Not if it had to be coarser than one of theirs: then the page is too full, and the cook, who
        // tries this too, spreads its clusters over two.
        let mut one = w.frames[1..].first().copied();
        if let Some(one) = &mut one {
            for f in &w.frames[2..] {
                for k in 0..2 {
                    one.low[k] = one.low[k].min(f.low[k]);
                    one.high[k] = one.high[k].max(f.high[k]);
                }
                one.fine = one.fine.min(f.fine);
            }
            fit(one);
        }
        if one.is_some_and(|one| w.frames[1..].iter().any(|f| f.log2 > one.log2)) {
            return Err(Error::Bad("a page is too full"));
        }
        if let Some(one) = one {
            w.frames[1] = one;
            w.frames.truncate(2);
            w.own.iter_mut().chain(&mut w.ends).for_each(|s| s.frame = s.frame.min(1));
            w.clusters.iter_mut().for_each(|c| c.uv_log2 = [c.uv_log2[0].min(1); 2]);
        }
        number = self::number(w, true)?;
    }
    let (own, frames) = (w.own.len(), &w.frames);
    for c in &mut w.clusters {
        let f = &frames[c.uv_log2[0] as usize];
        (c.uv_log2, c.uv_offset) = ([f.log2; 2], f.from);
    }
    let points = own + w.ghosts.len();
    if [w.clusters.len(), points, w.tris.len()] != [of.cluster_count, of.point_count, of.triangle_count].map(|v| v as usize) {
        return Err(Error::Bad("a page has other counts than its entry"));
    }
    let head = size_of::<PageHeader>();
    let at_points = head + w.clusters.len() * size_of::<Cluster>();
    let at_tris = at_points + points * size_of::<Point>();
    let end = at_tris + w.tris.len() * 4;
    let bytes: &mut [u8] = cast_slice_mut(&mut out[..]);
    let all = w.own.iter().chain(w.ghosts.iter().map(|&g| &w.ends[g as usize]));
    let header = PageHeader {
        kind: page_kind::GEOMETRY,
        version: 1,
        tier: of.tier,
        flags: of.flags,
        page,
        first_group: of.first_group,
        group_count: of.group_count,
        cluster_count: of.cluster_count,
        cluster_offset: head as u16,
        point_offset: at_points as u16,
        triangle_offset: at_tris as u16,
        point_count: points as u16,
        triangle_count: w.tris.len() as u16,
        mover: -1,
        ..Default::default()
    };
    if order.near {
        let header = PageHeader {
            kind: page_kind::NEAR,
            cluster_count: 0,
            cluster_offset: 0,
            point_offset: head as u16,
            triangle_offset: 0,
            triangle_count: 0,
            ..header
        };
        let to = bytes.get_mut(..head + points * size_of::<NearPoint>()).ok_or(Error::Bad("a near page is too full"))?;
        to[..head].copy_from_slice(bytemuck::bytes_of(&header));
        let to: &mut [[u16; 8]] = cast_slice_mut(&mut to[head..]);
        to.iter_mut().zip(all).for_each(|(to, s)| *to = s.near);
        return Ok(());
    }
    if end > PAGE_SIZE {
        return Err(Error::Bad("a page is too full"));
    }
    bytes[..head].copy_from_slice(bytemuck::bytes_of(&header));
    bytes[head..at_points].copy_from_slice(cast_slice(&w.clusters));
    bytes[at_tris..end].copy_from_slice(cast_slice(&w.tris));
    let to: &mut [Point] = cast_slice_mut(&mut bytes[at_points..at_tris]);
    for (i, (to, s)) in to.iter_mut().zip(all).enumerate() {
        *to = s.point;
        let n = match w.to.get(i) {
            // An end stays where it is.
            None => i as u32,
            Some(t) if t >> 31 == 0 => *t,
            Some(t) => number[(t & !(1 << 31)) as usize] as u32,
        };
        to.set_target(n);
    }
    Ok(())
}

/// How far two points are apart in each of what `CLOSE` limits.
fn apart(a: &Seen, b: &Seen) -> [u32; 4] {
    let bytes = |a: u32, b: u32| a.to_le_bytes().iter().zip(b.to_le_bytes()).map(|(a, b)| a.abs_diff(b) as u32).max().unwrap_or(0);
    let [n, m] = [a, b].map(|s| s.point.normal());
    let [l, k] = [a, b].map(|s| s.point.light());
    let slid = (0..2).map(|i| ((a.uv[i] - b.uv[i]).abs() * 4096.0).min(1e4) as u32).max().unwrap_or(0);
    [
        // Around the edge of the octahedron two bytes far apart can be one direction. Then they stay two ends.
        n[0].abs_diff(m[0]).max(n[1].abs_diff(m[1])) as u32,
        l[0].abs_diff(k[0]).max(l[1].abs_diff(k[1])) as u32,
        bytes(a.point.0[2], b.point.0[2]),
        slid,
    ]
}

/// Saves points on a page that would be too full. A cluster in the baked look takes, as the end of its change,
/// one of another look that lies there and has its colour, and nearly its normal and light.
fn squeeze(ends: &[Seen], own: usize, ghosts: &mut Vec<u32>, number: &mut [u16]) {
    let ground = |s: &Seen| s.point.uv()[0] as f32 * 2f32.powi(-(GROUND_LOG2 as i32));
    let mut to: Vec<u16> = Vec::with_capacity(ghosts.len());
    let mut left: Vec<u32> = Vec::new();
    for (i, &g) in ghosts.iter().enumerate() {
        let s = &ends[g as usize];
        let fits = |h: &u32| {
            let o = &ends[*h as usize];
            o.frame != 0 && o.lit == s.lit && o.point.uv()[1] == s.point.uv()[1] && o.point.pos() == s.point.pos() && o.point.color() == s.point.color() && (ground(o) - ground(s)).abs() < 0.002 && (0..2).all(|k| apart(o, s)[k] <= CLOSE[k])
        };
        // Those of other looks stay, so one that is found here has a number of its own.
        match ghosts.iter().position(fits).filter(|_| s.frame == 0) {
            Some(k) => to.push(1 << 15 | k as u16),
            None => {
                to.push(left.len() as u16);
                left.push(ghosts[i]);
            }
        }
    }
    renumber(own, &to, number);
    *ghosts = left;
}
/// `to`: for each ghost its new number, or with the top bit set the ghost that takes its place.
fn renumber(own: usize, to: &[u16], number: &mut [u16]) {
    let last = |mut i: usize| {
        while to[i] >> 15 == 1 {
            i = (to[i] & 0x7fff) as usize;
        }
        to[i]
    };
    for n in number.iter_mut().filter(|n| **n as usize >= own) {
        *n = own as u16 + last(*n as usize - own);
    }
}

/// Where that isn't enough: of the ends that lie in the place of another one, or of a point of the page, and look
/// like it, the `over` that differ least from it take its numbers. `all`: also across textures, though rather not.
fn press(points: &[Seen], ends: &[Seen], ghosts: &mut Vec<u32>, number: &mut [u16], over: usize, all: bool) {
    let own = points.len();
    let mut near: Vec<(u32, u16, u16)> = Vec::new();
    for (i, &g) in ghosts.iter().enumerate() {
        let s = &ends[g as usize];
        let before = ghosts[..i].iter().map(|h| &ends[*h as usize]);
        let there = points.iter().chain(before).enumerate().filter(|(_, o)| (all || o.frame == s.frame) && o.lit == s.lit && o.point.pos() == s.point.pos());
        let list = there.map(|(k, o)| (k, apart(s, o), o.frame != s.frame)).filter(|(_, by, _)| by.iter().zip(CLOSE).all(|(by, most)| *by <= most));
        near.extend(list.map(|(k, by, other)| (by.iter().sum::<u32>() + other as u32 * 100, i as u16, k as u16)).min());
    }
    near.sort_unstable();
    near.truncate(over);
    // The new number of each ghost. One that goes only ever goes to a lower number, so in their order the
    // number it takes is known.
    let mut to = vec![u16::MAX; ghosts.len()];
    near.iter().for_each(|&(_, i, k)| to[i as usize] = k);
    let mut left = Vec::with_capacity(ghosts.len());
    for (i, &g) in ghosts.iter().enumerate() {
        to[i] = match to[i] {
            u16::MAX => {
                left.push(g);
                (own + left.len() - 1) as u16
            }
            k if (k as usize) < own => k,
            k => to[k as usize - own],
        };
    }
    for n in number.iter_mut().filter(|n| **n as usize >= own) {
        *n = to[*n as usize - own];
    }
    *ghosts = left;
}

/// The tables of the old form.
struct Made {
    models: Vec<Model>,
    groups: Vec<crate::types::Group>,
    edges: Vec<u32>,
    far_edges: u32,
    rows: Rows,
    /// The same as a shard has them. Empty if nobody wants them.
    pages: Vec<PageEntry>,
}

fn tables_of(head: &ZoneHead, groups: &Groups, rows: &[Row], ball: &dyn Fn(usize) -> [f32; 4], near: Bundle<'_>, paged: bool) -> Result<Made> {
    let models: Vec<Model> = near.get(tag::MODL)?.to_vec();
    let roots: &[u32] = near.get(tag::EDGE)?;
    if models.len() != head.models as usize {
        return Err(Error::Bad("number of models"));
    }
    if models.iter().any(|m| !(-8..=24).contains(&m.grid_log2) || m.origin.iter().any(|v| v.is_nan() || v.abs() > 1e7)) {
        return Err(Error::Bad("model"));
    }
    let n = groups.records.len();
    let model = |g: usize| groups.records[g].model;
    let above = |g: usize| groups.parents(g as u32).iter().map(|&p| p as u32).filter(move |&p| model(p as usize) == model(g));
    // Finer groups by coarser ones, in the order of their numbers.
    let mut first = vec![0u32; n + 1];
    (0..n).flat_map(above).for_each(|p| first[p as usize + 1] += 1);
    for g in 0..n {
        first[g + 1] += first[g];
    }
    let mut below = vec![0u32; first[n] as usize];
    let mut at = first.clone();
    for g in 0..n {
        for p in above(g) {
            below[at[p as usize] as usize] = g as u32;
            at[p as usize] += 1;
        }
    }
    drop(at);
    // Every parent and every kid once.
    let mut edges = Vec::with_capacity(roots.len() + 2 * below.len());
    edges.extend_from_slice(roots);
    let mut far_edges = edges.len() as u32;
    let mut out = Vec::with_capacity(n);
    for (g, r) in groups.records.iter().enumerate() {
        let first_edge = edges.len() as u32;
        edges.extend(above(g));
        let parent_count = (edges.len() as u32 - first_edge) as u16;
        let kids = &below[first[g] as usize..first[g + 1] as usize];
        edges.extend_from_slice(kids);
        if r.step >= crate::FAR_TIER {
            far_edges = edges.len() as u32;
        }
        out.push(crate::types::Group {
            sphere: ball(g),
            error: r.error,
            own_error: half::decode(r.own_error),
            first_page: NONE,
            page_count: 0,
            cluster_count: if r.flags & group_flags::BATCH != 0 { 0 } else { r.clusters as u16 },
            first_edge,
            parent_count,
            child_count: u16::try_from(kids.len()).map_err(|_| Error::Bad("too many finer groups"))?,
            triangle_count: r.triangles as u32,
            model: r.model,
            tier: r.step,
            flags: r.flags & !record_flags::FINEST,
            reserved: [0; 4],
        });
    }

    // Pages in the order of their groups. Near pages follow the pages of the same step and flags.
    let mut plain: Vec<(PageEntry, bool, u16)> = Vec::with_capacity(rows.len());
    let mut next = 0u32;
    let mut taken = 0u16;
    for r in rows {
        let first = if r.groups == 0 { next.checked_sub(1).ok_or(Error::Bad("page rows"))? } else { next };
        taken = if r.groups == 0 { taken } else { 0 };
        let count = r.groups.max(1);
        next = next.max(first + count as u32);
        let list = out.get(first as usize..next as usize).ok_or(Error::Bad("page rows"))?;
        let one = &list[0];
        if list.iter().any(|g| (g.tier, g.flags & group_flags::PINNED) != (one.tier, one.flags & group_flags::PINNED)) {
            return Err(Error::Bad("page rows"));
        }
        let batch = one.flags & group_flags::BATCH != 0;
        let sphere = if list.len() == 1 || one.model == 0 { around(list.iter().map(|g| g.sphere)) } else { [0.0; 4] };
        let entry = PageEntry {
            sphere,
            near_page: NONE,
            first_group: first,
            group_count: count,
            cluster_count: r.clusters,
            point_count: r.points,
            triangle_count: r.triangles,
            kind: if batch { page_kind::INSTANCES } else { page_kind::GEOMETRY },
            tier: one.tier,
            // Pages of placements never carry this mark, whatever their group does.
            flags: if !batch && one.flags & group_flags::PINNED != 0 { page_flags::PINNED } else { 0 },
            space: r.space,
            error: list.iter().map(|g| g.error).fold(0.0, f32::max),
            ..Default::default()
        };
        plain.push((entry, r.flags & HAS_NEAR != 0, taken));
        taken = taken.checked_add(r.clusters).ok_or(Error::Bad("page rows"))?;
    }
    if next as usize != n {
        return Err(Error::Bad("page rows"));
    }
    let (own, nears) = (plain.len(), plain.iter().filter(|p| p.1).count());
    let mut short = Rows { rows: Vec::with_capacity(own), first_cluster: Vec::with_capacity(own), near: Vec::with_capacity(nears), runs: vec![] };
    let mut pages: Vec<PageEntry> = Vec::with_capacity(if paged { own + nears } else { 0 });
    for run in plain.chunk_by(|a, b| (a.0.tier, a.0.flags) == (b.0.tier, b.0.flags)) {
        let (first, first_row) = (short.begin(), short.rows.len() as u32);
        let mut near = first + run.len() as u32;
        for ((e, has_near, at), page) in run.iter().zip(first..) {
            for g in &mut out[e.first_group as usize..][..e.group_count as usize] {
                if g.page_count == 0 {
                    g.first_page = page;
                }
                g.page_count = g.page_count.checked_add(1).ok_or(Error::Bad("page rows"))?;
            }
            let entry = PageEntry { near_page: if *has_near { near } else { NONE }, ..*e };
            short.rows.push(Lean::of(&entry)?);
            short.first_cluster.push(*at);
            near += *has_near as u32;
            pages.extend(paged.then_some(entry));
        }
        for (k, (e, ..)) in run.iter().enumerate().filter(|(_, r)| r.1) {
            short.near.push(first_row + k as u32);
            pages.extend(paged.then(|| PageEntry {
                sphere: e.sphere,
                near_page: NONE,
                first_group: first + k as u32,
                point_count: e.point_count,
                kind: page_kind::NEAR,
                tier: e.tier,
                flags: e.flags,
                space: e.space,
                error: e.error,
                ..Default::default()
            }));
        }
    }
    for (s, run) in segment_runs(&pages).into_iter().enumerate() {
        pages[run].iter_mut().for_each(|p| p.segment = s as u32);
    }
    Ok(Made { models, groups: out, edges, far_edges, rows: short, pages })
}

/// A ball round balls, not the least one.
fn around(list: impl Iterator<Item = [f32; 4]>) -> [f32; 4] {
    let grow = |a: [f32; 4], b: [f32; 4]| {
        let d: [f32; 3] = std::array::from_fn(|k| b[k] - a[k]);
        let far = d.iter().map(|v| v * v).sum::<f32>().sqrt();
        if far + b[3] <= a[3] {
            return a;
        }
        if far + a[3] <= b[3] {
            return b;
        }
        let r = (far + a[3] + b[3]) * 0.5;
        let t = (r - a[3]) / far;
        [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t, r * 1.000_01]
    };
    list.reduce(grow).unwrap_or_default()
}

impl Made {
    /// The first bytes of a shard with these tables. Its segments are only there for their numbers.
    fn front(&self, h: &ZoneHead, far: &crate::world::FarRecord, t: &Things<'_>, more: Bundle<'_>, solid: u64) -> Result<Vec<u32>> {
        let empty = |n: usize, tier: u8| PackedSegment { stored: vec![], codec: codec_id::FILTER_ZSTD, page_count: n as u16, tier };
        let segments: Vec<_> = segment_runs(&self.pages).into_iter().map(|r| empty(r.len(), self.pages[r.start].tier)).collect();
        let tiles: Vec<_> = (0..h.tiles as usize).step_by(4).map(|i| empty((h.tiles as usize - i).min(4), 0)).collect();
        let parts = Lists {
            header: Header {
                flags: h.flags,
                zone_id: h.zone_id,
                bounds_min: h.bounds_min,
                ground: h.ground,
                bounds_max: h.bounds_max,
                instance_count: h.instances,
                seed: h.seed,
                cook_commit: h.cook_commit,
                cook_changed: h.cook_changed,
                ..Default::default()
            },
            far: Some(far),
            models: &self.models,
            groups: &self.groups,
            edges: &self.edges,
            far_edges: self.far_edges,
            pages: &self.pages,
            segments: &segments,
            tile_segments: &tiles,
            spaces: t.spaces,
            grades: t.grades,
            openings: t.openings,
            materials: t.materials,
            shader_groups: t.shader_groups,
            shader_functions: t.shader_functions,
            wgsl: t.wgsl,
            textures: t.textures,
            texture_mips: t.texture_mips,
            placed: t.placed,
            tile_boxes: t.tile_boxes,
            ground: t.ground,
            movers: t.movers,
            clip_keys: t.clip_keys,
            lights: t.lights,
            live: t.live,
            spawns: t.spawns,
            rides: t.rides,
            routes: t.routes,
            route_points: t.route_points,
            colliders: more.get(tag::COLL)?,
            collider_points: more.get(tag::COLP)?,
            collider_indices: more.get(tag::COLI)?,
            fields: t.fields,
            solid: t.solid,
            solid_pages: &[],
        };
        parts.write_front(solid)
    }
}

impl Today {
    /// For the cook, which has to write down how many clusters, points and triangles a page has when a reader
    /// makes it. None if that is more than it has room for.
    pub fn count(&mut self, page: u32, read: &mut Read<'_>) -> Done<Option<[u16; 3]>> {
        let (owner, of) = self.owner(page)?;
        let mut out = Box::new([0; PAGE_WORDS]);
        // The first try fills `work`, whatever it says about the counts.
        let tried = self.page(owner, read, &mut out);
        if of.kind == page_kind::INSTANCES {
            return tried.map(|()| Some([of.cluster_count, of.point_count, 0]));
        }
        let w = &self.maker.work;
        let counts = [w.clusters.len(), w.own.len() + w.ghosts.len(), w.tris.len()];
        let sizes = [size_of::<Cluster>(), size_of::<Point>(), 4];
        let bytes: usize = size_of::<PageHeader>() + (0..3).map(|k| counts[k] * sizes[k]).sum::<usize>();
        if bytes > PAGE_SIZE || counts[1] > TARGET_MAX as usize {
            return Ok(None);
        }
        let counts = counts.map(|n| n as u16);
        if !matches!(self.pages, Some(Pages::Own(_))) {
            self.pages = Some(Pages::Own(self.pages().iter().copied().collect()));
        }
        if let Some(Pages::Own(own)) = &mut self.pages {
            let e = own.get_mut(owner as usize).ok_or(Error::Bad("opened without its pages"))?;
            (e.cluster_count, e.point_count, e.triangle_count) = (counts[0], counts[1], counts[2]);
        }
        self.page(owner, read, &mut out)?;
        Ok(Some(counts))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The short table says of every page what the long one did.
    #[test]
    fn a_page_is_found_among_rows_and_near_pages() {
        let (mut short, mut long) = (Rows::default(), Vec::new());
        let mut group = 65_500;
        // By run: its step, whether it is pinned, and which of its rows have a near page.
        let runs: [(u8, bool, &[bool]); 4] = [(11, true, &[true, false, true]), (5, false, &[false, false]), (3, false, &[true]), (0, false, &[false, true])];
        for (tier, pinned, rows) in runs {
            let (first, first_row) = (short.begin(), short.rows.len() as u32);
            assert_eq!(first as usize, long.len());
            let flags = if pinned { page_flags::PINNED } else { 0 };
            let mut near = first + rows.len() as u32;
            for (i, has_near) in rows.iter().enumerate() {
                let n = i as u16;
                let near_page = if *has_near { near } else { NONE };
                let kind = if *has_near || i % 2 == 0 { page_kind::GEOMETRY } else { page_kind::INSTANCES };
                let counts = (40 + n, 500 + n, 900 + n);
                let e = PageEntry { near_page, first_group: group, group_count: 2, cluster_count: counts.0, point_count: counts.1, triangle_count: counts.2, kind, tier, flags, space: 7, ..Default::default() };
                short.rows.push(Lean::of(&e).unwrap());
                short.first_cluster.push(100 + n);
                long.push(e);
                (group, near) = (group + 2, near + u32::from(*has_near));
            }
            for (i, _) in rows.iter().enumerate().filter(|r| *r.1) {
                short.near.push(first_row + i as u32);
                let first_group = first + i as u32;
                long.push(PageEntry { near_page: NONE, first_group, point_count: 500 + i as u16, kind: page_kind::NEAR, tier, flags, space: 7, ..Default::default() });
            }
        }
        assert_eq!((short.len(), long.len()), (12, 12));
        for (page, e) in (0..).zip(&long) {
            assert_eq!(bytemuck::bytes_of(&short.entry(page).unwrap()), bytemuck::bytes_of(e), "page {page}");
        }
        assert!([12, 13, u32::MAX].iter().all(|&p| short.entry(p).is_none()));
        assert_eq!([0, 2, 3, 5, 6].map(|p| short.first_cluster(p)), [100, 102, 0, 100, 101]);
        let too_far = PageEntry { first_group: 65_536, ..Default::default() };
        assert!(Lean::of(&too_far).is_err());
    }

    /// Two clusters with different textures become the same coarser form. Each place is an end of both, which is
    /// more than the page has room for unless they share. They may if they are the same, and never otherwise.
    #[test]
    fn a_full_page_shares_ends_across_textures() {
        let frame = |material| Frame { material, low: [0.0; 2], high: [1.0; 2], fine: -10, log2: 0, from: [0.0; 2] };
        let seen = |i: u32, frame: u16, sun: u8| {
            let mut point = Point::new([i * 7, i, 3], 0);
            point.set_light([100 + sun * (frame - 1) as u8, 50]);
            Seen { point, uv: [i as f64 / 1000.0, 0.5], frame, near: [0; 8], lit: false }
        };
        let work = |places: u32, sun: u8| Work {
            ends: (1..=2).flat_map(|f| (0..places).map(move |i| seen(i, f, sun))).collect(),
            tris: vec![[0; 4]; 600],
            to: (0..places * 2).map(|i| 1 << 31 | i).collect(),
            own: vec![],
            frames: vec![frame(0), frame(3), frame(4)],
            ..Default::default()
        };
        let mut out = Box::new([0; PAGE_WORDS]);
        let mut try_with = |places: u32, sun: u8| {
            let mut w = work(places, sun);
            // The counts in its entry only have to fit in the end, so they are found first.
            let points = (1..=1023).find(|&n| {
                let owner = PageEntry { kind: page_kind::GEOMETRY, point_count: n, triangle_count: 600, ..Default::default() };
                w = work(places, sun);
                lay(&mut w, &Order { owner, ..Default::default() }, &mut out).is_ok()
            });
            (points, w)
        };
        let (points, _) = try_with(300, 0);
        assert_eq!(points, Some(600), "with room for all, none are shared");
        let (points, w) = try_with(500, 0);
        assert_eq!(points, Some(500), "each place is one end of both");
        assert_eq!(w.frames.len(), 2);
        let mut w = work(500, 0);
        w.frames.truncate(2);
        w.ends.iter_mut().for_each(|s| s.frame = 1);
        let number = number(&mut w, true).expect("numbers");
        for (i, n) in number.iter().enumerate() {
            assert_eq!(w.ends[w.ghosts[*n as usize] as usize].point.pos(), w.ends[i].point.pos(), "end {i} is somewhere else");
        }
        // More places than fit are refused.
        assert_eq!(try_with(1000, 0).0, None);
        // So are ends that differ at all: the cook has to give the page's clusters more room.
        assert_eq!(try_with(500, 1).0, None);
        // And so is a page whose textures are only fine enough each in a frame of its own.
        let far = |high: f64| {
            let mut w = work(500, 0);
            (w.frames[2].low, w.frames[2].high) = ([high - 1.0; 2], [high; 2]);
            let owner = PageEntry { kind: page_kind::GEOMETRY, point_count: 500, triangle_count: 600, ..Default::default() };
            lay(&mut w, &Order { owner, ..Default::default() }, &mut Box::new([0; PAGE_WORDS])).err().map(|e| e.to_string())
        };
        assert_eq!(far(60.0), None);
        assert!(far(70.0).is_some_and(|e| e.contains("too full")));
    }
}
