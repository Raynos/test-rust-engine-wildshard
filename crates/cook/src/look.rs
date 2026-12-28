//! What a surface looks like from far away: one colour for each point, worked out from
//! its material, its textures and its shader.

use crate::evaluate::{Evaluator, FAR, NEAR, OF_LOOKS, SpotOut};
use crate::texture::Pictures;
use crate::wspack::{Pack, Result};
use rayon::prelude::*;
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
    /// Metres of surface this point stands for.
    pub size: f32,
    /// Where the copy it belongs to stands.
    pub origin: Vec3,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Look {
    pub color: [f32; 3],
    pub glow: f32,
}

pub struct Looks<'a> {
    pub pack: &'a Pack,
    pub pictures: &'a Pictures,
    shaders: Option<Evaluator>,
    /// Materials whose shaders return finished light.
    unlit: Vec<bool>,
    /// Those that do so wherever they were asked, so that the engine adds no light of its own.
    finished: Vec<bool>,
    /// By shader: which of `INPUTS` it reads. Asked for every corner, and the text of a city's shaders is long.
    reads: Vec<[bool; INPUTS.len()]>,
}
/// What `shader_reads` can be asked for.
const INPUTS: [&str; 7] = ["uv", "ddx_uv", "ddy_uv", "col", "extra", "sun", "sky"];

/// Whether this text touches the input `name`.
fn text_reads(text: &str, name: &str) -> bool {
    text.match_indices(&format!(".{name}")).any(|(at, m)| {
        let after = text.as_bytes().get(at + m.len());
        !after.is_some_and(|c| c.is_ascii_alphanumeric() || *c == b'_')
    })
}

impl<'a> Looks<'a> {
    pub fn new(pack: &'a Pack, pictures: &'a Pictures) -> Result<Self> {
        let shaders = Evaluator::new(pack, pictures)?;
        let mut unlit = vec![false; pack.json.materials.len()];
        let mut finished = unlit.clone();
        if let Some(e) = &shaders {
            // Whether a shader finishes its own light is asked of the shader itself, on
            // a few spots that have nothing special about them.
            let mut spots = Vec::new();
            for (m, _) in pack.json.materials.iter().enumerate().filter(|m| m.1.surface.is_some()) {
                for k in 0..16 {
                    let a = k as f32 * 2.4;
                    let normal = Vec3::new(a.cos(), k as f32 / 8.0 - 1.0, a.sin()).normalize();
                    spots.push((m as u32, Spot {
                        pos: normal * (3.0 + k as f32 * 7.0),
                        normal,
                        uv: Vec2::new(k as f32 * 0.31, k as f32 * 0.17).fract(),
                        uv_size: 0.05,
                        color: Vec4::splat(0.5).with_w(1.0),
                        extra: Vec4::splat(0.5),
                        light: [1.0, 1.0],
                        space: 0,
                        size: 1.0,
                        origin: Vec3::ZERO,
                    }));
                }
            }
            let mut sums = vec![0.0; unlit.len()];
            for ((m, _), r) in spots.iter().zip(e.run(pack, &spots, FAR)?) {
                sums[*m as usize] += r.lit / 16.0;
            }
            finished = sums.iter().map(|l| *l > 0.999).collect();
            unlit = sums.into_iter().map(|l| l > 0.5).collect();
        }
        if let Some((m, _)) = pack.json.materials.iter().zip(&finished).find(|(m, f)| m.own_light == Some(true) && !**f) {
            return Err(format!("material '{}' has its own light, and its shader doesn't return finished light", m.name));
        }
        let reads = pack.json.shaders.iter().map(|s| INPUTS.map(|n| text_reads(&s.wgsl, n))).collect();
        Ok(Self { pack, pictures, shaders, unlit, finished, reads })
    }
    /// What runs the zone's shaders, if it has any.
    pub fn shaders(&self) -> Option<&Evaluator> {
        self.shaders.as_ref()
    }
    pub fn is_unlit(&self, material: usize) -> bool {
        self.unlit[material]
    }
    /// How its shader wants the painted look finished: `format::far::FINISH`. 0 if it says nothing.
    pub fn finish(&self, material: usize) -> u32 {
        let shader = self.pack.json.materials[material].surface.as_ref().map(|s| &self.pack.json.shaders[s.shader]);
        shader.and_then(|s| format::far::matt_of(&s.wgsl, &s.name)).unwrap_or(0)
    }
    /// Looks of many spots, each with its material.
    pub fn many(&self, list: &[(u32, Spot)]) -> Result<Vec<Look>> {
        Ok(self.with_near(list, |_| false)?.0)
    }
    /// How spots look from close by, where a shader still shows all it has.
    pub fn from_near(&self, list: &[(u32, Spot)]) -> Result<Vec<Look>> {
        self.seen_from(list, NEAR)
    }
    /// And from as far off as `many` has them, but with lines as thin as a spot is.
    pub fn from_afar(&self, list: &[(u32, Spot)]) -> Result<Vec<Look>> {
        self.seen_from(list, FAR)
    }
    pub(crate) fn seen_from(&self, list: &[(u32, Spot)], dist: f32) -> Result<Vec<Look>> {
        let Some(e) = &self.shaders else { return self.many(list) };
        let seen = e.run_as(self.pack, list, dist, OF_LOOKS)?;
        Ok(seen.iter().zip(list).map(|(r, s)| r.look(self.unlit[s.0 as usize])).collect())
    }
    /// Whether a shader of the zone's own says how this material looks.
    pub fn has_shader(&self, material: u32) -> bool {
        self.pack.json.materials[material as usize].surface.is_some()
    }
    /// The same, and for the materials that `near` names how much more they show from near: `SpotOut::more_near`.
    pub fn with_near(&self, list: &[(u32, Spot)], near: impl Fn(u32) -> bool) -> Result<(Vec<Look>, Vec<[i8; 3]>)> {
        let mut more = vec![[0; 3]; list.len()];
        let mut out: Vec<Look> =
            list.par_iter().map(|(m, s)| self.standard(*m as usize, s)).collect();
        if let Some(e) = &self.shaders {
            let has = |m: u32| self.pack.json.materials[m as usize].surface.is_some();
            let ids: Vec<usize> = (0..list.len()).filter(|&i| has(list[i].0)).collect();
            let spots: Vec<_> = ids.iter().map(|&i| list[i]).collect();
            let far = e.run(self.pack, &spots, FAR)?;
            let (at, spots): (Vec<usize>, Vec<_>) = spots.into_iter().enumerate().filter(|s| near(s.1.0)).unzip();
            for (k, r) in at.into_iter().zip(e.run(self.pack, &spots, NEAR)?) {
                more[ids[k]] = r.more_near(&far[k]);
            }
            for (i, r) in ids.into_iter().zip(far) {
                out[i] = SpotOut::look(&r, self.unlit[list[i].0 as usize]);
            }
        }
        Ok((out, more))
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
    /// Whether a point's look goes by the sun and sky that reach it.
    pub fn reads_light(&self, material: usize) -> bool {
        self.shader_reads(material, &["sun", "sky"])
    }
    /// Whether the sun and the sky stored at the points show on it. A shader that finishes its own light gets none
    /// from the engine, so what it doesn't read itself nobody sees.
    pub fn shows(&self, material: usize) -> [bool; 2] {
        ["sun", "sky"].map(|n| !self.finished[material] || self.shader_reads(material, &[n]))
    }
    /// Whether the material's shader, or anything in its module, touches one of these
    /// inputs. Input names are fixed by the contract, so looking for `.name` is enough: a
    /// field of the same name elsewhere only costs some bytes.
    fn shader_reads(&self, material: usize, names: &[&str]) -> bool {
        let Some(s) = &self.pack.json.materials[material].surface else {
            return false;
        };
        INPUTS.iter().zip(self.reads[s.shader]).any(|(n, reads)| reads && names.contains(n))
    }
    fn standard(&self, material: usize, s: &Spot) -> Look {
        let m = &self.pack.json.materials[material];
        let Some(k) = &m.standard else {
            return Look::default();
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

/// A point holds one colour and how strongly it glows: `colour * light + colour * glow`. That
/// is as bright as paint and glow are, in any light, and in full light the hue is right too.
pub fn split_glow(paint: Vec3, glow: Vec3) -> Look {
    let bright = |c: Vec3| c.dot(Vec3::new(0.2126, 0.7152, 0.0722));
    let (p, g) = (bright(paint), bright(glow));
    if g <= 0.0005 {
        return Look { color: paint.to_array(), glow: 0.0 };
    }
    // What glows without any paint still needs a colour to glow in.
    let strength = (g / p.max(1e-6)).min(MOST_GLOW);
    Look { color: ((paint + glow) / (1.0 + strength)).to_array(), glow: strength }
}
/// The strongest glow a point can hold.
const MOST_GLOW: f32 = 16.0;

#[cfg(test)]
mod tests {
    use super::*;

    /// A leaf that lets light through once came out ten times too bright.
    #[test]
    fn baked_is_never_brighter_than_live() {
        let shades = [0.0, 0.01, 0.1, 0.4, 1.0];
        for (p, g) in shades.iter().flat_map(|p| shades.map(|g| (*p, g))) {
            let (paint, glow) = (Vec3::new(p, p * 0.5, 0.0), Vec3::new(g * 0.3, g, 0.0));
            let look = split_glow(paint, glow);
            let bright = |c: Vec3| c.dot(Vec3::new(0.2126, 0.7152, 0.0722));
            for light in [0.0, 0.3, 1.0] {
                let live = bright(paint * light + glow);
                let baked = bright(Vec3::from(look.color) * (light + look.glow));
                // Nearly black paint with a strong glow is held as a little paint.
                assert!((baked - live).abs() <= live * 0.06 + 0.001, "{p} {g} {light}: {baked} for {live}");
            }
        }
    }
}
