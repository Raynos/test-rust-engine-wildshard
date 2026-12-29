//! Zero-copy reading. Every length, offset, count and checksum is checked, with
//! arithmetic that can't overflow. Start with [`Root`], which needs only the first few
//! kilobytes; add [`Tables`] when they arrive. [`Shard`] does it all for a whole file.

use crate::codec::Decoder;
use crate::types::*;
use crate::{FAR_TIER, NEVER, NONE, PAGE_SIZE, SEGMENT_PAGES, hash16};
use bytemuck::{Pod, cast_slice, try_cast_slice};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Error {
    /// Fewer bytes than the file says it has.
    Short(&'static str),
    Magic,
    Version { major: u16, minor: u16 },
    /// A checksum doesn't match.
    Hash(&'static str),
    /// Bytes given to the reader aren't on a 4-byte boundary.
    Alignment,
    /// The file needs a chunk this reader doesn't know.
    UnknownChunk([u8; 4]),
    MissingChunk([u8; 4]),
    /// Something points outside its range or contradicts something else.
    Bad(&'static str),
    Decode(&'static str),
}
impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Short(s) => write!(f, "file ends too early: {s}"),
            Self::Magic => write!(f, "not a shard file"),
            Self::Version { major, minor } => write!(f, "version {major}.{minor} not supported"),
            Self::Hash(s) => write!(f, "checksum mismatch: {s}"),
            Self::Alignment => write!(f, "buffer isn't 4-byte aligned"),
            Self::UnknownChunk(t) => write!(f, "unknown required chunk {}", t.escape_ascii()),
            Self::MissingChunk(t) => write!(f, "missing chunk {}", t.escape_ascii()),
            Self::Bad(s) => write!(f, "bad file: {s}"),
            Self::Decode(s) => write!(f, "can't unpack: {s}"),
        }
    }
}
impl std::error::Error for Error {}
pub type Result<T> = std::result::Result<T, Error>;

/// Largest header plus chunk table a reader accepts.
pub const MAX_ROOT: usize = 16_384;

/// Which chunks a kind of file has, and how large a record of each is.
pub(crate) type Known = [([u8; 4], usize)];
const KNOWN: &Known = &[
    (tag::GRAD, size_of::<GradeTable>()),
    (tag::WRLD, crate::world::FAR_RECORD_SIZE),
    (tag::SPAC, size_of::<Space>()),
    (tag::OPEN, size_of::<Opening>()),
    (tag::MATL, size_of::<Material>()),
    (tag::MODL, size_of::<Model>()),
    (tag::GRUP, size_of::<Group>()),
    (tag::EDGE, 4),
    (tag::PTAB, size_of::<PageEntry>()),
    (tag::SEGS, size_of::<Segment>()),
    (tag::GEOM, 1),
    (tag::SHDR, size_of::<ShaderGroup>()),
    (tag::SHFN, size_of::<ShaderFunction>()),
    (tag::WGSL, 1),
    (tag::TEXT, size_of::<Texture>()),
    (tag::TMIP, size_of::<TextureMip>()),
    (tag::TSEG, size_of::<Segment>()),
    (tag::TEXD, 1),
    (tag::MOVR, size_of::<Mover>()),
    (tag::CLIP, size_of::<ClipKey>()),
    (tag::LITE, size_of::<Light>()),
    (tag::LIVE, size_of::<LiveValue>()),
    (tag::SPWN, size_of::<Spawn>()),
    (tag::RIDE, size_of::<Ride>()),
    (tag::ROUT, size_of::<Route>()),
    (tag::ROPT, size_of::<RoutePoint>()),
    (tag::COLL, size_of::<Collider>()),
    (tag::COLP, 12),
    (tag::COLI, 4),
    (tag::FELD, 1),
    (tag::GRND, size_of::<Ground>()),
    (tag::PLAC, size_of::<Placed>()),
    (tag::TBOX, size_of::<TileBox>()),
    (tag::SOLI, 1),
    (tag::SOLD, 1),
];

pub(crate) fn cast<T: Pod>(bytes: &[u8]) -> Result<&[T]> {
    try_cast_slice(bytes).map_err(|e| match e {
        bytemuck::PodCastError::TargetAlignmentGreaterAndInputNotAligned => Error::Alignment,
        _ => Error::Bad("length isn't a whole number of records"),
    })
}

pub(crate) fn slice<'a>(
    bytes: &'a [u8],
    at: u64,
    len: u64,
    what: &'static str,
) -> Result<&'a [u8]> {
    let end = at.checked_add(len).ok_or(Error::Bad("offset overflow"))?;
    let (at, end) = (
        usize::try_from(at).map_err(|_| Error::Bad("offset overflow"))?,
        usize::try_from(end).map_err(|_| Error::Bad("offset overflow"))?,
    );
    bytes.get(at..end).ok_or(Error::Short(what))
}

pub(crate) fn finite(v: &[f32]) -> bool {
    v.iter().all(|x| x.is_finite())
}

/// The header and chunk table.
#[derive(Clone, Copy, Debug)]
pub struct Root<'a> {
    pub header: &'a Header,
    pub chunks: &'a [ChunkEntry],
}

impl<'a> Root<'a> {
    /// Bytes the root takes, from the first 16 bytes of a file.
    pub fn len_from_prefix(bytes: &[u8]) -> Result<usize> {
        Self::len_of(bytes, MAGIC, MAJOR)
    }
    fn len_of(bytes: &[u8], magic: [u8; 8], version: u16) -> Result<usize> {
        if bytes.len() < 16 {
            return Err(Error::Short("header"));
        }
        if bytes[..8] != magic {
            return Err(Error::Magic);
        }
        let major = u16::from_le_bytes([bytes[8], bytes[9]]);
        let minor = u16::from_le_bytes([bytes[10], bytes[11]]);
        if major != version {
            return Err(Error::Version { major, minor });
        }
        let len = u32::from_le_bytes([bytes[12], bytes[13], bytes[14], bytes[15]]) as usize;
        let table = len.checked_sub(size_of::<Header>()).ok_or(Error::Bad("root length"))?;
        if len > MAX_ROOT || table % size_of::<ChunkEntry>() != 0 {
            return Err(Error::Bad("root length"));
        }
        Ok(len)
    }

    /// The container alone, for every kind of file that has one: each chunk is where and as large as it should be.
    pub(crate) fn open(bytes: &'a [u8], magic: [u8; 8], version: u16, known: &Known) -> Result<Self> {
        let len = Self::len_of(bytes, magic, version)?;
        let root = bytes.get(..len).ok_or(Error::Short("chunk table"))?;
        let (head, table) = root.split_at(size_of::<Header>());
        let header = &cast::<Header>(head)?[0];
        let chunks = cast::<ChunkEntry>(table)?;
        if root_hash(head, table) != header.root_hash {
            return Err(Error::Hash("root"));
        }
        let h = header;
        if h.chunk_count as usize != chunks.len() {
            return Err(Error::Bad("chunk count"));
        }
        let mut end = len as u64;
        for (i, c) in chunks.iter().enumerate() {
            let at = c.offset.get();
            if at < end || at % 16 != 0 {
                return Err(Error::Bad("chunks overlap or are out of order"));
            }
            end = at.checked_add(c.len as u64).ok_or(Error::Bad("offset overflow"))?;
            match known.iter().find(|k| k.0 == c.tag) {
                Some(&(_, stride)) => {
                    let raw = c.count as u64 * stride as u64;
                    let packed = c.flags & chunk_flags::PACKED != 0;
                    if c.stride as usize != stride || raw != c.len as u64 && !packed {
                        return Err(Error::Bad("chunk record size"));
                    }
                }
                None if c.flags & chunk_flags::REQUIRED != 0 => {
                    return Err(Error::UnknownChunk(c.tag));
                }
                None => {}
            }
            if c.part > 1 || chunks[..i].iter().any(|o| o.tag == c.tag && o.part == c.part) {
                return Err(Error::Bad("chunk appears twice"));
            }
        }
        if end > h.file_len.get() {
            return Err(Error::Bad("file length"));
        }
        Ok(Self { header, chunks })
    }

    /// `bytes` is the start of the file; more than the root is fine.
    pub fn parse(bytes: &'a [u8]) -> Result<Self> {
        let root = Self::open(bytes, MAGIC, MAJOR, KNOWN)?;
        let h = root.header;
        if h.page_size as usize != PAGE_SIZE {
            return Err(Error::Bad("page size"));
        }
        if h.far_pages > h.page_count
            || h.far_groups > h.group_count
            || h.far_edges > h.edge_count
            || h.far_segments > h.segment_count
            || h.pinned_pages > h.far_pages
            || h.pinned_groups > h.far_groups
        {
            return Err(Error::Bad("counts"));
        }
        let sum: u64 = h.tier_pages.iter().map(|&n| n as u64).sum();
        if sum != h.page_count as u64 {
            return Err(Error::Bad("pages by tier"));
        }
        if !finite(&h.bounds_min) || !finite(&h.bounds_max) || !h.ground.is_finite() {
            return Err(Error::Bad("bounds"));
        }
        if root.chunks.iter().any(|c| c.flags & chunk_flags::PACKED != 0) {
            return Err(Error::Bad("a packed chunk"));
        }
        let split = |tag, far: u32, all: u32| {
            root.count(tag, 0) == far && root.count(tag, 1) == all - far
        };
        if !split(tag::PTAB, h.far_pages, h.page_count)
            || !split(tag::GRUP, h.far_groups, h.group_count)
            || !split(tag::EDGE, h.far_edges, h.edge_count)
            || !split(tag::SEGS, h.far_segments, h.segment_count)
            || root.count(tag::MODL, 0) != h.model_count
            || root.count(tag::TSEG, 0) != h.tile_segment_count
        {
            return Err(Error::Bad("table sizes"));
        }
        if root.count(tag::WRLD, 0) != 1 || h.model_count == 0 {
            return Err(Error::MissingChunk(tag::WRLD));
        }
        Ok(root)
    }

    pub fn find(&self, tag: [u8; 4], part: u16) -> Option<&'a ChunkEntry> {
        self.chunks.iter().find(|c| c.tag == tag && c.part == part)
    }
    /// So many bytes from the start hold everything but pages, tiles and solid pages: a few MB.
    pub fn front_len(&self) -> u64 {
        let large = [tag::GEOM, tag::TEXD, tag::SOLD];
        let large = self.chunks.iter().filter(|c| large.contains(&c.tag));
        large.map(|c| c.offset.get()).min().unwrap_or(self.header.file_len.get())
    }
    pub fn count(&self, tag: [u8; 4], part: u16) -> u32 {
        self.find(tag, part).map_or(0, |c| c.count)
    }

    /// Checks a chunk's bytes, which may have been fetched on their own, and views them
    /// as records.
    pub fn chunk<T: Pod>(&self, tag: [u8; 4], part: u16, bytes: &'a [u8]) -> Result<&'a [T]> {
        let Some(c) = self.find(tag, part) else {
            return Ok(&[]);
        };
        if bytes.len() != c.len as usize {
            return Err(Error::Short("chunk"));
        }
        if hash16(bytes) != c.hash {
            return Err(Error::Hash("chunk"));
        }
        if size_of::<T>() != c.stride as usize {
            return Err(Error::Bad("chunk record type"));
        }
        cast(bytes)
    }

    /// The same, from the bytes of the whole file.
    pub fn chunk_in_file<T: Pod>(&self, tag: [u8; 4], part: u16, file: &'a [u8]) -> Result<&'a [T]> {
        let Some(c) = self.find(tag, part) else {
            return Ok(&[]);
        };
        self.chunk(tag, part, slice(file, c.offset.get(), c.len as u64, "chunk")?)
    }
}

pub(crate) fn root_hash(head: &[u8], table: &[u8]) -> [u8; 32] {
    let mut h = blake3::Hasher::new();
    h.update(&head[..size_of::<Header>() - 32]);
    h.update(&[0; 32]);
    h.update(table);
    *h.finalize().as_bytes()
}

/// A table in two parts with one numbering. `near` is empty until part 1 is loaded.
#[derive(Clone, Copy, Debug)]
pub struct Split<'a, T> {
    pub far: &'a [T],
    pub near: &'a [T],
}
impl<'a, T> Split<'a, T> {
    pub fn get(&self, i: u32) -> Option<&'a T> {
        let i = i as usize;
        match i.checked_sub(self.far.len()) {
            None => self.far.get(i),
            Some(j) => self.near.get(j),
        }
    }
    pub fn len(&self) -> usize {
        self.far.len() + self.near.len()
    }
    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
    pub fn iter(&self) -> impl Iterator<Item = &'a T> + use<'a, T> {
        self.far.iter().chain(self.near)
    }
}

/// The detail tree of one zone.
#[derive(Clone, Copy, Debug)]
pub struct Tables<'a> {
    pub models: &'a [Model],
    pub groups: Split<'a, Group>,
    pub edges: Split<'a, u32>,
    pub pages: Split<'a, PageEntry>,
    pub segments: Split<'a, Segment>,
}

impl<'a> Tables<'a> {
    fn edge_range(&self, first: u32, count: u32) -> Option<&'a [u32]> {
        let (a, n) = (first as usize, count as usize);
        let far = self.edges.far.len();
        let (part, a) = if a < far || (a == far && n == 0) {
            (self.edges.far, a)
        } else {
            (self.edges.near, a - far)
        };
        part.get(a..a.checked_add(n)?)
    }
    /// Groups that hold `g`'s coarser form. All must be drawn at weight 1 before `g`
    /// may be drawn, and stay so while it is.
    pub fn parents(&self, g: &Group) -> &'a [u32] {
        self.edge_range(g.first_edge, g.parent_count as u32).unwrap_or(&[])
    }
    /// Groups whose coarser form is in `g`: they must go before `g` can.
    pub fn children(&self, g: &Group) -> &'a [u32] {
        g.first_edge
            .checked_add(g.parent_count as u32)
            .and_then(|at| self.edge_range(at, g.child_count as u32))
            .unwrap_or(&[])
    }
    /// A model's coarsest groups. For the zone (model 0) their coarser form is the far
    /// record in WRLD.
    pub fn roots(&self, m: &Model) -> &'a [u32] {
        self.edge_range(m.first_root, m.root_count).unwrap_or(&[])
    }

    /// Checks the links between tables. `near` parts may be empty if not loaded yet. `paged`: the page table is here too. Without it nobody can say whether it goes with the groups.
    fn check(&self, h: &Header, paged: bool) -> Result<()> {
        let near = !self.groups.near.is_empty();
        let bad = |s| Err(Error::Bad(s));
        let full = |t: usize, far: u32, all: u32| t == far as usize || t == all as usize;
        if self.groups.far.len() != h.far_groups as usize
            || self.pages.far.len() != h.far_pages as usize
            || self.edges.far.len() != h.far_edges as usize
            || self.segments.far.len() != h.far_segments as usize
            || self.models.len() != h.model_count as usize
            || !full(self.groups.len(), h.far_groups, h.group_count)
            || !full(self.pages.len(), h.far_pages, h.page_count)
            || !full(self.edges.len(), h.far_edges, h.edge_count)
            || !full(self.segments.len(), h.far_segments, h.segment_count)
        {
            return bad("table length");
        }
        for m in self.models {
            if !finite(&m.sphere) || !finite(&m.origin) || !(-8..=24).contains(&m.grid_log2) {
                return bad("model");
            }
            let Some(roots) = self.edge_range(m.first_root, m.root_count) else {
                return bad("model roots");
            };
            if roots.iter().any(|&r| r >= h.group_count) || (m.top != NONE && !roots.contains(&m.top)) {
                return bad("model roots");
            }
        }
        for (i, g) in self.groups.iter().enumerate() {
            let i = i as u32;
            let far = i < h.far_groups;
            if !finite(&g.sphere) || g.sphere[3] < 0.0 || !g.error.is_finite() || g.error <= 0.0 {
                return bad("group numbers");
            }
            if !g.own_error.is_finite() || g.own_error < 0.0 {
                return bad("group error");
            }
            if g.model as usize >= self.models.len() || far != (g.tier >= FAR_TIER) {
                return bad("group model or tier");
            }
            let pages = if far { h.far_pages } else { h.page_count };
            let end = g.first_page.checked_add(g.page_count as u32);
            if g.page_count == 0 || end.is_none_or(|e| paged && e > pages) {
                return bad("group pages");
            }
            let own = if paged { g.first_page..g.first_page + g.page_count as u32 } else { 0..0 };
            for p in own {
                let e = self.pages.get(p).ok_or(Error::Bad("group pages"))?;
                if e.kind == page_kind::NEAR
                    || i < e.first_group
                    || i - e.first_group >= e.group_count as u32
                {
                    return bad("group and page disagree");
                }
            }
            let n = g.parent_count as u32 + g.child_count as u32;
            let Some(edges) = self.edge_range(g.first_edge, n) else {
                return bad("group edges");
            };
            let (parents, children) = edges.split_at(g.parent_count as usize);
            for &p in parents {
                // Coarser groups come first, so there can be no loop.
                if p >= i {
                    return bad("parent order");
                }
                let q = self.groups.get(p).ok_or(Error::Bad("parent"))?;
                if q.error < 2.0 * g.error && q.error != NEVER {
                    return bad("parent error isn't twice the child's");
                }
                if q.model == g.model && !encloses(q.sphere, g.sphere) {
                    return bad("parent sphere doesn't enclose the child's");
                }
                if !self.children(q).contains(&i) {
                    return bad("edge isn't in both directions");
                }
            }
            for &c in children {
                if c <= i || c >= h.group_count {
                    return bad("child order");
                }
                if let Some(q) = self.groups.get(c)
                    && !self.parents(q).contains(&i)
                {
                    return bad("edge isn't in both directions");
                }
            }
        }
        for (i, p) in self.pages.iter().enumerate() {
            let i = i as u32;
            if !finite(&p.sphere) || !p.error.is_finite() {
                return bad("page numbers");
            }
            let s = self.segments.get(p.segment).ok_or(Error::Bad("page segment"))?;
            if i < s.first_page || i - s.first_page >= s.page_count as u32 {
                return bad("page and segment disagree");
            }
            match p.kind {
                page_kind::GEOMETRY | page_kind::INSTANCES => {
                    let end = p.first_group.checked_add(p.group_count as u32);
                    if p.group_count == 0 || end.is_none_or(|e| e > h.group_count) {
                        return bad("page groups");
                    }
                    if p.near_page != NONE
                        && self.pages.get(p.near_page).is_none_or(|n| {
                            n.kind != page_kind::NEAR || n.first_group != i
                        })
                    {
                        return bad("near page");
                    }
                }
                page_kind::NEAR => {
                    if self.pages.get(p.first_group).is_none_or(|g| g.near_page != i) {
                        return bad("near page");
                    }
                }
                _ => return bad("page kind"),
            }
        }
        check_segments(self.segments.iter(), if near { h.page_count } else { h.far_pages }, h)?;
        Ok(())
    }
}

fn check_segments<'a>(
    segs: impl Iterator<Item = &'a Segment>,
    pages: u32,
    h: &Header,
) -> Result<()> {
    let mut next = 0u32;
    let mut end = 0u64;
    for s in segs {
        if s.first_page != next || s.page_count == 0 || s.page_count as usize > SEGMENT_PAGES {
            return Err(Error::Bad("segment pages"));
        }
        next = next.checked_add(s.page_count as u32).ok_or(Error::Bad("segment pages"))?;
        if s.raw as usize != s.page_count as usize * PAGE_SIZE || s.stored > 2 * s.raw {
            return Err(Error::Bad("segment size"));
        }
        let at = s.offset.get();
        if at < end {
            return Err(Error::Bad("segments overlap"));
        }
        end = at.checked_add(s.stored as u64).ok_or(Error::Bad("offset overflow"))?;
        if end > h.file_len.get() {
            return Err(Error::Bad("segment is outside the file"));
        }
    }
    if next != pages {
        return Err(Error::Bad("segments don't cover the pages"));
    }
    Ok(())
}

/// True if sphere `a` holds sphere `b`, allowing for rounding.
pub fn encloses(a: [f32; 4], b: [f32; 4]) -> bool {
    let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    let d = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt();
    d + b[3] <= a[3] * 1.0001 + 1e-3
}

/// The tables of a zone beside its shape.
#[derive(Clone, Copy, Debug)]
pub struct Things<'a> {
    pub spaces: &'a [Space],
    pub grades: &'a [GradeTable],
    pub openings: &'a [Opening],
    pub materials: &'a [Material],
    pub shader_groups: &'a [ShaderGroup],
    pub shader_functions: &'a [ShaderFunction],
    pub wgsl: &'a str,
    pub textures: &'a [Texture],
    pub texture_mips: &'a [TextureMip],
    /// Those that are read by place, by texture, and where their tiles are read.
    pub placed: &'a [Placed],
    pub tile_boxes: &'a [TileBox],
    /// The picture of its ground from above, if it has one.
    pub ground: Option<&'a Ground>,
    pub movers: &'a [Mover],
    pub clip_keys: &'a [ClipKey],
    pub lights: &'a [Light],
    pub live: &'a [LiveValue],
    pub spawns: &'a [Spawn],
    pub rides: &'a [Ride],
    pub routes: &'a [Route],
    pub route_points: &'a [RoutePoint],
    /// For `field::Fields::parse`, which checks it. Empty without fields.
    pub fields: &'a [u8],
    /// For `solid::Solid::parse`, which has checked it. Empty without solid shapes.
    pub solid: &'a [u8],
}

/// A whole file in memory. For the server, the tools and the tests.
#[derive(Clone, Copy, Debug)]
pub struct Shard<'a> {
    pub bytes: &'a [u8],
    pub root: Root<'a>,
    pub tables: Tables<'a>,
    pub far: &'a crate::world::FarRecord,
    pub tile_segments: &'a [Segment],
    /// Pages of its solid shapes, each with a hash of its own.
    pub solid_pages: &'a [u8],
    pub things: Things<'a>,
}
impl<'a> std::ops::Deref for Shard<'a> {
    type Target = Things<'a>;
    fn deref(&self) -> &Things<'a> {
        &self.things
    }
}

fn text(bytes: &[u8]) -> Result<&str> {
    std::str::from_utf8(bytes).map_err(|_| Error::Bad("shader text"))
}

/// Several tables in one part of a zone file: their number, then `[tag, bytes a record, records]` for each,
/// then the records, each table at a multiple of 4.
#[derive(Clone, Copy, Debug, Default)]
pub struct Bundle<'a> {
    bytes: &'a [u8],
    list: &'a [[u32; 3]],
}
impl<'a> Bundle<'a> {
    pub fn parse(bytes: &'a [u8]) -> Result<Self> {
        let Some((n, rest)) = bytes.split_first_chunk::<4>() else { return Ok(Self::default()) };
        let n = u32::from_le_bytes(*n);
        let len = if n <= 64 { n as usize * 12 } else { return Err(Error::Bad("bundle")) };
        let (list, _) = rest.split_at_checked(len).ok_or(Error::Short("bundle"))?;
        let b = Self { bytes, list: cast(list)? };
        // So that `get` finds every table whole.
        let end = (0..b.list.len()).try_fold(4 + len, |at, i| at.checked_add(b.size(i)?));
        let twice = (0..b.list.len()).any(|i| b.list[..i].iter().any(|o| o[0] == b.list[i][0]));
        if end != Some(bytes.len()) || twice {
            return Err(Error::Bad("bundle"));
        }
        Ok(b)
    }
    fn size(&self, i: usize) -> Option<usize> {
        let [_, stride, count] = self.list[i];
        (stride as usize).checked_mul(count as usize)?.checked_next_multiple_of(4)
    }
    /// Empty if it isn't there.
    pub fn get<T: Pod>(&self, tag: [u8; 4]) -> Result<&'a [T]> {
        let mut at = 4 + self.list.len() * 12;
        for (i, [t, stride, count]) in self.list.iter().enumerate() {
            if *t == u32::from_le_bytes(tag) {
                if *stride as usize != size_of::<T>() {
                    return Err(Error::Bad("size of a table's records"));
                }
                return cast(slice(self.bytes, at as u64, *stride as u64 * *count as u64, "table")?);
            }
            at += self.size(i).unwrap_or(0);
        }
        Ok(&[])
    }
}
/// The bytes of a [`Bundle`]. Each table is a tag, the size of a record and the records. Empty ones are
/// left out.
pub fn write_bundle(list: &[([u8; 4], usize, Vec<u8>)]) -> Vec<u8> {
    let list: Vec<_> = list.iter().filter(|t| !t.2.is_empty()).collect();
    let mut out = (list.len() as u32).to_le_bytes().to_vec();
    for (tag, stride, bytes) in &list {
        out.extend(tag);
        out.extend((*stride as u32).to_le_bytes());
        out.extend(((bytes.len() / stride) as u32).to_le_bytes());
    }
    for (_, _, bytes) in &list {
        out.extend(bytes);
        out.resize(out.len().next_multiple_of(4), 0);
    }
    out
}

impl<'a> Things<'a> {
    /// From the parts of a zone file. [`Things::check`] is still to be run.
    pub fn of(near: Bundle<'a>, more: Bundle<'a>, fields: &'a [u8]) -> Result<Self> {
        Ok(Self {
            spaces: near.get(tag::SPAC)?,
            grades: near.get(tag::GRAD)?,
            openings: near.get(tag::OPEN)?,
            materials: near.get(tag::MATL)?,
            shader_groups: near.get(tag::SHDR)?,
            shader_functions: near.get(tag::SHFN)?,
            wgsl: text(near.get(tag::WGSL)?)?,
            textures: near.get(tag::TEXT)?,
            texture_mips: near.get(tag::TMIP)?,
            placed: near.get(tag::PLAC)?,
            tile_boxes: near.get(tag::TBOX)?,
            ground: near.get(tag::GRND)?.first(),
            movers: near.get(tag::MOVR)?,
            clip_keys: near.get(tag::CLIP)?,
            lights: near.get(tag::LITE)?,
            live: near.get(tag::LIVE)?,
            solid: near.get(tag::SOLI)?,
            spawns: more.get(tag::SPWN)?,
            rides: more.get(tag::RIDE)?,
            routes: more.get(tag::ROUT)?,
            route_points: more.get(tag::ROPT)?,
            fields,
        })
    }

    /// That everything they name is there. `tiles` is how many texture tiles the file has.
    pub fn check(&self, tiles: u32) -> Result<()> {
        let bad = |s| Err(Error::Bad(s));
        if self.spaces.iter().any(|s| {
            s.sky_material != NONE
                && self.materials.get(s.sky_material as usize).is_none_or(|m| m.shader == NONE)
        }) {
            return bad("sky material");
        }
        if self.spaces.iter().any(|s| s.grade as usize > self.grades.len()) {
            return bad("space grade");
        }
        for m in self.materials {
            if m.shader != NONE && m.shader as usize >= self.shader_functions.len() {
                return bad("material shader");
            }
            if m.textures.iter().any(|&t| t != NONE && t as usize >= self.textures.len()) {
                return bad("material texture");
            }
        }
        for f in self.shader_functions {
            if f.group as usize >= self.shader_groups.len() {
                return bad("shader function group");
            }
        }
        let within = |first: u32, count: u32, len: usize| {
            first as u64 + count as u64 <= len as u64
        };
        for g in self.shader_groups {
            let at = g.wgsl_offset as usize;
            if !within(g.first_function, g.function_count as u32, self.shader_functions.len())
                || at.checked_add(g.wgsl_len as usize).is_none_or(|e| self.wgsl.get(at..e).is_none())
            {
                return bad("shader group");
            }
        }
        for t in self.textures {
            let n = t.layers as u32 * t.mips as u32;
            if n == 0 || !within(t.first_mip, n, self.texture_mips.len()) {
                return bad("texture mips");
            }
            let numbers = crate::zone::texture_form::is_numbers(t.form);
            if t.form != crate::zone::texture_form::ASTC4 && !numbers {
                return bad("a texture stored in a way that this reader doesn't know");
            }
            if numbers && (t.flags & 1 != 0 || t.layers != 1) {
                return bad("a texture of numbers with colours or layers");
            }
            if t.form == crate::zone::texture_form::WHOLE8 && (t.mips != 1 || t.width == 0 || !t.width.is_multiple_of(120)) {
                return bad("a whole texture with mips, or that isn't as wide as its tiles");
            }
        }
        if self.textures.iter().filter(|t| t.form == crate::zone::texture_form::WHOLE8).count() > 1 {
            return bad("more than one whole texture, and the card has room for one");
        }
        if let Some(g) = self.ground {
            let t = self.textures.get(g.texture as usize).ok_or(Error::Bad("ground texture"))?;
            let sizes = self.texture_mips[t.first_mip as usize..].iter().map(|m| [m.width, m.height]);
            if t.layers != 1 || t.flags != 1 || t.form != crate::zone::texture_form::ASTC4 || !sizes.take(t.mips as usize).eq(GROUND_MIPS.map(|m| [m; 2])) {
                return bad("ground picture");
            }
            // The renderer takes these as given, so far.
            if g.width != GROUND_CELL || g.corner != [-GROUND_CELL / 2.0; 2] {
                return bad("a ground picture that isn't one cell");
            }
            if !g.light.iter().all(|v| v.is_finite() && *v > 0.0) {
                return bad("light on the ground picture");
            }
        }
        for m in self.texture_mips {
            let n = m.tiles_x as u32 * m.tiles_y as u32;
            if !within(m.first_tile, n, tiles as usize) {
                return bad("texture tiles");
            }
        }
        let mut boxes = 0;
        for (i, p) in self.placed.iter().enumerate() {
            let t = self.textures.get(p.texture as usize).ok_or(Error::Bad("a picture by place without its texture"))?;
            let m = &self.texture_mips[t.first_mip as usize];
            if (t.layers, t.mips) != (1, 1) || t.flags & 3 != 0 || i > 0 && self.placed[i - 1].texture >= p.texture {
                return bad("a picture by place that has sizes, layers or colours, repeats, or stands twice");
            }
            if !p.reach.is_finite() || p.reach < 0.0 || p.missing >> 28 != 0 || p.first_box != boxes {
                return bad("a picture by place");
            }
            boxes += m.tiles_x as u32 * m.tiles_y as u32;
        }
        if boxes as usize != self.tile_boxes.len() {
            return bad("places of a picture's tiles");
        }
        for (i, m) in self.movers.iter().enumerate() {
            if m.parent >= i as i32 || m.parent < -1 {
                return bad("mover parent");
            }
            if !within(m.first_key, m.key_count, self.clip_keys.len()) {
                return bad("mover keys");
            }
        }
        for l in self.lights {
            if l.space as usize >= self.spaces.len()
                || l.mover >= self.movers.len() as i32
                || l.live >= self.live.len() as i32
            {
                return bad("light");
            }
        }
        for r in self.routes {
            if !within(r.first_point, r.point_count, self.route_points.len()) {
                return bad("route points");
            }
        }
        Ok(())
    }
}

impl<'a> Shard<'a> {
    pub fn parse(file: &'a [u8]) -> Result<Self> {
        if Root::parse(file)?.header.file_len.get() != file.len() as u64 {
            return Err(Error::Short("whole file"));
        }
        Self::parse_front(file)
    }

    /// The same from the first [`Root::front_len`] bytes alone. Pages, tiles and solid pages then
    /// have to come from elsewhere: `solid_pages` is empty, and `segment_bytes` finds nothing.
    pub fn parse_front(file: &'a [u8]) -> Result<Self> {
        Self::front(file, true)
    }

    /// The same for a front that `zone::today` made up without its table of pages. Its groups still say how many they have.
    pub fn parse_unpaged(file: &'a [u8]) -> Result<Self> {
        Self::front(file, false)
    }

    fn front(file: &'a [u8], paged: bool) -> Result<Self> {
        let root = Root::parse(file)?;
        if !paged && root.header.page_count > 0 {
            return Err(Error::Bad("a table of pages where none belongs"));
        }
        fn both<'a, T: Pod>(root: &Root<'a>, tag: [u8; 4], file: &'a [u8]) -> Result<Split<'a, T>> {
            Ok(Split {
                far: root.chunk_in_file(tag, 0, file)?,
                near: root.chunk_in_file(tag, 1, file)?,
            })
        }
        let tables = Tables {
            models: root.chunk_in_file(tag::MODL, 0, file)?,
            groups: both(&root, tag::GRUP, file)?,
            edges: both(&root, tag::EDGE, file)?,
            pages: both(&root, tag::PTAB, file)?,
            segments: both(&root, tag::SEGS, file)?,
        };
        tables.check(root.header, paged)?;
        let far = root.chunk_in_file::<crate::world::FarRecord>(tag::WRLD, 0, file)?;
        fn get<'a, T: Pod>(root: &Root<'a>, tag: [u8; 4], file: &'a [u8]) -> Result<&'a [T]> {
            root.chunk_in_file(tag, 0, file)
        }
        let s = Self {
            bytes: file,
            root,
            tables,
            far: far.first().ok_or(Error::MissingChunk(tag::WRLD))?,
            tile_segments: get(&root, tag::TSEG, file)?,
            solid_pages: match root.find(tag::SOLD, 0) {
                Some(c) => slice(file, c.offset.get(), c.len as u64, "chunk").unwrap_or(&[]),
                None => &[],
            },
            things: Things {
                spaces: get(&root, tag::SPAC, file)?,
                grades: get(&root, tag::GRAD, file)?,
                openings: get(&root, tag::OPEN, file)?,
                materials: get(&root, tag::MATL, file)?,
                shader_groups: get(&root, tag::SHDR, file)?,
                shader_functions: get(&root, tag::SHFN, file)?,
                wgsl: text(get(&root, tag::WGSL, file)?)?,
                textures: get(&root, tag::TEXT, file)?,
                texture_mips: get(&root, tag::TMIP, file)?,
                placed: get(&root, tag::PLAC, file)?,
                tile_boxes: get(&root, tag::TBOX, file)?,
                ground: get(&root, tag::GRND, file)?.first(),
                movers: get(&root, tag::MOVR, file)?,
                clip_keys: get(&root, tag::CLIP, file)?,
                lights: get(&root, tag::LITE, file)?,
                live: get(&root, tag::LIVE, file)?,
                spawns: get(&root, tag::SPWN, file)?,
                rides: get(&root, tag::RIDE, file)?,
                routes: get(&root, tag::ROUT, file)?,
                route_points: get(&root, tag::ROPT, file)?,
                fields: get(&root, tag::FELD, file)?,
                solid: get(&root, tag::SOLI, file)?,
            },
        };
        s.check()?;
        Ok(s)
    }

    fn check(&self) -> Result<()> {
        self.far.check()?;
        if !self.solid.is_empty() {
            let pages = self.root.find(tag::SOLD, 0).map_or(0, |c| c.len as u64);
            crate::solid::Solid::parse(self.solid, pages)?;
        }
        check_segments(self.tile_segments.iter(), self.root.header.tile_count, self.root.header)?;
        self.things.check(self.root.header.tile_count)
    }

    pub fn segment_bytes(&self, s: &Segment) -> Result<&'a [u8]> {
        slice(self.bytes, s.offset.get(), s.stored as u64, "segment")
    }

    /// Checks and unpacks every page. Allocates.
    pub fn decode_all_pages(&self) -> Result<Vec<u8>> {
        self.decode_all(self.tables.segments.iter())
    }
    pub fn decode_all_tiles(&self) -> Result<Vec<u8>> {
        self.decode_all(self.tile_segments.iter())
    }
    fn decode_all<'s>(&self, segs: impl Iterator<Item = &'s Segment>) -> Result<Vec<u8>> {
        let mut out = Vec::new();
        let mut decoder = Decoder::new();
        for s in segs {
            let at = out.len();
            out.resize(at + s.raw as usize, 0);
            decoder.decode(s, self.segment_bytes(s)?, &mut out[at..])?;
        }
        Ok(out)
    }
}

/// A decoded geometry page. [`Page::parse`] checks only the header and offsets;
/// [`crate::check_page`] checks everything a shader would follow.
#[derive(Clone, Copy, Debug)]
pub struct Page<'a> {
    pub header: &'a PageHeader,
    pub clusters: &'a [Cluster],
    pub points: &'a [crate::Point],
    /// Three point numbers inside the cluster, then a spare byte.
    pub triangles: &'a [[u8; 4]],
}

impl<'a> Page<'a> {
    pub fn header(bytes: &'a [u8]) -> Result<&'a PageHeader> {
        if bytes.len() != PAGE_SIZE {
            return Err(Error::Short("page"));
        }
        Ok(&cast::<PageHeader>(&bytes[..size_of::<PageHeader>()])?[0])
    }
    fn part<T: Pod>(bytes: &'a [u8], at: u16, count: u16) -> Result<&'a [T]> {
        let len = count as u64 * size_of::<T>() as u64;
        if (at as usize) < size_of::<PageHeader>() || !at.is_multiple_of(4) {
            return Err(Error::Bad("page offset"));
        }
        cast(slice(bytes, at as u64, len, "page part")?)
    }
    pub fn parse(bytes: &'a [u8]) -> Result<Self> {
        let h = Self::header(bytes)?;
        if h.kind != page_kind::GEOMETRY {
            return Err(Error::Bad("page kind"));
        }
        Ok(Self {
            header: h,
            clusters: Self::part(bytes, h.cluster_offset, h.cluster_count)?,
            points: Self::part(bytes, h.point_offset, h.point_count)?,
            triangles: Self::part(bytes, h.triangle_offset, h.triangle_count)?,
        })
    }
    /// The points of a NEAR page.
    pub fn parse_near(bytes: &'a [u8]) -> Result<&'a [NearPoint]> {
        let h = Self::header(bytes)?;
        if h.kind != page_kind::NEAR {
            return Err(Error::Bad("page kind"));
        }
        Self::part(bytes, h.point_offset, h.point_count)
    }
    /// The runs and placements of an INSTANCES page.
    pub fn parse_instances(bytes: &'a [u8]) -> Result<(&'a [InstanceRun], &'a [Instance])> {
        let h = Self::header(bytes)?;
        if h.kind != page_kind::INSTANCES {
            return Err(Error::Bad("page kind"));
        }
        Ok((
            Self::part(bytes, h.cluster_offset, h.cluster_count)?,
            Self::part(bytes, h.point_offset, h.point_count)?,
        ))
    }
}

/// The bytes of any record, for uploads.
pub fn bytes_of<T: Pod>(records: &[T]) -> &[u8] {
    cast_slice(records)
}
