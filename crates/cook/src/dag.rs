//! The tree of detail of one model.
//!
//! Level by level: gather clusters into groups that fill a page, lock every point a group
//! shares with another, simplify the inside, cut the result into new clusters, and go
//! again. Groups are different each time, so what was locked once is free the next time.

use crate::cluster::{clusterize, gather};
use crate::mesh::{Cluster, Grid, Mesh, Surface, Vert, sphere_around};
use crate::simplify::{Goal, gathered_colors, simplify};
use format::lod::tier_error;
use format::types::page_flags;
use format::world::{FAR_POINTS, FAR_TRIANGLES};
use format::{NEVER, NONE, PAGE_SIZE};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};

/// Room for clusters in a page.
pub const PAGE_ROOM: usize = PAGE_SIZE - size_of::<format::PageHeader>();
/// Steps at or past this one make shapes that are first seen from at least 250 m, where
/// only the baked look is drawn. So their surfaces can be joined.
pub const BAKED_STEP: u8 = 4;
/// Colours are averaged from this step on.
const GATHER_STEP: u8 = 3;
pub const LAST_TIER: u8 = 9;
/// A model or zone bigger than this at 16 km gets more steps before its far record.
const FAR_SHAPE_TRIANGLES: usize = 4_500;

#[derive(Clone, Debug)]
pub struct Options {
    /// Metres the finest level may differ from the source.
    pub source_error: f32,
    /// Colour change (0..1) that counts as a full detail error.
    pub color_tolerance: f64,
}
impl Default for Options {
    fn default() -> Self {
        Self { source_error: 0.002, color_tolerance: 0.12 }
    }
}

/// A group as the cook sees it. Its number is its place in `Dag::groups`.
#[derive(Clone, Debug)]
pub struct GroupOut {
    pub clusters: Vec<Cluster>,
    /// What each point of each cluster becomes in the coarser form.
    pub targets: Vec<Vec<Vert>>,
    pub error: f32,
    pub own_error: f32,
    /// In the model's metres.
    pub sphere: [f64; 4],
    /// Set for groups of placements, which have no clusters here.
    pub batch: Option<usize>,
}

impl GroupOut {
    pub fn triangles(&self) -> usize {
        self.clusters.iter().map(|c| c.tris.len()).sum()
    }
    pub fn pinned(&self) -> bool {
        self.error != NEVER && self.error > tier_error(LAST_TIER + 1)
    }
    pub fn page_flags(&self) -> u8 {
        if self.pinned() { page_flags::PINNED } else { 0 }
    }
}

/// The tier whose band `(E(t), E(t + 1)]` holds an error.
pub fn tier_of(error: f32) -> u8 {
    (0..11).find(|&t| error <= tier_error(t + 1)).unwrap_or(11)
}

pub struct Dag {
    pub grid: Grid,
    pub groups: Vec<GroupOut>,
    /// What is left at the top: the far record of a zone.
    pub top: Vec<Cluster>,
    /// The group the far record is the coarser form of, or the one that stays.
    pub top_group: Option<usize>,
    /// `Builder::scale`.
    pub scale: f32,
}

/// Merged copies of placements that join the zone's shape at step `step`.
pub struct Joining {
    pub step: u8,
    pub clusters: Vec<Cluster>,
}

pub struct Builder<'a> {
    pub grid: Grid,
    pub surfaces: &'a Surfaces,
    pub options: &'a Options,
    /// Largest scale the shape is placed at. Error limits apply at that size; the errors
    /// that come out are for size 1.
    pub scale: f32,
}

/// The surfaces of a zone, each followed by its baked twin.
#[derive(Clone, Debug, Default)]
pub struct Surfaces {
    pub list: Vec<Surface>,
    pub baked: Vec<u32>,
    index: FxHashMap<Surface, u32>,
}
impl Surfaces {
    pub fn add(&mut self, s: Surface) -> u32 {
        if let Some(&i) = self.index.get(&s) {
            return i;
        }
        let i = self.list.len() as u32;
        self.list.push(s);
        self.baked.push(i);
        self.index.insert(s, i);
        self.baked[i as usize] = self.add(s.baked());
        i
    }
    /// The baked twin of a surface, or one that stands for several.
    fn joined(&self, surface: u32, join: u8) -> u32 {
        let baked = self.baked[surface as usize];
        let s = self.list[baked as usize];
        let unlit = |s: &Surface| s.flags & format::types::cluster_flags::UNLIT;
        let same = |o: &Surface| match join {
            0 => false,
            1 => o.material == format::BAKED && o.space == s.space && unlit(o) == unlit(&s),
            _ => o.material == format::BAKED,
        };
        self.list.iter().position(same).map_or(baked, |i| i as u32)
    }
}

#[derive(Clone, Copy)]
struct Step {
    tier: u8,
    /// Largest error allowed after this step, metres.
    error: f32,
    /// Smallest error a group of this step gets, metres.
    least: f32,
    baked: bool,
    /// Points and triangles to reach whatever the error.
    target: Option<(usize, usize)>,
    /// 1: only space and glow tell surfaces apart. 2: nothing does.
    join: u8,
}

struct Result_ {
    targets: Vec<Vec<Vert>>,
    coarse: Vec<Cluster>,
    error: f32,
    /// Error of the coarser shape itself.
    own_error: f32,
}

impl Builder<'_> {
    /// The finest level: the source with what can't be seen taken out.
    pub fn finest(&self, mesh: &Mesh) -> Vec<Cluster> {
        let clusters = clusterize(mesh);
        if self.options.source_error <= 0.0 {
            return clusters;
        }
        let step = Step {
            tier: 0,
            error: self.options.source_error / self.scale,
            least: 0.0,
            baked: false,
            target: None,
            join: 0,
        };
        let mut pending = clusters;
        for _ in 0..2 {
            let before: usize = pending.iter().map(|c| c.tris.len()).sum();
            let (done, mut rest) = self.simplify_all(pending, &step);
            for (_, _, r) in done {
                rest.extend(r.coarse);
            }
            pending = rest;
            for c in &mut pending {
                (c.source, c.source_error, c.source_sphere) = (NONE, 0.0, [0.0; 4]);
            }
            let after: usize = pending.iter().map(|c| c.tris.len()).sum();
            if after * 10 > before * 9 {
                break;
            }
        }
        pending
    }

    /// All levels above `pending`, up to and with `last_step`. Without `far_record` what
    /// is left becomes groups that nothing replaces.
    pub fn build(
        &self,
        pending: Vec<Cluster>,
        mut joining: Vec<Joining>,
        mut groups: Vec<GroupOut>,
        last_step: u8,
        far_record: bool,
    ) -> Dag {
        let mut pending = pending;
        let mut step = 0;
        loop {
            for j in joining.iter_mut().filter(|j| j.step <= step) {
                pending.append(&mut j.clusters);
            }
            let tris: usize = pending.iter().map(|c| c.tris.len()).sum();
            let past = step > last_step;
            if past && (!far_record || tris <= FAR_SHAPE_TRIANGLES || step > LAST_TIER + 4) {
                break;
            }
            pending = self.step(pending, &mut groups, &Step {
                tier: step,
                error: tier_error(step + 1) / self.scale,
                least: tier_error(step) * 1.0001 / self.scale,
                baked: step >= BAKED_STEP,
                target: None,
                join: 0,
            });
            step += 1;
        }
        let top_group = (!pending.is_empty()).then_some(groups.len());
        if far_record {
            pending = self.finish(pending, &mut groups);
        } else if !pending.is_empty() {
            let least = pending.iter().map(|c| c.source_error).fold(0.0, f32::max);
            let own_error = pending.iter().map(|c| c.own_error).fold(0.0, f32::max);
            debug_assert!(least < NEVER);
            let targets = pending.iter().map(|c| c.verts.clone()).collect();
            groups.push(GroupOut {
                sphere: self.sphere(&pending),
                clusters: std::mem::take(&mut pending),
                targets,
                error: NEVER,
                own_error,
                batch: None,
            });
        }
        Dag { grid: self.grid, groups, top: pending, top_group, scale: self.scale }
    }

    /// Brings everything down to one far record. All of it moves together, so nothing
    /// has to be locked.
    fn finish(&self, pending: Vec<Cluster>, groups: &mut Vec<GroupOut>) -> Vec<Cluster> {
        if pending.is_empty() {
            return pending;
        }
        let last = tier_error(LAST_TIER + 1);
        let step = Step {
            tier: LAST_TIER,
            error: last,
            least: 0.0,
            baked: true,
            target: Some((FAR_POINTS, FAR_TRIANGLES)),
            join: 0,
        };
        let all: Vec<&Cluster> = pending.iter().collect();
        let fits = |r: &Result_| {
            let mut v: Vec<_> = r
                .coarse
                .iter()
                .flat_map(|c| &c.verts)
                .map(|v| Vert { surface: 0, ..*v })
                .collect();
            v.sort_unstable();
            v.dedup();
            v.len() <= FAR_POINTS
                && r.coarse.iter().map(|c| c.tris.len()).sum::<usize>() <= FAR_TRIANGLES
        };
        // Points can't leave their surface, so many surfaces can stand in the way. Then
        // they are joined: first the ways of shading, then the spaces.
        let r = (0..3)
            .filter_map(|join| {
                self.simplify_group(&all, &FxHashSet::default(), &Step { join, ..step })
            })
            .find(fits)
            .expect("one surface can always be made this simple");
        let id = groups.len() as u32;
        let sphere = self.sphere(&pending);
        groups.push(GroupOut {
            targets: r.targets,
            error: r.error,
            own_error: pending.iter().map(|c| c.own_error).fold(0.0, f32::max),
            sphere,
            clusters: pending,
            batch: None,
        });
        r.coarse
            .into_iter()
            .map(|c| Cluster {
                source: id,
                source_error: r.error,
                source_sphere: sphere,
                own_error: r.own_error,
                ..c
            })
            .collect()
    }

    fn sphere(&self, clusters: &[Cluster]) -> [f64; 4] {
        let mut list = Vec::new();
        for c in clusters {
            if c.source != NONE {
                list.push(c.source_sphere);
            }
            list.extend(c.verts.iter().map(|v| {
                let p = self.grid.decode(v.pos);
                [p.x, p.y, p.z, 0.0]
            }));
        }
        let mut s = sphere_around(&list);
        // So that rounding to f32 can't put a finer sphere outside.
        s[3] = s[3] * 1.00001 + 1e-3;
        s
    }

    fn step(
        &self,
        pending: Vec<Cluster>,
        groups: &mut Vec<GroupOut>,
        step: &Step,
    ) -> Vec<Cluster> {
        let before = count(&pending);
        let (done, mut rest) = self.simplify_all(pending, step);
        if std::env::var_os("COOK_TRACE").is_some() && self.scale == 1.0 {
            let fine: usize = done.iter().map(|d| count(&d.0)).sum();
            let coarse: usize = done.iter().map(|d| count(&d.2.coarse)).sum();
            eprintln!(
                "step {}: {before} triangles, {} groups went from {fine} to {coarse}, {} stayed",
                step.tier,
                done.len(),
                count(&rest)
            );
        }
        for (members, sphere, r) in done {
            let id = groups.len() as u32;
            groups.push(GroupOut {
                own_error: members.iter().map(|c| c.own_error).fold(0.0, f32::max),
                clusters: members,
                targets: r.targets,
                error: r.error,
                sphere,
                batch: None,
            });
            rest.extend(r.coarse.into_iter().map(|c| Cluster {
                source: id,
                source_error: r.error,
                source_sphere: sphere,
                own_error: r.own_error,
                ..c
            }));
        }
        rest
    }

    /// Groups that got simpler, and the clusters of those that didn't.
    #[allow(clippy::type_complexity)]
    fn simplify_all(
        &self,
        pending: Vec<Cluster>,
        step: &Step,
    ) -> (Vec<(Vec<Cluster>, [f64; 4], Result_)>, Vec<Cluster>) {
        // Some room for points that exist only as targets.
        let room = if step.tier >= GATHER_STEP { PAGE_ROOM * 19 / 20 } else { PAGE_ROOM };
        let sets = gather(&pending, room);
        let locked = shared_places(&pending, &sets);
        let results: Vec<_> = sets
            .par_iter()
            .map(|set| {
                let members: Vec<&Cluster> = set.iter().map(|&c| &pending[c as usize]).collect();
                self.simplify_group(&members, &locked, step)
            })
            .collect();
        let mut slots: Vec<Option<Cluster>> = pending.into_iter().map(Some).collect();
        let (mut done, mut rest) = (Vec::new(), Vec::new());
        for (set, r) in sets.into_iter().zip(results) {
            let members = set.into_iter().filter_map(|c| slots[c as usize].take());
            match r {
                Some(r) => {
                    let members: Vec<_> = members.collect();
                    let sphere = self.sphere(&members);
                    done.push((members, sphere, r));
                }
                None => rest.extend(members),
            }
        }
        (done, rest)
    }

    fn simplify_group(
        &self,
        members: &[&Cluster],
        locked: &FxHashSet<u64>,
        step: &Step,
    ) -> Option<Result_> {
        // One mesh out of the clusters, remembering where each point went.
        let mut index = FxHashMap::default();
        let mut mesh = Mesh::default();
        let mut places: Vec<Vec<u32>> = Vec::with_capacity(members.len());
        for c in members {
            let ids: Vec<u32> = c
                .verts
                .iter()
                .map(|v| {
                    let mut v = *v;
                    if step.baked {
                        let s = self.surfaces.joined(v.surface, step.join);
                        if s != v.surface {
                            v = Vert { surface: s, uv: [0; 2], near: NONE, ..v };
                        }
                    }
                    *index.entry(v).or_insert_with(|| {
                        mesh.verts.push(v);
                        mesh.verts.len() as u32 - 1
                    })
                })
                .collect();
            mesh.tris.extend(c.tris.iter().map(|t| t.map(|v| ids[v as usize])));
            places.push(ids);
        }
        let grid = self.grid.step();
        let own = members.iter().map(|c| c.own_error).fold(0.0, f32::max);
        let before = members.iter().map(|c| c.source_error).fold(0.0, f32::max);
        let budget = (step.error - own) as f64 / grid;
        if step.target.is_none() && (budget <= 0.0 || 2.0 * before > step.error * 1.0001) {
            return None;
        }
        // More triangles than one for each 2.5 x 2.5 errors can't be seen as shape or
        // colour, so colour may give way then.
        let area: f64 = mesh
            .tris
            .iter()
            .map(|t| {
                let p = t.map(|v| crate::mesh::grid_vec(mesh.verts[v as usize].pos));
                (p[1] - p[0]).cross(p[2] - p[0]).length() / 2.0
            })
            .sum::<f64>()
            * grid
            * grid;
        let cap = (area / (2.5 * step.error as f64).powi(2)) as usize;
        let mut best = None;
        for loosen in [1.0, 2.5, 10.0] {
            let goal = Goal {
                budget: budget.max(1e-3),
                color_tolerance: self.options.color_tolerance * loosen,
                target: step.target,
                enough: 0,
            };
            let r = simplify(&mesh, &self.surfaces.list, &|k| locked.contains(&k), goal);
            let few = r.as_ref().is_some_and(|r| r.tris.len() <= cap.max(8));
            best = r.or(best);
            if few || step.target.is_some() || step.least == 0.0 {
                break;
            }
        }
        let s = best?;
        let mut verts = mesh.verts.clone();
        if step.tier >= GATHER_STEP {
            for (i, c) in gathered_colors(&mesh, &s.to).into_iter().enumerate() {
                let v = &mut verts[i];
                if let Some(c) = c
                    && !locked.contains(&v.key())
                    && c.iter().zip(&v.color).any(|(a, b)| a.abs_diff(*b) > 5)
                {
                    v.color = c;
                }
            }
        }
        let coarse_mesh = Mesh::build(s.tris.iter().map(|t| t.map(|v| verts[v as usize])));
        let coarse = clusterize(&coarse_mesh);
        let bytes = |l: &mut dyn Iterator<Item = usize>| l.sum::<usize>();
        let fine_bytes = bytes(&mut members.iter().map(|c| c.bytes()));
        let coarse_bytes = bytes(&mut coarse.iter().map(Cluster::bytes));
        // Not worth a page of its own: wait for a larger error.
        if step.target.is_none() && coarse_bytes * 100 > fine_bytes * 78 {
            return None;
        }
        let moved = (s.error * grid) as f32;
        let own_error = own + moved;
        let look = own + (s.look * budget * grid) as f32;
        let error = own_error.max(look.min(step.error)).max(2.0002 * before).max(step.least);
        Some(Result_ {
            targets: places
                .iter()
                .map(|ids| ids.iter().map(|&v| verts[s.to[v as usize] as usize]).collect())
                .collect(),
            coarse,
            error: if step.target.is_none() { error.min(step.error) } else { error },
            own_error,
        })
    }
}

/// Places used by more than one of the sets.
fn shared_places(clusters: &[Cluster], sets: &[Vec<u32>]) -> FxHashSet<u64> {
    let mut list: Vec<(u64, u32)> = Vec::new();
    for (i, set) in sets.iter().enumerate() {
        for &c in set {
            list.extend(clusters[c as usize].verts.iter().map(|v| (v.key(), i as u32)));
        }
    }
    list.par_sort_unstable();
    list.dedup();
    list.chunk_by(|a, b| a.0 == b.0).filter(|r| r.len() > 1).map(|r| r[0].0).collect()
}

fn count(clusters: &[Cluster]) -> usize {
    clusters.iter().map(|c| c.tris.len()).sum()
}
