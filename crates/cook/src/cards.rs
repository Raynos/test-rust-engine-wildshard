//! The last step of a plant made of cards: crossed cards of grass, or a fern's fronds. Folded to a few triangles such a
//! plant loses its picture, and black shards stand in its place. So a few of its cards stay whole, picture and all.

use crate::mesh::{Grid, Mesh, Vert, grid_vec};
use crate::outline::{self, Triangle};
use glam::DVec3;
use rustc_hash::FxHashMap;

/// How much wider a card may get to stand for those that go.
const WIDER: [f64; 3] = [1.0, 1.25, 1.5];
/// How far a corner of a card may lie from the corner of its part of the picture, of that part's size.
const CORNER: f64 = 0.02;

/// No plant keeps more cards than these. They have holes, which cost, and there are many of them.
const MOST: usize = 4;

/// The fewest cards of a plant, two triangles each, that keep `keeps` of its outline from every side and from above, a
/// little wider if need be. If `MOST` of them keep less, it's those. None if it isn't made of cards.
pub fn fewer(mesh: &Mesh, grid: Grid, keeps: f64) -> Option<Mesh> {
    let mut cards = cards(mesh)?;
    let whole: Vec<Triangle> = shape(mesh, grid);
    let area = |q: &[Vert; 4]| (grid_vec(q[2].pos) - grid_vec(q[0].pos)).cross(grid_vec(q[3].pos) - grid_vec(q[1].pos)).length();
    // Largest first, and of the rest always the one that shows most from where the others show least.
    cards.sort_by(|a, b| area(b).total_cmp(&area(a)));
    let mut taken: Vec<[Vert; 4]> = Vec::new();
    let mut made = None;
    while !cards.is_empty() && taken.len() < MOST {
        let least = |c: &[Vert; 4]| {
            let with = [&taken[..], &[*c]].concat();
            let s = outline::share(&whole, &shape(&joined(&with, 1.0), grid), true);
            s.least.min(s.above) + 0.01 * s.sides
        };
        let shares: Vec<f64> = cards.iter().map(least).collect();
        let best = (0..cards.len()).fold(0, |b, i| if shares[i] > shares[b] + 1e-9 { i } else { b });
        taken.push(cards.remove(best));
        for wider in WIDER {
            let now = joined(&taken, wider);
            let s = outline::share(&whole, &shape(&now, grid), true);
            let enough = s.least >= keeps && s.above >= keeps;
            made = Some(now);
            if enough {
                return made;
            }
        }
    }
    made
}

fn shape(mesh: &Mesh, grid: Grid) -> Vec<Triangle> {
    mesh.tris.iter().map(|t| t.map(|v| grid.decode(mesh.verts[v as usize].pos))).collect()
}

/// Each card as the four corners of its part of the picture, in a circle. None if a piece of the plant is no such card.
fn cards(mesh: &Mesh) -> Option<Vec<[Vert; 4]>> {
    // Two that only touch at a point, as fronds do at the root, are two.
    let mut root: Vec<usize> = (0..mesh.tris.len()).collect();
    fn find(root: &mut [usize], mut i: usize) -> usize {
        while root[i] != i {
            root[i] = root[root[i]];
            i = root[i];
        }
        i
    }
    let mut first: FxHashMap<[u32; 2], usize> = FxHashMap::default();
    for (i, t) in mesh.tris.iter().enumerate() {
        for [a, b] in [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]] {
            let other = *first.entry([a.min(b), a.max(b)]).or_insert(i);
            let (a, b) = (find(&mut root, other), find(&mut root, i));
            root[a.max(b)] = a.min(b);
        }
    }
    let mut pieces: std::collections::BTreeMap<usize, Vec<usize>> = Default::default();
    (0..mesh.tris.len()).for_each(|i| pieces.entry(find(&mut root, i)).or_default().push(i));
    pieces.into_values().map(|tris| card(mesh, &tris)).collect()
}

fn card(mesh: &Mesh, tris: &[usize]) -> Option<[Vert; 4]> {
    let points = || tris.iter().flat_map(|&t| mesh.tris[t]).map(|v| mesh.verts[v as usize]);
    let (low, high) = points().fold(([i32::MAX; 2], [i32::MIN; 2]), |(l, h), v| {
        ([l[0].min(v.uv[0]), l[1].min(v.uv[1])], [h[0].max(v.uv[0]), h[1].max(v.uv[1])])
    });
    let size = [0, 1].map(|k| (high[k] as f64 - low[k] as f64).max(0.0));
    if size[0] <= 0.0 || size[1] <= 0.0 {
        return None;
    }
    let mut corners = Vec::new();
    for at in [[low[0], low[1]], [high[0], low[1]], [high[0], high[1]], [low[0], high[1]]] {
        let off = |v: &Vert| [0, 1].map(|k| (v.uv[k] as f64 - at[k] as f64).abs() / size[k]).into_iter().fold(0.0, f64::max);
        corners.push(points().min_by(|a, b| off(a).total_cmp(&off(b))).filter(|v| off(v) <= CORNER)?);
    }
    let mut q: [Vert; 4] = corners.try_into().ok()?;
    let ways = |a: Vert, b: Vert, c: Vert| (grid_vec(b.pos) - grid_vec(a.pos)).cross(grid_vec(c.pos) - grid_vec(a.pos));
    let own = ways(q[0], q[1], q[2]) + ways(q[0], q[2], q[3]);
    if own.length() <= 0.0 {
        return None;
    }
    // Its front stays its front.
    let was: DVec3 = tris.iter().map(|&t| mesh.tris[t].map(|v| mesh.verts[v as usize])).map(|[a, b, c]| ways(a, b, c)).sum();
    if own.dot(was) < 0.0 {
        q.swap(1, 3);
    }
    Some(q)
}

fn joined(cards: &[[Vert; 4]], wider: f64) -> Mesh {
    Mesh::build(cards.iter().flat_map(|q| {
        let mut q = *q;
        // Across is the way along the picture's rows: from a corner to the one with the same second number.
        for [a, b] in [[0, 1], [0, 3], [2, 1], [2, 3]] {
            if q[a].uv[1] == q[b].uv[1] || (q[a].uv[1] - q[b].uv[1]).abs() < (q[a].uv[0] - q[b].uv[0]).abs() {
                let (p, r) = (grid_vec(q[a].pos), grid_vec(q[b].pos));
                let (middle, half) = ((p + r) / 2.0, (r - p) / 2.0 * wider);
                let near = |v: DVec3| v.to_array().map(|v| v.round().clamp(0.0, format::point::COORD_MAX as f64) as u32);
                (q[a].pos, q[b].pos) = (near(middle - half), near(middle + half));
            }
        }
        [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vert(at: [f64; 3], uv: [i32; 2], grid: Grid) -> Vert {
        Vert { pos: grid.encode(DVec3::from(at)), uv, color: [90, 120, 60, 0], normal: [0, 0], light: [255; 2], near: 0, surface: 0 }
    }

    /// Crossed cards, each a grid of `rows` by one, that bends outwards by `bend`.
    fn crossed(count: usize, rows: usize, bend: f64) -> (Mesh, Grid) {
        let grid = Grid::fit(glam::Vec3::new(-1.0, 0.0, -1.0), glam::Vec3::ONE);
        let mut tris = Vec::new();
        for c in 0..count {
            let (sin, cos) = (c as f64 / count as f64 * std::f64::consts::PI).sin_cos();
            let at = |k: usize, side: f64| {
                let (t, out) = (k as f64 / rows as f64, bend * (k as f64 / rows as f64).powi(2));
                let p = [side * 0.5 * cos - out * sin, 0.6 * t, side * 0.5 * sin + out * cos];
                vert(p, [((side + 1.0) * 1000.0) as i32, (t * 2000.0) as i32], grid)
            };
            for k in 0..rows {
                let (a, b, c, d) = (at(k, -1.0), at(k, 1.0), at(k + 1, 1.0), at(k + 1, -1.0));
                tris.extend([[a, b, c], [a, c, d]]);
            }
        }
        (Mesh::build(tris.into_iter()), grid)
    }

    #[test]
    fn a_tuft_keeps_two_whole_cards() {
        let (tuft, grid) = crossed(3, 1, 0.0);
        let now = fewer(&tuft, grid, 0.5).unwrap();
        // One alone would be gone when seen from its edge.
        assert_eq!(now.tris.len(), 4);
        // Whole cards, nothing moved: every point is one of the tuft's, with its place in the picture.
        assert!(now.verts.iter().all(|v| tuft.verts.contains(v)), "{:?}", now.verts);
        let s = outline::share(&shape(&tuft, grid), &shape(&now, grid), true);
        assert!(s.least >= 0.5, "{s:?}");
    }

    #[test]
    fn a_bent_card_becomes_one_with_the_corners_of_its_picture() {
        let (frond, _) = crossed(1, 8, 0.4);
        let q = cards(&frond).unwrap();
        assert_eq!(q.len(), 1);
        let mut uv = q[0].map(|v| v.uv);
        uv.sort_unstable();
        assert_eq!(uv, [[0, 0], [0, 2000], [2000, 0], [2000, 2000]]);
    }

    #[test]
    fn blades_without_a_picture_are_no_cards() {
        let (mut tuft, grid) = crossed(3, 1, 0.0);
        tuft.verts.iter_mut().for_each(|v| v.uv = [0; 2]);
        assert!(fewer(&tuft, grid, 0.5).is_none());
        // Nor is a blade that ends in a point.
        let grid = Grid::fit(glam::Vec3::new(-1.0, 0.0, -1.0), glam::Vec3::ONE);
        let point = [[-0.1, 0.0, 0.0], [0.1, 0.0, 0.0], [0.0, 1.0, 0.0]];
        let uv = [[0, 0], [2000, 0], [1000, 2000]];
        let blade = Mesh::build([[0, 1, 2].map(|k| vert(point[k], uv[k], grid))].into_iter());
        assert!(fewer(&blade, grid, 0.5).is_none());
    }
}
