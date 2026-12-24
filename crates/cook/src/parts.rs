//! Cuts a shape that stands in several places into parts, once, and fills the zone's clusters with whole parts. The
//! zone file then holds each part once, and of a copy's part only what is off: see docs/shared-copies.md.

use crate::cluster::{clusterize, width};
use crate::mesh::{Cluster, Grid, Mesh, UV_LOG2, Vert, morton};
use crate::scene::{Set, Source};
use format::{MAX_CLUSTER_POINTS, MAX_CLUSTER_TRIANGLES, NONE};
use rustc_hash::{FxHashMap, FxHashSet};

/// Which triangle of which thing one in the zone's shape is: number of the set, of its copy, of the triangle.
/// `NOT_WHOLE` if it was cut, or if its thing stands once.
pub type Owner = [u32; 3];
pub const NOT_WHOLE: Owner = [NONE; 3];

/// Up to 64 points and 96 triangles of a shape, the points in the order of their first use.
#[derive(Clone, Debug, PartialEq)]
pub struct Part {
    /// Numbers in the source. Of several that are alike, the first.
    pub points: Vec<u32>,
    pub tris: Vec<[u8; 3]>,
    /// The source's number of each triangle.
    pub from: Vec<u32>,
}

/// The parts of a shape. It depends on nothing but the shape, so cook and `renew` get the same ones.
pub fn cut(src: &Source, uses_uv: bool) -> Vec<Part> {
    let grid = Grid::fit(src.min, src.max);
    let mut looks: FxHashMap<[u32; 16], u32> = FxHashMap::default();
    let mut first: FxHashMap<Vert, u32> = FxHashMap::default();
    let verts: Vec<Vert> = (0..src.pos.len())
        .map(|i| {
            let uv = if uses_uv { src.uv[i].to_array() } else { [0.0; 2] };
            // Exactly alike: what is only nearly so may be two points where a copy stands.
            let floats = (if src.flat { [0.0; 3] } else { src.nrm[i].to_array() }).into_iter()
                .chain(src.col.get(i).map_or([1.0; 4], |c| c.to_array()))
                .chain(src.extra.get(i).map_or([0.0; 4], |c| c.to_array()))
                .chain(src.pos[i].to_array())
                .chain(uv);
            let mut key = [0; 16];
            key.iter_mut().zip(floats).for_each(|(k, f)| *k = f.to_bits());
            let next = looks.len() as u32;
            let v = Vert {
                pos: grid.encode(src.pos[i].as_dvec3()),
                uv: uv.map(|v| (v as f64 * 2f64.powi(UV_LOG2)).round().clamp(-1e9, 1e9) as i32),
                color: [0; 4],
                normal: [0; 2],
                light: [0; 2],
                near: *looks.entry(key).or_insert(next),
                surface: 0,
            };
            first.entry(v).or_insert(i as u32);
            v
        })
        .collect();
    let mesh = Mesh::build(src.tris.iter().map(|t| t.map(|v| verts[v as usize])));
    let turned = |t: [u32; 3]| (0..3).map(|k| [t[k], t[(k + 1) % 3], t[(k + 2) % 3]]).min().unwrap_or(t);
    let mut numbers: FxHashMap<[u32; 3], Vec<u32>> = FxHashMap::default();
    for (i, t) in src.tris.iter().enumerate().rev() {
        numbers.entry(turned(t.map(|v| first[&verts[v as usize]]))).or_default().push(i as u32);
    }
    clusterize(&mesh, width(0.0) / grid.step())
        .iter()
        .map(|c| {
            let o = crate::renew::order(&c.tris, c.verts.len(), false);
            let points: Vec<u32> = o.points.iter().map(|&p| first[&c.verts[p as usize]]).collect();
            let from = o.tris.iter().filter_map(|t| numbers.get_mut(&turned(t.map(|v| points[v as usize])))?.pop()).collect();
            Part { points, tris: o.tris, from }
        })
        .filter(|p: &Part| p.from.len() == p.tris.len())
        .collect()
}

/// Takes the whole parts out of the zone's shape. Returns what is left of it, and clusters of parts.
#[allow(clippy::too_many_arguments)]
pub fn take(
    mesh: &Mesh,
    owners: &[Owner],
    sets: &[&Set],
    src: &[Source],
    uses_uv: impl Fn(&Set) -> bool,
    is_puff: impl Fn(u32) -> bool,
    step: f64,
) -> (Mesh, Vec<Cluster>) {
    let mut at: FxHashMap<Owner, u32> = FxHashMap::default();
    for (i, o) in owners.iter().enumerate().filter(|(_, o)| **o != NOT_WHOLE) {
        at.insert(*o, i as u32);
    }
    let mut shapes: FxHashMap<(usize, bool), Vec<Part>> = FxHashMap::default();
    let mut taken = vec![false; mesh.tris.len()];
    let mut found: Vec<Cluster> = Vec::new();
    for (s, set) in sets.iter().enumerate().filter(|(_, s)| s.list.len() > 1) {
        let uv = uses_uv(set);
        let parts = shapes.entry((set.mesh, uv)).or_insert_with(|| cut(&src[set.mesh], uv));
        for (copy, part) in (0..set.list.len()).flat_map(|c| parts.iter().map(move |p| (c, p))) {
            let list: Option<Vec<u32>> = part.from.iter().map(|t| at.get(&[s as u32, copy as u32, *t]).copied()).collect();
            let Some(list) = list else { continue };
            // Puffs open and shut by each corner's own numbers.
            if list.first().is_none_or(|&i| is_puff(mesh.verts[mesh.tris[i as usize][0] as usize].surface)) { continue }
            let mut verts: Vec<Option<Vert>> = vec![None; part.points.len()];
            // A part's triangle may start at another corner than the source's.
            let fits = part.tris.iter().zip(&part.from).zip(&list).all(|((t, from), &i)| {
                let (source, body) = (src[set.mesh].tris[*from as usize], mesh.tris[i as usize]);
                let same = |a: u32, b: u32| a == b || alike(&src[set.mesh], a, b, uv);
                let turn = (0..3).find(|k| (0..3).all(|j| same(source[(j + k) % 3], part.points[t[j] as usize])));
                turn.is_some_and(|k| (0..3).all(|j| {
                    let v = mesh.verts[body[(j + k) % 3] as usize];
                    *verts[t[j] as usize].get_or_insert(v) == v
                }))
            });
            let verts: Option<Vec<Vert>> = verts.into_iter().collect();
            let Some(verts) = verts.filter(|_| fits) else { continue };
            list.iter().for_each(|&i| taken[i as usize] = true);
            found.push(Cluster {
                surface: verts[0].surface,
                verts,
                tris: part.tris.clone(),
                source: NONE,
                source_error: 0.0,
                source_sphere: [0.0; 4],
                own_error: 0.0,
                leaves: vec![],
                crown: false,
            });
        }
    }
    let rest = mesh.tris.iter().zip(&taken).filter(|(_, t)| !**t).map(|(t, _)| t.map(|v| mesh.verts[v as usize]));
    // Triangles that no part took were checked when the mesh was built.
    (Mesh::build_with(rest, |_| true), fill(found, width(0.0) / step))
}

/// Whether two points of a source differ in nothing but their number.
fn alike(s: &Source, a: u32, b: u32, uv: bool) -> bool {
    let (a, b) = (a as usize, b as usize);
    s.pos[a] == s.pos[b]
        && (s.flat || s.nrm[a] == s.nrm[b])
        && (!uv || s.uv[a] == s.uv[b])
        && s.col.get(a) == s.col.get(b)
        && s.extra.get(a) == s.extra.get(b)
}

/// Puts small parts of one surface that lie close together into one cluster, one after another.
fn fill(mut list: Vec<Cluster>, wide: f64) -> Vec<Cluster> {
    list.sort_by_cached_key(|c| (c.surface, morton(c.center()), c.verts.len(), c.verts[0]));
    let mut out: Vec<Cluster> = Vec::new();
    let mut open: Vec<usize> = Vec::new();
    for c in list {
        open.retain(|&i| out[i].surface == c.surface);
        let fits = |i: usize| {
            let o = &out[i];
            o.verts.len() + c.verts.len() <= MAX_CLUSTER_POINTS
                && o.tris.len() + c.tris.len() <= MAX_CLUSTER_TRIANGLES
                && o.center().distance(c.center()) <= wide
        };
        // The fullest that still has room.
        match open.iter().copied().filter(|&i| fits(i)).max_by_key(|&i| (out[i].verts.len(), std::cmp::Reverse(i))) {
            Some(i) => {
                let first = out[i].verts.len() as u8;
                out[i].verts.extend(&c.verts);
                out[i].tris.extend(c.tris.iter().map(|t| t.map(|v| v + first)));
            }
            None => {
                out.push(c);
                open.push(out.len() - 1);
                if open.len() > OPEN {
                    open.remove(0);
                }
            }
        }
    }
    out
}
const OPEN: usize = 48;

/// The places of these clusters, in order: nothing beside them may move them.
pub fn places(list: &[Cluster]) -> Vec<u64> {
    let all: FxHashSet<u64> = list.iter().flat_map(|c| c.verts.iter().map(|v| v.key())).collect();
    let mut all: Vec<u64> = all.into_iter().collect();
    all.sort_unstable();
    all
}
