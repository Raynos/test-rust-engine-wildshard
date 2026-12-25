//! Plants of a field with something held up on a stalk: flowers, ears, umbels. Made coarser as one piece they lose the head
//! or the stalk, and far meadows are bare. So each gets simpler for itself, and neither may go. Grass has no head: all
//! its blades stand on the ground.

use crate::mesh::{Cluster, Grid, Mesh};
use glam::DVec3;

/// What isn't fixed to the ground is a head from this share of the plant's surface on.
const HEAD: f64 = 0.25;
/// A blade begins this near to the plant's lowest point, as a share of its height.
const ROOT: f64 = 0.05;
/// A coarser head has this much of its surface: less and it's gone, more and it's a pale plate.
const AREA: [f64; 2] = [0.5, 1.35];
/// So far may its mean colour be from what it was, in steps of 255.
const COLOUR: f64 = 16.0;
/// A stalk still reaches to this share of its height.
const REACHES: f64 = 0.75;

/// Surface in square metres, its mean colour, and the lowest and highest point.
#[derive(Clone, Copy, Debug)]
pub struct Sight {
    pub area: f64,
    pub colour: DVec3,
    pub low: f64,
    pub high: f64,
}

fn sight(triangles: impl Iterator<Item = [(DVec3, [u8; 4]); 3]>) -> Sight {
    let mut s = Sight { area: 0.0, colour: DVec3::ZERO, low: f64::MAX, high: f64::MIN };
    for t in triangles {
        let [a, b, c] = t.map(|v| v.0);
        let area = (b - a).cross(c - a).length() / 2.0;
        s.area += area;
        for (at, colour) in t {
            s.colour += DVec3::from_array([0, 1, 2].map(|k| colour[k] as f64)) * (area / 3.0);
            s.low = s.low.min(at.y);
            s.high = s.high.max(at.y);
        }
    }
    s.colour /= s.area.max(1e-12);
    s
}
pub fn of_mesh(grid: Grid, m: &Mesh) -> Sight {
    sight(m.tris.iter().map(|t| t.map(|v| &m.verts[v as usize]).map(|v| (grid.decode(v.pos), v.color))))
}
pub fn of_clusters(grid: Grid, list: &[Cluster]) -> Sight {
    sight(list.iter().flat_map(|c| c.tris.iter().map(|t| t.map(|v| &c.verts[v as usize]).map(|v| (grid.decode(v.pos), v.color)))))
}

/// Whether a coarser head is still that head.
pub fn is_head(was: &Sight, now: &Sight) -> bool {
    (AREA[0] * was.area..=AREA[1] * was.area).contains(&now.area) && (now.colour - was.colour).abs().max_element() <= COLOUR
}
/// Whether a coarser stalk still stands on the ground and holds the head up.
pub fn is_stalk(was: &Sight, now: &Sight) -> bool {
    let tall = was.high - was.low;
    now.area > 0.0 && now.low <= was.low + ROOT * tall && now.high >= was.low + REACHES * tall
}

/// The stalks and leaves of a plant, and what they hold up. None if that is little or nothing, as with grass, or all of it.
pub fn parts(grid: Grid, mesh: &Mesh) -> Option<[Mesh; 2]> {
    // Triangles that share a place are one piece.
    let mut to: Vec<usize> = (0..mesh.verts.len()).collect();
    fn root(to: &mut [usize], mut i: usize) -> usize {
        while to[i] != i {
            to[i] = to[to[i]];
            i = to[i];
        }
        i
    }
    let mut first = std::collections::HashMap::new();
    for (i, v) in mesh.verts.iter().enumerate() {
        let other = *first.entry(v.pos).or_insert(i);
        to[i] = other;
    }
    for t in &mesh.tris {
        let a = root(&mut to, t[0] as usize);
        for v in &t[1..] {
            let b = root(&mut to, *v as usize);
            to[b] = a;
        }
    }
    let all = of_mesh(grid, mesh);
    let rooted = all.low + ROOT * (all.high - all.low);
    let mut stands = vec![false; mesh.verts.len()];
    for (i, v) in mesh.verts.iter().enumerate() {
        if grid.decode(v.pos).y <= rooted {
            let r = root(&mut to, i);
            stands[r] = true;
        }
    }
    let on = |to: &mut [usize], up: bool| {
        let mut part = Mesh::default();
        let mut new = std::collections::HashMap::new();
        for t in &mesh.tris {
            if stands[root(to, t[0] as usize)] == up {
                continue;
            }
            part.tris.push(t.map(|v| {
                *new.entry(v).or_insert_with(|| {
                    part.verts.push(mesh.verts[v as usize]);
                    if let Some(more) = mesh.more.get(v as usize) {
                        part.more.push(*more);
                    }
                    part.verts.len() as u32 - 1
                })
            }));
        }
        part
    };
    let [stalk, head] = [on(&mut to, false), on(&mut to, true)];
    let share = of_mesh(grid, &head).area / all.area.max(1e-12);
    (!stalk.tris.is_empty() && !head.tris.is_empty() && share >= HEAD).then_some([stalk, head])
}
