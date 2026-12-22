//! The 20-byte point.

use bytemuck::{Pod, Zeroable};

/// Highest value of a packed coordinate (18 bits).
pub const COORD_MAX: u32 = (1 << 18) - 1;
/// Highest point number a morph target can name (10 bits).
pub const TARGET_MAX: u32 = (1 << 10) - 1;

/// ```text
/// word 0  x: 18 bits | y low 14 bits
/// word 1  y high 4 bits | z: 18 bits | morph target: 10 bits, a point number in this page
/// word 2  baked colour r, g, b (square root of linear), glow
/// word 3  octahedral normal, 2 x i8 | sun visibility u8 | sky visibility u8
/// word 4  u, v as u16 in the cluster's UV frame
/// ```
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Pod, Zeroable)]
pub struct Point(pub [u32; 5]);

impl Point {
    pub fn new(pos: [u32; 3], target: u32) -> Self {
        let mut p = Self::default();
        p.set_pos(pos);
        p.set_target(target);
        p
    }
    pub fn pos(&self) -> [u32; 3] {
        let [a, b, ..] = self.0;
        [a & COORD_MAX, (a >> 18) | ((b & 0xf) << 14), (b >> 4) & COORD_MAX]
    }
    pub fn set_pos(&mut self, p: [u32; 3]) {
        debug_assert!(p.iter().all(|&c| c <= COORD_MAX));
        self.0[0] = (p[0] & COORD_MAX) | (p[1] << 18);
        self.0[1] = (self.0[1] & !0x3f_ffff) | ((p[1] >> 14) & 0xf) | ((p[2] & COORD_MAX) << 4);
    }
    pub fn target(&self) -> u32 {
        self.0[1] >> 22
    }
    pub fn set_target(&mut self, t: u32) {
        debug_assert!(t <= TARGET_MAX);
        self.0[1] = (self.0[1] & 0x3f_ffff) | (t << 22);
    }
    /// Everything but the morph target: what must match where two levels meet.
    pub fn look(&self) -> [u32; 5] {
        let mut w = self.0;
        w[1] &= 0x3f_ffff;
        w
    }
    /// r, g, b, glow.
    pub fn color(&self) -> [u8; 4] {
        self.0[2].to_le_bytes()
    }
    pub fn set_color(&mut self, c: [u8; 4]) {
        self.0[2] = u32::from_le_bytes(c);
    }
    pub fn normal(&self) -> [i8; 2] {
        let b = self.0[3].to_le_bytes();
        [b[0] as i8, b[1] as i8]
    }
    pub fn set_normal(&mut self, n: [i8; 2]) {
        self.0[3] = (self.0[3] & 0xffff_0000) | u32::from_le_bytes([n[0] as u8, n[1] as u8, 0, 0]);
    }
    /// Sun visibility, sky visibility.
    pub fn light(&self) -> [u8; 2] {
        let b = self.0[3].to_le_bytes();
        [b[2], b[3]]
    }
    pub fn set_light(&mut self, l: [u8; 2]) {
        self.0[3] = (self.0[3] & 0xffff) | u32::from_le_bytes([0, 0, l[0], l[1]]);
    }
    pub fn uv(&self) -> [u16; 2] {
        [self.0[4] as u16, (self.0[4] >> 16) as u16]
    }
    pub fn set_uv(&mut self, uv: [u16; 2]) {
        self.0[4] = uv[0] as u32 | ((uv[1] as u32) << 16);
    }
}

/// Position at morph weight `w`, in grid steps. Written this way round so that a point
/// that doesn't move gives the same number at every weight. Shaders must match it.
pub fn morph(own: [u32; 3], target: [u32; 3], w: f32) -> [f32; 3] {
    let m = 1.0 - w;
    [0, 1, 2].map(|i| own[i] as f32 + (target[i] as f32 - own[i] as f32) * m)
}

/// Linear 0..1 to the stored square-root byte.
pub fn encode_channel(linear: f32) -> u8 {
    (linear.clamp(0.0, 1.0).sqrt() * 255.0 + 0.5) as u8
}
pub fn decode_channel(byte: u8) -> f32 {
    let v = byte as f32 / 255.0;
    v * v
}
/// Glow strength: emission = colour * `decode_glow(glow)`, 0 to 16.
pub fn encode_glow(strength: f32) -> u8 {
    ((strength.clamp(0.0, 16.0) / 16.0).sqrt() * 255.0 + 0.5) as u8
}
pub fn decode_glow(byte: u8) -> f32 {
    let v = byte as f32 / 255.0;
    v * v * 16.0
}

pub fn encode_normal(n: [f32; 3]) -> [i8; 2] {
    let s = n[0].abs() + n[1].abs() + n[2].abs();
    if s.is_nan() || s < 1e-12 {
        return [0, 0];
    }
    let (mut x, mut y) = (n[0] / s, n[1] / s);
    if n[2] < 0.0 {
        (x, y) = (
            (1.0 - y.abs()) * if x >= 0.0 { 1.0 } else { -1.0 },
            (1.0 - x.abs()) * if y >= 0.0 { 1.0 } else { -1.0 },
        );
    }
    [(x * 127.0).round() as i8, (y * 127.0).round() as i8]
}
pub fn decode_normal(e: [i8; 2]) -> [f32; 3] {
    let (x, y) = (e[0].max(-127) as f32 / 127.0, e[1].max(-127) as f32 / 127.0);
    let z = 1.0 - x.abs() - y.abs();
    let t = (-z).max(0.0);
    let (x, y) = (x - t * x.signum(), y - t * y.signum());
    let l = (x * x + y * y + z * z).sqrt().max(1e-12);
    [x / l, y / l, z / l]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn packs_and_unpacks() {
        let mut p = Point::new([COORD_MAX, 0x2_a5f3, 1], 1023);
        p.set_color([1, 2, 3, 4]);
        p.set_normal([-127, 5]);
        p.set_light([9, 200]);
        p.set_uv([65535, 7]);
        p.set_pos([12, COORD_MAX, 0x3_0001]);
        assert_eq!(p.pos(), [12, COORD_MAX, 0x3_0001]);
        assert_eq!(p.target(), 1023);
        p.set_target(3);
        assert_eq!((p.pos(), p.target()), ([12, COORD_MAX, 0x3_0001], 3));
        assert_eq!((p.color(), p.normal()), ([1, 2, 3, 4], [-127, 5]));
        assert_eq!((p.light(), p.uv()), ([9, 200], [65535, 7]));
    }

    #[test]
    fn normals_survive() {
        for i in 0..2000 {
            let a = i as f32 * 0.7;
            let y = (i as f32 / 1000.0) - 1.0;
            let r = (1.0 - y * y).max(0.0).sqrt();
            let n = [r * a.cos(), y, r * a.sin()];
            let d = decode_normal(encode_normal(n));
            assert!(d[0] * n[0] + d[1] * n[1] + d[2] * n[2] > 0.9995, "{n:?} {d:?}");
        }
    }
}
