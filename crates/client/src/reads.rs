//! Which of a zone's picture tiles are read at all, where only a few of its own shaders are made.
//! Not in `needs.rs`: what is written there goes into the tables' fingerprint, and this changes no table.

use crate::needs::Shaders;
use crate::zone::{FAR, Facts, Wears, wear};
use gpu::rows::PlacedRow;
use gpu::wgsl::{Alpha, Variant};

/// Texels of a tile without its edges, as in `zone.rs`.
const TILE_SIDE: u32 = 120;
/// A sky's step with more texels than that on its longer side is only for whoever is under it. Smaller ones may be no sky at all: a
/// zone's haze reads its pictures from the sky's row, from however far off, and one of them has 272.
const SKY_SHARP: u32 = 1024;

/// Has it spaces whose sky is the first one's shader, as the sea has? In there one sees all of it, and else nowhere anything.
pub fn seas(f: &Facts) -> bool {
    f.skies.iter().skip(1).any(|&j| j != format::NONE && Some(&j) == f.skies.first())
}

/// How much of its own sky a zone still paints: the rest is the world's, and its pictures are loaded for nobody.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OwnSky {
    None,
    /// Its haze reads small pictures from the sky's row, and what is seen in the sea needs no sharp ones.
    Small,
    All,
}

impl OwnSky {
    pub fn of(f: &Facts, below: bool) -> OwnSky {
        let hazes = f.hazes();
        match (below, hazes || seas(f)) {
            (true, _) => OwnSky::All,
            (_, true) => OwnSky::Small,
            _ => OwnSky::None,
        }
    }

    /// Is this step of one of its pictures loaded? `most` is the longest side of the whole picture.
    fn takes(self, seas: bool, most: u32, side: u32) -> bool {
        match self {
            OwnSky::All => true,
            OwnSky::Small => side <= SKY_SHARP && (seas || most <= SKY_SHARP),
            OwnSky::None => false,
        }
    }
}

impl Shaders {
    /// The materials that a shader of the zone's own draws.
    fn draws(self, f: &Facts) -> impl Iterator<Item = usize> {
        let made = move |&m: &usize| {
            let job = f.looks[m].job as usize;
            job < f.jobs.len() && self.has(f, job) && !self.passes_by(f, m)
        };
        (0..f.looks.len()).filter(made)
    }

    /// The same as bits. Only groups that wear one of them need their near pages.
    pub fn wears_own(self, f: &Facts) -> Wears {
        let mut own = Wears::default();
        self.draws(f).for_each(|m| wear(&mut own, m));
        own
    }

    /// Those of them that one sees through: smoke, spray, cones of light. Painted from afar they would be slabs, so on lean computers they keep
    /// their own look as far as anywhere else: `Brain::keeps_look`. A material past the bits of `Wears` isn't told.
    pub fn wears_through(self, f: &Facts) -> Wears {
        self.those(f, |_, alpha| matches!(alpha, Alpha::Blend | Alpha::Add))
    }

    /// Those that are solid, have one side and nothing that says from afar how they look: a train may wear one, see `Head::glows`.
    pub fn wears_solid(self, f: &Facts) -> Wears {
        let says = PlacedRow::KEEPS[0] | PlacedRow::KEEPS[1] | PlacedRow::ENDS;
        self.those(f, |look, alpha| alpha == Alpha::Solid && !Variant::from_bits(look.variant as u8).double_sided && look.bits & says == 0)
    }

    fn those(self, f: &Facts, is: impl Fn(&crate::zone::Look, Alpha) -> bool) -> Wears {
        let mut own = Wears::default();
        let is = |&m: &usize| is(&f.looks[m], Variant::from_bits(f.jobs[f.looks[m].job as usize].kind as u8).alpha);
        self.draws(f).filter(is).filter(|m| m / 32 < Wears::default().len()).for_each(|m| wear(&mut own, m));
        own
    }

    /// Which of the zone's tiles something reads that is drawn with these shaders: 1 for skies, 2 for what a zone's own shader
    /// draws no further off than those shaders are seen, 4 for looks that keep their picture far away, 8 for the picture of the
    /// ground, 16 for what plants wait for, 32 for what is read at any distance or by who knows whom: what is cut out has the holes
    /// of its picture everywhere, and in the sun's picture too. 64 beside the 1: a sky so sharp that one has to be under it.
    /// 128 beside the 32: what is written on signs, which have one side and nothing that says it from afar. 0: loaded for nobody.
    pub fn tiles_read(self, f: &Facts, sky: OwnSky) -> Vec<u8> {
        let mut read = vec![0u8; f.head.tiles as usize];
        let mut mark = |material: usize, why: u8| {
            let Some(m) = f.materials.get(material) else { return };
            for t in m.textures.iter().filter_map(|&t| f.textures.get(t as usize)) {
                for &[first, wide, _, size] in f.mips.iter().skip(t[0] as usize).take((t[1] & 0xffff) as usize) {
                    let high = (size >> 16).div_ceil(TILE_SIDE).max(1);
                    for at in first..first + wide * high {
                        if let Some(r) = read.get_mut(at as usize) {
                            *r |= why;
                        }
                    }
                }
            }
        };
        let cut_out = |&m: &usize| Variant::from_bits(f.jobs[f.looks[m].job as usize].kind as u8).alpha == Alpha::Mask;
        // A sky's material stands in the table like any other, with a look and a shader, but no triangle wears it.
        let worn = |&m: &usize| !f.spaces.iter().zip(&f.skies).any(|(s, &job)| job != format::NONE && s.sky_material as usize == m);
        self.draws(f).filter(worn).for_each(|m| mark(m, 2));
        self.draws(f).filter(worn).filter(cut_out).for_each(|m| mark(m, 32));
        let sign = |&m: &usize| !Variant::from_bits(f.looks[m].variant as u8).double_sided && f.looks[m].bits & (PlacedRow::KEEPS[0] | PlacedRow::KEEPS[1] | PlacedRow::ENDS) == 0;
        self.draws(f).filter(worn).filter(cut_out).filter(sign).for_each(|m| mark(m, 128));
        // Where that look isn't made, all of it wears the painted one from afar too: `Zone::show_far`.
        if f.jobs
            .iter()
            .enumerate()
            .any(|(i, job)| job.kind & FAR != 0 && self.has(f, i))
        {
            // `keeps` has one material for each such look. All that share it wear their own pictures in it.
            f.keeps.iter().for_each(|&m| mark(m as usize, 4));
            let far = |m: &usize| f.looks[*m].bits & (PlacedRow::KEEPS[0] | PlacedRow::KEEPS[1]) != 0;
            (0..f.looks.len()).filter(far).for_each(|m| mark(m, 4));
        }
        let mut unseen = Vec::new();
        for m in f.spaces.iter().filter_map(|s| f.materials.get(s.sky_material as usize)) {
            for t in m.textures.iter().filter_map(|&t| f.textures.get(t as usize)) {
                for &[first, wide, _, size] in f.mips.iter().skip(t[0] as usize).take((t[1] & 0xffff) as usize) {
                    let (across, high) = (size & 0xffff, size >> 16);
                    let tiles = first as usize..(first + wide * high.div_ceil(TILE_SIDE).max(1)) as usize;
                    let Some(r) = read.get_mut(tiles.clone()) else { continue };
                    let why = if !sky.takes(seas(f), (t[3] & 0xffff).max(t[3] >> 16), across.max(high)) {
                        unseen.push(tiles);
                        0
                    } else if across.max(high) > SKY_SHARP {
                        1 | 64
                    } else {
                        1
                    };
                    r.iter_mut().for_each(|r| *r |= why);
                }
            }
        }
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
        if self == Shaders::All {
            // Here nothing is left out, only told apart: what no shader above reads is loaded as if this list weren't there.
            // But of a sky that nobody sees it is known.
            let mut nobody = vec![false; read.len()];
            unseen.into_iter().for_each(|tiles| nobody[tiles].fill(true));
            read.iter_mut().zip(nobody).filter(|(r, nobody)| **r == 0 && !nobody).for_each(|(r, _)| *r = 32);
        }
        read
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::zone::{Head, Job, Look, SKY};
    use format::NONE;
    use gpu::rows::MaterialRow;

    /// Ten zones had 530 to 1,278 tiles in the pool of a phone for looks from afar, and low graphics make none of those.
    #[test]
    fn tiles_of_a_look_from_afar_come_only_where_that_look_is_made() {
        // A cliff that keeps its picture far away, a leaf that is cut out, and a sky: a picture of one tile each. The cliff
        // has its near shader and the one from afar.
        let wears = |texture: u32| {
            let mut textures = [NONE; 16];
            textures[0] = texture;
            MaterialRow {
                params: [[0.0; 4]; 8],
                textures,
            }
        };
        let look = |job, variant| Look { job, variant, bits: 0 };
        let leaf = Variant { double_sided: true, ..Variant::from_bits(1) }.bits().into();
        let mut f = Facts {
            head: Head {
                tiles: 3,
                picture: [NONE; 3],
                ..Default::default()
            },
            materials: [0, 1, 2].map(wears).to_vec(),
            looks: vec![look(0, 0), look(1, leaf), look(0, 0)],
            skies: vec![2],
            jobs: [0, 1, SKY, FAR]
                .map(|kind| Job {
                    kind,
                    ..Default::default()
                })
                .to_vec(),
            keeps: vec![0],
            textures: [0, 1, 2].map(|mip| [mip, 1, 0, 0]).to_vec(),
            mips: [0, 1, 2].map(|tile| [tile, 1, 0, 120 | 120 << 16]).to_vec(),
            spaces: vec![format::Space {
                sky_material: 2,
                ..Default::default()
            }],
            ..Default::default()
        };
        assert_eq!(
            Shaders::Few.tiles_read(&f, OwnSky::All),
            [0, 2 | 32, 1],
            "low graphics paint the cliff at any distance"
        );
        // With one side it's a sign, which nothing else can say from afar.
        f.looks[1].variant = 1;
        assert_eq!(Shaders::Few.tiles_read(&f, OwnSky::All), [0, 2 | 32 | 128, 1]);
        f.looks[1].bits = PlacedRow::ENDS;
        assert_eq!(Shaders::Few.tiles_read(&f, OwnSky::All), [0, 2 | 32, 1]);
        f.looks[1] = look(1, leaf);
        let of = |painted: u32| Shaders::of(true, painted).tiles_read(&f, OwnSky::All)[0];
        assert_eq!(
            [0, 1, 2, 3, 4].map(of),
            [2 | 4, 0, 0, 0, 0],
            "with all shaders it has its picture near and far"
        );
        assert_eq!(
            Shaders::of(false, 0).tiles_read(&f, OwnSky::All)[0],
            0,
            "a card that was lost over them gets none"
        );
        // Whoever never paints the cliff wants its picture close by, and still not from afar.
        f.never_painted = vec![0];
        assert_eq!(Shaders::Few.tiles_read(&f, OwnSky::All), [2, 2 | 32, 1]);
        // Another cliff that shares the look from afar wears its own picture there.
        f.looks[1] = Look { job: 0, variant: 0, bits: PlacedRow::KEEPS[0] };
        assert_eq!(Shaders::All.tiles_read(&f, OwnSky::All), [2 | 4, 2 | 4, 1]);
        // Of a sky that the world's stands for nothing is loaded, not even as what nobody knows. A haze still reads its small
        // pictures, and in the sea one sees all of it, but nothing sharp.
        for s in [Shaders::All, Shaders::Few] {
            assert_eq!(s.tiles_read(&f, OwnSky::None)[2], 0);
            assert_eq!(s.tiles_read(&f, OwnSky::Small)[2], 1);
        }
        let size = |f: &mut Facts, whole: u32, step: u32| {
            f.textures[2][3] = whole | whole << 16;
            f.mips[2][3] = step | step << 16;
            f.head.tiles = 2 + step.div_ceil(TILE_SIDE);
        };
        size(&mut f, 4096, 1024);
        assert_eq!(Shaders::All.tiles_read(&f, OwnSky::Small)[2], 0, "a picture of the sky is no haze's");
        f.skies = vec![2, 2];
        assert_eq!(Shaders::All.tiles_read(&f, OwnSky::Small)[2], 1, "the sea shows it");
        assert_eq!([OwnSky::of(&f, false), OwnSky::of(&f, true)], [OwnSky::Small, OwnSky::All]);
        size(&mut f, 4096, 2048);
        assert_eq!(Shaders::All.tiles_read(&f, OwnSky::Small)[2], 0);
        assert_eq!(Shaders::All.tiles_read(&f, OwnSky::All)[2], 1 | 64);
        f.skies = vec![2];
        assert_eq!(OwnSky::of(&f, false), OwnSky::None);
        size(&mut f, 120, 120);
        // With all shaders the leaf's holes are read at any distance, and so is what nobody is known to read.
        f.looks[1] = look(NONE, 0);
        assert_eq!(Shaders::All.tiles_read(&f, OwnSky::All), [2 | 4, 32, 1]);
    }
}
