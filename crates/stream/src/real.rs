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
//!   top group too, as far as the field's last plant stands. So do **the textures of skies**.
//! - **Batches** of placements wait for the top group of every model they place.

use crate::costs::{often, steep};
use crate::meta::{BAND, COPIES, ChildRef, FOLLOWS, IN_METRES, LASTS, MAX_KIDS, MAX_PAGES, MAX_PARENTS, MAX_TEX, MODEL, PICTURE, Record, SKY, STEP, TexRef, ZoneInfo};
use std::collections::BTreeMap;
use crate::pos::{Box3, PITCH};
use format::field::{Fields, WIDEST};
use format::codec::Decoder;
use format::{BAKED, GROUND_BANDS, GROUND_MIPS, NEVER, NONE, Page, Shard, cluster_flags, group_flags, lod, page_kind};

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

fn sphere_box(s: Sphere) -> Box3 {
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
    /// See [`LASTS`] and [`IN_METRES`].
    lasts: bool,
    metres: bool,
    /// See [`ChildRef::often`].
    often: f32,
}

/// Where a model stands, how big, and the largest error of the batches placing it.
#[derive(Clone, Copy, Debug)]
struct Use {
    bx: Box3,
    scale: f32,
    /// The size of the smallest.
    least: f32,
    error: f32,
    lasts: bool,
    metres: bool,
    /// Of its batches the largest error times [`ChildRef::often`].
    seen: f32,
}

/// The least that a small picture leaves of 1,964 rows.
const LEAST_ROWS: f32 = 560.0 / 1964.0;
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

/// So many times coarser is the land that something hangs from which keeps its distance: 560 rows leave 0.28 of
/// the land's distances, and its lowest detail 0.2 of those.
const FAR_HOME: f32 = 24.0;
/// The same from one model to another, of which one keeps its distance in metres and the other follows the size of
/// the picture, by whether it is the finer one that does. Pictures have 560 to some 2,900 rows, and 1,964 are 1.
const OTHER_HOME: [f32; 2] = [2.0, 4.8];
/// A model that keeps its distance is there a little before its batches, which wait for it.
const FIRST: f32 = 1.02;

/// Ties every group to coarser ones, and checks the promises the brain relies on. Returns
/// each group's finer groups, and how many pieces had to be hung somewhere.
fn link(p: &mut [Piece], top: usize, uses: &[Option<Use>]) -> Result<(Vec<Vec<u32>>, u32), String> {
    let n = p.len();
    let unused = |g: &Piece| g.model > 0 && uses[g.model].is_none();
    let mut kids: Vec<Vec<u32>> = vec![Vec::new(); n];
    for (i, g) in p.iter().enumerate() {
        for &q in &g.parents {
            kids.get_mut(q as usize).ok_or("a coarser group that isn't there")?.push(i as u32);
        }
    }
    // A model's top group must reach further than its batches, which wait for it, and than its own detail. Where the
    // batches leave for good nothing of the model shows from further off than they do, however wrong its coarser forms
    // are, so it all ends there: see `Brain::ends`.
    let mut reach = vec![0.0f32; uses.len()];
    for g in p.iter().filter(|g| g.model > 0 && g.error != NEVER) {
        let Some(u) = uses[g.model] else { continue };
        reach[g.model] = reach[g.model].max(g.error * u.scale);
    }
    for g in p.iter_mut().filter(|g| g.model > 0) {
        let Some(u) = uses[g.model] else { continue };
        // Any part of the model can be as near as the nearest placement.
        g.bx = u.bx;
        if g.error != NEVER {
            g.error *= u.scale;
        } else if u.lasts {
            (g.error, g.lasts, g.metres) = (u.error * FIRST, true, u.metres);
            g.often = (u.seen / u.error.max(1.0e-9)).max(1.0);
        } else {
            g.error = reach[g.model].max(u.error) * 1.01 / BAND;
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
    let mut hung = 0;
    // What keeps its distance goes last, the furthest first. There can be hundreds of such models, and a group has
    // room for 32 finer ones, so most of them hang from each other: each brings as many places as it takes. Only the
    // furthest of each sort goes first, so that there always is one to begin with.
    let mut loose: Vec<usize> = (0..n).filter(|&i| i != top && p[i].parents.is_empty() && !unused(&p[i])).collect();
    let firsts = [false, true].map(|metres| {
        let sort = loose.iter().copied().filter(|&i| p[i].lasts && p[i].model > 0 && p[i].metres == metres);
        sort.max_by(|&a, &b| p[a].error.total_cmp(&p[b].error))
    });
    let turn = |g: &Piece, i: usize| if firsts.contains(&Some(i)) { 0 } else { 1 + u8::from(g.lasts) };
    loose.sort_by(|&a, &b| {
        turn(&p[a], a).cmp(&turn(&p[b], b)).then(if p[a].lasts { p[b].error.total_cmp(&p[a].error) } else { a.cmp(&b) })
    });
    for i in loose {
        let g = &p[i];
        let room = |q: usize| q != i && !p[q].batch && kids[q].len() < MAX_KIDS && g.error <= p[q].error * BAND;
        let land = |q: &usize| p[*q].model == 0 && room(*q) && inside(&hull[i], &hull[*q]);
        let by_error = |a: &usize, b: &usize| p[*a].error.total_cmp(&p[*b].error);
        let home = if g.lasts {
            // It is wanted from as far when the picture is small and the land has lost detail, so it hangs where the
            // land is open even then. Without room there: from a model that never loses its distance either.
            let far = (0..n).filter(land).filter(|&q| p[q].error >= g.error * FAR_HOME).min_by(by_error);
            let same = |q: usize| {
                let q = &p[q];
                let more = if q.metres == g.metres { 1.0 } else { OTHER_HOME[usize::from(g.metres)] };
                q.model > 0 && q.lasts && !q.parents.is_empty() && q.error >= g.error * more
            };
            let free = |q: usize| q != i && kids[q].len() < MAX_KIDS && same(q);
            // On a small picture it must reach further too. The one that reaches furthest is there long before.
            let model = || (0..n).filter(|&q| free(q) && p[q].error * p[q].often >= g.error * g.often).max_by(by_error);
            let any = || (0..n).filter(|&q| free(q)).max_by(by_error);
            far.or_else(model).or_else(any).or_else(|| (0..n).filter(land).max_by(by_error))
        } else {
            // The smallest error that will do: it then isn't looked at until it's close.
            (0..n).filter(land).min_by(by_error)
        };
        let home = home.ok_or_else(|| format!("group {i} vanishes at a distance, and no coarser group has room for it"))?;
        // If none does, this one and all that it hangs from stay a little longer.
        let (mut up, seen) = (home, if p[i].metres { p[i].error * p[i].often } else { 0.0 });
        while p[up].model > 0 && p[up].metres && p[up].error * p[up].often < seen {
            p[up].often = seen / p[up].error;
            let Some(&next) = p[up].parents.first() else { break };
            up = next as usize;
        }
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
            // What keeps its distance only waits for what is there long before, and its parts end with it.
            let ends = k.lasts || k.model > 0 && uses[k.model].is_some_and(|u| u.lasts);
            if k.error > g.error * BAND && !ends {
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
    /// Which models each batch places, how big at most, and at least.
    placed: Vec<(usize, usize, f32, f32)>,
    /// By group, for a batch whose copies all leave for good and that stands still.
    leaves: Vec<Leaves>,
}

/// Where the copies of a batch are, and until where the last of them stands.
#[derive(Clone, Copy, Debug)]
struct Leaves {
    bx: Box3,
    /// Metres from that box at which none is left, on 1,964 rows. The same times [`ChildRef::often`].
    last: f32,
    seen: f32,
    /// Not all of them do.
    stay: bool,
}

impl Leaves {
    const NONE: Self = Self { bx: NOTHING, last: 0.0, seen: 0.0, stay: false };

    /// `ball`: the model's own.
    fn copy(&mut self, ball: Sphere, big: f32, r: &format::InstanceRun, i: &format::Instance) {
        self.stay |= r.gone_at <= 0.0;
        let radius = ball[3] * big;
        let round = radius + big * (ball[0] * ball[0] + ball[1] * ball[1] + ball[2] * ball[2]).sqrt();
        join(&mut self.bx, &sphere_box([i.pos[0], i.pos[1], i.pos[2], round]));
        // Its place in the order says how far it goes, and the smaller the picture, the less that counts.
        let steep = (steep(r.thin_from, r.gone_at, radius) * LEAST_ROWS * LEAST_ROWS).max(1.0);
        let gone = r.gone_at - (r.gone_at - r.thin_from) * f32::from(i.rank) / 65_535.0 * (steep - 1.0) / steep;
        let from_box = (gone - round).max(2.0);
        self.last = self.last.max(from_box);
        self.seen = self.seen.max(from_box * often(2.0 * radius, r.gone_at));
    }
}

impl Inside {
    /// Goes through the pages one segment at a time, so that a zone never lies unpacked in memory
    /// as a whole: in WebAssembly that room would never be given back. Batches get the top groups
    /// of the models they place as coarser groups.
    fn read(shard: &Shard<'_>, pieces: &mut [Piece]) -> Result<Self, String> {
        let t = &shard.tables;
        let odd = |e: format::Error| format!("{e:?}");
        let mut all = Self {
            uses: vec![None; t.models.len()],
            coarser: vec![0; pieces.len()],
            finer: vec![Vec::new(); pieces.len()],
            wears: vec![Blocks::new(); pieces.len()],
            own: vec![NOTHING; pieces.len()],
            placed: Vec::new(),
            leaves: vec![Leaves::NONE; pieces.len()],
        };
        let (mut decoder, mut room) = (Decoder::new(), Vec::<u32>::new());
        let mut entries = t.pages.iter();
        for s in t.segments.iter() {
            let len = s.raw as usize;
            if !len.is_multiple_of(format::PAGE_SIZE) {
                return Err("a segment that isn't whole pages".into());
            }
            room.resize(room.len().max(len / 4), 0);
            let raw = &mut bytemuck::cast_slice_mut::<u32, u8>(&mut room)[..len];
            decoder.decode(s, shard.segment_bytes(s).map_err(odd)?, raw).map_err(odd)?;
            for (page, e) in raw.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(&mut entries) {
                match e.kind {
                    page_kind::GEOMETRY => all.geometry(shard, &Page::parse(page).map_err(odd)?)?,
                    page_kind::INSTANCES => all.batch(shard, page, e.first_group as usize, pieces)?,
                    _ => {}
                }
            }
        }
        all.settle(pieces);
        Ok(all)
    }

    /// Once all pages are read: how far each batch is wanted, and with it the models that it places.
    fn settle(&mut self, pieces: &mut [Piece]) {
        for (g, l) in pieces.iter_mut().zip(&self.leaves).filter(|(g, l)| g.batch && g.lasts && g.metres && !l.stay && l.last > 0.0) {
            // Less for steps of 1/32 m.
            (g.bx, g.error, g.often) = (l.bx, (l.last + 0.1) / format::lod::K_OVER_LIMIT, (l.seen / l.last).max(1.0));
        }
        // Of the others nobody says how small their copies get, so they stay as long as any might.
        for (g, _) in pieces.iter_mut().zip(&self.leaves).filter(|(g, l)| g.batch && g.lasts && g.metres && l.stay) {
            g.often = f32::from(u16::MAX);
        }
        for &(m, batch, big, small) in &self.placed {
            let at = &pieces[batch];
            let u = self.uses[m].get_or_insert(Use { bx: at.bx, scale: 0.0, least: f32::MAX, error: 0.0, lasts: false, metres: false, seen: 0.0 });
            join(&mut u.bx, &at.bx);
            u.scale = u.scale.max(big);
            u.least = u.least.min(small);
            u.error = u.error.max(at.error);
            u.seen = u.seen.max(at.error * at.often);
            (u.lasts, u.metres) = (u.lasts || at.lasts, u.metres || at.metres);
        }
    }

    fn batch(&mut self, shard: &Shard<'_>, page: &[u8], batch: usize, pieces: &mut [Piece]) -> Result<(), String> {
        let (runs, placed) = Page::parse_instances(page).map_err(|e| format!("{e:?}"))?;
        pieces.get_mut(batch).ok_or("a batch without a group")?.metres |= runs.iter().any(|r| r.gone_at > 0.0);
        // What moves is where its mover is.
        self.leaves[batch].stay |= Page::header(page).map_err(|e| format!("{e:?}"))?.mover >= 0;
        for r in runs {
            let m = usize::from(r.model);
            let model = shard.tables.models.get(m).filter(|_| m > 0).ok_or("a batch places a model that isn't there")?;
            let run = placed.get(usize::from(r.first)..usize::from(r.first) + usize::from(r.count)).ok_or("placements out of range")?;
            let sizes = run.iter().map(|i| i.scale.map(|s| half_to_f32(s).abs()).into_iter().fold(0.0, f32::max));
            let (big, small) = sizes.fold((0.0f32, f32::MAX), |(big, small), s| (big.max(s), small.min(s)));
            let ball = model.sphere;
            for i in run {
                let big = i.scale.map(|s| half_to_f32(s).abs()).into_iter().fold(0.0, f32::max);
                self.leaves[batch].copy(ball, big, r, i);
            }
            self.placed.push((m, batch, big, small));
            let at = pieces.get_mut(batch).ok_or("a batch without a group")?;
            // Without a top group the model vanishes far off, so there's nothing to wait for.
            if model.top != NONE && !at.parents.contains(&model.top) {
                at.parents.push(model.top);
            }
        }
        Ok(())
    }

    fn geometry(&mut self, shard: &Shard<'_>, p: &Page<'_>) -> Result<(), String> {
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
                let Some(t) = shard.textures.get(t as usize) else { continue };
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
        let t = &shard.tables;
        let h = shard.root.header;
        let groups: Vec<_> = t.groups.iter().collect();
        let top = t.models.first().map_or(NONE, |m| m.top);
        if top == NONE {
            return Err("the zone has no top group".into());
        }
        let mut pieces: Vec<Piece> = groups
            .iter()
            .map(|g| Piece {
                bx: sphere_box(g.sphere),
                error: g.error,
                parents: t.parents(g).to_vec(),
                model: usize::from(g.model),
                batch: g.flags & group_flags::BATCH != 0,
                pages: usize::from(g.page_count),
                lasts: g.flags & group_flags::FADES != 0,
                metres: false,
                often: 1.0,
            })
            .collect();

        let Inside { uses, coarser, finer, wears, mut own, .. } = Inside::read(shard, &mut pieces)?;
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
            let piece = &pieces[i as usize];
            let coarse = match (piece.lasts, piece.metres) {
                (true, true) => ChildRef::pack_often(piece.often),
                (true, false) => FOLLOWS,
                _ => (coarser[i as usize] * 255).div_ceil(u32::from(g.cluster_count).max(1)).min(255) as u8,
            };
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
                tier: g.tier & STEP
                    | if g.model > 0 { MODEL | COPIES } else if g.flags & group_flags::BATCH != 0 { COPIES } else { 0 }
                    | if pieces[i as usize].lasts { LASTS } else { 0 }
                    | if pieces[i as usize].metres { IN_METRES } else { 0 },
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
                let s = &mut out[usize::from((k.tier & STEP).min(11))];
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
const SKY_REACH: [f32; 2] = [1.5 * PITCH, 0.5 * PITCH + 300.0];

/// The texture blocks that the zone's skies wear.
fn skies_wear(shard: &Shard<'_>) -> Vec<TexRef> {
    let mut list = Vec::new();
    let skies = shard.spaces.iter().filter_map(|s| shard.materials.get(s.sky_material as usize));
    for t in skies.flat_map(|m| m.textures).filter_map(|t| shard.textures.get(t as usize)) {
        for k in 0..u32::from(t.mips) {
            let Some(m) = shard.texture_mips.get((t.first_mip + k) as usize) else { continue };
            let reach = SKY_REACH[usize::from(m.width.max(m.height) > SKY_TEXELS)];
            let n = u32::from(m.tiles_x) * u32::from(m.tiles_y);
            for first in (0..n).step_by(MAX_PAGES) {
                list.push(TexRef { block: m.first_tile + first, reach, tiles: (n - first).min(MAX_PAGES as u32) | SKY });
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
        for t in worn_by.textures.iter().filter(|&&t| t != NONE).filter_map(|&t| shard.textures.get(t as usize)) {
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
        let Some(&up) = p[i].parents.iter().min_by(|&&a, &&b| p[a as usize].error.total_cmp(&p[b as usize].error)) else { continue };
        let above = p[up as usize].error * lod::K_OVER_LIMIT;
        // Those seen from furthest go first: they suit a coarser group best.
        let mut list: Vec<_> = std::mem::take(&mut wears[i]).into_iter().collect();
        list.sort_by(|a, b| b.1.1.total_cmp(&a.1.1));
        for (at, &(block, (n, seen))) in list.iter().enumerate() {
            let full = list.len() - at + wears[i].len() > MOST_BLOCKS;
            let to = &wears[up as usize];
            let suits = above <= 4.0 * seen && to.len() < MOST_BLOCKS;
            // A model that only hangs from another has nothing in common with it.
            let guest = p[up as usize].model > 0 && p[i].model > 0 && p[i].model != p[up as usize].model;
            let home = if !guest && (full || suits || to.contains_key(&block)) { up as usize } else { i };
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
        Piece { bx, error, parents: parents.to_vec(), model, batch, pages: 1, lasts: false, metres: false, often: 1.0 }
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
        (p, vec![None, Some(Use { bx, scale: 2.0, least: 2.0, error: 2.0, lasts: false, metres: false, seen: 0.0 })])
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

    /// More models than the land has places, most with hardly a place in reach that would do.
    #[test]
    fn models_that_keep_their_distance_always_find_a_home() {
        let mut rng = crate::layout::Rng(9);
        let (mut p, mut uses) = zone();
        let first = p.len();
        for m in 2..900usize {
            let batch = p.len() as u32;
            let (metres, bx) = (rng.unit() < 0.8, piece(20.0 + 60.0 * rng.unit(), 0.0, &[], 0, false).bx);
            let error = if rng.unit() < 0.05 { 5.0 } else { 0.05 + rng.unit() };
            let often = if metres { 1.0 + 40.0 * rng.unit().powi(4) } else { 1.0 };
            p.push(Piece { lasts: true, metres, often, bx, ..piece(1.0, error, &[batch + 1], 0, true) });
            p.push(piece(1.0, NEVER, &[], m, false));
            p.push(piece(1.0, 3.0 * rng.unit(), &[batch + 1], m, false));
            uses.push(Some(Use { bx, scale: 1.0, least: 1.0, error, lasts: true, metres, seen: error * often }));
        }
        let (kids, _) = link(&mut p, 0, &uses).unwrap();
        let mut guests = 0;
        for g in p[first..].iter().filter(|g| g.model > 0 && g.lasts) {
            let mut up = g;
            // The way up to the land: whatever the picture, each stays at least as long as what hangs from it.
            loop {
                let q = &p[up.parents[0] as usize];
                if q.model == 0 {
                    break;
                }
                guests += 1;
                assert!(q.lasts && !q.batch && q.error >= up.error);
                if q.metres && up.metres {
                    assert!(q.error * q.often >= up.error * up.often * 0.9999);
                } else {
                    assert!(q.metres == up.metres || q.error >= up.error * 2.0);
                }
                up = q;
            }
        }
        assert!(guests > 800, "{guests}");
        let mut seen = vec![false; p.len()];
        let mut next = vec![0u32];
        while let Some(i) = next.pop() {
            seen[i as usize] = true;
            next.extend(&kids[i as usize]);
        }
        assert!(seen.iter().all(|&s| s));
    }

    /// Wherever a copy still stands on the card, its batch is wanted. And not for much longer.
    #[test]
    fn a_batch_ends_with_its_last_copy() {
        let mut rng = crate::layout::Rng(11);
        let (mut stood, mut wanted, mut old) = (0, 0, 0);
        for _ in 0..4000 {
            let ball = [rng.unit(), 2.0 * rng.unit(), rng.unit(), 0.1 + 12.0 * rng.unit().powi(3)];
            let gone_at = 80.0 + 1200.0 * rng.unit().powi(2);
            let run = format::InstanceRun { thin_from: gone_at * (0.3 + 0.5 * rng.unit()), gone_at, ..bytemuck::Zeroable::zeroed() };
            let mut leaves = Leaves::NONE;
            let copies: Vec<_> = (0..1 + (rng.unit() * 9.0) as usize)
                .map(|_| {
                    let pos = std::array::from_fn(|_| 60.0 * rng.unit());
                    (format::Instance { pos, rank: (65_535.0 * rng.unit()) as u16, ..bytemuck::Zeroable::zeroed() }, 0.5 + rng.unit())
                })
                .collect();
            copies.iter().for_each(|(i, big)| leaves.copy(ball, *big, &run, i));
            for _ in 0..50 {
                let px = LEAST_ROWS + 1.2 * rng.unit();
                let now = [px, px.min(1.0) + (1.0 - px.min(1.0)) * rng.unit()];
                let way: [f32; 3] = std::array::from_fn(|_| rng.unit() - 0.5);
                let far = 1.4 * gone_at * rng.unit() / crate::pos::len(way).max(0.01);
                let eye: [f32; 3] = std::array::from_fn(|k| 30.0 + way[k] * far);
                let stands = copies.iter().any(|(i, big)| {
                    let foot = crate::pos::len(std::array::from_fn(|k| i.pos[k] - eye[k]));
                    crate::costs::grow(foot, [run.thin_from, run.gone_at], f32::from(i.rank) / 65_535.0, 1.0, ball[3] * big, now) > 0.0
                });
                let reach = leaves.last * crate::costs::nearer((leaves.seen / leaves.last).max(1.0), now);
                let d = crate::pos::box_dist(eye, &leaves.bx);
                assert!(!stands || d <= reach, "{d} m away, wanted within {reach}");
                (stood, wanted) = (stood + u32::from(stands), wanted + u32::from(d <= reach));
                old += u32::from(d <= gone_at);
            }
        }
        println!("{stood} stand, {wanted} are wanted, {old} would be by the file's metres alone");
        assert!(stood > 20_000 && wanted < stood * 5 / 4);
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
    fn blocks_are_held_by_whoever_is_always_loaded_first() {
        let (mut p, uses) = zone();
        link(&mut p, 0, &uses).unwrap();
        let mut wears = vec![Blocks::new(); p.len()];
        wears[3].insert(5, (16, 900.0));
        wears[6].insert(5, (16, 90.0));
        wears[6].insert(80, (1, f32::MAX));
        wears[2].extend((1000..1100).map(|b| (b, (16, 8000.0))));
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
