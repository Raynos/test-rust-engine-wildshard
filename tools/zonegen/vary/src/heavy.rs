//! A zone as heavy as the heaviest real one in everything: one real zone, topped up from a second with materials,
//! shaders and lamps until it has as many as asked. What is added is listed, compiled and counted like the rest,
//! but no ground wears it, so the picture stays the first zone's. Made for the engine's tables, not for the eye.

use crate::{Fallible, Rng};
use format::write::ShardParts;
use format::{NONE, Shard};

/// How many there should be in the end.
#[derive(Clone, Copy, Debug)]
pub struct Most {
    pub materials: usize,
    pub shaders: usize,
    pub lamps: usize,
}

pub fn heavy(file: &[u8], donor: &[u8], most: Most) -> Fallible<Vec<u8>> {
    let say = |e: format::Error| format!("{e:?}");
    let (s, d) = (Shard::parse(file).map_err(say)?, Shard::parse(donor).map_err(say)?);
    let mut parts = ShardParts::of(&s).map_err(say)?;

    let groups = most.shaders.saturating_sub(s.shader_groups.len()).min(d.shader_groups.len());
    let mut function = vec![NONE; d.shader_functions.len()];
    for g in &d.shader_groups[..groups] {
        let own = g.first_function as usize..g.first_function as usize + g.function_count as usize;
        let first = parts.shader_functions.len() as u32;
        for i in own.clone() {
            function[i] = parts.shader_functions.len() as u32;
            let mut f = d.shader_functions[i];
            f.group = parts.shader_groups.len() as u32;
            parts.shader_functions.push(f);
        }
        let mut g = *g;
        let at = g.wgsl_offset as usize;
        g.first_function = first;
        g.wgsl_offset = parts.wgsl.len() as u32;
        parts.wgsl += &d.wgsl[at..at + g.wgsl_len as usize];
        parts.shader_groups.push(g);
    }

    // Only materials whose shader came along, and without the sky's, which has a list of its own.
    let skies: Vec<u32> = d.spaces.iter().map(|x| x.sky_material).collect();
    let usable: Vec<_> = (d.materials.iter().enumerate())
        .filter(|(i, m)| !skies.contains(&(*i as u32)) && (m.shader == NONE || function[m.shader as usize] != NONE))
        .map(|(_, m)| *m)
        .collect();
    if usable.is_empty() || d.lights.is_empty() {
        return Err("the second zone has no materials or no lamps to give".into());
    }
    for i in 0..most.materials.saturating_sub(parts.materials.len()) {
        let mut m = usable[i % usable.len()];
        if m.shader != NONE {
            m.shader = function[m.shader as usize];
        }
        // Pictures aren't brought along: the added materials point at the first zone's.
        for t in m.textures.iter_mut().filter(|t| **t != NONE) {
            *t = if s.textures.is_empty() { NONE } else { *t % s.textures.len() as u32 };
        }
        m.name = m.name.wrapping_add(i as u32 + 1);
        parts.materials.push(m);
    }

    let mut r = Rng(0x1a3b);
    for i in 0..most.lamps.saturating_sub(parts.lights.len()) {
        let mut l = d.lights[i % d.lights.len()];
        (l.space, l.mover, l.live) = (0, -1, -1);
        if i >= d.lights.len() {
            l.pos = [r.range(-240.0, 240.0) as f32, l.pos[1], r.range(-240.0, 240.0) as f32];
        }
        parts.lights.push(l);
    }
    parts.write().map_err(say)
}
