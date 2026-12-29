//! Puts a shard file together: for the cook a whole one, and for whoever opens a zone file its front (`zone::today`).
//! The latter runs in a phone, so all is written straight to its place, and nothing is copied on the way.

use crate::read::{Result, Shard, root_hash};
use crate::types::*;
use crate::world::FarRecord;
use crate::{FAR_TIER, PAGE_SIZE, hash16};
use bytemuck::{Pod, bytes_of, cast_slice, cast_slice_mut};

/// A segment packed by the caller, since packing needs a C library this crate avoids.
#[derive(Clone, Debug)]
pub struct PackedSegment {
    pub stored: Vec<u8>,
    pub codec: u8,
    pub page_count: u16,
    pub tier: u8,
}

/// All parts of a shard. Groups, pages and edges must already be in file order: pinned
/// first, then by falling tier.
#[derive(Clone, Debug, Default)]
pub struct ShardParts {
    /// Its counts, offsets and hashes are filled in by `write`.
    pub header: Header,
    pub far: Option<Box<FarRecord>>,
    pub models: Vec<Model>,
    pub groups: Vec<Group>,
    pub edges: Vec<u32>,
    /// Edges that belong to far groups and to model roots; they come first.
    pub far_edges: u32,
    pub pages: Vec<PageEntry>,
    pub segments: Vec<PackedSegment>,
    pub tile_segments: Vec<PackedSegment>,
    pub spaces: Vec<Space>,
    pub grades: Vec<GradeTable>,
    pub openings: Vec<Opening>,
    pub materials: Vec<Material>,
    pub shader_groups: Vec<ShaderGroup>,
    pub shader_functions: Vec<ShaderFunction>,
    pub wgsl: String,
    pub textures: Vec<Texture>,
    pub texture_mips: Vec<TextureMip>,
    /// The pictures that are read by place, and where each of their tiles is.
    pub placed: Vec<Placed>,
    pub tile_boxes: Vec<TileBox>,
    /// The picture of its ground from above.
    pub ground: Option<Ground>,
    pub movers: Vec<Mover>,
    pub clip_keys: Vec<ClipKey>,
    pub lights: Vec<Light>,
    pub live: Vec<LiveValue>,
    pub spawns: Vec<Spawn>,
    pub rides: Vec<Ride>,
    pub routes: Vec<Route>,
    pub route_points: Vec<RoutePoint>,
    pub colliders: Vec<Collider>,
    pub collider_points: Vec<RoutePoint>,
    pub collider_indices: Vec<u32>,
    /// The whole `FELD` chunk, as `field::write` makes it.
    pub fields: Vec<u8>,
    /// The `SOLI` and `SOLD` chunks, both or neither.
    pub solid: Vec<u8>,
    pub solid_pages: Vec<u8>,
}

/// Pages packed into one segment. Readers take up to `SEGMENT_PAGES`. A picture needs pages from
/// all over a file, so with 16 together about a third more comes over the line than is used.
/// With 4 it's about an eighth, and files are 1% larger than with 16. With 1 they'd be 4 to 6%.
pub const PAGES_TOGETHER: usize = 4;

/// How pages should be cut into segments: no more than `PAGES_TOGETHER` to a segment, and
/// never two tiers, or both table parts, in one.
pub fn segment_runs(pages: &[PageEntry]) -> Vec<std::ops::Range<usize>> {
    let mut runs = Vec::new();
    let mut start = 0;
    for i in 1..=pages.len() {
        let cut = i == pages.len() || {
            let (a, b) = (&pages[start], &pages[i]);
            i - start == PAGES_TOGETHER || a.tier != b.tier || a.flags != b.flags
        };
        if cut {
            runs.push(start..i);
            start = i;
        }
    }
    runs
}

/// The same as [`ShardParts`], wherever each of them lies.
#[derive(Default)]
pub(crate) struct Lists<'a> {
    pub header: Header,
    pub far: Option<&'a FarRecord>,
    pub models: &'a [Model],
    pub groups: &'a [Group],
    pub edges: &'a [u32],
    pub far_edges: u32,
    pub pages: &'a [PageEntry],
    pub segments: &'a [PackedSegment],
    pub tile_segments: &'a [PackedSegment],
    pub spaces: &'a [Space],
    pub grades: &'a [GradeTable],
    pub openings: &'a [Opening],
    pub materials: &'a [Material],
    pub shader_groups: &'a [ShaderGroup],
    pub shader_functions: &'a [ShaderFunction],
    pub wgsl: &'a str,
    pub textures: &'a [Texture],
    pub texture_mips: &'a [TextureMip],
    pub placed: &'a [Placed],
    pub tile_boxes: &'a [TileBox],
    pub ground: Option<&'a Ground>,
    pub movers: &'a [Mover],
    pub clip_keys: &'a [ClipKey],
    pub lights: &'a [Light],
    pub live: &'a [LiveValue],
    pub spawns: &'a [Spawn],
    pub rides: &'a [Ride],
    pub routes: &'a [Route],
    pub route_points: &'a [RoutePoint],
    pub colliders: &'a [Collider],
    pub collider_points: &'a [RoutePoint],
    pub collider_indices: &'a [u32],
    pub fields: &'a [u8],
    pub solid: &'a [u8],
    pub solid_pages: &'a [u8],
}

struct Chunk<'a> {
    entry: ChunkEntry,
    bytes: &'a [u8],
}

/// Without its hash, which `put_together` adds once nothing in it changes any more.
fn table<T: Pod>(tag: [u8; 4], part: u16, records: &[T]) -> Chunk<'_> {
    let bytes = cast_slice::<T, u8>(records);
    Chunk {
        entry: ChunkEntry {
            tag,
            part,
            flags: chunk_flags::REQUIRED,
            len: bytes.len() as u32,
            count: records.len() as u32,
            stride: size_of::<T>() as u32,
            ..Default::default()
        },
        bytes,
    }
}

fn segment_table(list: &[PackedSegment]) -> Vec<Segment> {
    let mut page = 0;
    list.iter()
        .map(|s| {
            let first_page = page;
            page += s.page_count as u32;
            Segment {
                stored: s.stored.len() as u32,
                raw: s.page_count as u32 * PAGE_SIZE as u32,
                first_page,
                page_count: s.page_count,
                codec: s.codec,
                tier: s.tier,
                hash: hash16(&s.stored),
                ..Default::default()
            }
        })
        .collect()
}

impl ShardParts {
    /// The parts of a finished file. Written again they give the same bytes, unless the file
    /// holds chunks that this code doesn't know: compare before you trust it.
    pub fn of(shard: &Shard) -> Result<Self> {
        let t = &shard.tables;
        let packed = |s: &Segment| {
            let stored = shard.segment_bytes(s)?.to_vec();
            Ok(PackedSegment { stored, codec: s.codec, page_count: s.page_count, tier: s.tier })
        };
        Ok(Self {
            segments: t.segments.iter().map(packed).collect::<Result<_>>()?,
            tile_segments: shard.tile_segments.iter().map(packed).collect::<Result<_>>()?,
            solid_pages: shard.solid_pages.to_vec(),
            ..Self::of_tables(shard)?
        })
    }
    /// The same without what a front doesn't have: segments, tiles and solid pages.
    pub fn of_tables(shard: &Shard) -> Result<Self> {
        let (t, h) = (&shard.tables, shard.root.header);
        let list = |tag| shard.root.chunk_in_file::<RoutePoint>(tag, 0, shard.bytes);
        Ok(Self {
            header: *h,
            far: Some(Box::new(*shard.far)),
            models: t.models.to_vec(),
            groups: t.groups.iter().copied().collect(),
            edges: t.edges.iter().copied().collect(),
            far_edges: h.far_edges,
            pages: t.pages.iter().copied().collect(),
            segments: vec![],
            tile_segments: vec![],
            spaces: shard.spaces.to_vec(),
            grades: shard.grades.to_vec(),
            openings: shard.openings.to_vec(),
            materials: shard.materials.to_vec(),
            shader_groups: shard.shader_groups.to_vec(),
            shader_functions: shard.shader_functions.to_vec(),
            wgsl: shard.wgsl.to_owned(),
            textures: shard.textures.to_vec(),
            texture_mips: shard.texture_mips.to_vec(),
            placed: shard.placed.to_vec(),
            tile_boxes: shard.tile_boxes.to_vec(),
            ground: shard.ground.copied(),
            movers: shard.movers.to_vec(),
            clip_keys: shard.clip_keys.to_vec(),
            lights: shard.lights.to_vec(),
            live: shard.live.to_vec(),
            spawns: shard.spawns.to_vec(),
            rides: shard.rides.to_vec(),
            routes: shard.routes.to_vec(),
            route_points: shard.route_points.to_vec(),
            colliders: shard.root.chunk_in_file(tag::COLL, 0, shard.bytes)?.to_vec(),
            collider_points: list(tag::COLP)?.to_vec(),
            collider_indices: shard.root.chunk_in_file(tag::COLI, 0, shard.bytes)?.to_vec(),
            fields: shard.fields.to_vec(),
            solid: shard.solid.to_vec(),
            solid_pages: vec![],
        })
    }

    /// The file's bytes. Reads them back and checks them before returning.
    pub fn write(&self) -> Result<Vec<u8>> {
        let mut out = Vec::new();
        self.lists().put_together(self.solid_pages.len() as u64, |len| {
            out.resize(len, 0);
            &mut out
        });
        Shard::parse(&out)?;
        Ok(out)
    }
    fn lists(&self) -> Lists<'_> {
        Lists {
            header: self.header,
            far: self.far.as_deref(),
            models: &self.models,
            groups: &self.groups,
            edges: &self.edges,
            far_edges: self.far_edges,
            pages: &self.pages,
            segments: &self.segments,
            tile_segments: &self.tile_segments,
            spaces: &self.spaces,
            grades: &self.grades,
            openings: &self.openings,
            materials: &self.materials,
            shader_groups: &self.shader_groups,
            shader_functions: &self.shader_functions,
            wgsl: &self.wgsl,
            textures: &self.textures,
            texture_mips: &self.texture_mips,
            placed: &self.placed,
            tile_boxes: &self.tile_boxes,
            ground: self.ground.as_ref(),
            movers: &self.movers,
            clip_keys: &self.clip_keys,
            lights: &self.lights,
            live: &self.live,
            spawns: &self.spawns,
            rides: &self.rides,
            routes: &self.routes,
            route_points: &self.route_points,
            colliders: &self.colliders,
            collider_points: &self.collider_points,
            collider_indices: &self.collider_indices,
            fields: &self.fields,
            solid: &self.solid,
            solid_pages: &self.solid_pages,
        }
    }
}

impl Lists<'_> {
    /// The first [`Root::front_len`] bytes of a file whose segments and solid pages aren't here: `solid_len`
    /// says how long the latter are. For `today`, which may leave its pages out: see [`Shard::parse_unpaged`].
    pub(crate) fn write_front(&self, solid_len: u64) -> Result<Vec<u32>> {
        let (mut words, mut all) = (Vec::new(), 0);
        self.put_together(solid_len, |len| {
            all = len;
            words = vec![0u32; len.div_ceil(4)];
            &mut cast_slice_mut(&mut words)[..len]
        });
        let front = &cast_slice(&words)[..all];
        match self.pages {
            [] => Shard::parse_unpaged(front)?,
            _ => Shard::parse_front(front)?,
        };
        Ok(words)
    }
    /// `room` is asked once, for as many zeros as the file has bytes.
    fn put_together<'o>(&self, solid_len: u64, room: impl FnOnce(usize) -> &'o mut [u8]) {
        let far = |t: u8| t >= FAR_TIER;
        let far_groups = self.groups.partition_point(|g| far(g.tier));
        let far_pages = self.pages.partition_point(|p| far(p.tier));
        let far_segments = self.segments.partition_point(|s| far(s.tier));
        let far_edges = self.far_edges as usize;
        let mut segs = segment_table(self.segments);
        for (i, p) in self.pages.iter().enumerate() {
            debug_assert!({
                let s = &segs[p.segment as usize];
                (s.first_page..s.first_page + s.page_count as u32).contains(&(i as u32))
            });
        }
        let mut tile_segs = segment_table(self.tile_segments);

        let mut h = self.header;
        h.magic = MAGIC;
        (h.major, h.minor) = (MAJOR, MINOR);
        h.page_size = PAGE_SIZE as u32;
        h.texture_family = 1;
        h.page_count = self.pages.len() as u32;
        h.group_count = self.groups.len() as u32;
        h.edge_count = self.edges.len() as u32;
        h.segment_count = segs.len() as u32;
        h.far_pages = far_pages as u32;
        h.far_groups = far_groups as u32;
        h.far_edges = far_edges as u32;
        h.far_segments = far_segments as u32;
        h.pinned_pages =
            self.pages.iter().take_while(|p| p.flags & page_flags::PINNED != 0).count() as u32;
        h.pinned_groups =
            self.groups.iter().take_while(|g| g.flags & group_flags::PINNED != 0).count() as u32;
        h.tile_segment_count = tile_segs.len() as u32;
        h.tile_count = self.tile_segments.iter().map(|s| s.page_count as u32).sum();
        h.model_count = self.models.len() as u32;
        h.tier_pages = [0; 12];
        for p in self.pages {
            h.tier_pages[(p.tier as usize).min(11)] += 1;
        }

        // The order a client wants them: what far cells need, then the rest.
        fn tables<'a>(l: &Lists<'a>, [far_groups, far_edges, far_pages, far_segments]: [usize; 4], [segs, tile_segs]: [&'a [Segment]; 2]) -> Vec<Chunk<'a>> {
            // Not required: a reader that doesn't know them leaves the plants out, and keeps
            // the ground's own colours.
            let optional = |c: Chunk<'a>| Chunk { entry: ChunkEntry { flags: 0, ..c.entry }, ..c };
            let fields = optional(table(tag::FELD, 0, l.fields));
            let solid = optional(table(tag::SOLI, 0, l.solid));
            let ground = optional(table(tag::GRND, 0, l.ground.map_or(&[], std::slice::from_ref)));
            // One that doesn't know these loads all of such a picture.
            let placed = optional(table(tag::PLAC, 0, l.placed));
            let tile_boxes = optional(table(tag::TBOX, 0, l.tile_boxes));
            let mut v = vec![
                table(tag::WRLD, 0, l.far.map_or(&[], std::slice::from_ref)),
                table(tag::SPAC, 0, l.spaces),
                table(tag::MODL, 0, l.models),
                table(tag::GRUP, 0, &l.groups[..far_groups]),
                table(tag::EDGE, 0, &l.edges[..far_edges]),
                table(tag::PTAB, 0, &l.pages[..far_pages]),
                table(tag::SEGS, 0, &segs[..far_segments]),
                table(tag::MOVR, 0, l.movers),
                table(tag::CLIP, 0, l.clip_keys),
                table(tag::LITE, 0, l.lights),
                table(tag::LIVE, 0, l.live),
                table(tag::MATL, 0, l.materials),
                table(tag::OPEN, 0, l.openings),
                table(tag::GRUP, 1, &l.groups[far_groups..]),
                table(tag::EDGE, 1, &l.edges[far_edges..]),
                table(tag::PTAB, 1, &l.pages[far_pages..]),
                table(tag::SEGS, 1, &segs[far_segments..]),
                table(tag::GRAD, 0, l.grades),
                table(tag::SHDR, 0, l.shader_groups),
                table(tag::SHFN, 0, l.shader_functions),
                table(tag::WGSL, 0, l.wgsl.as_bytes()),
                table(tag::TEXT, 0, l.textures),
                table(tag::TMIP, 0, l.texture_mips),
                table(tag::TSEG, 0, tile_segs),
                ground,
                placed,
                tile_boxes,
                table(tag::SPWN, 0, l.spawns),
                table(tag::RIDE, 0, l.rides),
                table(tag::ROUT, 0, l.routes),
                table(tag::ROPT, 0, l.route_points),
                table(tag::COLL, 0, l.colliders),
                table(tag::COLP, 0, l.collider_points),
                table(tag::COLI, 0, l.collider_indices),
                fields,
                solid,
            ];
            v.retain(|c| c.entry.count > 0);
            v
        }
        let far = [far_groups, far_edges, far_pages, far_segments];
        let mut offsets = Vec::new();
        let data = [(tag::GEOM, self.segments), (tag::TEXD, self.tile_segments)];
        let data: Vec<_> = data.into_iter().filter(|d| !d.1.is_empty()).collect();
        let chunks = tables(self, far, [&segs, &tile_segs]);
        let root_len = size_of::<Header>() + (chunks.len() + data.len() + usize::from(solid_len > 0)) * size_of::<ChunkEntry>();
        let mut at = root_len as u64;
        for c in &chunks {
            at = at.next_multiple_of(16);
            offsets.push(U64::new(at));
            at += c.entry.len as u64;
        }
        // Table sizes are known, so segment offsets are too. Fill them in.
        let mut data_entries = Vec::new();
        for (tag, list) in &data {
            at = at.next_multiple_of(4096);
            let start = at;
            let table = if *tag == tag::GEOM { &mut segs } else { &mut tile_segs };
            for (s, p) in table.iter_mut().zip(list.iter()) {
                s.offset = U64::new(at);
                at = (at + p.stored.len() as u64).next_multiple_of(16);
            }
            data_entries.push(ChunkEntry {
                tag: *tag,
                flags: chunk_flags::REQUIRED,
                offset: U64::new(start),
                len: (at - start) as u32,
                count: (at - start) as u32,
                stride: 1,
                ..Default::default()
            });
        }
        // Last, since a picture doesn't need them.
        let solid_at = at.next_multiple_of(16);
        if solid_len > 0 {
            let len = solid_len as u32;
            let offset = U64::new(solid_at);
            let tag = tag::SOLD;
            data_entries.push(ChunkEntry { tag, offset, len, count: len, stride: 1, ..Default::default() });
            at = solid_at + len as u64;
        }
        let mut chunks = tables(self, far, [&segs, &tile_segs]);
        for (c, o) in chunks.iter_mut().zip(offsets) {
            (c.entry.offset, c.entry.hash) = (o, hash16(c.bytes));
        }

        h.root_len = root_len as u32;
        h.chunk_count = (chunks.len() + data_entries.len()) as u32;
        h.file_len = U64::new(at);
        h.root_hash = [0; 32];
        let entries: Vec<ChunkEntry> =
            chunks.iter().map(|c| c.entry).chain(data_entries.iter().copied()).collect();
        h.root_hash = root_hash(bytes_of(&h), cast_slice(&entries));

        // A front ends before its solid pages.
        let here = if self.solid_pages.len() as u64 == solid_len { at } else { solid_at };
        let out = room(here as usize);
        let mut put = |at: u64, bytes: &[u8]| {
            out[at as usize..at as usize + bytes.len()].copy_from_slice(bytes)
        };
        put(0, bytes_of(&h));
        put(size_of::<Header>() as u64, cast_slice(&entries));
        for c in &chunks {
            put(c.entry.offset.get(), c.bytes);
        }
        for (list, table) in [(self.segments, &segs), (self.tile_segments, &tile_segs)] {
            for (p, s) in list.iter().zip(table) {
                put(s.offset.get(), &p.stored);
            }
        }
        if !self.solid_pages.is_empty() {
            out[solid_at as usize..][..self.solid_pages.len()].copy_from_slice(self.solid_pages);
        }
    }
}
