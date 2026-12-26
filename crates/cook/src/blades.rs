//! The last step of a tuft of loose blades. Joined into one or two triangles a tuft covers a twentieth of what it did, and a
//! far meadow is bare ground. So a few of its blades stay, each one straight triangle from its foot to its tip, and are as
//! much wider as it takes to cover the same. They keep their own look: every corner is a point the tuft has, moved sideways
//! only.

use crate::mesh::{Grid, Mesh, Vert, hanging};
use glam::DVec3;

/// The widest a blade gets, as a share of its length.
const WIDEST: f64 = 0.15;

struct Blade {
    /// Its foot's two corners and its tip.
    corners: [Vert; 3],
    /// Of all its triangles.
    area: f64,
    /// How far its points lie from the straight one.
    bend: f64,
}

/// At most `most` blades of one triangle that together cover as much as the whole tuft, and how many metres they differ from
/// the ones they come from. None if a piece of it isn't a blade, that is long and thin with a point at one end.
pub fn broad(mesh: &Mesh, grid: Grid, most: usize) -> Option<(Mesh, f32)> {
    let keys: Vec<[u64; 3]> = mesh
        .tris
        .iter()
        .map(|t| t.map(|v| mesh.verts[v as usize].key()))
        .collect();
    let mut left: Vec<Blade> = hanging(&keys)
        .iter()
        .map(|p| blade(mesh, grid, p))
        .collect::<Option<_>>()?;
    if left.len() <= most {
        return None;
    }
    let whole: f64 = left.iter().map(|b| b.area).sum();
    let line = |b: &Blade| {
        let [p, q, tip] = b.corners.map(|v| grid.decode(v.pos));
        tip - (p + q) / 2.0
    };
    // The largest, and then always the one that goes furthest away from those that are there.
    left.sort_by(|a, b| b.area.total_cmp(&a.area));
    let mut taken = vec![left.remove(0)];
    while taken.len() < most {
        let apart = |b: &Blade| {
            taken
                .iter()
                .map(|t| line(t).distance(line(b)))
                .fold(f64::MAX, f64::min)
                * b.area.sqrt()
        };
        let best = (0..left.len()).max_by(|&i, &j| apart(&left[i]).total_cmp(&apart(&left[j])))?;
        taken.push(left.remove(best));
    }
    let own = |b: &Blade| {
        let [p, q, r] = b.corners.map(|v| grid.decode(v.pos));
        (q - p).cross(r - p).length() / 2.0
    };
    let wider = whole / taken.iter().map(own).sum::<f64>().max(1e-12);
    let bend = taken.iter().map(|b| b.bend).fold(0.0, f64::max);
    let made = taken.iter().map(|b| {
        let mut c = b.corners;
        let [p, q, _] = c.map(|v| grid.decode(v.pos));
        let (middle, half) = ((p + q) / 2.0, (q - p) / 2.0);
        let room = WIDEST * line(b).length() / 2.0 / half.length().max(1e-9);
        let half = half * wider.min(room).max(1.0);
        (c[0].pos, c[1].pos) = (grid.encode(middle - half), grid.encode(middle + half));
        c
    });
    Some((
        Mesh::build(made.collect::<Vec<_>>().into_iter()),
        bend as f32,
    ))
}

fn blade(mesh: &Mesh, grid: Grid, tris: &[usize]) -> Option<Blade> {
    let all: Vec<[Vert; 3]> = tris
        .iter()
        .map(|&t| mesh.tris[t].map(|v| mesh.verts[v as usize]))
        .collect();
    let at = |v: &Vert| grid.decode(v.pos);
    let ways = |[a, b, c]: &[Vert; 3]| (at(b) - at(a)).cross(at(c) - at(a));
    let middle = |a: &Vert, b: &Vert| (at(a) + at(b)) / 2.0;
    // The foot and the tip are the side and the point furthest apart of all where the point is in one triangle only.
    let once = |v: &Vert| all.iter().flatten().filter(|o| o.pos == v.pos).count() == 1;
    let sides = || {
        all.iter()
            .flat_map(|t| [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]])
    };
    let far = |s: &[Vert; 2], tip: &Vert| middle(&s[0], &s[1]).distance(at(tip));
    let (mut foot, mut tip, mut long) = ([all[0][0]; 2], all[0][0], 0.0);
    for v in all.iter().flatten().filter(|v| once(v)) {
        for s in sides().filter(|s| s.iter().all(|c| c.pos != v.pos)) {
            // A side along the blade is no foot.
            if far(&s, v) > long && at(&s[0]).distance(at(&s[1])) * 3.0 < far(&s, v) {
                (foot, tip, long) = (s, *v, far(&s, v));
            }
        }
    }
    if long == 0.0 {
        return None;
    }
    let area: f64 = all.iter().map(|t| ways(t).length() / 2.0).sum();
    // As wide as long is a leaf.
    if area > long * long / 4.0 {
        return None;
    }
    let was: DVec3 = all.iter().map(ways).sum();
    if ways(&[foot[0], foot[1], tip]).dot(was) < 0.0 {
        foot.swap(0, 1);
    }
    let (from, along) = (
        middle(&foot[0], &foot[1]),
        (at(&tip) - middle(&foot[0], &foot[1])) / long,
    );
    let bend = all
        .iter()
        .flatten()
        .map(|v| at(v) - from)
        .map(|p| (p - along * p.dot(along).clamp(0.0, long)).length())
        .fold(0.0, f64::max);
    Some(Blade {
        corners: [foot[0], foot[1], tip],
        area,
        bend,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::outline;

    fn point(grid: Grid, at: DVec3, red: u8) -> Vert {
        Vert {
            pos: grid.encode(at),
            uv: [0; 2],
            color: [red, 120, 60, 0],
            normal: [0, 0],
            light: [255; 2],
            near: 0,
            surface: 0,
        }
    }

    /// Bent blades round a middle, `rows` of two triangles each and a tip.
    fn tuft(count: usize, rows: usize) -> (Mesh, Grid) {
        let grid = Grid::fit(glam::Vec3::new(-1.0, 0.0, -1.0), glam::Vec3::ONE);
        let vert = |at: DVec3, shade: f64| point(grid, at, (90.0 + 100.0 * shade) as u8);
        let mut tris = Vec::new();
        for c in 0..count {
            let (sin, cos) = (c as f64 / count as f64 * std::f64::consts::TAU).sin_cos();
            let at = |k: usize, side: f64| {
                let t = k as f64 / (rows + 1) as f64;
                let (out, half) = (0.05 + 0.3 * t * t, 0.008 * (1.0 - t) * side);
                vert(
                    DVec3::new(out * cos - half * sin, 0.9 * t, out * sin + half * cos),
                    t,
                )
            };
            for k in 0..rows {
                let (a, b, c, d) = (at(k, -1.0), at(k, 1.0), at(k + 1, 1.0), at(k + 1, -1.0));
                tris.extend([[a, b, c], [a, c, d]]);
            }
            tris.push([at(rows, -1.0), at(rows, 1.0), at(rows + 1, 0.0)]);
        }
        (Mesh::build(tris.into_iter()), grid)
    }

    fn shape(m: &Mesh, grid: Grid) -> Vec<outline::Triangle> {
        m.tris
            .iter()
            .map(|t| t.map(|v| grid.decode(m.verts[v as usize].pos)))
            .collect()
    }

    #[test]
    fn three_broad_blades_cover_as_much_as_the_tuft_and_are_as_tall() {
        let (all, grid) = tuft(6, 2);
        let (few, bend) = broad(&all, grid, 3).unwrap();
        assert_eq!(few.tris.len(), 3);
        let area = |m: &Mesh| {
            shape(m, grid)
                .iter()
                .map(|[a, b, c]| (*b - *a).cross(*c - *a).length() / 2.0)
                .sum::<f64>()
        };
        assert!(
            (area(&few) / area(&all) - 1.0).abs() < 0.05,
            "{} of {}",
            area(&few),
            area(&all)
        );
        let s = outline::share(&shape(&all, grid), &shape(&few, grid), true);
        assert!(s.sides > 0.7 && s.least > 0.5, "{s:?}");
        let top = |m: &Mesh| m.verts.iter().map(|v| v.pos[1]).max();
        assert_eq!(top(&few), top(&all));
        // The middle of a blade lies as far from the straight one as it bends.
        assert!((0.04..0.12).contains(&bend), "{bend}");
    }

    #[test]
    fn what_is_no_tuft_of_blades_stays_what_it_is() {
        let (few, grid) = tuft(3, 2);
        assert!(broad(&few, grid, 3).is_none());
        let (all, grid) = tuft(6, 0);
        assert!(broad(&all, grid, 3).is_some());
        // A leaf as wide as long among them.
        let v = |x: f64, y: f64| point(grid, DVec3::new(x, y, 0.7), 90);
        let leaf = [v(-0.2, 0.0), v(0.2, 0.0), v(0.0, 0.4)];
        let tris = all
            .tris
            .iter()
            .map(|t| t.map(|i| all.verts[i as usize]))
            .chain([leaf]);
        assert!(broad(&Mesh::build(tris.collect::<Vec<_>>().into_iter()), grid, 3).is_none());
    }
}
