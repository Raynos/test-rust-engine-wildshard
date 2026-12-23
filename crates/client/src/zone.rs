//! A zone's file, made ready for the renderer. This runs in the loading worker.
//!
//! The drawing worker gets two things from here: [`Facts`], once, and then the pages of one
//! group, or a row of texture tiles, at a time, as the streamer asks for them. Pages are changed a little on the way, so
//! that the graphics card can use each one without looking anything else up. `patch` says how.

use std::cell::RefCell;
use std::rc::Rc;

use bytemuck::{Pod, Zeroable, cast_slice, cast_slice_mut};
use format::codec::Decoder;
use format::field::{FieldRow, Fields, ShapeRow};
use format::solid::{SLOT, Solid};
use format::world::{
    FAR_TRI_FLAT, FAR_TRI_UNLIT, FarBlock, FarHeader, FarRecord, unpack_far_triangle,
    unpack_triangle,
};
use format::{
    BAKED, ClipKey, Cluster, GROUND_MIPS, Instance, InstanceRun, MAX_CLUSTER_POINTS,
    MAX_CLUSTER_TRIANGLES, Model, Mover, NONE, PAGE_SIZE, PageHeader, PageLimits, Point, Root,
    Segment, Shard, Space, Tables, U64, cluster_flags, material_flags, page_kind, tag,
};
use gpu::rows::{LampRow, MaterialRow, ModelRow, PageUse, PartShape, PlacedRow, SKIP};
use gpu::wgsl::{self, GROUP_SIZE, Variant, ZoneShader};
use stream::ZoneInfo;
use stream::meta::{MAX_PARENTS, MAX_TEX};

use crate::links::{Links, WANTED, kid_from};
use crate::maps::CutMap;
use crate::packed::{self, Source};
use crate::plants::{self, Tile};
use crate::ups::Ups;

/// Stands in for `Variant::bits` for a sky.
pub const SKY: u32 = 8;
/// An answer starts with how many finer groups, texture blocks and coarser groups there are, and
/// room for the most there can be; then come the pages.
pub const MOST_KIDS: usize = 32;
pub const TEXTURES_AT: usize = 16 + MOST_KIDS * 32;
pub const COARSER_AT: usize = TEXTURES_AT + MAX_TEX * 12;
pub const PAGES_AT: usize = COARSER_AT + MAX_PARENTS * 32;
const TILE: usize = gpu::rows::TILE_BYTES as usize;
/// Unpacked segments kept in case a neighbour is asked for next: up to 4 MiB. Segments of a
/// single page or tile have no neighbours, and aren't kept.
const KEPT_SEGMENTS: usize = 16;

/// Where a zone's file is. It's never in memory as a whole.
pub trait Body {
    /// Bytes in all.
    fn size(&self) -> u64;
    /// Fills `out` from byte `at` on.
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String>;
    /// What was read isn't what the file should hold: don't keep it for another visit.
    fn is_broken(&self) {}
    /// All of it is here and may be read in one go.
    fn is_whole(&self) -> bool {
        true
    }
}

/// For the tools and the tests.
impl Body for Vec<u8> {
    fn size(&self) -> u64 {
        self.len() as u64
    }
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        let from = self.get(at as usize..).and_then(|b| b.get(..out.len()));
        out.copy_from_slice(from.ok_or("the file ends too early")?);
        Ok(())
    }
}

/// Checks every byte that a page, a tile or a solid page is made of. For a file that came in
/// parts; reading it all takes a moment.
pub fn check_all(body: &dyn Body) -> Result<(), String> {
    let (words, len) = front(body)?;
    let shard = Shard::parse_front(&cast_slice(&words)[..len]).map_err(|e| e.to_string())?;
    if shard.root.header.file_len.get() != body.size() {
        return Err("the file has the wrong length".into());
    }
    let mut stored = Vec::new();
    for s in shard.tables.segments.iter().chain(shard.tile_segments) {
        stored.resize(s.stored as usize, 0);
        body.read(s.offset.get(), &mut stored)?;
        if format::hash16(&stored) != s.hash {
            return Err("the file has a broken part".into());
        }
    }
    if let Some(c) = shard.root.find(tag::SOLD, 0) {
        let solid = Solid::trusted(shard.solid).map_err(|e| e.to_string())?;
        let mut out = Box::new([0; SLOT]);
        for (i, p) in solid.pages.iter().enumerate() {
            stored.resize(p.stored as usize, 0);
            body.read(c.offset.get() + p.offset as u64, &mut stored)?;
            let unpacked = solid.unpack(i, &stored, &mut out);
            unpacked.map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Everything of a file but its pages, and how many bytes of the words that is.
pub(crate) fn front(body: &dyn Body) -> Result<(Vec<u32>, usize), String> {
    let len = front_len(body)?;
    let mut words = vec![0u32; len.div_ceil(4)];
    body.read(0, &mut cast_slice_mut(&mut words)[..len])?;
    Ok((words, len))
}

/// Reads and checks the start of a file. Returns how many bytes hold everything but its pages.
pub fn front_len(body: &dyn Body) -> Result<usize, String> {
    let bad = |e: format::Error| e.to_string();
    let mut start = vec![0; (body.size() as usize).min(16)];
    body.read(0, &mut start)?;
    let mut root = vec![0u32; Root::len_from_prefix(&start).map_err(bad)?.div_ceil(4)];
    body.read(0, cast_slice_mut(&mut root))?;
    Ok(Root::parse(cast_slice(&root)).map_err(bad)?.front_len() as usize)
}

/// One pipeline the zone needs.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct Job {
    /// `Variant::bits`, or `SKY`.
    pub kind: u32,
    pub hash: [u32; 2],
}

/// How a material is drawn.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct Look {
    /// The job with its shader, or `NONE` for the engine's own baked look.
    pub job: u32,
    pub variant: u32,
    /// `PlacedRow::bits` without the draw list.
    pub bits: u32,
}

/// The small facts about a zone that stay loaded while it is near.
#[derive(Clone, Debug, PartialEq, Default)]
pub struct Facts {
    pub head: Head,
    pub spaces: Vec<Space>,
    /// The tables of final colours that `Space::grade` counts, one after another.
    pub grades: Vec<u32>,
    /// The job that draws each space's sky, or `NONE`.
    pub skies: Vec<u32>,
    pub materials: Vec<MaterialRow>,
    pub looks: Vec<Look>,
    pub jobs: Vec<Job>,
    pub lamps: Vec<LampRow>,
    /// What carries each lamp, or -1.
    pub lamp_movers: Vec<i32>,
    pub movers: Vec<Mover>,
    pub keys: Vec<ClipKey>,
    pub live: Vec<f32>,
    pub models: Vec<ModelRow>,
    pub parts: Vec<PartShape>,
    /// As `shade.wgsl` lays them out, except that mips and tiles are numbered from the
    /// zone's own first one.
    pub textures: Vec<[u32; 4]>,
    pub mips: Vec<[u32; 4]>,
    /// The far record as an ordinary page.
    pub record: Vec<u32>,
    /// Fields of plants. Their maps stay with the loader until they are asked for: `Zone::map`.
    pub fields: Vec<FieldRow>,
    pub plant_shapes: Vec<ShapeRow>,
    /// Whole pages, each followed by its near page.
    pub plant_pages: Vec<u32>,
    /// The tiles of each field, one field after another: see `plants::grid`.
    pub field_tiles: Vec<Tile>,
    /// A field and a texture block that its plants can't show without: `RealZone::field_blocks`.
    pub field_blocks: Vec<[u32; 2]>,
    /// What its shapes cost to draw: `Costs::to_words`.
    pub costs: Vec<u32>,
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct Head {
    pub bounds: [f32; 6],
    pub ground: f32,
    pub pages: u32,
    pub top: [u32; 8],
    pub far_pages: u32,
    pub shader_groups: u32,
    /// Where to start, and which way to look, in radians.
    pub spawn: [f32; 3],
    pub facing: f32,
    /// Texture tiles in the file.
    pub tiles: u32,
    /// The first tile of each mip of the picture of its ground, or `NONE`s.
    pub picture: [u32; 3],
    /// That picture's row, which follows the zone's tiles in the texture table: `ground_row`.
    pub picture_row: [u32; 4],
    /// See [`part_steps`].
    pub part_steps: [u32; PART_STEPS],
}

impl Head {
    pub fn info(&self) -> ZoneInfo {
        ZoneInfo {
            bounds: self.bounds,
            top: kid_from(&self.top),
            far_pages: self.far_pages as u8,
            shader_groups: self.shader_groups as u8,
        }
    }
}

/// Bytes from anywhere as a list of `T`, which they must fill exactly.
pub(crate) fn words<T: Pod>(bytes: &[u8]) -> Vec<T> {
    let mut out = vec![T::zeroed(); bytes.len() / size_of::<T>()];
    cast_slice_mut(&mut out).copy_from_slice(bytes);
    out
}

impl Facts {
    /// Hands over each part as its length in bytes and then its bytes.
    pub fn pack(&self, out: &mut dyn FnMut(&[u8])) {
        let mut put = |bytes: &[u8]| {
            out(&(bytes.len() as u32).to_le_bytes());
            out(bytes);
        };
        put(bytemuck::bytes_of(&self.head));
        put(cast_slice(&self.spaces));
        put(cast_slice(&self.grades));
        put(cast_slice(&self.skies));
        put(cast_slice(&self.materials));
        put(cast_slice(&self.looks));
        put(cast_slice(&self.jobs));
        put(cast_slice(&self.lamps));
        put(cast_slice(&self.lamp_movers));
        put(cast_slice(&self.movers));
        put(cast_slice(&self.keys));
        put(cast_slice(&self.live));
        put(cast_slice(&self.models));
        put(cast_slice(&self.parts));
        put(cast_slice(&self.textures));
        put(cast_slice(&self.mips));
        put(cast_slice(&self.record));
        put(cast_slice(&self.fields));
        put(cast_slice(&self.plant_shapes));
        put(cast_slice(&self.plant_pages));
        put(cast_slice(&self.field_tiles));
        put(cast_slice(&self.field_blocks));
        put(cast_slice(&self.costs));
    }

    /// Reads what `pack` handed over, or nothing if it is something else.
    pub fn from_packed(from: &mut impl Source) -> Option<Facts> {
        fn take<T: Pod>(from: &mut impl Source) -> Option<Vec<T>> {
            let bytes = packed::number(from)? as usize;
            packed::list(from, bytes)
        }
        let b = from;
        Some(Facts {
            head: *take::<Head>(b)?.first()?,
            spaces: take(b)?,
            grades: take(b)?,
            skies: take(b)?,
            materials: take(b)?,
            looks: take(b)?,
            jobs: take(b)?,
            lamps: take(b)?,
            lamp_movers: take(b)?,
            movers: take(b)?,
            keys: take(b)?,
            live: take(b)?,
            models: take(b)?,
            parts: take(b)?,
            textures: take(b)?,
            mips: take(b)?,
            record: take(b)?,
            fields: take(b)?,
            plant_shapes: take(b)?,
            plant_pages: take(b)?,
            field_tiles: take(b)?,
            field_blocks: take(b)?,
            costs: take(b)?,
        })
    }
}

/// Unpacks segments, for all zones of a worker.
#[derive(Default)]
pub struct Unpacker {
    decoder: Decoder,
    /// A segment as the file has it.
    stored: Vec<u8>,
    /// The zone, the segment's number and its pages, last used first. Texture segments have
    /// `TILES` added.
    kept: Vec<([u32; 2], Vec<u32>)>,
    zones: u32,
}

pub struct Zone {
    /// Without its pages: they stay in `body`. Borrows from `_front`, so it must be dropped first.
    shard: Shard<'static>,
    _front: Vec<u32>,
    body: Box<dyn Body>,
    unpacker: Rc<RefCell<Unpacker>>,
    /// This zone's number for the unpacker.
    number: u32,
    links: Links,
    ups: Ups,
    limits: PageLimits,
    /// By group number: the first of its parts, or `NONE` for the zone's own shape.
    first_part: Vec<u32>,
}

const TILES: u32 = 1 << 31;

impl Zone {
    /// Opens a file. `tables` is what the `tables` program wrote for it, if there is such a file;
    /// without that the whole file has to be read once, and one that isn't here whole is refused. Also returns the facts, and the shader
    /// code of each job in them.
    pub fn open(
        body: Box<dyn Body>,
        tables: Option<&[u8]>,
        unpacker: Rc<RefCell<Unpacker>>,
    ) -> Result<(Zone, Facts, Vec<String>), String> {
        let (words, front) = front(&*body)?;
        // SAFETY: the words live on the heap, are never changed, and the zone drops them after
        // `shard`. Nothing with this lifetime is given away: `shard()` shortens it.
        let kept = unsafe { std::slice::from_raw_parts(words.as_ptr(), words.len()) };
        let bytes = &cast_slice::<u32, u8>(kept)[..front];
        let shard = Shard::parse_front(bytes).map_err(|e| e.to_string())?;
        if shard.root.header.file_len.get() != body.size() {
            return Err("only a part of the file".into());
        }
        let (mut facts, codes) = looks(&shard)?;
        let header = &shard.root.header;
        let groups = shard.tables.groups.len() as u32;
        let ready = tables.and_then(|t| Links::from_bytes(t, &header.root_hash, groups));
        let links = match ready {
            Some(l) => l,
            None if !body.is_whole() => return Err(WANTED.into()),
            None => {
                let len = body.size() as usize;
                let mut file = vec![0u32; len.div_ceil(4)];
                let file = &mut cast_slice_mut::<u32, u8>(&mut file)[..len];
                body.read(0, file)?;
                Links::of(&Shard::parse(file).map_err(|e| e.to_string())?)?
            }
        };
        let ups = Ups::of(&links, groups);
        let mut errors = vec![f32::INFINITY; groups as usize];
        let top = kid_from(&links.top);
        errors[top.group as usize] = top.error;
        for k in links.all_kids() {
            errors[k.group as usize] = k.error;
        }
        let (models, parts, first_part, part_steps) = models(&shard.tables, &errors);
        let spawn = shard.spawns.first().copied().unwrap_or_default();
        facts.head = Head {
            bounds: std::array::from_fn(|k| match k {
                0..3 => header.bounds_min[k],
                _ => header.bounds_max[k - 3],
            }),
            ground: header.ground,
            pages: header.page_count,
            top: links.top,
            far_pages: links.far_pages,
            shader_groups: shard.shader_groups.len() as u32,
            spawn: spawn.pos,
            facing: spawn.facing,
            tiles: header.tile_count,
            picture: links.picture,
            picture_row: ground_row(&shard)?.unwrap_or_default(),
            part_steps,
        };
        facts.spaces = shard.spaces.to_vec();
        facts.grades = self::words(cast_slice(shard.grades));
        (facts.lamps, facts.lamp_movers) = lamps(&shard);
        facts.movers = shard.movers.to_vec();
        facts.keys = shard.clip_keys.to_vec();
        facts.live = shard.live.iter().map(|l| l.value).collect();
        (facts.models, facts.parts) = (models, parts);
        (facts.textures, facts.mips) = textures(&shard);
        facts.record = record_page(shard.far)?;
        add_fields(&shard, &mut facts)?;
        facts.field_blocks = links.field_blocks.clone();
        facts.costs = links.costs.clone();
        let limits = PageLimits {
            groups: shard.tables.groups.len() as u32,
            materials: shard.materials.len() as u32,
            spaces: shard.spaces.len() as u32,
            models: shard.tables.models.len() as u32,
            movers: shard.movers.len() as u32,
        };
        let number = {
            let mut all = unpacker.borrow_mut();
            all.zones += 1;
            all.zones
        };
        let zone = Zone {
            shard,
            _front: words,
            body,
            unpacker,
            number,
            links,
            ups,
            limits,
            first_part,
        };
        Ok((zone, facts, codes))
    }

    /// The map of one of its fields.
    pub fn map(&self, field: u32) -> Result<CutMap, String> {
        let s = &self.shard;
        let (materials, spaces) = (s.materials.len() as u32, s.spaces.len() as u32);
        let odd = |e: format::Error| format!("field {field}: {e}");
        let fields = Fields::parse(s.fields, materials, spaces).map_err(odd)?;
        let row = fields.rows.get(field as usize).ok_or("no such field")?;
        let samples = fields.unpack_map(field as usize).map_err(odd)?;
        Ok(CutMap::new([row.w, row.h], samples))
    }

    /// The file without its pages.
    pub fn shard(&self) -> &Shard<'_> {
        &self.shard
    }

    /// Leads to every other checksum in the file.
    pub fn hash(&self) -> [u8; 32] {
        self.shard.root.header.root_hash
    }

    /// Everything the streamer wants when it asks for a group: see `PAGES_AT`.
    pub fn answer(&mut self, group: u32) -> Result<Vec<u8>, String> {
        let g = *self.shard.tables.groups.get(group).ok_or("no such group")?;
        let kids = self.links.kids(group);
        let mut out = vec![0u32; (PAGES_AT + g.page_count as usize * PAGE_SIZE) / 4];
        out[0] = kids.len() as u32;
        for (i, k) in kids.iter().enumerate() {
            out[4 + i * 8..12 + i * 8].copy_from_slice(k);
        }
        let tex = self.links.tex(group);
        out[1] = tex.len() as u32;
        for (i, t) in tex.iter().enumerate() {
            let at = TEXTURES_AT / 4 + i * 3;
            out[at..at + 3].copy_from_slice(t);
        }
        for (i, up) in self.ups.of_group(&self.links, group).enumerate() {
            let at = COARSER_AT / 4 + i * 8;
            out[at..at + 8].copy_from_slice(up);
            out[2] = i as u32 + 1;
        }
        for part in 0..g.page_count as u32 {
            let number = g.first_page + part;
            let entry = *self.shard.tables.pages.get(number).ok_or("no such page")?;
            let at = (PAGES_AT + part as usize * PAGE_SIZE) / 4;
            let to = &mut out[at..at + PAGE_SIZE / 4];
            self.page(number, entry.segment, to)?;
            format::check_page(cast_slice(to), number, &entry, &self.limits)
                .map_err(|e| format!("page {number}: {e}"))?;
            let first = self.first_part[group as usize];
            let part = if first == NONE { NONE } else { first + part };
            patch(to, group, part, self.links.kids(group), &self.first_part)
                .map_err(|e| format!("page {number}: {e}"))?;
            note_ball(to, self.shard.tables.models);
        }
        Ok(cast_slice(&out).to_vec())
    }

    /// The near pages of a group's pages that have a bit in `which`, laid out like an answer
    /// without finer groups or textures.
    pub fn near_pages(&mut self, group: u32, which: u32) -> Result<Vec<u8>, String> {
        let g = *self.shard.tables.groups.get(group).ok_or("no such group")?;
        let mut out = vec![0u32; PAGES_AT / 4];
        for part in (0..32).filter(|p| which >> p & 1 == 1) {
            let pages = self.shard.tables.pages;
            let owner = (part < g.page_count as u32).then(|| pages.get(g.first_page + part));
            let number = owner.flatten().ok_or("no such page")?.near_page;
            let entry = *pages.get(number).ok_or("no such near page")?;
            let mut page = vec![0u32; PAGE_SIZE / 4];
            self.page(number, entry.segment, &mut page)?;
            format::check_page(cast_slice(&page), number, &entry, &self.limits)
                .map_err(|e| format!("near page {number}: {e}"))?;
            out.extend(page);
        }
        Ok(cast_slice(&out).to_vec())
    }

    /// What is solid: the tables if `what` is 0, empty if the zone has none, and otherwise
    /// page `what - 1` with its boxes.
    pub fn solid(&self, what: u32) -> Result<Vec<u8>, String> {
        let tables = self.shard.solid;
        let Some(page) = what.checked_sub(1) else {
            return Ok(tables.to_vec());
        };
        let bad = |e: format::Error| format!("solid page {page}: {e}");
        let solid = Solid::trusted(tables).map_err(bad)?;
        let p = solid.pages.get(page as usize).ok_or("no such solid page")?;
        let pages = self.shard.root.find(tag::SOLD, 0);
        let pages = pages.ok_or("no such solid page")?.offset.get();
        let mut stored = vec![0; p.stored as usize];
        self.body.read(pages + p.offset as u64, &mut stored)?;
        let mut out = Box::new([0; SLOT]);
        solid
            .unpack(page as usize, &stored, &mut out)
            .map_err(bad)?;
        Ok(cast_slice(&out[..]).to_vec())
    }

    /// `count` texture tiles in a row, one after another.
    pub fn tiles(&mut self, first: u32, count: u32) -> Result<Vec<u8>, String> {
        let end = first.checked_add(count);
        if end.is_none_or(|end| end > self.shard.root.header.tile_count) {
            return Err("no such texture tile".into());
        }
        let mut out = vec![0u32; count as usize * TILE / 4];
        for (tile, to) in (first..end.unwrap_or(first)).zip(out.chunks_mut(TILE / 4)) {
            let segments = self.shard.tile_segments;
            let i = segments.partition_point(|s| s.first_page <= tile);
            let i = i.checked_sub(1).ok_or("no such texture tile")?;
            let s = segments[i];
            self.unpack(TILES | i as u32, &s, tile, to)?;
        }
        Ok(cast_slice(&out).to_vec())
    }

    /// One page as the file has it.
    fn page(&self, number: u32, segment: u32, to: &mut [u32]) -> Result<(), String> {
        let s = self.shard.tables.segments.get(segment);
        let s = *s.ok_or("no such segment")?;
        self.unpack(segment, &s, number, to)
    }

    /// One page or tile of a segment; `segment` is its number among those kept.
    fn unpack(&self, segment: u32, s: &Segment, number: u32, to: &mut [u32]) -> Result<(), String> {
        let unpacker = &mut *self.unpacker.borrow_mut();
        let Unpacker {
            decoder,
            stored,
            kept,
            ..
        } = unpacker;
        let name = [self.number, segment];
        let place = kept.iter().position(|k| k.0 == name);
        if let Some(i) = place {
            kept[..=i].rotate_right(1);
        } else {
            stored.resize(s.stored as usize, 0);
            self.body.read(s.offset.get(), stored)?;
            let mut decode = |out: &mut [u32]| {
                let done = decoder.decode(s, stored, cast_slice_mut(out));
                done.map_err(|e| {
                    self.body.is_broken();
                    e.to_string()
                })
            };
            if s.page_count == 1 && s.first_page == number {
                return decode(to);
            }
            let mut pages = if kept.len() == KEPT_SEGMENTS {
                kept.pop().map(|k| k.1).unwrap_or_default()
            } else {
                Vec::new()
            };
            pages.resize(s.raw as usize / 4, 0);
            decode(&mut pages)?;
            kept.insert(0, (name, pages));
        }
        let at = (number - s.first_page) as usize * PAGE_SIZE / 4;
        let page = kept[0].1.get(at..at + PAGE_SIZE / 4);
        to.copy_from_slice(page.ok_or("a page outside its segment")?);
        Ok(())
    }
}

/// Fields are unpacked once and stay: they are small, and grow at the camera's feet.
fn add_fields(shard: &Shard, facts: &mut Facts) -> Result<(), String> {
    let (materials, spaces) = (shard.materials.len() as u32, shard.spaces.len() as u32);
    let odd = |e: format::Error| format!("fields: {e}");
    let fields = Fields::parse(shard.fields, materials, spaces).map_err(odd)?;
    if fields.rows.is_empty() {
        return Ok(());
    }
    facts.plant_shapes = fields.shapes.to_vec();
    facts.plant_pages = words(&fields.unpack_pages(materials, spaces).map_err(odd)?);
    for (i, row) in fields.rows.iter().enumerate() {
        let map = fields.unpack_map(i).map_err(odd)?;
        facts.fields.push(*row);
        facts.field_tiles.extend(plants::tiles(row, &map));
    }
    Ok(())
}

/// Changes a page so that it stands on its own:
/// - its header says what it is for (`PageUse`) and, for a model, which part it is;
/// - a cluster's `source` becomes its place in the group's list of finer groups, which is the
///   number of its bit in `DrawEntry::hidden`;
/// - its `group`, which we know, becomes the part that `source` was, for models;
/// - clusters of other groups that share the page are marked with `SKIP`.
fn patch(
    page: &mut [u32],
    group: u32,
    part: u32,
    kids: &[[u32; 8]],
    first_part: &[u32],
) -> Result<(), String> {
    let (head, _) = page.split_at_mut(size_of::<PageHeader>() / 4);
    let head: &mut PageHeader = &mut cast_slice_mut(head)[0];
    let what = match head.kind {
        page_kind::INSTANCES => PageUse::Copies,
        page_kind::GEOMETRY if part == NONE => PageUse::Shape,
        page_kind::GEOMETRY => PageUse::Model,
        k => return Err(format!("a group has a page of kind {k}")),
    };
    head.stamp = U64([what as u32, part]);
    if what == PageUse::Copies {
        return Ok(());
    }
    let (at, count) = (head.cluster_offset as usize / 4, head.cluster_count);
    let words = size_of::<Cluster>() / 4 * count as usize;
    for c in cast_slice_mut::<u32, Cluster>(&mut page[at..at + words]) {
        if c.group != group {
            (c.source, c.triangle_count) = (SKIP, 0);
            continue;
        }
        let finer = c.source;
        c.group = NONE;
        if what == PageUse::Model {
            // Its copies say which space they stand in.
            c.space = 0;
        }
        if finer != NONE {
            let bit = kids.iter().position(|k| kid_from(k).group == finer);
            c.source =
                bit.ok_or_else(|| format!("group {finer} isn't among its finer ones"))? as u32;
            c.group = first_part[finer as usize];
        }
    }
    Ok(())
}

fn unpack_half(h: u16) -> f32 {
    let (power, rest) = ((h >> 10 & 31) as i32, (h & 1023) as f32 / 1024.0);
    let size = match power {
        0 => rest * 2f32.powi(-14),
        p => (1.0 + rest) * 2f32.powi(p - 15),
    };
    if h >> 15 == 0 { size } else { -size }
}

/// Writes into a page of copies the ball that holds them all, whichever way each is turned, so that
/// `cut_pages.wgsl` can leave out the whole page.
fn note_ball(page: &mut [u32], models: &[Model]) {
    let head: PageHeader = cast_slice(&page[..size_of::<PageHeader>() / 4])[0];
    if head.kind != page_kind::INSTANCES {
        return;
    }
    let runs = head.cluster_offset as usize / 4;
    let runs = &page[runs..runs + head.cluster_count as usize * (size_of::<InstanceRun>() / 4)];
    let copies = head.point_offset as usize / 4;
    let copies = &page[copies..copies + head.point_count as usize * (size_of::<Instance>() / 4)];
    let copies: &[Instance] = cast_slice(copies);
    let mut all = Vec::with_capacity(copies.len());
    for run in cast_slice::<u32, InstanceRun>(runs) {
        let [x, y, z, r] = models[run.model as usize].sphere;
        let reach = glam::Vec3::new(x, y, z).length() + r;
        for c in &copies[run.first as usize..][..run.count as usize] {
            let size = c.scale.map(|s| unpack_half(s).abs());
            let size = size.into_iter().fold(0.0, f32::max);
            all.push((glam::Vec3::from(c.pos), reach * size));
        }
    }
    let least = all.iter().map(|c| c.0 - c.1).reduce(glam::Vec3::min);
    let most = all.iter().map(|c| c.0 + c.1).reduce(glam::Vec3::max);
    let centre = (least.unwrap_or_default() + most.unwrap_or_default()) * 0.5;
    let radius = all.iter().map(|c| c.0.distance(centre) + c.1);
    let radius = radius.fold(0.0, f32::max);
    let at = std::mem::offset_of!(PageHeader, reserved) / 4;
    page[at..at + 4].copy_from_slice(&centre.extend(radius).to_array().map(f32::to_bits));
}

pub const PART_STEPS: usize = 16;

/// `ends`: how many parts there are up to the end of each model, with those first that are seen from
/// farthest away. A zone keeps the state only of the models that can be seen, so it takes little room
/// from afar. This is how many parts it asks for: each step has about 1.4 times those of the one
/// before, so it never has much more than it needs, and always whole models.
fn part_steps(ends: &[u32]) -> [u32; PART_STEPS] {
    let all = ends.last().copied().unwrap_or(0);
    std::array::from_fn(|k| {
        let least = all as f32 * 0.5f32.powf((PART_STEPS - 1 - k) as f32 * 0.5);
        let end = ends.iter().find(|&&end| end > 0 && end as f32 >= least);
        end.copied().unwrap_or(all)
    })
}

/// What the zone calls a tree, and what else stands as high as one on its own foot: the crowns and
/// limbs of Pine Hollow's giants are only `static` in its file.
fn is_tree(m: &format::Model) -> bool {
    let [x, y, z, r] = m.sphere;
    let high = r > 10.0 && y > 0.8 * r && x.hypot(z) < 0.35 * r;
    m.kind == format::types::model_kind::TREE || high && m.kind == format::types::model_kind::STATIC
}

/// Every model's parts, and the first part of each group, both counted from the zone's first.
/// Then [`part_steps`]. `errors` are the streamer's.
#[allow(clippy::type_complexity)]
fn models(
    t: &Tables,
    errors: &[f32],
) -> (Vec<ModelRow>, Vec<PartShape>, Vec<u32>, [u32; PART_STEPS]) {
    // How far off a model is still seen, as the error that its coarsest groups have.
    let mut far = vec![0f32; t.models.len()];
    for (g, &error) in t.groups.iter().zip(errors) {
        if error.is_finite() {
            let far = &mut far[g.model as usize];
            *far = far.max(error);
        }
    }
    let mut order: Vec<usize> = (0..t.models.len()).collect();
    order.sort_by(|&a, &b| far[b].total_cmp(&far[a]));
    let mut groups = vec![Vec::new(); t.models.len()];
    for (i, g) in t.groups.iter().enumerate() {
        groups[g.model as usize].push((i, g));
    }
    let mut ends = Vec::with_capacity(t.models.len());
    let mut rows = vec![ModelRow::default(); t.models.len()];
    let mut first_part = vec![NONE; t.groups.len()];
    let mut parts = Vec::new();
    for m in order {
        let first = parts.len();
        // Model 0 is the zone itself, which isn't a model here. The largest error comes first:
        // `cut_copies.wgsl` stops at the first part that is too fine for a copy.
        let mut own = std::mem::take(&mut groups[m]);
        if m == 0 {
            own.clear();
        }
        own.sort_by(|a, b| b.1.error.total_cmp(&a.1.error));
        for (i, g) in own {
            first_part[i] = parts.len() as u32;
            parts.extend((0..g.page_count).map(|_| PartShape {
                sphere: g.sphere,
                error: g.error,
            }));
        }
        rows[m] = ModelRow {
            first_part: first as u32,
            parts: (parts.len() - first) as u32,
            tree: u32::from(is_tree(&t.models[m])),
            sphere: t.models[m].sphere,
            ..Default::default()
        };
        ends.push(parts.len() as u32);
    }
    let steps = part_steps(&ends);
    (rows, parts, first_part, steps)
}

fn lamps(shard: &Shard) -> (Vec<LampRow>, Vec<i32>) {
    let row = |l: &format::Light| LampRow {
        pos: l.pos,
        range: l.range,
        color: l.color,
        live: l.live,
        dir: l.cone_dir,
        pulse_min: l.pulse_min,
        cone: if l.cone_outer > 0.0 {
            let outer = l.cone_outer.cos();
            [l.cone_inner.cos().max(outer + 1e-3), outer]
        } else {
            LampRow::NO_CONE
        },
        pulse_rate: if l.pulse_period > 0.0 {
            std::f32::consts::TAU / l.pulse_period
        } else {
            0.0
        },
        spare: 0.0,
    };
    let lamps = shard.lights;
    (
        lamps.iter().map(row).collect(),
        lamps.iter().map(|l| l.mover).collect(),
    )
}

/// Materials, and the pipelines they need. A group of shaders in the file can hold solid and
/// see-through ones, which can't share a pipeline, so each kind that is used gets its own.
fn looks(shard: &Shard) -> Result<(Facts, Vec<String>), String> {
    struct Plan {
        group: u32,
        kind: u32,
        functions: Vec<u32>,
    }
    let mut plans: Vec<Plan> = Vec::new();
    let mut facts = Facts::default();
    let mut place = |function: u32, kind: u32| -> Result<(u32, u32), String> {
        let f = shard
            .shader_functions
            .get(function as usize)
            .ok_or("no such shader")?;
        let found = plans
            .iter()
            .position(|p| (p.group, p.kind) == (f.group, kind));
        let job = found.unwrap_or_else(|| {
            plans.push(Plan {
                group: f.group,
                kind,
                functions: Vec::new(),
            });
            plans.len() - 1
        });
        let list = &mut plans[job].functions;
        let slot = list.iter().position(|&x| x == function).unwrap_or_else(|| {
            list.push(function);
            list.len() - 1
        });
        if slot >= GROUP_SIZE || (kind == SKY && slot > 0) {
            return Err("too many shaders for one job".into());
        }
        Ok((job as u32, slot as u32))
    };
    for m in shard.materials {
        let variant = m.alpha as u32 | (m.double_sided as u32) << 2;
        let mut bits = 0;
        let mut row = MaterialRow {
            params: m.params,
            textures: m.textures,
        };
        let mut job = NONE;
        if m.shader != NONE {
            let slot;
            (job, slot) = place(m.shader, variant)?;
            let moves = shard.shader_functions[m.shader as usize].flags & 1;
            bits = PlacedRow::bits(slot, moves != 0, 0, 0);
        } else if m.kind == 0 {
            let [r, g, b] = m.color;
            let [x, y, z] = m.emissive;
            row.params[0] = [r, g, b, m.rough];
            row.params[1] = [x, y, z, m.metal];
            bits |= PlacedRow::STANDARD;
        }
        if m.alpha == format::alpha::MASK {
            bits |= ((m.cutoff.clamp(0.0, 1.0) * 255.0) as u32) << 16;
        }
        if m.flags & material_flags::NO_FOG != 0 {
            bits |= PlacedRow::NO_FOG;
        }
        if m.screen == 2 {
            bits |= PlacedRow::MIRROR;
        }
        facts.materials.push(row);
        facts.looks.push(Look { job, variant, bits });
    }
    for s in shard.spaces {
        let shader = shard.materials.get(s.sky_material as usize);
        let shader = shader.map_or(NONE, |m| m.shader);
        let mut job = NONE;
        if shader != NONE {
            job = place(shader, SKY)?.0;
        }
        facts.skies.push(job);
    }
    let part = |f: u32, wgsl: &str| -> ZoneShader {
        let f = &shard.shader_functions[f as usize];
        let name = String::from_utf8_lossy(&f.name);
        ZoneShader {
            name: name.trim_end_matches('\0').into(),
            wgsl: wgsl.into(),
            moves: f.flags & 1 != 0,
        }
    };
    // Mirrors show the sky of the zone's first space.
    let sky = facts.skies.first().and_then(|&j| plans.get(j as usize));
    let sky = sky.map(|p| (p.group, p.functions[0]));
    let mut codes = Vec::new();
    for p in &plans {
        let g = shard
            .shader_groups
            .get(p.group as usize)
            .ok_or("no such shader group")?;
        let text = group_text(shard, g)?;
        let shaders: Vec<ZoneShader> = p
            .functions
            .iter()
            .enumerate()
            // The text of the whole group goes in once.
            .map(|(i, &f)| part(f, if i == 0 { text } else { "" }))
            .collect();
        let code = if p.kind == SKY {
            wgsl::sky(shaders.first())
        } else {
            let sky = match sky {
                Some((group, f)) if group != p.group => {
                    let g = &shard.shader_groups[group as usize];
                    Some(part(f, group_text(shard, g)?))
                }
                Some((_, f)) => Some(part(f, "")), // its text is here already
                None => None,
            };
            let alpha = Variant::from_bits(p.kind as u8).alpha;
            wgsl::group_under(sky.as_ref(), &shaders, alpha)
        };
        let hash = wgsl::content_hash(&code);
        facts.jobs.push(Job {
            kind: p.kind,
            hash: [hash as u32, (hash >> 32) as u32],
        });
        codes.push(code);
    }
    Ok((facts, codes))
}

/// The first layer of each texture. No material can ask for another yet.
fn textures(shard: &Shard) -> (Vec<[u32; 4]>, Vec<[u32; 4]>) {
    let pair = |a: u16, b: u16| a as u32 | (b as u32) << 16;
    let rows = shard.textures.iter().map(|t| {
        let size = pair(t.width, t.height);
        [t.first_mip, t.mips as u32, t.flags & 3, size]
    });
    let mips = shard.texture_mips.iter().map(|m| {
        let size = pair(m.width, m.height);
        [m.first_tile, m.tiles_x as u32, pair(m.x, m.y), size]
    });
    (rows.collect(), mips.collect())
}

/// The picture of the zone's ground: its first tile, and the light on it as bits, for
/// `ws_ground`. That one knows by heart where the other tiles and their texels are.
fn ground_row(shard: &Shard) -> Result<Option<[u32; 4]>, String> {
    let Some(g) = shard.ground else {
        return Ok(None);
    };
    let first = shard.textures[g.texture as usize].first_mip as usize;
    let mips = &shard.texture_mips[first..first + GROUND_MIPS.len()];
    let tile = mips[2].first_tile;
    let found = mips
        .iter()
        .map(|m| (m.first_tile, m.tiles_x, m.tiles_y, m.x, m.y));
    if !found.eq([
        (tile + 2, 2, 2, 4, 4),
        (tile + 1, 1, 1, 4, 4),
        (tile, 1, 1, 4, 4),
    ]) {
        return Err("the ground picture's tiles aren't where the shader looks for them".into());
    }
    let [r, green, b] = g.light.map(f32::to_bits);
    Ok(Some([tile, r, green, b]))
}

fn group_text<'a>(shard: &Shard<'a>, g: &format::ShaderGroup) -> Result<&'a str, String> {
    let (from, len) = (g.wgsl_offset as usize, g.wgsl_len as usize);
    let text = shard.wgsl.get(from..from + len);
    text.ok_or("shader text is cut short".into())
}

/// The far record as a page of ordinary clusters, so one shader draws near and far.
fn record_page(far: &FarRecord) -> Result<Vec<u32>, String> {
    let triangles = far.triangles().iter().map(|&t| {
        let (corners, space) = unpack_far_triangle(t);
        (corners, space, t)
    });
    far_page(&far.header, far.points(), triangles)
}

/// The same for a block of zones. All of it is in space 0.
pub fn block_page(block: &FarBlock) -> Result<Vec<u32>, String> {
    let triangles = block.triangles().iter();
    let triangles = triangles.map(|&t| (unpack_triangle(t), 0, t));
    far_page(&block.header, block.points(), triangles)
}

/// `triangles` are corners, space and flags.
fn far_page(
    h: &FarHeader,
    all: &[Point],
    triangles: impl Iterator<Item = ([u32; 3], u32, u32)>,
) -> Result<Vec<u32>, String> {
    struct Open {
        key: (u32, u32),
        used: Vec<u32>,
        triangles: Vec<[u8; 4]>,
    }
    let mut open: Vec<Open> = Vec::new();
    for (points, space, t) in triangles {
        let flat = if t & FAR_TRI_FLAT != 0 {
            cluster_flags::FLAT
        } else {
            0
        };
        let unlit = if t & FAR_TRI_UNLIT != 0 {
            cluster_flags::UNLIT
        } else {
            0
        };
        let key = (space, flat | unlit);
        let fits = |o: &Open| {
            let new = points.iter().filter(|p| !o.used.contains(p)).count();
            o.key == key
                && o.used.len() + new <= MAX_CLUSTER_POINTS
                && o.triangles.len() < MAX_CLUSTER_TRIANGLES
        };
        let at = open.iter().position(fits).unwrap_or_else(|| {
            open.push(Open {
                key,
                used: Vec::new(),
                triangles: Vec::new(),
            });
            open.len() - 1
        });
        let o = &mut open[at];
        let corner = points.map(|p| {
            let known = o.used.iter().position(|&u| u == p);
            known.unwrap_or_else(|| {
                o.used.push(p);
                o.used.len() - 1
            }) as u8
        });
        o.triangles.push([corner[0], corner[1], corner[2], 0]);
    }
    let mut clusters = Vec::new();
    let mut points: Vec<Point> = Vec::new();
    let mut triangles: Vec<[u8; 4]> = Vec::new();
    for o in &open {
        clusters.push(Cluster {
            center: [h.sphere[0], h.sphere[1], h.sphere[2]],
            radius: h.sphere[3],
            origin: h.origin,
            grid_log2: h.grid_log2 as i8,
            // How much a point is ground, in 65536ths: docs/format.md section 6.
            uv_log2: [16; 2],
            space: o.key.0 as u8,
            cone: [0, 0, 0, 127],
            first_point: points.len() as u16,
            first_triangle: triangles.len() as u16,
            point_count: o.used.len() as u8,
            triangle_count: o.triangles.len() as u8,
            material: BAKED,
            group: NONE,
            source: NONE,
            flags: o.key.1,
            ..Default::default()
        });
        points.extend(o.used.iter().map(|&p| all[p as usize]));
        triangles.extend(&o.triangles);
    }
    let cluster_offset = size_of::<PageHeader>();
    let point_offset = cluster_offset + size_of_val(&clusters[..]);
    let triangle_offset = point_offset + size_of_val(&points[..]);
    let head = PageHeader {
        kind: page_kind::GEOMETRY,
        page: NONE,
        cluster_count: clusters.len() as u16,
        cluster_offset: cluster_offset as u16,
        point_offset: point_offset as u16,
        triangle_offset: triangle_offset as u16,
        point_count: points.len() as u16,
        triangle_count: triangles.len() as u16,
        mover: -1,
        stamp: U64([PageUse::Shape as u32, NONE]),
        ..Default::default()
    };
    let mut page = Vec::with_capacity(PAGE_SIZE);
    page.extend(bytemuck::bytes_of(&head));
    page.extend(cast_slice::<_, u8>(&clusters));
    page.extend(cast_slice::<_, u8>(&points));
    page.extend(cast_slice::<_, u8>(&triangles));
    if page.len() > PAGE_SIZE {
        return Err("a far shape is too big for a page".into());
    }
    page.resize(PAGE_SIZE, 0);
    Ok(words(&page))
}

#[cfg(test)]
#[path = "zone_cut_test.rs"]
mod cut_test;
#[cfg(test)]
mod tests {
    use super::*;
    use crate::links::kid_words;
    use stream::ChildRef;

    #[test]
    fn a_step_ends_with_a_model_and_is_never_much_too_large() {
        let mut ends = vec![0];
        (0..900u32).for_each(|i| ends.push(ends[i as usize] + [1, 3, 40, 2, 0][i as usize % 5]));
        let steps = part_steps(&ends);
        assert_eq!(steps[PART_STEPS - 1], ends[900]);
        assert!(steps.iter().all(|s| ends.contains(s)));
        for (a, b) in steps.iter().zip(&steps[1..]) {
            assert!(a <= b && *b as f32 <= *a as f32 * 1.42 + 40.0, "{a} {b}");
        }
        assert_eq!(part_steps(&[0, 0]), [0; PART_STEPS]);
        assert_eq!(part_steps(&[]), [0; PART_STEPS]);
        assert_eq!(part_steps(&[0, 7]), [7; PART_STEPS]);
    }

    pub fn kid(group: u32) -> ChildRef {
        ChildRef {
            bounds: [-32, 0, 5, 32, 100, i16::MAX],
            group,
            first_page: 7,
            error: 0.25,
            tris: 60_000,
            pages: 3,
            parents: 2,
            coarse: 127,
            space: 4,
            shader: 255,
            tier: 9,
        }
    }

    #[test]
    fn a_child_survives_the_trip() {
        assert_eq!(kid_from(&kid_words(&kid(12))), kid(12));
    }

    /// `ws_ground` takes the u of a baked point for how much it is ground.
    #[test]
    fn a_far_point_that_is_all_ground_reads_as_one() {
        let point = |u: u16| Point([0, 0, 0, 0, u as u32]);
        let all = [point(0), point(u16::MAX), point(0x8000)];
        let page = far_page(&FarHeader::default(), &all, [([0, 1, 2], 0, 0)].into_iter()).unwrap();
        let (head, c): (&PageHeader, &Cluster) =
            (&cast_slice(&page[..16])[0], &cast_slice(&page[16..32])[0]);
        assert_eq!((c.material, c.flags & cluster_flags::HAS_UV), (BAKED, 0));
        let from = head.point_offset as usize / 4;
        let points: &[Point] = cast_slice(&page[from..from + 3 * size_of::<Point>() / 4]);
        let weight = |p: &Point| c.uv_offset[0] + p.uv()[0] as f32 * (-c.uv_log2[0] as f32).exp2();
        for (p, want) in points.iter().zip([0.0, 1.0, 0.5]) {
            assert!((weight(p) - want).abs() < 1e-4);
        }
    }

    fn all_bytes(facts: &Facts) -> Vec<u8> {
        let mut out = Vec::new();
        facts.pack(&mut |bytes| out.extend(bytes));
        out
    }

    #[test]
    fn facts_survive_the_trip() {
        let facts = Facts {
            skies: vec![3, NONE],
            live: vec![0.25],
            looks: vec![Look {
                job: 1,
                variant: 3,
                bits: 77,
            }],
            jobs: vec![Job {
                kind: SKY,
                hash: [5, 6],
            }],
            lamp_movers: vec![-1, 4],
            record: vec![9; 4096],
            ..Default::default()
        };
        let bytes = all_bytes(&facts);
        assert_eq!(Facts::from_packed(&mut &bytes[..]), Some(facts));
        let short = &mut &bytes[..bytes.len() - 1];
        assert_eq!(Facts::from_packed(short), None);
    }

    pub fn page_with(clusters: &[Cluster]) -> Vec<u32> {
        let mut page = vec![0u32; PAGE_SIZE / 4];
        let head = PageHeader {
            kind: page_kind::GEOMETRY,
            cluster_offset: 64,
            cluster_count: clusters.len() as u16,
            ..Default::default()
        };
        page[..16].copy_from_slice(cast_slice(&[head]));
        page[16..16 + clusters.len() * 16].copy_from_slice(cast_slice(clusters));
        page
    }

    #[test]
    fn pages_stand_on_their_own() {
        let cluster = |group, source| Cluster {
            group,
            source,
            triangle_count: 5,
            space: 1,
            ..Default::default()
        };
        let clusters = [cluster(4, 9), cluster(4, NONE), cluster(5, 9)];
        let kids = [kid(8), kid(9)];
        let mut first_part = vec![NONE; 10];
        first_part[9] = 21;

        let mut page = page_with(&clusters);
        let kids = kids.map(|k| kid_words(&k));
        patch(&mut page, 4, 20, &kids, &first_part).unwrap();
        let head: &PageHeader = &cast_slice(&page[..16])[0];
        assert_eq!(head.stamp.0, [PageUse::Model as u32, 20]);
        let c: &[Cluster] = cast_slice(&page[16..64]);
        assert_eq!((c[0].source, c[0].group, c[0].triangle_count), (1, 21, 5));
        assert_eq!((c[1].source, c[1].space), (NONE, 0));
        assert_eq!((c[2].source, c[2].triangle_count), (SKIP, 0));

        // A finer group nobody listed would never be hidden, so the page is refused.
        assert!(patch(&mut page_with(&clusters), 4, NONE, &kids[..1], &first_part).is_err());
    }

    /// `ZONE_FILE=/path/x.wshard cargo test -p client` also tries a real one.
    #[test]
    fn a_real_file_is_ready_to_draw() {
        let Ok(path) = std::env::var("ZONE_FILE") else {
            return;
        };
        let file = std::fs::read(path).unwrap();
        check_all(&file).unwrap();
        for at in [file.len() / 2, file.len() - 200] {
            let mut broken = file.clone();
            broken[at] ^= 1;
            assert!(check_all(&broken).is_err(), "byte {at}");
        }
        assert!(check_all(&file[..file.len() - 1].to_vec()).is_err());
        let (mut zone, facts, codes) =
            Zone::open(Box::new(file.clone()), None, Rc::default()).unwrap();
        // Tables from a file of their own say the same, and those of another shard are refused.
        let root = zone.hash();
        let tables = zone.links.to_bytes(&root);
        let (again, same, _) =
            Zone::open(Box::new(file.clone()), Some(&tables), Rc::default()).unwrap();
        assert!(again.links == zone.links && all_bytes(&same) == all_bytes(&facts));
        let n = zone.shard.tables.groups.len() as u32;
        assert!(Links::from_bytes(&tables, &root, n).is_some());
        assert!(Links::from_bytes(&tables, &[7; 32], n).is_none());
        assert!(Links::from_bytes(&tables[..tables.len() - 4], &root, n).is_none());
        for (code, job) in codes.iter().zip(&facts.jobs) {
            let module = naga::front::wgsl::parse_str(code)
                .unwrap_or_else(|e| panic!("{}", e.emit_to_string(code)));
            naga::valid::Validator::new(Default::default(), naga::valid::Capabilities::all())
                .validate(&module)
                .unwrap_or_else(|e| panic!("job {}: {}", job.kind, e.emit_to_string(code)));
        }
        let groups = zone.shard.tables.groups.len() as u32;
        let real = stream::real::RealZone::read(&file).unwrap();
        for g in 0..groups {
            let answer = zone.answer(g).unwrap_or_else(|e| panic!("group {g}: {e}"));
            assert!(answer.len() > PAGES_AT);
            let head: Vec<u32> = self::words(&answer[..PAGES_AT]);
            let coarser = &head[COARSER_AT / 4..].as_chunks::<8>().0[..head[2] as usize];
            let mut same: Vec<[u32; 8]> = real.ups(g).iter().map(kid_words).collect();
            same.sort_unstable_by_key(|k| k[3]);
            assert_eq!(coarser, same, "the coarser groups of {g}");
            let shard = &zone.shard;
            let group = shard.tables.groups.get(g).unwrap();
            let pages = &shard.tables.pages;
            let near = |p: &u32| pages.get(group.first_page + p).unwrap().near_page != NONE;
            let which = (0..group.page_count as u32)
                .filter(near)
                .fold(0, |w, p| w | 1 << p);
            if which != 0 {
                let answer = zone
                    .near_pages(g, which)
                    .unwrap_or_else(|e| panic!("{g}: {e}"));
                assert_eq!(
                    answer.len(),
                    PAGES_AT + which.count_ones() as usize * PAGE_SIZE
                );
            }
        }
        let record: Vec<u32> = facts.record.clone();
        let p = format::Page::parse(cast_slice(&record)).unwrap();
        assert_eq!(p.triangles.len(), zone.shard.far.triangles().len());
        println!(
            "{groups} groups, {} jobs, {} fields",
            codes.len(),
            facts.fields.len()
        );
    }

    #[test]
    fn a_page_of_copies_knows_the_ball_round_them() {
        assert_eq!(
            [0x3c00, 0xc000, 0x3555].map(unpack_half),
            [1.0, -2.0, 0.333_251_95]
        );
        let model = Model {
            sphere: [0.0, 3.0, 0.0, 2.0],
            ..Zeroable::zeroed()
        };
        let mut page = vec![0u32; PAGE_SIZE / 4];
        cast_slice_mut::<u32, PageHeader>(&mut page[..16])[0] = PageHeader {
            kind: page_kind::INSTANCES,
            cluster_count: 1,
            cluster_offset: 64,
            point_offset: 80,
            point_count: 2,
            ..Zeroable::zeroed()
        };
        cast_slice_mut::<u32, InstanceRun>(&mut page[16..20])[0] = InstanceRun {
            model: 1,
            count: 2,
            ..Zeroable::zeroed()
        };
        let copy = |x, size| Instance {
            pos: [x, 10.0, 0.0],
            scale: [size; 3],
            ..Zeroable::zeroed()
        };
        cast_slice_mut::<u32, Instance>(&mut page[20..36])
            .copy_from_slice(&[copy(-20.0, 0x3c00), copy(20.0, 0x4000)]);
        note_ball(&mut page, &[Zeroable::zeroed(), model]);
        // Turned any way, the first reaches 5 m from where it stands, the second 10 m.
        let ball = [10, 11, 12, 13].map(|i| f32::from_bits(page[i]));
        assert_eq!(ball, [2.5, 10.0, 0.0, 27.5]);
    }
}
