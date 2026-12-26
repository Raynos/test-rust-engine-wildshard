//! Flowers of a field: something of another colour held up on a green stalk. Made coarser as one mesh they lose the head
//! or the stalk, and far meadows are bare. So the stalk gets simpler for itself, and each head becomes a few triangles of
//! the same surface and the same mean colour in the same place. Grass has no head: its ears are the stalk's colour, only
//! brighter.

use crate::bvh::triangle_distance2;
use crate::cluster::clusterize;
use crate::look::split_glow;
use crate::half;
use crate::mesh::{Cluster, Grid, Mesh, Vert};
use format::point::{decode_channel, decode_glow, encode_channel, encode_glow};
use format::{NONE, NearPoint};
use glam::{DVec3, Vec3};

/// A plant has heads if they are this share of its surface.
const HEAD: f64 = 0.25;
/// Another colour: this much more of all its light is red, green or blue than at the plant's foot. Ears of dry grass come to
/// 0.06, the palest flower to 0.1.
const HUE: f64 = 0.08;
/// A stalk begins this near to the plant's lowest point, as a share of its height.
const ROOT: f64 = 0.05;
/// Blades hide each other's mistakes, and a field's plants may be six pixels wrong for that. A head stands out: one. With
/// two, Nalati's daisies were bare squares from 4 m on.
const SHOWS: f32 = 6.0;
/// A coarser stalk still reaches to this share of its height.
const REACHES: f64 = 0.75;

/// Surface in square metres, its mean colour, and the lowest and highest point.
#[derive(Clone, Copy, Debug)]
pub struct Sight {
    pub area: f64,
    pub colour: [f64; 4],
    pub low: f64,
    pub high: f64,
}
impl Sight {
    fn hue(&self) -> DVec3 {
        let c = DVec3::new(self.colour[0], self.colour[1], self.colour[2]);
        c / c.element_sum().max(1e-9)
    }
}

fn area([a, b, c]: [DVec3; 3]) -> f64 {
    (b - a).cross(c - a).length() / 2.0
}
fn sight(grid: Grid, triangles: impl Iterator<Item = [Vert; 3]>) -> Sight {
    let mut s = Sight { area: 0.0, colour: [0.0; 4], low: f64::MAX, high: f64::MIN };
    for t in triangles {
        let at = t.map(|v| grid.decode(v.pos));
        let area = area(at);
        s.area += area;
        for (v, at) in t.iter().zip(at) {
            for (sum, c) in s.colour.iter_mut().zip(v.color) {
                *sum += c as f64 * (area / 3.0);
            }
            (s.low, s.high) = (s.low.min(at.y), s.high.max(at.y));
        }
    }
    s.colour = s.colour.map(|c| c / s.area.max(1e-12));
    s
}
fn corners(m: &Mesh) -> impl Iterator<Item = [Vert; 3]> + '_ {
    m.tris.iter().map(|t| t.map(|v| m.verts[v as usize]))
}
fn corners_of(list: &[Cluster]) -> impl Iterator<Item = [Vert; 3]> + '_ {
    list.iter().flat_map(|c| c.tris.iter().map(|t| t.map(|v| c.verts[v as usize])))
}

/// Whether a coarser stalk still stands on the ground and reaches up to the head.
pub fn is_stalk(grid: Grid, was: &Mesh, now: &[Cluster]) -> bool {
    let (was, now) = (sight(grid, corners(was)), sight(grid, corners_of(now)));
    let tall = was.high - was.low;
    now.area > 0.0 && now.low <= was.low + ROOT * tall && now.high >= was.low + REACHES * tall
}

/// The stalk of a flower with its leaves, and its heads. None for a plant that isn't one.
pub fn parts(grid: Grid, mesh: &Mesh) -> Option<(Mesh, Vec<Vec<[Vert; 3]>>)> {
    let all = sight(grid, corners(mesh));
    let stands = |t: &[Vert; 3]| {
        t.iter().any(|v| grid.decode(v.pos).y <= all.low + ROOT * (all.high - all.low))
    };
    let foot = sight(grid, corners(mesh).filter(stands)).hue();
    let is_head = |t: &[Vert; 3]| {
        !stands(t) && (sight(grid, std::iter::once(*t)).hue() - foot).abs().max_element() > HUE
    };
    let (heads, stalk): (Vec<_>, Vec<_>) = corners(mesh).partition(is_head);
    let share = sight(grid, heads.iter().copied()).area;
    if stalk.is_empty() || heads.is_empty() || share < HEAD * all.area {
        return None;
    }
    // Without `Mesh::more`: a stalk and its leaves are one green.
    Some((Mesh::build(stalk.into_iter()), apart(grid, heads)))
}

/// Petals that touch or lie as near as they are long are one head, but the blossoms along a spire are several.
fn apart(grid: Grid, triangles: Vec<[Vert; 3]>) -> Vec<Vec<[Vert; 3]>> {
    let mut list: Vec<Vec<[Vert; 3]>> = triangles.into_iter().map(|t| vec![t]).collect();
    let touch = |a: &[[Vert; 3]], b: &[[Vert; 3]]| {
        a.iter().flatten().any(|v| b.iter().flatten().any(|w| v.pos == w.pos))
    };
    let ball = |part: &[[Vert; 3]]| {
        let at = || part.iter().flatten().map(|v| grid.decode(v.pos));
        let middle = at().sum::<DVec3>() / (part.len() * 3) as f64;
        (middle, at().map(|p| p.distance(middle)).fold(0.0, f64::max))
    };
    let near = |a: &[[Vert; 3]], b: &[[Vert; 3]]| {
        let ((m, r), (n, s)) = (ball(a), ball(b));
        m.distance(n) < r + s && is_round(grid, a.iter().chain(b).flatten())
    };
    // First what touches, then those pieces that lie together. A plant has some dozens of triangles.
    for joins in [&touch as &dyn Fn(&[[Vert; 3]], &[[Vert; 3]]) -> bool, &near] {
        let mut again = true;
        while again {
            again = false;
            'pairs: for i in 0..list.len() {
                for k in i + 1..list.len() {
                    if joins(&list[i], &list[k]) {
                        let more = list.remove(k);
                        list[i].extend(more);
                        again = true;
                        break 'pairs;
                    }
                }
            }
        }
    }
    list
}

/// How many triangles each head has in the first and the second coarser step. Of a plant with one head there are few in
/// a square metre; one with several fills whole meadows.
pub fn steps(heads: usize) -> [usize; 2] {
    if heads == 1 { [4, 2] } else { [2, 1] }
}

/// The one colour of a simpler head: what all of the head sends out together, both as it is baked and as a zone's own
/// shader reads it from near. A pink flower with a yellow middle isn't the colour of its petals from far away.
#[derive(Clone, Copy, Debug)]
pub struct Paint {
    pub color: [u8; 4],
    pub near: u32,
}
impl Paint {
    /// Its near point goes to the end of the list.
    pub fn of(grid: Grid, head: &[[Vert; 3]], points: &mut Vec<NearPoint>) -> Self {
        let (mut all, mut read) = (0.0f64, 0.0f64);
        let (mut paint, mut glow, mut near) = ([0.0f64; 3], [0.0f64; 3], [0.0f64; 8]);
        for t in head {
            let part = area(t.map(|v| grid.decode(v.pos)));
            for v in t {
                all += part;
                let strength = decode_glow(v.color[3]);
                for k in 0..3 {
                    let c = decode_channel(v.color[k]);
                    paint[k] += c as f64 * part;
                    glow[k] += (c * strength) as f64 * part;
                }
                if let Some(p) = points.get(v.near as usize) {
                    read += part;
                    for (sum, c) in near.iter_mut().zip(p.color.iter().chain(&p.extra)) {
                        *sum += half::decode(*c) as f64 * part;
                    }
                }
            }
        }
        let [paint, glow] = [paint, glow].map(|c| Vec3::from(c.map(|v| (v / all.max(1e-12)) as f32)));
        let look = split_glow(paint, glow);
        let c = look.color.map(encode_channel);
        let near = if read > 0.0 {
            let n = near.map(|v| half::encode((v / read) as f32));
            points.push(NearPoint { color: [n[0], n[1], n[2], n[3]], extra: [n[4], n[5], n[6], n[7]] });
            points.len() as u32 - 1
        } else {
            NONE
        };
        Paint { color: [c[0], c[1], c[2], encode_glow(look.glow)], near }
    }
}

/// A head as a cap of 4 triangles, a tent of 2, or a single one. As it was if it has no more than that.
pub fn simple(grid: Grid, head: &[[Vert; 3]], most_of_it: usize, paint: Paint) -> Vec<[Vert; 3]> {
    if head.len() <= most_of_it {
        return head.to_vec();
    }
    let is = sight(grid, head.iter().copied());
    let (mut middle, mut faces) = (DVec3::ZERO, DVec3::ZERO);
    for t in head {
        let [a, b, c] = t.map(|v| grid.decode(v.pos));
        let cross = (b - a).cross(c - a) / 2.0;
        middle += (a + b + c) / 3.0 * cross.length();
        faces += cross;
    }
    middle /= is.area.max(1e-12);
    let points: Vec<DVec3> =
        head.iter().flatten().map(|v| grid.decode(v.pos) - middle).collect();
    // Its longest side, the next, and the way it is flat.
    let along = longest(&points, None);
    let side = longest(&points, Some(along));
    let mut out = along.cross(side).normalize_or(DVec3::Y);
    let mut side = side;
    if out.dot(faces) < 0.0 {
        (out, side) = (-out, -side);
    }
    let reach = |way: DVec3| points.iter().map(|p| p.dot(way).abs()).fold(1e-6, f64::max);
    let most = [reach(along), reach(side)];
    // How far its middle and its rim stand out: petals hang down from the middle.
    let ring = |p: &DVec3| (p.dot(along) / most[0]).hypot(p.dot(side) / most[1]);
    let mean = |inner: bool| {
        let (mut sum, mut n) = (0.0, 0);
        for p in points.iter().filter(|p| (ring(p) < 0.4) == inner) {
            (sum, n) = (sum + p.dot(out), n + 1);
        }
        (n > 0).then(|| sum / n as f64)
    };
    let rim = mean(false).unwrap_or(0.0);
    let top = mean(true).unwrap_or(rim);
    let shape = |s: f64| {
        if most_of_it == 1 {
            // Of three corners a disc's surface sticks out a little.
            let (a, b) = (along * (most[0] * s * 1.25), side * (most[1] * s * 1.25 * 0.866));
            let t = out * rim;
            return vec![[t + a, t - a / 2.0 + b, t - a / 2.0 - b]];
        }
        let a = along * (most[0] * s).min(most[0]) + out * if most_of_it == 2 { top } else { rim };
        let b = side * (most[1] * s).min(most[1]) + out * rim;
        let far = |p: DVec3| out * 2.0 * p.dot(out) - p;
        let (a, b, c, d) = (a, b, far(a), far(b));
        if most_of_it == 2 {
            vec![[c, a, b], [a, c, d]]
        } else {
            let t = out * top;
            vec![[t, a, b], [t, b, c], [t, c, d], [t, d, a]]
        }
    };
    let size = |s: f64| shape(s).into_iter().map(area).sum::<f64>();
    // The same surface, but never wider than it was.
    let (mut less, mut more) = (0.0, 1.0);
    for _ in 0..24 {
        let s = (less + more) / 2.0;
        if size(s) < is.area { less = s } else { more = s }
    }
    let off = |v: &&Vert| {
        (0..4).map(|k| (v.color[k] as f64 - is.colour[k]).powi(2)).sum::<f64>()
    };
    let like = head.iter().flatten().min_by(|a, b| off(a).total_cmp(&off(b)));
    let Some(like) = like else { return head.to_vec() };
    shape(more)
        .into_iter()
        .map(|t| {
            t.map(|p| {
                // Its place in a picture is that of the nearest point it had.
                let far = |v: &&Vert| grid.decode(v.pos).distance_squared(middle + p);
                let nearest = head.iter().flatten().min_by(|a, b| far(a).total_cmp(&far(b)));
                let uv = nearest.map_or(like.uv, |v| v.uv);
                Vert { pos: grid.encode(middle + p), color: paint.color, near: paint.near, uv, ..*like }
            })
        })
        .collect()
}

/// Whether points lie about as wide as they are long.
fn is_round<'a>(grid: Grid, points: impl Iterator<Item = &'a Vert>) -> bool {
    let points: Vec<DVec3> = points.map(|v| grid.decode(v.pos)).collect();
    let middle = points.iter().sum::<DVec3>() / points.len() as f64;
    let points: Vec<DVec3> = points.into_iter().map(|p| p - middle).collect();
    let along = longest(&points, None);
    let side = longest(&points, Some(along));
    let long = |way: DVec3| points.iter().map(|p| p.dot(way).powi(2)).sum::<f64>();
    long(side) > 0.2 * long(along)
}

/// The way in which points lie furthest apart, square to another.
fn longest(points: &[DVec3], not: Option<DVec3>) -> DVec3 {
    let flat = |p: DVec3| not.map_or(p, |n| p - n * p.dot(n));
    let mut way = points.iter().map(|p| flat(*p)).fold(DVec3::ZERO, |a, b| {
        if b.length_squared() > a.length_squared() * 1.0001 { b } else { a }
    });
    for _ in 0..32 {
        way = points.iter().map(|p| flat(*p)).map(|p| p * p.dot(way)).sum::<DVec3>();
        way = way.normalize_or_zero();
    }
    if way != DVec3::ZERO {
        return way;
    }
    not.map_or(DVec3::X, |n| n.any_orthonormal_vector())
}

/// Metres between a head and its simpler form, either way, times `SHOWS`, and twice that for a single triangle: nobody may
/// see its corners.
pub fn error(grid: Grid, was: &[[Vert; 3]], now: &[[Vert; 3]]) -> f32 {
    let shape = |list: &[[Vert; 3]]| -> Vec<[Vec3; 3]> {
        list.iter().map(|t| t.map(|v| grid.decode(v.pos).as_vec3())).collect()
    };
    let (was, now) = (shape(was), shape(now));
    let from = |a: &[[Vec3; 3]], b: &[[Vec3; 3]]| {
        let near = |p: Vec3| b.iter().map(|t| triangle_distance2(p, t)).fold(f32::MAX, f32::min);
        a.iter().flatten().map(|p| near(*p)).fold(0.0, f32::max)
    };
    from(&was, &now).max(from(&now, &was)).sqrt() * if now.len() == 1 { 2.0 * SHOWS } else { SHOWS }
}

/// Stalk and heads in as few clusters as they have room in: the card pays for each.
pub fn joined(stalk: &[Cluster], heads: impl Iterator<Item = [Vert; 3]>, own_error: f32) -> Vec<Cluster> {
    let mesh = Mesh::build(corners_of(stalk).chain(heads));
    let mut made = clusterize(&mesh, f64::INFINITY);
    made.iter_mut().for_each(|c| c.own_error = own_error);
    made
}
