//! How much sun and sky reach a point, by casting rays on the processor. Every space has
//! its own sun, and only what stands in a space shades it. Movers cast nothing, since they won't stay where they are.

use crate::bvh::Bvh;
use glam::{Affine3A, Vec3};

struct Placed {
    mesh: usize,
    to_local: Affine3A,
}

/// One thing that casts a shadow: its mesh, and where that stands.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Thing {
    mesh: usize,
    to_local: Affine3A,
}

impl Thing {
    pub fn new(mesh: usize, to_zone: Affine3A) -> Self {
        Self { mesh, to_local: to_zone.inverse() }
    }
}

/// Every still thing that casts a shadow.
pub struct Shade {
    meshes: Vec<Bvh>,
    spaces: Vec<Stand>,
    sky: Vec<Vec3>,
}

/// What stands in one space.
struct Stand {
    placed: Vec<Placed>,
    /// A box tree over the placements, as two-triangle stand-ins for their boxes.
    nodes: Vec<Node>,
    order: Vec<u32>,
}

impl Stand {
    fn new(casters: &[Caster]) -> Self {
        let mut order: Vec<u32> = (0..casters.len() as u32).collect();
        let mut nodes = Vec::new();
        if !order.is_empty() {
            build(casters, &mut order, 0, &mut nodes);
        }
        let placed = casters
            .iter()
            .map(|c| Placed { mesh: c.mesh, to_local: c.to_zone.inverse() })
            .collect();
        Self { placed, nodes, order }
    }
}

#[derive(Clone, Copy)]
struct Node {
    min: Vec3,
    max: Vec3,
    at: u32,
    count: u32,
}

pub const SKY_RAYS: usize = 48;
const SKY_REACH: f32 = 250.0;
const SUN_REACH: f32 = 2_000.0;

pub struct Caster {
    pub mesh: usize,
    pub to_zone: Affine3A,
    pub min: Vec3,
    pub max: Vec3,
}

impl Shade {
    /// `casters` holds a list for each space.
    pub fn new(meshes: Vec<Bvh>, casters: &[Vec<Caster>]) -> Self {
        let spaces = casters.iter().map(|c| Stand::new(c)).collect();
        // Evenly spread directions, the same at every point: smooth, never speckled.
        let sky = (0..SKY_RAYS)
            .map(|i| {
                let y = 1.0 - (i as f32 + 0.5) * 2.0 / SKY_RAYS as f32;
                let a = i as f32 * 2.399_963;
                let r = (1.0 - y * y).sqrt();
                Vec3::new(r * a.cos(), y, r * a.sin())
            })
            .collect();
        Self { meshes, spaces, sky }
    }

    fn blocked(&self, space: usize, origin: Vec3, dir: Vec3, far: f32, but: Option<&Thing>) -> bool {
        let Some(s) = self.spaces.get(space) else { return false };
        let inv = dir.recip();
        let mut stack = [0u32; 64];
        let mut top = usize::from(!s.nodes.is_empty());
        while top > 0 {
            top -= 1;
            let i = stack[top];
            let n = &s.nodes[i as usize];
            let (a, b) = ((n.min - origin) * inv, (n.max - origin) * inv);
            let enter = a.min(b).max_element().max(0.0);
            if enter > a.max(b).min_element().min(far) {
                continue;
            }
            if n.count > 0 {
                for &p in &s.order[n.at as usize..(n.at + n.count) as usize] {
                    let p = &s.placed[p as usize];
                    if but.is_some_and(|b| b.mesh == p.mesh && b.to_local == p.to_local) {
                        continue;
                    }
                    // Not made unit length, so distances along the ray stay the same.
                    let o = p.to_local.transform_point3(origin);
                    let d = p.to_local.transform_vector3(dir);
                    if self.meshes[p.mesh].blocked(o, d, far, |_| true) {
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

    /// Sun and sky visibility, 0 to 1. `spots` are places just around the point, on its
    /// surface: using several keeps one buried corner from turning a whole wall black.
    pub fn at(&self, space: usize, spots: &[Vec3], normal: Vec3, sun: Option<Vec3>) -> [f32; 2] {
        self.without(None, space, spots, normal, sun)
    }

    /// As if one thing weren't there.
    pub fn without(&self, but: Option<&Thing>, space: usize, spots: &[Vec3], normal: Vec3, sun: Option<Vec3>) -> [f32; 2] {
        if spots.is_empty() {
            return [1.0; 2];
        }
        let lift = normal * 0.02;
        let mut lit = 0.0;
        if let Some(sun) = sun {
            let sun = sun.normalize_or(Vec3::Y);
            let side = sun.any_orthonormal_vector();
            let up = sun.cross(side);
            let n = spots.len().max(4);
            for k in 0..n {
                let a = k as f32 * 2.4;
                let d = (sun + (side * a.cos() + up * a.sin()) * 0.012).normalize();
                if !self.blocked(space, spots[k % spots.len()] + lift, d, SUN_REACH, but) {
                    lit += 1.0 / n as f32;
                }
            }
        }
        let (mut open, mut all) = (0.0, 0.0);
        for (k, &d) in self.sky.iter().enumerate() {
            let w = d.dot(normal);
            if w > 0.05 {
                all += w;
                if !self.blocked(space, spots[k % spots.len()] + lift, d, SKY_REACH, but) {
                    open += w;
                }
            }
        }
        [lit, if all > 0.0 { open / all } else { 1.0 }]
    }
}

fn build(list: &[Caster], ids: &mut [u32], offset: u32, nodes: &mut Vec<Node>) {
    let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
    let (mut cmin, mut cmax) = (min, max);
    let center = |i: u32| (list[i as usize].min + list[i as usize].max) / 2.0;
    for &i in ids.iter() {
        min = min.min(list[i as usize].min);
        max = max.max(list[i as usize].max);
        cmin = cmin.min(center(i));
        cmax = cmax.max(center(i));
    }
    let me = nodes.len();
    nodes.push(Node { min, max, at: offset, count: ids.len() as u32 });
    if ids.len() <= 2 {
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
        center(a)[axis].total_cmp(&center(b)[axis]).then(a.cmp(&b))
    });
    let (l, r) = ids.split_at_mut(mid);
    build(list, l, offset, nodes);
    nodes[me].at = nodes.len() as u32;
    nodes[me].count = 0;
    build(list, r, offset + mid as u32, nodes);
}
