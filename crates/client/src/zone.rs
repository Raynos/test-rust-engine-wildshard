//! A zone's file, made ready for the renderer. This runs in the loading worker.
//!
//! The drawing worker gets two things from here: [`Facts`], once, and then the pages of one
//! group, or a row of texture tiles, at a time, as the streamer asks for them. Pages are changed a little on the way, so
//! that the graphics card can use each one without looking anything else up. `patch` says how.

use std::cell::OnceCell;
use std::rc::Rc;

use bytemuck::{Pod, Zeroable, cast_slice, cast_slice_mut};
use format::field::{FieldRow, Fields, ShapeRow};
use format::solid::{SLOT, Solid};
use format::world::{
    FAR_TRI_FLAT, FAR_TRI_UNLIT, FarBlock, FarHeader, FarRecord, unpack_far_triangle,
    unpack_triangle,
};
use format::zone::texture_form;
use format::zone::today::Today;
use format::{
    BAKED, ClipKey, Cluster, GROUND_MIPS, Instance, InstanceRun, MAX_CLUSTER_POINTS,
    MAX_CLUSTER_TRIANGLES, Mover, NONE, PAGE_SIZE, PageEntry, PageHeader, PageLimits, Point, Shard,
    Space, Tables, TextureMip, U64, cluster_flags, material_flags, page_kind, tag,
};
use gpu::rows::{LampRow, MaterialRow, ModelRow, PageUse, PartShape, PlacedRow, SKIP, ZoneRow, number_clusters};
use gpu::wgsl::{self, GROUP_SIZE, Variant, ZoneShader};
use stream::meta::{MAX_PAGES, MAX_PARENTS, MAX_TEX, TexRef};
use stream::nearest::{Ground, Stands};
use stream::{Costs, ZoneInfo};

use crate::breath::breathe;
use crate::front::{Start, shard_of};
use crate::ends;
use crate::fewer::{Less, cheaper, fewer, told};
use crate::links::{Links, Rest, kid_from};
use crate::maps::CutMap;
use crate::packed::{self, Source};
use crate::pieces::{Ask, Rows, pages_of};
use crate::plan::{Around, Kit, Lying, OF_TILES, Plan, Sheet, TileFrom};
use crate::plants::{self, Tile};
use crate::stays::{Few, Stays};
use crate::ups::Ups;

/// Stands in for `Variant::bits` for a sky.
pub const SKY: u32 = 8;
/// The kind of the job that draws a zone's looks which keep their picture far away. As a `Variant` it is solid.
pub const FAR: u32 = 16;
/// The same in a zone whose sky's shader has a haze for all that is in it (bit 4 of `ShaderFunction::flags`): there every
/// solid far shape is drawn with it.
pub const FAR_HAZED: u32 = FAR | 32;
/// An answer starts with how many finer groups, texture blocks and coarser groups there are, and
/// room for the most there can be; then come the pages.
pub const MOST_KIDS: usize = 32;
pub const TEXTURES_AT: usize = 16 + MOST_KIDS * 32;
pub const COARSER_AT: usize = TEXTURES_AT + MAX_TEX * 12;
/// A bit for each material that the group's clusters wear; from the 256th on, all bits.
pub const WEARS_AT: usize = COARSER_AT + MAX_PARENTS * 32;
pub const PAGES_AT: usize = WEARS_AT + 32;
/// See `WEARS_AT`.
pub type Wears = [u32; 8];

/// Adds a material to those that are worn.
pub fn wear(wears: &mut Wears, material: usize) {
    match wears.get_mut(material / 32) {
        Some(w) => *w |= 1 << (material % 32),
        None => *wears = [u32::MAX; 8],
    }
}

/// Where a zone's file is. It's never in memory as a whole.
pub trait Body {
    /// Bytes in all.
    fn size(&self) -> u64;
    /// Fills `out` from byte `at` on.
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String>;
    /// What was read isn't what the file should hold: don't keep it for another visit.
    fn is_broken(&self) {}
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
    let start = Start::read(body)?;
    if start.size != body.size() {
        return Err("the file has the wrong length".into());
    }
    let mut stored = Vec::new();
    if let Some(today) = &start.today {
        for (i, p) in today.pieces().enumerate() {
            stored.resize(p.entry.len as usize, 0);
            body.read(p.entry.offset, &mut stored)?;
            let checked = today.check(i as u32, &stored);
            checked.map_err(|e| format!("pack {i}: {e}"))?;
        }
        return Ok(());
    }
    let shard = start.shard()?;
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

/// One pipeline the zone needs.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct Job {
    /// `Variant::bits`, `SKY` or `FAR`.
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

/// Of a space's fog: metres over y 0 to which it stands, or 0 if it ends with the zone's highest thing, and the share of it that
/// also lies on what stands past the zone's border, seen from inside. Both are 0 in files from before: docs/format.md.
fn air_of(s: &format::Space) -> [f32; 2] {
    [s.reserved[0], s.reserved[1]]
}

/// `bounds` is the box round the whole zone. The box of the row, which its fog fills, may be higher: `air_of`.
pub fn space_row(s: &format::Space, bounds: &[f32; 6]) -> ZoneRow {
    const FIXED: usize = std::mem::offset_of!(ZoneRow, box_min);
    let [a, b, c, d, e, f] = *bounds;
    let high = air_of(s)[0];
    let mut row = ZoneRow {
        box_min: [a, b, c, 0.0],
        box_max: [d, if high > 0.0 { e.max(high) } else { e }, f, 0.0],
        sun_fog: s.sun_fog,
        ..Default::default()
    };
    bytemuck::bytes_of_mut(&mut row)[..FIXED].copy_from_slice(&bytemuck::bytes_of(s)[..FIXED]);
    row
}

/// `SkyView::beyond` of a zone whose sky has this share.
pub fn beyond_of(b: &crate::brief::Brief, share: f32) -> [f32; 4] {
    match air_of(&b.space)[1] * share {
        part if part > 0.0 => {
            let row = space_row(&b.space, &b.head.bounds);
            [part, row.fog[3], row.sun_dir[3], row.box_max[1].max(1.0)]
        }
        _ => [0.0; 4],
    }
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
    /// The first material of each look that keeps its picture far away: `material_flags::KEEPS`.
    pub keeps: Vec<u32>,
    /// The name of each material's own shader as a number, 0 for none.
    pub shaders: Vec<u32>,
    /// The materials that its ground wears: `stand_on`. The file doesn't say it, the zone's `.traits` do.
    pub grounds: Vec<u32>,
    /// Its zone asks low graphics for the looks that keep their picture far away. They are the windows of a town's houses: painted,
    /// a house is a plain box.
    pub afar_in_low: bool,
    /// The materials that wear their own shader in Low graphics too: `material_flags::NEVER_PAINTED`.
    pub never_painted: Vec<u32>,
    pub materials: Vec<MaterialRow>,
    pub looks: Vec<Look>,
    pub jobs: Vec<Job>,
    pub lamps: Vec<LampRow>,
    /// What carries each lamp, or -1.
    pub lamp_movers: Vec<i32>,
    pub movers: Vec<Mover>,
    /// What waits here to be ridden: its kind as in `format::Ride`, and its mover.
    pub mounts: Vec<[i32; 2]>,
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
    /// What its shapes cost to draw: `Costs::to_words`. Only with the loader.
    pub costs: Vec<u32>,
    /// The same where they were sent to. The streamer has them while the zone's models sit.
    pub costs_read: Option<Costs>,
    /// Where the copies of its models stand: `Stands::to_words`.
    pub stands: Vec<u32>,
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
    /// The largest error of what each step brings: from so far away it is asked for, `order::REACH` metres for each metre.
    pub part_errors: [f32; PART_STEPS],
    /// Bytes of the zone's own text in the shaders of all its jobs, as they stand in its file. Without the engine's
    /// part: that changes with the engine, and `name.kinds`, which has this number, would no longer be right.
    pub text: u32,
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
    /// `Links::dark` of its models and fields.
    fn darken(&mut self, dark: &[u32]) {
        let mut dark = dark.iter().copied().chain(std::iter::repeat(0));
        self.models.iter_mut().zip(&mut dark).for_each(|(m, d)| m.dark = d);
        self.fields.iter_mut().zip(&mut dark).for_each(|(f, d)| f.reserved[0] = d);
    }

    /// Takes over all that is there of plants, for a zone that was opened without its fields.
    pub fn take_plants(&mut self, from: Facts) {
        self.fields = from.fields;
        self.field_tiles = from.field_tiles;
        self.plant_shapes = from.plant_shapes;
        self.plant_pages = from.plant_pages;
    }

    /// Takes in which shaders the ground wears, by their names.
    pub fn stand_on(&mut self, underfoot: &[String]) {
        let ours: Vec<u32> = underfoot.iter().map(|n| number_of(n)).collect();
        let all = self.shaders.iter().enumerate().filter(|(_, s)| ours.contains(s));
        self.grounds = all.map(|(i, _)| i as u32).collect();
    }

    /// Is this material the asphalt of the ring road, or a kerb of it? Every zone's file has its own half of that road, made by one kit
    /// (zones/roads), so its shader has the same name in all.
    pub fn is_road(&self, material: usize) -> bool {
        self.shaders.get(material) == Some(&number_of("road_tar"))
    }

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
        put(cast_slice(&self.keeps));
        put(cast_slice(&self.shaders));
        put(cast_slice(&self.never_painted));
        put(cast_slice(&self.materials));
        put(cast_slice(&self.looks));
        put(cast_slice(&self.jobs));
        put(cast_slice(&self.lamps));
        put(cast_slice(&self.lamp_movers));
        put(cast_slice(&self.movers));
        put(cast_slice(&self.mounts));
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
        put(cast_slice(&self.stands));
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
            keeps: take(b)?,
            shaders: take(b)?,
            never_painted: take(b)?,
            grounds: Vec::new(),
            afar_in_low: false,
            materials: take(b)?,
            looks: take(b)?,
            jobs: take(b)?,
            lamps: take(b)?,
            lamp_movers: take(b)?,
            movers: take(b)?,
            mounts: take(b)?,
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
            costs: Vec::new(),
            costs_read: match packed::number(b)? as usize {
                0 => None,
                bytes => Some(Costs::from_source(bytes.min(b.left()), |out| b.read(out))?),
            },
            stands: take(b)?,
        })
    }
}

pub struct Zone {
    /// Without its pages: they stay in `body`.
    stays: Stays,
    hash: [u8; 32],
    body: Box<dyn Body>,
    links: Rc<Links>,
    ups: Ups,
    /// `Kit` as every job has it.
    kit_words: Vec<u32>,
    /// The same for answers that are made right here, once there was one.
    kit: OnceCell<Kit>,
    /// By group number: the first of its parts, or `NONE` for the zone's own shape.
    first_part: Vec<u32>,
    /// By group number: how much of its error the streamer hears of, or nothing where all stay as they are. See `fewer.rs`.
    fewer: Vec<f32>,
    /// What that saves, until `finish` has taken it off the costs.
    less: Vec<Less>,
}

impl Zone {
    /// Opens a file that is here as a whole. `tables` is what the `tables` program wrote for it; without
    /// that all of the file is read once. Also returns the facts, and the shader code of each job in them.
    pub fn open(
        body: Box<dyn Body>,
        tables: Option<&[u8]>,
    ) -> Result<(Zone, Facts, Vec<String>), String> {
        let mut start = Start::read(&*body)?;
        if start.size != body.size() {
            return Err("only a part of the file".into());
        }
        let links = match tables.and_then(|t| Links::for_start(t, &start).ok()) {
            Some(links) => links,
            None => Links::of(&mut start, &*body)?,
        };
        Zone::from_start(start, body, links)
    }

    /// Opens a file of which the start and all tables are here.
    pub fn from_start(
        start: Start,
        body: Box<dyn Body>,
        mut links: Links,
    ) -> Result<(Zone, Facts, Vec<String>), String> {
        let rest = links.take_rest();
        let (mut zone, mut facts, codes, ground) = Zone::begin(start, body, links, [0.0, 1.0])?;
        zone.finish(&mut facts, ground, rest);
        Ok((zone, facts, codes))
    }

    /// The same as far as it goes without the `Rest` of the tables, which `finish` takes. When this returns, the start of the
    /// file is gone from memory. In a loader that never shrinks, whatever stands side by side is taken for good.
    /// `less`: `Params::dense` for `fewer.rs`, and `Params::ends` for `ends.rs`.
    pub fn begin(
        start: Start,
        body: Box<dyn Body>,
        links: Links,
        less: [f32; 2],
    ) -> Result<(Zone, Facts, Vec<String>, Ground), String> {
        Zone::with(start, body, links.into(), less)
    }

    /// Adds to the facts what the `Rest` of the tables says. `ground` is what `begin` returned.
    pub fn finish(&mut self, facts: &mut Facts, ground: Ground, rest: Rest) {
        facts.costs = cheaper(rest.costs, &std::mem::take(&mut self.less));
        // Not `self.kit()`: that one would stay in this loader for as long as the zone is open, and `bytes` doesn't know of it.
        let kit = Kit::from_words(&self.kit_words).expect("they were made from one");
        ends::in_costs(&mut facts.costs, &kit.balls, kit.ends);
        drop(kit);
        breathe();
        let paths = |mover: usize, seconds: f64| path(&facts.movers, &facts.keys, mover, seconds);
        let costs = Costs::listed(&facts.costs);
        let stands = costs.map(|c| Stands::on(ground, &facts.movers, &c, &paths));
        facts.stands = stands.map_or(Vec::new(), |s| s.to_words());
        breathe();
        facts.darken(&rest.dark);
        // Nobody else has them yet.
        if let Some(links) = Rc::get_mut(&mut self.links) {
            links.dark = rest.dark;
        }
    }

    /// Opens a zone once more, now that more of its front is here. Its facts are the same but for the plants, and lack
    /// the costs.
    pub fn again(
        start: Start,
        body: Box<dyn Body>,
        links: Rc<Links>,
        less: [f32; 2],
    ) -> Result<(Zone, Facts, Vec<String>), String> {
        let (zone, mut facts, codes, _) = Zone::with(start, body, links, less)?;
        facts.darken(&zone.links.dark);
        Ok((zone, facts, codes))
    }

    /// For `again`.
    pub fn links(&self) -> Rc<Links> {
        self.links.clone()
    }

    fn with(
        start: Start,
        body: Box<dyn Body>,
        links: Rc<Links>,
        less: [f32; 2],
    ) -> Result<(Zone, Facts, Vec<String>, Ground), String> {
        let hash = start.hash;
        let (words, front, mut today) = start.into_parts();
        // SAFETY: the words live on the heap, are never changed, and are dropped after `shard`, here and in
        // `Stays`. Nothing with this lifetime is given away: `Stays` shortens it.
        let kept = unsafe { std::slice::from_raw_parts(words.as_ptr(), words.len()) };
        let bytes = &cast_slice::<u32, u8>(kept)[..front];
        let shard = shard_of(bytes, today.as_deref())?;
        let (mut facts, codes) = looks(&shard)?;
        let header = &shard.root.header;
        let groups = shard.tables.groups.len() as u32;
        breathe();
        let ups = Ups::of(&links, groups);
        let mut errors = vec![f32::INFINITY; groups as usize];
        let top = kid_from(&links.top);
        errors[top.group as usize] = top.error;
        for k in links.all_kids() {
            errors[k.group as usize] = k.error;
        }
        let [dense, ends] = less;
        let ends = ends::share(&shard.tables, ends);
        let (fewer, less) = fewer(&shard.tables, dense);
        let (models, parts, first_part, (part_steps, part_errors)) = models(&shard.tables, &errors, &fewer);
        // The card has its own errors now. On a lean computer the streamer keeps some forms of trees longer.
        let fewer = if dense > 0.0 { told(&shard.tables, &errors, &fewer) } else { fewer };
        breathe();
        let spawn = shard.spawns.first().copied().unwrap_or_default();
        facts.head = Head {
            bounds: std::array::from_fn(|k| match k {
                0..3 => header.bounds_min[k],
                _ => header.bounds_max[k - 3],
            }),
            ground: header.ground,
            pages: today.as_ref().map_or(header.page_count, |t| t.page_count()),
            top: links.top,
            far_pages: links.far_pages,
            shader_groups: shard.shader_groups.len() as u32,
            spawn: spawn.pos,
            facing: spawn.facing,
            tiles: header.tile_count,
            picture: links.picture,
            picture_row: ground_row(&shard)?.unwrap_or_default(),
            part_steps,
            part_errors,
            text: facts.head.text,
        };
        facts.spaces = shard.spaces.to_vec();
        facts.grades = self::words(cast_slice(shard.grades));
        (facts.lamps, facts.lamp_movers) = lamps(&shard);
        facts.movers = shard.movers.to_vec();
        let mounts = shard.rides.iter().filter(|r| r.mover >= 0);
        facts.mounts = mounts.map(|r| [r.kind as i32, r.mover]).collect();
        facts.keys = shard.clip_keys.to_vec();
        facts.live = shard.live.iter().map(|l| l.value).collect();
        (facts.models, facts.parts) = (models, parts);
        (facts.textures, facts.mips) = textures(&shard);
        breathe();
        facts.record = record_page(shard.far)?;
        add_fields(&shard, &mut facts)?;
        facts.field_blocks = links.field_blocks.clone();
        let ground = Ground::of(&shard);
        breathe();
        let limits = PageLimits {
            groups: shard.tables.groups.len() as u32,
            materials: shard.materials.len() as u32,
            spaces: shard.spaces.len() as u32,
            models: shard.tables.models.len() as u32,
            movers: shard.movers.len() as u32,
        };
        let kit = Kit::new(limits, shard.tables.models, today.as_mut().map(|t| t.take_kit()), ends);
        let stays = match today {
            None => Stays::Shard(shard.into(), words),
            Some(mut today) => {
                let few = Few::of(&shard);
                today.let_go();
                Stays::Zone(today, few)
            }
        };
        let zone = Zone {
            stays,
            hash,
            body,
            links,
            ups,
            kit_words: kit.to_words(),
            kit: OnceCell::new(),
            first_part,
            fewer,
            less,
        };
        Ok((zone, facts, codes, ground))
    }

    /// It was opened without its fields of plants, which the file has.
    pub fn lacks_plants(&self) -> bool {
        self.today().is_some_and(|t| t.lacks_plants)
    }

    /// The map of one of its fields.
    pub fn map(&self, field: u32) -> Result<CutMap, String> {
        let (fields, materials, spaces) = self.stays.fields();
        let odd = |e: format::Error| format!("field {field}: {e}");
        let fields = Fields::parse(fields, materials, spaces).map_err(odd)?;
        let row = fields.rows.get(field as usize).ok_or("no such field")?;
        let samples = fields.unpack_map(field as usize).map_err(odd)?;
        Ok(CutMap::new([row.w, row.h], samples))
    }

    /// Who knows its pages.
    pub fn rows(&self) -> Rows<'_> {
        self.stays.rows()
    }

    /// How much of this worker's memory it takes.
    pub fn bytes(&self) -> u64 {
        let words = self.kit_words.len() + self.first_part.len() + self.fewer.len();
        (self.stays.bytes() + self.links.bytes() + self.ups.bytes() + words * 4) as u64
    }

    /// Leads to every other checksum in the file.
    pub fn hash(&self) -> [u8; 32] {
        self.hash
    }

    /// What finds the packs of a zone file.
    pub fn today(&self) -> Option<&Today> {
        self.stays.today()
    }

    /// What all its answers take.
    pub fn kit(&self) -> &Kit {
        let made = || Kit::from_words(&self.kit_words).expect("they were made from one");
        self.kit.get_or_init(made)
    }

    /// `Kit::from_words` reads it.
    pub fn kit_words(&self) -> &[u32] {
        &self.kit_words
    }

    /// Everything that an answer with pages or tiles takes, but for the bytes of the file.
    pub fn plan(&self, ask: &Ask) -> Result<Plan, String> {
        let (tiles, around) = match *ask {
            Ask::Tiles(first, count, blocks) => (Some((first, count, blocks)), None),
            Ask::Group(group, _) => (None, Some(self.around(group)?)),
            Ask::Near(..) => (None, None),
            Ask::Solid(_) => return Err("solid pages come as they are".into()),
        };
        if let Some((first, count, blocks)) = tiles {
            return Ok(Plan::Tiles(self.tiles(first, count)?, blocks));
        }
        let pages = pages_of(self.rows(), ask)?;
        let pages = pages.into_iter().map(|p| self.sheet(p));
        let pages = pages.collect::<Result<_, _>>()?;
        Ok(Plan::Pages { around, pages, tight: matches!(ask, Ask::Group(_, true) | Ask::Near(.., true)) })
    }

    fn around(&self, group: u32) -> Result<Around, String> {
        if group >= self.first_part.len() as u32 {
            return Err("no such group".into());
        }
        // What is left of the error of each group that is told of.
        let left = |g: u32| self.fewer.get(g as usize).copied().unwrap_or(1.0);
        let told = |k: &[u32; 8]| {
            let mut k = *k;
            k[5] = (f32::from_bits(k[5]) * left(k[3])).to_bits();
            k
        };
        // Once what is finer gives way sooner, this is seen nearer by, and then wears its near pages there.
        let bare = self.links.kids(group).map(|k| left(k[3])).fold(1.0, f32::min);
        let worn = |[block, reach, tiles]: [u32; 3]| match (TexRef { block, reach: f32::from_bits(reach), tiles }) {
            t if t.is_near() => [block, (t.reach * bare).to_bits(), tiles],
            _ => [block, reach, tiles],
        };
        let kids: Vec<_> = self.links.kids(group).map(told).collect();
        let part = |k: &[u32; 8]| self.first_part[kid_from(k).group as usize];
        Ok(Around {
            group,
            first_part: self.first_part[group as usize],
            kid_parts: kids.iter().map(part).collect(),
            kids,
            textures: self.links.tex(group).map(worn).collect(),
            coarser: self.ups.of_group(&self.links, group).map(told).collect(),
        })
    }

    fn sheet(&self, number: u32) -> Result<(PageEntry, Sheet), String> {
        let entry = self.rows().page(number).ok_or("no such page")?;
        let sheet = match self.rows() {
            Rows::Zone(today) => Sheet::Made(today.order(number).map_err(|e| e.to_string())?),
            Rows::Shard(shard) => {
                let segments = &shard.tables.segments;
                let segment = *segments.get(entry.segment).ok_or("no such segment")?;
                let segment = Lying {
                    segment,
                    number: entry.segment,
                };
                Sheet::Lies { number, segment }
            }
        };
        Ok((entry, sheet))
    }

    fn tiles(&self, first: u32, count: u32) -> Result<Vec<TileFrom>, String> {
        const NONE_SUCH: &str = "no such texture tile";
        let end = first.checked_add(count).ok_or(NONE_SUCH)?;
        let shard = match self.rows() {
            Rows::Shard(shard) => shard,
            Rows::Zone(today) => {
                let packs = (first..end).map(|t| today.tile_pack(t).map(TileFrom::Pack));
                return packs.collect::<Option<_>>().ok_or(NONE_SUCH.into());
            }
        };
        let of = shard.textures.iter();
        let of = of.filter(|t| t.form == texture_form::EXACT8);
        let mips = of.flat_map(|t| &shard.texture_mips[t.first_mip as usize..][..t.mips as usize]);
        let numbers = |tile: u32| {
            let count = |m: &TextureMip| m.tiles_x as u32 * m.tiles_y as u32;
            mips.clone().any(|m| tile.wrapping_sub(m.first_tile) < count(m))
        };
        let tile = |tile| {
            let segments = shard.tile_segments;
            let i = segments.partition_point(|s| s.first_page <= tile);
            let i = i.checked_sub(1)?;
            let segment = Lying {
                segment: segments[i],
                number: OF_TILES | i as u32,
            };
            Some(TileFrom::Lies {
                number: tile,
                segment,
                numbers: numbers(tile),
            })
        };
        let all = (end <= shard.root.header.tile_count).then(|| (first..end).map(tile).collect());
        all.flatten().ok_or(NONE_SUCH.into())
    }

    /// Fills `out` as the file has it from byte `at` on.
    pub fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        self.body.read(at, out)
    }

    /// The file's bytes there aren't what they should be.
    pub fn is_broken(&self) {
        self.body.is_broken();
    }

    /// Answers a question right here.
    #[cfg(test)]
    fn answer(&self, bench: &mut crate::plan::Bench, ask: &Ask) -> Result<Vec<u8>, String> {
        let plan = self.plan(ask)?;
        let read = &mut |at: u64, out: &mut [u8]| self.read(at, out);
        let made = bench.make(1, self.kit(), &plan, read).map_err(|e| e.why)?;
        Ok(cast_slice(&made).to_vec())
    }

    /// What is solid: the tables if `what` is 0, empty if the zone has none, and otherwise
    /// page `what - 1` with its boxes.
    pub fn solid(&self, what: u32) -> Result<Vec<u8>, String> {
        let tables = self.stays.solid();
        let Some(page) = what.checked_sub(1) else {
            return Ok(tables.to_vec());
        };
        let bad = |e: format::Error| format!("solid page {page}: {e}");
        let solid = Solid::trusted(tables).map_err(bad)?;
        let mut stored = Vec::new();
        match self.rows() {
            Rows::Zone(today) => {
                let pack = today.solid_piece(page).ok_or("no such solid page")?;
                let e = today.piece(pack).ok_or("no such pack")?.entry;
                stored.resize(e.len as usize, 0);
                self.body.read(e.offset, &mut stored)?;
                today.check(pack, &stored).map_err(bad)?;
            }
            Rows::Shard(shard) => {
                let p = solid.pages.get(page as usize).ok_or("no such solid page")?;
                let pages = shard.root.find(tag::SOLD, 0);
                let pages = pages.ok_or("no such solid page")?.offset.get();
                stored.resize(p.stored as usize, 0);
                self.body.read(pages + p.offset as u64, &mut stored)?;
            }
        }
        let mut out = Box::new([0; SLOT]);
        solid
            .unpack(page as usize, &stored, &mut out)
            .map_err(bad)?;
        Ok(cast_slice(&out[..]).to_vec())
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

/// Where a mover is in the frame of what carries it, if that goes by the clock alone. A craft goes where somebody steers it.
pub fn path(movers: &[Mover], keys: &[ClipKey], mover: usize, seconds: f64) -> Option<stream::nearest::Rows> {
    let m = movers.get(mover).filter(|m| m.kind == 0)?;
    let r = crate::mover::pose(&[Mover { parent: -1, ..*m }], keys, 0, seconds).rows();
    Some([[r[0], r[1], r[2], r[3]], [r[4], r[5], r[6], r[7]], [r[8], r[9], r[10], r[11]]])
}

/// Changes a page so that it stands on its own:
/// - its header says what it is for (`PageUse`) and, for a model, which part it is;
/// - a cluster's `source` becomes its place in the group's list of finer groups, which is the
///   number of its bit in `DrawEntry::hidden`;
/// - its `group`, which we know, becomes the part that `source` was, for models;
/// - clusters of other groups that share the page are marked with `SKIP`.
pub(crate) fn patch(page: &mut [u32], around: &Around, part: u32, wears: &mut Wears) -> Result<(), String> {
    let (group, kids) = (around.group, &around.kids);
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
        if c.material != format::BAKED {
            wear(wears, c.material.into());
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
            c.group = around.kid_parts[c.source as usize];
        }
    }
    number_clusters(page);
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
pub(crate) fn note_ball(page: &mut [u32], models: &[[f32; 4]]) {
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
        let [x, y, z, r] = models[run.model as usize];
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
/// limbs of the largest are only `static` in some zone's file.
fn is_tree(m: &format::Model) -> bool {
    let [x, y, z, r] = m.sphere;
    let high = r > 10.0 && y > 0.8 * r && x.hypot(z) < 0.35 * r;
    m.kind == format::types::model_kind::TREE || high && m.kind == format::types::model_kind::STATIC
}

/// Every model's parts, and the first part of each group, both counted from the zone's first.
/// Then [`part_steps`]. `errors` are the streamer's, and `fewer` what is left of each: `fewer.rs`.
#[allow(clippy::type_complexity)]
fn models(
    t: &Tables,
    errors: &[f32],
    fewer: &[f32],
) -> (Vec<ModelRow>, Vec<PartShape>, Vec<u32>, ([u32; PART_STEPS], [f32; PART_STEPS])) {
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
    for &m in &order {
        let first = parts.len();
        // Model 0 is the zone itself, which isn't a model here. The largest error comes first:
        // `cut_copies.wgsl` stops at the first part that is too fine for a copy.
        let mut own = std::mem::take(&mut groups[m]);
        if m == 0 {
            own.clear();
        }
        let error = |i: usize, g: &format::Group| g.error * fewer.get(i).copied().unwrap_or(1.0);
        own.sort_by(|a, b| error(b.0, b.1).total_cmp(&error(a.0, a.1)));
        for (i, g) in own {
            first_part[i] = parts.len() as u32;
            parts.extend((0..g.page_count).map(|_| PartShape {
                sphere: g.sphere,
                error: error(i, g),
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
    // What a step brings begins behind the one before it, and the farthest seen comes first.
    let brings = |k: usize| {
        let before = if k == 0 { 0 } else { steps[k - 1] };
        let first = ends.iter().position(|&end| end > before && end <= steps[k]);
        first.map_or(0.0, |i| far[order[i]])
    };
    (rows, parts, first_part, (steps, std::array::from_fn(brings)))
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
        slower: 0.0,
    };
    let lamps = shard.lights;
    (
        lamps.iter().map(row).collect(),
        lamps.iter().map(|l| l.mover).collect(),
    )
}

/// A shader's name as a number, FNV-1a. Never 0, which stands for none.
pub(crate) fn number_of(name: &str) -> u32 {
    let put = |h: u32, b: u8| (h ^ u32::from(b)).wrapping_mul(0x0100_0193);
    name.bytes().fold(0x811c_9dc5, put).max(1)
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
            let flags = shard.shader_functions[m.shader as usize].flags;
            bits = PlacedRow::bits(slot, flags & 1 != 0, 0, 0);
            if flags & 1 != 0 && flags & 32 != 0 {
                bits |= PlacedRow::ENDS;
            }
        } else if m.kind == 0 {
            let [r, g, b] = m.color;
            let [x, y, z] = m.emissive;
            row.params[0] = [r, g, b, m.rough];
            row.params[1] = [x, y, z, m.metal];
            bits |= PlacedRow::STANDARD;
        }
        for (keeps, row) in material_flags::KEEPS.iter().zip(PlacedRow::KEEPS) {
            if m.flags & keeps != 0 {
                bits |= row;
            }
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
        for (of_file, of_row) in material_flags::KEEPS.iter().zip(PlacedRow::KEEPS) {
            if m.flags & of_file != 0 && m.shader != NONE {
                bits |= of_row;
            }
        }
        if row.textures[15] == NONE && m.shader != NONE {
            let word = material_flags::MEANWHILE.iter().position(|f| m.flags & f != 0);
            row.textures[15] = word.map_or(NONE, |i| MaterialRow::MEANWHILE[i]);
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
    // Mirrors show the sky of the zone's first space, and its haze lies on all.
    let sky = facts.skies.first().and_then(|&j| plans.get(j as usize));
    let sky = sky.map(|p| (p.group, p.functions[0]));
    let hazes = sky.is_some_and(|(_, f)| shard.shader_functions[f as usize].flags & 16 != 0);
    let of_look = |bit: &u32| shard.materials.iter().position(|m| m.flags & bit != 0 && m.shader != NONE);
    let keeps: Vec<u32> = material_flags::KEEPS.iter().map_while(of_look).map(|i| i as u32).collect();
    if !keeps.is_empty() {
        let functions: Vec<u32> = keeps.iter().map(|&m| shard.materials[m as usize].shader).collect();
        let of = |&f: &u32| shard.shader_functions.get(f as usize).ok_or("no such shader");
        for f in &functions {
            if of(f)?.flags & 8 == 0 {
                return Err("a look that keeps its picture has no function for it".into());
            }
        }
        let group = of(&functions[0])?.group;
        plans.push(Plan { group, kind: if hazes { FAR_HAZED } else { FAR }, functions });
    } else if let Some((group, _)) = sky.filter(|_| hazes) {
        plans.push(Plan { group, kind: FAR_HAZED, functions: Vec::new() });
    }
    facts.keeps = keeps;
    let named = |m: &format::Material| {
        let f = shard.shader_functions.get(m.shader as usize);
        f.map_or(0, |f| number_of(String::from_utf8_lossy(&f.name).trim_end_matches('\0')))
    };
    facts.shaders = shard.materials.iter().map(named).collect();
    let never = shard.materials.iter().enumerate().filter(|(_, m)| m.flags & material_flags::NEVER_PAINTED != 0 && m.shader != NONE);
    facts.never_painted = never.map(|(i, _)| i as u32).collect();
    let part = |f: u32, wgsl: &str| -> ZoneShader {
        let f = &shard.shader_functions[f as usize];
        let name = String::from_utf8_lossy(&f.name);
        ZoneShader {
            name: name.trim_end_matches('\0').into(),
            wgsl: wgsl.into(),
            moves: f.flags & 1 != 0,
        }
    };
    let mut codes = Vec::new();
    let own = |s: &[ZoneShader]| s.iter().map(|s| s.wgsl.len() as u32).sum::<u32>();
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
        facts.head.text += own(&shaders);
        let code = if p.kind == SKY {
            wgsl::sky(shaders.first())
        } else if p.kind & FAR != 0 {
            // The second look may be in another group of the file, or have the first one's function.
            let mut looks = shaders;
            let mut there = (!looks.is_empty()).then_some(p.group).into_iter().collect::<Vec<_>>();
            if let Some((s, &f)) = looks.get_mut(1).zip(p.functions.get(1)) {
                let group = shard.shader_functions[f as usize].group;
                if group != p.group {
                    let g = shard.shader_groups.get(group as usize).ok_or("no such shader group")?;
                    s.wgsl = group_text(shard, g)?.into();
                    there.push(group);
                    facts.head.text += s.wgsl.len() as u32;
                }
            }
            let sky = match sky.filter(|_| hazes) {
                Some((g, f)) if there.contains(&g) => Some(part(f, "")),
                Some((g, f)) => Some(part(f, group_text(shard, &shard.shader_groups[g as usize])?)),
                None => None,
            };
            wgsl::far_under(sky.as_ref(), &looks, shard.spaces.iter().any(|s| s.sun_fog[3] < 0.0))
        } else {
            let sky = match sky {
                Some((group, f)) if group != p.group => {
                    let g = &shard.shader_groups[group as usize];
                    Some(part(f, group_text(shard, g)?))
                }
                Some((_, f)) => Some(part(f, "")), // its text is here already
                None => None,
            };
            facts.head.text += own(sky.as_slice());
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

/// Texels on a side that a tile adds to its texture.
const TILE_SIDE: u32 = 120;
/// Beside how many mips a texture has, which is 1 then: it is of `texture_form::WHOLE8`. And: all of it is on the card.
const WHOLE_FORM: u32 = 1 << 16;
pub const WHOLE_HERE: u32 = 1 << 17;

/// See [`Facts::whole`].
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Whole {
    pub at: usize,
    pub tiles: [u32; 2],
    pub first: u32,
}
impl Whole {
    /// Where one of the zone's tiles lies in it.
    pub fn place(&self, tile: u32) -> Option<[u32; 2]> {
        let i = tile.wrapping_sub(self.first);
        (i < self.count()).then(|| [i % self.tiles[0], i / self.tiles[0]])
    }
    pub fn count(&self) -> u32 {
        self.tiles[0] * self.tiles[1]
    }
}
/// As in `stream::real`: up to so many texels on the longer side a sky's texture is there early.
const COARSE_SKY: u32 = 256;

impl Facts {
    /// Whether it has a haze of its own.
    pub fn hazes(&self) -> bool {
        self.jobs.iter().any(|j| j.kind == FAR_HAZED)
    }

    /// The material that keeps its picture far away and is never painted. With two such looks a far shape doesn't say which of
    /// them it is, and then it is none.
    pub fn never_far(&self) -> Option<u32> {
        let [one] = self.keeps[..] else { return None };
        self.never_painted.contains(&one).then_some(one)
    }

    /// Does this tile hold numbers and not colours?
    pub fn holds_numbers(&self, tile: u32) -> bool {
        let of = self.textures.iter().filter(|t| t[2] & 4 != 0);
        let mut mips = of.flat_map(|t| self.mips.iter().skip(t[0] as usize).take(t[1] as usize));
        mips.any(|&[first, wide, _, size]| {
            tile.wrapping_sub(first) < wide * (size >> 16).div_ceil(TILE_SIDE)
        })
    }

    /// Its picture that is always whole on the card: its number, how many tiles it has across and down, and the first.
    pub fn whole(&self) -> Option<Whole> {
        let at = self.textures.iter().position(|t| t[1] & WHOLE_FORM != 0)?;
        let &[first, wide, _, size] = self.mips.get(self.textures[at][0] as usize)?;
        Some(Whole { at, tiles: [wide, (size >> 16).div_ceil(TILE_SIDE)], first })
    }

    /// The blocks of tiles without which the sky of its first space has no clouds.
    pub fn clouds(&self) -> Vec<u32> {
        let sky = self.spaces.first();
        let sky = sky.and_then(|s| self.materials.get(s.sky_material as usize));
        let own = sky.filter(|_| self.skies.first().is_some_and(|&j| j != NONE));
        let mips = own.into_iter().flat_map(|m| m.textures);
        let mips = mips.filter_map(|t| self.textures.get(t as usize));
        let mips = mips.flat_map(|t| self.mips.iter().skip(t[0] as usize).take(t[1] as usize));
        let blocks = mips.flat_map(|&[first, wide, _, size]| {
            let high = (size >> 16).div_ceil(TILE_SIDE);
            let coarse = (size & 0xffff).max(size >> 16) <= COARSE_SKY;
            let tiles = if coarse { wide * high } else { 0 };
            (0..tiles).step_by(MAX_PAGES).map(move |i| first + i)
        });
        let mut blocks: Vec<u32> = blocks.collect();
        // Small mips share a tile.
        blocks.sort_unstable();
        blocks.dedup();
        blocks
    }
}

/// The first layer of each texture. No material can ask for another yet.
fn textures(shard: &Shard) -> (Vec<[u32; 4]>, Vec<[u32; 4]>) {
    let pair = |a: u16, b: u16| a as u32 | (b as u32) << 16;
    let rows = shard.textures.iter().zip(0..).map(|(t, i)| {
        let size = pair(t.width, t.height);
        let numbers = (t.form == texture_form::EXACT8) as u32;
        let whole = (t.form == texture_form::WHOLE8) as u32;
        let placed = shard.placed.iter().find(|p| p.texture == i).map_or(0, |p| 8 | (p.missing << 4));
        [t.first_mip, t.mips as u32 | (whole * WHOLE_FORM), (t.flags & 3) | (numbers << 2) | placed, size]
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
pub fn record_page(far: &FarRecord) -> Result<Vec<u32>, String> {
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
    let mut page = words(&page);
    number_clusters(&mut page);
    Ok(page)
}

#[cfg(test)]
#[path = "zone_cut_test.rs"]
mod cut_test;
#[cfg(test)]
#[path = "zone_sea_test.rs"]
mod sea_test;
#[cfg(test)]
mod tests {
    use super::*;
    use stream::costs::{Clump, Curves, GroupCost, STEPS};

    #[test]
    fn haze_ends_with_the_highest_thing_or_where_its_zone_says() {
        let bounds = [-281.25, -2.0, -281.25, 281.25, 19.5, 281.25];
        let top = |high| {
            let mut space = Space::default();
            space.reserved[0] = high;
            let row = space_row(&space, &bounds);
            assert_eq!((row.box_min, row.box_max[0], row.box_max[2]), ([-281.25, -2.0, -281.25, 0.0], 281.25, 281.25));
            row.box_max[1]
        };
        // Files from before have a 0 there.
        assert_eq!([0.0, 12.0, 120.0].map(top), [19.5, 19.5, 120.0]);
        // And a zone that lies all below y 0 keeps its own top.
        assert_eq!(space_row(&Space::default(), &[-1.0, -9.0, -1.0, 1.0, -3.0, 1.0]).box_max[1], -3.0);
    }

    #[test]
    fn haze_lies_beyond_its_border_only_where_its_zone_says_so() {
        let mut b: crate::brief::Brief = bytemuck::Zeroable::zeroed();
        b.head.bounds = [-281.25, -2.0, -281.25, 281.25, 19.5, 281.25];
        (b.space.fog, b.space.reserved[0]) = ([0.1, 0.2, 0.3, 0.02], 120.0);
        assert_eq!(beyond_of(&b, 1.0), [0.0; 4]);
        (b.space.reserved[1], b.space.sun_dir[3]) = (0.5, 7.0);
        assert_eq!(beyond_of(&b, 0.5), [0.25, 0.02, 7.0, 120.0]);
        assert_eq!(beyond_of(&b, 0.0), [0.0; 4]);
    }
    use crate::front::{cut, front_len, way};
    use crate::links::kid_words;
    use crate::pieces::Pieces;
    use format::zone::Blocks;
    use crate::plan::{self, Bench};
    use format::Model;
    use stream::ChildRef;

    /// The page looks up a field's tiles by its rows, so a part that stays behind ends the flight.
    #[test]
    fn a_zone_whose_plants_come_later_has_all_that_one_has_with_them() {
        use crate::plants::Tile;
        let whole = Facts {
            head: Head {
                pages: 7,
                ..Head::default()
            },
            fields: vec![format::field::FieldRow::default(); 2],
            field_tiles: vec![Tile::default(); 3],
            plant_shapes: vec![bytemuck::Zeroable::zeroed()],
            plant_pages: vec![5; 4],
            field_blocks: vec![[0, 9]],
            ..Facts::default()
        };
        let mut late = Facts {
            head: whole.head,
            field_blocks: whole.field_blocks.clone(),
            ..Facts::default()
        };
        late.take_plants(whole.clone());
        assert!(late == whole, "something of the plants stayed behind");
    }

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
    fn only_one_look_that_is_never_painted_stays_far_away() {
        let of = |keeps: &[u32], never: &[u32]| Facts { keeps: keeps.to_vec(), never_painted: never.to_vec(), ..Default::default() }.never_far();
        assert_eq!([of(&[4], &[2, 4]), of(&[4], &[2]), of(&[], &[4]), of(&[4, 6], &[4])], [Some(4), None, None, None]);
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
            mounts: vec![[1, 3]],
            never_painted: vec![0, 7],
            record: vec![9; 4096],
            ..Default::default()
        };
        let bytes = all_bytes(&facts);
        assert_eq!(Facts::from_packed(&mut &bytes[..]), Some(facts));
        let short = &mut &bytes[..bytes.len() - 1];
        assert_eq!(Facts::from_packed(short), None);
        // The costs come out as they are used, and count as much as before.
        let group = GroupCost { clumps: 1, ..GroupCost::default() };
        let costs = Costs { groups: vec![group; 3], clumps: vec![Clump::default()], curves: Curves::of(&[[[1.0, 2.0]; STEPS]]), ..Costs::default() };
        let sent = Facts { costs: costs.to_words(), stands: vec![5, 6], ..Default::default() };
        let came = Facts::from_packed(&mut &all_bytes(&sent)[..]).expect("they are whole");
        assert_eq!(costs.bytes(), sent.costs.len() * 4);
        assert_eq!((came.costs_read.map(|c| c.to_words()), came.stands), (Some(sent.costs), sent.stands));
    }

    #[test]
    fn the_ground_is_what_the_zone_calls_so_whatever_its_shaders_are_called() {
        let shaders = ["mill_wall", "bog", "", "bog"].map(|n| if n.is_empty() { 0 } else { number_of(n) });
        let mut facts = Facts { shaders: shaders.to_vec(), ..Default::default() };
        facts.stand_on(&["bog".into(), "elsewhere".into()]);
        assert_eq!(facts.grounds, [1, 3]);
        facts.stand_on(&[]);
        assert_eq!(facts.grounds, [0; 0]);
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
        let mut clusters = [cluster(4, 9), cluster(4, NONE), cluster(5, 9)];
        for (c, material) in clusters.iter_mut().zip([40, format::BAKED, 7]) {
            c.material = material;
        }
        let kids = [kid(8), kid(9)];

        let mut page = page_with(&clusters);
        let around = Around {
            group: 4,
            kids: kids.iter().map(kid_words).collect(),
            kid_parts: vec![NONE, 21],
            ..Default::default()
        };
        let mut wears = Wears::default();
        patch(&mut page, &around, 20, &mut wears).unwrap();
        let head: &PageHeader = &cast_slice(&page[..16])[0];
        assert_eq!(head.stamp.0, [PageUse::Model as u32, 20]);
        let c: &[Cluster] = cast_slice(&page[16..64]);
        assert_eq!((c[0].source, c[0].group, c[0].triangle_count), (1, 21, 5));
        assert_eq!((c[1].source, c[1].space), (NONE, 0));
        assert_eq!((c[2].source, c[2].triangle_count), (SKIP, 0));
        // What another group on the page wears isn't its own, and the baked look is no material.
        assert_eq!(wears, [0, 1 << 8, 0, 0, 0, 0, 0, 0]);
        wear(&mut wears, 256);
        assert_eq!(wears, [u32::MAX; 8], "more than there are bits for");

        // A finer group nobody listed would never be hidden, so the page is refused.
        let fewer = Around {
            kids: around.kids[..1].to_vec(),
            ..around
        };
        assert!(patch(&mut page_with(&clusters), &fewer, NONE, &mut wears).is_err());
    }

    /// `ZONE_FILE=/path/x.wshard cargo test -p client` also tries a real one, of either form.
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
        let (zone, facts, codes) = Zone::open(Box::new(file.clone()), None).unwrap();
        // Tables from a file of their own say the same, and those of another shard are refused.
        let root = zone.hash();
        let mut whole = (*zone.links).clone();
        whole.costs = facts.costs.clone();
        let tables = whole.to_bytes(&root);
        let (again, same, _) = Zone::open(Box::new(file.clone()), Some(&tables)).unwrap();
        assert!(again.links == zone.links && all_bytes(&same) == all_bytes(&facts));
        // As a loader opens it: from its front, and the end of the tables comes last.
        let start = Start::of(&file[..front_len(&file).unwrap().unwrap()]).unwrap();
        let groups = start.groups().unwrap();
        let (links, later) = Links::begin(&tables[..], &root, groups).unwrap();
        let (mut parts, mut same, texts, ground) = Zone::begin(start, Box::new(file.clone()), links, [0.0, 1.0]).unwrap();
        parts.finish(&mut same, ground, later.end().unwrap());
        assert!(parts.links == zone.links && texts == codes && all_bytes(&same) == all_bytes(&facts));
        for group in 0..groups {
            assert!(parts.plan(&Ask::Group(group, false)).unwrap() == zone.plan(&Ask::Group(group, false)).unwrap(), "group {group}");
        }
        let start = Start::read(&file).unwrap();
        let shard = &start.shard().unwrap();
        let n = shard.tables.groups.len() as u32;
        assert!(Links::from_bytes(&tables[..], &root, n).is_some());
        assert!(Links::from_bytes(&tables[..], &[7; 32], n).is_none());
        assert!(Links::from_bytes(&tables[..tables.len() - 4], &root, n).is_none());
        // What a sky waits for hangs on the zone's top group, as far out as a sky shows. Tiles that the land wears
        // too aren't marked as the sky's.
        let clouds = facts.clouds();
        let early = (0..n).flat_map(|g| zone.links.tex(g)).filter(|t| {
            f32::from_bits(t[1]) > stream::pos::PITCH
        });
        let early: Vec<u32> = early.map(|t| t[0]).collect();
        assert!(clouds.iter().all(|b| early.contains(b)), "{clouds:?} {early:?}");
        let text = codes.iter().zip(&facts.jobs).filter(|(_, j)| j.kind == SKY);
        let text = text.map(|(c, _)| c.len()).sum::<usize>();
        println!("{} blocks of coarse sky, {text} bytes of shader", clouds.len());
        // Water of any of them can be asked how high it is drawn.
        let land = codes.iter().zip(&facts.jobs).filter(|(_, j)| j.kind != SKY);
        let heaves = land.map(|(c, j)| (gpu::hero::heave_code(c), j));
        let both = codes.iter().cloned().zip(&facts.jobs).chain(heaves);
        for (code, job) in both {
            let code = &code;
            let module = naga::front::wgsl::parse_str(code)
                .unwrap_or_else(|e| panic!("{}", e.emit_to_string(code)));
            naga::valid::Validator::new(Default::default(), naga::valid::Capabilities::all())
                .validate(&module)
                .unwrap_or_else(|e| panic!("job {}: {}", job.kind, e.emit_to_string(code)));
            assert!(wgsl::tables(code) == *code, "job {}: a table that isn't a `const`", job.kind);
        }
        let bench = &mut Bench::default();
        let (groups, tiles) = (n, shard.root.header.tile_count);
        let coarser_of = coarser_groups(&file, zone.today().is_some());
        // Every tile and every solid page is where its number says.
        if let Some(today) = zone.today() {
            use format::zone::today::Of;
            let is = |p: Option<u32>| today.piece(p.unwrap()).unwrap().of;
            let solid = pages_of_solid(&zone);
            assert!((0..tiles).all(|t| is(today.tile_piece(t)) == Of::Tile(t)));
            assert!((0..solid).all(|p| is(today.solid_piece(p)) == Of::Solid(p)));
            assert!((0..solid).all(|p| zone.solid(p + 1).is_ok()));
            println!("{tiles} tiles and {solid} solid pages, each in its place");
        }
        // What it doesn't have is refused, and ends nothing.
        for g in [groups, groups + 137, NONE] {
            let asks = [Ask::Group(g, false), Ask::Near(g, 1, false), Ask::Tiles(tiles, 1, Blocks::Astc)];
            assert!(asks.iter().all(|a| zone.answer(bench, a).is_err()), "{g}");
            assert!(zone.solid(g).is_err() && zone.map(g).is_err(), "{g}");
        }
        for g in 0..groups {
            let answer = zone.answer(bench, &Ask::Group(g, false));
            let answer = answer.unwrap_or_else(|e| panic!("group {g}: {e}"));
            assert!(answer.len() > PAGES_AT);
            let head: Vec<u32> = self::words(&answer[..PAGES_AT]);
            let coarser = &head[COARSER_AT / 4..].as_chunks::<8>().0[..head[2] as usize];
            let numbers: Vec<u32> = coarser.iter().map(|k| k[3]).collect();
            let (same, all) = coarser_of(g, &numbers);
            assert_eq!(numbers, same, "the coarser groups of {g}");
            assert!(
                all.is_none_or(|all| coarser == all),
                "what is said of the coarser groups of {g}"
            );
            let group = shard.tables.groups.get(g).unwrap();
            let pages = &shard.tables.pages;
            let near = |p: &u32| pages.get(group.first_page + p).unwrap().near_page != NONE;
            let which = (0..group.page_count as u32)
                .filter(near)
                .fold(0, |w, p| w | 1 << p);
            if which != 0 {
                let answer = zone
                    .answer(bench, &Ask::Near(g, which, false))
                    .unwrap_or_else(|e| panic!("{g}: {e}"));
                assert_eq!(
                    answer.len(),
                    PAGES_AT + which.count_ones() as usize * PAGE_SIZE
                );
            }
        }
        let record: Vec<u32> = facts.record.clone();
        let p = format::Page::parse(cast_slice(&record)).unwrap();
        assert_eq!(p.triangles.len(), shard.far.triangles().len());
        println!(
            "{groups} groups, {} jobs, {} fields",
            codes.len(),
            facts.fields.len()
        );
    }

    fn pages_of_solid(zone: &Zone) -> u32 {
        let tables = zone.solid(0).unwrap();
        match tables.len() {
            0 => 0,
            _ => Solid::trusted(&tables).unwrap().pages.len() as u32,
        }
    }

    /// The coarser groups of each group as somebody else reads them out of the file, their numbers in order. A shard
    /// says more of them than that. A zone file names none for the last groups of a model: the page hangs those from a
    /// group of the land, and `named`, what it says, only has to be one such group that reaches further.
    #[expect(clippy::type_complexity, reason = "one use")]
    fn coarser_groups(
        file: &[u8],
        is_zone_file: bool,
    ) -> Box<dyn Fn(u32, &[u32]) -> (Vec<u32>, Option<Vec<[u32; 8]>>)> {
        if !is_zone_file {
            let real = stream::real::RealZone::read(file).unwrap();
            return Box::new(move |g, _| {
                let mut all: Vec<[u32; 8]> = real.ups(g).iter().map(kid_words).collect();
                all.sort_unstable_by_key(|k| k[3]);
                (all.iter().map(|k| k[3]).collect(), Some(all))
            });
        }
        let mut words = vec![0u32; file.len().div_ceil(4)];
        cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(file);
        let zone = format::zone::ZoneFile::read(&cast_slice(&words)[..file.len()]).unwrap();
        let top = zone.models().unwrap()[0].top;
        let reaches = zone.reaches().unwrap().to_vec();
        let groups = zone.groups;
        Box::new(move |g, named| {
            // Those of other models too: placements wait for the top groups of the models they place.
            let mut numbers: Vec<u32> = groups.parents(g).iter().map(|&p| p as u32).collect();
            numbers.sort_unstable();
            if !numbers.is_empty() || g == top {
                return (numbers, None);
            }
            let &[at] = named else {
                panic!("{g} hangs from {named:?}, and not from one group");
            };
            let [own, home] = [g, at].map(|g| &groups.records[g as usize]);
            let reach = &reaches[own.model as usize];
            assert!(
                own.model != 0 && home.model == 0,
                "{g} hangs from {named:?}"
            );
            assert_eq!(
                home.flags & format::group_flags::BATCH,
                0,
                "{g} hangs from copies"
            );
            assert!(
                reach.error <= 0.75 * home.error,
                "{g} is seen from further off than {named:?}"
            );
            (vec![at], None)
        })
    }

    /// `BOTH_FORMS=/path/x.new,/path/x.wshard cargo test -p client` compares a zone file with the shard
    /// that `cook back` made of it: every answer is the same, byte for byte, also by way of another worker.
    #[test]
    fn a_zone_file_answers_as_its_shard_does() {
        let Ok(paths) = std::env::var("BOTH_FORMS") else {
            return;
        };
        let (new, old) = paths.split_once(',').unwrap();
        let [new, old] = [new, old].map(|p| std::fs::read(p).unwrap());
        check_all(&new).unwrap();
        let from_pieces = [&new, &old].map(|file| opens_from_its_front(file));
        let (new, facts, codes) = Zone::open(Box::new(new), None).unwrap();
        let start = Start::read(&old).unwrap();
        let shard = start.shard().unwrap();
        let (old, old_facts, old_codes) = Zone::open(Box::new(old), None).unwrap();
        assert!(new.today().is_some() && old.today().is_none());
        assert_ne!(new.hash(), old.hash());
        assert!(all_bytes(&facts) == all_bytes(&old_facts) && codes == old_codes);
        assert_eq!(new.links.differs_from(&old.links), None);
        let kit = Kit::from_words(new.kit_words()).unwrap();
        assert!(&kit == new.kit());
        let [mut here, mut there, mut olds] = [0; 3].map(|_| Bench::default());
        let (mut asks, t) = (Vec::new(), &shard.tables);
        for g in 0..t.groups.len() as u32 {
            asks.push(Ask::Group(g, false));
            let group = t.groups.get(g).unwrap();
            let near = |p: &u32| t.pages.get(group.first_page + p).unwrap().near_page != NONE;
            let pages = 0..group.page_count as u32;
            match pages.filter(near).fold(0, |w, p| w | 1 << p) {
                0 => {}
                which => asks.push(Ask::Near(g, which, false)),
            }
        }
        let tiles = shard.root.header.tile_count;
        asks.extend(
            (0..tiles)
                .step_by(20)
                .map(|t| Ask::Tiles(t, 20.min(tiles - t), Blocks::Astc)),
        );
        for (zone, pieces) in [&new, &old].into_iter().zip(&from_pieces) {
            for a in &asks {
                let needs = pieces.needs(zone.rows(), a).unwrap();
                zone.plan(a).unwrap().reads(|from, len| {
                    let (piece, _) = pieces.at(from, len as usize).unwrap();
                    assert!(needs.contains(&piece), "{a:?} doesn't name piece {piece}");
                });
            }
        }
        // As they come in a flight: a few at a time from all over the file. Then in its order.
        let n = asks.len();
        let mut mixed: Vec<&Ask> = (0..n).map(|i| &asks[(i * 7_919) % n]).collect();
        mixed.extend(&asks);
        for some in mixed.chunks(3) {
            let plans = some.iter().zip(0..);
            let plans = plans.map(|(a, i)| ([5, i], new.plan(a).unwrap()));
            let read = &mut |at: u64, out: &mut [u8]| new.read(at, out);
            let job = plan::Job::new(9, plans.collect(), read).unwrap();
            let job = plan::Job::from_words(&job.to_words(), job.bytes.clone()).unwrap();
            let mut made = Vec::new();
            job.make(&mut there, &kit, |_, m| made.push(m.unwrap()));
            for (ask, made) in some.iter().zip(&made) {
                let wanted = old.answer(&mut olds, ask).unwrap();
                assert!(cast_slice::<u32, u8>(made) == wanted, "{ask:?}");
            }
        }
        // Whatever a wrong number does to a job, no loader dies of it.
        let mut luck = 0x9e37_79b9u32;
        let mut dice = |n: usize| {
            luck ^= luck << 13;
            luck ^= luck >> 17;
            luck ^= luck << 5;
            luck as usize % n
        };
        let mut refused = 0;
        for _ in 0..3_000 {
            let plans = vec![([5, 0], new.plan(mixed[dice(n)]).unwrap())];
            let read = &mut |at: u64, out: &mut [u8]| new.read(at, out);
            let job = plan::Job::new(9, plans, read).unwrap();
            let (mut words, mut kit_words) = (job.to_words(), new.kit_words().to_vec());
            let list = match dice(4) {
                0 => &mut kit_words,
                _ => &mut words,
            };
            let at = dice(list.len());
            list[at] = match dice(4) {
                0 => list[at].wrapping_add(1),
                1 => list[at] ^ 1 << dice(32),
                2 => u32::MAX,
                _ => dice(1 << 31) as u32,
            };
            let (job, kit) = (
                plan::Job::from_words(&words, job.bytes),
                Kit::from_words(&kit_words),
            );
            match job.zip(kit) {
                Some((job, kit)) => {
                    let bench = &mut Bench::default();
                    job.make(bench, &kit, |_, m| refused += m.is_err() as u32);
                }
                None => refused += 1,
            }
        }
        println!("{refused} of 3000 changed jobs were refused");
        for a in asks.iter().step_by(17) {
            let [made, wanted] = [new.answer(&mut here, a), old.answer(&mut olds, a)];
            assert!(made == wanted, "{a:?}");
        }
        let solids = match shard.root.find(tag::SOLD, 0) {
            Some(_) => Solid::trusted(shard.solid).unwrap().pages.len() as u32,
            None => 0,
        };
        for page in 0..=solids {
            assert!(new.solid(page) == old.solid(page), "solid page {page}");
        }
        println!("{n} questions, {tiles} tiles, {solids} solid pages");
    }

    /// Opens a file as a loader does, that has only its front: also as it lies on disk later.
    fn opens_from_its_front(file: &[u8]) -> Pieces {
        let start = |n: usize| front_len(&file[..n]).unwrap();
        let len = start(20_000).unwrap();
        assert!(start(12).is_none() && len < file.len());
        let front = &file[..len];
        assert!(Start::of(&front[..len - 1]).is_err());
        let whole = Start::read(&file.to_vec()).unwrap();
        let pieces = Pieces::of(&whole).unwrap();
        let stored = cut(front);
        // What a loader asks for of a zone file is just that.
        if let Some(w) = way(&file[..20_000]).unwrap() {
            assert_eq!(w.end, len);
            assert!([&file[..w.hole.start], &file[w.hole.end..w.end]].concat() == stored);
        }
        for s in [Start::of(front), Start::of_cut(&stored)] {
            let s = s.unwrap();
            assert!((s.hash, s.size) == (whole.hash, whole.size));
            match (&s.today, &whole.today) {
                // A loader does without the long table of pages.
                (Some(less), Some(all)) => {
                    assert!(!less.is_paged() && s.bytes().len() < whole.bytes().len());
                    for page in 0..=all.page_count() {
                        let long = all.entry(page);
                        let long = long.map(|e| PageEntry { sphere: [0.0; 4], error: 0.0, segment: 0, ..e });
                        let [short, long] = [less.entry(page), long].map(|e| e.map(|e| bytemuck::bytes_of(&e).to_vec()));
                        assert!(short == long, "page {page}");
                    }
                }
                _ => assert_eq!(s.bytes().len(), whole.bytes().len()),
            }
            assert!(Pieces::of(&s).unwrap() == pieces);
        }
        // Nothing lies on disk twice, and nothing is left out but the room between two packs.
        let place = |p: &crate::order::Piece| (p.at, p.at + p.len as u64);
        let mut places: Vec<(u64, u64)> = pieces.list.iter().map(place).collect();
        places.sort_unstable();
        let ends = places.iter().map(|p| p.1);
        // A shard's chunks begin at whole blocks of 4 KB.
        let room = if whole.today.is_some() { 16 } else { 4_096 };
        for (end, next) in ends.zip(places[1..].iter().map(|p| p.0).chain([file.len() as u64])) {
            // The coarse packs lie in the middle of the front, and the rest of it comes behind them.
            let end = if end < len as u64 && next >= len as u64 {
                len as u64
            } else {
                end
            };
            assert!(
                (end..end + room).contains(&next),
                "between {end} and {next}"
            );
        }
        let of_pieces: u64 = pieces.list.iter().map(|p| p.len as u64).sum();
        assert!(stored.len() as u64 + of_pieces <= file.len() as u64);
        let longest = pieces.list.iter().map(|p| p.len).max();
        let first = pieces.list.iter().filter(|p| p.first).count();
        println!(
            "front {len}, on disk {}, {} pieces, {first} first, longest {longest:?}",
            stored.len(),
            pieces.list.len()
        );
        pieces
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
        note_ball(&mut page, &[[0.0; 4], model.sphere]);
        // Turned any way, the first reaches 5 m from where it stands, the second 10 m.
        let ball = [10, 11, 12, 13].map(|i| f32::from_bits(page[i]));
        assert_eq!(ball, [2.5, 10.0, 0.0, 27.5]);
    }
}
