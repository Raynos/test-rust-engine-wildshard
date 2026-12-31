//! Writes a finished shard as a zone file, the new form: `docs/format.md`. It takes the shard's bytes, not
//! what the cook has in memory, so whatever the proof said about them holds for what goes in here, and
//! [`same`] compares what comes out with them, point by point.

use crate::{half, picture};
use format::batch::Batch;
use format::coder::linked::Above;
use format::coder::panels::Panels;
use format::coder::write::Written;
use format::coder::{self, Loss};
use format::group::{self, Cluster, Group, Kind, NO_AIM, NO_SOURCE, OWN, Point, Worn, aim, aim_parts, parts};
use format::zone::light::{SHOWN, falling, finish, lamps_near, lamps_shown};
use crate::foliage::Table;
use format::leaves::{self, Leaves, part};
use format::point::{decode_channel, decode_normal, encode_normal};
use format::read::write_bundle;
use format::solid::{SLOT, Solid, SolidPage};
use format::types::{alpha, cluster_flags, group_flags, page_kind};
use format::zone::{
    GroupPacks, Look, Pack, Reach, Record, ZoneFile, ZoneHead, ZoneParts, packing, record_flags, slot_for, table,
};
use format::{BAKED, NEVER, NONE, NearPoint, PAGE_SIZE, Page, Shard, tag};
use glam::{Affine3A, Quat, Vec3};
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use std::fmt::Write as _;

/// From this step on (a quarter of a metre) points of what stands once carry finished light.
const LIT_STEP: u8 = 3;
/// From this one on their live values are in the near part.
const FAR_STEP: u8 = 4;
/// Metres within which live values may show. Beyond it everything wears its finished light.
pub const LIVE_REACH: f32 = 240.0;
/// How coarse detail may get while a finer group still never needs a coarser one that isn't wanted: this
/// share of the finest rule's distances, which is 27 pixels of error.
const LEAST_DETAIL: f32 = 1.0 / 16.0;
/// Texels of a pixel's width that a shader may stretch a texture by, as the streamer takes it.
const STRETCH: f64 = 2.0;

/// A cluster of the old file, with the points of its page.
pub(crate) struct Old<'a> {
    pub c: &'a format::Cluster,
    pub points: &'a [format::Point],
    pub near: Option<&'a [NearPoint]>,
    pub tris: &'a [[u8; 4]],
    /// Nothing coarser takes its group's place, so its points never move.
    still: bool,
}
impl<'a> Old<'a> {
    pub fn own(&self) -> &'a [format::Point] {
        &self.points[self.c.first_point as usize..][..self.c.point_count as usize]
    }
    /// What an own point becomes: its number among all points of the page.
    pub fn target(&self, i: usize) -> usize {
        if self.still { self.c.first_point as usize + i } else { self.own()[i].target() as usize }
    }
    pub fn uv(&self, p: usize) -> [f64; 2] {
        let uv = self.points[p].uv();
        std::array::from_fn(|k| self.c.uv_offset[k] as f64 + uv[k] as f64 * 2f64.powi(-(self.c.uv_log2[k] as i32)))
    }
    /// How much a point of the painted look is of each look that keeps its picture.
    pub fn kept(&self, p: usize) -> [u8; 2] {
        let bare = self.c.material == BAKED && !self.has_uv();
        if bare { format::far::split((self.uv(p)[1] * 4096.0).round() as i32) } else { [0; 2] }
    }
    pub fn has_uv(&self) -> bool {
        self.c.flags & cluster_flags::HAS_UV != 0
    }
    pub fn near(&self, p: usize) -> [f32; 8] {
        self.near.map_or([0.0; 8], |n| {
            let n = n[p];
            std::array::from_fn(|k| half::decode(if k < 4 { n.color[k] } else { n.extra[k - 4] }))
        })
    }
}

/// What `renew` may leave out, and how it packs.
#[derive(Clone, Copy, Debug, Default)]
pub struct Form {
    /// Leaves the baked colour out of steps 0 to 2 where the author gave one. Only for a renderer that never draws
    /// a page of those steps before its near page is there.
    pub near_first: bool,
    /// Clusters of coarse steps keep finished light instead of colour, normal, sun and sky, and the baked look from
    /// 240 m on. That isn't right yet: it is the light of a surface's front, also for who looks at its back, a zone's
    /// shader finds no sun at the end of a change, and the share of ground isn't at every step.
    pub frozen: bool,
    /// Groups by `packing::LEARNT` and `packing::LINKED`. Only for readers that know them: pages from release 37 on.
    pub linked: bool,
    /// Places of copies as whole steps of 1/1024 m, `packing::PLACES`. Only for readers that know them.
    pub places: bool,
    /// Every part but the packs without zstd, for tests that change something in it.
    pub plain: bool,
}

/// Everything of the old file, with its pages unpacked.
pub(crate) struct Source<'a> {
    pub s: Shard<'a>,
    pub groups: Vec<format::Group>,
    pub by_group: Vec<Vec<Old<'a>>>,
    /// Pages of placements, by group.
    pub batches: FxHashMap<u32, &'a [u8]>,
    /// By model.
    reach: Vec<Reach>,
    /// Coarser groups as the old file has them, then the top groups of the models that a batch places.
    parents: Vec<Vec<u16>>,
    /// By model: the places where a copy of it has so many lamps about that the renderer leaves some out.
    crowds: Vec<Vec<Crowd>>,
    form: Form,
}

/// A place where a model stands among many lamps, and those that may reach it, by their numbers.
struct Crowd {
    turn: Affine3A,
    big: f32,
    lamps: Vec<usize>,
}

impl<'a> Source<'a> {
    /// How fine a cluster's places are: as the error of what it stands for, wherever they are finer than that.
    pub fn metres(&self, c: &format::Cluster) -> f64 {
        match c.source {
            NONE => 1.0 / 1024.0,
            s => (self.groups[s as usize].error as f64 / 8.0).clamp(1.0 / 1024.0, 1.0),
        }
    }
    pub fn new(file: &'a [u8], pages: &'a [u8]) -> Result<Self, String> {
        let s = Shard::parse(file).map_err(|e| e.to_string())?;
        let t = &s.tables;
        let groups: Vec<format::Group> = t.groups.iter().copied().collect();
        if groups.len() >= u16::MAX as usize {
            return Err(format!("{} groups; a zone may have {}", groups.len(), u16::MAX - 1));
        }
        let mut by_group: Vec<Vec<Old>> = groups.iter().map(|_| vec![]).collect();
        let mut batches = FxHashMap::default();
        let page = |i: u32| &pages[i as usize * PAGE_SIZE..][..PAGE_SIZE];
        for (i, e) in t.pages.iter().enumerate() {
            let bytes = page(i as u32);
            match e.kind {
                page_kind::GEOMETRY => {
                    let p = Page::parse(bytes).map_err(|e| e.to_string())?;
                    let near = match e.near_page {
                        NONE => None,
                        n => Some(Page::parse_near(page(n)).map_err(|e| e.to_string())?),
                    };
                    for c in p.clusters {
                        let tris = &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize];
                        let still = groups[c.group as usize].error == NEVER;
                        by_group[c.group as usize].push(Old { c, points: p.points, near, tris, still });
                    }
                }
                page_kind::INSTANCES => {
                    batches.insert(e.first_group, bytes);
                }
                _ => {}
            }
        }
        let mut parents: Vec<Vec<u16>> =
            groups.iter().map(|g| t.parents(g).iter().map(|&p| p as u16).collect()).collect();
        let mut reach = vec![Reach { least: f32::MAX, low: [f32::MAX; 3], high: [f32::MIN; 3], ..Default::default() }; t.models.len()];
        let mut numbers: Vec<_> = batches.keys().copied().collect();
        numbers.sort_unstable();
        for b in numbers {
            let g = &groups[b as usize];
            let (runs, list) = Page::parse_instances(batches[&b]).map_err(|e| e.to_string())?;
            for r in runs {
                let to = &mut reach[r.model as usize];
                for i in &list[r.first as usize..][..r.count as usize] {
                    let big = i.scale.map(|v| half::decode(v).abs()).into_iter().fold(0.0, f32::max);
                    (to.big, to.least) = (to.big.max(big), to.least.min(big));
                }
                for k in 0..3 {
                    to.low[k] = to.low[k].min(g.sphere[k] - g.sphere[3]);
                    to.high[k] = to.high[k].max(g.sphere[k] + g.sphere[3]);
                }
                to.error = to.error.max(g.error);
                let top = t.models[r.model as usize].top;
                if top != NONE && !parents[b as usize].contains(&(top as u16)) {
                    parents[b as usize].push(top as u16);
                }
            }
        }
        for (m, r) in reach.iter_mut().enumerate() {
            if m == 0 {
                let h = s.root.header;
                *r = Reach { low: h.bounds_min, high: h.bounds_max, big: 1.0, least: 1.0, ..*r };
            } else if r.big == 0.0 {
                *r = Reach::default();
            }
        }
        let mut src = Self { s, groups, by_group, batches, reach, parents, crowds: vec![], form: Form::default() };
        src.crowds = src.crowds()?;
        Ok(src)
    }
    fn crowds(&self) -> Result<Vec<Vec<Crowd>>, String> {
        let mut size = vec![0f32; self.reach.len()];
        for o in self.by_group.iter().flatten() {
            let size = &mut size[self.groups[o.c.group as usize].model as usize];
            *size = size.max(Vec3::from(o.c.center).length() + o.c.radius);
        }
        let still = || self.s.lights.iter().enumerate().filter(|l| l.1.mover < 0);
        let mut crowds: Vec<Vec<Crowd>> = size.iter().map(|_| vec![]).collect();
        if still().count() > SHOWN {
            crowds[0].push(Crowd { turn: Affine3A::IDENTITY, big: 1.0, lamps: still().map(|l| l.0).collect() });
        }
        for b in self.batches.values() {
            let (runs, list) = Page::parse_instances(b).map_err(|e| e.to_string())?;
            for r in runs {
                for i in &list[r.first as usize..][..r.count as usize] {
                    let scale = Vec3::from(i.scale.map(half::decode));
                    let big = scale.abs().max_element();
                    // More than any new ball needs, so that no lamp is missing here.
                    let wide = size[r.model as usize] * big * 1.5 + 4.0;
                    let near = |l: &format::Light| Vec3::from(l.pos).distance(i.pos.into()) < l.range + wide;
                    let lamps: Vec<usize> = still().filter(|l| near(l.1)).map(|l| l.0).collect();
                    if lamps.len() > SHOWN {
                        let [x, y, z] = i.rot.map(|v| v as f32 / 32767.0);
                        let turn = Quat::from_xyzw(x, y, z, (1.0 - x * x - y * y - z * z).max(0.0).sqrt());
                        let turn = Affine3A::from_scale_rotation_translation(scale, turn, i.pos.into());
                        crowds[r.model as usize].push(Crowd { turn, big, lamps });
                    }
                }
            }
        }
        Ok(crowds)
    }
    /// How far a cluster's shader may move its points, as `cull.wgsl` counts it.
    fn moved(&self, o: &Old<'_>) -> f32 {
        let shader = self.s.materials.get(o.c.material as usize).filter(|_| o.c.material != BAKED).map(|m| m.shader);
        let f = shader.and_then(|f| self.s.shader_functions.get(f as usize));
        if f.is_some_and(|f| f.flags & 1 != 0) { 2.0 } else { 0.0 }
    }
    fn crowds_of(&self, o: &Old<'_>) -> &[Crowd] {
        &self.crowds[self.groups[o.c.group as usize].model as usize]
    }
    /// The lamps that the renderer picks for a cluster with this ball in one place, by their numbers: the first
    /// eight that reach it.
    fn picked<'b>(&'b self, c: &'b Crowd, [x, y, z, r]: [f32; 4], moved: f32) -> impl Iterator<Item = usize> + 'b {
        let (at, r) = (c.turn.transform_point3([x, y, z].into()), r * c.big + moved);
        let reach = move |l: &usize| {
            let l = &self.s.lights[*l];
            Vec3::from(l.pos).distance_squared(at) < (l.range + r) * (l.range + r)
        };
        c.lamps.iter().copied().filter(reach).take(SHOWN)
    }
    /// Whether it picks the same ones, in the same order, for a cluster with this ball as with its old one,
    /// wherever it stands.
    pub fn same_lamps(&self, o: &Old<'_>, ball: [f32; 4]) -> bool {
        let (moved, [x, y, z]) = (self.moved(o), o.c.center);
        self.crowds_of(o).iter().all(|c| self.picked(c, [x, y, z, o.c.radius], moved).eq(self.picked(c, ball, moved)))
    }
    /// How much brighter or darker any of its points gets by the lamps picked for this ball, in 255ths of the
    /// picture: 0 if they are the same ones, otherwise at least a little more than 0.
    pub fn lamps_off(&self, o: &Old<'_>, ball: [f32; 4]) -> f32 {
        let (moved, [x, y, z]) = (self.moved(o), o.c.center);
        let space = &self.s.spaces[o.c.space as usize];
        let mut most = 0f32;
        for c in self.crowds_of(o) {
            let was: Vec<usize> = self.picked(c, [x, y, z, o.c.radius], moved).collect();
            let now: Vec<usize> = self.picked(c, ball, moved).collect();
            if was == now {
                continue;
            }
            most = most.max(0.01);
            if o.c.flags & cluster_flags::UNLIT != 0 {
                continue;
            }
            let straight = c.turn.matrix3.inverse().transpose();
            for q in o.own() {
                let at = Vec3::from(o.c.origin) + Vec3::from(q.pos().map(|v| v as f32)) * 2f32.powi(-(o.c.grid_log2 as i32));
                let at = c.turn.transform_point3(at);
                let normal = encode_normal((straight * Vec3::from(decode_normal(q.normal()))).normalize_or(Vec3::Y).into());
                let shine = |l: &[usize]| {
                    let falls = falling(space, l.iter().map(|&l| &self.s.lights[l]), self.s.live, at.into(), normal, q.light());
                    let color = q.color();
                    std::array::from_fn::<f32, 3, _>(|k| {
                        let v = decode_channel(color[k]) * falls[k] * space.sun_col[3].max(0.01);
                        (v / (v + 1.0)).max(0.0).sqrt() * 255.0
                    })
                };
                let (a, b) = (shine(&was), shine(&now));
                most = (0..3).map(|k| (a[k] - b[k]).abs()).fold(most, f32::max);
            }
        }
        most
    }
    /// Copies of it stand in many places, so nothing about its light can be finished.
    fn copied(&self, g: u32) -> bool {
        self.groups[g as usize].model > 0 || !self.form.frozen
    }
    /// From how near a cluster can be seen, in metres.
    pub fn from(&self, c: &format::Cluster) -> f32 {
        if c.source == NONE { 0.0 } else { self.until(c.source) }
    }
    /// How far away a group's coarser form takes its place, in metres.
    pub fn until(&self, g: u32) -> f32 {
        let g = &self.groups[g as usize];
        let size = if g.model > 0 { self.reach[g.model as usize].big } else { 1.0 };
        g.error * size * format::lod::K_OVER_LIMIT
    }
    /// A cluster's material and flags in the zone file. One that is seen only from where all shapes have the baked
    /// look comes without what its own look needs. That would be wrong while finer steps load, so it says it has the
    /// baked look.
    fn shown(&self, g: u32, o: &Old<'_>) -> (u16, u32) {
        let own = (o.c.material, o.c.flags);
        let step = self.groups[g as usize].tier;
        let apart = if self.copied(g) { step >= FAR_STEP } else { step > LIT_STEP };
        let far = apart && self.from(o.c) >= LIVE_REACH && self.form.frozen;
        match self.s.materials.get(o.c.material as usize) {
            // Without finished light, a plain surface looks no different.
            Some(m) if far && (m.alpha == alpha::OPAQUE || m.alpha == alpha::MASK) && (!self.copied(g) || o.has_uv() || m.kind != 0) => {
                (BAKED, o.c.flags & !(cluster_flags::HAS_UV | cluster_flags::MASK))
            }
            _ => own,
        }
    }
    /// The parts of a cluster in its group's pack, and in the near part.
    fn parts(&self, g: u32, o: &Old<'_>) -> [u8; 2] {
        use parts::*;
        let step = self.groups[g as usize].tier;
        let own_look = o.c.material != BAKED;
        let author = own_look && o.near.is_some();
        let extra = author && (0..o.own().len()).any(|i| {
            [o.c.first_point as usize + i, o.target(i)].iter().any(|&p| o.near(p)[4..].iter().any(|v| *v != 0.0))
        });
        let live = if o.has_uv() && own_look { UV } else { 0 }
            | if author { AUTHOR } else { 0 }
            | if extra { EXTRA } else { 0 };
        let seen_near = self.from(o.c) < LIVE_REACH;
        if self.copied(g) {
            let mut base = NORMAL | LIGHT | COLOR;
            if !self.form.frozen {
                // Everything that the old page has, for whoever may read it. The share of ground has its place
                // beside the finished light.
                let mut ends = (0..o.own().len()).flat_map(|i| [o.c.first_point as usize + i, o.target(i)]);
                let ground = o.c.material == BAKED && !o.has_uv() && ends.any(|p| o.uv(p) != [0.0; 2]);
                base |= if o.has_uv() { UV } else { 0 } | if ground { LIT } else { 0 };
            }
            // What the group has itself its near part leaves out: a reader takes it from there.
            return if step < FAR_STEP { [base | live, 0] } else { [base, if seen_near { live & !base } else { 0 }] };
        }
        // From step 3 on the finished light holds the baked colour too.
        let live = live | NORMAL | LIGHT | if author && (step >= LIT_STEP || self.form.near_first) { 0 } else { COLOR };
        match step {
            ..LIT_STEP => [live, 0],
            LIT_STEP => [live | LIT, 0],
            _ => [LIT, if seen_near { live } else { 0 }],
        }
    }
    /// The light that leaves a point for good: sun, sky and lamps on a matt surface, and what glows. As
    /// `shade.wgsl` has it, with exposure and before fog. Highlights are left out: they follow the eye.
    pub fn finished(&self, o: &Old<'_>, p: usize, lamps: &[&format::Light]) -> [u8; 4] {
        self.finished_as(o, o.c.material, p, lamps)
    }
    /// The same if the point had another material.
    pub fn finished_as(&self, o: &Old<'_>, material: u16, p: usize, lamps: &[&format::Light]) -> [u8; 4] {
        let s = &self.s.spaces[o.c.space as usize];
        let q = &o.points[p];
        let (falls, metal) = if o.c.flags & cluster_flags::UNLIT != 0 {
            ([0.0; 3], 0.0)
        } else {
            let metal = match self.s.materials.get(material as usize) {
                Some(m) if material != BAKED && m.kind == 0 => m.metal,
                _ => 0.0,
            };
            let at = Vec3::from(o.c.origin) + Vec3::from(q.pos().map(|v| v as f32)) * 2f32.powi(-(o.c.grid_log2 as i32));
            (falling(s, lamps.iter().copied(), self.s.live, at.into(), q.normal(), q.light()), metal)
        };
        let [r, g, b] = finish(q.color(), falls, metal, s.sun_col[3]);
        // A surface without a look of its own says in u how much it is ground.
        let ground = if o.c.material == BAKED && !o.has_uv() { o.uv(p)[0].clamp(0.0, 1.0) } else { 0.0 };
        [r, g, b, (ground * 63.0).round() as u8]
    }
    /// Whether the coarser form of a group has a point in this place that wears no picture.
    pub fn bare_above(&self, g: u32, at: [u32; 3]) -> bool {
        let coarse = self.parents[g as usize].iter().flat_map(|&p| &self.by_group[p as usize]);
        coarse.filter(|o| !o.has_uv()).any(|o| o.own().iter().any(|q| q.pos() == at))
    }
    /// The widest step of places on a texture in the groups that were made from this one, or the least there is.
    fn next_step(&self, g: u32) -> i8 {
        let coarse = self.parents[g as usize].iter().map(|&p| &self.by_group[p as usize]);
        let made = coarse.filter(|l| l.iter().any(|o| o.c.source == g));
        made.flatten().filter(|o| o.has_uv()).map(|o| uv_step(o, self.metres(o.c))).max().unwrap_or(i8::MIN)
    }
    /// Lamps that reach a cluster and stand still.
    pub fn lamps(&self, o: &Old<'_>) -> Vec<&format::Light> {
        let [x, y, z] = o.c.center;
        lamps_near(self.s.lights, o.c.space, [x, y, z, o.c.radius]).collect()
    }
    /// Those of them that the renderer adds up. Where many lamps stand close together, it leaves some out on large
    /// clusters, so an old file gets darker from afar.
    pub fn lamps_shown(&self, o: &Old<'_>) -> Vec<&format::Light> {
        let [x, y, z] = o.c.center;
        lamps_shown(self.s.lights, [x, y, z, o.c.radius]).map(|l| l.1).collect()
    }
}

fn color6(c: [u8; 4]) -> [u8; 4] {
    c.map(|v| ((v as u32 * 63 + 127) / 255) as u8)
}

/// How far a value that a zone's shader reads may be from the author's: what it means nobody knows here, so it
/// goes by its own size.
pub fn told(v: f32) -> f32 {
    (v.abs() * 0.01).max(0.002)
}

/// Lowest and highest of the values that a shader reads as they are, or for the extra ones a finer range where
/// even steps would lose small values beside large ones. Whole numbers stay whole.
fn ranges(points: impl Iterator<Item = (u8, [f32; 8])>) -> [[f32; 2]; 8] {
    let mut r = [[f32::MAX, f32::MIN]; 8];
    let mut whole = [true; 8];
    let mut extras: Vec<[f32; 4]> = Vec::new();
    for (has, v) in points {
        if has & parts::EXTRA != 0 {
            extras.push([v[4], v[5], v[6], v[7]]);
        }
        for k in 0..8 {
            if has & if k < 4 { parts::AUTHOR } else { parts::EXTRA } != 0 {
                r[k] = [r[k][0].min(v[k]), r[k][1].max(v[k])];
                whole[k] &= v[k].fract() == 0.0;
            }
        }
    }
    for k in 0..8 {
        if r[k][0] > r[k][1] {
            r[k] = [0.0; 2];
        } else if k >= 4 && whole[k] && r[k][1] - r[k][0] <= 1023.0 {
            r[k][1] = r[k][0] + 1023.0;
        } else if k >= 4 {
            r[k] = range(r[k], whole[k], extras.iter().map(|v| v[k - 4]));
        }
    }
    r
}
/// The range for the values of one kind that go from `even[0]` to `even[1]`: that, if it is fine enough for each.
fn range(even: [f32; 2], whole: bool, values: impl Iterator<Item = f32> + Clone) -> [f32; 2] {
    let off = |v: f32, r: [f32; 2]| (group::extra(group::put_extra(v, r), r) - v).abs();
    if values.clone().all(|v| off(v, even) <= if whole { 0.0 } else { told(v) }) {
        return even;
    }
    // Never worse than the even steps would be, whatever the value is for: a place, say, needs the same everywhere.
    let step = (even[1] - even[0]) / 1023.0 * 0.5;
    let least = values.clone().map(group::half_order).min().unwrap_or(0);
    let fine = |shift: u32| {
        let r = group::halves(shift, least >> shift);
        values.clone().all(|v| off(v, r) <= if whole { 0.0 } else { told(v).min(step) }).then_some(r)
    };
    (1..=group::MAX_SHIFT).rev().find_map(fine).unwrap_or(group::halves(0, least))
}
fn share(v: f32, [lo, hi]: [f32; 2]) -> f32 {
    if hi > lo { ((v - lo) / (hi - lo)).clamp(0.0, 1.0) } else { 0.0 }
}

/// A point of a coarser group, for finding what a finer one becomes.
struct There {
    group: u16,
    cluster: u32,
    point: u8,
    look: [u32; 2],
    uv: [f32; 2],
    material: u16,
}

/// What came out of the change that is worth a line in the report.
#[derive(Clone, Copy, Debug, Default)]
pub struct Sums {
    pub points: usize,
    pub triangles: usize,
    /// Triangles without area at every moment, left out.
    pub dropped: usize,
    pub aims: usize,
    /// Aims at a point in the right place that looks different, though a triangle with area ends there.
    pub other_look: usize,
    /// Points that go to a place where nothing coarser has a point: they get a hidden one.
    pub nowhere: usize,
    /// Clusters that the renderer lights with other lamps than before: more than eight reach them, and no ball that
    /// can be written chooses the same ones.
    pub other_lamps: usize,
    /// The most that this changes a point, in 255ths of the picture.
    pub lamps_off: f32,
    /// The largest such difference of a colour, in 255ths.
    pub worst_look: u8,
    /// KB on the card.
    pub kb: usize,
    pub near_kb: usize,
}
impl Sums {
    fn add(&mut self, o: &Self) {
        self.points += o.points;
        self.triangles += o.triangles;
        self.dropped += o.dropped;
        self.aims += o.aims;
        self.other_look += o.other_look;
        self.nowhere += o.nowhere;
        self.other_lamps += o.other_lamps;
        self.lamps_off = self.lamps_off.max(o.lamps_off);
        self.worst_look = self.worst_look.max(o.worst_look);
        self.kb += o.kb;
        self.near_kb += o.near_kb;
    }
}

/// Where each triangle goes, and which point is where.
struct Order {
    tris: Vec<[u8; 3]>,
    /// Old number of each point.
    points: Vec<u8>,
}

/// Puts triangles in an order in which most share an edge with one just seen, and points in the order of
/// first use. Leaves stay as they are: a shader counts corners in them.
fn order(tris: &[[u8; 3]], points: usize, loose: bool) -> Order {
    if loose {
        return Order { tris: tris.to_vec(), points: (0..points as u8).collect() };
    }
    let mut by: FxHashMap<(u8, u8), Vec<usize>> = FxHashMap::default();
    for (i, t) in tris.iter().enumerate() {
        for k in 0..3 {
            by.entry((t[k], t[(k + 1) % 3])).or_default().push(i);
        }
    }
    let turned = |t: [u8; 3], k: usize| [t[k], t[(k + 1) % 3], t[(k + 2) % 3]];
    let mut done = vec![false; tris.len()];
    let mut out: Vec<[u8; 3]> = Vec::with_capacity(tris.len());
    let mut edges: Vec<(u8, u8)> = Vec::new();
    let mut used = [false; 256];
    let mut next = 0;
    while out.len() < tris.len() {
        let beside = edges.iter().enumerate().rev().take(16).find_map(|(at, e)| {
            let i = *by.get(e)?.iter().find(|&&i| !done[i])?;
            let k = (0..3).find(|&k| (tris[i][k], tris[i][(k + 1) % 3]) == *e)?;
            Some((at, i, turned(tris[i], k)))
        });
        let (i, t) = match beside {
            Some((at, i, t)) => {
                edges.remove(at);
                (i, t)
            }
            None => {
                while done[next] {
                    next += 1;
                }
                // One that shares a point if there is one, with that point first.
                let i = (next..tris.len()).find(|&i| !done[i] && tris[i].iter().any(|&v| used[v as usize])).unwrap_or(next);
                let t = tris[i];
                let t = turned(t, (0..3).find(|&k| used[t[k] as usize]).unwrap_or(0));
                edges.push((t[1], t[0]));
                (i, t)
            }
        };
        done[i] = true;
        for v in t {
            used[v as usize] = true;
        }
        edges.push((t[0], t[2]));
        edges.push((t[2], t[1]));
        out.push(t);
    }
    let mut map = [u8::MAX; 256];
    let mut list = Vec::new();
    for v in out.iter_mut().flatten() {
        if map[*v as usize] == u8::MAX {
            map[*v as usize] = list.len() as u8;
            list.push(*v);
        }
        *v = map[*v as usize];
    }
    Order { tris: out, points: list }
}

/// A cluster without triangles. Its points look like points of cluster number `like`, whose page they are on.
struct Hidden {
    like: usize,
    points: Vec<usize>,
}
/// Finds or makes the place of point `p` of the page of cluster number `like`. Returns cluster and point.
fn hide(all: &mut Vec<Hidden>, list: &[Old<'_>], plan: &[Plan], like: usize, p: usize) -> (usize, usize) {
    let o = &list[like];
    let alike = |h: &Hidden| {
        let q = list[h.like].c;
        let parts = plan[h.like].parts[0] == plan[like].parts[0];
        parts && std::ptr::eq(list[h.like].points, o.points) && (q.material, q.space, q.flags) == (o.c.material, o.c.space, o.c.flags)
    };
    for (ci, h) in all.iter_mut().enumerate() {
        if alike(h) {
            if let Some(i) = h.points.iter().position(|&q| q == p) {
                return (ci, i);
            }
            if h.points.len() < format::MAX_CLUSTER_POINTS {
                h.points.push(p);
                return (ci, h.points.len() - 1);
            }
        }
    }
    all.push(Hidden { like, points: vec![p] });
    (all.len() - 1, 0)
}

/// Everything about how a cluster comes out, but for its aims.
struct Plan {
    order: Order,
    parts: [u8; 2],
    dropped: usize,
    /// By point, in the new order: it is in a triangle that has area at the end of the change.
    stays: Vec<bool>,
}

fn plan(src: &Source<'_>, g: u32) -> Vec<Plan> {
    let list = &src.by_group[g as usize];
    let one = |o: &Old<'_>| {
        let own = o.own();
        let end = |v: u8| (own[v as usize].pos(), o.points[o.target(v as usize)].pos());
        let tris: Vec<[u8; 3]> = o.tris.iter().map(|t| [t[0], t[1], t[2]]).collect();
        let flat = |t: &[u8; 3]| {
            let e = t.map(end);
            e[0] == e[1] || e[1] == e[2] || e[0] == e[2]
        };
        let loose = o.c.flags & cluster_flags::LOOSE != 0;
        let kept: Vec<[u8; 3]> = tris.iter().filter(|t| loose || !flat(t)).copied().collect();
        // A cluster can't be empty.
        let kept = if kept.is_empty() { tris.clone() } else { kept };
        let dropped = tris.len() - kept.len();
        let order = order(&kept, own.len(), loose);
        let mut stays = vec![false; order.points.len()];
        for t in &order.tris {
            let e = t.map(|v| end(order.points[v as usize]).1);
            if e[0] != e[1] && e[1] != e[2] && e[0] != e[2] {
                t.iter().for_each(|&v| stays[v as usize] = true);
            }
        }
        Plan { order, parts: src.parts(g, o), dropped, stays }
    };
    list.iter().map(one).collect()
}

/// The unit in which a cluster's places take the fewest bits, and that many steps of the grid as log2.
fn unit(places: &[[i32; 3]]) -> u32 {
    let bits = |v: i32| 32 - (v as u32).leading_zeros();
    let cost = |s: u32| {
        let mut all = 0;
        for k in 0..3 {
            let (lo, hi) = places.iter().fold((i32::MAX, i32::MIN), |a, p| (a.0.min(p[k] >> s), a.1.max(p[k] >> s)));
            all += bits(hi - lo) * places.len() as u32;
        }
        let fine = |p: &[i32; 3]| p.iter().map(|v| s.saturating_sub(v.trailing_zeros())).max().unwrap_or(0);
        let most = places.iter().map(fine).max().unwrap_or(0);
        if most > 0 {
            all += places.len() as u32 + places.iter().filter(|p| fine(p) > 0).count() as u32 * 3 * most;
        }
        all
    };
    (0..=16).min_by_key(|&s| (cost(s), std::cmp::Reverse(s))).unwrap_or(0)
}

/// A cone with its axis in two bytes. The axis moves a little, so the cone gets wider by as much.
fn cone(c: [i8; 4]) -> [i8; 3] {
    let old = Vec3::new(c[0] as f32, c[1] as f32, c[2] as f32);
    if c[3] == 127 || old == Vec3::ZERO {
        return [0, 0, group::NO_CONE];
    }
    let axis = format::point::encode_normal(old.normalize().to_array());
    let new = Vec3::from(decode_normal(axis));
    let least = (c[3] as f32 / old.length()).clamp(-1.0, 1.0);
    let wide = least.asin() + old.normalize().dot(new).clamp(-1.0, 1.0).acos();
    if wide >= std::f32::consts::FRAC_PI_2 {
        return [0, 0, group::NO_CONE];
    }
    match (wide.sin() * 127.0 + 0.5).ceil() {
        v if v >= 127.0 => [0, 0, group::NO_CONE],
        v => [axis[0], axis[1], v as i8],
    }
}

/// The part of a point's look that is the same in base and near part, by `has`.
fn look(src: &Source<'_>, o: &Old<'_>, p: usize, has: u8, uv: i8, r: &[[f32; 2]; 8], lamps: &[&format::Light]) -> Point {
    let q = &o.points[p];
    let mut out = Point::default();
    let on = |part| has & part != 0;
    if on(parts::NORMAL) {
        out.normal = q.normal().map(|v| (v as f32 * 63.0 / 127.0).round().clamp(-63.0, 63.0) as i8);
    }
    if on(parts::LIGHT) {
        out.light = q.light().map(|v| ((v as u32 * 31 + 127) / 255) as u8);
    }
    if on(parts::UV) {
        out.uv = o.uv(p).map(|v| (v * 2f64.powi(-(uv as i32))).round() as i32);
    }
    if on(parts::COLOR) {
        out.color = color6(q.color());
    }
    if on(parts::LIT) {
        out.lit = src.finished(o, p, lamps);
        if !src.form.frozen {
            // Finished light has no use here. See `format::far` for the first two.
            let [a, b] = o.kept(p);
            out.lit = [a, b, 0, out.lit[3]];
        }
    }
    if on(parts::AUTHOR | parts::EXTRA) {
        let v = o.near(p);
        if on(parts::AUTHOR) {
            out.author = std::array::from_fn(|k| (share(v[k], r[k]).sqrt() * 255.0).round() as u8);
        }
        if on(parts::EXTRA) {
            out.extra = std::array::from_fn(|k| group::put_extra(v[4 + k], r[4 + k]));
        }
    }
    out
}

/// Log2 of the step for u and v: as large as what the cluster's places may be off by, laid on the texture.
pub(crate) fn uv_step(o: &Old<'_>, metres: f64) -> i8 {
    let mut wrap: Vec<f64> = Vec::new();
    for t in o.tris {
        let at = |v: u8| o.c.first_point as usize + v as usize;
        for (a, b) in [(t[0], t[1]), (t[1], t[2]), (t[2], t[0])] {
            let (p, q) = (o.points[at(a)].pos(), o.points[at(b)].pos());
            let d = (0..3).map(|k| (p[k] as f64 - q[k] as f64).powi(2)).sum::<f64>().sqrt() * 2f64.powi(-(o.c.grid_log2 as i32));
            let (p, q) = (o.uv(at(a)), o.uv(at(b)));
            let u = (p[0] - q[0]).hypot(p[1] - q[1]);
            if d > 0.0 && u > 0.0 {
                wrap.push(u / d);
            }
        }
    }
    wrap.sort_by(f64::total_cmp);
    wrap.get(wrap.len() * 9 / 10).map_or(-10, |w| (w * metres).log2().floor().clamp(-14.0, -4.0) as i8)
}

/// Texels of a texture that a metre of a cluster wears, by the streamer's rule. None: all over the zone.
fn texels(o: &Old<'_>) -> Option<f64> {
    let (mut metres, mut units) = (0.0f64, 0.0f64);
    let grid = 2f64.powi(-(o.c.grid_log2 as i32));
    for t in o.tris {
        let v = [t[0], t[1], t[2]].map(|v| o.c.first_point as usize + v as usize);
        let p = v.map(|v| glam::DVec3::from(o.points[v].pos().map(|c| c as f64)) * grid);
        metres += (p[1] - p[0]).cross(p[2] - p[0]).length();
        let q = v.map(|v| glam::DVec2::from(o.uv(v)));
        units += (q[1] - q[0]).perp_dot(q[2] - q[0]).abs();
    }
    (o.has_uv() && metres > 0.0 && units > 0.0).then(|| units / metres)
}

/// The textures that a group wears, each with the finest mip that can show on it.
fn worn(src: &Source<'_>, g: u32) -> Vec<Worn> {
    let pixels = format::lod::K_OVER_LIMIT as f64 * 1.7;
    let mut out: Vec<Worn> = Vec::new();
    for o in &src.by_group[g as usize] {
        let Some(m) = src.s.materials.get(o.c.material as usize).filter(|_| o.c.material != BAKED) else { continue };
        let laid = texels(o);
        for &t in m.textures.iter().filter(|&&t| t != NONE) {
            let Some(row) = src.s.textures.get(t as usize) else { continue };
            let size = row.width.max(row.height) as f64;
            let a_metre = match laid {
                Some(u) => (u * row.width as f64 * row.height as f64).sqrt() / STRETCH,
                None if row.flags & 2 != 0 => 100.0,
                None => size / 500.0,
            };
            // Texels under a pixel's width from the nearest it is seen from.
            let mip = (a_metre * src.from(o.c) as f64 / pixels).max(1.0).log2().floor() as u8;
            let mip = mip.min((row.mips.max(1) - 1) as u8);
            match out.iter_mut().find(|w| w.texture as u32 == t) {
                Some(w) => w.mip = w.mip.min(mip),
                None => out.push(Worn { texture: t as u16, mip }),
            }
        }
    }
    out.sort_by_key(|w| w.texture);
    out
}

/// One group in the new form, with its near part if it has one.
fn renew_group(src: &Source<'_>, plans: &[Vec<Plan>], g: u32) -> Result<(Group, Option<Group>, Sums), String> {
    let row = &src.groups[g as usize];
    let list = &src.by_group[g as usize];
    let plan = &plans[g as usize];
    let bad = |what: &str| format!("group {g}: {what}");
    let mut sums = Sums::default();
    if list.is_empty() || list.len() > group::MAX_GROUP_CLUSTERS {
        return Err(bad(&format!("{} clusters; {} is the most", list.len(), group::MAX_GROUP_CLUSTERS)));
    }
    // Everything that a point of it could become, by place: points of its coarser form, then its own.
    let mut there: FxHashMap<[u32; 3], Vec<There>> = FxHashMap::default();
    if row.error != NEVER {
        let coarse = src.parents[g as usize].iter().filter(|&&p| src.groups[p as usize].model == row.model);
        for group in std::iter::once(g as u16).chain(coarse.copied()) {
            for (ci, (o, p)) in src.by_group[group as usize].iter().zip(&plans[group as usize]).enumerate() {
                for (pi, &was) in p.order.points.iter().enumerate() {
                    let at = o.c.first_point as usize + was as usize;
                    let q = &o.points[at];
                    there.entry(q.pos()).or_default().push(There {
                        group,
                        cluster: ci as u32,
                        point: pi as u8,
                        look: [q.0[2], q.0[3]],
                        uv: o.uv(at).map(|v| v as f32),
                        material: o.c.material,
                    });
                }
            }
        }
    }
    let mut out = Group { textures: worn(src, g), ..Default::default() };
    let mut near = Group { kind: Kind::Near, ..Default::default() };
    let top = src.parents[g as usize].is_empty();
    let values = |which: usize| {
        let points = list.iter().zip(plan).flat_map(move |(o, p)| {
            // Only of points themselves: no renderer reads such a value of an end, and old pages have zeros there.
            p.order.points.iter().map(move |&v| (p.parts[which], o, o.c.first_point as usize + v as usize))
        });
        ranges(points.filter(|v| v.0 & (parts::AUTHOR | parts::EXTRA) != 0).map(|(has, o, p)| (has, o.near(p))))
    };
    (out.ranges, near.ranges) = (values(0), values(1));
    let mut slots = Vec::new();
    // Clusters without triangles, for points of the far record: what the zone's top group becomes.
    let mut hidden: Vec<Hidden> = Vec::new();
    let coarser = std::cell::OnceCell::new();
    // By group and cluster: the step of its places on a texture.
    let steps = std::cell::RefCell::new(FxHashMap::default());
    for (oi, (o, p)) in list.iter().zip(plan).enumerate() {
        let c = o.c;
        let grid = c.grid_log2 as i32;
        // Whole steps of the grid from the model's own middle.
        let origin: [f64; 3] = std::array::from_fn(|k| c.origin[k] as f64 * 2f64.powi(grid));
        if origin.iter().any(|v| v.fract() != 0.0 || v.abs() > 1e9) {
            return Err(bad("its grid doesn't start at a whole step"));
        }
        let place = |q: &format::Point| -> [i32; 3] { std::array::from_fn(|k| origin[k] as i32 + q.pos()[k] as i32) };
        let places: Vec<[i32; 3]> = p.order.points.iter().map(|&v| place(&o.own()[v as usize])).collect();
        let shift = unit(&places);
        let unit = (shift as i32 - grid) as i8;
        let uv = uv_step(o, src.metres(c));
        let lamps = if (p.parts[0] | p.parts[1]) & parts::LIT != 0 { src.lamps(o) } else { vec![] };
        let mut points = Vec::with_capacity(places.len());
        let mut moves = false;
        for ((at, &was), &stays) in places.iter().zip(&p.order.points).zip(&p.stays) {
            let i = c.first_point as usize + was as usize;
            let mut q = look(src, o, i, p.parts[0], uv, &out.ranges, &lamps);
            let step = uv;
            let fine = at.iter().map(|v| shift.saturating_sub(v.trailing_zeros())).max().unwrap_or(0);
            q.place = at.map(|v| v >> shift);
            q.fine_bits = fine as u8;
            q.fine = at.map(|v| ((v & ((1 << shift) - 1)) >> (shift - fine)) as u16);
            q.aim = NO_AIM;
            // What it becomes.
            let t = o.target(was as usize);
            let (from, to) = (&o.points[i], &o.points[t]);
            if from.look() != to.look() {
                moves = true;
                sums.aims += 1;
                let want = [to.0[2], to.0[3]];
                let uv = o.uv(t).map(|v| v as f32);
                let apart = |a: &There| -> ([u32; 3], u32) {
                    let d = |a: u32, b: u32| a.to_le_bytes().iter().zip(b.to_le_bytes()).map(|(a, b)| a.abs_diff(b) as u32).max().unwrap_or(0);
                    let color = d(a.look[0], want[0]).max(d(a.look[1] >> 16, want[1] >> 16));
                    let n = Vec3::from(decode_normal([a.look[1] as i8, (a.look[1] >> 8) as i8]));
                    let m = Vec3::from(decode_normal([want[1] as i8, (want[1] >> 8) as i8]));
                    let turned = n.dot(m).clamp(-1.0, 1.0).acos().to_degrees().round() as u32;
                    // A surface without a look of its own says in u how much it is ground, and reads its end's u as that
                    // too, whatever the end belongs to.
                    let bare = c.material == BAKED && !o.has_uv();
                    let ground = if bare { ((a.uv[0] - uv[0]).abs() * 255.0).round() as u32 } else { 0 };
                    let shares = |v: f32| format::far::split((v * 4096.0).round() as i32);
                    let kept = if bare { shares(a.uv[1]).iter().zip(shares(uv[1])).map(|(a, b)| a.abs_diff(b) as u32 * 4).max().unwrap_or(0) } else { 0 };
                    let slid = if o.has_uv() { (a.uv[0] - uv[0]).hypot(a.uv[1] - uv[1]).min(1e3) } else { 0.0 };
                    // The look counts first. Coordinates of another material mean nothing.
                    let other = a.material != c.material;
                    ([color + turned + ground + kept, other as u32, if other { 0 } else { (slid * 1024.0) as u32 }], color)
                };
                // The nearest look. Of equals the first, which is in its own group if it can be: a page then has one
                // point less.
                let best = there.get(&to.pos()).and_then(|l| l.iter().map(|a| (apart(a), a)).min_by_key(|a| a.0.0));
                // The far record is in no group. And pieces that vanish may shrink to a spot of their own.
                // The picture slides towards an end long before it is reached, so it has to be the right one: what is off
                // here comes on top of the rounding. The author's values don't slide, so an end needs none.
                let near = |b: &(([u32; 3], u32), &There)| src.form.frozen || b.0.0[0] == 0;
                // And in the right place on its texture, as finely as the group's coarser form is rounded. A corner of
                // another group's can lie there too, with much coarser steps than those. Not where the coarser form
                // has no picture, then the old end lay nowhere.
                let slides = |a: &There| {
                    let next = &src.by_group[a.group as usize][a.cluster as usize];
                    if !o.has_uv() || !next.has_uv() {
                        return false;
                    }
                    let mut steps = steps.borrow_mut();
                    let step_there = *steps.entry((a.group, a.cluster)).or_insert_with(|| uv_step(next, src.metres(next.c)));
                    let unit = 2f32.powi(step_there as i32);
                    let slid = (0..2).map(|k| ((a.uv[k] / unit).round() * unit - uv[k]).abs()).fold(0.0, f32::max);
                    let over = |step: i8| slid > 0.5 * 2f32.powi(step as i32);
                    over(step) && over(*coarser.get_or_init(|| src.next_step(g))) && !src.bare_above(g, to.pos())
                };
                let fits = best.as_ref().is_some_and(|b| near(b) && (!top || b.1.look == want) && (src.form.frozen || !slides(b.1)));
                let Some(((_, color), best)) = best.filter(|_| fits) else {
                    sums.nowhere += 1;
                    let (ci, pi) = hide(&mut hidden, list, plan, oi, t);
                    let (slot, cluster) = slot_for(&mut slots, g as u16, g as u16, list.len() + ci)
                        .ok_or_else(|| bad("too many clusters"))?;
                    q.aim = aim(slot, cluster, pi as u16);
                    points.push(q);
                    continue;
                };
                if best.look != want && stays {
                    sums.other_look += 1;
                    sums.worst_look = sums.worst_look.max(color.min(255) as u8);
                }
                let (slot, cluster) = slot_for(&mut slots, g as u16, best.group, best.cluster as usize)
                    .ok_or_else(|| bad("its points lead to more groups than it has room for"))?;
                q.aim = aim(slot, cluster, best.point as u16);
            }
            points.push(q);
        }
        let (material, flags) = src.shown(g, o);
        let mut cluster = Cluster {
            first_point: out.points.len() as u32,
            first_corner: out.corners.len() as u32,
            points: points.len() as u8,
            triangles: p.order.tris.len() as u8,
            parts: p.parts[0] | if moves { parts::AIM } else { 0 },
            space: c.space,
            material,
            source: if c.source == NONE { NO_SOURCE } else { c.source as u16 },
            unit,
            uv_unit: uv,
            flags,
            cone: cone(c.cone),
            ..Default::default()
        };
        let step = 2f64.powi(-grid);
        let ends = p.order.points.iter().map(|&v| {
            place(&o.points[o.target(v as usize)]).map(|v| v as f64 * step)
        });
        cluster.enclose(&points, ends.clone()).ok_or_else(|| bad("a cluster's ball is too large to write"))?;
        // The first eight lamps that reach the ball light it, so where more do, the ball has to pick the same ones as
        // before, or other lamps go out than those one knows.
        let mut off = keep_lamps(src, o, &mut cluster, &points, ends.clone());
        // A ball's middle is written within the box round its cluster's own points. Where they all slide far to one side,
        // the middle that it had lies outside, and no ball will do. So one point more goes there, which no triangle uses.
        let middle = off > LAMPS_OFF && points.len() < format::MAX_CLUSTER_POINTS;
        if middle {
            let place = o.c.center.map(|v| (v as f64 / 2f64.powi(unit as i32)).round() as i32);
            points.push(Point { place, aim: NO_AIM, fine: [0; 3], fine_bits: 0, ..points[0] });
            cluster.points += 1;
            cluster.enclose(&points, ends.clone()).ok_or_else(|| bad("a cluster's ball is too large to write"))?;
            off = keep_lamps(src, o, &mut cluster, &points, ends);
        }
        sums.other_lamps += (off > 0.0) as usize;
        sums.lamps_off = sums.lamps_off.max(off);
        if !moves {
            for q in &mut points {
                q.aim = 0;
            }
        }
        sums.points += points.len();
        sums.triangles += p.order.tris.len();
        sums.dropped += p.dropped;
        out.points.append(&mut points);
        out.corners.extend(p.order.tris.iter().flatten());
        out.clusters.push(cluster);

        let live = p.parts[1];
        let first_point = near.points.len() as u32;
        if live != 0 {
            near.points.extend(p.order.points.iter().map(|&v| look(src, o, c.first_point as usize + v as usize, live, uv, &near.ranges, &lamps)));
            if middle {
                near.points.push(near.points[first_point as usize]);
            }
        }
        near.clusters.push(Cluster {
            first_point,
            points: (near.points.len() - first_point as usize) as u8,
            parts: live,
            uv_unit: uv,
            ..Default::default()
        });
    }
    for h in &hidden {
        let o = &list[h.like];
        let has = match plan[h.like].parts[0] {
            has if has & parts::COLOR != 0 => has & !(parts::AUTHOR | parts::EXTRA),
            has => has,
        };
        let like = out.clusters[h.like];
        let grid = o.c.grid_log2 as i32;
        let places: Vec<[i32; 3]> = h.points.iter().map(|&p| {
            std::array::from_fn(|k| (o.c.origin[k] as f64 * 2f64.powi(grid)) as i32 + o.points[p].pos()[k] as i32)
        }).collect();
        let lamps = if has & parts::LIT != 0 { src.lamps(o) } else { vec![] };
        let points: Vec<Point> = h.points.iter().zip(places).map(|(&p, place)| {
            Point { place, ..look(src, o, p, has, like.uv_unit, &out.ranges, &lamps) }
        }).collect();
        let mut c = Cluster {
            first_point: out.points.len() as u32,
            first_corner: out.corners.len() as u32,
            points: points.len() as u8,
            triangles: 0,
            parts: has,
            source: NO_SOURCE,
            unit: -grid as i8,
            cone: [0, 0, group::NO_CONE],
            ..like
        };
        c.enclose(&points, std::iter::empty()).ok_or_else(|| bad("a cluster's ball is too large to write"))?;
        out.points.extend(points);
        out.clusters.push(c);
        near.clusters.push(Cluster { first_point: near.points.len() as u32, uv_unit: like.uv_unit, ..Default::default() });
    }
    if out.clusters.len() > group::MAX_GROUP_CLUSTERS {
        return Err(bad("too many clusters"));
    }
    out.slots = slots;
    let near = (!near.points.is_empty()).then_some(near);
    Ok((out, near, sums))
}

/// The groups of a file that are leaves from a pack's numbers.
struct Tufts<'a> {
    table: &'a Table,
    /// By group.
    of: Vec<Option<Tuft>>,
    /// By plant and step's group there: its number in the file.
    group: Vec<Vec<u32>>,
    /// By plant: `Leaves::dyes`.
    dyes: Vec<Vec<[u8; 4]>>,
}
struct Tuft {
    plant: usize,
    bunch: usize,
    /// By cluster in the file: which of the bunch it is, and the other way round.
    order: Vec<usize>,
    at: Vec<usize>,
}

/// Shares out the bunches of all plants among the groups of these models, and gives what each group is. `plants` names
/// those that a group may be of, and `fits` says which bunch of one it is, of those that it `may` be. `group` gets the
/// numbers of the groups.
///
/// Two plants can have a bunch that is the same in both, or be the same altogether. So a model's groups are all of one
/// plant: a group that was told by itself would lead into the other model's. And the steps of one plant can look the same:
/// a single stem has nothing to become fewer. So a group is only what stands under the same bunch as in the file: `above`
/// gives the coarser group of its own model there, `leads` the bunch above a bunch of a plant. In a file the coarser
/// groups come first, so what is above one is told before it.
fn by_models(
    models: &[Vec<usize>],
    group: &mut [Vec<u32>],
    plants: impl Fn(usize) -> Vec<u32>,
    above: impl Fn(usize) -> Option<usize>,
    leads: impl Fn(usize, usize) -> Option<usize>,
    fits: impl Fn(usize, u32, &dyn Fn(usize) -> bool) -> Option<Tuft>,
) -> Vec<(usize, Tuft)> {
    let mut out: Vec<(usize, Tuft)> = vec![];
    let mut left = vec![];
    for groups in models {
        let whole = plants(groups[0]).into_iter().find_map(|n| {
            let free = group[n as usize].len() == groups.len() && group[n as usize].iter().all(|&g| g == NONE);
            let mut found: Vec<(usize, Tuft)> = Vec::with_capacity(groups.len());
            for &g in groups.iter().filter(|_| free) {
                let up = match above(g) {
                    Some(a) => Some(found.iter().find(|f| f.0 == a)?.1.bunch),
                    None => None,
                };
                let t = fits(g, n, &|k| leads(n as usize, k) == up && found.iter().all(|f| f.1.bunch != k))?;
                found.push((g, t));
            }
            free.then_some(found)
        });
        let Some(whole) = whole else {
            left.extend(groups);
            continue;
        };
        for (g, t) in whole {
            group[t.plant][t.bunch] = g as u32;
            out.push((g, t));
        }
    }
    // What is left stands with something else in its model, which can also be what is above it.
    for g in left {
        let up = above(g).map(|a| out.iter().find(|f| f.0 == a).map(|f| (f.1.plant, f.1.bunch)));
        let t = plants(g).into_iter().find_map(|n| {
            let under = |k: usize| match up {
                Some(Some((plant, bunch))) => plant == n as usize && leads(plant, k) == Some(bunch),
                // Nothing, or no leaves: only the last bunch of a plant leads nowhere.
                _ => leads(n as usize, k).is_none(),
            };
            fits(g, n, &|k| group[n as usize][k] == NONE && under(k))
        });
        if let Some(t) = t {
            group[t.plant][t.bunch] = g as u32;
            out.push((g, t));
        }
    }
    out
}

/// Finds the leaves of a pack in the file that was cooked from it. All of a plant have to be there.
fn find_leaves<'a>(src: &Source<'_>, table: &'a Table) -> Result<Tufts<'a>, String> {
    let mut out = Tufts {
        table,
        of: (0..src.groups.len()).map(|_| None).collect(),
        group: table.plants.iter().map(|p| vec![NONE; p.1.len()]).collect(),
        dyes: vec![],
    };
    // Which bunch of a plant a group is, of those that it `may` be.
    let fits = |g: usize, n: u32, may: &dyn Fn(usize) -> bool| -> Option<Tuft> {
        let list = &src.by_group[g];
        let places = |o: &Old<'_>| -> Vec<[i32; 3]> {
            let step = 2f64.powi(-(o.c.grid_log2 as i32));
            o.own().iter().map(|q| std::array::from_fn(|k| ((o.c.origin[k] as f64 + q.pos()[k] as f64 * step) * 1024.0).round() as i32)).collect()
        };
        let all: Vec<Vec<[i32; 3]>> = list.iter().map(places).collect();
        let &[a, b, c, ..] = &all[0][..] else { return None };
        table.find([a, b, c], all[0].len()).iter().filter(|l| l[0] == n).find_map(|&[n, k, _]| {
            let (plant, bunches) = &table.plants[n as usize];
            let b = &bunches[k as usize];
            if b.tufts.len() != list.len() || !may(k as usize) {
                return None;
            }
            let (form, scale) = (b.form(plant), b.unit() + 10);
            let same = |t: &crate::foliage::Tuft, all: &[[i32; 3]]| {
                let points = t.leaves.iter().flat_map(|l| {
                    let bent = l.bent(plant.tubes);
                    form.of(l.parts[part::KIND]).iter().map(move |c| bent.point(c, b.unit()).0.map(|v| v << scale))
                });
                t.leaves.len() * form.points == all.len() && points.eq(all.iter().copied())
            };
            let mut at = vec![usize::MAX; list.len()];
            let mut order = Vec::with_capacity(list.len());
            for (ci, p) in all.iter().enumerate() {
                // They mostly stand in the order that they were made in.
                let near = (0..b.tufts.len()).map(|i| (ci + i) % b.tufts.len());
                let i = near.into_iter().find(|&i| at[i] == usize::MAX && same(&b.tufts[i], p))?;
                at[i] = ci;
                order.push(i);
            }
            Some(Tuft { plant: n as usize, bunch: k as usize, order, at })
        })
    };
    let plants = |g: usize| -> Vec<u32> {
        let list = &src.by_group[g];
        let step = 2f64.powi(-(list[0].c.grid_log2 as i32));
        let first: Vec<[i32; 3]> = list[0].own().iter().take(3).map(|q| std::array::from_fn(|k| ((list[0].c.origin[k] as f64 + q.pos()[k] as f64 * step) * 1024.0).round() as i32)).collect();
        let &[a, b, c] = &first[..] else { return vec![] };
        let mut all: Vec<u32> = table.find([a, b, c], list[0].own().len()).iter().map(|l| l[0]).collect();
        all.dedup();
        all
    };
    let mut models = std::collections::BTreeMap::<u16, Vec<usize>>::new();
    for (g, _) in src.by_group.iter().enumerate().filter(|l| !l.1.is_empty() && src.groups[l.0].model > 0) {
        models.entry(src.groups[g].model).or_default().push(g);
    }
    let models: Vec<Vec<usize>> = models.into_values().collect();
    let above = |g: usize| src.parents[g].iter().map(|&p| p as usize).find(|&p| src.groups[p].model == src.groups[g].model);
    let leads = |n: usize, k: usize| table.plants[n].1[k].above;
    for (g, t) in by_models(&models, &mut out.group, plants, above, leads, fits) {
        out.of[g] = Some(t);
    }
    for (p, (plant, bunches)) in table.plants.iter().enumerate() {
        if let Some(b) = out.group[p].iter().position(|&g| g == NONE) {
            return Err(format!("group {b} of {} of leaves number {p}, step {}, isn't in this file: was it cooked from this pack?", bunches.len(), bunches[b].step));
        }
        // Any share that gives all the colours of the file will do, for a cook that knew one made them.
        let mut range = vec![[[0u32, 255]; 3]; plant.plain.corners.len() / plant.plain.points];
        let mut glows: Vec<Option<u8>> = vec![None; range.len()];
        for (b, &g) in bunches.iter().zip(&out.group[p]) {
            let Some(t) = &out.of[g as usize] else { continue };
            for (o, &i) in src.by_group[g as usize].iter().zip(&t.order) {
                for (l, q) in b.tufts[i].leaves.iter().zip(o.own().chunks(b.form(plant).points)) {
                    let (author, color) = (l.author(), q[0].color());
                    if *glows[l.parts[part::KIND] as usize].get_or_insert(color[3]) != color[3] {
                        return Err(format!("leaves of one kind of number {p} don't glow alike"));
                    }
                    for k in (0..3).filter(|&k| author[k] > 0) {
                        let (a, c) = (author[k] as u32, color[k] as u32 * 255);
                        let r = &mut range[l.parts[part::KIND] as usize][k];
                        *r = [r[0].max(c.saturating_sub(127).div_ceil(a)), r[1].min((c + 127) / a)];
                    }
                }
            }
        }
        if range.iter().flatten().any(|r| r[0] > r[1]) {
            return Err(format!("the baked colours of leaves number {p} don't come from one share for each kind"));
        }
        out.dyes.push(range.iter().zip(&glows).map(|(k, glow)| [k[0][0] as u8, k[1][0] as u8, k[2][0] as u8, glow.unwrap_or(0)]).collect());
    }
    Ok(out)
}

/// A group of leaves as numbers, and as they unfold.
fn leaf_group(src: &Source<'_>, all: &Tufts<'_>, g: u32, t: &Tuft) -> Result<(Leaves, Group, Sums), String> {
    let bad = |what: &str| format!("group {g}, leaves: {what}");
    let list = &src.by_group[g as usize];
    let (plant, bunches) = &all.table.plants[t.plant];
    let b = &bunches[t.bunch];
    let form = b.form(plant);
    let (material, flags) = src.shown(g, &list[0]);
    let space = list[0].c.space;
    if list.iter().any(|o| src.shown(g, o) != (material, flags) || o.c.space != space) {
        return Err(bad("they are of several materials"));
    }
    let mut l = Leaves {
        material,
        space,
        flags,
        unit: b.unit(),
        uv_unit: -12,
        textures: worn(src, g),
        triangles: form.triangles.clone(),
        corners: form.corners.clone(),
        kinds: (form.corners.len() / form.points) as u8,
        dyes: all.dyes[t.plant].clone(),
        tubes: plant.tubes,
        ..Default::default()
    };
    let above = b.above.map(|a| all.group[t.plant][a]);
    // Whoever reads it looks for that one only among those that the file has above this group.
    if let Some(a) = above.filter(|&a| !src.parents[g as usize].contains(&(a as u16))) {
        return Err(bad(&format!("they become group {a}, which isn't above them in the file")));
    }
    for (o, &i) in list.iter().zip(&t.order) {
        let tuft = &b.tufts[i];
        let source = if o.c.source == NONE { NO_SOURCE } else { o.c.source as u16 };
        l.rows.push(leaves::Row { leaves: tuft.leaves.len() as u8, source, ball: [0; 4] });
        l.leaves.extend(&tuft.leaves);
        for to in &tuft.goes {
            let Some(g2) = above else { return Err(bad("they become something that isn't there")) };
            let to_group = all.of[g2 as usize].as_ref().ok_or_else(|| bad("what they become are no leaves"))?;
            let (slot, cluster) = slot_for(&mut l.slots, g as u16, g2 as u16, to_group.at[to.cluster as usize]).ok_or_else(|| bad("too many slots"))?;
            let first = to.leaf as usize * plant.plain.points + to.point.map_or(0, usize::from);
            l.next.push(leaves::Next { aim: aim(slot, cluster, first as u16), ends: to.point.is_some() });
        }
    }
    let text = |e: format::Error| bad(&e.to_string());
    let mut out = Group::default();
    l.unfold(&mut out).map_err(text)?;
    let mut sums = Sums { points: out.points.len(), triangles: out.triangles(), ..Default::default() };
    let clusters = out.clusters.clone();
    for ((o, c), row) in list.iter().zip(clusters).zip(&mut l.rows) {
        let mut c = c;
        let step = 2f64.powi(-(o.c.grid_log2 as i32));
        let ends = (0..o.own().len()).map(|i| {
            let q = o.points[o.target(i)].pos();
            std::array::from_fn(|k| o.c.origin[k] as f64 + q[k] as f64 * step)
        });
        let points = out.points_of(&c);
        c.enclose(points, ends.clone()).ok_or_else(|| bad("a ball is too large to write"))?;
        let off = keep_lamps(src, o, &mut c, points, ends);
        if off > LAMPS_OFF {
            return Err(bad("no ball has the same lamps"));
        }
        sums.other_lamps += (off > 0.0) as usize;
        sums.lamps_off = sums.lamps_off.max(off);
        sums.aims += if l.next.is_empty() { 0 } else { points.len() };
        row.ball = c.ball;
    }
    l.unfold(&mut out).map_err(text)?;
    Ok((l, out, sums))
}

/// Which panels of the pack a group of the file is, and for each of their clusters its number in the file. None if it is none.
fn find_panels<'t>(src: &Source<'_>, table: &'t crate::panels::Table, g: u32) -> Option<(&'t Panels, Vec<usize>)> {
    let list = &src.by_group[g as usize];
    if table.said.is_empty() || src.groups[g as usize].model == 0 {
        return None;
    }
    let place = |o: &Old<'_>, q: &format::Point| -> [i32; 3] {
        let step = 2f64.powi(-(o.c.grid_log2 as i32));
        std::array::from_fn(|k| ((o.c.origin[k] as f64 + q.pos()[k] as f64 * step) * 1024.0).round() as i32)
    };
    let own = list.first()?;
    let &[a, b, c, ..] = own.own() else { return None };
    table.find([a, b, c].map(|q| place(own, &q)), own.own().len()).iter().find_map(|&n| {
        let p = &table.said[n as usize];
        let mut made = Group::default();
        p.unfold(&mut made).ok().filter(|_| made.clusters.len() == list.len())?;
        let mut at: FxHashMap<([[i32; 3]; 3], usize), Vec<usize>> = FxHashMap::default();
        for (i, o) in list.iter().enumerate() {
            let &[a, b, c, ..] = o.own() else { return None };
            at.entry(([a, b, c].map(|q| place(o, &q)), o.own().len())).or_default().push(i);
        }
        let order = made.clusters.iter().map(|c| {
            let points = made.points_of(c);
            let l = at.get_mut(&([0, 1, 2].map(|k| points[k].place), points.len()))?;
            let i = l.iter().position(|&i| list[i].own().iter().zip(points).all(|(q, p)| place(&list[i], q) == p.place))?;
            Some(l.swap_remove(i))
        });
        Some((p, order.collect::<Option<Vec<_>>>()?))
    })
}

/// A group of panels as numbers, and as they unfold.
fn panel_group(src: &Source<'_>, g: u32, (said, order): (&Panels, Vec<usize>)) -> Result<(Panels, Group, Sums), String> {
    let bad = |what: &str| format!("group {g}, panels: {what}");
    let list = &src.by_group[g as usize];
    let (material, flags) = src.shown(g, &list[0]);
    let space = list[0].c.space;
    if list.iter().any(|o| src.shown(g, o) != (material, flags) || o.c.space != space || o.c.source != NONE) {
        return Err(bad("they are of several materials, or stand for something finer"));
    }
    let light = |q: &format::Point| q.light().map(|v| ((v as u32 * 31 + 127) / 255) as u8);
    let mut p = Panels { material, space, flags, textures: worn(src, g), light: light(&list[0].own()[0]), ..said.clone() };
    let mut looks: FxHashMap<([u8; 3], usize), [u8; 4]> = FxHashMap::default();
    let mut corners = order.iter().flat_map(|&i| list[i].own());
    for q in &mut p.list {
        for _ in 0..4 {
            let at = corners.next().ok_or_else(|| bad("a corner is missing"))?;
            q.baked = color6(at.color());
            if light(at) != p.light || *looks.entry((q.paint, q.look())).or_insert(q.baked) != q.baked {
                return Err(bad("their baked look isn't one for each paint and way"));
            }
        }
    }
    let mut out = Group::default();
    p.unfold(&mut out).map_err(|e| bad(&e.to_string()))?;
    let mut sums = Sums { points: out.points.len(), triangles: out.triangles(), ..Default::default() };
    for (c, &i) in out.clusters.iter().zip(&order) {
        let off = src.lamps_off(&list[i], c.ball_with(out.points_of(c)));
        if off > LAMPS_OFF {
            return Err(bad("they get other lamps"));
        }
        sums.other_lamps += (off > 0.0) as usize;
        sums.lamps_off = sums.lamps_off.max(off);
    }
    Ok((p, out, sums))
}
/// All panels of a file that was cooked from the table's pack, for learning their tables.
pub fn panels_in(file: &[u8], table: &Table) -> Result<Vec<Panels>, String> {
    let text = |e: format::Error| e.to_string();
    let copy = aligned(file);
    let file = &bytemuck::cast_slice::<u128, u8>(&copy)[..file.len()];
    let pages = aligned(&Shard::parse(file).and_then(|s| s.decode_all_pages()).map_err(text)?);
    let src = Source::new(file, bytemuck::cast_slice(&pages))?;
    let of = |g| find_panels(&src, &table.walls, g).map(|f| panel_group(&src, g, f).map(|p| p.0));
    (0..src.groups.len() as u32).into_par_iter().filter_map(of).collect()
}

/// How much brighter or darker other lamps may make a point, in 255ths of the picture.
pub const LAMPS_OFF: f32 = 8.0;

/// Gives a cluster a ball for which the renderer picks the same lamps as for the old one. If none can be written it
/// gets the one that changes least. Returns by how much: see [`Source::lamps_off`].
fn keep_lamps(src: &Source<'_>, o: &Old<'_>, c: &mut Cluster, points: &[Point], ends: impl Iterator<Item = [f64; 3]> + Clone) -> f32 {
    if src.same_lamps(o, c.ball_with(points)) {
        return 0.0;
    }
    // What each place asks for: these lamps reach the ball, and those between them don't.
    struct Ask<'a> {
        place: &'a Crowd,
        lamp: Vec3,
        reach: f32,
        inside: bool,
    }
    let (moved, [x, y, z]) = (src.moved(o), o.c.center);
    let mut asks: Vec<Ask> = vec![];
    for place in src.crowds_of(o) {
        let picked: Vec<usize> = src.picked(place, [x, y, z, o.c.radius], moved).collect();
        let last = if picked.len() < SHOWN { usize::MAX } else { picked[SHOWN - 1] };
        asks.extend(place.lamps.iter().take_while(|&&l| l <= last).map(|&n| {
            let l = &src.s.lights[n];
            Ask { place, lamp: l.pos.into(), reach: l.range + moved, inside: picked.contains(&n) }
        }));
    }
    let all: Vec<Vec3> = points.iter().map(|p| p.at(c.unit)).chain(ends.clone()).map(|p| Vec3::from(p.map(|v| v as f32))).collect();
    let mut best = (src.lamps_off(o, c.ball_with(points)), c.ball);
    // The steps of a radius are 6.5 % apart. Small ones first: what is outside the view should stay out.
    for wider in 0..16 {
        let wide = o.c.radius * (0.86 + wider as f32 * 0.03);
        let mut at = Vec3::from(o.c.center);
        // The middle goes where most is wrong, a little further each time than it needs.
        for turn in 0..200 {
            let round = [at.x as f64, at.y as f64, at.z as f64, wide as f64];
            if c.enclose_round(points, ends.clone(), Some(round)).is_none() {
                break;
            }
            let ball = c.ball_with(points);
            if src.same_lamps(o, ball) {
                return 0.0;
            }
            if turn % 20 == 0 {
                let off = src.lamps_off(o, ball);
                if off < best.0 {
                    best = (off, c.ball);
                }
            }
            let more = 1.0 + (turn % 10) as f32 * 0.1;
            let mut push = (0.0, Vec3::ZERO);
            for a in &asks {
                let to = a.place.turn.transform_point3(at) - a.lamp;
                let over = to.length() - a.reach - ball[3] * a.place.big;
                let wrong = if a.inside { over } else { -over };
                if wrong > push.0 {
                    let way = a.place.turn.inverse().transform_vector3(to.normalize_or(Vec3::Y));
                    push = (wrong, if a.inside { -way } else { way } * (wrong + 0.01) * more);
                }
            }
            for p in &all {
                let wrong = (at - *p).length() - wide.max(ball[3]);
                if wrong > push.0 {
                    push = (wrong, (*p - at).normalize_or(Vec3::Y) * wrong * more);
                }
            }
            if push.0 == 0.0 {
                break;
            }
            at += push.1;
        }
    }
    // Lamps that reach the ball but none of its points may come and go. So look about for a ball that changes nothing
    // one could see, always the same way: near the best one so far, now close by, now further off.
    let mut seed = 0x9e37_79b9u32;
    let mut dice = || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as f32 / u32::MAX as f32 * 2.0 - 1.0
    };
    let mut around = (Vec3::from(o.c.center), o.c.radius);
    for i in 0..60_000 {
        // What is too far off after that would be refused, so then balls count too that are up to twice as wide.
        let far = i >= 5000;
        if best.0 <= if far { LAMPS_OFF * 0.75 } else { 0.5 } {
            break;
        }
        let step = around.1 * [0.15, 0.05, 0.015][i % 3] * if far { 3.0 } else { 1.0 };
        let wide = o.c.radius * if far { 1.4 + dice() * 0.6 } else { 1.05 + dice() * 0.2 };
        let at = around.0 + Vec3::new(dice(), dice(), dice()) * step;
        if c.enclose_round(points, ends.clone(), Some([at.x as f64, at.y as f64, at.z as f64, wide as f64])).is_some() {
            let off = src.lamps_off(o, c.ball_with(points));
            if off < best.0 {
                best = (off, c.ball);
                around.0 = at;
            }
        }
    }
    c.ball = best.1;
    best.0
}

fn pack(raw: &[u8]) -> Pack {
    let packed = crate::store::packed(raw, 19);
    if packed.len() < raw.len() {
        Pack { packing: packing::ZSTD, stored: packed }
    } else {
        Pack { packing: packing::PLAIN, stored: raw.to_vec() }
    }
}

/// A list of copies, with their places as whole steps if they are.
pub(crate) fn place_group(b: &Batch, whole: bool) -> Result<Pack, String> {
    let text = |e: format::Error| e.to_string();
    let mut line = Vec::new();
    if whole {
        b.write_whole(&mut line).map_err(text)?;
        return Ok(Pack { packing: packing::PLACES, stored: zstd::bulk::compress(&line, 19).expect("zstd into memory") });
    }
    b.write_line(&mut line).map_err(text)?;
    Ok(pack(&line))
}

/// A group without a near part and with nothing coarser, ready to be written.
pub(crate) fn pack_alone(g: &Group) -> Result<Pack, String> {
    let mut line = Vec::new();
    g.write_line(&mut line).map_err(|e| e.to_string())?;
    pack_group(g, None, &line)
}

/// A group, or a near part if `base` is there, by whichever packer makes it shorter. `line` is its line form.
fn pack_group(g: &Group, base: Option<&Group>, line: &[u8]) -> Result<Pack, String> {
    let zipped = pack(line);
    let tables = Written::group(g, base, Loss::default()).map_err(|e| e.to_string())?;
    // An error here says that it is too long for that packer.
    Ok(match tables.pack_group(coder::Tables::ours()) {
        Ok(stored) if stored.len() < zipped.stored.len() => Pack { packing: packing::TABLES, stored },
        _ => zipped,
    })
}

/// A group and its near part, kept until those that it leads into are there too.
type Shape = (Group, Option<Group>);
/// How many percent smaller a group has to become by `packing::LEARNT` or `packing::LINKED`.
const WORTH: usize = 2;
/// The same with `packing::LEARNT`, or `packing::LINKED` if `above` is there: the coarser groups that it leads into.
fn pack_linked(g: &Group, base: Option<&Group>, above: Option<&[Above]>) -> Result<Pack, String> {
    let mut line = vec![];
    g.write_line(&mut line).map_err(|e| e.to_string())?;
    let zipped = pack(&line);
    let tables = Written::linked(g, base, above).map_err(|e| e.to_string())?;
    let packing = if above.is_some() { packing::LINKED } else { packing::LEARNT };
    Ok(match tables.pack_linked(coder::Tables::linked()) {
        Ok(stored) if stored.len() < zipped.stored.len() => Pack { packing, stored },
        _ => zipped,
    })
}

/// A finished zone file with its groups packed by `packing::LEARNT` and `packing::LINKED` where that is worth it, and
/// everything else as it is stored: opened, it's the same to the last bit.
pub fn relink(file: &[u8]) -> Result<Vec<u8>, String> {
    let text = |e: format::Error| e.to_string();
    let words = aligned(file);
    let z = format::zone::ZoneFile::read(&bytemuck::cast_slice(&words)[..file.len()]).map_err(text)?;
    let mut parts = z.parts().map_err(text)?;
    let zip = |b: &[u8]| crate::store::packed(b, 19);
    let n = parts.groups.len();
    let shapes: Vec<Option<Shape>> = (0..n)
        .into_par_iter()
        .map(|g| {
            let p = &parts.groups[g];
            if p.record.flags & group_flags::BATCH != 0 {
                return Ok(None);
            }
            let read = |base: Option<&Group>| {
                let mut to = Group::default();
                z.read_group(g as u32, base, &mut format::zone::Unpacker::default(), &mut to).map(|_| to).map_err(|e| format!("group {g}: {e}"))
            };
            let base = read(None)?;
            let near = p.near.is_some().then(|| read(Some(&base))).transpose()?;
            Ok(Some((base, near)))
        })
        .collect::<Result<_, String>>()?;
    let mut led = vec![false; n];
    parts.groups.iter().flat_map(|g| &g.parents).for_each(|p| led[*p as usize] = true);
    let linked = link(&shapes, &led)?;
    take_smaller(&mut parts.groups, linked);
    parts.write(&zip).map_err(text)
}
/// Metres of error on the ground from which painted steps show on every screen: about where zones' own shaders end, `live_reach`.
const PAINTED: f32 = 0.2;
/// A finished zone file whose copies say from where on their shader shows them ([`format::batch::SHOWN`]). `hides`: a shader and
/// which of its values says so in metres. Only a model that such a shader draws whole gets it, and of several distances the
/// nearest. A model whose painted steps, which no shader can hide, would show nearer than others do on its smallest copy is left
/// as it is ([`PAINTED`]). Nothing else changes: every other pack is the same to the last byte, which is checked.
pub fn shown_from(file: &[u8], hides: &[(String, usize)]) -> Result<(Vec<u8>, String), String> {
    let text = |e: format::Error| e.to_string();
    let made = crate::back::back(file)?;
    let words = aligned(&made);
    let s = Shard::parse(&bytemuck::cast_slice(&words)[..made.len()]).map_err(text)?;
    let from: Vec<f32> = s
        .materials
        .iter()
        .map(|m| {
            let name = s.shader_functions.get(m.shader as usize).map(|f| String::from_utf8_lossy(&f.name).trim_end_matches('\0').to_owned());
            let which = hides.iter().find(|h| Some(&h.0) == name.as_ref());
            which.map_or(0.0, |h| m.params[h.1 / 4][h.1 % 4])
        })
        .collect();
    let pages = aligned(&s.decode_all_pages().map_err(text)?);
    let pages: &[u8] = bytemuck::cast_slice(&pages);
    let n = s.tables.models.len();
    let (mut models, mut painted, mut small) = (vec![f32::INFINITY; n], vec![f32::INFINITY; n], vec![f32::INFINITY; n]);
    let edges: Vec<u32> = s.tables.edges.iter().copied().collect();
    let errors: Vec<f32> = s.tables.groups.iter().map(|g| g.error).collect();
    for (i, _) in s.tables.pages.iter().enumerate().filter(|(_, e)| e.kind == page_kind::GEOMETRY) {
        for c in Page::parse(&pages[i * PAGE_SIZE..][..PAGE_SIZE]).map_err(text)?.clusters {
            let g = s.tables.groups.get(c.group).ok_or("a cluster of no group")?;
            let m = g.model as usize;
            if c.material == format::BAKED {
                // It shows from where the finer groups that lead to it leave.
                let finer = &edges[g.first_edge as usize + g.parent_count as usize..][..g.child_count as usize];
                painted[m] = painted[m].min(finer.iter().map(|f| errors[*f as usize]).fold(0.0, f32::max));
            } else {
                models[m] = models[m].min(from[c.material as usize]);
            }
        }
    }
    for (i, _) in s.tables.pages.iter().enumerate().filter(|(_, e)| e.kind == page_kind::INSTANCES) {
        let (runs, list) = Page::parse_instances(&pages[i * PAGE_SIZE..][..PAGE_SIZE]).map_err(text)?;
        for r in runs {
            let sizes = list[r.first as usize..][..r.count as usize].iter().map(|c| c.scale.map(crate::half::decode).into_iter().fold(0.0, f32::max));
            small[r.model as usize] = sizes.fold(small[r.model as usize], f32::min);
        }
    }
    let mut left = 0;
    let words = aligned(file);
    let z = format::zone::ZoneFile::read(&bytemuck::cast_slice(&words)[..file.len()]).map_err(text)?;
    let mut parts = z.parts().map_err(text)?;
    let zip = |b: &[u8]| crate::store::packed(b, 19);
    if parts.write(&zip).map_err(text)? != file {
        return Err("this packer doesn't write the file as it is, so it can't say what it changed".into());
    }
    let (mut runs, mut copies, mut by) = (0, 0, std::collections::BTreeMap::<u8, usize>::new());
    for (g, p) in parts.groups.iter_mut().enumerate().filter(|(_, p)| p.record.flags & group_flags::BATCH != 0) {
        let mut b = Batch::default();
        b.read_line(z.group(g as u32, false, &mut format::zone::Unpacker::default()).map_err(text)?).map_err(text)?;
        let was = b.clone();
        for r in &mut b.runs {
            let from = models[r.model as usize];
            if from.is_finite() && from > 0.0 && painted[r.model as usize] * small[r.model as usize] < PAINTED {
                left += r.count as usize;
            } else if from.is_finite() && from > 0.0 {
                r.flags = (from / format::batch::SHOWN).min(255.0) as u8;
                (runs, copies) = (runs + 1, copies + r.count as usize);
                *by.entry(r.flags).or_default() += r.count as usize;
            }
        }
        if b != was {
            p.base = place_group(&b, p.base.packing == packing::PLACES)?;
        }
    }
    let new = parts.write(&zip).map_err(text)?;
    // Read again: only placements may differ, and of them only this one number.
    let words = aligned(&new);
    let y = format::zone::ZoneFile::read(&bytemuck::cast_slice(&words)[..new.len()]).map_err(text)?;
    let (a, b) = (z.parts().map_err(text)?, y.parts().map_err(text)?);
    let same = a.look == b.look && a.tiles == b.tiles && a.solids == b.solids && a.tables == b.tables && a.more == b.more && a.fields == b.fields && a.pages == b.pages;
    if !same || a.groups.len() != b.groups.len() {
        return Err("something else changed too".into());
    }
    let mut packs = 0;
    for (g, (p, q)) in a.groups.iter().zip(&b.groups).enumerate() {
        if p.record != q.record || p.parents != q.parents || p.near != q.near {
            return Err(format!("group {g} changed"));
        }
        if p.base == q.base {
            continue;
        }
        if p.record.flags & group_flags::BATCH == 0 {
            return Err(format!("group {g} changed, and it holds no placements"));
        }
        let read = |z: &format::zone::ZoneFile<'_>| -> Result<Batch, String> {
            let mut b = Batch::default();
            b.read_line(z.group(g as u32, false, &mut format::zone::Unpacker::default()).map_err(text)?).map_err(text)?;
            b.runs.iter_mut().for_each(|r| r.flags = 0);
            Ok(b)
        };
        if read(&z)? != read(&y)? {
            return Err(format!("the placements of group {g} changed"));
        }
        packs += 1;
    }
    let by: Vec<_> = by.iter().map(|(s, n)| format!("{n} from {} m", f32::from(*s) * format::batch::SHOWN)).collect();
    Ok((new, format!("{copies} copies in {runs} runs aren't drawn nearer than their shader shows them: {}. {left} small ones stay as they are, since their painted steps show near by. {packs} of {} packs of groups changed, and nothing in them but that; all else is the same to the byte.", by.join(", "), a.groups.len())))
}

/// A finished zone file with nothing in these texture tiles, and all else to the byte as it is.
pub fn without_tiles(file: &[u8], tiles: &[usize]) -> Result<(Vec<u8>, String), String> {
    let text = |e: format::Error| e.to_string();
    let words = aligned(file);
    let z = format::zone::ZoneFile::read(&bytemuck::cast_slice(&words)[..file.len()]).map_err(text)?;
    let was = z.parts().map_err(text)?;
    let zip = |b: &[u8]| crate::store::packed(b, 19);
    if was.write(&zip).map_err(text)? != file {
        return Err("this packer doesn't write the file as it is, so it can't say what it changed".into());
    }
    let mut parts = z.parts().map_err(text)?;
    // As it is packed for a tile of the same kind: a reader refuses numbers in another packing.
    let blank = vec![0u8; PAGE_SIZE];
    for &t in tiles {
        let p = parts.tiles.get_mut(t).ok_or("it has no such tile")?;
        *p = if p.packing == packing::EXACT { pack_numbers(&blank) } else { pack(&blank) };
    }
    let new = parts.write(&zip).map_err(text)?;
    let words = aligned(&new);
    let y = format::zone::ZoneFile::read(&bytemuck::cast_slice(&words)[..new.len()]).map_err(text)?;
    let now = y.parts().map_err(text)?;
    let empty: rustc_hash::FxHashSet<usize> = tiles.iter().copied().collect();
    let tables = was.look == now.look && was.solids == now.solids && was.tables == now.tables && was.more == now.more && was.fields == now.fields && was.pages == now.pages;
    let alike = |(p, q): (&GroupPacks, &GroupPacks)| p.record == q.record && p.parents == q.parents && p.base == q.base && p.near == q.near;
    let groups = was.groups.len() == now.groups.len() && was.groups.iter().zip(&now.groups).all(alike);
    let others = was.tiles.len() == now.tiles.len() && (0..was.tiles.len()).all(|t| empty.contains(&t) || was.tiles[t] == now.tiles[t]);
    if !tables || !groups || !others {
        return Err("something else changed too".into());
    }
    let weighs = |p: &[Pack]| p.iter().map(|p| p.stored.len()).sum::<usize>();
    let near = was.groups.iter().filter_map(|g| g.near.as_ref()).map(|n| n.stored.len()).sum::<usize>();
    let base = was.groups.iter().map(|g| g.base.stored.len()).sum::<usize>();
    let [before, after] = [weighs(&was.tiles), weighs(&now.tiles)];
    let said = format!("{} of {} tiles are empty now: their {before} bytes became {after}. Groups {base}, near parts {near}, solid pages {}", empty.len(), was.tiles.len(), weighs(&was.solids));
    Ok((new, said))
}

/// A group in the new packing, and its near part if it has one.
type Linked = (Pack, Option<Pack>);
/// The coarser groups that a group can be packed by, if nothing finer leads into it. None for a group with so many
/// clusters that its points aim at its own later ones, by a slot that names the group itself: whoever reads it
/// doesn't have it yet.
fn coarser<'a>(g: usize, base: &Group, shapes: &'a [Option<Shape>], led: &[bool]) -> Option<Vec<Above<'a>>> {
    if led[g] || base.slots.is_empty() || base.slots.iter().any(|s| s.group as usize == g) {
        return None;
    }
    base.slots.iter().map(|s| Some(Above { number: s.group, group: &shapes[s.group as usize].as_ref()?.0 })).collect()
}
/// Every group and its near part in the new packing. Those that nothing finer leads into have their coarser ones in view.
fn link(shapes: &[Option<Shape>], led: &[bool]) -> Result<Vec<Option<Linked>>, String> {
    let one = |(g, shape): (usize, &Option<Shape>)| {
        let Some((base, near)) = shape else { return Ok(None) };
        let above = coarser(g, base, shapes, led);
        let near = near.as_ref().map(|n| pack_linked(n, Some(base), None)).transpose()?;
        Ok(Some((pack_linked(base, None, above.as_deref())?, near)))
    };
    shapes.par_iter().enumerate().map(one).collect()
}
/// Opening the new packing takes a little longer, so it has to be worth it. Both parts of a group go the same way.
fn take_smaller(groups: &mut [GroupPacks], linked: Vec<Option<Linked>>) {
    let size = |base: &Pack, near: &Option<Pack>| base.stored.len() + near.as_ref().map_or(0, |n| n.stored.len());
    for (to, l) in groups.iter_mut().zip(linked) {
        if let Some((base, near)) = l
            && size(&base, &near) * 100 < size(&to.base, &to.near) * (100 - WORTH)
        {
            (to.base, to.near) = (base, near);
        }
    }
}

/// The solid pages by whichever packer makes them shorter, and the tables that say so.
fn solids(s: &Shard<'_>) -> format::read::Result<(Vec<Pack>, Vec<u8>)> {
    if s.solid.is_empty() {
        return Ok((vec![], vec![]));
    }
    let t = Solid::parse(s.solid, s.solid_pages.len() as u64)?;
    let one = |(i, p): (usize, &SolidPage)| {
        let old = &s.solid_pages[p.offset as usize..][..p.stored as usize];
        let mut page = Box::new([0; SLOT]);
        t.unpack(i, old, &mut page)?;
        let Some(tris) = coder::solid::triangles(&page[..]) else { return Ok(old.to_vec()) };
        let new = Written::solid(&tris)?.pack_solid(coder::Tables::ours())?;
        Ok(if new.len() < old.len() { new } else { old.to_vec() })
    };
    let stored: Vec<Vec<u8>> = t.pages.par_iter().enumerate().map(one).collect::<format::read::Result<_>>()?;
    let (mut pages, mut offset) = (t.pages.to_vec(), 0);
    for (p, new) in pages.iter_mut().zip(&stored) {
        (p.offset, p.stored, p.hash) = (offset, new.len() as u32, format::solid::hash8(new));
        offset += p.stored;
    }
    let tables = format::solid::write_tables(t.head.error, &pages, t.shapes, t.needs);
    let room = aligned(&tables);
    let t = Solid::parse(&bytemuck::cast_slice(&room)[..tables.len()], offset as u64)?;
    stored.par_iter().enumerate().try_for_each(|(i, p)| t.unpack(i, p, &mut Box::new([0; SLOT])))?;
    Ok((stored.into_iter().map(|stored| Pack { packing: packing::SOLID, stored }).collect(), tables))
}

type Box3 = [f32; 6];

/// The box that each group draws in, in the metres of its model, before it grows: its points, and where
/// they go. Placements keep the one round their ball.
fn own_boxes(src: &Source<'_>) -> Vec<Box3> {
    let one = |(g, list): (&format::Group, &Vec<Old<'_>>)| {
        let s = g.sphere;
        if list.is_empty() {
            return std::array::from_fn(|k| if k < 3 { s[k] - s[3] } else { s[k - 3] + s[3] });
        }
        let mut b: Box3 = [f32::MAX, f32::MAX, f32::MAX, f32::MIN, f32::MIN, f32::MIN];
        for o in list {
            let step = 2f32.powi(-(o.c.grid_log2 as i32));
            for i in 0..o.own().len() {
                for p in [&o.own()[i], &o.points[o.target(i)]] {
                    for k in 0..3 {
                        let v = o.c.origin[k] + p.pos()[k] as f32 * step;
                        (b[k], b[k + 3]) = (b[k].min(v), b[k + 3].max(v));
                    }
                }
            }
        }
        b
    };
    src.groups.par_iter().zip(&src.by_group).map(one).collect()
}

/// Metres that a finer group's box may stick out of a coarser one's: from there on the coarser one is wanted
/// first anyway, because its error is larger.
fn room(coarse: f32, fine: f32) -> f32 {
    if coarse == NEVER { f32::INFINITY } else { (coarse - fine) * format::lod::K_OVER_LIMIT * LEAST_DETAIL }
}
/// How far `b` sticks out of `a`, on each axis and each side.
fn past(a: &Box3, b: &Box3) -> Box3 {
    std::array::from_fn(|k| if k < 3 { (a[k] - b[k]).max(0.0) } else { (b[k] - a[k]).max(0.0) })
}
fn furthest(past: &Box3) -> f32 {
    (0..3).map(|k| past[k].max(past[k + 3]).powi(2)).sum::<f32>().sqrt()
}

/// The records' boxes, in steps of their models' frames, and those frames.
fn boxes(src: &Source<'_>, reach: &mut [Reach]) -> Vec<[[u16; 3]; 2]> {
    let own = own_boxes(src);
    let mut around = vec![[f32::MAX, f32::MAX, f32::MAX, f32::MIN, f32::MIN, f32::MIN]; reach.len()];
    for (b, g) in own.iter().zip(&src.groups) {
        let a = &mut around[g.model as usize];
        for k in 0..3 {
            a[k] = a[k].min(b[k]);
            a[k + 3] = a[k + 3].max(b[k + 3]);
        }
    }
    for (r, a) in reach.iter_mut().zip(&around) {
        if a[0] <= a[3] {
            // A step of one 65,000th, so that rounding outwards stays inside.
            let size = (0..3).map(|k| a[k + 3] - a[k]).fold(1e-3, f32::max);
            r.frame_step = size / 65_000.0;
            r.frame_low = std::array::from_fn(|k| a[k] - 4.0 * r.frame_step);
        }
    }
    let steps = |r: &Reach, b: &Box3| -> [[u16; 3]; 2] {
        let of = |k: usize| (b[k] - r.frame_low[k % 3]) / r.frame_step;
        [std::array::from_fn(|k| (of(k) - 0.5).floor().max(0.0) as u16), std::array::from_fn(|k| (of(k + 3) + 0.5).ceil() as u16)]
    };
    let mut out: Vec<[[u16; 3]; 2]> = vec![Default::default(); own.len()];
    let mut grown = own;
    // Finer groups come later, so each is finished before what is above it.
    for i in (0..out.len()).rev() {
        let g = &src.groups[i];
        let r = &reach[g.model as usize];
        out[i] = steps(r, &grown[i]);
        let b = record_box(r, &out[i]);
        for &p in &src.parents[i] {
            let q = &src.groups[p as usize];
            if q.model != g.model {
                continue;
            }
            let to = &mut grown[p as usize];
            let out = past(to, &b);
            let far = furthest(&out);
            // A hair more than needed, for the rounding.
            let room = room(q.error, g.error) * 0.999;
            if far > room {
                let share = 1.0 - room / far;
                for k in 0..3 {
                    to[k] -= out[k] * share;
                    to[k + 3] += out[k + 3] * share;
                }
            }
        }
    }
    out
}
fn record_box(r: &Reach, b: &[[u16; 3]; 2]) -> Box3 {
    let (low, high) = (r.at(b[0]), r.at(b[1]));
    [low[0], low[1], low[2], high[0], high[1], high[2]]
}

/// An f16 no smaller than `v`.
fn half_up(v: f32) -> u16 {
    let h = half::encode(v.max(0.0));
    if half::decode(h) < v && h < 0x7bff { h + 1 } else { h }
}

/// The bytes of a zone file with everything that the shard `file` has, and a few lines about it.
pub fn renew(file: &[u8]) -> Result<(Vec<u8>, String), String> {
    renew_as(file, Form::default(), None)
}
/// The same. With `sources`, those of the shard's texture tiles, tiles are packed anew from them, with loss.
pub fn renew_from(file: &[u8], sources: Option<&[picture::Texels]>) -> Result<(Vec<u8>, String), String> {
    renew_as(file, Form::default(), sources)
}
pub fn renew_as(file: &[u8], form: Form, sources: Option<&[picture::Texels]>) -> Result<(Vec<u8>, String), String> {
    renew_leaves(file, form, sources, None)
}
/// The same. With `table`, made from the shard's pack, leaves that came as numbers are stored as such.
pub fn renew_leaves(file: &[u8], form: Form, sources: Option<&[picture::Texels]>, table: Option<&Table>) -> Result<(Vec<u8>, String), String> {
    let tiles = tiles(file, sources)?;
    renew_with(file, form, &tiles, table)
}

/// The shard's texture tiles, each packed as small as it comes out.
fn tiles(file: &[u8], sources: Option<&[picture::Texels]>) -> Result<Vec<Pack>, String> {
    let (tiles, numbers) = {
        let room = aligned(file);
        let s = Shard::parse(&bytemuck::cast_slice::<u128, u8>(&room)[..file.len()]).map_err(|e| e.to_string())?;
        (s.decode_all_tiles().map_err(|e| e.to_string())?, numbers_in(&s))
    };
    let small = match sources {
        Some(sources) => picture::pack_all(&tiles, sources)?,
        None => (0..tiles.len() / PAGE_SIZE).map(|_| picture::Made::Same).collect(),
    };
    let pack = |((i, t), made): ((usize, &[u8]), picture::Made)| match made {
        _ if numbers.contains(&(i as u32)) => pack_numbers(t),
        // A picture that repeats may be smaller as it is.
        picture::Made::Small(stored) => {
            let plain = pack(t);
            if stored.len() < plain.stored.len() { Pack { packing: packing::PICTURE, stored } } else { plain }
        }
        picture::Made::Better(blocks) => pack(&blocks),
        picture::Made::Same => pack(t),
    };
    Ok(tiles.par_chunks(PAGE_SIZE).enumerate().zip(small).map(pack).collect())
}

/// The tiles of all textures that hold numbers and not colours.
fn numbers_in(s: &Shard) -> rustc_hash::FxHashSet<u32> {
    let of = s.textures.iter().filter(|t| format::zone::texture_form::is_numbers(t.form));
    let mips = of.flat_map(|t| &s.texture_mips[t.first_mip as usize..][..t.mips as usize]);
    mips.flat_map(|m| m.first_tile..m.first_tile + m.tiles_x as u32 * m.tiles_y as u32).collect()
}
/// A tile of numbers, without loss. In no other way, even if one is shorter: a reader that doesn't know such tiles
/// has to refuse it.
fn pack_numbers(tile: &[u8]) -> Pack {
    Pack { packing: packing::EXACT, stored: crate::store::packed(tile, 19) }
}

/// As it lies in memory, which is how the page passes it between its workers.
fn top_words(k: &stream::ChildRef) -> [u32; 8] {
    let b = k.bounds.map(|v| v as u16 as u32);
    [
        b[0] | b[1] << 16,
        b[2] | b[3] << 16,
        b[4] | b[5] << 16,
        k.group,
        k.first_page,
        k.error.to_bits(),
        k.tris as u32 | (k.pages as u32) << 16 | (k.parents as u32) << 24,
        u32::from_le_bytes([k.coarse, k.space, k.shader, k.tier]),
    ]
}

fn renew_with(file: &[u8], form: Form, tiles: &[Pack], plants: Option<&Table>) -> Result<(Vec<u8>, String), String> {
    let text = |e: format::Error| e.to_string();
    let old = aligned(file);
    let file = &bytemuck::cast_slice::<u128, u8>(&old)[..file.len()];
    let pages = Shard::parse(file).and_then(|s| s.decode_all_pages()).map_err(text)?;
    let pages = aligned(&pages);
    let mut src = Source::new(file, bytemuck::cast_slice(&pages))?;
    src.form = form;
    let s = &src.s;
    let n = src.groups.len();
    let tufts = plants.map(|t| find_leaves(&src, t)).transpose()?;
    let plans: Vec<Vec<Plan>> = (0..n as u32).into_par_iter().map(|g| plan(&src, g)).collect();
    let mut reach = src.reach.clone();
    let boxes = boxes(&src, &mut reach);
    let mut replaces = vec![0usize; n];
    for o in src.by_group.iter().flatten().filter(|o| o.c.source != NONE) {
        replaces[o.c.source as usize] += 1;
    }
    let done: Vec<(GroupPacks, Sums, Option<Shape>)> = (0..n as u32)
        .into_par_iter()
        .map(|g| {
            let row = &src.groups[g as usize];
            let mut record = Record {
                low: boxes[g as usize][0],
                high: boxes[g as usize][1],
                error: row.error,
                own_error: half_up(row.own_error),
                triangles: row.triangle_count.min(u16::MAX as u32) as u16,
                model: row.model,
                clusters: row.cluster_count.min(255) as u8,
                flags: row.flags,
                step: row.tier,
                replaces: replaces[g as usize].min(255) as u8,
                ..Default::default()
            };
            let parents = src.parents[g as usize].clone();
            let kb = |n: usize| u8::try_from(n).map_err(|_| format!("group {g} takes {n} KB on the card; 255 is the most"));
            let (mut line, mut card) = (Vec::new(), Vec::new());
            if row.flags & group_flags::BATCH != 0 {
                let page = src.batches.get(&g).ok_or_else(|| format!("group {g} has no placements"))?;
                let (runs, list) = Page::parse_instances(page).map_err(text)?;
                let mover = Page::header(page).map_err(text)?.mover;
                let b = Batch { mover, runs: runs.to_vec(), list: list.to_vec() };
                let whole = form.places.then(|| b.whole()).flatten();
                let b = whole.as_ref().unwrap_or(&b);
                let base = place_group(b, whole.is_some())?;
                record.kb = kb(b.write_card(g as u16, &mut card))?;
                record.clusters = runs.len().min(255) as u8;
                let sums = Sums { kb: record.kb as usize, ..Default::default() };
                return Ok((GroupPacks { record, parents, base, near: None }, sums, None));
            }
            if let Some((all, t)) = tufts.as_ref().and_then(|a| Some((a, a.of[g as usize].as_ref()?))) {
                let (leaves, base, mut sums) = leaf_group(&src, all, g, t)?;
                if base.clusters.iter().any(|c| c.source == NO_SOURCE) {
                    record.flags |= record_flags::FINEST;
                }
                record.triangles = base.triangles().min(u16::MAX as usize) as u16;
                record.kb = kb(base.write_card(g as u16, &mut card).map_err(text)?)?;
                sums.kb = record.kb as usize;
                let bytes = leaves.write().map_err(text)?;
                if format::leaves::Leaves::read(&bytes).map_err(text)? != leaves {
                    return Err(format!("group {g}: its leaves don't come back as they were written"));
                }
                let stored = zstd::bulk::compress(&bytes, 19).expect("zstd into memory");
                return Ok((GroupPacks { record, parents, base: Pack { packing: packing::LEAVES, stored }, near: None }, sums, None));
            }
            if let Some(found) = plants.and_then(|t| find_panels(&src, &t.walls, g)) {
                let (panels, base, mut sums) = panel_group(&src, g, found)?;
                record.flags |= record_flags::FINEST;
                record.triangles = base.triangles().min(u16::MAX as usize) as u16;
                record.kb = kb(base.write_card(g as u16, &mut card).map_err(text)?)?;
                sums.kb = record.kb as usize;
                let stored = Written::panels(&panels).and_then(|w| w.pack_panels(coder::Tables::panels())).map_err(text)?;
                return Ok((GroupPacks { record, parents, base: Pack { packing: packing::PANELS, stored }, near: None }, sums, None));
            }
            let (base, near, mut sums) = renew_group(&src, &plans, g)?;
            if base.clusters.iter().any(|c| c.source == NO_SOURCE) {
                record.flags |= record_flags::FINEST;
            }
            record.triangles = base.triangles().min(u16::MAX as usize) as u16;
            base.write_line(&mut line).map_err(|e| format!("group {g}: {e}"))?;
            record.kb = kb(base.write_card(g as u16, &mut card).map_err(text)?)?;
            let packed = pack_group(&base, None, &line)?;
            let near_pack = near.as_ref().map(|near| {
                line.clear();
                card.clear();
                near.write_line(&mut line).map_err(|e| format!("near part of group {g}: {e}"))?;
                record.near_kb = kb(near.write_card(g as u16, &mut card).map_err(text)?)?;
                pack_group(near, Some(&base), &line)
            });
            let near_pack = near_pack.transpose()?;
            (sums.kb, sums.near_kb) = (record.kb as usize, record.near_kb as usize);
            Ok((GroupPacks { record, parents, base: packed, near: near_pack }, sums, form.linked.then_some((base, near))))
        })
        .collect::<Result<_, String>>()?;
    let mut sums = Sums::default();
    done.iter().for_each(|d| sums.add(&d.1));
    let (mut groups, shapes): (Vec<GroupPacks>, Vec<Option<Shape>>) = done.into_iter().map(|d| (d.0, d.2)).unzip();
    let mut led = vec![false; n];
    src.parents.iter().flatten().for_each(|p| led[*p as usize] = true);
    // Now that all groups are there, those that nothing finer leads into can have their coarser ones in view.
    let linked = link(&shapes, &led)?;
    take_smaller(&mut groups, linked);

    let (solids, solid_tables) = solids(s).map_err(text)?;

    let mut models = s.tables.models.to_vec();
    let mut roots: Vec<u32> = Vec::new();
    for m in &mut models {
        let list = s.tables.roots(m);
        (m.first_root, m.root_count) = (roots.len() as u32, list.len() as u32);
        roots.extend(list);
    }
    let one = |g: Option<&format::Ground>| g.copied().into_iter().collect::<Vec<_>>();
    let tables = write_bundle(&[
        table(tag::SPAC, s.spaces),
        table(tag::OPEN, s.openings),
        table(tag::MATL, s.materials),
        table(tag::MODL, &models),
        table(tag::REAC, &reach),
        table(tag::EDGE, &roots),
        table(tag::SHDR, s.shader_groups),
        table(tag::SHFN, s.shader_functions),
        table(tag::TEXT, s.textures),
        table(tag::TMIP, s.texture_mips),
        table(tag::PLAC, s.placed),
        table(tag::TBOX, s.tile_boxes),
        table(tag::GRND, &one(s.ground)),
        table(tag::MOVR, s.movers),
        table(tag::CLIP, s.clip_keys),
        table(tag::LITE, s.lights),
        table(tag::LIVE, s.live),
        table(tag::GRAD, s.grades),
        table(tag::WGSL, s.wgsl.as_bytes()),
        table(tag::SOLI, &solid_tables),
    ]);
    let whole = |tag, size: usize| -> Result<([u8; 4], usize, Vec<u8>), String> {
        let bytes = match s.root.find(tag, 0) {
            Some(c) => s.bytes[c.offset.get() as usize..][..c.len as usize].to_vec(),
            None => vec![],
        };
        Ok((tag, size, bytes))
    };
    let more = write_bundle(&[
        table(tag::SPWN, s.spawns),
        table(tag::RIDE, s.rides),
        table(tag::ROUT, s.routes),
        table(tag::ROPT, s.route_points),
        whole(tag::COLL, 48)?,
        whole(tag::COLP, 12)?,
        whole(tag::COLI, 4)?,
    ]);
    let mut look = Look { far: *s.far, space: *s.spaces.first().ok_or("a zone without a space")?, ..Default::default() };
    if let Some(g) = s.ground {
        look.ground = *g;
        let t = s.textures[g.texture as usize];
        let mips = &s.texture_mips[t.first_mip as usize..][..(t.mips as usize).min(4)];
        look.ground_mips[..mips.len()].copy_from_slice(mips);
    }
    let h = s.root.header;
    let top = stream::real::RealZone::read(s.bytes)?.info.top;
    let of_models = |g: &&format::Group| g.model > 0 && g.flags & group_flags::BATCH == 0;
    let mut needs = [0; 16];
    let now = crate::needs::needs(s)?;
    needs[..now.len()].copy_from_slice(&now);
    let head = ZoneHead {
        needs,
        top: top_words(&top),
        model_pages: s.tables.groups.iter().filter(of_models).map(|g| g.page_count as u32).sum(),
        flags: h.flags,
        zone_id: h.zone_id,
        bounds_min: h.bounds_min,
        ground: h.ground,
        bounds_max: h.bounds_max,
        seed: h.seed,
        models: h.model_count,
        instances: h.instance_count,
        texture_family: h.texture_family,
        cook_commit: h.cook_commit,
        cook_changed: h.cook_changed,
        ..Default::default()
    };
    let pages = crate::back::part(&src);
    let mut parts = ZoneParts { head, look, groups, tiles: tiles.to_vec(), solids, tables, more, fields: s.fields.to_vec(), pages };
    let zip = |b: &[u8]| if form.plain { b.to_vec() } else { crate::store::packed(b, 19) };
    // Only a reader knows how many points a page of its own has. Pages with more than fit are spread over two
    // until all fit, then the file is written with the right counts.
    let mut more = 0;
    loop {
        let first = parts.write(&zip).map_err(text)?;
        let full = crate::back::count(&first, &mut parts.pages)?;
        if full.is_empty() {
            let [page, count] = crate::back::pages_of(&first, top.group)?;
            parts.head.top[4] = page;
            parts.head.top[6] = parts.head.top[6] & !(0xff << 16) | count << 16;
            break;
        }
        more += full.len();
        crate::back::split(&mut parts.pages, &full, &src.groups)?;
        let pages = crate::back::model_pages(&parts.pages, &src.groups);
        parts.head.needs[13] = parts.head.needs[13] + pages - parts.head.model_pages;
        parts.head.model_pages = pages;
    }
    let new = parts.write(&zip).map_err(text)?;
    let mut report = report(&new, &sums).map_err(text)?;
    if more > 0 {
        let _ = writeln!(report, "{more} pages more than the shard has, since points that become different ones need room");
    }
    Ok((new, report))
}

fn report(new: &[u8], sums: &Sums) -> format::read::Result<String> {
    let bytes = aligned(new);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&bytes)[..new.len()])?;
    let mb = |n: usize| n as f64 / 1e6;
    let mut out = format!(
        "{:.2} MB. On the card {:.1} MB and {:.1} MB of near parts for {:.0} thousand triangles\n\
         {} triangles without area left out. {} of {} points that change look a little different at their end, \
         by {} of 255 at most. {} go where nothing coarser is\n",
        mb(new.len()),
        mb(sums.kb * 1024),
        mb(sums.near_kb * 1024),
        sums.triangles as f64 / 1e3,
        sums.dropped,
        sums.other_look,
        sums.aims,
        sums.worst_look,
        sums.nowhere,
    );
    if sums.other_lamps > 0 {
        let _ = writeln!(
            out,
            "{} clusters get other lamps than before, which changes a point by {:.1} of 255 at most",
            sums.other_lamps, sums.lamps_off
        );
    }
    let _ = writeln!(out, "{:>6} {:>5} {:>8} {:>10} {:>10}", "part", "step", "count", "bytes", "unpacked");
    for p in z.front.parts {
        let name = String::from_utf8_lossy(&p.tag);
        let _ = writeln!(out, "{name:>6} {:>5} {:>8} {:>10} {:>10}", p.step, p.count, p.stored, p.raw);
    }
    Ok(out)
}

pub(crate) fn aligned(file: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; file.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..file.len()].copy_from_slice(file);
    words
}

/// Checks that a zone file holds the same as the shard it was made from: every triangle in the same place,
/// at both ends of every change, with the same look but for the coarser steps of its numbers. So a proof
/// of the one is a proof of the other. Also that every ball and box holds what it should, and that no finer
/// group can be wanted without the coarser ones above it.
pub fn same(old: &[u8], new: &[u8]) -> Result<String, String> {
    same_from(old, new, Form::default(), None)
}
/// The same for a file of that form. Texture tiles that are packed with loss are held against `sources`.
pub fn same_from(old: &[u8], new: &[u8], form: Form, sources: Option<&[picture::Texels]>) -> Result<String, String> {
    let text = |e: format::Error| e.to_string();
    let copy = aligned(old);
    let file = &bytemuck::cast_slice::<u128, u8>(&copy)[..old.len()];
    let pages = aligned(&Shard::parse(file).and_then(|s| s.decode_all_pages()).map_err(text)?);
    let mut src = Source::new(file, bytemuck::cast_slice(&pages))?;
    src.form = form;
    let bytes = aligned(new);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&bytes)[..new.len()]).map_err(text)?;
    if z.groups.records.len() != src.groups.len() {
        return Err("another number of groups".into());
    }
    let reach = z.reaches().map_err(text)?;
    // All groups at once: an aim leads into another one.
    let read = |g: u32, base: Option<&Group>| -> Result<Group, String> {
        let mut out = Group::default();
        let mut u = format::zone::Unpacker::default();
        z.read_group(g, base, &mut u, &mut out).map_err(|e| format!("group {g}: {e}"))?;
        Ok(out)
    };
    let shaped = |g: &u32| src.groups[*g as usize].flags & group_flags::BATCH == 0;
    let groups: Vec<Option<Group>> = (0..src.groups.len() as u32)
        .into_par_iter()
        .map(|g| shaped(&g).then(|| read(g, None)).transpose())
        .collect::<Result<_, _>>()?;
    let counts: Vec<[usize; 2]> = (0..src.groups.len() as u32)
        .into_par_iter()
        .map(|g| {
            let (r, row) = (&z.groups.records[g as usize], &src.groups[g as usize]);
            let bad = |what: &str| Err(format!("group {g}: {what}"));
            let b = record_box(&reach[r.model as usize], &[r.low, r.high]);
            for &p in z.groups.parents(g) {
                let q = &z.groups.records[p as usize];
                if q.model != r.model {
                    continue;
                }
                let above = record_box(&reach[q.model as usize], &[q.low, q.high]);
                if furthest(&past(&above, &b)) > room(q.error, r.error) {
                    return bad(&format!("it can be wanted while group {p}, which it needs, isn't"));
                }
            }
            if (r.error, r.model, r.step) != (row.error, row.model, row.tier) || z.groups.parents(g) != src.parents[g as usize] {
                return bad("another record");
            }
            let mut u = format::zone::Unpacker::default();
            let Some(group) = &groups[g as usize] else {
                let mut b = Batch::default();
                let line = z.group(g, false, &mut u).map_err(text)?;
                b.read_line(line).map_err(text)?;
                let is_whole = line[1] == format::places::WHOLE;
                let (runs, list) = Page::parse_instances(src.batches[&g]).map_err(text)?;
                let whole = is_whole.then(|| Batch { mover: b.mover, runs: runs.to_vec(), list: list.to_vec() }.whole()).flatten();
                let (runs, list) = whole.as_ref().map_or((runs, list), |w| (&w.runs[..], &w.list[..]));
                return if b.runs == runs && b.list == list { Ok([0, 0]) } else { bad("other placements") };
            };
            let near = if r.near != format::zone::NO_NEAR { Some(read(g, Some(group))?) } else { None };
            let any_order = z.packing_of(g).map_err(text)? == packing::PANELS;
            compare(&src, &groups, g, group, near.as_ref(), &b, any_order).or_else(|e| bad(&e))
        })
        .collect::<Result<_, String>>()?;
    let mut u = format::zone::Unpacker::default();
    let tiles = src.s.decode_all_tiles().map_err(text)?;
    let numbers = numbers_in(&src.s);
    let (mut others, mut kept, mut coarse, mut worst) = (0, 0, 0, picture::Opacity::default());
    let (careful, mut better) = (picture::Careful::default(), 0);
    for (i, t) in tiles.chunks(PAGE_SIZE).enumerate() {
        let new = z.pack(format::zone::TILES, i, &mut u).map_err(text)?;
        if numbers.contains(&(i as u32)) {
            if new != t {
                return Err(format!("texture tile {i} holds numbers, and some are others"));
            }
            if let Some(from) = sources.and_then(|s| s.get(i)) {
                picture::numbers(i, new, from)?;
            }
            continue;
        }
        match sources {
            // Its own form. How far it is off is only said, since the cook made it like that before.
            Some(sources) if new == t && i < sources.len() => {
                kept += 1;
                let tile = picture::Tile::new(&sources[i]);
                coarse += (tile.opacity && tile.opacity(t).edge > 4) as u32;
            }
            _ if new == t => {}
            Some(sources) if i < sources.len() => {
                // Held against the better blocks, where the cook's own were too far off.
                let base = careful.tile(t, &sources[i]);
                if *new == *base {
                    better += 1;
                    continue;
                }
                let o = picture::good(i, &base, new, &sources[i])?;
                if sources[i].opacity {
                    worst.edge = worst.edge.max(o.edge);
                }
                (worst.most, worst.mean) = (worst.most.max(o.most), worst.mean.max(o.mean));
                others += 1;
            }
            _ => return Err(format!("texture tile {i} is another")),
        }
    }
    let solid_pages = same_solids(&src.s, &z)?;
    // The streamer keeps a bit for each group above and below another one of the same model.
    let model = |g: usize| z.groups.records[g].model;
    let above = |g: usize| z.groups.parents(g as u32).iter().map(|&p| p as usize).filter(move |&p| model(p) == model(g));
    let mut under = vec![0; src.groups.len()];
    (0..under.len()).for_each(|g| above(g).for_each(|p| under[p] += 1));
    let most = [(0..under.len()).map(|g| above(g).count()).max().unwrap_or(0), under.iter().copied().max().unwrap_or(0)];
    let [triangles, points] = counts.iter().fold([0, 0], |a, b| [a[0] + b[0], a[1] + b[1]]);
    let pictures = match sources {
        Some(_) => format!(
            "Every texture tile was held against its source: {others} with loss, within 1 dB of before or at 42 dB, \
             none under 28 dB before or now, opacity off by {} of 255 at most where it is none or all, a fourth channel by {} anywhere and by {:.2} on \
             average in the worst tile; \
             {better} in blocks that are nearer to it than the shard's; {kept} kept as they were, {coarse} of which are further off than 4 there. ",
            worst.edge, worst.most, worst.mean
        ),
        None => String::new(),
    };
    Ok(pictures + &format!(
        "The zone file holds the same as the shard: {} groups, {triangles} triangles and {points} points at both ends \
         of their change, {} texture tiles, {} solid pages. No finer group is wanted without its coarser ones. \
         A group has at most {} coarser ones above it and {} finer ones below.",
        counts.len(),
        tiles.len() / PAGE_SIZE,
        solid_pages,
        most[0],
        most[1]
    ))
}

/// Compares what is solid. A packer may number a page's points anew and turn triangles inside their leaf,
/// so it compares each leaf's triangles by their places. Returns how many pages there are.
fn same_solids(s: &Shard, z: &ZoneFile) -> Result<usize, String> {
    let text = |e: format::Error| e.to_string();
    let b = z.solid().map_err(text)?;
    if s.solid.is_empty() {
        return if b.is_none() { Ok(0) } else { Err("solid shapes that the shard doesn't have".into()) };
    }
    let a = Solid::parse(s.solid, s.solid_pages.len() as u64).map_err(text)?;
    let b = b.ok_or("the solid shapes are missing")?;
    let row = |p: &SolidPage| SolidPage { offset: 0, stored: 0, hash: Default::default(), ..*p };
    let rows = |s: &Solid| s.pages.iter().flat_map(|p| bytemuck::bytes_of(&row(p)).to_vec()).collect::<Vec<u8>>();
    let bytes = bytemuck::cast_slice::<format::solid::SolidShape, u8>;
    if a.head.error != b.head.error || rows(&a) != rows(&b) || bytes(a.shapes) != bytes(b.shapes) || a.needs != b.needs
    {
        return Err("the tables of the solid shapes are others".into());
    }
    let leaves = |t: &coder::solid::Triangles| -> Vec<Vec<([[u16; 3]; 3], u8)>> {
        let (list, points): (Vec<_>, _) = (t.tris.iter().zip(&t.kinds).collect(), &t.points);
        let leaf = |l: &[(&[u16; 3], &u8)]| {
            let real = l.iter().filter(|t| !coder::solid::empty(t.0));
            let mut l: Vec<_> = real
                .map(|(t, kind)| {
                    // Turned so that the lowest place comes first: the same triangle, and the same side.
                    let mut at = t.map(|v| points[v as usize]);
                    let low = (0..3).min_by_key(|&i| at[i]).unwrap_or(0);
                    at.rotate_left(low);
                    (at, **kind)
                })
                .collect();
            l.sort_unstable();
            l
        };
        list.chunks(format::solid::LEAF).map(leaf).collect()
    };
    (0..a.pages.len()).into_par_iter().try_for_each(|i| {
        let (mut old, mut new) = (Box::new([0; SLOT]), Box::new([0; SLOT]));
        let p = &a.pages[i];
        a.unpack(i, &s.solid_pages[p.offset as usize..][..p.stored as usize], &mut old).map_err(text)?;
        let mut u = format::zone::Unpacker::default();
        b.unpack(i, z.pack(format::zone::SOLIDS, i, &mut u).map_err(text)?, &mut new).map_err(text)?;
        let same = match (coder::solid::triangles(&old[..]), coder::solid::triangles(&new[..])) {
            (Some(a), Some(b)) => {
                (a.kind, a.origin, a.step) == (b.kind, b.origin, b.step) && leaves(&a) == leaves(&b)
            }
            _ => old == new,
        };
        if same { Ok(()) } else { Err(format!("solid page {i} is another")) }
    })?;
    Ok(a.pages.len())
}

type Place = [f64; 3];

/// Triangles and points that were compared.
fn compare(
    src: &Source<'_>,
    all: &[Option<Group>],
    g: u32,
    new: &Group,
    near: Option<&Group>,
    b: &Box3,
    any_order: bool,
) -> Result<[usize; 2], String> {
    let mut sorted: Vec<&Old<'_>> = src.by_group[g as usize].iter().collect();
    if any_order && sorted.len() == new.clusters.len() {
        // Each to the one that begins in the same place.
        for (i, c) in new.clusters.iter().enumerate() {
            let first = new.points_of(c)[0].at(c.unit);
            let at = |o: &Old<'_>| -> Place {
                let step = 2f64.powi(-(o.c.grid_log2 as i32));
                std::array::from_fn(|k| o.c.origin[k] as f64 + o.own()[0].pos()[k] as f64 * step)
            };
            let same = |o: &Old<'_>| at(o) == first && o.own().len() == c.points as usize && {
                let step = 2f64.powi(-(o.c.grid_log2 as i32));
                o.own().iter().zip(new.points_of(c)).all(|(q, p)| p.at(c.unit) == std::array::from_fn(|k| o.c.origin[k] as f64 + q.pos()[k] as f64 * step))
            };
            if let Some(n) = (i..sorted.len()).find(|&n| same(sorted[n])) {
                sorted.swap(i, n);
            }
        }
    }
    let list = &sorted;
    // Clusters without triangles may follow.
    if new.clusters.get(list.len()..).is_none_or(|l| l.iter().any(|c| c.triangles > 0))
        || near.is_some_and(|n| n.clusters.len() != new.clusters.len())
    {
        return Err("another number of clusters".into());
    }
    let mut counts = [0, 0];
    for (ci, (o, c)) in list.iter().zip(&new.clusters).enumerate() {
        let step = 2f64.powi(-(o.c.grid_log2 as i32));
        let metres = |p: &format::Point| -> Place {
            std::array::from_fn(|k| o.c.origin[k] as f64 + p.pos()[k] as f64 * step)
        };
        let points = new.points_of(c);
        let ends: Vec<(Place, Place)> = points
            .iter()
            .map(|p| {
                let own = p.at(c.unit);
                if c.parts & parts::AIM == 0 || p.aim == NO_AIM {
                    return Ok((own, own));
                }
                let [slot, cluster, point] = aim_parts(p.aim);
                let s = if slot == OWN {
                    format::group::Slot { group: g as u16, bank: 0 }
                } else {
                    *new.slots.get(slot as usize).ok_or("an aim without its slot")?
                };
                if s.group as u32 != g && !src.parents[g as usize].contains(&s.group) {
                    return Err("an aim into a group that need not be there".to_string());
                }
                let to = all[s.group as usize].as_ref().ok_or("an aim at placements")?;
                let c = to.clusters.get(s.bank as usize * group::BANK + cluster as usize).ok_or("an aim at no cluster")?;
                let p = to.points_of(c).get(point as usize).ok_or("an aim at no point")?;
                Ok((own, p.at(c.unit)))
            })
            .collect::<Result<_, String>>()?;
        // The same triangles, whatever their order.
        let turn = |t: [(Place, Place); 3]| {
            let least = (0..3).min_by(|&a, &b| t[a].partial_cmp(&t[b]).unwrap_or(std::cmp::Ordering::Equal)).unwrap_or(0);
            [t[least], t[(least + 1) % 3], t[(least + 2) % 3]]
        };
        let sorted = |mut l: Vec<[(Place, Place); 3]>| {
            l.retain(|t| t[0] != t[1] && t[1] != t[2] && t[0] != t[2]);
            l.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
            l
        };
        let was = |v: u8| (metres(&o.own()[v as usize]), metres(&o.points[o.target(v as usize)]));
        let old = sorted(o.tris.iter().map(|t| turn([was(t[0]), was(t[1]), was(t[2])])).collect());
        let now = new.corners_of(c).as_chunks::<3>().0;
        let now = sorted(now.iter().map(|t| turn(t.map(|v| ends[v as usize]))).collect());
        if old != now {
            return Err(format!("cluster {ci} has other triangles ({} and {})", old.len(), now.len()));
        }
        let sizes = |f: fn(&[i32]) -> i32| [0, 1, 2].map(|k| f(&points.iter().map(|p| p.place[k]).collect::<Vec<_>>()));
        let low = sizes(|l| l.iter().copied().min().unwrap_or(0));
        let high = sizes(|l| l.iter().copied().max().unwrap_or(0));
        let bits = std::array::from_fn(|k| 32 - ((high[k] - low[k]) as u32).leading_zeros());
        let ball = group::ball(c.ball, low, bits, c.unit).map(|v| v as f64);
        for p in ends.iter().flat_map(|e| [e.0, e.1]) {
            if (0..3).map(|k| (p[k] - ball[k]).powi(2)).sum::<f64>().sqrt() > ball[3] {
                return Err(format!("a point of cluster {ci} is outside its ball"));
            }
            if (0..3).any(|k| p[k] < b[k] as f64 - 1e-4 || p[k] > b[k + 3] as f64 + 1e-4) {
                return Err(format!("a point of cluster {ci} is outside its group's box"));
            }
        }
        let off = src.lamps_off(o, ball.map(|v| v as f32));
        if off > LAMPS_OFF {
            return Err(format!("cluster {ci} gets other lamps, {off:.0} of 255 brighter or darker"));
        }
        // Its own look is never wrong: groups on full pages keep it.
        let look = (c.material, c.flags);
        if look != src.shown(g, o) && look != (o.c.material, o.c.flags)
            || c.space != o.c.space
            || c.source as u32 != if o.c.source == NONE { NO_SOURCE as u32 } else { o.c.source }
        {
            return Err(format!("cluster {ci} has other flags, material or source"));
        }
        looks(src, o, c, points, new, near.map(|n| (&n.clusters[ci], n)), ci)?;
        counts[0] += now.len();
        counts[1] += points.len();
    }
    Ok(counts)
}

/// Every look of a point must be one that the old cluster has in that place, but for its coarser steps.
fn looks(
    src: &Source<'_>,
    o: &Old<'_>,
    c: &Cluster,
    points: &[Point],
    g: &Group,
    near: Option<(&Cluster, &Group)>,
    ci: usize,
) -> Result<(), String> {
    let step = 2f64.powi(-(o.c.grid_log2 as i32));
    let mut by: FxHashMap<[i64; 3], Vec<usize>> = FxHashMap::default();
    let whole = |v: f64, k: usize| ((v - o.c.origin[k] as f64) / step).round() as i64;
    for i in 0..o.own().len() {
        let p = o.c.first_point as usize + i;
        by.entry(o.points[p].pos().map(|v| v as i64)).or_default().push(p);
    }
    let lamps = if c.parts & parts::LIT != 0 { src.lamps(o) } else { vec![] };
    // With a colour to be lit on the page it may say no more than the share of ground.
    let lit = |old: [u8; 4], new: [u8; 4], painted: bool| new == old || painted && new[2..] == [0, old[3]];
    let close = |c: &Cluster, r: &[[f32; 2]; 8], p: &Point, q: usize| {
        let on = |part| c.parts & part != 0;
        let old = &o.points[q];
        let normal = {
            let a = Vec3::from(decode_normal(p.normal.map(|v| (v as f32 * 127.0 / 63.0).round() as i8)));
            a.dot(Vec3::from(decode_normal(old.normal()))) > 0.999
        };
        let bytes = |a: &[u8], b: &[u8], most: f32| a.iter().zip(b).all(|(a, b)| (*a as f32 * 255.0 / most - *b as f32).abs() <= 255.0 / most * 0.5 + 0.6);
        let v = o.near(q);
        let uv = o.uv(q);
        let unit = 2f64.powi(c.uv_unit as i32);
        (!on(parts::NORMAL) || normal)
            && (!on(parts::LIGHT) || bytes(&p.light, &old.light(), 31.0))
            && (!on(parts::COLOR) || bytes(&p.color, &old.color(), 63.0))
            && (!on(parts::UV) || (0..2).all(|k| (p.uv[k] as f64 * unit - uv[k]).abs() <= unit * 0.501))
            && (!on(parts::LIT) || lit(src.finished(o, q, &lamps), p.lit, on(parts::COLOR)))
            && (!on(parts::LIT) || !on(parts::COLOR) || src.form.frozen || p.lit[..2] == o.kept(q))
            && (0..4).all(|k| !on(parts::AUTHOR) || (p.author[k] as f32 / 255.0 - share(v[k], r[k]).sqrt()).abs() <= 0.51 / 255.0)
            && (4..8).all(|k| !on(parts::EXTRA) || (group::extra(p.extra[k - 4], r[k]) - v[k]).abs() <= told(v[k]) * 1.001)
    };
    let live = near.map(|(c, g)| (c, g, g.points_of(c)));
    for (i, p) in points.iter().enumerate() {
        let at = p.at(c.unit);
        // The one more point that a ball's middle may need: no triangle uses it, so it has no look.
        let middle = (0..3).all(|k| (at[k] - o.c.center[k] as f64).abs() <= 2f64.powi(c.unit as i32) * 0.51 + 1e-4);
        if i + 1 == points.len() && middle && !g.corners_of(c).contains(&(i as u8)) {
            continue;
        }
        let there = by.get(&[whole(at[0], 0), whole(at[1], 1), whole(at[2], 2)]).ok_or("a point in a new place")?;
        let good = |q: &&usize| {
            close(c, &g.ranges, p, **q)
                && live.is_none_or(|(c, g, l)| l.is_empty() || close(c, &g.ranges, &l[i], **q))
        };
        there.iter().find(good).ok_or_else(|| format!("point {i} of cluster {ci} looks different"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use format::group::Slot;

    #[test]
    fn leaves_that_two_plants_have_in_common_stay_with_their_model() {
        // What each group looks like, and each bunch of the plants. The plants 0 and 1 are the same altogether, plant 2
        // has only its coarse bunch from them. In the file the coarse groups come first, that of plant 2 before all.
        let looks = ["coarse", "coarse", "coarse", "fine", "fine", "other"];
        let plants = [["fine", "coarse"], ["fine", "coarse"], ["other", "coarse"]];
        let models = [vec![0, 5], vec![1, 3], vec![2, 4]];
        let mut group = vec![vec![NONE; 2]; 3];
        let of = |g: usize| (0..3).filter(|&n| plants[n as usize].contains(&looks[g])).collect::<Vec<u32>>();
        let fits = |g: usize, n: u32, may: &dyn Fn(usize) -> bool| {
            let bunch = (0..2).find(|&k| plants[n as usize][k] == looks[g] && may(k))?;
            Some(Tuft { plant: n as usize, bunch, order: vec![], at: vec![] })
        };
        let above = |g: usize| [None, None, None, Some(1), Some(2), Some(0)][g];
        let found = by_models(&models, &mut group, of, above, |_, k| (k == 0).then_some(1), fits);
        assert_eq!(found.len(), 6);
        for m in &models {
            let mut plants: Vec<usize> = found.iter().filter(|f| m.contains(&f.0)).map(|f| f.1.plant).collect();
            plants.dedup();
            assert_eq!(plants.len(), 1, "{m:?} are of several plants");
        }
        assert!(group.iter().flatten().all(|&g| g != NONE));
    }

    /// A single stem has nothing to become fewer, so it stays as it is from step to step.
    #[test]
    fn steps_that_look_the_same_stand_as_in_the_file() {
        let plant = crate::foliage::tests::stems(1);
        let all = plant.bunches();
        let look = |k: usize| (all[k].tufts.iter().map(|t| &t.leaves).collect::<Vec<_>>(), all[k].form(&plant), all[k].unit());
        assert_eq!(all.iter().map(|b| b.above).collect::<Vec<_>>(), [Some(1), Some(2), Some(3), None]);
        assert!(look(0) != look(1) && look(1) == look(2) && look(2) == look(3));
        // Four groups of the file, the coarsest first, and the bunch that each has to be. The second time the finest is of
        // another model, so that they are told one by one.
        let is = [3, 2, 1, 0];
        for models in [vec![vec![0, 1, 2, 3]], vec![vec![0, 1, 2], vec![3]]] {
            let mut group = vec![vec![NONE; 4]];
            let fits = |g: usize, _: u32, may: &dyn Fn(usize) -> bool| {
                let bunch = (0..4).find(|&k| look(k) == look(is[g]) && may(k))?;
                Some(Tuft { plant: 0, bunch, order: vec![], at: vec![] })
            };
            let mut found = by_models(&models, &mut group, |_| vec![0], |g| g.checked_sub(1), |_, k| all[k].above, fits);
            found.sort_by_key(|f| f.0);
            assert_eq!(found.iter().map(|f| f.1.bunch).collect::<Vec<_>>(), is, "{models:?}");
            assert_eq!(group, [[3, 2, 1, 0]]);
        }
    }

    fn through(list: &[f32]) -> ([f32; 2], Vec<f32>) {
        let r = ranges(list.iter().map(|&v| (parts::EXTRA, [0.0, 0.0, 0.0, 0.0, v, 0.0, 0.0, 0.0])))[4];
        (r, list.iter().map(|&v| group::extra(group::put_extra(v, r), r)).collect())
    }
    fn halved(v: f32) -> f32 {
        half::decode(half::encode(v))
    }

    /// Why [`renew_group`] gives a cluster one point more: all of these slide 40 units to one side.
    #[test]
    fn a_balls_middle_needs_a_point_beside_it() {
        let mut points: Vec<Point> = [[0, 0, 0], [8, 0, 0], [0, 8, 1]].map(|place| Point { place, ..Default::default() }).to_vec();
        let ends = points.iter().map(|p| [p.place[0] as f64, p.place[1] as f64, 40.0]).collect::<Vec<_>>();
        let want = [4.0, 4.0, 20.0, 21.0];
        let mut c = Cluster { points: 3, ..Default::default() };
        let off = |c: &Cluster, points: &[Point]| (0..3).map(|k| (c.ball_with(points)[k] as f64 - want[k]).abs()).fold(0.0, f64::max);
        c.enclose_round(&points, ends.iter().copied(), Some(want)).unwrap();
        assert!(off(&c, &points) > 18.0 && c.ball_with(&points)[3] > 1.8 * 21.0);
        points.push(Point { place: [4, 4, 20], ..points[0] });
        c.enclose_round(&points, ends.iter().copied(), Some(want)).unwrap();
        assert!(off(&c, &points) < 0.1 && c.ball_with(&points)[3] < 1.1 * 21.0);
    }
    /// The reader has the coarser groups, but never the one that it is just reading.
    #[test]
    fn a_group_that_aims_at_its_own_later_clusters_leans_on_nothing() {
        let shape = |slots: &[(u16, u8)]| {
            let slots = slots.iter().map(|&(group, bank)| Slot { group, bank }).collect();
            Some((Group { slots, ..Default::default() }, None))
        };
        let shapes = [shape(&[(2, 0), (3, 0)]), shape(&[(2, 0), (1, 1), (3, 0)]), shape(&[(3, 0)]), shape(&[]), shape(&[(4, 0)]), None, shape(&[(5, 0)])];
        let led = [false, false, true, true, false, true, false];
        let leans = |g: usize| coarser(g, &shapes[g].as_ref().unwrap().0, &shapes, &led).map(|l| l.iter().map(|a| a.number).collect::<Vec<_>>());
        assert_eq!(leans(0), Some(vec![2, 3]));
        assert_eq!([leans(1), leans(2), leans(3), leans(4), leans(6)], [None, None, None, None, None]);
    }
    #[test]
    fn small_values_beside_a_flame_stay() {
        let dim: Vec<f32> = (0..200).map(|i| halved(0.02 + 0.003 * i as f32)).chain([halved(1101.0), 0.0]).collect();
        // Even steps of 1.08 make 0 or 1.08 of all of them.
        let even = [0.0, 1101.0];
        assert!(dim[..200].iter().all(|&v| (group::extra(group::put_extra(v, even), even) - v).abs() > told(v)));
        let (r, now) = through(&dim);
        assert!(r[0] > r[1], "{r:?}");
        for (v, w) in dim.iter().zip(&now) {
            assert!((v - w).abs() <= told(*v), "{v} became {w}");
        }
        assert_eq!((now[200], now[201]), (halved(1101.0), 0.0));
    }
    #[test]
    fn others_keep_even_steps() {
        for list in [vec![0.0, 0.3, 1.0], vec![-1.0, 0.25, 1.0], vec![0.0, 7.0, 900.0], vec![5.0; 3]] {
            let (r, now) = through(&list);
            assert!(r[0] <= r[1], "{list:?} pays for finer steps");
            assert!(list.iter().zip(&now).all(|(v, w)| (v - w).abs() <= told(*v)));
        }
    }
    #[test]
    fn whole_numbers_and_signs_stay() {
        for list in [vec![0.0, 1.0, 2047.0, 1500.0], vec![-3000.0, -0.25, 0.0, 0.25, 3000.0], vec![-1101.0, -0.3, -0.31], vec![65504.0, -65504.0, 0.01]] {
            let (_, now) = through(&list);
            for (&v, &w) in list.iter().zip(&now) {
                if v.fract() == 0.0 && list.iter().all(|v| v.fract() == 0.0) { assert_eq!(v, w); }
                assert!((halved(v) - w).abs() <= told(v), "{v} became {w} in {list:?}");
            }
        }
    }
    /// A place in metres needs the same everywhere: it gets no worse than even steps would make it.
    #[test]
    fn never_worse_than_even_steps() {
        let list: Vec<f32> = (0..500).map(|i| halved(0.1 + i as f32 * 0.4)).collect();
        let step = (list[499] - list[0]) / 1023.0 * 0.5;
        let (r, now) = through(&list);
        assert!(r[0] > r[1]);
        assert!(list.iter().zip(&now).all(|(v, w)| (v - w).abs() <= step.min(told(*v))));
    }
}
