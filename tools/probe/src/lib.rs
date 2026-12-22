//! What a camera really needs of 6,561 different zones, reckoned from cooked files: no pools, no
//! line, only the rule "a group is wanted within error x 1,000.5 metres".
pub mod draw;
use format::Shard;
use stream::meta::NEAR;
use stream::pos::{Box3, V3, box_dist};
use stream::real::RealZone;

pub const K: f32 = 1000.5;
pub const PITCH: f32 = 562.5;

pub struct G {
    pub bx: Box3,
    pub error: f32,
    pub first: u32,
    pub pages: u32,
    pub tier: u8,
    pub model: bool,
    pub kids: Vec<u32>,
    pub tex: Vec<(u32, f32, u32)>,
    pub near: u32,
    pub wire: f32,
}
pub struct Z {
    pub g: Vec<G>,
    pub top: u32,
    pub pages: u32,
    pub far: f32,
    pub wire_total: f64,
}

pub fn read(path: &str) -> Z {
    let raw = std::fs::read(path).expect("file");
    let mut words = vec![0u32; raw.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..raw.len()].copy_from_slice(&raw);
    let bytes = &bytemuck::cast_slice::<u32, u8>(&words)[..raw.len()];
    let shard = Shard::parse(bytes).expect("shard");
    let real = RealZone::read(bytes).expect("zone");
    let mut per_page = Vec::new();
    for s in shard.tables.segments.iter() {
        for _ in 0..s.page_count {
            per_page.push(s.stored as f32 / s.page_count as f32);
        }
    }
    let groups: Vec<_> = shard.tables.groups.iter().collect();
    let mut g: Vec<G> = groups
        .iter()
        .map(|q| G {
            bx: [0.0; 6],
            error: 0.0,
            first: q.first_page,
            pages: u32::from(q.page_count),
            tier: q.tier,
            model: q.model > 0,
            kids: vec![],
            tex: vec![],
            near: 0,
            wire: (0..u32::from(q.page_count))
                .map(|k| per_page.get((q.first_page + k) as usize).copied().unwrap_or(0.0))
                .sum(),
        })
        .collect();
    let mut seen = vec![false; g.len()];
    let top = real.info.top;
    let mut next = vec![top];
    while let Some(k) = next.pop() {
        if std::mem::replace(&mut seen[k.group as usize], true) {
            continue;
        }
        let q = &mut g[k.group as usize];
        (q.bx, q.error) = (k.bounds(), k.error);
        q.kids = real.kids(k.group).iter().map(|k| k.group).collect();
        for t in real.tex(k.group) {
            if t.block & NEAR != 0 {
                q.near += t.count();
            } else {
                q.tex.push((t.block, t.reach, t.count()));
            }
        }
        next.extend(real.kids(k.group));
    }
    let far = g[top.group as usize].error * K;
    Z { top: top.group, pages: real.pages, far, wire_total: raw.len() as f64, g }
}

/// A view: eye direction and half angles. `extra` degrees on every side.
#[derive(Clone, Copy)]
pub struct View {
    planes: [V3; 4],
    ahead: V3,
}
impl View {
    pub fn new(yaw: f32, pitch: f32, aspect: f32, extra: f32) -> Self {
        let v = 30f32.to_radians();
        let h = (v.tan() * aspect).atan();
        let (v, h) = ((v + extra.to_radians()).min(1.5), (h + extra.to_radians()).min(1.5));
        let f = [-yaw.sin() * pitch.cos(), pitch.sin(), -yaw.cos() * pitch.cos()];
        let r = [yaw.cos(), 0.0, -yaw.sin()];
        let u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
        let mix =
            |a: V3, s: f32, b: V3, t: f32| [a[0] * s + b[0] * t, a[1] * s + b[1] * t, a[2] * s + b[2] * t];
        Self {
            planes: [
                mix(f, h.sin(), r, h.cos()),
                mix(f, h.sin(), r, -h.cos()),
                mix(f, v.sin(), u, v.cos()),
                mix(f, v.sin(), u, -v.cos()),
            ],
            ahead: f,
        }
    }
    /// Box against the four sides (its far corner), as a renderer would.
    pub fn sees(&self, p: V3, b: &Box3) -> bool {
        self.planes.iter().chain([&self.ahead]).all(|n| {
            let mut s = 0.0;
            for k in 0..3 {
                s += n[k] * (if n[k] > 0.0 { b[k + 3] } else { b[k] } - p[k]);
            }
            s >= 0.0
        })
    }
}

/// Which file stands in a cell. No two cells share anything.
pub fn kind(x: i32, z: i32, n: usize) -> usize {
    let mut h = (x as u32).wrapping_mul(0x9E37_79B1) ^ (z as u32).wrapping_mul(0x85EB_CA77);
    h ^= h >> 15;
    h = h.wrapping_mul(0x2C1B_3C6D);
    h ^= h >> 12;
    h = h.wrapping_mul(0x297A_2D39);
    h ^= h >> 15;
    h as usize % n
}

pub struct Walker {
    mark: Vec<u32>,
    now: u32,
    stack: Vec<u32>,
}
impl Walker {
    pub fn new(z: &[Z]) -> Self {
        Self { mark: vec![0; z.iter().map(|z| z.g.len()).max().unwrap_or(0)], now: 0, stack: vec![] }
    }
    /// Calls `f(cell number, zone, group number, distance, place of the eye in the zone)` for each wanted group.
    pub fn wanted(
        &mut self,
        zones: &[Z],
        eye: [f64; 3],
        half: i32,
        q: f32,
        mut f: impl FnMut(u32, usize, u32, f32, V3),
    ) {
        for cz in -half..=half {
            for cx in -half..=half {
                let k = kind(cx, cz, zones.len());
                let z = &zones[k];
                let p = [
                    (eye[0] - f64::from(cx) * 562.5) as f32,
                    eye[1] as f32,
                    (eye[2] - f64::from(cz) * 562.5) as f32,
                ];
                let cell = ((cz + half) * (2 * half + 1) + cx + half) as u32;
                if box_dist(p, &z.g[z.top as usize].bx) >= z.far * q {
                    continue;
                }
                self.now += 1;
                self.stack.push(z.top);
                self.mark[z.top as usize] = self.now;
                while let Some(i) = self.stack.pop() {
                    let g = &z.g[i as usize];
                    f(cell, k, i, box_dist(p, &g.bx), p);
                    for &c in &g.kids {
                        if self.mark[c as usize] == self.now {
                            continue;
                        }
                        self.mark[c as usize] = self.now;
                        let g = &z.g[c as usize];
                        if box_dist(p, &g.bx) < g.error * K * q {
                            self.stack.push(c);
                        }
                    }
                }
            }
        }
    }
}
