//! The last step of a plant that is a closed body, such as a cone or a cap. Simplified edge by edge it folds flat and is
//! gone. So its last step is the skin round its outermost points, which can't fold.

use crate::mesh::{Grid, Mesh, Vert};
use crate::outline::{self, Triangle};
use format::NONE;
use format::point::decode_normal;
use glam::{DVec3, Vec3};

/// More than so many times the outline, and a plant would look fatter from far away.
const FATTEST: f64 = 1.5;
/// A face that looks down more steeply than this is left out: plants stand on it.
const DOWN: f64 = -0.7;

/// The skin round its outermost points in as few directions as keep `keeps` of its outline. None if none does. `painted` is
/// the surface that a point's own one becomes if that shows a picture: across the skin the picture would be stretched, and
/// its holes would lie anywhere.
pub fn around(mesh: &Mesh, grid: Grid, keeps: f64, painted: impl Fn(u32) -> Option<u32>) -> Option<Mesh> {
    let look = |v: &Vert| painted(v.surface).map_or(*v, |surface| Vert { surface, uv: [0; 2], near: NONE, ..*v });
    let all: Vec<Vert> = mesh.verts.iter().map(look).collect();
    let shape = |m: &Mesh| -> Vec<Triangle> { m.tris.iter().map(|t| t.map(|v| grid.decode(m.verts[v as usize].pos))).collect() };
    let whole = shape(mesh);
    [4, 8].into_iter().find_map(|sides| {
        let now = skin(&all, &outermost(&all, grid, sides), grid);
        let s = outline::share(&whole, &shape(&now), false);
        let good = |s: f64| (keeps..=FATTEST).contains(&s);
        (good(s.sides) && good(s.above) && s.least >= keeps).then_some(now)
    })
}

/// Where its highest and lowest point lie, and the furthest one to each of so many sides.
fn outermost(all: &[Vert], grid: Grid, sides: usize) -> Vec<[u32; 3]> {
    let mut ways = vec![DVec3::Y, DVec3::NEG_Y];
    ways.extend((0..sides).map(|k| k as f64 / sides as f64 * std::f64::consts::TAU).map(|a| DVec3::new(a.cos(), 0.0, a.sin())));
    let mut out: Vec<[u32; 3]> = Vec::new();
    for way in ways {
        let far = |v: &&Vert| grid.decode(v.pos).dot(way);
        if let Some(v) = all.iter().max_by(|a, b| far(a).total_cmp(&far(b)).then(b.pos.cmp(&a.pos)))
            && !out.contains(&v.pos)
        {
            out.push(v.pos);
        }
    }
    out
}

/// The triangles between those places that have every other one behind them, but for those that look down. At a hard edge
/// several of all points lie at one place. Each corner takes the one whose normal looks most where its triangle does, or a
/// foot would be lit like its underside.
fn skin(all: &[Vert], places: &[[u32; 3]], grid: Grid) -> Mesh {
    let at: Vec<DVec3> = places.iter().map(|p| grid.decode(*p)).collect();
    let middle = at.iter().sum::<DVec3>() / at.len().max(1) as f64;
    // Four points in one plane would give two pairs of triangles. A hair further out, each by its own bit, they aren't.
    let near: Vec<DVec3> = at.iter().enumerate().map(|(i, p)| middle + (*p - middle) * (1.0 + 1e-6 * (i * i + 1) as f64)).collect();
    let n = places.len();
    let mut tris = Vec::new();
    for (a, b, c) in (0..n).flat_map(|a| (a + 1..n).flat_map(move |b| (b + 1..n).map(move |c| (a, b, c)))) {
        let out = (near[b] - near[a]).cross(near[c] - near[a]);
        let sides: Vec<f64> = (0..n).filter(|i| ![a, b, c].contains(i)).map(|i| out.dot(near[i] - near[a])).collect();
        let (front, back) = (sides.iter().all(|s| *s <= 0.0), sides.iter().all(|s| *s >= 0.0));
        if front == back {
            continue;
        }
        let out = (if front { out } else { -out }).normalize_or_zero();
        let looks = |v: &Vert| Vec3::from(decode_normal(v.normal)).as_dvec3().dot(out);
        let corner = |i: usize| all.iter().filter(|v| v.pos == places[i]).max_by(|a, b| looks(a).total_cmp(&looks(b)).then(b.cmp(a))).copied();
        if out.y > DOWN
            && let [Some(a), Some(b), Some(c)] = (if front { [a, b, c] } else { [a, c, b] }).map(corner)
        {
            tris.push([a, b, c]);
        }
    }
    Mesh::build(tris.into_iter())
}

#[cfg(test)]
mod tests {
    use super::*;
    use format::point::encode_normal;

    fn body(points: &[[f64; 3]]) -> (Vec<Vert>, Grid) {
        let grid = Grid::fit(glam::Vec3::new(-1.0, 0.0, -1.0), glam::Vec3::ONE);
        let vert = |p: &[f64; 3]| Vert { pos: grid.encode(DVec3::from(*p)), uv: [0; 2], color: [90, 60, 120, 0], normal: [0, 0], light: [255; 2], near: 0, surface: 0 };
        (points.iter().map(vert).collect(), grid)
    }

    #[test]
    fn a_cone_becomes_a_pyramid_that_faces_outwards() {
        let foot = (0..8).map(|k| k as f64 / 8.0 * std::f64::consts::TAU).map(|a| [a.cos() * 0.1, 0.0, a.sin() * 0.1]);
        let (all, grid) = body(&foot.chain([[0.0, 1.0, 0.0], [0.0; 3]]).collect::<Vec<_>>());
        let m = skin(&all, &outermost(&all, grid, 4), grid);
        assert_eq!(m.tris.len(), 4, "{:?}", m.tris);
        for t in &m.tris {
            let [a, b, c] = t.map(|v| grid.decode(m.verts[v as usize].pos));
            assert!((b - a).cross(c - a).dot((a + b + c) / 3.0 - DVec3::new(0.0, 0.3, 0.0)) > 0.0);
        }
    }

    #[test]
    fn a_box_has_five_sides_of_two_triangles() {
        let corners: Vec<_> = (0..8).map(|k| [0, 1, 2].map(|i| if k >> i & 1 == 1 { 0.5 } else { 0.25 })).collect();
        let (all, grid) = body(&corners);
        let places: Vec<_> = all.iter().map(|v| v.pos).collect();
        assert_eq!(skin(&all, &places, grid).tris.len(), 10);
    }

    /// As three.js makes a cone: its foot has points for the side, and others at the same places that look down.
    #[test]
    fn a_foot_is_lit_as_its_side_and_not_as_its_underside() {
        let round = |k: usize| (k % 8) as f64 / 8.0 * std::f64::consts::TAU;
        let foot: Vec<_> = (0..8).map(|k| [round(k).cos() * 0.1, 0.0, round(k).sin() * 0.1]).collect();
        let (mut all, grid) = body(&[&foot[..], &foot[..], &[[0.0, 1.0, 0.0]; 8], &[[0.0; 3]]].concat());
        for (i, v) in all.iter_mut().enumerate() {
            let side = |k: usize| Vec3::new(round(k).cos() as f32, 0.1, round(k).sin() as f32).normalize();
            // The underside's points come first in every order there is.
            v.color = if i < 8 { [0; 4] } else { [90, 60, 120, 0] };
            v.normal = encode_normal(if i < 8 || i == 24 { Vec3::NEG_Y } else { side(i) }.to_array());
        }
        let m = skin(&all, &outermost(&all, grid, 4), grid);
        assert_eq!(m.tris.len(), 4);
        for t in &m.tris {
            let q = t.map(|v| m.verts[v as usize]);
            let [a, b, c] = q.map(|v| grid.decode(v.pos));
            let front = (b - a).cross(c - a).normalize().as_vec3();
            assert!(q.iter().all(|v| Vec3::from(decode_normal(v.normal)).dot(front) > 0.0), "{q:?}");
        }
    }

    #[test]
    fn a_body_with_a_picture_wears_the_paint() {
        let foot = (0..8).map(|k| k as f64 / 8.0 * std::f64::consts::TAU).map(|a| [a.cos() * 0.1, 0.0, a.sin() * 0.1]);
        let (mut all, grid) = body(&foot.chain([[0.0, 1.0, 0.0], [0.0; 3]]).collect::<Vec<_>>());
        all.iter_mut().enumerate().for_each(|(i, v)| v.uv = [i as i32 * 100, 7]);
        let tris = (0..8u32).flat_map(|k| [[k, 8, (k + 1) % 8], [k, (k + 1) % 8, 9]]).collect();
        let mesh = Mesh { verts: all, tris, more: vec![] };
        let m = around(&mesh, grid, 0.5, |s| Some(s + 5)).unwrap();
        assert!(m.verts.iter().all(|v| v.surface == 5 && v.uv == [0; 2] && v.near == NONE), "{:?}", m.verts);
        // Without one it keeps its own look.
        let m = around(&mesh, grid, 0.5, |_| None).unwrap();
        assert!(m.verts.iter().all(|v| v.surface == 0 && mesh.verts.contains(v)), "{:?}", m.verts);
    }
}
