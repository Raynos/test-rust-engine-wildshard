//! Which of a zone's picture tiles are read at all, where only a few of its own shaders are made.
//! Not in `needs.rs`: what is written there goes into the tables' fingerprint, and this changes no table.

use crate::needs::Shaders;
use crate::zone::Facts;

/// Texels of a tile without its edges, as in `zone.rs`.
const TILE_SIDE: u32 = 120;

impl Shaders {
    /// Which of the zone's tiles something reads that is drawn with these shaders: 1 for skies, 2 for what a zone's own shader
    /// draws (`stream::brain::OWN`), 4 for looks that keep their picture far away, 8 for the picture of the ground, 16 for what
    /// plants wait for. 0: loaded for nobody.
    pub fn tiles_read(self, f: &Facts) -> Vec<u8> {
        let mut read = vec![0u8; f.head.tiles as usize];
        let mut mark = |material: usize, why: u8| {
            let Some(m) = f.materials.get(material) else { return };
            for t in m.textures.iter().filter_map(|&t| f.textures.get(t as usize)) {
                for &[first, wide, _, size] in f.mips.iter().skip(t[0] as usize).take(t[1] as usize) {
                    let high = (size >> 16).div_ceil(TILE_SIDE).max(1);
                    for at in first..first + wide * high {
                        if let Some(r) = read.get_mut(at as usize) {
                            *r |= why;
                        }
                    }
                }
            }
        };
        for (m, look) in f.looks.iter().enumerate() {
            if (look.job as usize) < f.jobs.len() && self.has(f, look.job as usize) && !self.passes_by(f, m) {
                mark(m, stream::brain::OWN);
            }
        }
        f.spaces.iter().for_each(|s| mark(s.sky_material as usize, 1));
        f.keeps.iter().for_each(|&m| mark(m as usize, 4));
        // Plants of a field wait for these, whoever draws them.
        for &[_, block] in &f.field_blocks {
            if let Some(r) = read.get_mut(block as usize) {
                *r |= 16;
            }
        }
        for (first, n) in f.head.picture.iter().zip([4, 1, 1]) {
            (0..n).filter_map(|i| first.checked_add(i)).for_each(|at| {
                if let Some(r) = read.get_mut(at as usize) {
                    *r |= 8;
                }
            });
        }
        read
    }
}
