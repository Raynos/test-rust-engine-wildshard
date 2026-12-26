//! How much of a small shape one sees. Folded flat, a cone still has triangles, but they cover nothing.

use crate::mesh::{Cluster, Grid};
use glam::{DVec2, DVec3};
use std::collections::{HashMap, HashSet};

/// Sides that it is looked at from, all the way round.
const SIDES: usize = 8;
/// Spots along the longer side of its picture.
const SPOTS: f64 = 256.0;
/// A picture from above with a smaller share of its spots than this shows a line: a blade that stands upright.
const LINE: f64 = 0.02;

pub type Triangle = [DVec3; 3];

pub fn triangles(clusters: &[Cluster], grid: Grid) -> Vec<Triangle> {
    clusters.iter().flat_map(|c| c.tris.iter().map(move |t| t.map(|v| grid.decode(c.verts[v as usize].pos)))).collect()
}

/// Whether it is a body, as a cone or a stone is, and not loose blades or a flat leaf: more of its edges lie between two
/// triangles than are open. That goes by places, since a hard edge has several points at one. A card stored once for each
/// side has two triangles at every edge and is still a card.
pub fn is_body(clusters: &[Cluster]) -> bool {
    // By its three places, the least first and the others in their order round it.
    let turned = |k: [u64; 3]| {
        let first = (0..3).fold(0, |b, i| if k[i] < k[b] { i } else { b });
        [k[first], k[(first + 1) % 3], k[(first + 2) % 3]]
    };
    let places = |c: &Cluster| -> Vec<[u64; 3]> { c.tris.iter().map(|t| turned(t.map(|v| c.verts[v as usize].key()))).collect() };
    let all: HashSet<[u64; 3]> = clusters.iter().flat_map(places).collect();
    let mut edges: HashMap<[u64; 2], u32> = HashMap::new();
    for k in all.iter().filter(|k| !all.contains(&[k[0], k[2], k[1]])) {
        for [a, b] in [[k[0], k[1]], [k[1], k[2]], [k[2], k[0]]] {
            *edges.entry([a.min(b), a.max(b)]).or_default() += 1;
        }
    }
    let open = edges.values().filter(|n| **n == 1).count();
    edges.len() - open > open
}

/// How much one sees of what one saw, 1 for as much: the mean of eight sides, the worst of them, and from above.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Share {
    pub sides: f64,
    pub least: f64,
    pub above: f64,
}

/// How much `now` covers of what `whole` does. `both`: its triangles are drawn from behind too.
pub fn share(whole: &[Triangle], now: &[Triangle], both: bool) -> Share {
    let points = || whole.iter().flatten();
    let far = points().map(|p| p.x.hypot(p.z)).fold(0.0, f64::max);
    let (low, high) = points().fold((f64::MAX, f64::MIN), |r, p| (r.0.min(p.y), r.1.max(p.y)));
    let spot = (2.0 * far).max(high - low) / SPOTS;
    if spot <= 0.0 || !spot.is_finite() {
        return Share { sides: 1.0, least: 1.0, above: 1.0 };
    }
    let (wide, tall) = ((2.0 * far / spot).ceil() as usize + 1, ((high - low) / spot).ceil() as usize + 1);
    let from_sides = |list: &[Triangle]| -> Vec<usize> {
        let side = |i: usize| {
            let (sin, cos) = (i as f64 / SIDES as f64 * std::f64::consts::TAU).sin_cos();
            spots(list, [wide, tall], both, |p| DVec2::new(p.x * cos + p.z * sin + far, p.y - low) / spot)
        };
        (0..SIDES).map(side).collect()
    };
    let from_above = |list: &[Triangle]| spots(list, [wide; 2], both, |p| DVec2::new(p.x + far, far - p.z) / spot);
    let part = |now: usize, was: usize| if was == 0 { 1.0 } else { now as f64 / was as f64 };
    let above = from_above(whole);
    let line = (above as f64) < LINE * (wide * wide) as f64;
    let (sides, was) = (from_sides(now), from_sides(whole));
    Share {
        sides: part(sides.iter().sum(), was.iter().sum()),
        least: sides.iter().zip(&was).map(|(n, w)| part(*n, *w)).fold(f64::MAX, f64::min),
        above: if line { 1.0 } else { part(from_above(now), above) },
    }
}

/// Spots of a picture of that size whose middle a triangle covers.
fn spots(list: &[Triangle], [w, h]: [usize; 2], both: bool, flat: impl Fn(DVec3) -> DVec2) -> usize {
    let mut there = vec![false; w * h];
    for t in list {
        let q = t.map(&flat);
        let area = (q[1] - q[0]).perp_dot(q[2] - q[0]);
        if area.abs() < 1e-9 || (area < 0.0 && !both) {
            continue;
        }
        let (a, b) = (q[0].min(q[1]).min(q[2]).max(DVec2::ZERO), q[0].max(q[1]).max(q[2]).ceil().max(DVec2::ZERO));
        for y in a.y as usize..(b.y as usize).min(h) {
            for x in a.x as usize..(b.x as usize).min(w) {
                let c = DVec2::new(x as f64 + 0.5, y as f64 + 0.5);
                there[y * w + x] |= (0..3).all(|k| (q[(k + 1) % 3] - q[k]).perp_dot(c - q[k]) * area >= 0.0);
            }
        }
    }
    there.iter().filter(|t| **t).count()
}
