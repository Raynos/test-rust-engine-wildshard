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
use crate::across::Sight;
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
    /// The model's own, as the file has it.
    sphere: [f32; 4],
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
    pub apart: Apart,
}

/// Corners where separate copies touch, seen apart.
#[derive(Clone, Copy, Debug, Default)]
pub struct Apart {
    pub places: usize,
    /// Metres that one point of the pair has slid away from the other. A point may slide
    /// far along a flat side and open nothing, so this is no gap: `check_distance` judges that.
    pub widest: f32,
}
impl Apart {
    fn add(&mut self, o: Self) {
        self.places += o.places;
        self.widest = self.widest.max(o.widest);
    }
}

pub struct Prover {
    groups: Vec<Group>,
    parents: Vec<Vec<u32>>,
    pages: Vec<(u32, u32)>,
    trees: Vec<Tree>,
    page_count: usize,
    /// Squares that the source has edges all along, so that every cut must have them too.
    whole: Vec<f32>,
    pub sabotage: Sabotage,
    pub stats: Stats,
    /// Where the last `run` found a border open.
    pub gaps: Vec<Gap>,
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

/// A drawn triangle in zone metres, its group, and whether its back is drawn too.
pub type Drawn = ([Vec3; 3], u32, bool);
type Corner = [u32; 3];
type Tri = [Corner; 3];

/// Starts at its smallest corner, so that equal triangles look equal. None if it has no
/// area because two corners are in one place.
pub(crate) fn canonical(t: Tri) -> Option<Tri> {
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

/// Whether what is drawn is what should be: each triangle, as often as it should be there. In the zone's `last` shape many
/// small ones may have become the same one, facing the same way: it's in the file once, which looks the same. A front and a
/// back that lie on one another are two. All of that shape is of one baked material, so a material can't be told here:
/// the simplifier looks after that, see `drop_twins`.
fn same_triangles(want: &mut Vec<Tri>, have: &mut Vec<Tri>, last: bool) -> bool {
    want.sort_unstable();
    have.sort_unstable();
    if last {
        want.dedup();
        have.dedup();
    }
    want == have
}

type Full = [(Corner, [u32; 2]); 3];

/// The same for a group that has gone all the way to its coarser form, with looks. In the `last` shape each place has a
/// triangle in both or in neither, and what the coarser form keeps there looks like one of those that came together.
fn same_ends(fine: &mut [Full], coarse: &mut [Full], last: bool) -> bool {
    fine.sort_unstable();
    coarse.sort_unstable();
    if !last {
        return fine == coarse;
    }
    let places = |list: &[Full]| {
        let mut p: Vec<Tri> = list.iter().map(|t| t.map(|v| v.0)).collect();
        p.sort_unstable();
        p.dedup();
        p
    };
    places(fine) == places(coarse) && coarse.iter().all(|t| fine.binary_search(t).is_ok())
}

/// The card leaves out a cluster whose ball is out of view or behind something. So the ball has to hold each of its points,
/// where it is and where it goes: then it holds all between them. A 32-bit number may round the middle by a little.
fn points_in_ball(c: &format::Cluster, points: &[format::Point]) -> Result<(), String> {
    let (mid, step) = (c.center.map(f64::from), 2f64.powi(-(c.grid_log2 as i32)));
    let most = c.radius as f64 + 2e-7 * mid.iter().fold(0.0, |a: f64, v| a.max(v.abs()));
    for q in &points[c.first_point as usize..][..c.point_count as usize] {
        for v in [q, &points[q.target() as usize]] {
            let p = v.pos();
            let off = (0..3).map(|k| (c.origin[k] as f64 + p[k] as f64 * step - mid[k]).powi(2)).sum::<f64>().sqrt();
            if off > most {
                return Err(format!("group {}: a point is {off} m from the middle of its cluster's ball, which is {} m wide", c.group, c.radius));
            }
        }
    }
    Ok(())
}

/// The same for a page of copies, which goes as a whole: its ball has to hold each copy's.
fn copies_in_ball(page: &[u8], ball: [f32; 4], trees: &[Tree]) -> Result<(), String> {
    let (runs, list) = Page::parse_instances(page).map_err(|e| e.to_string())?;
    let (mid, wide) = (glam::DVec3::new(ball[0] as f64, ball[1] as f64, ball[2] as f64), ball[3] as f64);
    for r in runs {
        let own = trees[r.model as usize].sphere.map(f64::from);
        for i in &list[r.first as usize..][..r.count as usize] {
            let [x, y, z, big] = crate::cook::ball_of_copy(i, own);
            let reach = glam::DVec3::new(x, y, z).distance(mid) + big;
            if reach > wide * 1.00001 + 0.001 {
                return Err(format!("model {}: a copy at {:?} reaches {reach} m from the middle of its page's ball, which is {wide} m wide", r.model, i.pos));
            }
        }
    }
    Ok(())
}

/// All that one check found, the first forty in words.
fn refused(red: Vec<String>) -> Result<(), String> {
    const SAID: usize = 40;
    match red.len() {
        0 => Ok(()),
        1 => Err(red.concat()),
        n => Err(format!("{}\n{n} like this{}", red[..n.min(SAID)].join("\n"), if n > SAID { format!(", the first {SAID} are above") } else { String::new() })),
    }
}

impl Prover {
    pub fn new(file: &[u8]) -> Result<Self, String> {
        Self::open(file, true)
    }
    /// For pages made from a zone file. They hold the same light in other shares of colour, sun and sky, so at
    /// weight 0 only places have to be the same. `back::ends_meet` measures the light.
    pub fn of_made(file: &[u8]) -> Result<Self, String> {
        Self::open(file, false)
    }
    fn open(file: &[u8], looks: bool) -> Result<Self, String> {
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
                sphere: m.sphere,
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
            // Copies on a mover have their places in its frame, and the page doesn't go by their ball.
            if e.kind == format::page_kind::INSTANCES && Page::header(page).is_ok_and(|h| h.mover < 0) {
                copies_in_ball(page, e.sphere, &trees)?;
            }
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
                points_in_ball(c, p.points)?;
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
            whole: vec![],
            gaps: vec![],
        };
        // All three, so that one refusal says all there is to mend.
        let red: Vec<String> = [p.check_ends(looks), p.check_strays(), p.check_spheres()].into_iter().filter_map(Result::err).collect();
        if !red.is_empty() {
            return Err(red.join("\n"));
        }
        p.stats = Stats::default();
        Ok(p)
    }

    /// At weight 0 every group must be its coarser form exactly: the same triangles with
    /// the same places, colours, normals and light. Without `looks` only places count.
    fn check_ends(&self, looks: bool) -> Result<(), String> {
        let mut red: Vec<(u32, u32, String)> = Vec::new();
        for tree in &self.trees {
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
                if g == NONE || tree.model > 0 && self.groups[g as usize].error == NEVER {
                    continue;
                }
                // In the far record a triangle may have lost its way of shading.
                let strip = |v: &mut Vec<Full>| {
                    for p in v.iter_mut().flatten() {
                        p.1 = if looks { [p.1[0], p.1[1] & 0xffff_0000] } else { [0; 2] };
                    }
                };
                strip(&mut fine);
                strip(&mut coarse);
                if !same_ends(&mut fine, &mut coarse, tree.model == 0 && g == tree.top) {
                    let said = format!("model {}: group {g} at weight 0 ({} triangles) isn't its coarser form ({})", tree.model, fine.len(), coarse.len());
                    red.push((tree.model as u32, g, said));
                }
            }
        }
        red.sort_unstable();
        refused(red.into_iter().map(|r| r.2).collect())
    }

    /// A model's sphere has to hold every point of its at every step, and the spheres of all its groups. The page looks no
    /// further than its edge: which parts can be wanted at all, whether it is on the screen, whether something hides it.
    fn check_spheres(&self) -> Result<(), String> {
        let inside = |tree: &Tree, at: Vec3, r: f32| {
            let [x, y, z, all] = tree.sphere;
            at.distance(Vec3::new(x, y, z)) + r <= all + all * 2e-6 + 1e-4
        };
        let mut red: Vec<String> = Vec::new();
        for (i, g) in self.groups.iter().enumerate().filter(|(_, g)| g.model > 0 && g.flags & group_flags::BATCH == 0) {
            let [x, y, z, r] = g.sphere;
            if !inside(&self.trees[g.model as usize], Vec3::new(x, y, z), r) {
                red.push(format!("model {}: the sphere of group {i}, {:?}, reaches out of the model's, {:?}", g.model, g.sphere, self.trees[g.model as usize].sphere));
            }
        }
        let place = |tree: &Tree, p: [u32; 3]| tree.origin + Vec3::from(p.map(|v| v as f32)) * tree.step;
        red.par_extend(self.trees.par_iter().filter(|t| t.model > 0).filter_map(|t| {
            let p = t.points.iter().flat_map(|p| [p.own, p.to]).map(|p| place(t, p)).find(|&p| !inside(t, p, 0.0))?;
            Some(format!("model {}: a point at {p:?} lies outside its sphere {:?}", t.model, t.sphere))
        }));
        refused(red)
    }

    /// Whether a model's group is nothing but loose cards with cut-out edges and what little stands behind them: a bush, as
    /// `Set::cards` knows it. It is a cloud as a crown is, so its cards may be as large and as far apart as leaves.
    fn card_cloud(&self, group: u32) -> bool {
        self.trees.iter().filter(|t| t.model > 0).any(|tree| {
            let of: Vec<&C> = tree.clusters.iter().filter(|c| c.group == group).collect();
            let tris: Vec<[[u32; 3]; 3]> =
                of.iter().flat_map(|c| c.tris.iter().map(|t| t.map(|v| tree.points[c.first as usize + v as usize].own))).collect();
            let area = |t: &[[u32; 3]; 3]| {
                let [a, b, c] = t.map(|p| Vec3::from(p.map(|v| v as f32)));
                (b - a).cross(c - a).length()
            };
            let keys: Vec<[u64; 3]> = tris.iter().map(|t| t.map(crate::mesh::pos_key)).collect();
            let cards = crate::mesh::hanging(&keys).into_iter().filter(|p| p.len() <= crate::scene::CARD_TRIANGLES);
            let of_cards: f32 = cards.flatten().map(|t| area(&tris[t])).sum();
            !of.is_empty() && of.iter().all(|c| c.flags & cluster_flags::MASK != 0) && of_cards > 0.8 * tris.iter().map(area).sum::<f32>()
        })
    }

    /// Every group must turn into something no further away than its error allows. Leaves may
    /// be as large as their rule says. From the 0.25 m step on, a shape that is still too heavy
    /// may stray further to get few enough triangles.
    fn check_strays(&self) -> Result<(), String> {
        let mut clouds: std::collections::BTreeMap<u32, (usize, f32)> = Default::default();
        let mut red: Vec<String> = Vec::new();
        for (g, far, crown) in self.strays() {
            let r = &self.groups[g as usize];
            let stretch = match r.tier {
                0..=2 => 1.0,
                3..=7 => crate::dag::STRETCH as f32,
                _ => crate::dag::LAST_STRETCH as f32,
            };
            let most = if crown { stretch.max(crate::dag::CARD as f32) } else { stretch };
            let slack = 2.0 * self.trees[r.model as usize].step / r.error;
            if far > most * 1.02 + slack && far <= crate::dag::CARD as f32 * 1.02 + slack && self.card_cloud(g) {
                let c = clouds.entry(r.model as u32).or_default();
                *c = (c.0 + 1, c.1.max(far));
            } else if far > most * 1.02 + slack {
                red.push(format!(
                    "model {}: group {g} is replaced at an error of {} m, but part of it is {} m \
                     from what it becomes",
                    r.model,
                    r.error,
                    far * r.error
                ));
            }
        }
        for (model, (n, far)) in clouds {
            eprintln!("cook: model {model} is a bush of cards: {n} of its groups may stray as far as leaves, at most {far:.1} times their error");
        }
        refused(red)
    }

    /// How far each group's shape is from what it turns into, in parts of the error at which
    /// that happens: the group, the farthest of its points, and whether it is a crown. Every
    /// triangle counts, also one that shrinks to a line or a dot. So a group that quietly
    /// loses half its shape shows, whatever the reason.
    pub fn strays(&self) -> Vec<(u32, f32, bool)> {
        let mut out: Vec<(u32, f32, bool)> = Vec::new();
        for tree in &self.trees {
            let mut of: FxHashMap<u32, Vec<&C>> = FxHashMap::default();
            for c in tree.clusters.iter().filter(|c| c.group != FAR) {
                of.entry(c.group).or_default().push(c);
            }
            out.par_extend(of.into_par_iter().filter_map(|(g, clusters)| {
                let error = self.groups[g as usize].error;
                if error == NEVER {
                    return None;
                }
                let place = |p: [u32; 3]| Vec3::from(p.map(|v| v as f32)) * tree.step;
                let points = |c: &C| {
                    let n = c.tris.iter().flatten().max().map_or(0, |&v| v as usize + 1);
                    &tree.points[c.first as usize..c.first as usize + n]
                };
                // Most points stay well within reach of their own target.
                let near = error * 0.5;
                let far: Vec<Vec3> = clusters
                    .iter()
                    .flat_map(|c| points(c))
                    .filter(|p| place(p.own).distance(place(p.to)) > near)
                    .map(|p| place(p.own))
                    .collect();
                let mut worst = near;
                if !far.is_empty() {
                    let shapes: Vec<[Vec3; 3]> = clusters
                        .iter()
                        .flat_map(|c| c.tris.iter().map(|t| t.map(|v| place(points(c)[v as usize].to))))
                        .collect();
                    for p in far {
                        let mut d = f32::MAX;
                        for t in &shapes {
                            d = d.min(triangle_distance2(p, t));
                            if d <= worst * worst {
                                break;
                            }
                        }
                        worst = worst.max(d.sqrt());
                    }
                }
                let crown = self.groups[g as usize].flags & group_flags::LEAVES != 0;
                Some((g, worst / error, crown))
            }));
        }
        out.sort_unstable_by_key(|s| s.0);
        out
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
            let (n, drawn, apart) = r?;
            self.stats.triangles += n;
            self.stats.apart.add(apart);
            if i == 0 {
                zone = drawn;
            }
        }
        for &half in &self.whole {
            outline(&zone, half)?;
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
            // On its way to the coarser form, which may stray further than this one's limit.
            g if cut[g as usize] < 1.0 => self.parents[g as usize]
                .iter()
                .map(|&p| self.groups[p as usize].own_error)
                .fold(self.groups[g as usize].error, f32::max),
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
            let (t, g, _) = &drawn[rng.below(drawn.len())];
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
        // First every step on its own, from the finest to the far record alone.
        let g = self.groups.iter().find(|g| g.model == 0).map_or([0.0; 4], |g| g.sphere);
        let mut steps = vec![self.camera_cut([g[0], g[1], g[2]], &|_| true, &|_| 1.0)];
        steps[0].iter_mut().for_each(|w| *w = 1.0);
        // The camera stands clear of the whole zone, so the finest steps draw coarser shapes far
        // out than their name says: about a thousandth of the distance.
        let away = |t: i32| 1000.5 * 2f32.powi(t) / 64.0 * 1.5 + g[3];
        steps.extend((0..=14).map(|t| {
            self.camera_cut([g[0], g[1] + away(t), g[2]], &|_| true, &|_| 1.0)
        }));
        steps.push(vec![0.0; self.groups.len()]);
        self.whole.clear();
        let source = self.check(&steps[0]).map_err(|e| format!("the source: {e}"))?;
        let [cell, land] = [crate::cook::HALF_CELL, crate::cook::HALF_LAND].map(|v| v as f32);
        let border = outline(&source, cell);
        self.whole = [cell, land].into_iter().filter(|&h| outline(&source, h).is_ok()).collect();
        // Along both lines the two sides must also meet in height at every step. A slit of a
        // sixteenth of the step's error is a sixteenth of a pixel high where the step begins.
        let lines = [cell, land].map(|half| Outline::of(&source, half));
        let mut finest = [vec![0.0; lines[0].tops.len()], lines[1].slits()];
        let step = 2.0 * self.trees[0].step;
        // All of them are named at the end, after the proof has followed every cut.
        let mut parted: Vec<String> = Vec::new();
        self.gaps.clear();
        // What the finest shape shows, for who looks across a place. Made when the first one is found.
        let mut whole: Option<Sight> = None;
        // The pack itself may be open. That too is looked at, or heights alone would excuse gaps in later steps.
        for k in 0..finest[1].len() {
            if finest[1][k] > 0.05 {
                let whole = whole.get_or_insert_with(|| Sight::new(&source));
                finest[1][k] = lines[1].seen_through(k, land, 0.05, whole, None);
            }
        }
        let mut closed = 0;
        for (i, cut) in steps.iter().enumerate() {
            let drawn = self.check(cut).map_err(|e| format!("step cut {i}: {e}"))?;
            let error = if i == 0 { 0.0 } else { 2f32.powi(i as i32 - 1) / 64.0 };
            let most = (error.min(16.0) / 16.0).max(0.05) + step;
            let [outer, inner] = [cell, land].map(|half| Outline::of(&drawn, half));
            // Heights that differ only say where to look. Inside, both sides are in the file: a look across decides.
            let mut slits = inner.slits();
            let named: Vec<usize> = (0..slits.len()).filter(|&k| slits[k] > most).collect();
            if error <= 16.0 && !named.is_empty() {
                let (now, whole) = (Sight::new(&drawn), &*whole.get_or_insert_with(|| Sight::new(&source)));
                for k in named {
                    let open = inner.seen_through(k, land, most, &now, Some(whole));
                    slits[k] = finest[1][k] + open;
                    closed += (open <= most) as usize;
                }
            }
            for (slits, finest, half, tops) in [
                (outer.slits_to(&lines[0], most), &finest[0], cell, &outer.tops),
                (slits, &finest[1], land, &inner.tops),
            ] {
                // From 16 m of error on it's the last shape, again and again.
                if error <= 16.0 && let Err(e) = shut(&slits, finest, most, half, tops) {
                    let from = if i == 0 { 0.0 } else { away(i as i32 - 1) };
                    parted.push(format!("\n  {error} m of error, seen from {from:.0} m above: {e}"));
                    self.gaps.extend(gaps(&slits, finest, most, half, error));
                }
            }
        }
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
        let _ = match border {
            Ok(()) => write!(out, " The outline covers the cell's border from end to end at every step and cut."),
            Err(e) => write!(out, " Border not checked, the source doesn't fill its cell: {e}."),
        };
        if self.whole.contains(&land) {
            let _ = write!(out, " So does the ring's inner edge, at {land} m.");
        }
        let open = finest[1].iter().filter(|v| **v > 0.05).count();
        if open > 0 {
            let _ = write!(
                out,
                " WARNING: the pack itself is open at {land} m, along {:.1} m of the line and up to {:.2} m high.",
                open as f32 * SPOTS,
                finest[1].iter().copied().fold(0.0, f32::max)
            );
        }
        if closed > 0 {
            let _ = write!(
                out,
                " At {closed} places and steps along {land} m the two sides end at different heights, but no look across finds a gap."
            );
        }
        if s.apart.places > 0 {
            let _ = write!(
                out,
                " Corners where separate copies touch: {} seen apart, {:.3} m at most.",
                s.apart.places, s.apart.widest
            );
        }
        if !parted.is_empty() {
            return Err(format!(
                "{out}\nBut the two sides of a border end at different heights, and the sky shows between them:{}",
                parted.concat()
            ));
        }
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

/// Whether triangles have edges along the whole of a square around the middle, `half` metres
/// to each side. Where they don't, the sky shows between them and what comes next.
pub fn outline(drawn: &[Drawn], half: f32) -> Result<(), String> {
    for (side, (axis, at)) in [(0, -half), (0, half), (2, -half), (2, half)].into_iter().enumerate() {
        let along = 2 - axis;
        let mut spans: Vec<(f32, f32)> = Vec::new();
        for (t, ..) in drawn {
            for k in 0..3 {
                let (a, b) = (t[k], t[(k + 1) % 3]);
                if a[axis] == at && b[axis] == at {
                    spans.push((a[along].min(b[along]), a[along].max(b[along])));
                }
            }
        }
        spans.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut end = -half;
        for (a, b) in spans.into_iter().chain([(half, half)]) {
            // What lies on the same line past the square's corner isn't part of it.
            if a > end + 1e-3 && end < half {
                let side = ["west", "east", "north", "south"][side];
                return Err(format!("the {side} border at {half} m is open from {end} to {a} m"));
            }
            end = end.max(b);
        }
    }
    Ok(())
}

/// Metres between the places along a border where the two sides are compared.
pub(crate) const SPOTS: f32 = 0.5;
/// How far before the line something may stand and close a gap in it, for who looks across it.
const NEAR_LINE: f32 = 1.5;
/// How far behind it, for steep faces: a rock whose top edge lies on the line has its face
/// further in. Ground that rises there closes nothing, and what is seen from beyond that is not
/// what should be there.
pub const BEHIND_LINE: f32 = 12.0;

/// Things this high may stand on ground that crosses the outer border and be gone on one side of
/// it: the ground under a kerb closes the line without it.
const KERB: f32 = 0.2;

/// The heights along the four sides of a square, one entry for each spot.
pub struct Outline {
    /// The highest edge on the line, of what lies inside the square and of what lies outside.
    /// A crease of a wall counts only where no ground of the same side meets the line.
    pub(crate) tops: Vec<[f32; 2]>,
    /// The edges on the line of all that lies inside and faces up.
    floors: Vec<Vec<f32>>,
    /// From where to where a face is seen that closes the line, looking level across it from
    /// outside, and from inside.
    closed: [Vec<Vec<(f32, f32)>>; 2],
}

impl Outline {
    pub fn of(drawn: &[Drawn], half: f32) -> Self {
    let n = (2.0 * half / SPOTS) as usize - 1;
    let mut all = Self { tops: vec![], floors: vec![], closed: Default::default() };
    for (axis, at) in [(0, -half), (0, half), (2, -half), (2, half)] {
        let along = 2 - axis;
        let mut tops = vec![[f32::NEG_INFINITY; 2]; n];
        let mut floors: Vec<Vec<f32>> = vec![vec![]; n];
        let mut creases = vec![[f32::NEG_INFINITY; 2]; n];
        let mut grounds = vec![[false; 2]; n];
        // A wall that touches the line and goes on both above and below, on the same side of it,
        // has a crease there and no end. For each such edge and side: goes on above, below, and
        // is an edge of ground.
        let edge = |a: Vec3, b: Vec3| {
            let [a, b] = [a, b].map(|p| p.to_array().map(f32::to_bits));
            if a < b { (a, b) } else { (b, a) }
        };
        let on_line = |t: &[Vec3; 3], k: usize| {
            let off = t.map(|p| (p[axis] - at) * at.signum());
            let (a, b, c) = (t[k], t[(k + 1) % 3], off[(k + 2) % 3]);
            (off[k] == 0.0 && off[(k + 1) % 3] == 0.0 && c != 0.0 && a[along] != b[along]).then_some((a, b, c > 0.0))
        };
        let ground = |t: &[Vec3; 3]| (t[1] - t[0]).cross(t[2] - t[0]).normalize_or_zero().y > 0.5;
        let mut goes_on: FxHashMap<_, [bool; 3]> = FxHashMap::default();
        for (t, ..) in drawn {
            for k in 0..3 {
                if let Some((a, b, outside)) = on_line(t, k) {
                    let e = goes_on.entry((edge(a, b), outside)).or_default();
                    let third = t[(k + 2) % 3].y;
                    e[0] |= third > a.y.max(b.y);
                    e[1] |= third < a.y.min(b.y);
                    e[2] |= ground(t);
                }
            }
        }
        let mut closed: [Vec<Vec<(f32, f32)>>; 2] = [vec![vec![]; n], vec![vec![]; n]];
        let out = at.signum();
        let spot = |k: usize| (k as f32 + 0.73) * SPOTS - half;
        let spots = |a: f32, b: f32| {
            let first = ((a + half) / SPOTS - 0.73).ceil().max(0.0) as usize;
            let last = ((b + half) / SPOTS - 0.73).floor();
            first..if last < 0.0 { 0 } else { (last as usize + 1).min(n) }
        };
        for (t, _, both) in drawn {
            let off = t.map(|p| (p[axis] - at) * out);
            let (low, high) = (off[0].min(off[1]).min(off[2]), off[0].max(off[1]).max(off[2]));
            if low > BEHIND_LINE || high < -BEHIND_LINE {
                continue;
            }
            let normal = (t[1] - t[0]).cross(t[2] - t[0]).normalize_or_zero();
            let up = normal.y > 0.5;
            for k in 0..3 {
                if let Some((a, b, outside)) = on_line(t, k) {
                    let crease = goes_on[&(edge(a, b), outside)] == [true, true, false];
                    for i in spots(a[along].min(b[along]), a[along].max(b[along])) {
                        let y = a.y + (b.y - a.y) * (spot(i) - a[along]) / (b[along] - a[along]);
                        let top = &mut if crease { &mut creases } else { &mut tops }[i][outside as usize];
                        *top = top.max(y);
                        grounds[i][outside as usize] |= up;
                        if !outside && up {
                            floors[i].push(y);
                        }
                    }
                }
            }
            let (a, b) = (t[0][along].min(t[1][along]).min(t[2][along]), t[0][along].max(t[1][along]).max(t[2][along]));
            for i in spots(a, b) {
                // The cut through the triangle at this spot, and what of it closes the line.
                let mut ends: [(f32, f32); 2] = [(0.0, 0.0); 2];
                let mut count = 0;
                for k in 0..3 {
                    let (a, b) = (t[k], t[(k + 1) % 3]);
                    let f = (spot(i) - a[along]) / (b[along] - a[along]);
                    if a[along] != b[along] && (0.0..1.0).contains(&f) && count < 2 {
                        let p = a + (b - a) * f;
                        ends[count] = ((p[axis] - at) * out, p.y);
                        count += 1;
                    }
                }
                let [(d0, y0), (d1, y1)] = ends;
                if count < 2 {
                    continue;
                }
                let y = |d: f32| if d0 == d1 { y0 } else { y0 + (y1 - y0) * ((d - d0) / (d1 - d0)).clamp(0.0, 1.0) };
                let facing = normal[axis] * out;
                let behind = if normal.y.abs() < 0.7 { BEHIND_LINE } else { NEAR_LINE };
                for (k, from, to, seen) in [
                    (0, -behind, NEAR_LINE, *both || facing > 0.0),
                    (1, -NEAR_LINE, behind, *both || facing < 0.0),
                ] {
                    if !seen || d0.min(d1) > to || d0.max(d1) < from {
                        continue;
                    }
                    let (e0, e1) = if d0 == d1 { (y0, y1) } else { (y(d0.clamp(from, to)), y(d1.clamp(from, to))) };
                    closed[k][i].push((e0.min(e1), e0.max(e1)));
                }
            }
        }
        for ((top, crease), ground) in tops.iter_mut().zip(&creases).zip(&grounds) {
            for side in 0..2 {
                if !ground[side] {
                    top[side] = top[side].max(crease[side]);
                }
            }
        }
        closed.iter_mut().flatten().for_each(|c| c.sort_by(|a, b| a.0.total_cmp(&b.0)));
        all.tops.append(&mut tops);
        all.floors.append(&mut floors);
        for (a, c) in all.closed.iter_mut().zip(&mut closed) {
            a.append(c);
        }
    }
    all
    }

    /// Whether this spot of the line can be judged at all: something ends on both sides of it. Where nothing of the zone comes near,
    /// as round islands in the sky, a wall that hangs from the outer edge itself and is seen from inside does as well.
    pub(crate) fn judged(&self, k: usize) -> bool {
        let [inner, outer] = self.tops[k];
        outer.is_finite() && (inner.is_finite() || self.closed[1][k].iter().any(|&(low, high)| low < outer - 0.05 && high >= outer - 0.05))
    }

    /// Metres of height between `a` and `b` that nothing closes.
    fn open(closed: &[(f32, f32)], a: f32, b: f32) -> f32 {
        if !a.is_finite() || !b.is_finite() {
            return 0.0;
        }
        let (mut from, to) = (a.min(b), a.max(b));
        let mut open = 0.0;
        for &(a, b) in closed {
            open += (a.min(to) - from).max(0.0);
            from = from.max(b.min(to));
        }
        open + (to - from).max(0.0)
    }

    /// Where the land inside and the land outside end at different heights, and who looks from
    /// the lower side sees no face there: the sky shows through. Metres of height for each spot.
    pub fn slits(&self) -> Vec<f32> {
        let look = |t: &[f32; 2]| &self.closed[(t[0] < t[1]) as usize];
        self.tops.iter().enumerate().map(|(k, t)| Self::open(&look(t)[k], t[0], t[1])).collect()
    }

    /// Metres of height that are truly open at spot `k`, for who looks across the line from its lower side: the most
    /// that any one direction shows.
    pub fn seen_through(&self, k: usize, half: f32, most: f32, now: &Sight, finest: Option<&Sight>) -> f32 {
        let n = self.tops.len() / 4;
        let [inside, outside] = self.tops[k];
        if !inside.is_finite() || !outside.is_finite() {
            return 0.0;
        }
        let along = ((k % n) as f32 + 0.73) * SPOTS - half;
        let out = [Vec3::NEG_X, Vec3::X, Vec3::NEG_Z, Vec3::Z][k / n];
        let place = out * half + if k / n < 2 { Vec3::Z } else { Vec3::X } * along;
        let over = if inside < outside { out } else { -out };
        now.open(place, over, [inside.min(outside), inside.max(outside)], most, finest)
    }

    /// The same between this outline and what a neighbour with the finest shape has there, where
    /// `most` metres may be open.
    pub fn slits_to(&self, finest: &Self, most: f32) -> Vec<f32> {
        let spot = |(k, (t, f)): (usize, (&[f32; 2], &[f32; 2]))| {
            let ground = finest.floors[k]
                .iter()
                .filter(|y| f[0] - **y <= KERB)
                .any(|y| self.floors[k].iter().any(|now| (now - y).abs() <= most));
            if t[0] < f[0] && ground {
                return 0.0;
            }
            // Behind the border a neighbour stands with its finest shape, seen from outside too.
            Self::open(if t[0] > f[0] { &self.closed[0][k] } else { &finest.closed[0][k] }, t[0], f[0])
        };
        self.tops.iter().zip(&finest.tops).enumerate().map(spot).collect()
    }
}

/// A stretch of a line where the sky shows between its two sides.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Gap {
    /// Metres from the middle to the line.
    pub half: f32,
    /// West, east, north, south.
    pub side: usize,
    /// From where to where along it.
    pub along: [f32; 2],
    /// The step's error.
    pub error: f32,
}

/// The stretches where a line is open by more than `most` past what the finest shape already is.
fn gaps(slits: &[f32], finest: &[f32], most: f32, half: f32, error: f32) -> Vec<Gap> {
    let n = slits.len() / 4;
    let mut out: Vec<Gap> = Vec::new();
    for k in (0..slits.len()).filter(|&k| slits[k] - finest[k] > most) {
        let (side, at) = (k / n, ((k % n) as f32 + 0.73) * SPOTS - half);
        match out.last_mut() {
            Some(g) if g.side == side && at - g.along[1] < PLACES_APART => g.along[1] = at,
            _ => out.push(Gap { half, side, along: [at, at], error }),
        }
    }
    out
}

/// Says where a line is open by more than `most` past what the finest shape already is, and by
/// how much more.
fn shut(slits: &[f32], finest: &[f32], most: f32, half: f32, tops: &[[f32; 2]]) -> Result<(), String> {
    let over: Vec<f32> = slits.iter().zip(finest).map(|(s, f)| if s - f > most { s - f } else { 0.0 }).collect();
    // The highest places, each away from those before it: one known opening must not hide others.
    let n = slits.len() / 4;
    let mut order: Vec<usize> = (0..over.len()).filter(|&i| over[i] > 0.0).collect();
    order.sort_by(|&a, &b| over[b].total_cmp(&over[a]).then(a.cmp(&b)));
    let mut places: Vec<usize> = vec![];
    for i in order {
        let apart = |&p: &usize| p / n != i / n || (p % n).abs_diff(i % n) as f32 * SPOTS >= PLACES_APART;
        if places.len() < 3 && places.iter().all(apart) {
            places.push(i);
        }
    }
    if places.is_empty() {
        return Ok(());
    }
    let length = over.iter().filter(|v| **v > 0.0).count() as f32 * SPOTS;
    let named = places.iter().map(|&at| {
        let known = if finest[at] >= 0.01 { format!(" (and {:.2} m in the finest shape)", finest[at]) } else { String::new() };
        let side = ["west", "east", "north", "south"][at / n];
        let from = tops[at][0].min(tops[at][1]);
        let from = if from.is_finite() { format!(", from y {from:.2} up") } else { String::new() };
        format!("{:.2} m high on the {side} side at {:.0} m{from}{known}", over[at], (at % n) as f32 * SPOTS - half)
    });
    Err(format!(
        "at {half} m, up to {}, where {most:.2} m is allowed; {length:.0} m of the line in all, {:.0} m2",
        named.collect::<Vec<_>>().join(", "),
        over.iter().sum::<f32>() * SPOTS
    ))
}

/// Metres between two open places that are named each on their own.
const PLACES_APART: f32 = 20.0;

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
        for c in self.clusters.iter().filter(|c| c.source != NONE).rev() {
            for t in c.tris.iter().rev() {
                if let Some((k, ids)) = turned(c, t, &|p| p.own) {
                    by_triangle.entry((c.source, k)).or_default().push(ids);
                }
            }
        }
        let mut leaf_next: FxHashMap<u32, Vec<u32>> = FxHashMap::default();
        for c in self.clusters.iter().filter(|c| c.flags & cluster_flags::LOOSE != 0) {
            for t in &c.tris {
                if let Some((k, ids)) = turned(c, t, &|p| p.to)
                    && let Some(to) = by_triangle.get_mut(&(c.group, k)).and_then(Vec::pop)
                {
                    for (a, b) in ids.into_iter().zip(to) {
                        leaf_next.entry(a).or_default().push(b);
                    }
                }
            }
        }
        // Leaves that a coarser form joins into one mesh follow its rule: same place, same way.
        let one_mesh: rustc_hash::FxHashSet<u32> = self
            .clusters
            .iter()
            .filter(|c| c.source != NONE && c.flags & cluster_flags::LOOSE == 0)
            .map(|c| c.source)
            .collect();
        self.next = self
            .points
            .iter()
            .enumerate()
            .map(|(i, p)| if p.loose && !one_mesh.contains(&p.group) {
                leaf_next.remove(&(i as u32)).unwrap_or_default()
            } else { by_place.get(&(p.group, pos_key(p.to))).cloned().unwrap_or_default() })
            .collect();
    }

    /// The group whose coarser form a point belongs to.
    fn from(&self, point: usize) -> u32 {
        let k = self.clusters.partition_point(|c| c.first as usize <= point) - 1;
        self.clusters[k].source
    }

    fn check(
        &self,
        cut: &Cut,
        groups: &[Group],
        sabotage: Sabotage,
    ) -> Result<(usize, Vec<Drawn>, Apart), String> {
        let bits = |p: [f32; 3]| p.map(f32::to_bits);
        let drawn = |g: u32| g == FAR || cut[g as usize] > 0.0;
        if self.model > 0 && (self.top == NONE || !drawn(self.top)) {
            return Ok((0, vec![], Apart::default()));
        }
        // Where every point is now.
        let mut now: Vec<Corner> = Vec::with_capacity(self.points.len());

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
                for &n in &self.next[i] {
                    if n as usize >= i {
                        return Err("a coarser cluster comes after its finer group".into());
                    }
                    let a = now[n as usize];
                    if *at.get_or_insert(a) != a {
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
                at.unwrap_or_else(|| bits(p.to.map(|v| v as f32)))
            };
            now.push(at);
        }
        // Joined at the finest level means joined now. That holds within the zone's own shape
        // and within the copies of one batch, which become part of it together. Copies of
        // different batches never were one surface: each has had its own detail all along.
        // Each stays within its groups' errors of its own source, which `check_distance` tests.
        let mut place: FxHashMap<(u32, Corner), usize> = FxHashMap::default();
        let mut touching: FxHashMap<Corner, usize> = FxHashMap::default();
        let mut apart = Apart::default();
        let (mut want, mut have) = (Vec::new(), Vec::new());
        let mut shown = Vec::new();
        let hidden = |s: u32| s != NONE && drawn(s);
        let mut lost = sabotage == Sabotage::LoseCluster;
        for c in &self.clusters {
            // Merged copies start where their batch ends.
            let starts = c.source == NONE
                || (groups[c.source as usize].flags & group_flags::BATCH != 0 && !drawn(c.source));
            let tri = |t: &[u8; 3]| t.map(|v| now[c.first as usize + v as usize]);
            if starts {
                for t in &c.tris {
                    for v in t.iter().filter(|_| c.flags & cluster_flags::LOOSE == 0) {
                        let i = c.first as usize + *v as usize;
                        let was = self.points[i].own;
                        let first = *touching.entry(was).or_insert(i);
                        if now[first] != now[i] && self.from(first) != c.source {
                            let at = |i: usize| Vec3::from(now[i].map(f32::from_bits));
                            let gap = at(first).distance(at(i)) * self.step;
                            apart.add(Apart { places: 1, widest: gap });
                        }
                        let first = *place.entry((c.source, was)).or_insert(i);
                        if now[first] != now[i] {
                            let at = |i: usize| now[i].map(f32::from_bits);
                            return Err(format!(
                                "crack: source point {was:?} of model {} is in two places: \
                                 {:?} for the {}, {:?} for the {}",
                                self.model,
                                at(first),
                                owner(first),
                                at(i),
                                owner(i)
                            ));
                        }
                    }
                    want.extend(canonical(tri(t)));
                }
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
                                c.flags & cluster_flags::DOUBLE_SIDED != 0,
                            ));
                        }
                    }
                }
            }
        }
        let last = self.model == 0 && (self.top == NONE || !drawn(self.top));
        if !same_triangles(&mut want, &mut have, last) {
            let extra = have.len() as i64 - want.len() as i64;
            return Err(format!(
                "model {}: {} triangles drawn, {} expected ({extra:+}): a hole or a double surface",
                self.model,
                have.len(),
                want.len()
            ));
        }
        Ok((have.len(), shown, apart))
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_may_be_missing_and_a_back_isnt_a_front() {
        let at = |x: f32, z: f32| [x, 1.0, z].map(f32::to_bits);
        let [a, b, c, d] = [at(1.0, 1.0), at(2.0, 1.0), at(1.0, 2.0), at(2.0, 2.0)];
        let list = |l: &[Tri]| -> Vec<Tri> { l.iter().filter_map(|t| canonical(*t)).collect() };
        let same = |want: &[Tri], have: &[Tri], last| same_triangles(&mut list(want), &mut list(have), last);
        let (front, back, next) = ([a, b, c], [a, c, b], [b, d, c]);
        for last in [false, true] {
            assert!(same(&[front, back, next], &[next, [b, c, a], back], last), "the same, from another corner on");
            assert!(!same(&[front, back, next], &[front, next], last), "the back is gone");
            assert!(!same(&[front, back, next], &[back, next], last), "the front is gone");
            assert!(!same(&[front, back, next], &[front, front, next], last), "a front for a back");
            assert!(!same(&[front, back, next], &[front, back], last), "a hole");
            assert!(!same(&[front, back], &[front, back, next], last), "one too many");
        }
        assert!(same(&[front, front, next], &[front, next], true));
        assert!(!same(&[front, front, next], &[front, next], false), "nearer by each of them counts");
        // The same where a group has gone all the way, and there looks count too.
        let look = |l: &[(Tri, u32)]| -> Vec<Full> { l.iter().map(|(t, n)| canonical(*t).expect("a triangle").map(|v| (v, [*n, 0]))).collect() };
        let ends = |fine: &[(Tri, u32)], coarse: &[(Tri, u32)], last| same_ends(&mut look(fine), &mut look(coarse), last);
        for last in [false, true] {
            assert!(ends(&[(front, 1), (back, 1), (next, 2)], &[(next, 2), (back, 1), (front, 1)], last));
            assert!(!ends(&[(front, 1), (back, 1), (next, 2)], &[(front, 1), (next, 2)], last), "the back is gone");
            assert!(!ends(&[(front, 1), (next, 2)], &[(front, 1)], last), "a hole");
            assert!(!ends(&[(front, 1)], &[(front, 1), (next, 2)], last), "one too many");
            assert!(!ends(&[(front, 1), (next, 2)], &[(front, 3), (next, 2)], last), "a look that none of them had");
        }
        assert!(ends(&[(front, 1), (front, 3), (next, 2)], &[(front, 3), (next, 2)], true));
        assert!(!ends(&[(front, 1), (front, 1), (next, 2)], &[(front, 1), (next, 2)], false), "nearer by each of them counts");
    }

    /// One group whose coarser form is in groups 1 and 2, which share the place `P`. Group 1
    /// moves it on in its next step. Group 2 may have a triangle left there by then, or not.
    /// If not, nothing told group 1 to wait: with pages arriving late, group 2 can still be
    /// drawn with a triangle at `P` while the place has gone. So that must be reported. A file
    /// from before the cook knew this (a made-up forest) had such gaps.
    fn shared_corner(kept: bool, lost: bool) -> Result<usize, String> {
        const P: Corner = [10, 0, 10];
        let mut t = Tree {
            model: 0,
            points: vec![],
            sphere: [0.0, 0.0, 0.0, 1e9],
            clusters: vec![],
            next: vec![],
            origin: Vec3::ZERO,
            step: 1.0,
            far_error: 100.0,
            top: 0,
        };
        let mut add = |group: u32, source: u32, tris: &[[(Corner, Corner); 3]]| {
            let first = t.points.len() as u32;
            for &(own, to) in tris.iter().flatten() {
                t.points.push(super::P { own, to, look: [0; 2], to_look: [0; 2], group, loose: false });
            }
            let tris = (0..tris.len() as u8).map(|i| [i * 3, i * 3 + 1, i * 3 + 2]).collect();
            t.clusters.push(C { group, source, first, tris, flags: 0, material: 0 });
        };
        let still = |p: Corner| (p, p);
        let (a, b) = ([0, 0, 0], [0, 0, 20]);
        let (c, d, e) = ([20, 0, 0], [30, 0, 10], [20, 0, 20]);
        let far = [12, 0, 12];
        // What is left at the end: a triangle of group 1 with `P` moved on, and group 2's.
        let f = [16, 0, 10];
        let mut last = vec![[still(a), still(far), still(b)], [still(c), still(d), still(e)]];
        let mut second = vec![[still(c), still(d), still(e)]];
        if kept {
            last.push([still(far), still(f), still(c)]);
            second.push([(P, far), still(f), still(c)]);
        }
        if lost {
            last.pop();
            second.pop();
        }
        add(FAR, 0, &last);
        add(0, 1, &[[still(a), (P, far), still(b)]]);
        add(0, 2, &second);
        add(1, 3, &[[still(a), still(P), still(b)]]);
        let shrinks = if kept { still(f) } else { (f, c) };
        add(2, 3, &[[still(P), shrinks, still(c)], [still(c), still(d), still(e)]]);
        let own = |p| still(p);
        add(3, NONE, &[[own(a), own(P), own(b)], [own(P), own(f), own(c)], [own(c), own(d), own(e)]]);
        let group = |error: f32| Group { error, ..bytemuck::Zeroable::zeroed() };
        let groups = [group(16.0), group(8.0), group(8.0), group(4.0)];
        t.link();
        t.check(&vec![0.0; 4], &groups, Sabotage::None).map(|r| r.0)
    }

    #[test]
    fn a_point_outside_its_ball_is_found() {
        let mut c = format::Cluster { center: [100.0, 0.0, 0.0], radius: 1.0, origin: [99.0, 0.0, 0.0], grid_log2: 8, point_count: 1, ..Default::default() };
        // Two points, 1 m to either side of the middle; the first goes to the second.
        let at = |x: u32, to: u32| format::Point::new([x, 0, 0], to);
        let points = [at(0, 1), at(512, 1)];
        assert!(points_in_ball(&c, &points).is_ok());
        c.radius = 0.99;
        assert!(points_in_ball(&c, &points).is_err());
        // The point itself is inside, but where it goes isn't.
        (c.center[0], c.radius) = (99.5, 1.0);
        assert!(points_in_ball(&c, &points).is_err());
    }

    #[test]
    fn a_shared_corner_may_move_only_if_all_still_hold_it() {
        assert_eq!(shared_corner(true, false), Ok(3));
        let emptied = shared_corner(false, false).expect_err("group 2 let go of the corner");
        assert!(emptied.contains("crack"), "{emptied}");
        let lost = shared_corner(true, true).expect_err("a triangle is missing there");
        assert!(lost.contains("a hole") || lost.contains("crack"), "{lost}");
    }
}
