//! How far roofs and other upper edges sink at every step.
//!
//! The cook measures how far a shape is from the nearest surface, not how far upwards. A ridge that comes down between
//! its two slopes is always near one of them, so it may sink further than the error says, and against the sky one sees
//! that. Here it is taken straight up and down, in errors: one is a pixel at 1,964 rows.

use crate::bvh::Bvh;
use glam::Vec3;
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};

/// Both sides of an edge together go down by at least this much, as a slope.
const STEEP: f32 = 0.35;
/// Errors: nothing is looked for further down.
pub const DEEP: f32 = 8.0;

/// Points along the upper edges of the finest step that nothing else of the model stands above.
pub struct Ridges {
    edges: Vec<[Vec3; 2]>,
}

/// What a step makes of them, in errors.
#[derive(Clone, Debug, Default)]
pub struct Sunk {
    pub places: u32,
    /// By more than one error, two and four.
    pub over: [u32; 3],
    /// The one that sank most, and where.
    pub worst: (f32, Vec3),
}

impl Ridges {
    pub fn new(tris: &[[Vec3; 3]], source: &Bvh) -> Self {
        // The third points of the triangles at each edge.
        type Edge = ([Vec3; 2], Vec<Vec3>);
        let mut at: FxHashMap<[[i32; 3]; 2], Edge> = FxHashMap::default();
        let key = |p: Vec3| (p * 512.0).round().as_ivec3().to_array();
        for t in tris {
            for i in 0..3 {
                let (a, b, c) = (t[i], t[(i + 1) % 3], t[(i + 2) % 3]);
                let mut k = [key(a), key(b)];
                k.sort_unstable();
                at.entry(k).or_insert(([a, b], Vec::new())).1.push(c);
            }
        }
        let mut edges: Vec<[Vec3; 2]> = at
            .into_values()
            .filter(|(e, thirds)| {
                let way = e[1] - e[0];
                let &[c, d] = &thirds[..] else { return false };
                if way.length() < 1e-3 || way.y.abs() > 0.7 * way.length() {
                    return false;
                }
                let along = way.normalize();
                let over = along.cross(Vec3::Y).normalize();
                // How far to one side each goes, and how far down on the way.
                let side = |p: Vec3| {
                    let f = p - e[0];
                    let f = f - along * f.dot(along);
                    let f = f.normalize_or_zero();
                    (f.dot(over), -f.y)
                };
                let (c, d) = (side(c), side(d));
                c.0 * d.0 <= 1e-3 && c.1 >= -0.01 && d.1 >= -0.01 && c.1 + d.1 >= STEEP
            })
            .map(|v| v.0)
            .filter(|e| source.hit((e[0] + e[1]) / 2.0 + Vec3::Y * 0.02, Vec3::Y, 1e4).is_none())
            .collect();
        edges.sort_by_key(|e| e.map(key));
        Ridges { edges }
    }

    pub fn is_empty(&self) -> bool {
        self.edges.is_empty()
    }

    /// What stands upright without any thickness isn't seen from straight above, so the source tells which places count.
    pub fn sunk(&self, source: &Bvh, tree: &Bvh, error: f32) -> Sunk {
        let mut taken = FxHashSet::default();
        let mut list = Vec::new();
        for [a, b] in &self.edges {
            let n = (a.distance(*b) / (2.0 * error)).ceil().clamp(1.0, 4000.0);
            for i in 0..n as u32 {
                let p = *a + (*b - *a) * ((i as f32 + 0.5) / n);
                if taken.insert((p / (2.0 * error)).floor().as_ivec3()) {
                    list.push(p);
                }
            }
        }
        let by: Vec<f32> = list
            .par_iter()
            .map(|p| {
                let by = drop(tree, *p, error);
                if by > 1.0 && drop(source, *p, error) > 0.5 { 0.0 } else { by }
            })
            .collect();
        let mut s = Sunk { places: list.len() as u32, ..Default::default() };
        for (p, by) in list.iter().zip(by) {
            for (k, limit) in [1.0, 2.0, 4.0].into_iter().enumerate() {
                s.over[k] += u32::from(by > limit);
            }
            if by > s.worst.0 {
                s.worst = (by, *p);
            }
        }
        s
    }
}

/// How many errors below a place the highest thing is that is drawn no further than an error aside.
fn drop(tree: &Bvh, p: Vec3, error: f32) -> f32 {
    let from = p + Vec3::Y * 1.05 * error;
    let far = (DEEP + 1.05) * error;
    let mut least = far;
    for ring in [0.0, 0.1, 0.5, 1.0] {
        for k in 0..if ring == 0.0 { 1 } else { 8 } {
            let (s, c) = (k as f32 * std::f32::consts::FRAC_PI_4 + 0.2).sin_cos();
            if let Some((d, _)) = tree.hit(from + Vec3::new(c, 0.0, s) * ring * error, Vec3::NEG_Y, least) {
                least = least.min(d);
            }
        }
    }
    (least / error - 1.05).max(0.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A roof 20 m long, 8 m wide and 6 m high at its ridge, which starts to sink at `from`.
    fn roof(ridge: [f32; 2]) -> Vec<[Vec3; 3]> {
        let v = |x: f32, y: f32, z: f32| Vec3::new(x, y, z);
        let (a, b) = (v(0.0, ridge[0], 0.0), v(0.0, ridge[1], 20.0));
        let mut t = Vec::new();
        for x in [-4.0, 4.0] {
            let (c, d) = (v(x, 1.0, 0.0), v(x, 1.0, 20.0));
            t.extend([[a, b, d], [a, d, c]]);
        }
        t
    }

    #[test]
    fn a_ridge_that_sinks_is_told_in_errors() {
        let fine = roof([6.0, 6.0]);
        let source = Bvh::new(&fine);
        let ridges = Ridges::new(&fine, &source);
        assert_eq!(ridges.edges.len(), 1, "the eaves are open and the slopes' own diagonals flat");
        let sunk = |now: [f32; 2]| ridges.sunk(&source, &Bvh::new(&roof(now)), 0.5);
        assert_eq!((sunk([6.0, 6.0]).places, sunk([6.0, 6.0]).over), (20, [0, 0, 0]));
        // 1.5 m are three errors of half a metre, though the slope is less than two away.
        let s = sunk([4.5, 4.5]);
        assert_eq!(s.over, [20, 20, 0]);
        assert!((2.9..=3.1).contains(&s.worst.0), "{}", s.worst.0);
        // One end only.
        let s = sunk([6.0, 3.0]);
        assert!(s.over[0] > 10 && s.over[0] < 20 && s.over[2] > 3 && s.worst.1.z > 19.0, "{s:?}");
        // And all of it gone.
        assert_eq!(ridges.sunk(&source, &Bvh::new(&[]), 0.5).over, [20, 20, 20]);
        // An upright sheet can't be seen from above, so nothing can be said of it.
        let v = |y: f32, z: f32| Vec3::new(0.0, y, z);
        let sheet = [[v(0.0, 0.0), v(3.0, 0.0), v(3.0, 5.0)], [v(0.0, 0.0), v(3.0, 5.0), v(3.0, 0.0)]];
        let source = Bvh::new(&sheet);
        assert_eq!(Ridges::new(&sheet, &source).sunk(&source, &source, 0.05).over, [0, 0, 0]);
    }
}
