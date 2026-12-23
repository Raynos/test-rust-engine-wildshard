//! Which materials are puffs: smoke, flames and mist whose squares are folded to a line, or to next to nothing, until
//! their shader opens them.
//!
//! Everywhere else a triangle without area can go, since nobody sees it. A puff has nothing but such triangles. They
//! stay as the author made them for as long as a shader may run, and none of them is cut or joined.

use crate::scene::Source;
use crate::wspack::{Alpha, Pack};
use std::collections::BTreeSet;

/// A triangle is closed if its area is under this share of the square its shader could open: 2 cm for 2 m.
const CLOSED: f32 = 1e-4;

/// For each material whether all its shapes are closed at rest and its shader moves their points.
pub fn puffs(pack: &Pack, sources: &[Source]) -> Vec<bool> {
    let puff = |(at, m): (usize, &crate::wspack::Material)| {
        let Some(own) = &m.surface else { return false };
        let reach = pack.json.shaders[own.shader].max_offset;
        if reach <= 0.0 || !matches!(m.alpha, Alpha::Blend | Alpha::Add) {
            return false;
        }
        let meshes: BTreeSet<usize> = pack.json.instances.iter().filter(|i| i.material == at).map(|i| i.mesh).collect();
        let mut tris = meshes.iter().flat_map(|&s| sources[s].tris.iter().map(move |t| area(&sources[s], t))).peekable();
        tris.peek().is_some() && tris.all(|a| a <= reach * reach * CLOSED)
    };
    pack.json.materials.iter().enumerate().map(puff).collect()
}

fn area(s: &Source, t: &[u32; 3]) -> f32 {
    let [a, b, c] = t.map(|v| s.pos[v as usize]);
    (b - a).cross(c - a).length() / 2.0
}
