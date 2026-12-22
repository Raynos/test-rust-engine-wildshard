//! What a surface looks like from far away: one colour for each point, worked out from
//! its material, its textures and its shader.

use crate::texture::Pictures;
use crate::wspack::Pack;
use glam::{Vec2, Vec3, Vec4};

/// A place on a surface.
#[derive(Clone, Copy, Debug)]
pub struct Spot {
    pub pos: Vec3,
    pub normal: Vec3,
    pub uv: Vec2,
    /// How much UV this point stands for.
    pub uv_size: f32,
    /// Author's colour times tint.
    pub color: Vec4,
    pub extra: Vec4,
    /// Sun and sky visibility.
    pub light: [f32; 2],
    pub space: usize,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Look {
    pub color: [f32; 3],
    pub glow: f32,
}

pub struct Looks<'a> {
    pub pack: &'a Pack,
    pub pictures: &'a Pictures,
}

impl<'a> Looks<'a> {
    pub fn new(pack: &'a Pack, pictures: &'a Pictures) -> Self {
        Self { pack, pictures }
    }
    pub fn is_unlit(&self, _material: usize) -> bool {
        false
    }
    pub fn needs_uv(&self, material: usize) -> bool {
        let m = &self.pack.json.materials[material];
        self.shader_reads(material, &["uv", "ddx_uv", "ddy_uv"])
            || m.standard.as_ref().is_some_and(|s| s.map.is_some() || s.normal.is_some())
    }
    /// Whether its shader reads the author's colour or extra values.
    pub fn needs_near(&self, material: usize) -> bool {
        self.shader_reads(material, &["col", "extra"])
    }
    /// Whether the material's shader, or anything in its module, touches one of these
    /// inputs. Input names are fixed by the contract, so looking for `.name` is enough: a
    /// field of the same name elsewhere only costs some bytes.
    fn shader_reads(&self, material: usize, names: &[&str]) -> bool {
        let Some(s) = &self.pack.json.materials[material].surface else {
            return false;
        };
        let text = &self.pack.json.shaders[s.shader].wgsl;
        names.iter().any(|n| {
            text.match_indices(&format!(".{n}")).any(|(at, m)| {
                let after = text.as_bytes().get(at + m.len());
                !after.is_some_and(|c| c.is_ascii_alphanumeric() || *c == b'_')
            })
        })
    }
    pub fn at(&self, material: usize, s: &Spot) -> Look {
        let m = &self.pack.json.materials[material];
        let Some(k) = &m.standard else {
            return split_glow(s.color.truncate().clamp(Vec3::ZERO, Vec3::ONE), Vec3::ZERO);
        };
        let mut c = Vec3::from(k.color);
        if k.vertex_color {
            c *= s.color.truncate();
        }
        if let Some(t) = k.map {
            c *= self.pictures.sample(t, 0, s.uv, s.uv_size).truncate();
        }
        split_glow(c, Vec3::from(k.emissive))
    }
}

/// A point holds one colour and how strongly it glows. Where glow and paint differ, the
/// stronger one sets the colour.
pub fn split_glow(paint: Vec3, glow: Vec3) -> Look {
    let (p, g) = (paint.max_element(), glow.max_element());
    if g <= 0.001 {
        return Look { color: paint.to_array(), glow: 0.0 };
    }
    if g < p * 0.25 {
        return Look { color: paint.to_array(), glow: g / p };
    }
    Look { color: (glow / g).to_array(), glow: g }
}
