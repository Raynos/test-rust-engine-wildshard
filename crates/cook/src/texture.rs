//! Pictures: mips for baking, and ASTC tiles for the file.

use crate::wspack::{Pack, Result, Wrap};
use glam::{Vec2, Vec4};
use rayon::prelude::*;

pub struct Mip {
    pub w: usize,
    pub h: usize,
    /// Linear, layer after layer.
    pub texels: Vec<Vec4>,
}

pub struct Picture {
    pub mips: Vec<Mip>,
    pub repeat: bool,
    pub srgb: bool,
    pub layers: usize,
}

pub struct Pictures(pub Vec<Picture>);

pub fn from_srgb(v: f32) -> f32 {
    if v <= 0.04045 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) }
}
pub fn to_srgb(v: f32) -> f32 {
    if v <= 0.003_130_8 { v * 12.92 } else { 1.055 * v.powf(1.0 / 2.4) - 0.055 }
}

impl Pictures {
    pub fn new(pack: &Pack) -> Result<Self> {
        let table: Vec<f32> = (0..256).map(|i| from_srgb(i as f32 / 255.0)).collect();
        pack.json
            .textures
            .par_iter()
            .map(|t| {
                let raw = pack.texels(t.rgba, &t.name)?;
                let one = |b: u8| if t.srgb { table[b as usize] } else { b as f32 / 255.0 };
                let texels = raw
                    .iter()
                    .map(|p| Vec4::new(one(p[0]), one(p[1]), one(p[2]), p[3] as f32 / 255.0))
                    .collect();
                let mut mips = vec![Mip { w: t.w as usize, h: t.h as usize, texels }];
                while let Some(m) = mips.last()
                    && (m.w > 1 || m.h > 1)
                {
                    mips.push(halve(m, t.layers as usize));
                }
                Ok(Picture {
                    mips,
                    repeat: t.wrap == Wrap::Repeat,
                    srgb: t.srgb,
                    layers: t.layers as usize,
                })
            })
            .collect::<Result<Vec<_>>>()
            .map(Self)
    }

    /// Colour at `uv`, averaged over about `uv_size`.
    pub fn sample(&self, texture: usize, layer: usize, uv: Vec2, uv_size: f32) -> Vec4 {
        let p = &self.0[texture];
        let texels = uv_size * p.mips[0].w.max(p.mips[0].h) as f32;
        let mip = texels.max(1.0).log2().round() as usize;
        p.bilinear(mip.min(p.mips.len() - 1), layer.min(p.layers - 1), uv)
    }
}

impl Picture {
    pub fn texel(&self, mip: usize, layer: usize, x: i64, y: i64) -> Vec4 {
        let m = &self.mips[mip];
        let wrap = |v: i64, n: usize| {
            if self.repeat {
                v.rem_euclid(n as i64) as usize
            } else {
                v.clamp(0, n as i64 - 1) as usize
            }
        };
        m.texels[(layer * m.h + wrap(y, m.h)) * m.w + wrap(x, m.w)]
    }
    pub fn bilinear(&self, mip: usize, layer: usize, uv: Vec2) -> Vec4 {
        let m = &self.mips[mip];
        let p = uv * Vec2::new(m.w as f32, m.h as f32) - 0.5;
        let (f, i) = (p - p.floor(), p.floor().as_i64vec2());
        let t = |dx, dy| self.texel(mip, layer, i.x + dx, i.y + dy);
        t(0, 0).lerp(t(1, 0), f.x).lerp(t(0, 1).lerp(t(1, 1), f.x), f.y)
    }
    pub fn average(&self) -> Vec4 {
        let last = &self.mips[self.mips.len() - 1].texels;
        last.iter().sum::<Vec4>() / last.len() as f32
    }
}

/// Half the size, colour weighted by opacity so that cut-out edges don't go dark.
fn halve(m: &Mip, layers: usize) -> Mip {
    let (w, h) = ((m.w / 2).max(1), (m.h / 2).max(1));
    let mut texels = Vec::with_capacity(w * h * layers);
    for l in 0..layers {
        for y in 0..h {
            for x in 0..w {
                let (mut c, mut a, mut n) = (Vec4::ZERO, 0.0, 0.0);
                let mut plain = Vec4::ZERO;
                // For odd sizes the last texel takes three instead of two.
                let x1 = if x + 1 == w { m.w } else { x * 2 + 2 };
                let y1 = if y + 1 == h { m.h } else { y * 2 + 2 };
                for yy in y * 2..y1 {
                    for xx in x * 2..x1 {
                        let t = m.texels[(l * m.h + yy) * m.w + xx];
                        c += t * t.w;
                        plain += t;
                        a += t.w;
                        n += 1.0;
                    }
                }
                let color = if a > 0.0 { c / a } else { plain / n };
                texels.push(color.truncate().extend(a / n));
            }
        }
    }
    Mip { w, h, texels }
}

pub fn tiles(_pictures: &Pictures, _pack: &Pack, _out: &mut format::write::ShardParts) {}
