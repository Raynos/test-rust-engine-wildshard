//! What is slimmer than a pixel gets fewer and thicker instead of going at once: a fence's two rails become one, as wide as
//! most of a pixel, and its colour moves towards the ground's by as much as it's too wide now. So a pixel keeps the mean it
//! had. Where no ground is near, as before the sky, the colour stays as it is.
use crate::mesh::{Mesh, Vert, grid_vec};
use glam::DVec3;
use rustc_hash::{FxHashMap, FxHashSet};

/// A part is long if it's so many times as long as it gets wide.
const LONG: f64 = 3.0;
/// What is thinner than this share of its width becomes a strip, the rest a bar with three sides.
const FLAT: f64 = 0.65;
/// A part is a bar or a strip with two sides, shut all along. What has open edges along more than this share of its length is
/// a leaf, a cloth, a straw or a blade of grass, and none of ours.
const OPEN: f64 = 0.25;
/// Below this share of the new width nothing is left to be seen.
const LEAST: f64 = 0.1;
/// From so many sides one looks for the widest and the narrowest.
const SIDES: usize = 16;

pub struct Goal<'a> {
    /// Grid steps: how wide a part gets at least.
    pub width: f64,
    /// From this width on it's none of ours.
    pub limit: f64,
    /// Two parts side by side become one if no end moves further than this.
    pub reach: f64,
    /// How far away the ground may be whose colour is taken.
    pub ground: f64,
    pub locked: &'a dyn Fn(&Vert) -> bool,
}

pub struct Thick {
    /// What each point of the mesh becomes.
    pub to: Vec<Vert>,
    /// Points, as they are then, that have to stay.
    pub held: Vec<u64>,
    /// The furthest that one moves, in grid steps.
    pub moved: f64,
    /// Parts that got thicker, and those that went into another.
    pub parts: [usize; 2],
}

struct Part {
    points: Vec<u32>,
    middle: DVec3,
    along: DVec3,
    /// Across it, the way in which a strip is wide.
    up: DVec3,
    ends: [f64; 2],
    wide: f64,
    flat: bool,
}
impl Part {
    fn end(&self, i: usize) -> DVec3 {
        self.middle + self.along * self.ends[i]
    }
}

fn find(root: &mut [u32], mut i: u32) -> u32 {
    while root[i as usize] != i {
        root[i as usize] = root[root[i as usize] as usize];
        i = root[i as usize];
    }
    i
}

/// What hangs together by its places, in the order of its first point.
fn pieces(mesh: &Mesh) -> Vec<Vec<u32>> {
    let mut first: FxHashMap<[u32; 3], u32> = FxHashMap::default();
    let mut root: Vec<u32> = (0..mesh.verts.len() as u32).map(|i| *first.entry(mesh.verts[i as usize].pos).or_insert(i)).collect();
    for t in &mesh.tris {
        for k in 1..3 {
            let (a, b) = (find(&mut root, t[0]), find(&mut root, t[k]));
            root[a.max(b) as usize] = a.min(b);
        }
    }
    let mut at: FxHashMap<u32, usize> = FxHashMap::default();
    let mut out: Vec<Vec<u32>> = Vec::new();
    for i in 0..mesh.verts.len() as u32 {
        let r = find(&mut root, i);
        let k = *at.entry(r).or_insert_with(|| {
            out.push(Vec::new());
            out.len() - 1
        });
        out[k].push(i);
    }
    out
}

/// The edges that only one side has, each by its first point.
fn open_edges(mesh: &Mesh) -> FxHashMap<u32, Vec<[u32; 2]>> {
    let place = |v: u32| mesh.verts[v as usize].pos;
    let sides = |t: &[u32; 3]| [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]];
    let all: FxHashSet<[[u32; 3]; 2]> = mesh.tris.iter().flat_map(sides).map(|e| e.map(place)).collect();
    let mut out: FxHashMap<u32, Vec<[u32; 2]>> = FxHashMap::default();
    for [a, b] in mesh.tris.iter().flat_map(sides).filter(|[a, b]| !all.contains(&[place(*b), place(*a)])) {
        out.entry(a).or_default().push([a, b]);
    }
    out
}

fn part(mesh: &Mesh, points: &[u32], open: &FxHashMap<u32, Vec<[u32; 2]>>, goal: &Goal) -> Option<Part> {
    let at: Vec<DVec3> = points.iter().map(|&v| grid_vec(mesh.verts[v as usize].pos)).collect();
    let (long, _, along) = crate::levels::sizes(&at);
    if along == DVec3::ZERO || long < LONG * goal.width {
        return None;
    }
    let run = |[a, b]: &[u32; 2]| (grid_vec(mesh.verts[*b as usize].pos) - grid_vec(mesh.verts[*a as usize].pos)).dot(along).abs();
    if points.iter().filter_map(|v| open.get(v)).flatten().map(run).sum::<f64>() > OPEN * long {
        return None;
    }
    let middle = at.iter().sum::<DVec3>() / at.len() as f64;
    let (u, v) = along.any_orthonormal_pair();
    let span = |d: DVec3| {
        let r = at.iter().map(|p| (*p - middle).dot(d)).fold((f64::MAX, f64::MIN), |r, x| (r.0.min(x), r.1.max(x)));
        r.1 - r.0
    };
    let sides: [(f64, DVec3); SIDES] = std::array::from_fn(|i| {
        let a = i as f64 / SIDES as f64 * std::f64::consts::PI;
        let d = u * a.cos() + v * a.sin();
        (span(d), d)
    });
    let least = sides.iter().min_by(|a, b| a.0.total_cmp(&b.0))?;
    let up = along.cross(least.1).normalize_or_zero();
    let high = span(up);
    let flat = least.0 < FLAT * high;
    let wide = if flat { high } else { sides.iter().map(|s| s.0).sum::<f64>() / SIDES as f64 };
    if high >= goal.limit || wide < LEAST * goal.width {
        return None;
    }
    let ends = at.iter().map(|p| (*p - middle).dot(along)).fold([f64::MAX, f64::MIN], |r, x| [r[0].min(x), r[1].max(x)]);
    Some(Part { points: points.to_vec(), middle, along, up, ends, wide, flat })
}

/// `None` if nothing in the mesh is that slim.
pub fn thicken(mesh: &Mesh, goal: &Goal) -> Option<Thick> {
    let mut parts: Vec<Part> = Vec::new();
    let open = open_edges(mesh);
    let mut rest: Vec<u32> = Vec::new();
    for p in pieces(mesh) {
        let free = !p.iter().any(|&v| (goal.locked)(&mesh.verts[v as usize]));
        match if free { part(mesh, &p, &open, goal) } else { None } {
            Some(p) => parts.push(p),
            None => rest.extend(p),
        }
    }
    if parts.is_empty() {
        return None;
    }
    // Side by side: the nearest first, each only once.
    let mut near: Vec<(f64, usize, usize, bool)> = Vec::new();
    for (i, a) in parts.iter().enumerate() {
        for (k, b) in parts.iter().enumerate().skip(i + 1) {
            if a.flat != b.flat || a.along.dot(b.along).abs() < 0.95 || a.middle.distance(b.middle) > 2.0 * goal.reach {
                continue;
            }
            let turned = a.along.dot(b.along) < 0.0;
            let d = (0..2).map(|e| a.end(e).distance(b.end(if turned { 1 - e } else { e }))).fold(0.0, f64::max);
            if d <= 2.0 * goal.reach {
                near.push((d, i, k, turned));
            }
        }
    }
    near.sort_by(|a, b| a.0.total_cmp(&b.0).then((a.1, a.2).cmp(&(b.1, b.2))));
    let mut mate: Vec<Option<(usize, bool)>> = vec![None; parts.len()];
    let mut taken = vec![false; parts.len()];
    for (_, i, k, turned) in near {
        if !taken[i] && !taken[k] {
            (taken[i], taken[k]) = (true, true);
            mate[i] = Some((k, turned));
        }
    }
    let mut out = Thick { to: mesh.verts.clone(), held: Vec::new(), moved: 0.0, parts: [0, 0] };
    let max = format::point::COORD_MAX as f64;
    for (i, a) in parts.iter().enumerate() {
        if taken[i] && mate[i].is_none() {
            continue;
        }
        let other = mate[i].map(|(k, turned)| (&parts[k], turned));
        let ends: [DVec3; 2] = std::array::from_fn(|e| match other {
            Some((b, turned)) => (a.end(e) + b.end(if turned { 1 - e } else { e })) / 2.0,
            None => a.end(e),
        });
        let amount = a.wide + other.map_or(0.0, |o| o.0.wide);
        let wide = goal.width.max(a.wide).max(other.map_or(0.0, |o| o.0.wide));
        let share = (amount / wide).min(1.0);
        // The corners of a cut through it: two for a strip, three for a bar that's as wide from its narrowest side.
        let side = a.along.cross(a.up);
        let corners: Vec<DVec3> = if a.flat {
            vec![a.up * wide / 2.0, a.up * -wide / 2.0]
        } else {
            (0..3).map(|k| k as f64 / 3.0 * std::f64::consts::TAU).map(|t| (a.up * t.cos() + side * t.sin()) * wide / 1.5).collect()
        };
        let place = |e: usize, c: usize| (ends[e] + corners[c]).to_array().map(|v| v.round().clamp(0.0, max) as u32);
        // The ground beside it, which is what one sees behind most of it from afar.
        let middle = (ends[0] + ends[1]) / 2.0;
        let ground = rest
            .iter()
            .map(|&v| (grid_vec(mesh.verts[v as usize].pos).distance(middle), v))
            .filter(|g| g.0 <= goal.ground)
            .min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)))
            .map(|g| mesh.verts[g.1 as usize]);
        let mixed = |v: &Vert| {
            let Some(g) = ground else { return (v.color, v.light) };
            // Colours are stored as their roots.
            let root = |a: u8, b: u8| (share * (a as f64).powi(2) + (1.0 - share) * (b as f64).powi(2)).sqrt().round() as u8;
            let even = |a: u8, b: u8| (share * a as f64 + (1.0 - share) * b as f64).round() as u8;
            (std::array::from_fn(|k| root(v.color[k], g.color[k])), std::array::from_fn(|k| even(v.light[k], g.light[k])))
        };
        let mut put = |v: u32, e: usize, c: usize| {
            let from = &mesh.verts[v as usize];
            let (color, light) = mixed(from);
            let to = Vert { pos: place(e, c), color, light, ..*from };
            out.moved = out.moved.max(grid_vec(from.pos).distance(grid_vec(to.pos)));
            out.to[v as usize] = to;
        };
        for &v in &a.points {
            let p = grid_vec(mesh.verts[v as usize].pos) - a.middle;
            let e = (p.dot(a.along) > (a.ends[0] + a.ends[1]) / 2.0) as usize;
            let c = if a.flat {
                (p.dot(a.up) < 0.0) as usize
            } else {
                // Never on the line between two of them, where rounding would decide.
                let t = p.dot(side).atan2(p.dot(a.up)) / std::f64::consts::TAU + 1.0 + 1.0 / 6.0 + 1e-3;
                (t * 3.0) as usize % 3
            };
            put(v, e, c);
        }
        if let Some((b, turned)) = other {
            // It closes to a line along the other's edge.
            for &v in &b.points {
                let p = grid_vec(mesh.verts[v as usize].pos) - b.middle;
                let e = (p.dot(b.along) > (b.ends[0] + b.ends[1]) / 2.0) as usize;
                put(v, if turned { 1 - e } else { e }, 0);
            }
            out.parts[1] += 1;
        }
        out.parts[0] += 1;
        for e in 0..2 {
            out.held.extend((0..corners.len()).map(|c| crate::mesh::pos_key(place(e, c))));
        }
    }
    out.held.sort_unstable();
    out.held.dedup();
    Some(out)
}

/// The mesh as it is then, and by point of the old one its point in the new one.
pub fn made(mesh: &Mesh, to: &[Vert]) -> (Mesh, Vec<u32>) {
    let mut out = Mesh::build(mesh.tris.iter().map(|t| t.map(|v| to[v as usize])));
    let mut index: FxHashMap<Vert, u32> = FxHashMap::default();
    let mut by_place: FxHashMap<([u32; 3], u32), u32> = FxHashMap::default();
    for (i, v) in out.verts.iter().enumerate() {
        index.insert(*v, i as u32);
        by_place.entry((v.pos, v.surface)).or_insert(i as u32);
    }
    let ids = to
        .iter()
        .map(|v| {
            // A point all of whose triangles are gone goes where something is left.
            index.get(v).or_else(|| by_place.get(&(v.pos, v.surface))).copied().unwrap_or_else(|| {
                out.verts.push(*v);
                index.insert(*v, out.verts.len() as u32 - 1);
                out.verts.len() as u32 - 1
            })
        })
        .collect();
    (out, ids)
}

#[cfg(test)]
mod tests {
    use super::*;

    const O: f64 = 100_000.0;
    fn vert(p: DVec3, color: [u8; 4]) -> Vert {
        Vert { pos: (p + O).to_array().map(|v| v.round() as u32), uv: [0; 2], color, normal: [0; 2], light: [200, 100], near: u32::MAX, surface: 0 }
    }
    fn beam(from: DVec3, size: DVec3, color: [u8; 4]) -> Vec<[Vert; 3]> {
        let v = |i: u32| vert(from + size * DVec3::new((i & 1) as f64, (i >> 1 & 1) as f64, (i >> 2) as f64), color);
        [[0, 1, 3], [0, 3, 2], [4, 7, 5], [4, 6, 7], [0, 5, 1], [0, 4, 5], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]]
            .map(|t| t.map(v))
            .to_vec()
    }
    /// In millimetres: two posts of 10 cm and two rails of 5 x 9 cm, as the Village has them, on a meadow.
    fn fence(ground: bool) -> Mesh {
        let wood = [120, 80, 50, 0];
        let mut t = Vec::new();
        for x in [0.0, 2300.0] {
            t.extend(beam(DVec3::new(x, 0.0, 0.0), DVec3::new(100.0, 1300.0, 100.0), wood));
        }
        for y in [500.0, 950.0] {
            t.extend(beam(DVec3::new(110.0, y, 20.0), DVec3::new(2180.0, 90.0, 50.0), wood));
        }
        if ground {
            let green = [60, 110, 40, 0];
            let v = |x: f64, z: f64| vert(DVec3::new(x, -10.0, z), green);
            t.push([v(-3000.0, -3000.0), v(-3000.0, 5000.0), v(5000.0, -3000.0)]);
            t.push([v(5000.0, -3000.0), v(-3000.0, 5000.0), v(5000.0, 5000.0)]);
        }
        Mesh::build(t.into_iter())
    }
    fn goal(width: f64) -> Goal<'static> {
        Goal { width, limit: 600.0, reach: 300.0, ground: 8000.0, locked: &|_| false }
    }

    #[test]
    fn a_fence_gets_fewer_and_thicker_and_keeps_its_brown() {
        let m = fence(true);
        let t = thicken(&m, &goal(165.0)).unwrap();
        assert_eq!(t.parts, [3, 1], "two posts and one rail, into which the other went");
        let (n, ids) = made(&m, &t.to);
        assert_eq!(ids.len(), m.verts.len());
        assert_eq!((m.tris.len(), n.tris.len()), (50, 2 * 8 + 4 + 2));
        // Two rails of 9 cm fill one of 16.5: it keeps its colour. A post of 10 cm doesn't: its mean width is 12.7.
        let color = |x: f64, y: f64| n.verts.iter().min_by(|a, b| {
            let d = |v: &Vert| grid_vec(v.pos).distance(DVec3::new(x, y, 0.0) + O);
            d(a).total_cmp(&d(b))
        }).unwrap().color;
        assert_eq!(color(1100.0, 770.0)[..3], [120, 80, 50]);
        let post = color(50.0, 1300.0);
        assert!((103..115).contains(&post[0]) && (81..95).contains(&post[1]), "{post:?}");
        // No point goes further than half the way between the rails and what the width takes.
        assert!(t.moved < 300.0, "{}", t.moved);
        // And again, at twice the distance.
        let again = thicken(&n, &goal(330.0)).unwrap();
        let (last, _) = made(&n, &again.to);
        assert!(last.tris.len() <= n.tris.len());
        let rail = last.verts.iter().map(|v| v.color[0]).filter(|c| *c != 60).max().unwrap();
        assert!((90..100).contains(&rail), "half wood, half meadow by the roots: {rail}");
    }
    #[test]
    fn before_the_sky_it_keeps_its_colour() {
        let m = fence(false);
        let t = thicken(&m, &goal(330.0)).unwrap();
        assert!(t.to.iter().all(|v| v.color == [120, 80, 50, 0]));
    }
    #[test]
    fn what_is_wide_or_short_or_goes_on_elsewhere_is_left_alone() {
        let wood = [120, 80, 50, 0];
        let block = Mesh::build(beam(DVec3::ZERO, DVec3::new(3000.0, 700.0, 700.0), wood).into_iter());
        assert!(thicken(&block, &goal(165.0)).is_none());
        let stub = Mesh::build(beam(DVec3::ZERO, DVec3::new(300.0, 90.0, 90.0), wood).into_iter());
        assert!(thicken(&stub, &goal(165.0)).is_none());
        // A leaf or a straw, one triangle or two, from both sides or from one. A tube without its ends is a bar all the same.
        let green = [60, 110, 40, 0];
        let v = |x: f64, y: f64| vert(DVec3::new(x, y, 0.0), green);
        let blade = Mesh::build([[v(0.0, 0.0), v(60.0, 0.0), v(30.0, 900.0)]].into_iter());
        assert!(thicken(&blade, &goal(165.0)).is_none());
        let card = [[v(0.0, 0.0), v(90.0, 0.0), v(90.0, 900.0)], [v(0.0, 0.0), v(90.0, 900.0), v(0.0, 900.0)]];
        assert!(thicken(&Mesh::build(card.into_iter()), &goal(165.0)).is_none());
        let post = beam(DVec3::ZERO, DVec3::new(100.0, 1300.0, 100.0), wood);
        let tube = post.into_iter().filter(|t| t.iter().any(|v| v.pos[1] != t[0].pos[1]));
        assert!(thicken(&Mesh::build(tube), &goal(165.0)).is_some());
        assert!(thicken(&fence(true), &Goal { locked: &|_| true, ..goal(165.0) }).is_none());
    }
}
