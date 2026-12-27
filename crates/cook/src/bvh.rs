//! A small box tree over triangles: nearest surface, and "is anything in the way".

use glam::Vec3;

#[derive(Clone, Copy)]
struct Node {
    min: Vec3,
    max: Vec3,
    /// Leaf: first triangle. Branch: right child; the left child is the next node.
    at: u32,
    count: u32,
}

pub struct Bvh {
    nodes: Vec<Node>,
    tris: Vec<[Vec3; 3]>,
    ids: Vec<u32>,
}

const LEAF: usize = 4;

impl Bvh {
    pub fn new(tris: &[[Vec3; 3]]) -> Self {
        let mut ids: Vec<u32> = (0..tris.len() as u32).collect();
        let centers: Vec<Vec3> = tris.iter().map(|t| (t[0] + t[1] + t[2]) / 3.0).collect();
        let mut nodes = Vec::with_capacity(tris.len());
        if !tris.is_empty() {
            build(tris, &centers, &mut ids, 0, &mut nodes);
        }
        let tris = ids.iter().map(|&i| tris[i as usize]).collect();
        Self { nodes, tris, ids }
    }

    pub fn is_empty(&self) -> bool {
        self.tris.is_empty()
    }

    /// All of it, in an order that depends on nothing else.
    pub fn triangles(&self) -> &[[Vec3; 3]] {
        &self.tris
    }

    /// Distance to the nearest triangle, and which one. Gives up beyond `limit`.
    pub fn nearest(&self, p: Vec3, limit: f32) -> Option<(f32, u32)> {
        self.near_enough(p, limit, 0.0)
    }

    /// The same, but content with the first one that is within `enough`.
    pub fn near_enough(&self, p: Vec3, limit: f32, enough: f32) -> Option<(f32, u32)> {
        let mut best = limit * limit;
        let mut found = None;
        let mut stack = [0u32; 64];
        let mut top = usize::from(!self.nodes.is_empty());
        while top > 0 {
            top -= 1;
            let i = stack[top];
            let n = &self.nodes[i as usize];
            if box_distance2(n, p) > best {
                continue;
            }
            if n.count > 0 {
                for k in n.at..n.at + n.count {
                    let d = triangle_distance2(p, &self.tris[k as usize]);
                    if d < best || (d == best && found.is_none()) {
                        best = d;
                        found = Some(self.ids[k as usize]);
                    }
                }
                if found.is_some() && best <= enough * enough {
                    break;
                }
            } else {
                let (a, b) = (i + 1, n.at);
                let da = box_distance2(&self.nodes[a as usize], p);
                let db = box_distance2(&self.nodes[b as usize], p);
                let (near, far) = if da <= db { (a, b) } else { (b, a) };
                stack[top] = far;
                stack[top + 1] = near;
                top += 2;
            }
        }
        found.map(|id| (best.sqrt(), id))
    }

    /// Whether any triangle that `counts` is within `limit`.
    pub fn any_near(&self, p: Vec3, limit: f32, counts: impl Fn(u32) -> bool) -> bool {
        let mut todo = vec![0u32; usize::from(!self.nodes.is_empty())];
        while let Some(i) = todo.pop() {
            let n = &self.nodes[i as usize];
            if box_distance2(n, p) > limit * limit {
                continue;
            }
            if n.count > 0 {
                if (n.at..n.at + n.count).any(|k| counts(self.ids[k as usize]) && triangle_distance2(p, &self.tris[k as usize]) <= limit * limit) {
                    return true;
                }
            } else {
                todo.extend([n.at, i + 1]);
            }
        }
        false
    }

    /// The box around all of it.
    pub fn bounds(&self) -> Option<(Vec3, Vec3)> {
        self.nodes.first().map(|n| (n.min, n.max))
    }

    /// How far along `origin + dir * t` the first triangle is, if it is nearer than `far`.
    pub fn first(&self, origin: Vec3, dir: Vec3, far: f32) -> Option<f32> {
        self.hit(origin, dir, far).map(|(t, _)| t)
    }

    /// The same, and which triangle it is.
    pub fn hit(&self, origin: Vec3, dir: Vec3, mut far: f32) -> Option<(f32, u32)> {
        let inv = dir.recip();
        let mut found = None;
        let mut stack = [0u32; 64];
        let mut top = usize::from(!self.nodes.is_empty());
        while top > 0 {
            top -= 1;
            let i = stack[top];
            let n = &self.nodes[i as usize];
            let (a, b) = ((n.min - origin) * inv, (n.max - origin) * inv);
            if a.min(b).max_element().max(0.0) > a.max(b).min_element().min(far) {
                continue;
            }
            if n.count > 0 {
                for k in n.at as usize..(n.at + n.count) as usize {
                    if let Some(t) = ray_at(origin, dir, far, &self.tris[k]) {
                        (far, found) = (t, Some((t, self.ids[k])));
                    }
                }
            } else {
                stack[top] = n.at;
                stack[top + 1] = i + 1;
                top += 2;
            }
        }
        found
    }

    /// True if a triangle that `solid` accepts lies on `origin + dir * t`, `t` in `0..far`.
    pub fn blocked(&self, origin: Vec3, dir: Vec3, far: f32, solid: impl Fn(u32) -> bool) -> bool {
        let inv = dir.recip();
        let mut stack = [0u32; 64];
        let mut top = usize::from(!self.nodes.is_empty());
        while top > 0 {
            top -= 1;
            let i = stack[top];
            let n = &self.nodes[i as usize];
            let a = (n.min - origin) * inv;
            let b = (n.max - origin) * inv;
            let enter = a.min(b).max_element().max(0.0);
            let leave = a.max(b).min_element().min(far);
            if enter > leave {
                continue;
            }
            if n.count > 0 {
                for k in n.at..n.at + n.count {
                    if ray_hits(origin, dir, far, &self.tris[k as usize])
                        && solid(self.ids[k as usize])
                    {
                        return true;
                    }
                }
            } else {
                stack[top] = n.at;
                stack[top + 1] = i + 1;
                top += 2;
            }
        }
        false
    }
}

fn build(
    tris: &[[Vec3; 3]],
    centers: &[Vec3],
    ids: &mut [u32],
    offset: u32,
    nodes: &mut Vec<Node>,
) {
    let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
    let (mut cmin, mut cmax) = (min, max);
    for &i in ids.iter() {
        for v in tris[i as usize] {
            min = min.min(v);
            max = max.max(v);
        }
        cmin = cmin.min(centers[i as usize]);
        cmax = cmax.max(centers[i as usize]);
    }
    let me = nodes.len();
    nodes.push(Node { min, max, at: offset, count: ids.len() as u32 });
    if ids.len() <= LEAF {
        return;
    }
    let size = cmax - cmin;
    let axis = if size.x >= size.y && size.x >= size.z {
        0
    } else if size.y >= size.z {
        1
    } else {
        2
    };
    let mid = ids.len() / 2;
    ids.select_nth_unstable_by(mid, |&a, &b| {
        let (ca, cb) = (centers[a as usize][axis], centers[b as usize][axis]);
        ca.total_cmp(&cb).then(a.cmp(&b))
    });
    let (left, right) = ids.split_at_mut(mid);
    build(tris, centers, left, offset, nodes);
    nodes[me].at = nodes.len() as u32;
    nodes[me].count = 0;
    build(tris, centers, right, offset + mid as u32, nodes);
}

fn box_distance2(n: &Node, p: Vec3) -> f32 {
    (n.min - p).max(p - n.max).max(Vec3::ZERO).length_squared()
}

/// Squared distance from a point to a triangle, which may be a line or a point.
pub fn triangle_distance2(p: Vec3, t: &[Vec3; 3]) -> f32 {
    let [a, b, c] = *t;
    let (ab, ac) = (b - a, c - a);
    let n = ab.cross(ac);
    let n2 = n.length_squared();
    if n2 > 1e-12 * ab.length_squared().max(ac.length_squared()).powi(2) {
        let ap = p - a;
        let v = ap.cross(ac).dot(n);
        let w = ab.cross(ap).dot(n);
        if v >= 0.0 && w >= 0.0 && v + w <= n2 {
            let d = ap.dot(n);
            return d * d / n2;
        }
    }
    let edge = |a: Vec3, b: Vec3| {
        let d = b - a;
        let l = d.length_squared();
        let s = if l > 0.0 { ((p - a).dot(d) / l).clamp(0.0, 1.0) } else { 0.0 };
        (a + d * s - p).length_squared()
    };
    edge(a, b).min(edge(b, c)).min(edge(c, a))
}

fn ray_hits(o: Vec3, d: Vec3, far: f32, t: &[Vec3; 3]) -> bool {
    ray_at(o, d, far, t).is_some()
}

#[inline]
fn ray_at(o: Vec3, d: Vec3, far: f32, t: &[Vec3; 3]) -> Option<f32> {
    let (e1, e2) = (t[1] - t[0], t[2] - t[0]);
    let p = d.cross(e2);
    let det = e1.dot(p);
    if det.abs() < 1e-12 {
        return None;
    }
    let inv = 1.0 / det;
    let s = o - t[0];
    let u = s.dot(p) * inv;
    if !(0.0..=1.0).contains(&u) {
        return None;
    }
    let q = s.cross(e1);
    let v = d.dot(q) * inv;
    if v < 0.0 || u + v > 1.0 {
        return None;
    }
    let at = e2.dot(q) * inv;
    (at > 0.0 && at < far).then_some(at)
}
