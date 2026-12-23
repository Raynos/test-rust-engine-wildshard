//! Puts a shard file together. Allocates freely; only the cook uses it.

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

struct Chunk {
    entry: ChunkEntry,
    bytes: Vec<u8>,
}

fn table<T: Pod>(tag: [u8; 4], part: u16, records: &[T]) -> Chunk {
    let bytes = cast_slice::<T, u8>(records).to_vec();
    Chunk {
        entry: ChunkEntry {
            tag,
            part,
            flags: chunk_flags::REQUIRED,
            len: bytes.len() as u32,
            count: records.len() as u32,
            stride: size_of::<T>() as u32,
            hash: hash16(&bytes),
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
        let out = self.put_together(self.solid_pages.len() as u64)?;
        Shard::parse(&out)?;
        Ok(out)
    }
    /// The first [`Root::front_len`] bytes of a file whose segments and solid pages aren't here: `solid_len`
    /// says how long the latter are. For `today`.
    pub(crate) fn write_front(&self, solid_len: u64) -> Result<Vec<u32>> {
        let out = self.put_together(solid_len)?;
        let mut words = vec![0u32; out.len().div_ceil(4)];
        cast_slice_mut::<u32, u8>(&mut words)[..out.len()].copy_from_slice(&out);
        Shard::parse_front(&cast_slice(&words)[..out.len()])?;
        Ok(words)
    }
    fn put_together(&self, solid_len: u64) -> Result<Vec<u8>> {
        let far = |t: u8| t >= FAR_TIER;
        let far_groups = self.groups.partition_point(|g| far(g.tier));
        let far_pages = self.pages.partition_point(|p| far(p.tier));
        let far_segments = self.segments.partition_point(|s| far(s.tier));
        let far_edges = self.far_edges as usize;
        let mut segs = segment_table(&self.segments);
        for (i, p) in self.pages.iter().enumerate() {
            debug_assert!({
                let s = &segs[p.segment as usize];
                (s.first_page..s.first_page + s.page_count as u32).contains(&(i as u32))
            });
        }
        let mut tile_segs = segment_table(&self.tile_segments);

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
        for p in &self.pages {
            h.tier_pages[(p.tier as usize).min(11)] += 1;
        }

        // The order a client wants them: what far cells need, then the rest.
        let far_record: Vec<FarRecord> = self.far.iter().map(|f| **f).collect();
        let build = |segs: &[Segment], tile_segs: &[Segment]| {
            // Not required: a reader that doesn't know them leaves the plants out, and keeps
            // the ground's own colours.
            let optional = |c: Chunk| Chunk { entry: ChunkEntry { flags: 0, ..c.entry }, ..c };
            let fields = optional(table(tag::FELD, 0, &self.fields));
            let solid = optional(table(tag::SOLI, 0, &self.solid));
            let ground = optional(table(tag::GRND, 0, self.ground.as_slice()));
            let mut v = vec![
                table(tag::WRLD, 0, &far_record),
                table(tag::SPAC, 0, &self.spaces),
                table(tag::MODL, 0, &self.models),
                table(tag::GRUP, 0, &self.groups[..far_groups]),
                table(tag::EDGE, 0, &self.edges[..far_edges]),
                table(tag::PTAB, 0, &self.pages[..far_pages]),
                table(tag::SEGS, 0, &segs[..far_segments]),
                table(tag::MOVR, 0, &self.movers),
                table(tag::CLIP, 0, &self.clip_keys),
                table(tag::LITE, 0, &self.lights),
                table(tag::LIVE, 0, &self.live),
                table(tag::MATL, 0, &self.materials),
                table(tag::OPEN, 0, &self.openings),
                table(tag::GRUP, 1, &self.groups[far_groups..]),
                table(tag::EDGE, 1, &self.edges[far_edges..]),
                table(tag::PTAB, 1, &self.pages[far_pages..]),
                table(tag::SEGS, 1, &segs[far_segments..]),
                table(tag::GRAD, 0, &self.grades),
                table(tag::SHDR, 0, &self.shader_groups),
                table(tag::SHFN, 0, &self.shader_functions),
                table(tag::WGSL, 0, self.wgsl.as_bytes()),
                table(tag::TEXT, 0, &self.textures),
                table(tag::TMIP, 0, &self.texture_mips),
                table(tag::TSEG, 0, tile_segs),
                ground,
                table(tag::SPWN, 0, &self.spawns),
                table(tag::RIDE, 0, &self.rides),
                table(tag::ROUT, 0, &self.routes),
                table(tag::ROPT, 0, &self.route_points),
                table(tag::COLL, 0, &self.colliders),
                table(tag::COLP, 0, &self.collider_points),
                table(tag::COLI, 0, &self.collider_indices),
                fields,
                solid,
            ];
            v.retain(|c| c.entry.count > 0);
            v
        };
        let mut chunks = build(&segs, &tile_segs);
        let data = [(tag::GEOM, &self.segments), (tag::TEXD, &self.tile_segments)];
        let data: Vec<_> = data.into_iter().filter(|d| !d.1.is_empty()).collect();
        let root_len = size_of::<Header>() + (chunks.len() + data.len() + usize::from(solid_len > 0)) * size_of::<ChunkEntry>();
        let mut at = root_len as u64;
        for c in &mut chunks {
            at = at.next_multiple_of(16);
            c.entry.offset = U64::new(at);
            at += c.entry.len as u64;
        }
        // Table sizes are known, so segment offsets are too. Fill them in and rebuild.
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
        let offsets: Vec<_> = chunks.iter().map(|c| c.entry.offset).collect();
        chunks = build(&segs, &tile_segs);
        for (c, o) in chunks.iter_mut().zip(offsets) {
            c.entry.offset = o;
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
        let mut out = vec![0u8; here as usize];
        let mut put = |at: u64, bytes: &[u8]| {
            out[at as usize..at as usize + bytes.len()].copy_from_slice(bytes)
        };
        put(0, bytes_of(&h));
        put(size_of::<Header>() as u64, cast_slice(&entries));
        for c in &chunks {
            put(c.entry.offset.get(), &c.bytes);
        }
        for (list, table) in [(&self.segments, &segs), (&self.tile_segments, &tile_segs)] {
            for (p, s) in list.iter().zip(table) {
                put(s.offset.get(), &p.stored);
            }
        }
        if !self.solid_pages.is_empty() {
            out[solid_at as usize..][..self.solid_pages.len()].copy_from_slice(&self.solid_pages);
        }
        Ok(out)
    }
}
