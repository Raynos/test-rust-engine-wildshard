//! Groups for tests.

use format::group::*;

pub struct Rng(pub u64);
impl Rng {
    pub fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    pub fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
}

/// A group with anything in it that is allowed.
pub fn any(rng: &mut Rng, kind: Kind) -> Group {
    let mut g = Group { kind, ..Default::default() };
    let most = if rng.below(4) == 0 { 252 } else { 8 };
    let n = 1 + rng.below(most);
    for i in 0..n {
        let mut parts = rng.below(256) as u8;
        let empty = kind == Kind::Near && i > 0 && rng.below(3) == 0;
        if kind == Kind::Near {
            parts &= !parts::AIM;
        }
        if empty {
            parts = 0;
        }
        let points = if empty { 0 } else { 1 + rng.below(64) as u8 };
        let triangles = if kind == Kind::Near { 0 } else { rng.below(97) as u8 };
        let c = Cluster {
            first_point: g.points.len() as u32,
            first_corner: g.corners.len() as u32,
            points,
            triangles,
            parts,
            space: rng.below(9) as u8,
            material: rng.next() as u16,
            source: rng.next() as u16,
            unit: rng.below(18) as i8 - 14,
            uv_unit: rng.below(12) as i8 - 12,
            flags: rng.next() as u32,
            ball: (rng.next() as u32).to_le_bytes(),
            cone: [1, -2, NO_CONE],
        };
        g.clusters.push(c);
        // Some parts hold only a few different values, some all sorts.
        let few = rng.below(256) as u8;
        let spread = 1 << rng.below(20);
        let set: Vec<Point> = (0..points).map(|_| {
            let mut p = Point::default();
            let v = |rng: &mut Rng, k: u32, n: u64| if few >> k & 1 == 1 { rng.below(3) * (n - 1) / 2 } else { rng.below(n) };
            if kind == Kind::Base {
                p.place = [0; 3].map(|_| rng.below(spread) as i32 - 70_000);
                if rng.below(5) == 0 {
                    p.fine_bits = 1 + rng.below(16) as u8;
                    p.fine = [0; 3].map(|_| rng.below(1 << p.fine_bits) as u16);
                }
            }
            if parts & parts::NORMAL != 0 { p.normal = [0; 2].map(|_| v(rng, 0, 127) as i8 - 63) }
            if parts & parts::LIGHT != 0 { p.light = [0; 2].map(|_| v(rng, 1, 32) as u8) }
            if parts & parts::UV != 0 { p.uv = [0; 2].map(|_| if rng.below(300) == 0 { rng.next() as i32 } else { v(rng, 2, 5000) as i32 - 900 }) }
            if parts & parts::AIM != 0 { p.aim = if rng.below(9) == 0 { NO_AIM } else { aim(rng.below(3) as u16, v(rng, 3, 63) as u16, rng.below(64) as u16) } }
            if parts & parts::COLOR != 0 { p.color = [0; 4].map(|_| v(rng, 4, 64) as u8) }
            if parts & parts::LIT != 0 { p.lit = [0; 4].map(|_| v(rng, 5, 64) as u8) }
            if parts & parts::AUTHOR != 0 { p.author = [0; 4].map(|_| v(rng, 6, 256) as u8) }
            if parts & parts::EXTRA != 0 { p.extra = [0; 4].map(|_| v(rng, 7, 1024) as u16) }
            p
        }).collect();
        g.points.extend(set);
        g.corners.extend((0..triangles as usize * 3).map(|_| rng.below(points as u64) as u8));
        if parts & (parts::AUTHOR | parts::EXTRA) != 0 {
            g.ranges = std::array::from_fn(|k| [-(k as f32), k as f32 * 2.5 + 1.0]);
        }
    }
    // Some hold an extra value as 16-bit floats, which take more bits.
    if g.ranges[6] != [0.0; 2] && rng.below(3) == 0 {
        g.ranges[6] = halves(2, 100);
        for c in g.clusters.iter().filter(|c| c.parts & parts::EXTRA != 0) {
            let first = c.first_point as usize;
            g.points[first..first + c.points as usize].iter_mut().for_each(|p| p.extra[2] = rng.below(16284) as u16);
        }
    }
    g.slots = (0..3 + rng.below(13)).map(|i| Slot { group: i as u16 * 4000, bank: rng.below(4) as u8 }).collect();
    g.textures = (0..rng.below(4)).map(|i| Worn { texture: i as u16 * 300, mip: 3 }).collect();
    g
}
