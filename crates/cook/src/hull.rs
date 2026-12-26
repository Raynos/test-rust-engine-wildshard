//! The last step of a plant that is a closed body, such as a cone or a cap. Simplified edge by edge it folds flat and is
//! gone. So its last step is the skin round its outermost points, which can't fold.

use crate::mesh::{Grid, Mesh, Vert};
use crate::outline::{self, Triangle};
use glam::DVec3;

/// More than so many times the outline, and a plant would look fatter from far away.
const FATTEST: f64 = 1.5;
/// A face that looks down more steeply than this is left out: plants stand on it.
const DOWN: f64 = -0.7;

/// The skin round its outermost points in as few directions as keep `keeps` of its outline. None if none does.
pub fn around(mesh: &Mesh, grid: Grid, keeps: f64) -> Option<Mesh> {
    let shape = |m: &Mesh| -> Vec<Triangle> { m.tris.iter().map(|t| t.map(|v| grid.decode(m.verts[v as usize].pos))).collect() };
    let whole = shape(mesh);
    [4, 8].into_iter().find_map(|sides| {
        let now = skin(&outermost(&mesh.verts, grid, sides), grid);
        let s = outline::share(&whole, &shape(&now), false);
        let good = |s: f64| (keeps..=FATTEST).contains(&s);
        (good(s.sides) && good(s.above) && s.least >= keeps).then_some(now)
    })
}

/// Its highest and lowest point, and the furthest one to each of so many sides.
fn outermost(all: &[Vert], grid: Grid, sides: usize) -> Vec<Vert> {
    let mut ways = vec![DVec3::Y, DVec3::NEG_Y];
    ways.extend((0..sides).map(|k| k as f64 / sides as f64 * std::f64::consts::TAU).map(|a| DVec3::new(a.cos(), 0.0, a.sin())));
    let mut out: Vec<Vert> = Vec::new();
    for way in ways {
        let far = |v: &&Vert| grid.decode(v.pos).dot(way);
        if let Some(v) = all.iter().max_by(|a, b| far(a).total_cmp(&far(b)).then(b.cmp(a)))
            && out.iter().all(|o| o.pos != v.pos)
        {
            out.push(*v);
        }
    }
    out
}

/// The triangles with every other point behind them, but for those that look down.
fn skin(points: &[Vert], grid: Grid) -> Mesh {
    let at: Vec<DVec3> = points.iter().map(|v| grid.decode(v.pos)).collect();
    let middle = at.iter().sum::<DVec3>() / at.len().max(1) as f64;
    // Four points in one plane would give two pairs of triangles. A hair further out, each by its own bit, they aren't.
    let near: Vec<DVec3> = at.iter().enumerate().map(|(i, p)| middle + (*p - middle) * (1.0 + 1e-6 * (i * i + 1) as f64)).collect();
    let n = points.len();
    let mut tris = Vec::new();
    for (a, b, c) in (0..n).flat_map(|a| (a + 1..n).flat_map(move |b| (b + 1..n).map(move |c| (a, b, c)))) {
        let out = (near[b] - near[a]).cross(near[c] - near[a]);
        let sides: Vec<f64> = (0..n).filter(|i| ![a, b, c].contains(i)).map(|i| out.dot(near[i] - near[a])).collect();
        let (front, back) = (sides.iter().all(|s| *s <= 0.0), sides.iter().all(|s| *s >= 0.0));
        if front == back {
            continue;
        }
        let out = if front { out } else { -out };
        if out.normalize_or_zero().y > DOWN {
            tris.push(if front { [a, b, c] } else { [a, c, b] }.map(|i| points[i]));
        }
    }
    Mesh::build(tris.into_iter())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn body(points: &[[f64; 3]]) -> (Vec<Vert>, Grid) {
        let grid = Grid::fit(glam::Vec3::new(-1.0, 0.0, -1.0), glam::Vec3::ONE);
        let vert = |p: &[f64; 3]| Vert { pos: grid.encode(DVec3::from(*p)), uv: [0; 2], color: [90, 60, 120, 0], normal: [0, 0], light: [255; 2], near: 0, surface: 0 };
        (points.iter().map(vert).collect(), grid)
    }

    #[test]
    fn a_cone_becomes_a_pyramid_that_faces_outwards() {
        let foot = (0..8).map(|k| k as f64 / 8.0 * std::f64::consts::TAU).map(|a| [a.cos() * 0.1, 0.0, a.sin() * 0.1]);
        let (all, grid) = body(&foot.chain([[0.0, 1.0, 0.0], [0.0; 3]]).collect::<Vec<_>>());
        let m = skin(&outermost(&all, grid, 4), grid);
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
        assert_eq!(skin(&all, grid).tris.len(), 10);
    }
}
