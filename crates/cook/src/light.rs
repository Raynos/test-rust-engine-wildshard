//! How much sun and sky reach a point, by casting rays on the processor. Every space has
//! its own sun, and only what stands in a space shades it. Movers cast nothing, since they won't stay where they are.

use crate::bvh::Bvh;
use glam::{Affine3A, Vec3};

struct Placed {
    mesh: usize,
    to_local: Affine3A,
    /// False: the sun shines through it, and only the sky doesn't.
    casts: bool,
}

/// One thing that casts a shadow: its mesh, and where that stands.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Thing {
    mesh: usize,
    to_local: Affine3A,
    casts: bool,
}

impl Thing {
    pub fn new(mesh: usize, to_zone: Affine3A, casts: bool) -> Self {
        Self { mesh, to_local: to_zone.inverse(), casts }
    }
}

/// One thing in the place of some others.
#[derive(Clone, Debug)]
pub struct Instead {
    pub gone: Vec<Thing>,
    pub here: Thing,
}

/// Every still thing that casts a shadow.
pub struct Shade {
    meshes: Vec<Bvh>,
    spaces: Vec<Stand>,
    sky: Vec<Vec3>,
    /// For each space, how far from a point the sun's rays start: metres along its normal, and then towards the sun.
    offsets: Vec<[f32; 2]>,
    /// For each space, how far towards the sun something may stand and still throw its shadow on a point: `reaching`.
    reaches: Vec<Option<f32>>,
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
            .map(|c| Placed { mesh: c.mesh, to_local: c.to_zone.inverse(), casts: c.casts })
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
/// From this share of a space's own reach on, shadows fade.
const FADES_FROM: f32 = 0.8;
/// Metres off a face where rays start, so that it doesn't shade itself.
const LIFT: f32 = 0.02;

pub struct Caster {
    pub mesh: usize,
    pub to_zone: Affine3A,
    /// See `Set::casts`.
    pub casts: bool,
    pub min: Vec3,
    pub max: Vec3,
}

impl Shade {
    /// `casters` and `offsets` hold an entry for each space.
    pub fn new(meshes: Vec<Bvh>, casters: &[Vec<Caster>], offsets: Vec<[f32; 2]>) -> Self {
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
        Self { meshes, spaces, sky, offsets, reaches: vec![] }
    }

    /// Shadows only reach so many metres in a space that has a number here, as in the shadow picture of a room.
    pub fn reaching(mut self, reaches: Vec<Option<f32>>) -> Self {
        self.reaches = reaches;
        self
    }

    /// How much of one ray of the sun gets through where shadows end after `reach` metres: all of it past what stands
    /// further off, none past what stands nearer than `FADES_FROM` of that, and in between the more the further off.
    fn passes(&self, space: usize, origin: Vec3, dir: Vec3, reach: f32, but: Option<&Instead>) -> f32 {
        let within = |far: f32| self.blocked(space, origin, dir, far, true, but);
        let (mut near, mut far) = (reach * FADES_FROM, reach);
        if !within(far) {
            return 1.0;
        }
        if within(near) {
            return 0.0;
        }
        // What stands nearest lies between the two. Eight halvings find it to a tenth of a metre.
        for _ in 0..8 {
            let mid = (near + far) / 2.0;
            if within(mid) { far = mid } else { near = mid }
        }
        (far / reach - FADES_FROM) / (1.0 - FADES_FROM)
    }

    /// By something nearer than `far`. `sun`: whether the light comes from there, which some things let through.
    fn blocked(&self, space: usize, origin: Vec3, dir: Vec3, far: f32, sun: bool, but: Option<&Instead>) -> bool {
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
                    if sun && !p.casts
                        || but.is_some_and(|b| b.gone.iter().any(|b| b.mesh == p.mesh && b.to_local == p.to_local))
                    {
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
        // It throws no shade on others, but its own hollows are as dark as those of what it stands for.
        but.is_some_and(|b| {
            if sun && !b.here.casts {
                return false;
            }
            let (o, d) = (b.here.to_local.transform_point3(origin), b.here.to_local.transform_vector3(dir));
            self.meshes[b.here.mesh].blocked(o, d, far, |_| true)
        })
    }

    /// Sun and sky visibility, 0 to 1. `spots` are places just around the point, on its
    /// surface: using several keeps one buried corner from turning a whole wall black.
    pub fn at(&self, space: usize, spots: &[Vec3], normal: Vec3, sun: Option<Vec3>) -> [f32; 2] {
        self.without(None, space, spots, normal, sun)
    }

    /// As if one thing stood in the place of some others.
    pub fn without(&self, but: Option<&Instead>, space: usize, spots: &[Vec3], normal: Vec3, sun: Option<Vec3>) -> [f32; 2] {
        if spots.is_empty() {
            return [1.0; 2];
        }
        let lift = normal * LIFT;
        let mut lit = 0.0;
        if let Some(sun) = sun {
            let sun = sun.normalize_or(Vec3::Y);
            let side = sun.any_orthonormal_vector();
            let up = sun.cross(side);
            let [out, along] = self.offsets.get(space).copied().unwrap_or_default();
            let start = if along > 0.0 { normal * out.max(LIFT) + sun * along } else { normal * out.max(LIFT) };
            let n = spots.len().max(4);
            let reach = self.reaches.get(space).copied().flatten();
            for k in 0..n {
                let a = k as f32 * 2.4;
                let d = (sun + (side * a.cos() + up * a.sin()) * 0.012).normalize();
                let from = spots[k % spots.len()] + start;
                if let Some(reach) = reach {
                    lit += self.passes(space, from, d, reach, but) / n as f32;
                } else if !self.blocked(space, from, d, SUN_REACH, true, but) {
                    lit += 1.0 / n as f32;
                }
            }
        }
        let (mut open, mut all) = (0.0, 0.0);
        for (k, &d) in self.sky.iter().enumerate() {
            let w = d.dot(normal);
            if w > 0.05 {
                all += w;
                if !self.blocked(space, spots[k % spots.len()] + lift, d, SKY_REACH, false, but) {
                    open += w;
                }
            }
        }
        [lit, if all > 0.0 { open / all } else { 1.0 }]
    }
}

impl Shade {
    /// How much of each of these meshes is seen from around, all standing in one place, as shares of 1. A trunk
    /// inside a crown has little. Looks along 8 level lines and 4 from above.
    pub fn seen(&self, meshes: &[usize]) -> Vec<f32> {
        const LINES: usize = 24;
        let mut hits = vec![0u32; meshes.len()];
        let bounds = |m: &usize| self.meshes[*m].bounds();
        let Some((min, max)) = meshes.iter().filter_map(bounds).reduce(|a, b| (a.0.min(b.0), a.1.max(b.1))) else {
            return vec![1.0 / meshes.len().max(1) as f32; meshes.len()];
        };
        let (mid, reach) = ((min + max) / 2.0, (max - min).length() / 2.0 + 1e-3);
        for k in 0..12 {
            let a = k as f32 * std::f32::consts::TAU / 8.0 + 0.2;
            let d = Vec3::new(a.cos(), if k < 8 { 0.0 } else { -0.6 }, a.sin()).normalize();
            let side = d.any_orthonormal_vector();
            let up = d.cross(side);
            for i in 0..LINES * LINES {
                let at = [i % LINES, i / LINES].map(|v| ((v as f32 + 0.5) / LINES as f32 * 2.0 - 1.0) * reach);
                let from = mid - d * reach + side * at[0] + up * at[1];
                let mut near = (reach * 2.0, None);
                for (m, mesh) in meshes.iter().enumerate() {
                    if let Some(t) = self.meshes[*mesh].first(from, d, near.0) {
                        near = (t, Some(m));
                    }
                }
                if let Some(m) = near.1 {
                    hits[m] += 1;
                }
            }
        }
        let all: u32 = hits.iter().sum();
        hits.iter().map(|&h| if all > 0 { h as f32 / all as f32 } else { 1.0 / meshes.len() as f32 }).collect()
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

#[cfg(test)]
mod tests {
    use super::*;

    /// A box from `min` to `max`, as triangles that face outward.
    fn block(min: Vec3, max: Vec3) -> Vec<[Vec3; 3]> {
        let p = |i: usize| Vec3::new([min.x, max.x][i & 1], [min.y, max.y][i >> 1 & 1], [min.z, max.z][i >> 2 & 1]);
        let t = [[0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6]];
        t.iter().map(|t| t.map(p)).collect()
    }
    fn shade(blocks: &[[Vec3; 2]], offset: [f32; 2]) -> Shade {
        let t: Vec<[Vec3; 3]> = blocks.iter().flat_map(|b| block(b[0], b[1])).collect();
        let (min, max) = blocks.iter().fold((Vec3::INFINITY, Vec3::NEG_INFINITY), |a, b| (a.0.min(b[0]), a.1.max(b[1])));
        Shade::new(vec![Bvh::new(&t)], &[vec![Caster { mesh: 0, to_zone: Affine3A::IDENTITY, casts: true, min, max }]], vec![offset])
    }
    const OUT: f32 = 0.35;

    /// A rib 20 cm high on a roof shades the tiles beside it, unless the shade is asked for further out, as a room does
    /// with `normalBias`. The sky's light doesn't change, and what is higher shades as before.
    #[test]
    fn what_stands_nearer_than_the_offset_throws_no_shade() {
        let sun = Some(Vec3::new(1.0, 1.0, 0.0));
        let look = |high: f32, offset| {
            let rib = [Vec3::new(0.0, -0.1, -5.0), Vec3::new(0.3, high, 5.0)];
            shade(&[rib], offset).at(0, &[Vec3::new(-0.05, 0.0, 0.0)], Vec3::Y, sun)
        };
        let (now, out) = (look(0.2, [0.0, 0.0]), look(0.2, [OUT, 0.0]));
        assert_eq!((now[0], out[0]), (0.0, 1.0));
        assert_eq!(now[1], out[1], "the sky's light");
        assert_eq!(look(2.0, [OUT, 0.0])[0], 0.0, "a wall still shades");
        // Towards the sun as well: 0.35 m up and 0.3 m along reach over a rib of half a metre.
        assert_eq!((look(0.5, [OUT, 0.0])[0], look(0.5, [OUT, 0.3])[0]), (0.0, 1.0));
        assert_eq!(look(0.2, [0.0, 0.0]), look(0.2, [0.02, 0.0]), "less than the 2 cm changes nothing");
    }

    /// Of the places on the inside of a closed room with walls and a roof 20 cm thick that look towards the sun: how
    /// many get sun, and how far the furthest of them lies from the next wall or the roof. A face turned away gets
    /// none from its shader, whatever is stored there.
    fn leaks(offset: [f32; 2]) -> (usize, usize, f32) {
        const T: f32 = 0.2;
        let (a, b) = (Vec3::new(-3.0, 0.0, -3.0), Vec3::new(3.0, 3.0, 3.0));
        let mut walls = vec![];
        for k in 0..3 {
            for (from, to) in [(a[k] - T, a[k]), (b[k], b[k] + T)] {
                let (mut min, mut max) = (a - Vec3::splat(T), b + Vec3::splat(T));
                (min[k], max[k]) = (from, to);
                walls.push([min, max]);
            }
        }
        let house = shade(&walls, offset);
        let (mut sunny, mut all, mut deep) = (0, 0, 0.0f32);
        for sun in [Vec3::new(-0.5, 1.0, -0.34), Vec3::new(1.0, 0.3, 0.2), Vec3::new(0.1, 1.0, 0.0)] {
            for (k, (side, n)) in (0..3).flat_map(|k| [(k, (a[k], 1.0)), (k, (b[k], -1.0))]) {
                let mut normal = Vec3::ZERO;
                normal[k] = n;
                if normal.dot(sun) <= 0.0 {
                    continue;
                }
                for i in 0..41 * 41 {
                    let on = [i % 41, i / 41].map(|v| v as f32 / 40.0 * 0.98 + 0.01);
                    let mut at = Vec3::ZERO;
                    at[k] = side;
                    for (j, on) in [(k + 1) % 3, (k + 2) % 3].into_iter().zip(on) {
                        at[j] = a[j] + (b - a)[j] * on;
                    }
                    all += 1;
                    if house.at(0, &[at], normal, Some(sun))[0] > 0.0 {
                        sunny += 1;
                        let to = |j: usize| if sun[j] > 0.0 { b[j] - at[j] } else { at[j] - a[j] };
                        deep = deep.max((0..3).filter(|j| *j != k).map(to).fold(f32::INFINITY, f32::min));
                    }
                }
            }
        }
        (sunny, all, deep)
    }

    /// A wall 100 m away, 80 m high, and points on the ground whose rays to the sun, which stands at 45 degrees, meet it.
    #[test]
    fn a_shadow_ends_where_the_sun_reaches_no_further_and_fades_before() {
        let wall = [Vec3::new(100.0, 0.0, -500.0), Vec3::new(101.0, 80.0, 500.0)];
        let sun = Some(Vec3::new(1.0, 1.0, 0.0).normalize());
        // `x`: metres before the wall, so its face is met after x times the root of 2.
        let lit = |reach: Option<f32>, x: f32| shade(&[wall], [0.0; 2]).reaching(vec![reach]).at(0, &[Vec3::new(100.0 - x, 0.0, 0.0)], Vec3::Y, sun);
        for x in [5.0, 30.0, 60.0, 75.0] {
            assert_eq!(lit(None, x)[0], 0.0, "{x} m before it, in a shadow without an end");
            assert_eq!(lit(None, x)[1], lit(Some(70.0), x)[1], "the sky's light stays as it is");
        }
        let far = 70.0 / 2f32.sqrt();
        assert_eq!(lit(Some(70.0), far * 0.7)[0], 0.0, "nearer than where it fades");
        assert!(lit(Some(70.0), far * 1.05)[0] > 0.999, "past its end");
        // In between it gets lighter step by step, and never by much at once.
        let steps: Vec<f32> = (0..=40).map(|i| lit(Some(70.0), far * (0.76 + i as f32 * 0.007))[0]).collect();
        assert!(steps[0] == 0.0 && steps[40] > 0.999, "{steps:?}");
        assert!(steps.windows(2).all(|w| w[1] >= w[0] - 1e-4 && w[1] - w[0] < 0.08), "{steps:?}");
        // Past the shadow of the top there was sun before, and there is now.
        assert_eq!(lit(None, 90.0)[0].to_bits(), lit(Some(70.0), 90.0)[0].to_bits());
    }

    /// A room that asks for its shade nearly a metre on towards the sun sees through a thin roof just below it. So does
    /// the cook, there and nowhere else.
    #[test]
    fn sun_gets_into_a_house_only_just_below_its_roof() {
        for offset in [[0.0, 0.0], [0.35, 0.19], [0.12, 0.91], [0.06, 1.46]] {
            let (sunny, all, deep) = leaks(offset);
            println!("offset {offset:?}: {sunny} of {all} places inside get sun, up to {deep:.2} m from the roof or a wall");
            assert!(deep <= offset[1], "{deep} m with {offset:?}");
            assert!(offset[1] > 0.0 || sunny == 0);
        }
    }
}
