//! Cuts shapes into clusters, and gathers clusters into groups that fill a page.

use crate::mesh::{Cluster, Mesh, Piece, grid_vec, morton};
use format::{MAX_CLUSTER_POINTS, MAX_CLUSTER_TRIANGLES};
use glam::DVec3;
use rayon::prelude::*;
use rustc_hash::FxHashMap;

/// Triangles that one thread cuts up on its own.
const BLOCK_TRIANGLES: usize = 8_192;
/// Clusters that one thread puts into groups on its own.
const BLOCK_CLUSTERS: usize = 1_024;

/// Cuts a mesh into clusters of one surface each. Large meshes are first split into blocks
/// by place. The blocks depend only on the mesh, never on how many threads there are. No cluster gets more than `most` points.
pub fn clusterize(mesh: &Mesh, wide: f64, most: usize) -> Vec<Cluster> {
    if mesh.tris.len() <= BLOCK_TRIANGLES * 2 {
        return clusterize_block(mesh, wide, most);
    }
    let mut order: Vec<(u32, u64, u32)> = mesh
        .tris
        .par_iter()
        .enumerate()
        .map(|(i, t)| {
            let v = t.map(|v| &mesh.verts[v as usize]);
            let middle = v.iter().map(|v| grid_vec(v.pos)).sum::<DVec3>() / 3.0;
            (v[0].surface, morton(middle), i as u32)
        })
        .collect();
    order.par_sort_unstable();
    let mut blocks = Vec::new();
    for same in order.chunk_by(|a, b| a.0 == b.0) {
        blocks.extend(by_place(same, |t| t.1, BLOCK_TRIANGLES));
    }
    blocks
        .par_iter()
        .map(|block| {
            let mut ids: FxHashMap<u32, u32> = FxHashMap::default();
            let mut m = Mesh::default();
            for (_, _, t) in *block {
                m.tris.push(mesh.tris[*t as usize].map(|v| {
                    *ids.entry(v).or_insert_with(|| {
                        m.verts.push(mesh.verts[v as usize]);
                        m.verts.len() as u32 - 1
                    })
                }));
            }
            clusterize_block(&m, wide, most)
        })
        .collect::<Vec<_>>()
        .concat()
}

/// Cuts a list that is sorted by `morton` into blocks of at most `most`. A cut lies where a box of the
/// grid ends, and a box is halved only if too much lies in it: so what is added, taken away or changed in one place moves no
/// cut in another, and the groups there come out as they were. What would be a block of next to nothing goes with its neighbour.
fn by_place<T>(list: &[T], place: impl Fn(&T) -> u64, most: usize) -> Vec<&[T]> {
    let mut out = Vec::new();
    // From, to, the part of it that is still halved, and by which bit.
    let mut todo = vec![(0, list.len(), 0, list.len(), 63u32)];
    while let Some((a, b, from, to, bit)) = todo.pop() {
        if b - a <= most || from == to {
            // Things in one spot can't be told apart by place.
            out.extend(list[a..b].chunks((b - a).div_ceil((b - a).div_ceil(most)).max(1)));
            continue;
        }
        let half = from + list[from..to].partition_point(|t| place(t) >> bit & 1 == 0);
        let next = bit.saturating_sub(1);
        let done = bit == 0;
        let few = most / 8;
        if half - from <= few || to - half <= few {
            let (from, to) = if half - from <= few { (half, to) } else { (from, half) };
            todo.push((a, b, from, if done { from } else { to }, next));
        } else {
            let end = |at: usize, end: usize| if done { at } else { end };
            todo.push((half, b, half, end(half, to), next));
            todo.push((a, half, from, end(from, half), next));
        }
    }
    out
}

/// Grows clusters from triangle to triangle. `source_*` and `own_error` are left for the
/// caller.
fn clusterize_block(mesh: &Mesh, wide: f64, most: usize) -> Vec<Cluster> {
    let n = mesh.tris.len();
    let surface = |t: usize| mesh.verts[mesh.tris[t][0] as usize].surface;
    let centers: Vec<DVec3> = mesh
        .tris
        .iter()
        .map(|t| t.iter().map(|&v| grid_vec(mesh.verts[v as usize].pos)).sum::<DVec3>() / 3.0)
        .collect();
    // Triangles by surface, then by place.
    let mut order: Vec<u32> = (0..n as u32).collect();
    order.sort_by_cached_key(|&t| {
        (surface(t as usize), morton(centers[t as usize]), t)
    });
    let mut rank = vec![0u32; n];
    for (i, &t) in order.iter().enumerate() {
        rank[t as usize] = i as u32;
    }
    let mut around: Vec<Vec<u32>> = vec![Vec::new(); mesh.verts.len()];
    for (i, t) in mesh.tris.iter().enumerate() {
        for &v in t {
            around[v as usize].push(i as u32);
        }
    }
    let mut used = vec![false; n];
    let mut slot = vec![u8::MAX; mesh.verts.len()];
    let mut left_at: Vec<u32> = around.iter().map(|a| a.len() as u32).collect();
    let mut out = Vec::new();
    let mut next = 0;
    let mut seed: Option<u32> = None;
    loop {
        while next < n && used[order[next] as usize] {
            next += 1;
        }
        if next == n {
            break;
        }
        let first = seed.take().filter(|&t| !used[t as usize]).unwrap_or(order[next]);
        let s = surface(first as usize);
        let mut verts: Vec<u32> = Vec::new();
        let mut tris: Vec<[u8; 3]> = Vec::new();
        let mut frontier: Vec<u32> = Vec::new();
        let mut sum = DVec3::ZERO;
        let mut pick = Some(first);
        while let Some(t) = pick {
            used[t as usize] = true;
            sum += centers[t as usize];
            tris.push(mesh.tris[t as usize].map(|v| {
                left_at[v as usize] -= 1;
                if slot[v as usize] == u8::MAX {
                    slot[v as usize] = verts.len() as u8;
                    verts.push(v);
                    frontier.extend(
                        around[v as usize].iter().filter(|&&o| !used[o as usize]),
                    );
                }
                slot[v as usize]
            }));
            if tris.len() == MAX_CLUSTER_TRIANGLES {
                break;
            }
            frontier.retain(|&o| !used[o as usize]);
            let middle = sum / tris.len() as f64;
            let fresh = |o: u32| {
                mesh.tris[o as usize].iter().filter(|&&v| slot[v as usize] == u8::MAX).count()
            };
            let size = middle.distance(centers[first as usize]) + 1.0;
            pick = frontier
                .iter()
                .copied()
                .filter(|&o| surface(o as usize) == s)
                .filter(|&o| verts.len() + fresh(o) <= most)
                .min_by(|&a, &b| {
                    let score = |o: u32| {
                        let near = centers[o as usize].distance(middle) / size;
                        // Finish points that have few triangles left.
                        let last = mesh.tris[o as usize]
                            .iter()
                            .filter(|&&v| left_at[v as usize] == 1)
                            .count();
                        fresh(o) as f64 + near * 0.6 - last as f64 * 0.5
                    };
                    score(a).total_cmp(&score(b)).then(rank[a as usize].cmp(&rank[b as usize]))
                });
            if pick.is_none() && tris.len() < MAX_CLUSTER_TRIANGLES * 3 / 4 {
                // Nothing touches it: take a loose piece close by rather than stay small.
                let at = rank[first as usize] as usize;
                let near = order[at..]
                    .iter()
                    .take(400)
                    .copied()
                    .take_while(|&o| surface(o as usize) == s)
                    .find(|&o| {
                        !used[o as usize]
                            && verts.len() + fresh(o) <= most
                            && centers[o as usize].distance(middle) <= wide
                    });
                pick = near;
            }
        }
        frontier.retain(|&o| !used[o as usize] && surface(o as usize) == s);
        seed = frontier.iter().copied().min_by_key(|&o| {
            let t = mesh.tris[o as usize];
            (t.iter().map(|&v| left_at[v as usize]).sum::<u32>(), rank[o as usize])
        });
        for &v in &verts {
            slot[v as usize] = u8::MAX;
        }
        out.push(Cluster {
            verts: verts.iter().map(|&v| mesh.verts[v as usize]).collect(),
            tris,
            surface: s,
            source: format::NONE,
            source_error: 0.0,
            source_sphere: [0.0; 4],
            own_error: 0.0,
            leaves: vec![],
            crown: false,
            fine: false,
        });
    }
    merge_small(&mut out, wide, most);
    out
}

/// Clusters of whole leaves that are close together.
pub fn clusterize_leaves(mut list: Vec<Piece>) -> Vec<Cluster> {
    list.sort_by_cached_key(|p| (p.verts[0].surface, morton(p.middle()), p.leaf));
    let mut out: Vec<Cluster> = Vec::new();
    for p in list {
        let surface = p.verts[0].surface;
        let fits = out.last().is_some_and(|c| {
            c.surface == surface
                && c.verts.len() + p.verts.len() <= MAX_CLUSTER_POINTS
                && c.tris.len() + p.tris.len() <= MAX_CLUSTER_TRIANGLES
        });
        if !fits {
            out.push(Cluster {
                verts: vec![],
                tris: vec![],
                surface,
                source: format::NONE,
                source_error: 0.0,
                source_sphere: [0.0; 4],
                own_error: 0.0,
                leaves: vec![],
                crown: true,
                fine: false,
            });
        }
        let Some(c) = out.last_mut() else { continue };
        let first = c.verts.len() as u8;
        c.verts.extend(&p.verts);
        c.tris.extend(p.tris.iter().map(|t| t.map(|v| v + first)));
        c.leaves.push(p.leaf);
    }
    out
}

/// Joins leftovers of the same surface that are close together.
fn merge_small(list: &mut Vec<Cluster>, wide: f64, most: usize) {
    let mut i = 0;
    while i < list.len() {
        if list[i].tris.len() < MAX_CLUSTER_TRIANGLES / 3 {
            let near = (i.saturating_sub(24)..(i + 24).min(list.len())).filter(|&j| {
                j != i
                    && list[j].surface == list[i].surface
                    && list[j].tris.len() + list[i].tris.len() <= MAX_CLUSTER_TRIANGLES
                    && list[j].verts.len()
                        + list[i].verts.iter().filter(|v| !list[j].verts.contains(v)).count()
                        <= most
            });
            let c = list[i].center();
            let near = near.filter(|&j| c.distance(list[j].center()) <= wide);
            let best = near.min_by(|&a, &b| {
                c.distance(list[a].center()).total_cmp(&c.distance(list[b].center()))
            });
            if let Some(j) = best {
                let small = list.remove(i);
                let j = if j > i { j - 1 } else { j };
                let big = &mut list[j];
                for t in &small.tris {
                    big.tris.push(t.map(|v| {
                        let v = small.verts[v as usize];
                        match big.verts.iter().position(|o| *o == v) {
                            Some(k) => k as u8,
                            None => {
                                big.verts.push(v);
                                big.verts.len() as u8 - 1
                            }
                        }
                    }));
                }
                continue;
            }
        }
        i += 1;
    }
}

/// The most finer groups that one group is made from. The rest of what the streamer allows
/// is for groups that vanished.
pub const GROUP_SOURCES: usize = stream::meta::MAX_KIDS - GROUP_VANISHED;
pub const GROUP_VANISHED: usize = 8;
/// Bytes in a group at most, with room to spare for points that are only targets.
pub const GROUP_BYTES: usize = 12 * format::PAGE_SIZE;

/// How many more groups may take a part of each group's coarser form. The streamer has room
/// for a few, and parts of one form can end up in groups made at different steps.
#[derive(Clone, Default)]
pub struct Spread(FxHashMap<(u32, bool), usize>);

impl Spread {
    fn key(c: &Cluster) -> (u32, bool) {
        (c.source, c.crown)
    }
    /// Notes clusters that are the whole coarser form of their sources, which at most
    /// `most` groups may share.
    pub fn open(&mut self, new: &[Cluster], most: usize) {
        for c in new.iter().filter(|c| c.source != format::NONE) {
            let (source, loose) = Self::key(c);
            // Leaves and the rest are grouped apart, so each gets half.
            let share = if self.0.contains_key(&(source, !loose)) { (most / 2).max(1) } else { most };
            if self.0.insert((source, loose), share).is_none() && share < most {
                self.0.insert((source, !loose), share);
            }
        }
    }
    /// Moves clusters between sets until no form is in more sets than it may be.
    pub fn settle(&self, clusters: &[Cluster], sets: &mut Vec<Vec<u32>>) {
        let mut bytes: Vec<usize> = Vec::new();
        let mut parts: FxHashMap<(u32, bool), Vec<(usize, usize)>> = FxHashMap::default();
        for (i, set) in sets.iter().enumerate() {
            bytes.push(set.iter().map(|&c| clusters[c as usize].room()).sum());
            for c in set.iter().map(|&c| &clusters[c as usize]) {
                let list = parts.entry(Self::key(c)).or_default();
                match list.last_mut().filter(|l| l.0 == i) {
                    Some(l) => l.1 += c.bytes(),
                    None => list.push((i, c.bytes())),
                }
            }
        }
        let over = |(key, list): &(&(u32, bool), &Vec<(usize, usize)>)| {
            self.0.get(key).is_some_and(|&most| list.len() > most)
        };
        let mut over: Vec<_> = parts.iter().filter(over).collect();
        over.sort_unstable();
        for (key, list) in over {
            let mut list = list.clone();
            list.sort_by_key(|&(i, b)| (std::cmp::Reverse(b), i));
            let (stay, go) = list.split_at(self.0[key].max(1));
            for &(from, _) in go {
                let set = std::mem::take(&mut sets[from]);
                let (moved, rest): (Vec<u32>, Vec<u32>) =
                    set.into_iter().partition(|&c| Self::key(&clusters[c as usize]) == *key);
                sets[from] = rest;
                for c in moved {
                    let (size, at) = (clusters[c as usize].room(), clusters[c as usize].center());
                    bytes[from] -= size;
                    let far = |i: usize| {
                        let near = sets[i].iter().map(|&o| clusters[o as usize].center().distance(at));
                        near.fold(f64::INFINITY, f64::min)
                    };
                    let to = stay
                        .iter()
                        .map(|s| s.0)
                        .min_by(|&a, &b| {
                            // The nearest with room, or else the emptiest.
                            let over = |i: usize| (bytes[i] + size).saturating_sub(GROUP_BYTES);
                            (over(a).cmp(&over(b))).then(far(a).total_cmp(&far(b))).then(a.cmp(&b))
                        })
                        .unwrap_or(from);
                    sets[to].push(c);
                    bytes[to] += size;
                }
            }
        }
        sets.retain(|s| !s.is_empty());
    }
    /// Notes a finished group.
    pub fn take(&mut self, members: &[Cluster]) {
        let mut keys: Vec<_> = members.iter().map(Self::key).collect();
        keys.sort_unstable();
        keys.dedup();
        for k in keys {
            if let Some(n) = self.0.get_mut(&k) {
                *n = n.saturating_sub(1);
            }
        }
    }
}

/// How far apart, in metres, separate things in one cluster may be; and twice that in one
/// group. A twentieth of the distance where the shape takes over: a wide group is loaded for
/// the sake of its nearest corner.
pub fn width(error: f32) -> f64 {
    (error as f64 * 50.0).max(10.0)
}

/// Splits clusters into groups of at most `room` bytes, each as compact and as well joined
/// as it can be. Edges that were locked last time count extra, so that they end up inside
/// a group and can be simplified now.
///
/// Many clusters are split into blocks by place first. `turn` moves the blocks, so that
/// what lies on the edge of one now lies inside another next time.
/// A group is the coarser form of few enough groups, too: see `GROUP_SOURCES`.
pub fn gather(clusters: &[Cluster], room: usize, turn: u8, wide: f64) -> Vec<Vec<u32>> {
    let n = clusters.len();
    if n <= BLOCK_CLUSTERS * 2 {
        let all: Vec<u32> = (0..n as u32).collect();
        return gather_block(clusters, &all, room, wide);
    }
    // A different part of the grid each time, in steps that never line up.
    let shift = DVec3::new(0.381_966, 0.236_068, 0.145_898) * turn as f64;
    let shift = (shift - shift.floor()) * (format::point::COORD_MAX as f64 / 2.0);
    let mut order: Vec<(u64, u32)> = clusters
        .par_iter()
        .enumerate()
        .map(|(i, c)| (morton((c.center() + shift) / 2.0), i as u32))
        .collect();
    order.par_sort_unstable();
    by_place(&order, |c| c.0, BLOCK_CLUSTERS)
        .par_iter()
        .map(|block| {
            let mut ids: Vec<u32> = block.iter().map(|b| b.1).collect();
            ids.sort_unstable();
            gather_block(clusters, &ids, room, wide)
        })
        .collect::<Vec<_>>()
        .concat()
}

/// The same for the clusters listed in `ids`.
fn gather_block(all: &[Cluster], ids: &[u32], room: usize, wide: f64) -> Vec<Vec<u32>> {
    let clusters: Vec<&Cluster> = ids.iter().map(|&i| &all[i as usize]).collect();
    let n = clusters.len();
    let centers: Vec<DVec3> = clusters.iter().map(|c| c.center()).collect();
    let mut order: Vec<u32> = (0..n as u32).collect();
    order.sort_by_cached_key(|&c| (morton(centers[c as usize]), c));
    // Who shares each place.
    let mut shared: Vec<(u64, u32)> = Vec::new();
    for (i, c) in clusters.iter().enumerate() {
        shared.extend(c.verts.iter().map(|v| (v.key(), i as u32)));
    }
    shared.sort_unstable();
    shared.dedup();
    let mut links: Vec<FxHashMap<u32, f32>> = vec![FxHashMap::default(); n];
    for run in shared.chunk_by(|a, b| a.0 == b.0) {
        for (i, a) in run.iter().enumerate() {
            for b in &run[i + 1..] {
                let (ca, cb) = (clusters[a.1 as usize], clusters[b.1 as usize]);
                let w = if ca.source != cb.source || ca.source == format::NONE { 2.0 } else { 1.0 };
                *links[a.1 as usize].entry(b.1).or_default() += w;
                *links[b.1 as usize].entry(a.1).or_default() += w;
            }
        }
    }
    let links: Vec<Vec<(u32, f32)>> = links
        .into_iter()
        .map(|m| {
            let mut v: Vec<_> = m.into_iter().collect();
            v.sort_unstable_by_key(|e| e.0);
            v
        })
        .collect();
    let mut rank = vec![0; n];
    for (i, &c) in order.iter().enumerate() {
        rank[c as usize] = i;
    }
    let mut taken = vec![false; n];
    let mut out: Vec<Vec<u32>> = Vec::new();
    let mut score = vec![0f32; n];
    // Start the next group where the last one left the fewest free neighbours.
    let mut edge: Vec<u32> = Vec::new();
    let mut next = 0;
    let mut done = 0;
    while done < n {
        while taken[order[next] as usize] {
            next += 1;
        }
        edge.retain(|&c| !taken[c as usize]);
        let free = |c: u32| links[c as usize].iter().filter(|l| !taken[l.0 as usize]).count();
        let seed = edge
            .iter()
            .copied()
            .min_by_key(|&c| (free(c), rank[c as usize]))
            .unwrap_or(order[next]);
        let mut group: Vec<u32> = Vec::new();
        let mut frontier: Vec<u32> = Vec::new();
        let (mut bytes, mut middle) = (0, DVec3::ZERO);
        let mut pick = Some(seed);
        while let Some(c) = pick {
            let size = clusters[c as usize].bytes();
            taken[c as usize] = true;
            done += 1;
            group.push(c);
            bytes += size;
            middle += (centers[c as usize] - middle) / group.len() as f64;
            for &(o, w) in &links[c as usize] {
                if !taken[o as usize] {
                    if score[o as usize] == 0.0 {
                        frontier.push(o);
                    }
                    score[o as usize] += w;
                }
            }
            frontier.retain(|&o| !taken[o as usize]);
            let source = |o: u32| clusters[o as usize].source;
            let mut from: Vec<u32> = group.iter().map(|&g| source(g)).collect();
            from.sort_unstable();
            from.dedup();
            let fits = |o: u32| {
                bytes + clusters[o as usize].bytes() <= room
                    && (from.len() < GROUP_SOURCES || from.binary_search(&source(o)).is_ok())
            };
            let spread = group
                .iter()
                .map(|&g| centers[g as usize].distance(middle))
                .fold(1.0, f64::max);
            pick = frontier
                .iter()
                .copied()
                .filter(|&o| fits(o))
                .max_by(|&a, &b| {
                    let value = |o: u32| {
                        let points = clusters[o as usize].verts.len() as f64;
                        let far = centers[o as usize].distance(middle) / spread;
                        score[o as usize] as f64 / points - 0.25 * far
                    };
                    value(a).total_cmp(&value(b)).then(rank[b as usize].cmp(&rank[a as usize]))
                })
                .or_else(|| {
                    // Nothing joined fits: take what is close by.
                    let at = rank[seed as usize];
                    let near = |c: &u32| {
                        !taken[*c as usize]
                            && fits(*c)
                            && centers[*c as usize].distance(middle) <= wide * 2.0
                    };
                    let after = order[at..].iter().take(200).copied().filter(near).take(12);
                    let before =
                        order[..at].iter().rev().take(200).copied().filter(near).take(12);
                    after.chain(before).min_by(|&a, &b| {
                        let d = |c: u32| centers[c as usize].distance(middle);
                        d(a).total_cmp(&d(b)).then(a.cmp(&b))
                    })
                });
        }
        for &o in &frontier {
            score[o as usize] = 0.0;
        }
        edge.extend(frontier);
        out.push(group.into_iter().map(|c| ids[c as usize]).collect());
    }
    out
}
