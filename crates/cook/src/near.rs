//! A quick look: only what lies round one place, to judge a material, a light or a water within a minute. The light is that
//! of the whole zone, so what one sees near the middle is what the zone will show there. All else that isn't in reach is
//! missing, so the file says of itself that it's a trial, and `check`, `renew` and `world` refuse it.

use crate::scene::{Source, affine};
use crate::wspack::{Pack, Ref, Result, Spawn};
use glam::{Vec2, Vec3, Vec3Swizzles};

/// The place, and how far round it, in metres. Without a height one stands on the highest thing there.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Near {
    pub at: Vec2,
    pub y: Option<f32>,
    pub reach: f32,
}
impl Near {
    /// `x,z,reach` or `x,y,z,reach`.
    pub fn read(text: &str) -> Result<Self> {
        let bad = || format!("'{text}' isn't x,z,reach or x,y,z,reach in metres");
        let n: Vec<f32> = text.split(',').map(|v| v.trim().parse().ok().filter(|v: &f32| v.is_finite())).collect::<Option<_>>().ok_or_else(bad)?;
        let (x, y, z, reach) = match n[..] {
            [x, z, reach] => (x, None, z, reach),
            [x, y, z, reach] => (x, Some(y), z, reach),
            _ => return Err(bad()),
        };
        if !(1.0..=1000.0).contains(&reach) {
            return Err(format!("a reach of {reach} m; between 1 and 1000 it can be"));
        }
        Ok(Self { at: Vec2::new(x, z), y, reach })
    }

    /// Whether anything of this box, seen from above, is in reach.
    fn meets(&self, min: Vec3, max: Vec3) -> bool {
        self.at.clamp(min.xz(), max.xz()).distance(self.at) <= self.reach
    }

    /// The pack with only that in it. Numbers of meshes, materials and entries stay what they were.
    pub fn cut(&self, pack: &Pack, src: &[Source]) -> Result<Pack> {
        let mut out = pack.clone();
        let mut uses = vec![0u64; src.len()];
        for i in &pack.json.instances {
            uses[i.mesh] += i.xf.n;
        }
        for f in pack.json.fields.iter().flat_map(|f| &f.meshes) {
            uses[*f] += 2;
        }
        let mut top = f32::NEG_INFINITY;
        for (k, i) in pack.json.instances.iter().enumerate() {
            let m = &src[i.mesh];
            let places = pack.vectors::<12>(i.xf, "instances.xf")?;
            // What moves may come by.
            if i.mover.is_some() {
                continue;
            }
            let mut stay = Vec::new();
            for (n, p) in places.iter().enumerate() {
                let to = affine(p);
                let corners = (0..8).map(|c| to.transform_point3(Vec3::from_array([0, 1, 2].map(|a| if c >> a & 1 == 0 { m.min[a] } else { m.max[a] }))));
                let (min, max) = corners.fold((Vec3::INFINITY, Vec3::NEG_INFINITY), |(a, b), c| (a.min(c), b.max(c)));
                if self.meets(min, max) {
                    stay.push(n);
                }
            }
            if uses[i.mesh] == 1 && !stay.is_empty() {
                let to = affine(&places[0]);
                let pos: Vec<Vec3> = m.pos.iter().map(|p| to.transform_point3(*p)).collect();
                let of = |t: &&[u32; 3]| {
                    let [a, b, c] = t.map(|v| pos[v as usize]);
                    self.meets(a.min(b).min(c), a.max(b).max(c))
                };
                for t in &m.tris {
                    top = top.max(height(self.at, t.map(|v| pos[v as usize])));
                }
                // The leaves of a crown are told apart by their order, and panels stand beside their triangles as numbers:
                // both stay whole.
                if pack.json.meshes[i.mesh].leaves.is_none() && pack.json.meshes[i.mesh].panels.is_none() {
                    let tris: Vec<[u32; 3]> = m.tris.iter().filter(of).copied().collect();
                    if tris.is_empty() {
                        stay.clear();
                    } else if tris.len() < m.tris.len() {
                        out.json.meshes[i.mesh].idx = out.push(bytemuck::cast_slice(&tris), tris.len() * 3);
                    }
                }
            }
            if stay.len() == places.len() {
                continue;
            }
            let list: Vec<[f32; 12]> = stay.iter().map(|&n| places[n]).collect();
            let xf = out.push(bytemuck::cast_slice(&list), list.len());
            let tint = match i.tint {
                Some(t) => {
                    let all = pack.vectors::<4>(t, "instances.tint")?;
                    let list: Vec<[f32; 4]> = stay.iter().map(|&n| all[n]).collect();
                    Some(out.push(bytemuck::cast_slice(&list), list.len()))
                }
                None => None,
            };
            (out.json.instances[k].xf, out.json.instances[k].tint) = (xf, tint);
        }
        for (k, f) in pack.json.fields.iter().enumerate() {
            let mut many = pack.bytes(f.density, &f.name)?.to_vec();
            for (n, d) in many.iter_mut().enumerate() {
                let (x, z) = (n as u32 % f.w, n as u32 / f.w);
                if (Vec2::from(f.origin) + Vec2::new(x as f32, z as f32) * f.step).distance(self.at) > self.reach {
                    *d = 0;
                }
            }
            out.json.fields[k].density = out.push(&many, many.len());
        }
        let y = self.y.or(top.is_finite().then_some(top)).unwrap_or(pack.json.zone.ground);
        let facing = pack.json.spawns.first().map_or(0.0, |s| s.facing);
        out.json.spawns.insert(0, Spawn { pos: [self.at.x, y, self.at.y], facing });
        Ok(out)
    }
}

/// How high a triangle is above or below this spot; far below everything if it isn't.
fn height(at: Vec2, [a, b, c]: [Vec3; 3]) -> f32 {
    let (p, q, r) = (b.xz() - a.xz(), c.xz() - a.xz(), at - a.xz());
    let d = p.perp_dot(q);
    if d.abs() < 1e-9 {
        return f32::NEG_INFINITY;
    }
    let (u, v) = (r.perp_dot(q) / d, p.perp_dot(r) / d);
    if u < 0.0 || v < 0.0 || u + v > 1.0 {
        return f32::NEG_INFINITY;
    }
    a.y + (b.y - a.y) * u + (c.y - a.y) * v
}

/// Whether a finished file is such a trial, by its header's `cook_changed`.
pub fn refuse(cook_changed: u32, what: &str) -> Result<()> {
    if cook_changed & crate::compare::TRIAL == 0 {
        return Ok(());
    }
    Err(format!("this file is a trial: only the land round one place is in it. {what}"))
}

/// The same for a whole file.
pub fn refuse_file(file: &[u8], what: &str) -> Result<()> {
    refuse(format::Shard::parse(file).map_err(|e| e.to_string())?.root.header.cook_changed, what)
}

impl Pack {
    /// More data behind the rest.
    fn push(&mut self, bytes: &[u8], n: usize) -> Ref {
        Ref { at: self.add(bytes), n: n as u64 }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_place_is_read_with_its_height_or_without() {
        assert_eq!(Near::read("10,-20.5,60"), Ok(Near { at: Vec2::new(10.0, -20.5), y: None, reach: 60.0 }));
        assert_eq!(Near::read("10,3,-20.5,60").unwrap().y, Some(3.0));
        assert!(["10,20", "a,b,60", "1,2,0", "1,2,3,4,5", "1,nan,60"].iter().all(|t| Near::read(t).is_err()));
    }

    #[test]
    fn the_height_of_a_slope() {
        let t = [Vec3::new(0.0, 0.0, 0.0), Vec3::new(10.0, 10.0, 0.0), Vec3::new(0.0, 0.0, 10.0)];
        assert_eq!(height(Vec2::new(5.0, 2.0), t), 5.0);
        assert_eq!(height(Vec2::new(9.0, 9.0), t), f32::NEG_INFINITY);
    }
}
