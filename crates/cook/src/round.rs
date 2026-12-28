//! Places only as fine as they can be seen.
//!
//! A cluster is first drawn where the finer group it stands for goes away, `source_error` x 1000 m from
//! the camera. An eighth of that error is its unit, never finer than 1/1024 m where it stands at its
//! largest. What an author made has no finer form: it can be right in front of the camera, whatever
//! error its group has, so it always gets the finest unit.
//!
//! A place that several clusters hold must come out the same in all that can be drawn side by side,
//! or there is a crack. Those are the ones of which neither is a coarser form of the other. They all
//! take the finest unit among them.

use crate::dag::{Dag, GroupOut};
use crate::bvh::triangle_distance2;
use crate::mesh::{Cluster, Vert, grid_vec};
use crate::cook::{HALF_CELL, HALF_LAND};
use format::NONE;
use glam::DVec3;
use format::point::COORD_MAX;
use rayon::prelude::*;
use rustc_hash::FxHashMap;

/// 1/1024 m.
const FINEST: i32 = -10;
/// No coarser than 1 m: grids start at whole metres.
const COARSEST: i32 = 0;

/// Log2 of a cluster's unit in metres of the model.
pub fn unit(c: &Cluster, scale: f32) -> i32 {
    let finest = FINEST - scale.max(1.0).log2().ceil() as i32;
    if c.fine || c.source == NONE || c.source_error <= 0.0 {
        return finest;
    }
    // Errors double with a hair on top, so a hair under the next power counts as that one.
    ((c.source_error * 1.01 / 8.0).log2().floor() as i32).clamp(finest, COARSEST)
}

/// The furthest that a point may move, in metres: to a corner of its cluster's cell from the middle, with a hair on top.
pub fn furthest(dag: &Dag) -> f64 {
    let all = dag.groups.iter().flat_map(|g| &g.clusters).chain(&dag.top);
    all.map(|c| 2f64.powi(unit(c, dag.scale)) * 0.8662).fold(0.0, f64::max)
}

/// One use of a place: the group that holds it, and the finer group that cluster stands for.
type Use = (u64, u32, u32, i8);

/// The finer groups that each group stands for, itself.
fn sources(dag: &Dag) -> Vec<Vec<usize>> {
    let of = |row: &crate::dag::GroupOut| {
        let from = row.clusters.iter().map(|c| c.source).filter(|&s| s != NONE).map(|s| s as usize);
        let mut list: Vec<usize> = from.chain(row.vanished.iter().copied()).collect();
        list.sort_unstable();
        list.dedup();
        list
    };
    dag.groups.iter().map(of).collect()
}
/// Groups in an order in which the finer ones come first.
fn finer_first(sources: &[Vec<usize>]) -> Vec<usize> {
    let (mut out, mut seen) = (Vec::new(), vec![false; sources.len()]);
    let mut open: Vec<(usize, usize)> = Vec::new();
    for g in 0..sources.len() {
        if !std::mem::replace(&mut seen[g], true) {
            open.push((g, 0));
        }
        while let Some((g, i)) = open.pop() {
            match sources[g].get(i) {
                Some(&s) => {
                    open.push((g, i + 1));
                    if !std::mem::replace(&mut seen[s], true) {
                        open.push((s, 0));
                    }
                }
                None => out.push(g),
            }
        }
    }
    out
}

struct Below(Vec<Vec<u64>>);
impl Below {
    fn new(sources: &[Vec<usize>], order: &[usize]) -> Self {
        let n = sources.len();
        let mut all: Vec<Vec<u64>> = vec![vec![]; n];
        for &g in order {
            let mut set = vec![0u64; n.div_ceil(64)];
            for &s in &sources[g] {
                set[s / 64] |= 1 << (s % 64);
                for (a, b) in set.iter_mut().zip(&all[s]) {
                    *a |= b;
                }
            }
            all[g] = set;
        }
        Self(all)
    }
    /// Whether the coarser form of `source` replaces what is in `group`, at once or later.
    fn covers(&self, source: u32, group: u32) -> bool {
        source != NONE
            && (source == group
                || (group as usize) < self.0.len()
                    && self.0[source as usize][group as usize / 64] >> (group % 64) & 1 == 1)
    }
}

/// A line of the zone's border, as an upright plane in the grid of a tree: `side` is 0 on it.
pub struct Line {
    /// Metres that each grid step leads away from it.
    normal: DVec3,
    at: f64,
}
/// Closer than this, in metres, is on the line: more than the last bit of a placed point.
const ON_LINE: f64 = 0.0003;

impl Line {
    fn side(&self, p: [u32; 3]) -> i8 {
        let far = self.normal.dot(grid_vec(p)) + self.at;
        if far.abs() < ON_LINE { 0 } else { far.signum() as i8 }
    }
    /// The lines that a tree crosses or touches, wherever its copies stand.
    pub fn of(dag: &Dag, copies: &[glam::DAffine3]) -> Vec<Self> {
        let all = dag.groups.iter().flat_map(|g| &g.clusters).chain(&dag.top).flat_map(|c| &c.verts);
        let (mut low, mut high) = ([u32::MAX; 3], [0; 3]);
        for v in all {
            for k in 0..3 {
                (low[k], high[k]) = (low[k].min(v.pos[k]), high[k].max(v.pos[k]));
            }
        }
        let origin = DVec3::from_array(dag.grid.origin.map(|v| v as f64));
        let mut lines = vec![];
        for copy in copies {
            for (axis, half) in [0, 2].into_iter().flat_map(|a| [HALF_LAND, HALF_CELL].map(|h| (a, h))) {
                let row = copy.matrix3.row(axis);
                let start = row.dot(origin) + copy.translation[axis];
                for at in [-half, half] {
                    let line = Self { normal: row * dag.grid.step(), at: start - at };
                    // How far its box reaches to either side.
                    let ends = [f64::min, f64::max].map(|pick| {
                        let far = |k: usize| pick(line.normal[k] * low[k] as f64, line.normal[k] * high[k] as f64);
                        far(0) + far(1) + far(2) + line.at
                    });
                    if ends[0] < 1.0 && ends[1] > -1.0 {
                        lines.push(line);
                    }
                }
            }
        }
        lines
    }
}

/// A triangle of the shape that a group becomes: its box, its corners, and which one it is.
type Piece = ([glam::Vec3; 2], [glam::Vec3; 3], [u32; 2]);

type Nearest = Option<(f32, [u32; 2])>;

fn coarser_shape(row: &GroupOut) -> Vec<Piece> {
    let each = row.clusters.iter().zip(&row.targets).enumerate();
    each.flat_map(|(c, (own, to))| {
        own.tris.iter().enumerate().map(move |(n, tri)| {
            let p = tri.map(|k| grid_vec(to[k as usize].pos).as_vec3());
            ([p[0].min(p[1]).min(p[2]), p[0].max(p[1]).max(p[2])], p, [c as u32, n as u32])
        })
    })
    .collect()
}

/// The first of the nearest triangles, and the square of its distance.
fn nearest(p: glam::Vec3, shape: &[Piece]) -> Nearest {
    let mut best: Nearest = None;
    for ([min, max], tri, which) in shape {
        let least = best.map_or(f32::MAX, |b| b.0);
        // A hair less, so that no sum that comes out a little too large skips one.
        if p.clamp(*min, *max).distance_squared(p) * 0.999 > least {
            continue;
        }
        let d = triangle_distance2(p, tri);
        if d < least {
            best = Some((d, *which));
        }
    }
    best
}

/// Rounds every place of a tree. `lines` are those of the zone's border: nothing on them may move.
/// Returns the farthest that a place moved, in metres, and how many triangles fell together.
pub fn round(dag: &mut Dag, lines: &[Line]) -> (f64, usize) {
    let top = dag.groups.len() as u32;
    let sources = sources(dag);
    let order = finer_first(&sources);
    let below = Below::new(&sources, &order);
    let grid = dag.grid;
    let shift = |c: &Cluster| (unit(c, dag.scale) + grid.log2).clamp(0, 30) as i8;
    let mut uses: Vec<Use> = Vec::new();
    let all = dag.groups.iter().map(|g| &g.clusters[..]).chain([&dag.top[..]]);
    for (g, list) in all.enumerate() {
        for c in list {
            uses.extend(c.verts.iter().map(|v| (v.key(), g as u32, c.source, shift(c))));
        }
    }
    // A point that vanishes becomes one of its own group, or the middle of its leaf, which nothing else
    // holds. So that place counts as the group's own.
    let formed: rustc_hash::FxHashSet<(u64, u32)> = uses.iter().map(|u| (u.0, u.2)).collect();
    let mut ends: Vec<(u64, u32)> = Vec::new();
    for (g, row) in dag.groups.iter().enumerate() {
        for (c, t) in row.clusters.iter().zip(&row.targets) {
            ends.extend(t.iter().map(|v| (v.key(), g as u32)).filter(|e| !formed.contains(e)));
            let alone = t.iter().map(Vert::key).filter(|&k| !formed.contains(&(k, g as u32)));
            uses.extend(alone.map(|k| (k, g as u32, c.source, shift(c))));
        }
    }
    uses.par_sort_unstable();
    uses.dedup();
    ends.par_sort_unstable();
    ends.dedup();
    let on_line = |p: [u32; 3]| {
        lines.iter().any(|l| l.side(p) == 0)
    };
    let mut held: FxHashMap<u64, ()> = FxHashMap::default();
    for c in dag.groups.iter().flat_map(|g| &g.clusters).chain(&dag.top) {
        held.extend(c.verts.iter().filter(|v| on_line(v.pos)).map(|v| (v.key(), ())));
    }
    // For each use, how many bits go, and with which others it must agree.
    let together = |a: &Use, b: &Use| !below.covers(a.2, b.1) && !below.covers(b.2, a.1);
    let mut bits = vec![0i8; uses.len()];
    let mut with = vec![0u32; uses.len()];
    let mut from = 0;
    for run in uses.chunk_by(|a, b| a.0 == b.0) {
        let first = from;
        from += run.len();
        if held.contains_key(&run[0].0) {
            with[first..from].fill(first as u32);
            continue;
        }
        let mut to: Vec<usize> = (0..run.len()).collect();
        fn root(to: &mut [usize], mut i: usize) -> usize {
            while to[i] != i {
                to[i] = to[to[i]];
                i = to[i];
            }
            i
        }
        for i in 0..run.len() {
            for j in 0..i {
                if together(&run[i], &run[j]) {
                    let (a, b) = (root(&mut to, i), root(&mut to, j));
                    to[a.max(b)] = a.min(b);
                }
            }
        }
        let mut least = vec![i8::MAX; run.len()];
        for (i, u) in run.iter().enumerate() {
            let r = root(&mut to, i);
            least[r] = least[r].min(u.3);
        }
        for i in 0..run.len() {
            let r = root(&mut to, i);
            (bits[first + i], with[first + i]) = (least[r], (first + r) as u32);
        }
    }
    // Where the grid starts, in its own steps. Units lie on whole multiples in the model.
    let start = grid.origin.map(|o| (o as f64 / grid.step()).round() as i64);
    let place = |pos: [u32; 3], bits: i8| -> [u32; 3] {
        if bits == 0 {
            return pos;
        }
        std::array::from_fn(|k| {
            let v = start[k] + pos[k] as i64;
            let r = ((v + (1i64 << (bits - 1))) >> bits) << bits;
            (r - start[k]).clamp(0, COORD_MAX as i64) as u32
        })
    };
    // Which use tells how a point is rounded, and its aim: the same place as the coarser form has it.
    let mut own: FxHashMap<(u64, u32, u32), u32> = FxHashMap::default();
    let mut coarser: FxHashMap<(u64, u32), u32> = FxHashMap::default();
    let mut inside: FxHashMap<(u64, u32), u32> = FxHashMap::default();
    for (i, u) in uses.iter().enumerate() {
        own.insert((u.0, u.1, u.2), i as u32);
        coarser.insert((u.0, u.2), i as u32);
        inside.insert((u.0, u.1), i as u32);
    }
    let aim = |v: &Vert, g: u32| -> usize {
        *coarser.get(&(v.key(), g)).unwrap_or_else(|| &inside[&(v.key(), g)]) as usize
    };
    let moved = |a: [u32; 3], b: [u32; 3]| -> f64 {
        (0..3).map(|k| (a[k] as f64 - b[k] as f64).powi(2)).sum::<f64>().sqrt() * grid.step()
    };
    // Two places that can be seen side by side must not become one: they may part again at the next
    // step, and nothing in the file would say which is which. Both keep more bits then.
    // By group: which triangle of the coarser shape a point that slides was nearest to, and how near. The rounds ask again
    // and again, and it is about the places before any was rounded.
    let mut slides: Vec<FxHashMap<(u32, u32), Nearest>> = vec![FxHashMap::default(); dag.groups.len()];
    for round in 0.. {
        let mut at: Vec<([u32; 3], u32)> = uses.par_iter().zip(&bits).enumerate()
            .map(|(i, (u, &b))| (place(crate::mesh::key_pos(u.0), b), i as u32)).collect();
        at.par_sort_unstable();
        // Nor may anything get onto a line of the border, or past it: it would end there, or stand beyond.
        let mut finer: Vec<u32> = at.par_iter().filter(|(now, i)| {
            let was = crate::mesh::key_pos(uses[*i as usize].0);
            bits[*i as usize] > 0 && lines.iter().any(|l| l.side(was) != l.side(*now))
        }).map(|(_, i)| with[*i as usize]).collect();
        finer.par_extend(at.par_chunk_by(|a, b| a.0 == b.0).flat_map_iter(|run| {
            let mut out = vec![];
            for (n, a) in run.iter().enumerate() {
                for b in &run[..n] {
                    let (i, j) = (a.1 as usize, b.1 as usize);
                    if uses[i].0 != uses[j].0 && together(&uses[i], &uses[j]) {
                        out.extend([with[i], with[j]]);
                    }
                }
            }
            out
        }));
        // Where a piece ends must not become a point of the coarser form either: it would seem to go on.
        let form: FxHashMap<([u32; 3], u32), u32> = uses.iter().enumerate().filter(|(_, u)| u.2 != NONE)
            .map(|(i, u)| ((place(crate::mesh::key_pos(u.0), bits[i]), u.2), i as u32)).collect();
        for &(k, g) in &ends {
            let i = inside[&(k, g)] as usize;
            if let Some(&j) = form.get(&(place(crate::mesh::key_pos(k), bits[i]), g)) {
                finer.extend([with[i], with[j as usize]]);
            }
        }
        // Nor may a point travel farther than its group's error says.
        finer.par_extend(dag.groups.par_iter().zip(&mut slides).enumerate().flat_map_iter(|(g, (row, slides))| {
            let mut out = vec![];
            let mut shape = vec![];
            for (n, (c, to)) in row.clusters.iter().zip(&row.targets).enumerate() {
                for (k, (v, t)) in c.verts.iter().zip(to).enumerate() {
                    let (i, j) = (own[&(v.key(), g as u32, c.source)] as usize, aim(t, g as u32));
                    let now = place(v.pos, bits[i]);
                    let most = row.error as f64 * 0.9999;
                    if moved(now, place(t.pos, bits[j])) <= most {
                        continue;
                    }
                    // It may slide farther than that along the coarser shape, which has to pass close by.
                    // Where it did, it still has to.
                    let at = |p: [u32; 3]| grid_vec(p).as_vec3();
                    let near = slides.entry((n as u32, k as u32)).or_insert_with(|| {
                        if shape.is_empty() {
                            shape = coarser_shape(row);
                        }
                        nearest(at(v.pos), &shape)
                    });
                    let Some((least, [c, n])) = *near else { continue };
                    let tri = row.clusters[c as usize].tris[n as usize].map(|k| &row.targets[c as usize][k as usize]);
                    let ends = tri.map(|t| aim(t, g as u32));
                    let shape: [glam::Vec3; 3] = std::array::from_fn(|k| at(place(tri[k].pos, bits[ends[k]])));
                    let far = triangle_distance2(at(now), &shape).sqrt() as f64 * grid.step();
                    let was = least.sqrt() as f64 * grid.step();
                    if far > most.max(was * 1.0001) {
                        out.push(with[i]);
                        out.extend(ends.map(|k| with[k]));
                    }
                }
            }
            out
        }));
        finer.par_sort_unstable();
        finer.dedup();
        finer.retain(|&w| bits[w as usize] > 0);
        if finer.is_empty() {
            break;
        }
        assert!(round < 40, "places never came apart");
        for (b, w) in bits.iter_mut().zip(&with) {
            if finer.binary_search(w).is_ok() {
                *b = (*b - 1).max(0);
            }
        }
    }
    let ground = |list: &mut Vec<Cluster>, targets: Option<&mut Vec<Vec<Vert>>>, g: u32| -> (f64, usize) {
        let (mut far, mut flat) = (0f64, 0);
        if let Some(targets) = targets {
            for v in targets.iter_mut().flatten() {
                let to = place(v.pos, bits[aim(v, g)]);
                far = far.max(moved(v.pos, to));
                v.pos = to;
            }
        }
        for c in list {
            let mut most = 0f64;
            for v in &mut c.verts {
                let to = place(v.pos, bits[own[&(v.key(), g, c.source)] as usize]);
                most = most.max(moved(v.pos, to));
                v.pos = to;
            }
            c.own_error += most as f32 * 1.0001;
            far = far.max(most);
            flat += c.tris.iter().filter(|t| {
                let p = t.map(|i| c.verts[i as usize].pos);
                p[0] == p[1] || p[1] == p[2] || p[0] == p[2]
            }).count();
        }
        (far, flat)
    };
    let done: Vec<(f64, usize)> = dag
        .groups
        .par_iter_mut()
        .enumerate()
        .map(|(g, row)| ground(&mut row.clusters, Some(&mut row.targets), g as u32))
        .collect();
    let last = ground(&mut dag.top, None, top);
    // Balls grow by what moved inside them, and stay inside the coarser ones.
    let mut wider = vec![0f64; done.len()];
    for &g in &order {
        wider[g] = sources[g].iter().map(|&s| wider[s]).fold(done[g].0, f64::max);
    }
    for (row, w) in dag.groups.iter_mut().zip(&wider) {
        row.sphere[3] += w * 1.0001;
        row.own_error = row.clusters.iter().map(|c| c.own_error).fold(row.own_error, f32::max);
    }
    for g in 0..dag.groups.len() {
        for i in 0..dag.groups[g].clusters.len() {
            let s = dag.groups[g].clusters[i].source;
            if s != NONE {
                dag.groups[g].clusters[i].source_sphere = dag.groups[s as usize].sphere;
            }
        }
    }
    done.iter().chain([&last]).fold((0.0, 0), |a, b| (a.0.max(b.0), a.1 + b.1))
}
