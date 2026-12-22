//! The tree of detail of one model.
//!
//! Level by level: gather clusters into groups that fill a page, lock every point a group
//! shares with another, simplify the inside, cut the result into new clusters, and go
//! again. Groups are different each time, so what was locked once is free the next time.

use stream::meta::{MAX_KIDS, MAX_PARENTS};
use crate::cluster::{GROUP_BYTES, GROUP_VANISHED, Spread, clusterize, clusterize_leaves, gather};
use crate::mesh::{Cluster, Grid, Mesh, Piece, Plan, Surface, Vert, grid_vec, sphere_around};
use crate::simplify::{Goal, gathered_looks, simplify};
use format::lod::tier_error;
use format::world::{FAR_POINTS, FAR_TRIANGLES};
use format::{NEVER, NONE, PAGE_SIZE};
use glam::DVec3;
use rayon::prelude::*;
use rustc_hash::FxHashMap;

/// Room for clusters in a page.
pub const PAGE_ROOM: usize = PAGE_SIZE - size_of::<format::PageHeader>();
/// Steps at or past this one make shapes that are first seen from at least 250 m, where
/// only the baked look is drawn. So their surfaces can be joined.
pub const BAKED_STEP: u8 = 4;
/// From here on, seen from at least 500 m, only space and light tell surfaces apart: flat
/// and smooth, one side and two, become one.
const JOIN_STEP: u8 = 5;
/// From here on, seen from at least 1 km, separate pieces may join.
const REACH_STEP: u8 = 6;
/// Farthest that a corner of a loose leaf may be from its middle, in errors of the step: such
/// leaves are 4 to 8 pixels wide.
const CARD: f64 = 4.0;
/// Seen from closer than 100 m, no leaf may grow past this: about a twig, 40 cm across.
const TWIG: f64 = 0.2;
const TWIG_ERROR: f64 = 100.0 / format::lod::K_OVER_LIMIT as f64;
/// Colours are averaged from this step on.
const GATHER_STEP: u8 = 3;
pub const LAST_TIER: u8 = 9;
/// Triangles that a zone's shape may have when it is first seen at this error. A zone is
/// 562 m wide, so that is one for every two pixels. More can't be seen, and costs pages.
fn most_triangles(error: f32) -> usize {
    (160_000.0 / (error as f64 * error as f64)) as usize
}
/// How far past its error a step may go to get there. The last step has to.
const STRETCH: f64 = 3.0;
const LAST_STRETCH: f64 = 12.0;
/// Finer groups that a model's last group has at most, besides the batches that place it.
pub const MODEL_SOURCES: usize = 10;
/// Bytes in a group, by step. Points that groups share are locked, so larger groups get
/// simpler by more. Far zones change detail as a whole anyway.
pub fn group_room(step: u8) -> usize {
    PAGE_ROOM * match step {
        0..=3 => 1,
        4 | 5 => 2,
        6 => 4,
        _ => 8,
    }
}

#[derive(Clone, Debug)]
pub struct Options {
    /// Metres the finest level may differ from the source.
    pub source_error: f32,
    /// Colour change (0..1) that counts as a full detail error.
    pub color_tolerance: f64,
    /// Print a line as each stage finishes.
    pub progress: bool,
}
impl Default for Options {
    fn default() -> Self {
        Self { source_error: 0.002, color_tolerance: 0.12, progress: false }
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
    /// Finer groups that shrank to nothing. They have no coarser form, so this is what
    /// leads to them.
    pub vanished: Vec<usize>,
}

impl GroupOut {
    pub fn triangles(&self) -> usize {
        self.clusters.iter().map(|c| c.tris.len()).sum()
    }
    pub fn pinned(&self) -> bool {
        // A hair more, since errors double with a little on top.
        self.error != NEVER && self.error > tier_error(LAST_TIER + 1) * 1.01
    }
}

/// The tier whose band `(E(t), E(t + 1)]` holds an error.
pub fn tier_of(error: f32) -> u8 {
    (0..11).find(|&t| error <= tier_error(t + 1)).unwrap_or(11)
}

#[derive(Clone)]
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
    /// Groups that may share it. The streamer also ties a batch to each model it places.
    pub most: usize,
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
    /// For a zone's own shape: the border of its cell, see `Goal`.
    pub cell: Option<[[u32; 2]; 2]>,
}

/// The surfaces of a zone, each followed by its baked twin.
#[derive(Clone, Debug, Default)]
pub struct Surfaces {
    pub list: Vec<Surface>,
    pub baked: Vec<u32>,
    /// The twin that isn't loose leaves.
    solid: Vec<u32>,
    /// The one that stands for all that look alike from far away.
    alike: Vec<u32>,
    /// How each crown of loose leaves gets simpler.
    pub plans: Vec<Plan>,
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
        self.solid.push(i);
        self.alike.push(i);
        self.index.insert(s, i);
        self.baked[i as usize] = self.add(s.baked());
        let flags = s.flags & !format::types::cluster_flags::LOOSE;
        self.solid[i as usize] = self.add(Surface { flags, ..s });
        let baked = s.baked();
        let flags = baked.flags & !format::types::cluster_flags::FLAT;
        let flags = flags | format::types::cluster_flags::DOUBLE_SIDED;
        self.alike[i as usize] = self.add(Surface { flags, ..baked });
        i
    }
    /// The baked twin of a surface, or one that stands for several: 1 for all that look
    /// alike, 2 for a whole space, 3 for everything.
    fn joined(&self, surface: u32, join: u8) -> u32 {
        let alike = self.alike[surface as usize];
        let s = self.list[alike as usize];
        let unlit = |s: &Surface| s.flags & format::types::cluster_flags::UNLIT;
        let same = |o: &Surface| {
            o.material == format::BAKED
                && (join > 2 || o.space == s.space && unlit(o) == unlit(&s))
        };
        match join {
            0 => self.baked[surface as usize],
            1 => alike,
            _ => self.list.iter().position(same).map_or(alike, |i| i as u32),
        }
    }
}

#[derive(Clone, Copy)]
struct Step {
    tier: u8,
    /// Triangles that may be left of all those in this step, and how many there are. 0 for
    /// no such limit.
    aim: usize,
    of: usize,
    /// Largest error allowed after this step, metres.
    error: f32,
    /// Smallest error a group of this step gets, metres.
    least: f32,
    baked: bool,
    /// Points and triangles to reach whatever the error.
    target: Option<(usize, usize)>,
    /// See `Surfaces::joined`.
    join: u8,
    /// Halve every group whatever the error, to have fewer of them.
    halve: bool,
}

/// What is still open between steps.
#[derive(Default)]
struct Open {
    /// Groups that vanished and hang from nothing yet.
    orphans: Vec<usize>,
    spread: Spread,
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
        let clusters = clusterize(mesh, self.wide(0.0));
        if self.options.source_error <= 0.0 {
            return clusters;
        }
        let step = Step {
            tier: 0,
            error: self.options.source_error / self.scale,
            least: 0.0,
            baked: false,
            target: None,
            aim: 0,
            of: 0,
            join: 0,
            halve: false,
        };
        let mut pending = clusters;
        for _ in 0..2 {
            let before: usize = pending.iter().map(|c| c.tris.len()).sum();
            let (done, mut rest) = self.simplify_all(pending, &step, &Spread::default());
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
        let mut source = if far_record { pending.clone() } else { vec![] };
        let mut pending = pending;
        let mut step = 0;
        let mut open = Open::default();
        loop {
            for j in joining.iter_mut().filter(|j| j.step <= step) {
                if far_record {
                    source.extend(j.clusters.iter().cloned());
                }
                open.spread.open(&j.clusters, j.most);
                pending.append(&mut j.clusters);
            }
            if step > last_step {
                break;
            }
            let kept = (pending.len() <= 64 || step >= REACH_STEP).then(|| pending.clone());
            let (had, had_orphans) = (groups.len(), open.orphans.clone());
            let of = count(&pending);
            pending = self.step(pending, &mut groups, &Step {
                tier: step,
                error: tier_error(step + 1) / self.scale,
                least: tier_error(step) * 1.0001 / self.scale,
                baked: step >= BAKED_STEP,
                target: None,
                aim: if far_record { most_triangles(tier_error(step + 1)) } else { 0 },
                of,
                join: (step >= JOIN_STEP) as u8,
                halve: false,
            }, &mut open);
            let more = joining.iter().any(|j| !j.clusters.is_empty());
            if let Some(kept) = kept
                && pending.is_empty()
                && !kept.is_empty()
                && !more
            {
                // Something must be left to stand for it.
                groups.truncate(had);
                (pending, open.orphans) = (kept, had_orphans);
                break;
            }
            step += 1;
        }
        // The last group takes all that is left, so there must be little enough of it. A
        // model's is tied to every batch that places it, too.
        let most = if far_record { MAX_KIDS } else { MODEL_SOURCES };
        for _ in 0..8 {
            let mut from: Vec<u32> = pending.iter().map(|c| c.source).collect();
            from.sort_unstable();
            from.dedup();
            let bytes: usize = pending.iter().map(Cluster::room).sum();
            if from.len() + open.orphans.len() <= most && bytes <= GROUP_BYTES {
                break;
            }
            // Straight to what one group can hold, since each time doubles the error.
            let left = most_triangles(tier_error(LAST_TIER));
            let of = count(&pending);
            pending = self.step(pending, &mut groups, &Step {
                tier: LAST_TIER,
                error: f32::INFINITY,
                least: 0.0,
                baked: last_step >= BAKED_STEP,
                target: None,
                aim: left,
                of,
                join: 0,
                halve: true,
            }, &mut open);
        }
        let Open { orphans, .. } = open;
        let top_group = (!pending.is_empty()).then_some(groups.len());
        if far_record {
            pending = self.finish(pending, &mut groups, orphans, &source);
        } else if !pending.is_empty() {
            let least = pending.iter().map(|c| c.source_error).fold(0.0, f32::max);
            let own_error = pending.iter().map(|c| c.own_error).fold(0.0, f32::max);
            debug_assert!(least < NEVER);
            let targets = pending.iter().map(|c| c.verts.clone()).collect();
            let own = self.sphere(&pending.iter().collect::<Vec<_>>());
            let sphere = around(own, &orphans, &groups);
            groups.push(GroupOut {
                sphere,
                clusters: std::mem::take(&mut pending),
                targets,
                error: NEVER,
                own_error,
                batch: None,
                vanished: orphans,
            });
        }
        Dag { grid: self.grid, groups, top: pending, top_group, scale: self.scale }
    }

    /// Makes the last form of a model simpler still: down to about so many triangles, if that
    /// can be done within an error of `limit`, or `STRETCH` times that as in the far steps of a
    /// zone. `own_error` says how much it is.
    pub fn trim(&self, dag: &mut Dag, triangles: usize, limit: f32) -> bool {
        let Some(top) = dag.top_group else { return false };
        let (crown, solid): (Vec<Cluster>, Vec<Cluster>) =
            std::mem::take(&mut dag.groups[top].clusters).into_iter().partition(|c| c.crown);
        let parts = [solid, crown];
        let all = count(&parts[0]) + count(&parts[1]);
        let step = Step {
            tier: LAST_TIER,
            error: f32::INFINITY,
            least: 0.0,
            baked: true,
            target: None,
            aim: 0,
            of: 0,
            join: 1,
            halve: false,
        };
        // Leaves and the rest get simpler apart, and stay together where they touch.
        let joined: Vec<Cluster> = parts.iter().flatten().cloned().collect();
        let n = parts[0].len() as u32;
        let locked = shared_places(&joined, &[(0..n).collect(), (n..joined.len() as u32).collect()]);
        let below = joined.iter().map(|c| c.source_error).fold(0.0, f32::max);
        let done: Vec<Option<Result_>> = parts
            .iter()
            .map(|part| {
                let most = (triangles * count(part) / all.max(1)).max(4);
                if count(part) <= most {
                    return None;
                }
                let list: Vec<&Cluster> = part.iter().collect();
                let step = Step { target: Some((most, most)), ..step };
                self.simplify_group(&list, &locked, &step).filter(|d| {
                    count(&d.coarse) > 0
                        && d.own_error <= limit * STRETCH as f32
                })
            })
            .collect();
        let left = |(part, d): (&Vec<Cluster>, &Option<Result_>)| count(d.as_ref().map_or(part, |d| &d.coarse));
        let left: usize = parts.iter().zip(&done).map(left).sum();
        let id = top as u32;
        let g = &mut dag.groups[top];
        let sphere = g.sphere;
        if left * 4 >= all * 3 {
            // As it was, in the order the targets have.
            g.clusters = joined;
            g.targets = g.clusters.iter().map(|c| c.verts.clone()).collect();
            return false;
        }
        let gone = g.vanished.clone();
        g.targets = Vec::new();
        let mut error = 0f32;
        let mut own_error = 0f32;
        let mut clusters = Vec::new();
        for (part, d) in parts.iter().zip(done) {
            match d {
                Some(d) => {
                    g.targets.extend(d.targets);
                    clusters.extend(d.coarse);
                    error = error.max(d.error);
                    own_error = own_error.max(d.own_error);
                }
                None => {
                    g.targets.extend(part.iter().map(|c| c.verts.clone()));
                    clusters.extend(part.iter().cloned());
                    own_error = part.iter().map(|c| c.own_error).fold(own_error, f32::max);
                }
            }
        }
        g.clusters = joined;
        let below = gone.iter().map(|&v| dag.groups[v].error).fold(below, f32::max);
        let error = error.min(limit).max(2.0002 * below);
        dag.groups[top].error = error;
        for c in &mut clusters {
            (c.source, c.source_error, c.source_sphere, c.own_error) = (id, error, sphere, own_error);
        }
        dag.top_group = Some(dag.groups.len());
        dag.groups.push(GroupOut {
            sphere,
            targets: clusters.iter().map(|c| c.verts.clone()).collect(),
            clusters,
            error: NEVER,
            own_error,
            batch: None,
            vanished: vec![],
        });
        true
    }

    /// Brings everything down to one far record. All of it moves together, so nothing
    /// has to be locked.
    fn finish(
        &self,
        pending: Vec<Cluster>,
        groups: &mut Vec<GroupOut>,
        orphans: Vec<usize>,
        source: &[Cluster],
    ) -> Vec<Cluster> {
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
            aim: 0,
            of: 0,
            join: 0,
            halve: false,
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
        let r = (1..4)
            .filter_map(|join| {
                self.simplify_group(&all, &[], &Step { join, ..step })
            })
            .find(fits)
            .expect("one surface can always be made this simple");
        let id = groups.len() as u32;
        let sphere = around(self.sphere(&all), &orphans, groups);
        // Errors add up on the way here, though shapes stray to and fro. This one is worth
        // measuring against the source itself.
        let halfway: Vec<Cluster> = pending
            .iter()
            .zip(&r.targets)
            .map(|(c, to)| {
                let mid = |(v, t): (&Vert, &Vert)| {
                    Vert { pos: [0, 1, 2].map(|k| (v.pos[k] + t.pos[k]) / 2), ..*v }
                };
                Cluster { verts: c.verts.iter().zip(to).map(mid).collect(), ..c.clone() }
            })
            .collect();
        let started = source.iter().map(|c| c.own_error).fold(0.0, f32::max);
        let measured = self.far_from(&r.coarse, source, true);
        let measured = measured.max(self.far_from(&halfway, source, false)) + started;
        let own_error = measured.min(r.own_error);
        // The far record takes over at a fixed distance, however far it strays: by then a zone
        // is small, and the change slides. Its own header states the real error.
        let before = pending.iter().map(|c| c.source_error).fold(0.0, f32::max);
        let below = orphans.iter().map(|&o| groups[o].error).fold(before, f32::max);
        let error = own_error.min(tier_error(LAST_TIER + 1)).max(2.0002 * below);
        groups.push(GroupOut {
            vanished: orphans,
            targets: r.targets,
            error,
            own_error: pending.iter().map(|c| c.own_error).fold(0.0, f32::max),
            sphere,
            clusters: pending,
            batch: None,
        });
        r.coarse
            .into_iter()
            .map(|c| Cluster {
                source: id,
                source_error: error,
                source_sphere: sphere,
                own_error,
                ..c
            })
            .collect()
    }

    /// Largest distance from a coarse shape to the source and, if asked, back.
    fn far_from(&self, coarse: &[Cluster], source: &[Cluster], both: bool) -> f32 {
        let shape = |list: &[Cluster]| -> Vec<[glam::Vec3; 3]> {
            let at = |v: &Vert| grid_vec(v.pos).as_vec3();
            let tris = list.iter().flat_map(|c| {
                c.tris.iter().map(|t| t.map(|v| at(&c.verts[v as usize])))
            });
            tris.collect()
        };
        let (a, b) = (shape(coarse), shape(source));
        if a.is_empty() || b.is_empty() {
            return f32::INFINITY;
        }
        let tb = crate::bvh::Bvh::new(&b);
        let from = |list: &[[glam::Vec3; 3]], tree: &crate::bvh::Bvh, n: usize| {
            list.par_iter()
                .map(|t| {
                    let mut worst = 0f32;
                    for x in 0..=n {
                        for y in 0..=n - x {
                            let (u, v) = (x as f32 / n as f32, y as f32 / n as f32);
                            let p = t[0] + (t[1] - t[0]) * u + (t[2] - t[0]) * v;
                            worst = worst.max(tree.nearest(p, 1e6).map_or(1e6, |d| d.0));
                        }
                    }
                    worst
                })
                .reduce(|| 0.0, f32::max)
        };
        // Between the places looked at it can be a little more.
        let there = from(&a, &tb, if both { 24 } else { 3 });
        let back = if both { from(&b, &crate::bvh::Bvh::new(&a), 2) } else { 0.0 };
        there.max(back) * 1.02 * self.grid.step() as f32
    }

    /// `cluster::width` for a step's error, in grid steps.
    fn wide(&self, error: f32) -> f64 {
        crate::cluster::width(error * self.scale) / self.scale as f64 / self.grid.step()
    }

    fn sphere(&self, clusters: &[&Cluster]) -> [f64; 4] {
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
        open: &mut Open,
    ) -> Vec<Cluster> {
        let before = count(&pending);
        let (done, mut rest) = self.simplify_all(pending, step, &open.spread);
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
        // Groups that vanished hang from the nearest group that is at least twice as coarse.
        let mut below: Vec<Vec<usize>> = vec![Vec::new(); done.len()];
        open.orphans.retain(|&o| {
            let g = &groups[o];
            if 2.0002 * g.error > step.error {
                return true;
            }
            let at = |s: &[f64; 4]| DVec3::new(s[0], s[1], s[2]);
            let out = |s: &[f64; 4]| (at(s).distance(at(&g.sphere)) + g.sphere[3] - s[3]).max(0.0);
            let near = done
                .iter()
                .enumerate()
                .filter(|(_, d)| !d.2.coarse.is_empty())
                .map(|(i, d)| (out(&d.1), i))
                .filter(|(far, i)| *far <= done[*i].1[3] * 0.25 && below[*i].len() < GROUP_VANISHED)
                .min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
            match near {
                Some((_, i)) => below[i].push(o),
                None => return true,
            }
            false
        });
        for ((members, sphere, r), vanished) in done.into_iter().zip(below) {
            let id = groups.len() as u32;
            if r.coarse.is_empty() {
                open.orphans.push(id as usize);
            }
            let sphere = around(sphere, &vanished, groups);
            let error = vanished.iter().map(|&o| groups[o].error * 2.0002).fold(r.error, f32::max);
            open.spread.take(&members);
            open.spread.open(&r.coarse.iter().map(|c| Cluster { source: id, ..c.clone() }).collect::<Vec<_>>(), MAX_PARENTS);
            groups.push(GroupOut {
                own_error: members.iter().map(|c| c.own_error).fold(0.0, f32::max),
                clusters: members,
                targets: r.targets,
                error,
                sphere,
                batch: None,
                vanished,
            });
            rest.extend(r.coarse.into_iter().map(|c| Cluster {
                source: id,
                source_error: error,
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
        spread: &Spread,
    ) -> (Vec<(Vec<Cluster>, [f64; 4], Result_)>, Vec<Cluster>) {
        let (loose, pending): (Vec<_>, Vec<_>) =
            pending.into_iter().partition(|c| {
                // Far away the last few leaves join into one mesh with those round them. Else
                // whole groups vanish at once, and take a forest's colour with them.
                !c.leaves.is_empty() && !step.halve && step.tier < REACH_STEP
            });
        // Some room for points that exist only as targets.
        let room = group_room(step.tier);
        let room = if step.tier >= GATHER_STEP { room * 19 / 20 } else { room };
        let mut sets = Vec::new();
        for crown in [false, true] {
            let of: Vec<u32> = (0..pending.len() as u32).filter(|&i| pending[i as usize].crown == crown).collect();
            if of.is_empty() {
                continue;
            }
            let list: Vec<Cluster> = of.iter().map(|&i| pending[i as usize].clone()).collect();
            let found = gather(&list, room, step.tier, self.wide(step.error));
            sets.extend(found.into_iter().map(|s| s.into_iter().map(|i| of[i as usize]).collect::<Vec<u32>>()));
        }
        spread.settle(&pending, &mut sets);
        let locked = shared_places(&pending, &sets);
        let results: Vec<_> = sets
            .par_iter()
            .map(|set| {
                let members: Vec<&Cluster> = set.iter().map(|&c| &pending[c as usize]).collect();
                let r = self.simplify_group(&members, &locked, step)?;
                Some((self.sphere(&members), r))
            })
            .collect();
        let mut slots: Vec<Option<Cluster>> = pending.into_iter().map(Some).collect();
        let (mut done, mut rest) = (Vec::new(), Vec::new());
        for (set, r) in sets.into_iter().zip(results) {
            let members = set.into_iter().filter_map(|c| slots[c as usize].take());
            match r {
                Some((sphere, r)) => done.push((members.collect(), sphere, r)),
                None => rest.extend(members),
            }
        }
        if loose.is_empty() {
            return (done, rest);
        }
        // Leaves share nothing, so nothing is locked. Most of their targets are extra
        // points, which need room.
        let mut sets = gather(&loose, group_room(step.tier) * 6 / 10, step.tier, self.wide(step.error));
        spread.settle(&loose, &mut sets);
        let results: Vec<_> = sets
            .par_iter()
            .map(|set| {
                let members: Vec<&Cluster> = set.iter().map(|&c| &loose[c as usize]).collect();
                let r = self.thin_leaves(&members, step)?;
                Some((self.sphere(&members), r))
            })
            .collect();
        let mut slots: Vec<Option<Cluster>> = loose.into_iter().map(Some).collect();
        for (set, r) in sets.into_iter().zip(results) {
            let members = set.into_iter().filter_map(|c| slots[c as usize].take());
            match r {
                Some((sphere, r)) => done.push((members.collect(), sphere, r)),
                None => rest.extend(members),
            }
        }
        (done, rest)
    }

    /// Takes the leaves of a group as many steps on as the error allows.
    fn thin_leaves(&self, members: &[&Cluster], step: &Step) -> Option<Result_> {
        let own = members.iter().map(|c| c.own_error).fold(0.0, f32::max);
        let before = members.iter().map(|c| c.source_error).fold(0.0, f32::max);
        let limit = step.error as f64 / self.grid.step();
        // Metres as placed at the largest scale, for one grid step.
        let metres = self.grid.step() * self.scale as f64;
        if step.target.is_some() || 2.0 * before > step.error * 1.0001 {
            return None;
        }
        let pieces: Vec<Vec<Piece>> = members.iter().map(|c| c.pieces()).collect();
        let reach = |p: &Piece, m: DVec3| {
            p.verts.iter().map(|v| grid_vec(v.pos).distance(m)).fold(0.0, f64::max)
        };
        // Leaves of one crown at one step move on together, or its area would change.
        let mut kinds: FxHashMap<(u32, u8), f64> = FxHashMap::default();
        for p in pieces.iter().flatten() {
            let r = kinds.entry((p.leaf.plan, p.leaf.step)).or_default();
            *r = r.max(reach(p, p.middle()));
        }
        let next: FxHashMap<(u32, u8), u8> = kinds
            .iter()
            .map(|(&(plan, at), &r)| {
                let steps = &self.surfaces.plans[plan as usize].steps;
                let (_, scale) = steps[at as usize];
                let to = (at as usize + 1..steps.len())
                    .take_while(|&k| match steps[k].0 {
                        // The very last leaves go only when they can't be seen, as large as
                        // they have grown by then, and never just to have fewer groups.
                        0 => limit.is_finite() && r * (steps[k - 1].1 / scale) * 2.0 <= limit,
                        _ => {
                            let r = r * (steps[k].1 / scale);
                            r <= CARD * limit && (r * metres <= TWIG || limit * metres >= TWIG_ERROR)
                        }
                    })
                    .last();
                ((plan, at), to.map_or(at, |k| k as u8))
            })
            .collect();
        if next.iter().all(|(from, to)| from.1 == *to) {
            return None;
        }
        let mut kept: Vec<Piece> = Vec::new();
        // For each leaf, where its form in `kept` is, or the point it shrinks to.
        let mut ends: Vec<Vec<Result<usize, Vert>>> = Vec::new();
        let mut dropped: Vec<(DVec3, u32, [f64; 6], f64)> = Vec::new();
        for list in &pieces {
            let mut e = Vec::with_capacity(list.len());
            for p in list {
                let to = next[&(p.leaf.plan, p.leaf.step)];
                let steps = &self.surfaces.plans[p.leaf.plan as usize].steps;
                let ((_, was), (keep, is)) = (steps[p.leaf.step as usize], steps[to as usize]);
                let m = p.middle();
                let baked = |v: &Vert| {
                    let s = self.surfaces.joined(v.surface, step.join);
                    if step.baked && s != v.surface {
                        Vert { surface: s, uv: [0; 2], near: NONE, ..*v }
                    } else {
                        *v
                    }
                };
                let at = |p: DVec3| {
                    let max = format::point::COORD_MAX as f64;
                    p.to_array().map(|v| v.round().clamp(0.0, max) as u32)
                };
                if p.leaf.index >= keep {
                    dropped.push((m, p.leaf.plan, mean_look(p), piece_area(p)));
                    e.push(Err(Vert { pos: at(m), ..baked(&p.verts[0]) }));
                    continue;
                }
                let grow = is / was;
                let verts: Vec<Vert> = p
                    .verts
                    .iter()
                    .map(|v| {
                        let q = m + (grid_vec(v.pos) - m) * grow;
                        Vert { pos: at(q), ..baked(v) }
                    })
                    .collect();
                e.push(Ok(kept.len()));
                kept.push(Piece {
                    leaf: crate::mesh::Leaf { step: to, ..p.leaf },
                    verts,
                    tris: p.tris.clone(),
                });
            }
            ends.push(e);
        }
        if step.tier >= GATHER_STEP {
            gather_leaf_looks(&mut kept, &dropped);
        }
        let targets: Vec<Vec<Vert>> = pieces
            .iter()
            .zip(&ends)
            .map(|(list, ends)| {
                let of = |(p, e): (&Piece, &Result<usize, Vert>)| match e {
                    Ok(k) => kept[*k].verts.clone(),
                    Err(v) => vec![*v; p.verts.len()],
                };
                list.iter().zip(ends).flat_map(of).collect()
            })
            .collect();
        let coarse = clusterize_leaves(kept);
        let fine_bytes = members.iter().map(|c| c.bytes()).sum::<usize>();
        let coarse_bytes = coarse.iter().map(Cluster::bytes).sum::<usize>();
        if coarse_bytes * 100 > fine_bytes * 78 {
            return None;
        }
        // A crown is a cloud that keeps its area, so the way one leaf goes isn't its error: how
        // large the leaves look is. They must not be seen from closer than that allows.
        let grown = next.iter().filter(|(from, to)| from.1 != **to).map(|(&(plan, at), &to)| {
            let steps = &self.surfaces.plans[plan as usize].steps;
            let last = if steps[to as usize].0 == 0 { to as usize - 1 } else { to as usize };
            let r = kinds[&(plan, at)] * (steps[last].1 / steps[at as usize].1);
            let error = if r * metres > TWIG { (r / CARD).max(TWIG_ERROR / metres) } else { r / CARD };
            (error * self.grid.step()) as f32
        });
        let own_error = grown.fold(own.max(step.error * 0.5), f32::max);
        // The limit may be a hair under twice the last error.
        let error = own_error.max(2.0002 * before).max(step.least).min(step.error).max(2.0 * before);
        Some(Result_ { targets, coarse, error: error.max(own_error), own_error })
    }

    fn simplify_group(
        &self,
        members: &[&Cluster],
        locked: &[u64],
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
                    // What comes out here is one mesh, never loose leaves.
                    v.surface = self.surfaces.solid[v.surface as usize];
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
        let target = if step.halve {
            // `aim` out of `of` triangles, and half at most.
            let share = |n: usize| (n / 2).min((n * step.aim).div_ceil(step.of.max(1)).max(8));
            let share = |n: usize| if step.aim > 0 { share(n) } else { n / 2 };
            Some((share(mesh.verts.len()), share(mesh.tris.len())))
        } else {
            step.target
        };
        let nominal = if step.halve { 2.0002 * before } else { step.error };
        // A shape that had to stray further than its step allows still gets some room.
        let budget = (nominal - own).max(if step.aim > 0 { nominal * 0.5 } else { f32::MIN }) as f64 / grid;
        if target.is_none() && (budget <= 0.0 || 2.0 * before > step.error * 1.0001) {
            return None;
        }
        let goal = Goal {
            budget: budget.max(1e-3),
            color_tolerance: self.options.color_tolerance,
            target,
            enough: 0,
            reach: if step.tier >= REACH_STEP { 0.6 * budget.max(1e-3) } else { 0.0 },
            aim: if step.halve { 0 } else { (mesh.tris.len() * step.aim).div_ceil(step.of.max(1)) },
            stretch: if step.tier + 1 == LAST_TIER { LAST_STRETCH } else { STRETCH },
            cell: self.cell,
            carry: true,
        };
        let is_locked = |k| locked.binary_search(&k).is_ok();
        let s = simplify(&mesh, &self.surfaces.list, &is_locked, goal)?;
        let mut verts = mesh.verts.clone();
        for (v, &pos) in verts.iter_mut().zip(&s.pos) {
            v.pos = pos;
        }
        if step.tier >= GATHER_STEP {
            for (i, c) in gathered_looks(&mesh, &s.to).into_iter().enumerate() {
                let v = &mut verts[i];
                let differs = |a: &[u8], b: &[u8]| a.iter().zip(b).any(|(a, b)| a.abs_diff(*b) > 5);
                if let Some((color, light)) = c
                    && locked.binary_search(&v.key()).is_err()
                    && (differs(&color, &v.color) || differs(&light, &v.light))
                {
                    (v.color, v.light) = (color, light);
                }
            }
        }
        let coarse_mesh = Mesh::build(s.tris.iter().map(|t| t.map(|v| verts[v as usize])));
        let crown = members.iter().all(|c| c.crown);
        let coarse = clusterize(&coarse_mesh, self.wide(step.error));
        let coarse: Vec<Cluster> = coarse.into_iter().map(|c| Cluster { crown, ..c }).collect();
        let bytes = |l: &mut dyn Iterator<Item = usize>| l.sum::<usize>();
        let fine_bytes = bytes(&mut members.iter().map(|c| c.bytes()));
        let coarse_bytes = bytes(&mut coarse.iter().map(Cluster::bytes));
        // Not worth a page of its own: wait for a larger error.
        if target.is_none() && coarse_bytes * 100 > fine_bytes * 78 {
            return None;
        }
        let moved = (s.error * grid) as f32;
        let own_error = own + moved;
        let error = own_error.max(2.0002 * before).max(step.least);
        Some(Result_ {
            targets: places
                .iter()
                .map(|ids| ids.iter().map(|&v| verts[s.to[v as usize] as usize]).collect())
                .collect(),
            coarse,
            // The limit may be a hair under twice the last error. Halving is for the far end,
            // where the next form takes over at a fixed distance, as in `finish`.
            error: if step.halve {
                2.0002 * before
            } else if target.is_none() {
                error.min(step.error).max(2.0 * before)
            } else {
                error
            },
            own_error,
        })
    }
}

/// A sphere around another and those of some groups.
fn around(sphere: [f64; 4], list: &[usize], groups: &[GroupOut]) -> [f64; 4] {
    if list.is_empty() {
        return sphere;
    }
    let mut all = vec![sphere];
    all.extend(list.iter().map(|&o| groups[o].sphere));
    let mut s = sphere_around(&all);
    s[3] = s[3] * 1.00001 + 1e-3;
    s
}

fn piece_area(p: &Piece) -> f64 {
    let at = |v: u8| grid_vec(p.verts[v as usize].pos);
    p.tris.iter().map(|t| (at(t[1]) - at(t[0])).cross(at(t[2]) - at(t[0])).length()).sum()
}

/// Mean colour, glow and light of a leaf: squares of the stored colour, which is a root.
fn mean_look(p: &Piece) -> [f64; 6] {
    let mut s = [0.0; 6];
    for v in &p.verts {
        for k in 0..4 {
            s[k] += (v.color[k] as f64).powi(2);
        }
        s[4] += v.light[0] as f64;
        s[5] += v.light[1] as f64;
    }
    s.map(|v| v / p.verts.len() as f64)
}

/// Leaves that stay take on the look of the leaves near them that go.
fn gather_leaf_looks(kept: &mut [Piece], dropped: &[(DVec3, u32, [f64; 6], f64)]) {
    let middles: Vec<DVec3> = kept.iter().map(Piece::middle).collect();
    let mut sums: Vec<([f64; 6], f64)> = kept
        .iter()
        .map(|p| {
            let a = piece_area(p).max(1.0);
            (mean_look(p).map(|v| v * a), a)
        })
        .collect();
    for (m, plan, look, area) in dropped {
        let near = (0..kept.len())
            .filter(|&k| kept[k].leaf.plan == *plan)
            .min_by(|&a, &b| middles[a].distance(*m).total_cmp(&middles[b].distance(*m)));
        if let Some(k) = near {
            for (s, v) in sums[k].0.iter_mut().zip(look) {
                *s += v * area;
            }
            sums[k].1 += area;
        }
    }
    for (p, (sum, area)) in kept.iter_mut().zip(sums) {
        let old = mean_look(p);
        let new = sum.map(|v| v / area);
        for v in &mut p.verts {
            for k in 0..4 {
                let c = (v.color[k] as f64).powi(2) + new[k] - old[k];
                v.color[k] = c.max(0.0).sqrt().round().min(255.0) as u8;
            }
            for k in 0..2 {
                let l = v.light[k] as f64 + new[4 + k] - old[4 + k];
                v.light[k] = l.round().clamp(0.0, 255.0) as u8;
            }
        }
    }
}

/// Places used by more than one of the sets, in order.
fn shared_places(clusters: &[Cluster], sets: &[Vec<u32>]) -> Vec<u64> {
    let mut list: Vec<(u64, u32)> = sets
        .par_iter()
        .enumerate()
        .flat_map_iter(|(i, set)| {
            let verts = set.iter().flat_map(|&c| &clusters[c as usize].verts);
            verts.map(move |v| (v.key(), i as u32))
        })
        .collect();
    list.par_sort_unstable();
    list.dedup();
    list.chunk_by(|a, b| a.0 == b.0).filter(|r| r.len() > 1).map(|r| r[0].0).collect()
}

fn count(clusters: &[Cluster]) -> usize {
    clusters.iter().map(|c| c.tris.len()).sum()
}
