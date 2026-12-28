//! Turns a cooked `.wshard` into what the brain reads: one record per group.
//!
//! Three things in the file have no direct place in the brain's world, and are mapped here:
//! - **Pieces that vanish** have no coarser group, so no group would ever mention them.
//!   Each is hung from the smallest coarser group that encloses it.
//! - **Models** (one shape, many placements) become groups that reach over every placement.
//!   Their weight then means "how much of this may be used"; each placement takes the
//!   smaller of that and its own weight by distance.
//! - **Textures** load in blocks of up to 16 tiles in a row. How near a mip must be loaded
//!   comes from how tightly the texture is wrapped round the shape. Shaders may scale that,
//!   and the file doesn't say by how much, so it is a guess; a wrong one only blurs.
//! - **The picture of the ground** is worn by no material, only by land seen from afar. Its
//!   mips hang from the zone's top group, each as far as its band of distances reaches.
//! - **The textures of plants** in a field are worn by no group either. They hang from the zone's
//!   top group too, as far as the field's last plant stands. So do **the textures of skies**, and
//!   **the pictures that are always whole**: all of one comes while the camera is near its zone.
//! - **Pictures that are read by place** (`shard.placed`) are worn in blocks of 16 tiles, the same blocks for all groups:
//!   a group lists those in whose places its own clusters lie, as far as the group itself reaches, for shaders ask for the
//!   full size at any distance. What a model wears its batches list, each for where it stands.
//! - **Batches** of placements wait for the top group of every model they place.

use crate::meta::{BAND, COPIES, ChildRef, MAX_KIDS, MAX_PAGES, MAX_PARENTS, MAX_TEX, MODEL, PICTURE, Record, SKY, TexRef, WHOLE, ZoneInfo};
use std::collections::BTreeMap;
use crate::pos::{Box3, PITCH};
use format::field::{Fields, WIDEST};
use format::codec::Decoder;
use format::zone::texture_form::WHOLE8;
use format::{BAKED, GROUND_BANDS, GROUND_MIPS, NEVER, NONE, Page, Segment, Shard, cluster_flags, group_flags, lod, material_flags, page_kind};

type Sphere = [f32; 4];

pub struct RealZone {
    pub info: ZoneInfo,
    pub ground: f32,
    pub pages: u32,
    /// By group number.
    kids: Vec<Vec<ChildRef>>,
    ups: Vec<Vec<ChildRef>>,
    tex: Vec<Vec<TexRef>>,
    /// Tiles in the file, and texture blocks that no group had room to list.
    pub tiles: u32,
    pub unlisted: u32,
    pub parents: Vec<Vec<u32>>,
    pub group_pages: Vec<u8>,
    /// The first tile of each mip of the zone's picture of its ground, sharpest first. Ask
    /// [`crate::Brain::tile_block`] which are loaded, and [`crate::Brain::picture`] how much shows.
    pub picture: Option<[u32; 3]>,
    /// A field and the first tile of a block that must be loaded before its plants may show,
    /// for each such block. [`crate::Brain::tile_block`] says which are.
    pub field_blocks: Vec<[u32; 2]>,
    /// Pieces that were hung from a group the file doesn't tie them to.
    pub hung: u32,
}

pub(crate) fn sphere_box(s: Sphere) -> Box3 {
    std::array::from_fn(|k| if k < 3 { s[k] - s[3] } else { s[k - 3] + s[3] })
}

fn inside(a: &Box3, b: &Box3) -> bool {
    (0..3).all(|k| a[k] >= b[k] && a[k + 3] <= b[k + 3])
}

fn join(a: &mut Box3, b: &Box3) {
    for k in 0..3 {
        a[k] = a[k].min(b[k]);
        a[k + 3] = a[k + 3].max(b[k + 3]);
    }
}

pub fn half_to_f32(h: u16) -> f32 {
    let (e, m) = (i32::from(h >> 10 & 31), f32::from(h & 1023));
    let v = if e == 0 { m / 1024.0 * 2f32.powi(-14) } else { (1.0 + m / 1024.0) * 2f32.powi(e - 15) };
    if h >> 15 == 1 { -v } else { v }
}

/// A group, as far as its links go.
#[derive(Clone, Debug)]
struct Piece {
    bx: Box3,
    error: f32,
    parents: Vec<u32>,
    model: usize,
    batch: bool,
    pages: usize,
}

/// Where a model stands, how big, and the largest error of the batches placing it.
#[derive(Clone, Copy, Debug)]
struct Use {
    bx: Box3,
    scale: f32,
    /// The size of the smallest.
    least: f32,
    error: f32,
}

const NOTHING: Box3 = [f32::MAX, f32::MAX, f32::MAX, f32::MIN, f32::MIN, f32::MIN];

/// The metres from which a metre of error is seen, at the least detail that [`needed`] is exact for:
/// 27 pixels wrong on the large canvas, as on the ladder in `load.rs`. Coarser than that, a few groups
/// wait for a coarser one that isn't wanted yet, and the picture stays coarser there.
const LEAST_REACH: f32 = 63.0;

/// How far each side of `b` lies outside `a`, and the distance from `a` to the farthest corner of `b`.
fn over(a: &Box3, b: &Box3) -> ([f32; 6], f32) {
    let o: [f32; 6] = std::array::from_fn(|k| if k < 3 { a[k] - b[k] } else { b[k] - a[k] }.max(0.0));
    let far = (0..3).map(|k| o[k].max(o[k + 3]).powi(2)).sum::<f32>().sqrt();
    (o, far)
}

/// The box that says when a group is needed: round its own shape, and only as much wider as its
/// finer groups need. A coarser group must be there, and done sliding, before a finer one starts. But
/// it also reaches further, so a finer group may stick out by nearly the difference. Boxes round
/// all that is finer would load up to twice as much. `own` is empty for what keeps its box: copies,
/// and the zone's last group.
fn needed(p: &mut [Piece], kids: &[Vec<u32>], own: &[Box3]) {
    for (g, own) in p.iter_mut().zip(own).filter(|(_, own)| own[0] <= own[3]) {
        g.bx = std::array::from_fn(|k| if k < 3 { own[k].max(g.bx[k]) } else { own[k].min(g.bx[k]) });
    }
    let mut order: Vec<usize> = (0..p.len()).collect();
    order.sort_by(|&a, &b| p[a].error.total_cmp(&p[b].error));
    for i in order {
        let mut bx = p[i].bx;
        for k in kids[i].iter().map(|&k| &p[k as usize]) {
            // The tables round every box to 1/32 m.
            let may = ((p[i].error * BAND - k.error) * LEAST_REACH - 0.125).max(0.0);
            let (out, far) = over(&bx, &k.bx);
            if far > may {
                let part = 1.0 - may / far;
                bx = std::array::from_fn(|k| if k < 3 { bx[k] - out[k] * part } else { bx[k] + out[k] * part });
            }
        }
        p[i].bx = bx;
    }
}

/// Ties every group to coarser ones, and checks the promises the brain relies on. Returns
/// each group's finer groups, and how many pieces had to be hung somewhere.
fn link(p: &mut [Piece], top: usize, uses: &[Option<Use>]) -> Result<(Vec<Vec<u32>>, u32), String> {
    let n = p.len();
    let unused = |g: &Piece| g.model > 0 && uses[g.model].is_none();
    // A model's top group must reach further than its batches, and than its own detail, which
    // can be wanted from further off than a batch of small error.
    let mut reach = vec![0.0f32; uses.len()];
    for g in p.iter().filter(|g| g.model > 0) {
        let Some(u) = uses[g.model] else { continue };
        let own = if g.error == NEVER { 0.0 } else { g.error * u.scale };
        reach[g.model] = reach[g.model].max(own).max(u.error);
    }
    for g in p.iter_mut().filter(|g| g.model > 0) {
        let Some(u) = uses[g.model] else { continue };
        // Any part of the model can be as near as the nearest placement.
        g.bx = u.bx;
        g.error = if g.error == NEVER { reach[g.model] * 1.01 / BAND } else { g.error * u.scale };
    }
    let mut kids: Vec<Vec<u32>> = vec![Vec::new(); n];
    for (i, g) in p.iter().enumerate() {
        for &q in &g.parents {
            kids.get_mut(q as usize).ok_or("a coarser group that isn't there")?.push(i as u32);
        }
    }
    // Homes are found by the boxes round all that is finer: a home must cover what hangs there.
    let mut order: Vec<usize> = (0..n).collect();
    order.sort_by(|&a, &b| p[a].error.total_cmp(&p[b].error));
    let mut hull: Vec<Box3> = p.iter().map(|g| g.bx).collect();
    for i in order {
        for &k in &kids[i] {
            let k = hull[k as usize];
            join(&mut hull[i], &k);
        }
    }
    // By error: a large zone has thousands of groups without a home, and going through all others for each took a second.
    let mut homes: Vec<usize> = (0..n).filter(|&q| p[q].model == 0 && !p[q].batch).collect();
    homes.sort_by(|&a, &b| p[a].error.total_cmp(&p[b].error));
    let mut hung = 0;
    for i in 0..n {
        if i == top || !p[i].parents.is_empty() || unused(&p[i]) {
            continue;
        }
        let coarser = homes.partition_point(|&q| p[q].error * BAND < p[i].error);
        let fits = |q: usize| q != i && kids[q].len() < MAX_KIDS && inside(&hull[i], &hull[q]);
        // The smallest error that will do: it then isn't looked at until it's close.
        let home = homes[coarser..].iter().copied().find(|&q| fits(q));
        let home = home.ok_or_else(|| format!("group {i} vanishes at a distance, and no coarser group has room for it"))?;
        p[i].parents.push(home as u32);
        kids[home].push(i as u32);
        hung += 1;
    }
    for (i, g) in p.iter().enumerate() {
        for (what, have, most) in
            [("finer groups", kids[i].len(), MAX_KIDS), ("coarser groups", g.parents.len(), MAX_PARENTS), ("pages", g.pages, MAX_PAGES)]
        {
            if have > most {
                return Err(format!("group {i} has {have} {what}; {most} is the most"));
            }
        }
        for &k in &kids[i] {
            let k = &p[k as usize];
            if k.error > g.error * BAND {
                return Err(format!("a group with error {} is finer than group {i}, with error {}", k.error, g.error));
            }
        }
    }
    Ok((kids, hung))
}

/// Records must start on a 4-byte boundary. Nearly always they do; if not, this copies them.
fn aligned<'a>(bytes: &'a [u8], copy: &'a mut Vec<u32>) -> &'a [u8] {
    if bytes.as_ptr().addr().is_multiple_of(align_of::<u32>()) {
        return bytes;
    }
    copy.resize(bytes.len().div_ceil(4), 0);
    let copy = &mut bytemuck::cast_slice_mut::<u32, u8>(copy)[..bytes.len()];
    copy.copy_from_slice(bytes);
    copy
}

/// All that the links need from inside the pages. It is small: a file with the finished tables
/// beside the zone's saves unpacking anything.
struct Inside {
    /// By model: where it stands, how big at most, and the largest error of its batches.
    uses: Vec<Option<Use>>,
    /// By group: clusters that it takes the place of.
    coarser: Vec<u32>,
    /// By group: the finer groups that take the place of its clusters, and `NONE` if some cluster
    /// has no finer version.
    finer: Vec<Vec<u32>>,
    /// By group: the texture blocks that its own clusters wear.
    wears: Vec<Blocks>,
    /// By group: the box round its own clusters, wherever they slide to. Empty for batches.
    own: Vec<Box3>,
    places: Vec<Places>,
    /// By model, for each of `places`: metres from which a copy of size 1 still wears it, or 0.
    models: BTreeMap<usize, Vec<f32>>,
    /// Every batch with a model that it places, and the largest size of its copies.
    placed: Vec<(usize, usize, f32)>,
}

/// Which tiles of a picture are read where: for each cell of a grid those whose box, grown by the reach, touches it.
struct Places {
    texture: u32,
    reach: f32,
    first_tile: u32,
    boxes: Vec<format::TileBox>,
    cells: BTreeMap<[i16; 3], Vec<u32>>,
    /// Those that would be in too many cells.
    wide: Vec<u32>,
}

impl Places {
    const CELL: f32 = 32.0;
    const MOST_CELLS: i32 = 64;

    fn all(shard: &Shard<'_>) -> Vec<Self> {
        let one = |p: &format::Placed| {
            // The file was checked: it has the texture, and a box for each tile.
            let m = shard.texture_mips[shard.textures[p.texture as usize].first_mip as usize];
            let n = usize::from(m.tiles_x) * usize::from(m.tiles_y);
            let boxes = shard.tile_boxes[p.first_box as usize..][..n].to_vec();
            let mut all = Self { texture: p.texture, reach: p.reach, first_tile: m.first_tile, boxes, cells: BTreeMap::new(), wide: Vec::new() };
            for (b, i) in all.boxes.iter().zip(0..).filter(|(b, _)| b.low[0] <= b.high[0]) {
                let low = Self::cell(b.low.map(|v| f32::from(v) - p.reach));
                let high = Self::cell(b.high.map(|v| f32::from(v) + p.reach));
                let cells: i32 = (0..3).map(|k| i32::from(high[k]) - i32::from(low[k]) + 1).fold(1, i32::saturating_mul);
                if cells > Self::MOST_CELLS {
                    all.wide.push(i);
                    continue;
                }
                for x in low[0]..=high[0] {
                    for y in low[1]..=high[1] {
                        (low[2]..=high[2]).for_each(|z| all.cells.entry([x, y, z]).or_default().push(i));
                    }
                }
            }
            all
        };
        shard.placed.iter().map(one).collect()
    }
    fn cell(at: [f32; 3]) -> [i16; 3] {
        at.map(|v| (v / Self::CELL).floor() as i16)
    }
    /// The tiles that a shape in this ball may read, by the block that holds them (its first tile and how many it has), some
    /// of them more than once. The blocks are the same for everyone, since the pool knows one by its first tile.
    fn of_ball(&self, center: [f32; 3], radius: f32, mut take: impl FnMut(u32, u32)) {
        let far = (radius + self.reach) * (radius + self.reach);
        let mut look = |list: &[u32]| {
            for &i in list.iter().filter(|&&i| self.boxes[i as usize].away2(center).is_some_and(|d| d <= far)) {
                let from = i - i % MAX_PAGES as u32;
                take(self.first_tile + from, (self.boxes.len() as u32 - from).min(MAX_PAGES as u32));
            }
        };
        look(&self.wide);
        let (low, high) = (Self::cell(center.map(|v| v - radius)), Self::cell(center.map(|v| v + radius)));
        for x in low[0]..=high[0] {
            for y in low[1]..=high[1] {
                for (_, list) in self.cells.range([x, y, low[2]]..=[x, y, high[2]]) {
                    look(list);
                }
            }
        }
    }
}

/// Unpacks a whole file's pages, one segment after another.
pub fn each_segment(shard: &Shard<'_>, mut take: impl FnMut(&Segment, &[u8]) -> Result<(), String>) -> Result<(), String> {
    let odd = |e: format::Error| format!("{e:?}");
    let (mut decoder, mut room) = (Decoder::new(), Vec::<u32>::new());
    for s in shard.tables.segments.iter() {
        let len = s.raw as usize;
        room.resize(room.len().max(len.div_ceil(4)), 0);
        let raw = &mut bytemuck::cast_slice_mut::<u32, u8>(&mut room)[..len];
        decoder.decode(s, shard.segment_bytes(s).map_err(odd)?, raw).map_err(odd)?;
        take(s, raw)?;
    }
    Ok(())
}

/// A [`RealZone`] in the making. It takes the pages one segment at a time and in their order, so that
/// a zone never lies in memory as a whole: in WebAssembly that room would never be given back.
pub struct Making {
    pieces: Vec<Piece>,
    inside: Inside,
}

impl Making {
    pub fn new(shard: &Shard<'_>) -> Self {
        let t = &shard.tables;
        let piece = |g: &format::Group| Piece {
            bx: sphere_box(g.sphere),
            error: g.error,
            parents: t.parents(g).to_vec(),
            model: usize::from(g.model),
            batch: g.flags & group_flags::BATCH != 0,
            pages: usize::from(g.page_count),
        };
        let pieces: Vec<Piece> = t.groups.iter().map(piece).collect();
        let inside = Inside {
            uses: vec![None; t.models.len()],
            coarser: vec![0; pieces.len()],
            finer: vec![Vec::new(); pieces.len()],
            wears: vec![Blocks::new(); pieces.len()],
            own: vec![NOTHING; pieces.len()],
            places: Places::all(shard),
            models: BTreeMap::new(),
            placed: Vec::new(),
        };
        Self { pieces, inside }
    }

    /// `raw`: the unpacked pages of the next segment. Batches get the top groups of the models they
    /// place as coarser groups.
    pub fn add(&mut self, shard: &Shard<'_>, s: &Segment, raw: &[u8]) -> Result<(), String> {
        let odd = |e: format::Error| format!("{e:?}");
        let (pages, rest) = raw.as_chunks::<{ format::PAGE_SIZE }>();
        if !rest.is_empty() {
            return Err("a segment that isn't whole pages".into());
        }
        for (page, number) in pages.iter().zip(s.first_page..) {
            let e = shard.tables.pages.get(number).ok_or("a page that isn't there")?;
            match e.kind {
                page_kind::GEOMETRY => self.inside.geometry(shard, &Page::parse(page).map_err(odd)?, &self.pieces)?,
                page_kind::INSTANCES => self.inside.batch(shard, page, e.first_group as usize, &mut self.pieces)?,
                _ => {}
            }
        }
        Ok(())
    }

    /// Once all segments of pages were added.
    pub fn end(self, shard: &Shard<'_>) -> Result<RealZone, String> {
        RealZone::finish(shard, self)
    }
}

impl Inside {
    fn batch(&mut self, shard: &Shard<'_>, page: &[u8], batch: usize, pieces: &mut [Piece]) -> Result<(), String> {
        let (runs, placed) = Page::parse_instances(page).map_err(|e| format!("{e:?}"))?;
        for r in runs {
            let m = usize::from(r.model);
            let model = shard.tables.models.get(m).filter(|_| m > 0).ok_or("a batch places a model that isn't there")?;
            let run = placed.get(usize::from(r.first)..usize::from(r.first) + usize::from(r.count)).ok_or("placements out of range")?;
            let sizes = run.iter().map(|i| i.scale.map(|s| half_to_f32(s).abs()).into_iter().fold(0.0, f32::max));
            let (big, small) = sizes.fold((0.0f32, f32::MAX), |(big, small), s| (big.max(s), small.min(s)));
            let at = pieces.get_mut(batch).ok_or("a batch without a group")?;
            let u = self.uses[m].get_or_insert(Use { bx: at.bx, scale: 0.0, least: f32::MAX, error: 0.0 });
            join(&mut u.bx, &at.bx);
            u.scale = u.scale.max(big);
            u.least = u.least.min(small);
            u.error = u.error.max(at.error);
            if !self.places.is_empty() {
                self.placed.push((batch, m, big));
            }
            // Without a top group the model vanishes far off, so there's nothing to wait for.
            if model.top != NONE && !at.parents.contains(&model.top) {
                at.parents.push(model.top);
            }
        }
        Ok(())
    }

    fn geometry(&mut self, shard: &Shard<'_>, p: &Page<'_>, pieces: &[Piece]) -> Result<(), String> {
        for c in p.clusters {
            let finer = self.finer.get_mut(c.group as usize).ok_or("a cluster of a group that isn't there")?;
            if !finer.contains(&c.source) {
                finer.push(c.source);
            }
            // The ball round a cluster holds at every weight.
            join(&mut self.own[c.group as usize], &sphere_box([c.center[0], c.center[1], c.center[2], c.radius]));
            if c.source != NONE {
                *self.coarser.get_mut(c.source as usize).ok_or("a cluster made from a group that isn't there")? += 1;
            }
            if c.material == BAKED {
                continue;
            }
            let Some(m) = shard.materials.get(usize::from(c.material)) else { continue };
            let worn = self.wears.get_mut(c.group as usize).ok_or("a cluster of a group that isn't there")?;
            let [metres, units] = wrapping(p, c);
            let wrapped = c.flags & cluster_flags::HAS_UV != 0 && units > 0.0 && metres > 0.0;
            for &t in m.textures.iter().filter(|&&t| t != NONE) {
                if let Some(i) = self.places.iter().position(|p| p.texture == t) {
                    // The shader asks for its full size however far away.
                    let g = &pieces[c.group as usize];
                    let seen = (g.error * lod::K_OVER_LIMIT).min(f32::MAX);
                    if g.model > 0 {
                        let worn = self.models.entry(g.model).or_insert_with(|| vec![0.0; self.places.len()]);
                        worn[i] = worn[i].max(seen);
                    } else {
                        self.places[i].of_ball(c.center, c.radius, |block, tiles| {
                            worn.insert(block, (tiles, seen));
                        });
                    }
                    continue;
                }
                let Some(t) = shard.textures.get(t as usize).filter(|t| t.form != WHOLE8) else { continue };
                let size = f32::from(t.width.max(t.height));
                let texels = if wrapped {
                    (units / metres * f64::from(t.width) * f64::from(t.height)).sqrt() as f32 / STRETCH
                } else if t.flags & 2 != 0 {
                    PLAIN_TEXELS
                } else {
                    size / 500.0 // laid once over the whole zone
                };
                add_mips(worn, shard, t, texels.max(1.0e-3));
            }
        }
        Ok(())
    }
}

impl RealZone {
    /// Reads and checks a file. Allocates; the game does this work in the loading worker.
    /// A file that starts on a 4-byte boundary isn't copied.
    pub fn read(file: &[u8]) -> Result<Self, String> {
        let mut copy = Vec::new();
        let shard = Shard::parse(aligned(file, &mut copy)).map_err(|e| format!("{e:?}"))?;
        Self::build(&shard)
    }

    fn build(shard: &Shard<'_>) -> Result<Self, String> {
        let mut making = Making::new(shard);
        each_segment(shard, |s, raw| making.add(shard, s, raw))?;
        making.end(shard)
    }

    fn finish(shard: &Shard<'_>, Making { mut pieces, inside }: Making) -> Result<Self, String> {
        let t = &shard.tables;
        let h = shard.root.header;
        let groups: Vec<_> = t.groups.iter().collect();
        let top = t.models.first().map_or(NONE, |m| m.top);
        if top == NONE {
            return Err("the zone has no top group".into());
        }
        let Inside { uses, coarser, finer, mut wears, mut own, places, models, placed } = inside;
        copies_wear(&places, &models, &placed, &pieces, &mut wears);
        let (kids, hung) = link(&mut pieces, top as usize, &uses)?;
        // The top group holds the ground picture, plants and skies of the whole zone.
        own.iter_mut().enumerate().filter(|(i, _)| *i == top as usize || pieces[*i].model > 0).for_each(|(_, b)| *b = NOTHING);
        needed(&mut pieces, &kids, &own);
        let (mut tex, mut unlisted) = spread(&pieces, wears);
        let mut picture = None;
        if let Some(g) = shard.ground {
            let first = shard.textures.get(g.texture as usize).ok_or("a ground picture without its texture")?.first_mip as usize;
            let mips = shard.texture_mips.get(first..first + GROUND_MIPS.len()).ok_or("a ground picture without its mips")?;
            let blocks = std::array::from_fn(|i| (mips[i].first_tile, u32::from(mips[i].tiles_x) * u32::from(mips[i].tiles_y)));
            unlisted += hang_picture(&mut tex[top as usize], blocks);
            picture = Some(blocks.map(|b| b.0));
        }
        let (blocks, field_blocks) = plants_wear(shard)?;
        unlisted += hang(&mut tex[top as usize], blocks);
        unlisted += hang(&mut tex[top as usize], skies_wear(shard));
        unlisted += hang(&mut tex[top as usize], far_looks_wear(shard));
        // Nearer than this error can be seen, finer groups stand in for all of a group. Of a model's
        // copies the smallest counts, whose finer parts come in nearest.
        let bare = |i: usize| {
            let errors = finer[i].iter().map(|&k| {
                let Some(k) = pieces.get(k as usize) else { return 0.0 };
                k.error * uses[k.model].map_or(1.0, |u| u.least / u.scale.max(1.0e-6))
            });
            errors.reduce(f32::min).unwrap_or(0.0)
        };
        for (i, (list, g)) in tex.iter_mut().zip(&groups).enumerate() {
            let has = |k: &u32| t.pages.get(g.first_page + k).is_some_and(|p| p.near_page != NONE);
            let which = (0..u32::from(g.page_count).min(16)).filter(has).fold(0u16, |all, k| all | 1 << k);
            if which != 0 {
                list.push(TexRef::near(i as u32, which, bare(i)));
            }
        }
        let describe = |i: u32| {
            let g = groups[i as usize];
            // The list holds clusters, however full they are, so count each as a full one.
            let coarse = (coarser[i as usize] * 255).div_ceil(u32::from(g.cluster_count).max(1)).min(255) as u8;
            ChildRef {
                bounds: ChildRef::pack_bounds(&pieces[i as usize].bx),
                group: i,
                first_page: g.first_page,
                error: pieces[i as usize].error,
                tris: (u32::from(g.cluster_count) * CLUSTER_TRIS).min(65_535) as u16,
                pages: g.page_count as u8,
                parents: if i == top { 1 } else { pieces[i as usize].parents.len() as u8 },
                coarse,
                space: 0,
                shader: 255,
                tier: g.tier | if g.model > 0 { MODEL | COPIES } else if g.flags & group_flags::BATCH != 0 { COPIES } else { 0 },
            }
        };
        let lists = kids.iter().map(|l| l.iter().map(|&k| describe(k)).collect()).collect();
        let ups = pieces.iter().map(|p| p.parents.iter().map(|&u| describe(u)).collect()).collect();
        let info = ZoneInfo {
            bounds: std::array::from_fn(|k| if k < 3 { h.bounds_min[k] } else { h.bounds_max[k - 3] }),
            top: describe(top),
            far_pages: 0,
            shader_groups: shard.shader_groups.len() as u8,
        };
        Ok(Self {
            info,
            ground: h.ground,
            pages: h.page_count,
            kids: lists,
            ups,
            tex,
            tiles: h.tile_count,
            unlisted,
            picture,
            field_blocks,
            parents: pieces.into_iter().map(|p| p.parents).collect(),
            group_pages: groups.iter().map(|g| g.page_count as u8).collect(),
            hung,
        })
    }

    /// Finer groups, in the order of the bits in [`crate::DrawEntry::hidden`].
    pub fn kids(&self, group: u32) -> &[ChildRef] {
        &self.kids[group as usize]
    }
    /// For each step: how many groups, their triangles counted as full clusters, and the least
    /// and most error of what they replace.
    pub fn steps(&self) -> [(u32, u32, f32, f32); 12] {
        let mut out = [(0, 0, f32::MAX, 0.0f32); 12];
        let mut seen = vec![false; self.kids.len()];
        for k in self.kids.iter().flatten() {
            if !std::mem::replace(&mut seen[k.group as usize], true) {
                let s = &mut out[usize::from((k.tier & !(MODEL | COPIES)).min(11))];
                *s = (s.0 + 1, s.1 + u32::from(k.tris), s.2.min(k.error), s.3.max(k.error));
            }
        }
        out
    }
    pub fn tex(&self, group: u32) -> &[TexRef] {
        &self.tex[group as usize]
    }
    /// Its coarser groups, as [`crate::Brain::arrived_with`] takes them.
    pub fn ups(&self, group: u32) -> &[ChildRef] {
        &self.ups[group as usize]
    }
    pub fn record(&self, group: u32) -> Record<'_> {
        Record { kids: self.kids(group), tex: self.tex(group) }
    }
}

/// Pixels in one radian: the reach rule's metres per metre, times its 1.7 pixels.
const PIXELS: f32 = lod::K_OVER_LIMIT * 1.7;
/// Shaders are taken to stretch a texture by up to this much more than its points say.
const STRETCH: f32 = 2.0;
/// Texels per metre of a repeating texture on points without coordinates.
const PLAIN_TEXELS: f32 = 100.0;

/// Texture blocks by first tile: how many tiles, and from how far they can be seen.
type Blocks = BTreeMap<u32, (u32, f32)>;

/// Twice the area of a cluster's triangles, in square metres and in units of texture coordinates.
fn wrapping(p: &Page<'_>, c: &format::Cluster) -> [f64; 2] {
    let (mut metres, mut units) = (0.0f64, 0.0f64);
    let points = p.points.get(usize::from(c.first_point)..).unwrap_or(&[]);
    let tris = p.triangles.get(usize::from(c.first_triangle)..).unwrap_or(&[]);
    for t in tris.iter().take(usize::from(c.triangle_count)) {
        let Some([a, b, d]) = corners(points, t) else { continue };
        let grid = 2f64.powi(-i32::from(c.grid_log2));
        let side = |q: &format::Point| std::array::from_fn::<f64, 3, _>(|k| (f64::from(q.pos()[k]) - f64::from(a.pos()[k])) * grid);
        let (u, v) = (side(b), side(d));
        let cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        metres += cross.iter().map(|x| x * x).sum::<f64>().sqrt();
        let flat = |q: &format::Point| std::array::from_fn::<f64, 2, _>(|k| {
            (f64::from(q.uv()[k]) - f64::from(a.uv()[k])) * 2f64.powi(-i32::from(c.uv_log2[k]))
        });
        let (u, v) = (flat(b), flat(d));
        units += (u[0] * v[1] - u[1] * v[0]).abs();
    }
    [metres, units]
}

/// Texels on a texture's longer side that are enough to draw a plant: its outline is there,
/// if a little soft.
const PLANT_TEXELS: u16 = 256;

/// Texels on the longer side of a sky's texture that are always there, so that no sky ever shows
/// without its clouds. Those are there in the 3 x 3 cells round the camera, and the sharper ones near
/// their own cell.
const SKY_TEXELS: u16 = 256;
const SKY_WITHIN: [f32; 2] = [1.5 * PITCH, 0.5 * PITCH + 300.0];

/// How far a look that keeps its picture is worn, in metres: `FAR_LOOK_ENDS.y` in shade.wgsl.
const FAR_LOOK_END: f32 = 1100.0;

/// The texture blocks that far shapes wear, which have no material of their own: `material_flags::KEEPS`.
fn far_looks_wear(shard: &Shard<'_>) -> Vec<TexRef> {
    let mut worn = Blocks::new();
    for look in material_flags::KEEPS {
        let Some(m) = shard.materials.iter().find(|m| m.flags & look != 0) else { continue };
        for (&t, &turns) in m.textures.iter().zip(&m.turns) {
            let Some(t) = shard.textures.get(t as usize).filter(|t| turns != 0 && t.form != WHOLE8) else { continue };
            add_mips(&mut worn, shard, t, f32::from(t.width.max(t.height)) * half_to_f32(turns) / STRETCH);
        }
    }
    let mut list: Vec<_> = worn.into_iter().map(|(block, (tiles, reach))| TexRef { block, reach: reach.min(FAR_LOOK_END), tiles }).collect();
    list.sort_by(|a, b| b.reach.total_cmp(&a.reach));
    list
}

/// The texture blocks that the zone's skies wear.
fn skies_wear(shard: &Shard<'_>) -> Vec<TexRef> {
    let mut list = Vec::new();
    let skies = shard.spaces.iter().filter_map(|s| shard.materials.get(s.sky_material as usize));
    // Pictures that are always whole come as the sharper ones do, whoever wears them.
    let whole = shard.textures.iter().filter(|t| t.form == WHOLE8);
    let skies = skies.flat_map(|m| m.textures).filter_map(|t| shard.textures.get(t as usize));
    for t in skies.filter(|t| t.form != WHOLE8).chain(whole) {
        for k in 0..u32::from(t.mips) {
            let Some(m) = shard.texture_mips.get((t.first_mip + k) as usize) else { continue };
            let reach = SKY_WITHIN[usize::from(t.form == WHOLE8 || m.width.max(m.height) > SKY_TEXELS)];
            let n = u32::from(m.tiles_x) * u32::from(m.tiles_y);
            for first in (0..n).step_by(MAX_PAGES) {
                list.push(TexRef { block: m.first_tile + first, reach, tiles: (n - first).min(MAX_PAGES as u32) | SKY | if t.form == WHOLE8 { WHOLE } else { 0 } });
            }
        }
    }
    list.sort_by(|a, b| b.reach.total_cmp(&a.reach));
    list
}

/// The texture blocks that plants of fields wear, and those of each field without which its
/// plants would be whole cards.
fn plants_wear(shard: &Shard<'_>) -> Result<(Vec<TexRef>, Vec<[u32; 2]>), String> {
    let odd = |e: format::Error| format!("fields: {e:?}");
    let (materials, spaces) = (shard.materials.len() as u32, shard.spaces.len() as u32);
    let fields = Fields::parse(shard.fields, materials, spaces).map_err(odd)?;
    let (mut blocks, mut needed) = (Blocks::new(), Vec::new());
    if fields.rows.is_empty() {
        return Ok((Vec::new(), needed));
    }
    let bytes = fields.unpack_pages(materials, spaces).map_err(odd)?;
    let mut copy = Vec::new();
    let pages = aligned(&bytes, &mut copy).as_chunks::<{ format::PAGE_SIZE }>().0;
    for (i, f) in fields.rows.iter().enumerate() {
        // All its shapes at their finest step.
        let mut worn = [0.0f64; 2];
        for shape in 0..f.shapes {
            let s = fields.shapes.get((f.first_shape + shape * f.steps) as usize).ok_or("a field without its shapes")?;
            let page = Page::parse(pages.get(s.page as usize).ok_or("a plant without its page")?).map_err(odd)?;
            for c in page.clusters.iter().skip(s.first_cluster.into()).take(s.clusters.into()) {
                let [metres, units] = wrapping(&page, c);
                worn = [worn[0] + metres, worn[1] + units];
            }
        }
        let worn_by = shard.materials.get(f.material as usize).ok_or("a field without its material")?;
        for t in worn_by.textures.iter().filter(|&&t| t != NONE).filter_map(|&t| shard.textures.get(t as usize)).filter(|t| t.form != WHOLE8) {
            // The biggest plants, at their widest, show a level from furthest off.
            let across = f64::from(f.size[1]) * f64::from(WIDEST).sqrt();
            let texels = if worn[0] > 0.0 && worn[1] > 0.0 {
                (worn[1] / worn[0] * f64::from(t.width) * f64::from(t.height)).sqrt() / across
            } else {
                f64::from(PLAIN_TEXELS)
            };
            let mut worn = Blocks::new();
            add_mips(&mut worn, shard, t, (texels as f32 / STRETCH).max(1.0e-3));
            for k in 0..u32::from(t.mips) {
                let Some(m) = shard.texture_mips.get((t.first_mip + k) as usize) else { continue };
                if m.width.max(m.height) > PLANT_TEXELS {
                    continue;
                }
                let first = m.first_tile..m.first_tile + u32::from(m.tiles_x) * u32::from(m.tiles_y);
                for (&block, seen) in worn.range_mut(first) {
                    seen.1 = f32::MAX; // as long as there are plants
                    needed.push([i as u32, block]);
                }
            }
            for (block, (tiles, seen)) in worn {
                let b = blocks.entry(block).or_insert((0, 0.0));
                *b = (tiles.max(b.0), b.1.max(seen.min(f.reach)));
            }
        }
    }
    let mut list: Vec<_> = blocks.into_iter().map(|(block, (tiles, reach))| TexRef { block, reach, tiles }).collect();
    list.sort_by(|a, b| b.reach.total_cmp(&a.reach));
    needed.dedup();
    Ok((list, needed))
}

fn corners<'p>(points: &'p [format::Point], t: &[u8; 4]) -> Option<[&'p format::Point; 3]> {
    Some([points.get(usize::from(t[0]))?, points.get(usize::from(t[1]))?, points.get(usize::from(t[2]))?])
}

fn add_mips(to: &mut Blocks, shard: &Shard<'_>, t: &format::Texture, texels: f32) {
    let mips = u32::from(t.mips);
    for i in 0..u32::from(t.layers) * mips {
        let Some(m) = shard.texture_mips.get((t.first_mip + i) as usize) else { continue };
        let mip = i % mips;
        // Mip k is blended in until a pixel covers two of its texels. The last never ends.
        let seen = if mip + 1 == mips { f32::MAX } else { 2.0 * PIXELS * (1u32 << mip.min(16)) as f32 / texels };
        let n = u32::from(m.tiles_x) * u32::from(m.tiles_y);
        for first in (0..n).step_by(MAX_PAGES) {
            let b = to.entry(m.first_tile + first).or_insert((0, 0.0));
            *b = ((n - first).min(MAX_PAGES as u32).max(b.0), b.1.max(seen));
        }
    }
}

/// What the copies of models read by place, on the lists of the batches that place them.
fn copies_wear(places: &[Places], models: &BTreeMap<usize, Vec<f32>>, placed: &[(usize, usize, f32)], p: &[Piece], wears: &mut [Blocks]) {
    for &(batch, model, size) in placed {
        let Some(worn) = models.get(&model) else { continue };
        let b = &p[batch].bx;
        let center: [f32; 3] = std::array::from_fn(|k| (b[k] + b[k + 3]) / 2.0);
        for (place, seen) in places.iter().zip(worn).filter(|(_, seen)| **seen > 0.0) {
            // The box came from a ball, and that is what holds the copies.
            place.of_ball(center, (b[3] - b[0]) / 2.0, |block, tiles| {
                let to = wears[batch].entry(block).or_insert((tiles, 0.0));
                to.1 = to.1.max(seen * size);
            });
        }
    }
}

/// Triangles in a full cluster.
const CLUSTER_TRIS: u32 = 96;

/// One place in each list is for the group's near pages.
const MOST_BLOCKS: usize = MAX_TEX - 1;

/// Lists each block on as few groups as possible. A coarser group is always loaded first, so it can hold a block for all the finer ones that wear it. It
/// shouldn't be far coarser, or it would hold the block for land that is nowhere near. But a
/// block that finds no room goes up all the same.
fn spread(p: &[Piece], mut wears: Vec<Blocks>) -> (Vec<Vec<TexRef>>, u32) {
    let mut order: Vec<usize> = (0..p.len()).collect();
    order.sort_by(|&a, &b| p[a].error.total_cmp(&p[b].error));
    for &i in &order {
        let own = p[i].error * lod::K_OVER_LIMIT;
        // Nothing is worn beyond the group's own reach.
        wears[i].values_mut().for_each(|b| b.1 = b.1.min(own));
        // A model reaches over all its copies, and what a batch lists is for a few of them.
        let ups = p[i].parents.iter().filter(|&&u| !p[i].batch || p[u as usize].model == 0);
        let Some(&up) = ups.min_by(|&&a, &&b| p[a as usize].error.total_cmp(&p[b as usize].error)) else { continue };
        let above = p[up as usize].error * lod::K_OVER_LIMIT;
        // Those seen from furthest go first: they suit a coarser group best.
        let mut list: Vec<_> = std::mem::take(&mut wears[i]).into_iter().collect();
        list.sort_by(|a, b| b.1.1.total_cmp(&a.1.1));
        for (at, &(block, (n, seen))) in list.iter().enumerate() {
            let full = list.len() - at + wears[i].len() > MOST_BLOCKS;
            let to = &wears[up as usize];
            let suits = above <= 4.0 * seen && to.len() < MOST_BLOCKS;
            let home = if full || suits || to.contains_key(&block) { up as usize } else { i };
            // The coarser one may be that much further away.
            let seen = if home == i { seen } else { seen + over(&p[home].bx, &p[i].bx).1 };
            let b = wears[home].entry(block).or_insert((0, 0.0));
            *b = (b.0.max(n), b.1.max(seen));
        }
    }
    let mut unlisted = 0;
    let lists = wears.into_iter().map(|w| {
        let mut list: Vec<TexRef> = w.into_iter().map(|(block, (tiles, reach))| TexRef { block, reach, tiles }).collect();
        // The ones seen from furthest matter most: the rest only sharpen them.
        list.sort_by(|a, b| b.reach.total_cmp(&a.reach));
        unlisted += list.len().saturating_sub(MOST_BLOCKS) as u32;
        list.truncate(MOST_BLOCKS);
        list
    });
    (lists.collect(), unlisted)
}

/// Puts the ground picture's mips (first tile, tiles) before all else that the zone's top
/// group lists. Returns how many blocks lost their place.
fn hang_picture(list: &mut Vec<TexRef>, mips: [(u32, u32); 3]) -> u32 {
    let refs = mips.iter().enumerate().map(|(i, &(block, tiles))| {
        // A mip is seen until the next one has taken over from it. The last never ends.
        let reach = GROUND_BANDS.get(i + 1).map_or(f32::MAX, |band| band[1]);
        TexRef { block, reach, tiles: tiles | PICTURE }
    });
    list.splice(0..0, refs);
    let lost = list.len().saturating_sub(MOST_BLOCKS);
    list.truncate(MOST_BLOCKS);
    lost as u32
}

/// Lets a group hold these blocks besides its own. What it holds already it keeps holding, as far
/// as either needs. Returns how many of its own lost their place: those that only sharpen.
fn hang(list: &mut Vec<TexRef>, blocks: Vec<TexRef>) -> u32 {
    let own = list.iter().take_while(|t| t.tiles & PICTURE != 0).count();
    let mut new = 0;
    for t in blocks {
        if let Some(has) = list.iter_mut().find(|x| x.block == t.block) {
            has.reach = has.reach.max(t.reach);
            has.tiles &= !SKY | t.tiles;
        } else {
            list.insert(own + new, t);
            new += 1;
        }
    }
    let lost = list.len().saturating_sub(MOST_BLOCKS);
    list.truncate(MOST_BLOCKS);
    lost as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_crooked_bytes_are_copied() {
        let words = [1u32, 2, 3];
        let bytes = &bytemuck::cast_slice::<u32, u8>(&words)[..11];
        for at in 0..4 {
            let mut copy = Vec::new();
            let got = aligned(&bytes[at..], &mut copy);
            assert_eq!(got, &bytes[at..]);
            assert!(got.as_ptr().addr().is_multiple_of(4));
            assert_eq!(copy.is_empty(), at == 0);
        }
    }

    #[test]
    fn a_ground_picture_is_there_for_its_bands() {
        let old = |n: usize| (0..n as u32).map(|i| TexRef { block: 100 + i, reach: 50.0, tiles: 1 }).collect::<Vec<_>>();
        let mut list = old(2);
        assert_eq!(hang_picture(&mut list, [(7, 4), (11, 1), (12, 1)]), 0);
        let seen: Vec<_> = list.iter().map(|t| (t.block, t.reach, t.count())).collect();
        assert_eq!(seen[..3], [(7, 12_000.0, 4), (11, 23_000.0, 1), (12, f32::MAX, 1)]);
        assert_eq!(list.len(), 5);
        // A full list keeps the picture, and says what it lost.
        let mut list = old(MOST_BLOCKS);
        assert_eq!(hang_picture(&mut list, [(7, 4), (11, 1), (12, 1)]), 3);
        assert_eq!((list.len(), list[0].block), (MOST_BLOCKS, 7));
    }

    #[test]
    fn plants_get_their_textures_from_the_top_group() {
        let t = |block, reach| TexRef { block, reach, tiles: 1 };
        let mut list = vec![t(100, 50.0), t(101, 40.0)];
        hang_picture(&mut list, [(7, 4), (11, 1), (12, 1)]);
        assert_eq!(hang(&mut list, vec![t(200, 130.0), t(101, 130.0), t(201, 20.0)]), 0);
        let blocks: Vec<_> = list.iter().map(|t| (t.block, t.reach)).collect();
        assert_eq!(blocks[3..], [(200, 130.0), (201, 20.0), (100, 50.0), (101, 130.0)]);
        // A full list keeps the plants', and says what it lost.
        let mut list: Vec<_> = (0..MOST_BLOCKS as u32).map(|i| t(100 + i, 50.0)).collect();
        assert_eq!(hang(&mut list, vec![t(7, 130.0), t(8, 130.0)]), 2);
        assert_eq!((list.len(), list[0].block, list[1].block), (MOST_BLOCKS, 7, 8));
    }

    fn piece(half: f32, error: f32, parents: &[u32], model: usize, batch: bool) -> Piece {
        let bx = [-half, -half, -half, half, half, half];
        Piece { bx, error, parents: parents.to_vec(), model, batch, pages: 1 }
    }

    #[test]
    fn a_coarser_group_is_needed_wherever_a_finer_one_is() {
        let mut rng = crate::layout::Rng(5);
        // Four steps of 16 groups each, scattered so that boxes stick out of each other.
        let mut p = vec![piece(400.0, 40.0, &[], 0, false)];
        let mut kids = vec![Vec::new(); 65];
        let mut own = vec![NOTHING; 65];
        for (i, own) in own.iter_mut().enumerate().skip(1) {
            let step = (i - 1) / 16;
            let half = [60.0, 25.0, 10.0, 4.0][step];
            let c: [f32; 3] = std::array::from_fn(|_| (rng.unit() - 0.5) * 300.0);
            *own = std::array::from_fn(|k| c[k % 3] + if k < 3 { -half } else { half });
            let up = if step == 0 { vec![0] } else { vec![(i - 16) as u32, ((i - 1) % 16 + 1) as u32 / 2 + 16 * (step as u32 - 1) + 1] };
            let mut up: Vec<u32> = up.into_iter().filter(|&u| u == 0 || (u as usize - 1) / 16 + 1 == step).collect();
            up.dedup();
            up.iter().for_each(|&u| kids[u as usize].push(i as u32));
            let mut g = piece(400.0, [12.0, 3.0, 1.0, 0.2][step], &up, 0, false);
            g.bx = piece(400.0, 0.0, &[], 0, false).bx;
            p.push(g);
        }
        needed(&mut p, &kids, &own);
        let ungrown = own[1..].iter().zip(&p[1..]).filter(|(o, g)| **o == g.bx).count();
        assert!(ungrown >= 16, "every box grew");
        let mut used = 0;
        for _ in 0..200_000 {
            let at: [f32; 3] = std::array::from_fn(|_| (rng.unit() - 0.5) * 900.0);
            let reach = LEAST_REACH * 2f32.powf(rng.unit() * 5.0);
            for (g, kids) in p.iter().zip(&kids) {
                for k in kids.iter().map(|&k| &p[k as usize]).filter(|k| crate::pos::box_dist(at, &k.bx) <= k.error * reach) {
                    used += usize::from(!inside(&k.bx, &g.bx));
                    let d = crate::pos::box_dist(at, &g.bx);
                    assert!(d <= g.error * BAND * reach, "a coarser group {d} m away reaches {}", g.error * BAND * reach);
                }
            }
        }
        assert!(used > 1000, "only {used} times did a finer box stick out");
    }

    /// Top, two steps below it, a piece that vanishes, a batch, and its model in two steps.
    fn zone() -> (Vec<Piece>, Vec<Option<Use>>) {
        let p = vec![
            piece(300.0, 32.0, &[], 0, false),
            piece(200.0, 16.0, &[0], 0, false),
            piece(100.0, 8.0, &[1], 0, false),
            piece(50.0, 1.0, &[], 0, false),
            piece(60.0, 2.0, &[2, 5], 0, true),
            piece(1.0, NEVER, &[], 1, false),
            piece(1.0, 0.25, &[5], 1, false),
        ];
        let bx = p[4].bx;
        (p, vec![None, Some(Use { bx, scale: 2.0, least: 2.0, error: 2.0 })])
    }

    #[test]
    fn everything_can_be_found_from_the_top() {
        let (mut p, uses) = zone();
        let (kids, hung) = link(&mut p, 0, &uses).unwrap();
        assert_eq!(hung, 2, "the vanishing piece and the model");
        assert_eq!(p[3].parents, [2], "the smallest that encloses it");
        assert_eq!((p[6].error, p[6].bx), (0.5, uses[1].unwrap().bx), "scaled, and wherever it stands");
        let mut seen = vec![false; p.len()];
        let mut next = vec![0u32];
        while let Some(i) = next.pop() {
            seen[i as usize] = true;
            next.extend(&kids[i as usize]);
        }
        assert!(seen.iter().all(|&s| s), "{seen:?}");
    }

    #[test]
    fn a_model_can_have_detail_from_further_off_than_its_batch() {
        let (mut p, uses) = zone();
        p[6].error = 1.5; // three metres at twice the size, and its batch only two
        link(&mut p, 0, &uses).unwrap();
        assert!(p[5].error * BAND > 3.0);
    }

    #[test]
    fn broken_promises_are_refused() {
        let refuse = |change: &dyn Fn(&mut Vec<Piece>)| {
            let (mut p, uses) = zone();
            change(&mut p);
            link(&mut p, 0, &uses).expect_err("must be refused")
        };
        assert!(refuse(&|p| p[2].error = 13.0).contains("is finer than"), "too little error between steps");
        assert!(refuse(&|p| p[1].pages = 17).contains("17 pages"));
        assert!(refuse(&|p| p[3].bx[3] = 400.0).contains("vanishes"), "nothing encloses it");
        assert!(refuse(&|p| p.extend(vec![piece(9.0, 0.1, &[2], 0, false); 32])).contains("finer groups"));
        assert!(refuse(&|p| p[2].parents = vec![1; 9]).contains("9 coarser"));
        assert!(refuse(&|p| p[2].parents = vec![99]).contains("isn't there"));
    }
    #[test]
    fn a_zone_of_large_pictures_finds_a_place_for_all_their_blocks() {
        let (mut p, uses) = zone();
        link(&mut p, 0, &uses).unwrap();
        let mut wears = vec![Blocks::new(); p.len()];
        // The top group has no coarser one to hand a block to.
        wears[0].extend((0..220).map(|b| (b, (16, f32::MAX))));
        let (lists, unlisted) = spread(&p, wears);
        assert_eq!((lists[0].len(), unlisted), (220, 0));
    }

    #[test]
    fn blocks_are_held_by_whoever_is_always_loaded_first() {
        let (mut p, uses) = zone();
        link(&mut p, 0, &uses).unwrap();
        let mut wears = vec![Blocks::new(); p.len()];
        wears[3].insert(5, (16, 900.0));
        wears[6].insert(5, (16, 90.0));
        wears[6].insert(80, (1, f32::MAX));
        wears[2].extend((1000..1000 + MAX_TEX as u32 + 36).map(|b| (b, (16, 8000.0))));
        let (lists, unlisted) = spread(&p, wears.clone());
        assert_eq!(unlisted, 0, "what one group can't list, the next one up does");
        assert!(lists.iter().all(|l| l.len() <= MAX_TEX));
        // From every wearer, some group at or above it must hold the block at least as far.
        let reach = |i: usize| p[i].error * lod::K_OVER_LIMIT;
        for (i, w) in wears.iter().enumerate() {
            for (&block, &(_, seen)) in w {
                let (mut at, mut held) = (Some(i), 0.0f32);
                while let Some(g) = at {
                    let here = lists[g].iter().find(|t| t.block == block);
                    held = held.max(here.map_or(0.0, |t| t.reach));
                    at = p[g].parents.iter().map(|&g| g as usize).min_by(|&a, &b| p[a].error.total_cmp(&p[b].error));
                }
                assert!(held >= seen.min(reach(i)), "group {i}, block {block}: {held}");
            }
        }
    }
}
