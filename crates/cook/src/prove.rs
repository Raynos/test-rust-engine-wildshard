//! Proof that a finished file has no cracks, no holes and no double surfaces.
//!
//! It works on the bytes of the file, not on what the cook believes it wrote. For a
//! given set of drawn groups and weights, every triangle of the finest level is followed
//! through its morph targets to where it must be on screen. Then two things are checked:
//!
//! - all triangles that share a point of the finest level agree on where that point is
//!   now, to the last bit. So nothing that was joined can come apart;
//! - the triangles that are drawn are exactly the ones that should be: the same list, with
//!   nothing missing and nothing twice.

use crate::bvh::{Bvh, triangle_distance2};
use crate::mesh::pos_key;
use format::point::morph;
use format::types::{cluster_flags, group_flags};
use format::world::unpack_far_triangle;
use format::{Group, NEVER, NONE, Page, Shard, lod};
use glam::Vec3;
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use std::fmt::Write as _;

/// The far record is drawn like a group that is always there.
const FAR: u32 = u32::MAX - 1;

#[derive(Clone, Copy)]
struct P {
    own: [u32; 3],
    to: [u32; 3],
    /// What the morph must end at: colour, normal, light of the point and its target.
    look: [u32; 2],
    to_look: [u32; 2],
    group: u32,
    /// Belongs to a loose leaf.
    loose: bool,
}

struct C {
    group: u32,
    source: u32,
    first: u32,
    tris: Vec<[u8; 3]>,
    flags: u32,
    material: u16,
}

/// One model's tree, ready to be cut in any way.
struct Tree {
    model: usize,
    /// Sorted by group, coarse first, the far record at the very front.
    points: Vec<P>,
    clusters: Vec<C>,
    /// Points of coarser clusters each point turns into.
    next: Vec<Vec<u32>>,
    origin: Vec3,
    step: f32,
    far_error: f32,
    /// A model other than the zone is drawn only once this group is loaded.
    top: u32,
}

/// Which groups are drawn, and how far each has morphed. Below zero is not drawn.
pub type Cut = Vec<f32>;

/// Ways to break the rules on purpose, to see that the proof notices.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sabotage {
    None,
    /// Draw finer groups before their parents have settled.
    IgnoreParents,
    /// Move one shared point by one step (4 mm or less) in one of its groups.
    MovePoint,
    /// Keep drawing coarser clusters after they were replaced.
    KeepReplaced,
    /// Leave out one drawn cluster.
    LoseCluster,
}

#[derive(Clone, Debug, Default)]
pub struct Stats {
    pub cuts: usize,
    /// Triangles compared, over all cuts.
    pub triangles: usize,
    /// Groups that were part-way through a morph, over all cuts.
    pub morphing: usize,
    /// Largest share of its bound that a distance to the source used.
    pub worst_error: f32,
    pub distances: usize,
}

pub struct Prover {
    groups: Vec<Group>,
    parents: Vec<Vec<u32>>,
    pages: Vec<(u32, u32)>,
    trees: Vec<Tree>,
    page_count: usize,
    pub sabotage: Sabotage,
    pub stats: Stats,
}

pub struct Rng(pub u64);
impl Rng {
    pub fn draw(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }
    pub fn unit(&mut self) -> f32 {
        (self.draw() >> 40) as f32 / (1u64 << 24) as f32
    }
    pub fn below(&mut self, n: usize) -> usize {
        (self.draw() % n.max(1) as u64) as usize
    }
    pub fn range(&mut self, a: f32, b: f32) -> f32 {
        a + (b - a) * self.unit()
    }
}

/// A drawn triangle in zone metres, and its group.
pub type Drawn = ([Vec3; 3], u32);
type Corner = [u32; 3];
type Tri = [Corner; 3];

/// Starts at its smallest corner, so that equal triangles look equal. None if it has no
/// area because two corners are in one place.
fn canonical(t: Tri) -> Option<Tri> {
    let [a, b, c] = t;
    if a == b || b == c || c == a {
        return None;
    }
    Some(if a < b && a < c {
        [a, b, c]
    } else if b < c {
        [b, c, a]
    } else {
        [c, a, b]
    })
}

impl Prover {
    pub fn new(file: &[u8]) -> Result<Self, String> {
        let s = Shard::parse(file).map_err(|e| e.to_string())?;
        let bytes = s.decode_all_pages().map_err(|e| e.to_string())?;
        let groups: Vec<Group> = s.tables.groups.iter().copied().collect();
        let parents = groups.iter().map(|g| s.tables.parents(g).to_vec()).collect();
        let pages = groups.iter().map(|g| (g.first_page, g.page_count as u32)).collect();
        let mut trees: Vec<Tree> = s
            .tables
            .models
            .iter()
            .enumerate()
            .map(|(model, m)| Tree {
                model,
                points: vec![],
                clusters: vec![],
                next: vec![],
                origin: Vec3::from(m.origin),
                step: 2f32.powi(-m.grid_log2),
                far_error: s.far.header.error,
                top: m.top,
            })
            .collect();
        // The far record first: it is the coarsest of all.
        let top = s.tables.models[0].top;
        let far = &s.far;
        if far.header.grid_log2 != s.tables.models[0].grid_log2 {
            return Err("the far record uses another grid than its zone".into());
        }
        for (i, t) in far.triangles().iter().enumerate() {
            let ids = unpack_far_triangle(*t).0;
            let tree = &mut trees[0];
            tree.clusters.push(C {
                group: FAR,
                source: top,
                first: (i * 3) as u32,
                tris: vec![[0, 1, 2]],
                flags: 0,
                material: format::BAKED,
            });
            for v in ids {
                let p = far.points[v as usize];
                let look = [p.0[2], p.0[3]];
                let (own, to) = (p.pos(), p.pos());
                tree.points.push(P { own, to, look, to_look: look, group: FAR, loose: false });
            }
        }
        for (page, e) in bytes.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(s.tables.pages.iter())
        {
            if e.kind != format::page_kind::GEOMETRY {
                continue;
            }
            let p = Page::parse(page).map_err(|e| e.to_string())?;
            for c in p.clusters {
                let tree = &mut trees[groups[c.group as usize].model as usize];
                if (c.origin, c.grid_log2 as i32)
                    != (tree.origin.to_array(), -(tree.step.log2() as i32))
                {
                    return Err("a cluster uses another grid than its model".into());
                }
                let first = tree.points.len() as u32;
                let at = c.first_point as usize;
                for q in &p.points[at..at + c.point_count as usize] {
                    let t = &p.points[q.target() as usize];
                    tree.points.push(P {
                        own: q.pos(),
                        to: t.pos(),
                        look: [q.0[2], q.0[3]],
                        to_look: [t.0[2], t.0[3]],
                        group: c.group,
                        loose: c.flags & cluster_flags::LOOSE != 0,
                    });
                }
                let at = c.first_triangle as usize;
                tree.clusters.push(C {
                    group: c.group,
                    source: c.source,
                    first,
                    tris: p.triangles[at..at + c.triangle_count as usize]
                        .iter()
                        .map(|t| [t[0], t[1], t[2]])
                        .collect(),
                    flags: c.flags,
                    material: c.material,
                });
            }
        }
        trees.par_iter_mut().for_each(|t| t.link());
        let mut p = Self {
            groups,
            parents,
            pages,
            trees,
            page_count: s.root.header.page_count as usize,
            sabotage: Sabotage::None,
            stats: Stats::default(),
        };
        p.check_ends()?;
        p.stats = Stats::default();
        Ok(p)
    }

    /// At weight 0 every group must be its coarser form exactly: the same triangles with
    /// the same places, colours, normals and light.
    fn check_ends(&self) -> Result<(), String> {
        for tree in &self.trees {
            type Full = [(Corner, [u32; 2]); 3];
            let mut ends: FxHashMap<u32, (Vec<Full>, Vec<Full>)> = FxHashMap::default();
            let turn = |t: Full| -> Option<Full> {
                let k = canonical(t.map(|v| v.0))?;
                let at = t.iter().position(|v| v.0 == k[0])?;
                Some([t[at], t[(at + 1) % 3], t[(at + 2) % 3]])
            };
            for c in &tree.clusters {
                // Flat surfaces take their normal from the triangle.
                let mask = if c.flags & cluster_flags::FLAT != 0 { 0xffff_0000 } else { !0 };
                for t in &c.tris {
                    let p = t.map(|v| tree.points[c.first as usize + v as usize]);
                    if c.group != FAR
                        && self.groups[c.group as usize].error != NEVER
                        && let Some(f) =
                            turn(p.map(|p| (p.to, [p.to_look[0], p.to_look[1] & mask])))
                    {
                        ends.entry(c.group).or_default().0.push(f);
                    }
                    if c.source != NONE
                        && self.groups[c.source as usize].flags & group_flags::BATCH == 0
                        && let Some(f) = turn(p.map(|p| (p.own, [p.look[0], p.look[1] & mask])))
                    {
                        ends.entry(c.source).or_default().1.push(f);
                    }
                }
            }
            for (g, (mut fine, mut coarse)) in ends {
                fine.sort_unstable();
                coarse.sort_unstable();
                if g == NONE || tree.model > 0 && self.groups[g as usize].error == NEVER {
                    continue;
                }
                // In the far record a triangle may have lost its way of shading.
                let strip = |v: &mut Vec<Full>| {
                    for p in v.iter_mut().flatten() {
                        p.1[1] &= 0xffff_0000;
                    }
                    v.sort_unstable();
                };
                strip(&mut fine);
                strip(&mut coarse);
                if fine != coarse {
                    return Err(format!(
                        "model {}: group {g} at weight 0 ({} triangles) isn't its coarser form ({})",
                        tree.model,
                        fine.len(),
                        coarse.len()
                    ));
                }
            }
        }
        Ok(())
    }

    pub fn group_count(&self) -> usize {
        self.groups.len()
    }

    /// The cut a camera wants, from the pages that are loaded. `ease` holds each group's
    /// weight back, as when a late page eases in.
    pub fn camera_cut(
        &self,
        camera: [f32; 3],
        loaded: &dyn Fn(u32) -> bool,
        ease: &dyn Fn(u32) -> f32,
    ) -> Cut {
        self.settle(&|g| {
            let e = &self.groups[g as usize];
            let (first, count) = self.pages[g as usize];
            if !(first..first + count).all(loaded) {
                return 0.0;
            }
            let x = lod::screen_error(e.error, lod::distance(e.sphere, camera), lod::K_OVER_LIMIT);
            lod::weight(x).min(ease(g))
        })
    }

    /// Applies the one rule: a group is drawn only while all its parents are drawn at
    /// weight 1.
    fn settle(&self, wanted: &dyn Fn(u32) -> f32) -> Cut {
        let mut cut = vec![-1.0; self.groups.len()];
        for g in 0..self.groups.len() {
            let w = wanted(g as u32);
            let ready = self.sabotage == Sabotage::IgnoreParents
                || self.parents[g].iter().all(|&p| cut[p as usize] == 1.0);
            if ready && w > 0.0 {
                let never = self.groups[g].error == NEVER;
                cut[g] = if never { 1.0 } else { w };
            }
        }
        cut
    }

    /// Any legal state at all, whatever the camera.
    pub fn random_cut(&self, rng: &mut Rng, open: f32) -> Cut {
        let wanted: Vec<f32> = (0..self.groups.len())
            .map(|_| {
                if rng.unit() > open {
                    0.0
                } else {
                    match rng.below(4) {
                        0 => rng.range(0.001, 0.999),
                        1 => 1e-4,
                        _ => 1.0,
                    }
                }
            })
            .collect();
        self.settle(&|g| wanted[g as usize])
    }

    /// Follows every triangle and compares. Returns the drawn triangles of the zone with
    /// their group.
    pub fn check(&mut self, cut: &Cut) -> Result<Vec<Drawn>, String> {
        let results: Vec<_> =
            self.trees.par_iter().map(|t| t.check(cut, &self.groups, self.sabotage)).collect();
        let mut zone = Vec::new();
        for (i, r) in results.into_iter().enumerate() {
            let (n, drawn) = r?;
            self.stats.triangles += n;
            if i == 0 {
                zone = drawn;
            }
        }
        self.stats.cuts += 1;
        self.stats.morphing += cut.iter().filter(|&&w| w > 0.0 && w < 1.0).count();
        Ok(zone)
    }

    /// How far the zone's drawn shape is from `source`, both ways, against the bounds the
    /// file states. `samples` spots each way.
    pub fn check_distance(
        &mut self,
        cut: &Cut,
        drawn: &[Drawn],
        source: &[[Vec3; 3]],
        source_tree: &Bvh,
        samples: usize,
        rng: &mut Rng,
    ) -> Result<(), String> {
        let tree = &self.trees[0];
        let slack = tree.step * 2.0 + 1e-3;
        let bound = |g: u32| match g {
            FAR => tree.far_error,
            g if cut[g as usize] < 1.0 => self.groups[g as usize].error,
            g => self.groups[g as usize].own_error,
        };
        let spot = |rng: &mut Rng, t: &[Vec3; 3]| {
            let (mut u, mut v) = (rng.unit(), rng.unit());
            if u + v > 1.0 {
                (u, v) = (1.0 - u, 1.0 - v);
            }
            t[0] + (t[1] - t[0]) * u + (t[2] - t[0]) * v
        };
        for _ in 0..samples.min(drawn.len() * 4) {
            let (t, g) = &drawn[rng.below(drawn.len())];
            let p = spot(rng, t);
            let d = source_tree.nearest(p, f32::MAX.sqrt()).map_or(f32::MAX, |n| n.0);
            let limit = bound(*g) + slack;
            self.stats.worst_error = self.stats.worst_error.max(d / limit);
            self.stats.distances += 1;
            if d > limit {
                return Err(format!("group {g} is {d} m from the source, over its {limit} m"));
            }
        }
        // The other way round: what stands for each spot of the source now?
        let bounds = tree.bounds(cut, &self.groups, &bound);
        let shapes: Vec<_> = drawn.iter().map(|d| d.0).collect();
        let drawn_tree = Bvh::new(&shapes);
        let finest: Vec<([Vec3; 3], f32, [Vec3; 3])> = tree.finest_with_place(&bounds, cut);
        if finest.is_empty() {
            return Ok(());
        }
        for _ in 0..samples {
            let (t, limit, now) = &finest[rng.below(finest.len())];
            let (p, limit) = (spot(rng, t), limit + slack);
            // A thing that shrank to nothing counts from where it went.
            let mut d = triangle_distance2(p, now).sqrt();
            if d > limit {
                d = d.min(drawn_tree.nearest(p, d).map_or(d, |n| n.0));
            }
            self.stats.worst_error = self.stats.worst_error.max(d / limit);
            self.stats.distances += 1;
            if d > limit {
                return Err(format!("the source at {p} is {d} m from what is drawn, over {limit} m"));
            }
        }
        let _ = source;
        Ok(())
    }

    /// A mix of flights, late pages and random states.
    pub fn run(&mut self, cuts: usize, seed: u64) -> Result<String, String> {
        let mut rng = Rng(seed);
        for i in 0..cuts {
            let cut = self.any_cut(i, &mut rng);
            self.check(&cut).map_err(|e| format!("cut {i}: {e}"))?;
        }
        let mut out = String::new();
        let s = &self.stats;
        let _ = write!(
            out,
            "{} cuts of {} groups, {} pages: {} triangles followed, {} groups caught mid-morph. \
             No crack, nothing missing, nothing twice.",
            s.cuts,
            self.groups.len(),
            self.page_count,
            s.triangles,
            s.morphing
        );
        Ok(out)
    }

    /// Cut number `i` of a run: all kinds in turn.
    pub fn any_cut(&self, i: usize, rng: &mut Rng) -> Cut {
        let g = self.groups.iter().find(|g| g.model == 0).map_or([0.0; 4], |g| g.sphere);
        // Log-spread distances: as many cuts at 10 m as at 10 km.
        let away = 10f32.powf(rng.range(0.0, 4.6));
        let dir = Vec3::new(rng.range(-1.0, 1.0), rng.range(-0.6, 1.0), rng.range(-1.0, 1.0))
            .normalize_or(Vec3::Y);
        let inside = Vec3::new(rng.range(-1.0, 1.0), rng.range(-0.3, 0.3), rng.range(-1.0, 1.0));
        let camera = Vec3::from_slice(&g[..3]) + inside * g[3] * 0.7 + dir * away;
        let camera = camera.to_array();
        let salt = rng.draw();
        let hash = move |n: u32| {
            let mut r = Rng(salt ^ (n as u64) << 20);
            r.unit()
        };
        match i % 4 {
            0 => self.camera_cut(camera, &|_| true, &|_| 1.0),
            1 => {
                let share = rng.range(0.3, 0.99);
                self.camera_cut(camera, &|p| hash(p) < share, &|_| 1.0)
            }
            2 => self.camera_cut(camera, &|p| hash(p) < 0.97, &|g| {
                if hash(!g) < 0.6 { 1.0 } else { hash(g) }
            }),
            _ => {
                let open = rng.range(0.5, 1.0);
                self.random_cut(rng, open)
            }
        }
    }
}

/// Sets of points that folded together, and where each set must be.
#[derive(Default)]
struct Folds {
    root: Vec<u32>,
    at: Vec<Option<Corner>>,
    /// For sets that are joined to nothing drawn: any one place will do for all of it.
    spare: Vec<Corner>,
}
impl Folds {
    fn add(&mut self, spare: Corner) -> u32 {
        self.spare.push(spare);
        self.root.push(self.root.len() as u32);
        self.at.push(None);
        self.root.len() as u32 - 1
    }
    fn find(&mut self, mut i: u32) -> u32 {
        while self.root[i as usize] != i {
            self.root[i as usize] = self.root[self.root[i as usize] as usize];
            i = self.root[i as usize];
        }
        i
    }
    fn set(&mut self, i: u32, at: Corner) -> Result<(), String> {
        let i = self.find(i) as usize;
        if *self.at[i].get_or_insert(at) == at {
            Ok(())
        } else {
            Err("crack: a folded piece is joined to two places".into())
        }
    }
    fn join(&mut self, a: u32, b: u32) -> Result<u32, String> {
        let (a, b) = (self.find(a), self.find(b));
        let (to, from) = (a.min(b), a.max(b));
        if to != from {
            self.root[from as usize] = to;
            if let Some(at) = self.at[from as usize] {
                self.set(to, at)?;
            }
        }
        Ok(to)
    }
    fn place(&mut self, i: u32) -> Corner {
        let i = self.find(i) as usize;
        self.at[i].unwrap_or(self.spare[i])
    }
}

impl Tree {
    fn link(&mut self) {
        // Points were added page by page, so coarse first already, but a page may hold
        // several groups: resolve in order of group.
        let mut by_place: FxHashMap<(u32, u64), Vec<u32>> = FxHashMap::default();
        for c in &self.clusters {
            // Loose leaves are followed one triangle at a time, below.
            let loose = self.points[c.first as usize].loose;
            if c.source == NONE || loose {
                continue;
            }
            for v in 0..c.tris.iter().flatten().max().map_or(0, |m| *m as u32 + 1) {
                let i = c.first + v;
                let p = &self.points[i as usize];
                let l = by_place.entry((c.source, pos_key(p.own))).or_default();
                // One for each group is enough: within a group equal places move alike,
                // which `check` tests separately.
                l.push(i);
            }
        }
        // Each leaf is a closed piece of its own: two that touch may part.
        let mut by_triangle: FxHashMap<(u32, Tri), Vec<[u32; 3]>> = FxHashMap::default();
        let turned = |c: &C, t: &[u8; 3], at: &dyn Fn(&P) -> Corner| {
            let ids = t.map(|v| c.first + v as u32);
            let p = ids.map(|i| at(&self.points[i as usize]));
            let k = canonical(p)?;
            let s = p.iter().position(|v| *v == k[0])?;
            Some((k, [ids[s], ids[(s + 1) % 3], ids[(s + 2) % 3]]))
        };
        let solid = |c: &&C| c.source != NONE && c.flags & cluster_flags::LOOSE == 0;
        for c in self.clusters.iter().filter(solid).rev() {
            for t in c.tris.iter().rev() {
                if let Some((k, ids)) = turned(c, t, &|p| p.own) {
                    by_triangle.entry((c.source, k)).or_default().push(ids);
                }
            }
        }
        // A leaf keeps the order of its points from level to level, so it is known by all of
        // their places together. Two leaves that match in all of them are the same to see.
        let leaves = |c: &C| {
            let mut list: Vec<(u32, u32)> = Vec::new();
            for t in &c.tris {
                let (low, high) = (t[0].min(t[1]).min(t[2]) as u32, t[0].max(t[1]).max(t[2]) as u32);
                match list.last_mut().filter(|l| low <= l.1) {
                    Some(l) => *l = (l.0.min(low), l.1.max(high)),
                    None => list.push((low, high)),
                }
            }
            list.into_iter().map(|(a, b)| c.first + a..c.first + b + 1).collect::<Vec<_>>()
        };
        let loose = |c: &&C| c.flags & cluster_flags::LOOSE != 0;
        let mut by_leaf: FxHashMap<(u32, Vec<Corner>), Vec<u32>> = FxHashMap::default();
        for c in self.clusters.iter().filter(loose).filter(|c| c.source != NONE) {
            for l in leaves(c) {
                let at = l.clone().map(|i| self.points[i as usize].own).collect();
                by_leaf.entry((c.source, at)).or_default().push(l.start);
            }
        }
        let mut leaf_next: FxHashMap<u32, Vec<u32>> = FxHashMap::default();
        for c in self.clusters.iter().filter(loose) {
            for l in leaves(c) {
                let at = l.clone().map(|i| self.points[i as usize].to).collect();
                if let Some(to) = by_leaf.get_mut(&(c.group, at)).and_then(Vec::pop) {
                    for (k, i) in l.enumerate() {
                        leaf_next.insert(i, vec![to + k as u32]);
                    }
                }
            }
            // The last level isn't leaves any more, only triangles.
            for t in &c.tris {
                if let Some((k, ids)) = turned(c, t, &|p| p.to)
                    && ids.iter().any(|i| !leaf_next.contains_key(i))
                    && let Some(to) = by_triangle.get_mut(&(c.group, k)).and_then(Vec::pop)
                {
                    for (a, b) in ids.into_iter().zip(to) {
                        leaf_next.entry(a).or_default().push(b);
                    }
                }
            }
        }
        self.next = self
            .points
            .iter()
            .enumerate()
            .map(|(i, p)| if p.loose {
                leaf_next.remove(&(i as u32)).unwrap_or_default()
            } else { by_place.get(&(p.group, pos_key(p.to))).cloned().unwrap_or_default() })
            .collect();
    }

    fn check(
        &self,
        cut: &Cut,
        groups: &[Group],
        sabotage: Sabotage,
    ) -> Result<(usize, Vec<Drawn>), String> {
        let bits = |p: [f32; 3]| p.map(f32::to_bits);
        let drawn = |g: u32| g == FAR || cut[g as usize] > 0.0;
        if self.model > 0 && (self.top == NONE || !drawn(self.top)) {
            return Ok((0, vec![]));
        }
        // Where every point is now.
        let mut now: Vec<Corner> = Vec::with_capacity(self.points.len());
        // Points that nothing drawn uses any more, since all that touched them folded flat.
        // They have no place of their own: they must go wherever the pieces they were
        // joined to go. If those disagree, that is a crack. Whether what folded really is
        // flat shows below, where its triangles are expected like all others.
        let mut idle = vec![NONE; self.points.len()];
        let mut folds = Folds::default();
        let mut fold_at: FxHashMap<(u32, u64), u32> = FxHashMap::default();
        let mut victim = None;
        if sabotage == Sabotage::MovePoint {
            // A still point that triangles of two groups on screen share. One that another
            // group only holds as a target would move for everybody, and tear nothing.
            let mut seen: FxHashMap<Corner, u32> = FxHashMap::default();
            let shown = |c: &&C| drawn(c.group) && !(c.source != NONE && drawn(c.source));
            for c in self.clusters.iter().filter(shown).filter(|c| c.group != FAR) {
                for v in c.tris.iter().flatten() {
                    let p = &self.points[c.first as usize + *v as usize];
                    if p.own == p.to && *seen.entry(p.own).or_insert(p.group) != p.group {
                        victim = Some((p.group, p.own));
                    }
                }
            }
        }
        let owner = |i: usize| {
            let k = self.clusters.partition_point(|c| c.first as usize <= i) - 1;
            let c = &self.clusters[k];
            let kind = if c.source == NONE { "finest shape" } else { "merged copy" };
            let g = c.group;
            let tier = groups.get(g as usize).map_or(99, |g| g.tier);
            let w = cut.get(g as usize).copied().unwrap_or(1.0);
            format!("{kind} in group {g} (weight {w}, T{tier}, material {}, flags {}, from {})", c.material, c.flags, c.source as i32)
        };
        for (i, p) in self.points.iter().enumerate() {
            let at = if drawn(p.group) {
                let w = if p.group == FAR { 1.0 } else { cut[p.group as usize] };
                let mut own = p.own;
                if victim == Some((p.group, p.own)) {
                    own[1] ^= 1;
                }
                bits(morph(own, if victim.is_some() && own != p.own { own } else { p.to }, w))
            } else {
                let mut at = None;
                let mut mine = NONE;
                for &n in &self.next[i] {
                    let n = n as usize;
                    if n >= i {
                        return Err("a coarser cluster comes after its finer group".into());
                    }
                    if idle[n] != NONE {
                        mine = if mine == NONE { idle[n] } else { folds.join(mine, idle[n])? };
                    } else if *at.get_or_insert(now[n]) != now[n] {
                        let ends: Vec<_> = self.next[i]
                            .iter()
                            .map(|&n| (now[n as usize].map(f32::from_bits), owner(n as usize)))
                            .collect();
                        return Err(format!(
                            "crack: point {:?} of model {}, from the {}, is in two places: {ends:?}",
                            p.to,
                            self.model,
                            owner(i)
                        ));
                    }
                }
                match at {
                    Some(at) => {
                        // Drawn by one neighbour and folded away by another.
                        if mine != NONE {
                            folds.set(mine, at)?;
                        }
                        at
                    }
                    None if p.loose => bits(p.to.map(|v| v as f32)),
                    None => {
                        let at = bits(p.to.map(|v| v as f32));
                        if mine == NONE {
                            let key = (p.group, pos_key(p.to));
                            mine = *fold_at.entry(key).or_insert_with(|| folds.add(at));
                        }
                        idle[i] = mine;
                        at
                    }
                }
            };
            now.push(at);
        }
        // Joined at the finest level means joined now.
        let mut place: FxHashMap<Corner, usize> = FxHashMap::default();
        // Merged copies start where their batch ends.
        let starts = |c: &C| {
            c.source == NONE
                || (groups[c.source as usize].flags & group_flags::BATCH != 0 && !drawn(c.source))
        };
        for c in self.clusters.iter().filter(|c| starts(c) && c.flags & cluster_flags::LOOSE == 0) {
            for v in c.tris.iter().flatten() {
                let i = c.first as usize + *v as usize;
                let was = self.points[i].own;
                let first = *place.entry(was).or_insert(i);
                match (idle[first], idle[i]) {
                    (NONE, NONE) if now[first] != now[i] => {
                        let f = |i: usize| now[i].map(f32::from_bits);
                        return Err(format!(
                            "crack: source point {was:?} of model {} is in two places: \
                             {:?} for the {}, {:?} for the {}",
                            self.model,
                            f(first),
                            owner(first),
                            f(i),
                            owner(i)
                        ));
                    }
                    (NONE, NONE) => {}
                    (NONE, fold) => folds.set(fold, now[first])?,
                    (fold, NONE) => {
                        folds.set(fold, now[i])?;
                        place.insert(was, i);
                    }
                    (a, b) => {
                        folds.join(a, b)?;
                    }
                }
            }
        }
        for (at, &fold) in now.iter_mut().zip(&idle) {
            if fold != NONE {
                *at = folds.place(fold);
            }
        }
        let (mut want, mut have) = (Vec::new(), Vec::new());
        let mut shown = Vec::new();
        let hidden = |s: u32| s != NONE && drawn(s);
        let mut lost = sabotage == Sabotage::LoseCluster;
        for c in &self.clusters {
            let tri = |t: &[u8; 3]| t.map(|v| now[c.first as usize + v as usize]);
            if starts(c) {
                want.extend(c.tris.iter().filter_map(|t| canonical(tri(t))));
            }
            let show = drawn(c.group)
                && (sabotage == Sabotage::KeepReplaced || !hidden(c.source));
            if show {
                if lost {
                    lost = false;
                    continue;
                }
                for t in &c.tris {
                    if let Some(t) = canonical(tri(t)) {
                        have.push(t);
                        if self.model == 0 {
                            shown.push((
                                t.map(|v| self.origin + Vec3::from(v.map(f32::from_bits)) * self.step),
                                c.group,
                            ));
                        }
                    }
                }
            }
        }
        want.sort_unstable();
        have.sort_unstable();
        if want != have {
            let extra = have.len() as i64 - want.len() as i64;
            return Err(format!(
                "model {}: {} triangles drawn, {} expected ({extra:+}): a hole or a double surface",
                self.model,
                have.len(),
                want.len()
            ));
        }
        Ok((have.len(), shown))
    }

    /// For each point, how far what stands for it may be from the source.
    fn bounds(&self, cut: &Cut, groups: &[Group], bound: &dyn Fn(u32) -> f32) -> Vec<f32> {
        let mut out: Vec<f32> = Vec::with_capacity(self.points.len());
        for (i, p) in self.points.iter().enumerate() {
            let b = if p.group == FAR || cut[p.group as usize] > 0.0 {
                bound(p.group)
            } else {
                let next = self.next[i].iter().map(|&n| out[n as usize]);
                next.fold(groups[p.group as usize].error, f32::max)
            };
            out.push(b);
        }
        out
    }

    /// Finest triangles, the bound on what stands for them, and where they are now.
    fn finest_with_place(&self, bounds: &[f32], cut: &Cut) -> Vec<([Vec3; 3], f32, [Vec3; 3])> {
        let mut now: Vec<Vec3> = Vec::with_capacity(self.points.len());
        for (i, p) in self.points.iter().enumerate() {
            let w = if p.group == FAR { 1.0 } else { cut[p.group as usize] };
            now.push(if w > 0.0 {
                Vec3::from(morph(p.own, p.to, w))
            } else {
                match self.next[i].first() {
                    Some(&n) => now[n as usize],
                    None => Vec3::from(p.to.map(|v| v as f32)),
                }
            });
        }
        let zone = |v: Vec3| self.origin + v * self.step;
        let mut out = Vec::new();
        for c in self.clusters.iter().filter(|c| c.source == NONE) {
            for t in &c.tris {
                let i = t.map(|v| c.first as usize + v as usize);
                out.push((
                    i.map(|i| zone(Vec3::from(self.points[i].own.map(|v| v as f32)))),
                    i.map(|i| bounds[i]).into_iter().fold(0.0, f32::max),
                    i.map(|i| zone(now[i])),
                ));
            }
        }
        out
    }

}
