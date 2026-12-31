//! The fixed-size records the shaders read, and how big each pool is.
//! `wgsl/world.wgsl` has the same records; a test checks that the sizes agree.

use bytemuck::{Pod, Zeroable};
use format::{NearPoint, PageHeader, page_kind};
use glam::{Mat4, Quat, Vec3, Vec4};

use crate::beams::Beams;
use crate::eye::Eye;
use crate::sun::STRIPS;

/// Metres from one cell's centre to the next.
pub const CELL_METRES: f32 = format::GROUND_CELL;
pub const PAGE_BYTES: u32 = 16_384;
/// So many pages are 128 MiB, the most that every card binds at once. Where they are more than the card binds, they lie
/// in two buffers: `wgsl::in_two`.
pub const PAGES_A_PIECE: u32 = 8_192;
/// So many pages of a computer's are there from the start, 746 MB. It gets the rest when somebody needs it: `late.rs`.
pub const PAGES_AT_FIRST: u32 = 45_504;
/// And so many tiles of pictures, 168 MB.
pub const TILES_AT_FIRST: u32 = 10_240;
/// Tiles are 128 x 128 ASTC 4x4, eight to a layer of the pool texture.
pub const TILE_BYTES: u32 = 16_384;
pub const TILES_PER_LAYER: u32 = 8;
/// So many more tiles of numbers get room at once, 4 MiB.
pub const NUMBERS_STEP: u32 = 256;
/// Marks an unused texture, tile or extra-data reference.
pub const NONE: u32 = u32::MAX;
/// The number of triangles that a lean computer's streamer steers for, whatever the list holds: `PoolSizes::told_lean` reckons in it. And all
/// that its list has room for, people included. With 2.2 million the first zone rested at a third of its land's detail and half of its copies', with these at .60 and .85, as many as
/// a computer that isn't lean draws there. The driver keeps room for the corners of the fullest picture there
/// ever was, so this is the end for each, from the title's first one on.
pub const LEAN_WORLD: u32 = 600_000;
pub const LEAN_ALL: u32 = 2_700_000;
/// Of the list, what plants of fields may take: with more, fewer of them stand far out, and those are wider. The first is for a view whose
/// land, houses and trees leave so much, the second is theirs in any: `PoolSizes::for_plants`.
pub const LEAN_PLANTS: [f32; 2] = [0.3, 0.18];
/// So much of the list is filled: a little less than this, for detail comes to rest just below its goal.
pub const LEAN_FILLS: f32 = 0.95;
/// Of what plants leave, what the land alone may take where not all fits: the rest is for trees and things, whatever the land would like. Copies
/// fill the list then, so there detail goes by the land. In the first zone it took all but 12,288 triangles, and the high wood stood there as bare
/// poles. Where trees and things take less than their share, the land has the rest too.
pub const LEAN_LAND: f32 = 0.33;
/// The pages of such a computer, 456 MB packed, and its tiles, 117 MB. With 24,000 pages, 66 MB less, zones' own look ended 40 m off in the city's
/// market once nothing in view was missing. A smaller one has as many pages, or the city would stay coarse there:
/// with 6,000 it rested at an eighth of its detail. With 9,760 the first zone's distances shrank to .6, and its land had no room to get finer. With 18,080, 97 MB
/// less, the city left 706 things out while zones' own look was to reach 125 m. It has fewer tiles, 84 MB.
pub const LEAN_PAGES: [u32; 2] = [28_000, 28_000];
pub const LEAN_TILES: [u32; 2] = [7_168, 5_120];
/// For `Trials::roomy`: 130 MB more of pages.
pub const ROOMY_PAGES: u32 = LEAN_PAGES[0] + 8_320;
/// In the table of near pages: this page has one, which isn't on the card.
pub const MISSING: u32 = u32::MAX - 1;
/// In the word at `NEAR_AT`, on lean computers alone: what this page draws keeps its zone's own look from afar. `wgsl::signs` reads it.
pub const STAYS: u32 = 1 << 28;
/// The first placed clusters are kept for hidden first draws: one for each of the eight
/// functions in a group.
pub const WARM_CLUSTERS: u32 = 8;
/// Of the second round of hiders, see `trunks.rs`: so many shaders, each with two lists of so many clusters.
pub const HIDE_SLOTS: usize = 16;
pub const HIDE_ROOM: usize = 256;
/// Indices of one of them.
pub const HIDE_INDICES: usize = 288;
/// Clusters of the land that may hide others. The nearest ones come from the first pages of the cut.
pub const HIDERS: u32 = 65_536;
/// The same on phones, which have less memory.
pub const FEW_HIDERS: u32 = 8_192;
/// What each step of the cut leaves for the next: eight numbers, and then what each rank wanted. See `Steps` in cut.wgsl.
pub const STEP_BYTES: u32 = 32 + 128 * 4;

/// Texels on a side of what lies in `ws_small`.
pub const SMALL_SIDE: u32 = 512;
/// Blocks that go from a tile into `ws_small`, all in texels: from where in the tile to where in which of its sizes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SmallPart {
    pub level: u32,
    pub from: [u32; 2],
    pub to: [u32; 2],
    pub size: [u32; 2],
}

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct FrameRow {
    pub view_proj: [[f32; 4]; 4],
    pub planes: [[f32; 4]; 5],
    pub cam_pos: [f32; 4],
    pub cam_cell: [i32; 4],
    pub screen: [f32; 4],
    pub blend: [f32; 4],
    pub right: [f32; 4],
    pub up: [f32; 4],
    pub forward: [f32; 4],
    pub world: [f32; 4],
    pub cut: [f32; 4],
    pub soft: [f32; 4],
    pub counts: [u32; 4],
    pub detail: [f32; 4],
    pub skies: [[f32; 4]; SKIES],
    pub mist_from: [i32; 4],
    pub mist_eye: [f32; 4],
    pub mist: [[u32; 4]; 16],
    pub sun: [[f32; 4]; 4],
    pub strips: [[f32; 4]; STRIPS],
    pub beyond: [[f32; 4]; SKIES],
    pub copies: [f32; 4],
    pub haze_at: [[f32; 4]; SKIES],
    pub haze_sides: [[f32; 4]; SKIES],
    pub haze_light: [[f32; 4]; SKIES],
    pub haze_warm: [[f32; 4]; SKIES],
    pub haze_sun: [[f32; 4]; SKIES],
    pub haze_low: [[f32; 4]; SKIES],
    pub heaven: Heaven,
    pub air: Air,
}

/// The air of the world, and what it does to light, for the zones that ask for it: `ZoneRow::air`, and the end of `ws_fog` in shade.wgsl.
pub type Air = [[f32; 4]; 6];
/// How it is on computers in high graphics. Everything 0 is without.
pub const AIR: Air = [
    // The most that it takes of what is far; metres in which that is most of the way there; how much warmer it is under the sun; how much
    // stays of a zone's own haze.
    [0.3, 1500.0, 0.5, 1.0],
    // Warm sun and cool shade; the shade of clouds, in the open; metres across a patch of it; a rim on what stands against the sun.
    [1.5, 0.45, 150.0, 0.6],
    // Mist that lies low in a wood: how thick, over which height of the zone, metres up in which it thins to 37 %. Then metres that the
    // shade of the clouds is further on.
    [0.005, 6.0, 3.0, 2100.0],
    // Sunbeams in a wood: how strong, and metres from the eye. How much the air leaves of a thing's own hue. How much brighter what
    // lies in the sun is, in the open.
    [12.0, 60.0, 0.9, 1.15],
    // The haze of a wood: how much it glows towards the sun; how much cooler it is away from it; how much of any zone's own haze is left for who looks at
    // the zone from far outside. Then the metres before which the air takes nothing.
    [0.8, 0.5, 0.5, 250.0],
    // In a wood: how much brighter everything is, and what lies in the sun on top of that; how much leaves glow with the sun behind
    // them, everywhere; how much brighter the haze is at the end of a path.
    [1.6, 1.8, 2.2, 2.2],
];

/// The world's one sky, as heaven.wgsl reads it. The client works it out.
pub type Heaven = [[f32; 4]; 10];

/// Light and air of one space. The spare `w`s are given in architecture.md section 5.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct ZoneRow {
    /// `w`: metres where fog starts.
    pub sun_dir: [f32; 4],
    /// `w`: exposure.
    pub sun_col: [f32; 4],
    /// `w`: density of the low fog at y 0. 0 means none.
    pub sky_zenith: [f32; 4],
    /// `w`: metres up in which low fog thins to 37%.
    pub sky_horizon: [f32; 4],
    /// `w` is ours: see `ZoneRow::look`.
    pub sky_ground: [f32; 4],
    pub amb_up: [f32; 4],
    /// `w` is ours: see `ZoneRow::own`.
    pub amb_down: [f32; 4],
    /// `w`: density.
    pub fog: [f32; 4],
    /// The box round the whole zone, in its metres; its fog fills this and nothing else.
    /// `w` is ours: 1 + the word in the texture table where the row of the ground's picture
    /// starts, or 0 without one. `ws_ground` in shade.wgsl reads it.
    pub box_min: [f32; 4],
    /// `w` is ours: how much of that picture shows, 0 to 1.
    pub box_max: [f32; 4],
    /// What the fog's colour turns to towards the sun. `w`: power, 0 for one colour all round. Under 0 it is a veil
    /// instead, over what is painted: its colour, and by how much a metre of it thins what lies behind, `exp(w * metres)`.
    pub sun_fog: [f32; 4],
    /// Ours, and not in a zone's file. `x`: 1 where things in the shade get all the light of sky and
    /// ground, 0 where the cook's share of open sky dims it. Between the two the zone's own shaders give that part back,
    /// and only the look that stands in for them asks (`wgsl::cut_by_picture`).
    /// `y`: 1 where the sun comes from the shadow picture, and 2 more where glow goes across a triangle. What
    /// it has beyond a whole number: the most sun a leaf gets in a crown the shadow picture doesn't reach, 0 for what the
    /// cook stored.
    /// `z`, `w`: 1 + the materials of the zone's looks that keep their picture far away, or 0. See `wgsl::far`.
    pub light: [f32; 4],
    /// Ours: how much of each part of `Air` the zone has, 0 to 1: the air far away, the light of sun and shade, the low mist, the shade of
    /// clouds. All 0: it looks to the bit as it does without.
    pub air: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct MaterialRow {
    pub params: [[f32; 4]; 8],
    pub textures: [u32; 16],
}

impl MaterialRow {
    /// In the place of a last picture that a material hasn't: what stands there while its own shader isn't in, nothing or all
    /// of it, `material_flags::MEANWHILE`. `NONE` there leaves it to its first picture.
    pub const MEANWHILE: [u32; 2] = [0xfffe_ffff, 0xfffd_ffff];

    /// Is there no last picture, but one of these words?
    pub fn is_word(last: u32) -> bool {
        last >= 0xfffd_0000
    }

    /// How far its own shader has come in over the painted look, 0 to 1, beside the word that stood there.
    /// Whole is what every word says by itself. `ws_comes` reads it.
    pub fn comes(word: u32, part: f32) -> u32 {
        word & 0xffff_0000 | (part.clamp(0.0, 1.0) * 65535.0).round() as u32
    }
}

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct InstanceRow {
    /// 3 x 4, row major.
    pub transform: [f32; 12],
    pub tint: [f32; 4],
    /// See [`InstanceRow::cell`].
    pub cell: [i32; 2],
    /// See [`InstanceRow::space`].
    pub space: u32,
    pub seed: f32,
}

impl InstanceRow {
    /// In `space`, above the number: `grow` made it, a plant of a field. The same as `GROWN` in world.wgsl.
    pub const GROWN: u32 = 0x8000;

    /// The first space of its zone, with how much of sun and sky gets to it.
    pub fn space(first: u32, light: [u8; 2]) -> u32 {
        debug_assert!(first < InstanceRow::GROWN);
        first | (light[0] as u32) << 16 | (light[1] as u32) << 24
    }
    /// Its cell, for something that no shade darkens: `ws_dark` in world.wgsl reads the upper halves.
    pub fn cell(cell: [i32; 2]) -> [i32; 2] {
        cell.map(|c| c & 0xffff)
    }
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct PlacedRow {
    /// Where the cluster's record starts in the page pool, in words.
    pub cluster: u32,
    pub instance: u32,
    /// See [`PlacedRow::material`].
    pub material: u32,
    pub bits: u32,
}

/// Tables of final colours on the card at once, and the length of their sides.
pub const GRADES: u32 = 16;
pub const GRADE_SIDE: u32 = 32;

/// Looks that can be on the card at once: see [`Looks`].
pub const LOOKS: usize = 32;
/// Which number of `Looks::rows` says what the light is multiplied by for a lens or an eye. 0 there: by nothing.
pub const OPENING: usize = (LOOKS + 2) * 4 + 2;
/// The last of them is for several skies at once.
const SKY_LOOK: usize = LOOKS - 1;

/// How the spaces want their light turned into colours: the place of a table of final colours,
/// counted from 1, or 0 for the engine's curve; and the strength of the glow. Every solid pixel
/// leaves the code of its space's look in the light picture's alpha.
#[derive(Clone, Debug)]
pub struct Looks {
    /// Place, strength and code, as looks.wgsl has them. Then place and share of each sky. The last number of `SKY_LOOK`'s row
    /// says which row is the sky's now: a pixel half gone into haze is shown in both looks.
    pub rows: [[f32; 4]; LOOKS + SKIES],
    used: usize,
    /// Of the zones the camera sees. How far it is open only the card knows, in the last row but one.
    pub lens: Option<Lens>,
    /// The eye of the zone that the camera is in: `eye.rs`. Not both at once.
    pub eye: Option<Eye>,
}

impl Default for Looks {
    fn default() -> Self {
        let mut rows = [[0.0, 0.0, -1e9, 0.0]; LOOKS + SKIES];
        rows[LOOKS..].fill([0.0; 4]);
        Looks {
            rows,
            used: 0,
            lens: None,
            eye: None,
        }
    }
}

impl Looks {
    /// The code of a look, for `sky_ground.w`. Without room for another, the nearest strength
    /// with the same table must do.
    pub fn code(&mut self, place: u32, glow: f32) -> f32 {
        self.code_from(place, glow, 0.0)
    }

    /// The same for a zone whose original lets all light glow that is brighter to the eye than `from`, whole, and not what
    /// is above white in one of its colours: `ws_over` in bloom.wgsl. 0: as everywhere.
    pub fn code_from(&mut self, place: u32, glow: f32, from: f32) -> f32 {
        debug_assert!(place <= GRADES && (from == 0.0 || from >= 1.0));
        let glow = (glow.clamp(0.0, 1.0) * 63.0).round() / 63.0;
        let used = &self.rows[..self.used];
        let same = used.iter().find(|r| r[0] == place as f32 && r[1] == glow && r[3] == from);
        if let Some(row) = same {
            return row[2];
        }
        if self.used < SKY_LOOK {
            let code = Self::code_of(self.used as u32);
            self.rows[self.used] = [place as f32, glow, code, from];
            self.used += 1;
            return code;
        }
        let far = |r: &[f32; 4]| (r[0] - place as f32).abs() * 2.0 + (r[1] - glow).abs();
        let near = used.iter().min_by(|a, b| far(a).total_cmp(&far(b)));
        near.map_or(0.0, |r| r[2])
    }

    /// The look of the world's sky from now on. The rows behind the table stay for the camera's numbers. Gives the code again.
    pub fn sky(&mut self, code: f32) -> f32 {
        let own = self.rows[..self.used].iter().position(|r| r[2] == code);
        self.rows[SKY_LOOK][3] = own.unwrap_or_default() as f32;
        code
    }

    /// The number of the sky's look: the card must hear of another one.
    pub fn sky_row(&self) -> f32 {
        self.rows[SKY_LOOK][3]
    }

    /// The picture gets darker towards its corners: by how much there, and from where on, from 0 in the middle to 1
    /// in a corner. It belongs to the camera and not to a place, so neighbours mix by their share of the sky. Gives
    /// whether it is another than before. After [`Looks::sky`], whose rows it shares.
    pub fn frame(&mut self, frames: [([f32; 2], f32); SKIES]) -> bool {
        let dark: f32 = frames.iter().map(|([d, _], share)| d * share).sum();
        let from: f32 = frames.iter().map(|([d, f], share)| d * f * share).sum();
        let new = [dark, if dark > 0.0 { from / dark } else { 0.0 }];
        let row = &mut self.rows[LOOKS];
        let other = row[2..] != new;
        row[2..].copy_from_slice(&new);
        other
    }

    /// How strong the wide glow is, `shrink` in bloom.wgsl. It too belongs to the camera and mixes by the share of the sky.
    /// 0 nearly everywhere, and then no step of it is drawn. Gives whether it is another than before.
    pub fn set_wide(&mut self, wide: f32) -> bool {
        std::mem::replace(&mut self.rows[LOOKS + 1][2], wide) != wide
    }

    pub fn wide(&self) -> f32 {
        self.rows[LOOKS + 1][2]
    }

    /// The lens too belongs to the camera and mixes by the share of the sky. Gives whether it is another than before.
    pub fn set_lens(&mut self, lenses: [(Option<Lens>, f32); SKIES]) -> bool {
        let lens = Lens::mix(lenses);
        std::mem::replace(&mut self.lens, lens) != lens
    }

    /// Gives whether it is another than before.
    pub fn set_eye(&mut self, eye: Option<Eye>) -> bool {
        std::mem::replace(&mut self.eye, eye) != eye
    }

    /// The rows as the card gets them: pieces, each with the number it starts at. `holds`: somebody's lens or eye is at work, and how
    /// far it is open only the card knows. That number is left out, or the light would jump each time the camera's shares change.
    pub fn pieces(&self, holds: bool) -> impl Iterator<Item = (u32, &[f32])> {
        let all = self.rows.as_flattened();
        let (before, after) = if holds { (OPENING, OPENING + 1) } else { (all.len(), all.len()) };
        [(0, &all[..before]), (after as u32, &all[after..])].into_iter().filter(|p| !p.1.is_empty())
    }

    /// The binary digits of a number, read in base 5. Four of these add up without a carry, so
    /// their average is only one of them if all four are the same. Exact as a 16-bit float.
    fn code_of(number: u32) -> f32 {
        let digits = (0..5).rev().map(|bit| number >> bit & 1);
        digits.fold(0, |sum, d| sum * 5 + d) as f32
    }
}

/// A zone's lens opens in the dark and closes in the light, as its original's does: `wgsl/lens.wgsl`. It measures the light
/// picture, which has `ZoneRow`'s exposure in it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lens {
    /// What the original multiplies its light by before it measures, as far as the light picture hasn't got it.
    pub exposure: f32,
    /// The brightness it would like to see.
    pub key: f32,
    /// How much of the way there it goes.
    pub share: f32,
    /// How many stops it opens or closes at most.
    pub most: f32,
}

impl Lens {
    /// The lens for these zones and the share of the sky of each. One without any only makes the others' go less far, so
    /// at a border nothing jumps.
    fn mix(lenses: [(Option<Lens>, f32); SKIES]) -> Option<Lens> {
        let have = || lenses.into_iter().filter_map(|(lens, share)| Some((lens?, share)));
        let all: f32 = have().map(|(_, share)| share).sum();
        let mean = |f: fn(Lens) -> f32| have().map(|(lens, share)| f(lens) * share).sum::<f32>() / all;
        (all > 0.0).then(|| Lens {
            exposure: mean(|l| l.exposure.log2()).exp2(),
            key: mean(|l| l.key.log2()).exp2(),
            share: mean(|l| l.share) * all,
            most: mean(|l| l.most),
        })
    }

    /// `Reading` in lens.wgsl: `part` of the light picture is drawn on, and `passed` seconds and so many pictures are gone
    /// since the last one. None: this one counts whole.
    pub fn row(&self, part: [f32; 2], passed: Option<f32>, pictures: u32) -> [f32; 8] {
        // It closes faster than it opens. A page that nobody saw for a while goes on where it was. The original measures
        // every picture, and goes part of its way in each: here as far as in all of them together.
        let n = pictures.max(1);
        let one = |speed: f32, s: f32| 0.35 * (1.0 - (-(s / n as f32).clamp(0.0, 0.1) * speed).exp());
        let rate = |speed: f32| passed.map_or(1.0, |s| 1.0 - (1.0 - one(speed, s)).powi(n as i32));
        let [x, y] = part;
        [x, y, self.exposure, self.key.log2(), self.share, self.most, rate(5.7), rate(10.2)]
    }
}

impl ZoneRow {
    /// `box_max` of a space without edges, and with a minus its `box_min`.
    pub const NO_EDGE: [f32; 4] = [1e9, 1e9, 1e9, 0.0];

    /// The engine's own number in `amb_down.w`: the first live value of the zone, and the
    /// material row of the space's sky shader, for mirrors to show. Exact as a 32-bit float.
    pub fn own(first_live: u32, sky: Option<u32>) -> f32 {
        debug_assert!(first_live < 1024 && sky.is_none_or(|s| s < 16_383));
        (first_live * 16_384 + sky.map_or(0, |s| s + 1)) as f32
    }
}

impl PlacedRow {
    /// A material's row, for a cluster that is wholly its own shape.
    pub fn material(row: u32) -> u32 {
        debug_assert!(row < 1 << 16);
        row | 0xffff << 16
    }

    /// The word where cluster `index` of the page that starts at `piece` starts.
    pub fn cluster_word(piece: u32, index: u32) -> u32 {
        piece * (PIECE_BYTES / 4) + 16 + index * 16
    }

    /// Add this to `bits` for a material with `screen: "mirror"`.
    pub const MIRROR: u32 = 1 << 15;
    /// Add this for a material with `fog: false`.
    pub const NO_FOG: u32 = 1 << 14;
    /// Add this for a material whose thing ends where its own look does, `format::far::ends_text`. Only in the table of
    /// materials: the steps that choose what is drawn read it and clear it, for what is drawn has other things in this bit.
    pub const ENDS: u32 = 1 << 24;
    /// Add this for a standard material: `params[0].w` is how rough it is and `params[1].w`
    /// how metallic.
    pub const STANDARD: u32 = 1 << 27;
    /// Add one of these for a material of the first or the second look that keeps its picture far away:
    /// `format::types::material_flags::KEEPS`.
    pub const KEEPS: [u32; 2] = [1 << 28, 1 << 29];

    pub fn bits(function: u32, moves: bool, list: u32, cutoff: u8) -> u32 {
        debug_assert!(function < 8 && list < 256);
        function | (moves as u32) << 3 | list << 4 | (cutoff as u32) << 16
    }
}

/// Room for blended clusters of the camera's zone and its neighbours.
pub const SHEETS: u32 = 8192;
/// So many of them, the nearest, are drawn from far to near.
pub const SHEETS_IN_ORDER: u32 = 2048;
/// With `Setup::passes` three tables of names of so many words lie behind the lists, and then two counts: passes.wgsl.
pub const NAME_WORDS: u32 = 131_072;
/// `Lists` in wgsl/cut.wgsl, in words.
pub const LIST_WORDS: u32 = 263 + 64 + 4 * SHEETS + LIST_STEPS;
/// Where `seen` lies in it.
pub const SEEN_AT: u32 = 256;
/// Buckets in which the clusters of a list get their order: wgsl/order.wgsl. Two words for each and one for each
/// 32 are empty at the start of a frame. After them comes a word for each cluster in view.
pub const BUCKETS: u32 = 65_536;
pub const ORDER_CLEARED: u32 = 2 * BUCKETS + BUCKETS / 32;
/// Draw lists, and steps of distance in each.
const LIST_STEPS: u32 = 256 * 4;

/// A cluster in view, as the GPU writes them. The first ones are ours, for hidden draws.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct SeenRow {
    pub cluster: u32,
    pub instance: u32,
    pub material: u32,
    pub bits: u32,
    pub lamps: [u32; 2],
    pub lamp_base: u32,
    pub tie: u32,
}

/// One page of the cut. The same 16 bytes as `stream::DrawEntry`.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct EntryRow(pub [u32; 4]);

impl EntryRow {
    /// An entry that draws nothing.
    pub const NOTHING: EntryRow = EntryRow([NONE, 0, 0, 0]);
}

/// What the cut needs to know about one placed zone. All of them are row numbers.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct CellRow {
    /// The zone's own place.
    pub instance: u32,
    pub spaces: u32,
    pub materials: u32,
    pub models: u32,
    /// Its own copy of the state of the zone's model groups.
    pub parts: u32,
    /// The first of its movers' poses, among the instances.
    pub movers: u32,
    pub lamps: u32,
    pub lamp_count: u32,
    /// The page slot of its far record.
    pub record: u32,
    /// Where the zone is. Its instance says so too, but the step that lists the ground has no
    /// room for another buffer. A turned zone will need its turn here as well.
    pub cell: [i32; 2],
    /// How many parts it has room for: those of the models that can be seen from here.
    pub part_count: u32,
    /// Bit 0: it shows more than its far shape. Bit 2: its zone has a haze of its own. `BY_NEAR`.
    /// From bit 8, 14 of them: the draw list of its looks that keep their picture far away, or 0. The last ten: `throws`.
    pub open: u32,
    /// Models with parts from this one on, counted from 1, only got their room at `came`, in the
    /// world's seconds, and grow in from then on. 0: there are none.
    pub late: u32,
    pub came: f32,
    /// The first of its kind's `PartShape`s.
    pub shapes: u32,
}

impl CellRow {
    /// In `open`: what stands in it throws shadows into the shadow picture of this sun, `View::sun_number`, and into that of another only
    /// from its rim, `ws_rim` in cut_pages.wgsl. With 0 it throws none, and past 1,023 suns, which is all there is room for, neither.
    pub const fn throws(sun: u32) -> u32 {
        if sun < 1 << 10 { sun << 22 } else { 0 }
    }

    /// In `open`: from bit 8 on stands no draw list but 1 more than a material of the zone. What keeps that one's picture
    /// wears its near shader at any distance.
    pub const BY_NEAR: u32 = 8;
}

/// A model: which of its zone's parts it is made of, coarsest first, and a ball round it.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct ModelRow {
    pub first_part: u32,
    pub parts: u32,
    /// Not 0 for a tree: a copy that grows in gets wider, and is as high as it will be from the start.
    pub tree: u32,
    /// What finished light loses without any sun: a byte each for red, green and blue on a face
    /// that looks at the sun, then the part of that which one turned away from it loses too. See `ws_dark` in world.wgsl.
    pub dark: u32,
    pub sphere: [f32; 4],
}

/// One page of one group of a model: what is the same in every zone of the kind. It stands in the
/// cut's tables, once for each kind.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct PartShape {
    pub sphere: [f32; 4],
    pub error: f32,
}

/// The same page in one placed zone. Only the card writes these, anew in every frame, and a row
/// counts only while `frame` is this frame. So whoever gets them needn't clear them.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct PartRow {
    pub page_morph: u32,
    pub hidden: u32,
    pub frame: u32,
}

/// Pages take whole pieces of so many bytes, side by side. Where a page lies is counted in them.
pub const PIECE_BYTES: u32 = 2_048;
/// The first piece of a page that has 16 KiB for itself.
pub const fn whole_page(number: u32) -> u32 {
    number * (PAGE_BYTES / PIECE_BYTES)
}
/// Byte of a page's header with where its near page lies, counted from 1. 0: it has none, `MISSING` + 1: it isn't here.
pub const NEAR_AT: u32 = 56;

/// Writes into each cluster of a page its number there, so that the card finds the page's start from any of them. The first
/// point, 10 bits, the first triangle, 12, and the number, 10, then share the word of the first two.
pub fn number_clusters(page: &mut [u32]) {
    let head: &PageHeader = bytemuck::from_bytes(bytemuck::cast_slice(&page[..16]));
    if head.kind != page_kind::GEOMETRY {
        return;
    }
    debug_assert_eq!(head.cluster_offset, 64);
    for i in 0..head.cluster_count as usize {
        let w = &mut page[16 + i * 16 + 11];
        *w = (*w & 1023) | (*w >> 16 & 4095) << 10 | (i as u32) << 22;
    }
}

/// How many KiB of a page hold something, from its header. A page of copies counts as full: the card takes its start from the
/// place of any copy.
pub fn page_kib(head: &PageHeader) -> u8 {
    let end = match head.kind {
        page_kind::GEOMETRY | page_kind::NEAR if head.version == format::tight::VERSION => head.reserved0 as usize * 4,
        page_kind::GEOMETRY => head.triangle_offset as usize + head.triangle_count as usize * 4,
        page_kind::NEAR => head.point_offset as usize + head.point_count as usize * size_of::<NearPoint>(),
        _ => PAGE_BYTES as usize,
    };
    end.div_ceil(1024).clamp(1, 16) as u8
}

/// What a page is for: word 8 of its header, written when it is loaded. Words 9 to 13 are the
/// part number, for a model's page, and the ball round the page.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum PageUse {
    Shape = 0,
    Model = 1,
    Copies = 2,
}
/// In place of a cluster's finer group: the cluster belongs to another group, so it's left out.
pub const SKIP: u32 = u32::MAX - 1;

/// A lamp, in the metres of its zone.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct LampRow {
    pub pos: [f32; 3],
    pub range: f32,
    pub color: [f32; 3],
    /// The live value that multiplies the colour, or -1.
    pub live: i32,
    pub dir: [f32; 3],
    pub pulse_min: f32,
    /// Cosines of the inner and outer half angles. `NO_CONE` shines all round.
    pub cone: [f32; 2],
    /// Radians a second.
    pub pulse_rate: f32,
    /// How much slower its light falls off than by the square of the distance: that is divided by, to the power of so much less
    /// than 1. 0 is the square itself, as in nature.
    pub slower: f32,
}

/// A lamp shines on a cluster only if it's at most so many rows behind the first that reaches it: `ws_lamp_put` in
/// wgsl/world.wgsl, which also has 14 bits for the row of the first one.
pub const LAMPS_AHEAD: u32 = 1023;
const _: () = assert!(PoolSizes::LAPTOP.lamps < 1 << 14);

impl LampRow {
    pub const NO_CONE: [f32; 2] = [-1.5, -2.0];
}

/// `drawIndexedIndirect` arguments.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct DrawArgs {
    pub count: u32,
    pub instances: u32,
    pub first: u32,
    pub base: i32,
    pub first_instance: u32,
}

/// Rows at the end of the draws that share.wgsl uses for counts.
#[cfg(any(target_arch = "wasm32", feature = "native", test))]
pub(crate) const NOTES: usize = 3;
/// Triangles in a picture: those of all draw lists, and of a first pass where there can be one. All detail is steered by this.
#[cfg(any(target_arch = "wasm32", feature = "native", test))]
pub(crate) fn drawn(args: &[DrawArgs], lean: bool) -> u32 {
    let (lists, notes) = args.split_at(args.len() - NOTES);
    lists.iter().map(|a| a.count / 3).sum::<u32>() + if lean { 0 } else { notes[2].first_instance }
}

/// How a device is opened, and what it does without: things that some cards can't bear.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Setup {
    /// The page draws the world's air, if a zone asks for it: `Renderer::has_air`.
    pub air: bool,
    /// Samples a pixel of the world is drawn with: 1, or 4 for smooth edges.
    pub samples: u32,
    /// Can time its passes. With macOS 27 and Chrome 157 an M5 loses the card soon after with
    /// "Insufficient Memory", however little is held, so this is only for who asks for times.
    pub clock: bool,
    /// Keeps depth and samples in the card's own small memory.
    pub transient: bool,
    /// Draws every new shader once out of sight before it is used.
    pub warm_draws: bool,
    /// So many times smaller each way the sky is drawn, and then laid behind everything. 1: straight into the picture.
    pub sky_smaller: u32,
    /// Keeps the depth of a picture, so that it can be shown once more from where the camera is then: `Renderer::draw_between`.
    pub between: bool,
    /// Draws the world in two passes, the second only what the first doesn't hide: passes.wgsl. Not on phones: depth and
    /// samples are kept in between, 48 bytes a pixel.
    pub passes: bool,
    /// With `passes`: the first pass draws only the depth of what is solid, into the small picture of what hides (`cover::Screen`), and
    /// then all that shows is painted in one. So nothing is kept in between. The number: how large a thing has to be for that, in
    /// thousandths of half the screen's height. 0: the first pass is painted too, and the second goes on from it.
    pub once: u32,
    /// Has room for `FLOOR_LAYERS` pictures of floors, and the painted look wears them: `format::coder::floor`.
    pub floors: bool,
    /// The ring road has its lines in the painted look too, by a program of the engine's own for that road alone: `DrawList::road`.
    /// Where zones' own shaders all have room nobody needs it.
    pub road: bool,
    /// Every shader gets only what it uses, and each stage a text of its own: `parts::only_each`. The picture is the same. The day it goes on,
    /// every phone makes all its shaders anew once, and from then on only those that a release really changed.
    pub parts: bool,
    /// So many helpers make every pipeline before this card does, each on a card of its own. See `makers.js`.
    pub makers: u32,
    /// For tests: what the card has and we do as if it hadn't.
    pub lacks: Lacks,
    /// For tests: the pages on the card can be read back, `Pools::reader`.
    pub reads: bool,
    /// For tests: as if the card had never seen a shader of ours, another time for each number but 0. See `fresh.js`.
    pub fresh: u32,
    /// A phone's page has just come back from a sleep. Then a refused device is asked for again too, not only a missing card.
    pub slept: bool,
    /// The page itself wants another device. The old one has some time to go, and one that is refused is asked for once more.
    pub again: bool,
    /// For a test: so many of these are refused.
    pub refused: u32,
    /// There is never a shadow picture, so no shader has the code that reads it: `wgsl::without_sun`. On phones: each kind of
    /// picture that a text can read costs Safari time when it makes the shader, whether it is ever read or not.
    pub sunless: bool,
    /// Low graphics: a cheap haze past a border, `wgsl::with_cheap_haze` and `FrameRow::gives_sky`. One mip of each texture, not two:
    /// `Setup::one_mip`. And a zone's shaders do without what they keep for high ones: `wgsl::for_graphics`.
    pub low: bool,
    /// To compare: low graphics mix two mips, as high ones always do.
    pub two_mips: bool,
    /// Pages of shapes lie packed on the card, and all shaders read them so: `format::tight`, `wgsl::tight`.
    pub tight: bool,
    /// A corner hands on less to its pixels: 1 for `wgsl::THIN`, 2 for `wgsl::thinner` too.
    pub thin: u32,
    /// A lean computer's: signs are read from afar, `wgsl::signs`.
    pub signs: bool,
    /// What a pool has beyond `PoolSizes::first` comes only when somebody needs it: `late.rs`.
    pub late: bool,
    /// For a test: the card says then that it has no room.
    pub refuses: bool,
}

/// Some of what a card may lack, a bit for each: [`Lacks::NAMES`].
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Lacks(u8);
impl Lacks {
    /// The words for the page's address, and the feature that each stands for. `limits` is all beyond what every card
    /// with WebGPU has, and without `apple` the card is somebody else's.
    const NAMES: [(&str, &str); 6] = [
        ("astc", "texture-compression-astc"),
        ("f16", "shader-f16"),
        ("light", "rg11b10ufloat-renderable"),
        ("times", "timestamp-query"),
        ("limits", "limits"),
        ("apple", "apple"),
    ];
    /// Reads words with commas between them. None: there is no such word.
    pub fn named(words: &str) -> Option<Lacks> {
        words.split(',').try_fold(Lacks::default(), |all, word| {
            let i = Self::NAMES.iter().position(|n| n.0 == word)?;
            Some(Lacks(all.0 | 1 << i))
        })
    }
    pub fn has(self, feature: &str) -> bool {
        Self::NAMES.iter().enumerate().any(|(i, n)| n.1 == feature && self.0 >> i & 1 == 1)
    }
}

impl Setup {
    pub fn two_passes(&self) -> bool {
        self.passes && self.samples > 1
    }
    /// Only with one sample for each pixel: there is no one depth of four.
    pub fn keeps_depth(&self) -> bool {
        self.between && self.samples == 1
    }
    /// Whether a texture is read from the nearer mip alone: `wgsl::with_one_mip`.
    pub fn one_mip(&self) -> bool {
        self.low && !self.two_mips
    }
}

/// Zones whose floors may be on the card at once.
pub const FLOOR_LAYERS: u32 = 4;

/// What docs/memory-1gb-plan.md builds piece by piece. Each is off until its number stands, and off means that nothing is
/// drawn, loaded or stored in another way than before.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Trials {
    /// A computer's stores by the shares of docs/memory-1gb-plan.md, chapter 1a: each made once, at the size it keeps, and no
    /// picture with more triangles than `LEAN_WORLD`. Never on phones.
    pub lean: bool,
    /// Shapes lie packed in their pages.
    pub tight: bool,
    /// A corner hands on less to its pixels.
    pub thin: u32,
    /// Triangles in all, in thousands, that a picture may have before everything gets coarser. 0: as many as it likes. On a lean computer
    /// its list has room for so many, and with 0 for `LEAN_ALL`: `?most=1000`.
    pub most: u32,
    /// What is hidden isn't loaded: 0 not at all, 1 by what the culling says, 2 by the depth of the picture as well.
    pub shows: u32,
    /// People whom nobody sees aren't drawn.
    pub hides_folk: bool,
    /// Every store is made once, at full size, before one can fly. Whoever needs more gets coarser.
    pub fixed: bool,
    /// Pages and tiles go to the card through a few buffers of our own.
    pub ring: bool,
    /// A lean computer stands in a place with more shapes than its pages hold: it gets more of these. Only for a
    /// device that is opened for this place: `Params::roomy`.
    pub roomy: bool,
}

/// How many of everything. Taken once at the start, never grown.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PoolSizes {
    /// Not a size, but whoever makes, fills or reads a store gets the sizes, and has to know.
    pub trials: Trials,
    pub pages: u32,
    /// So many of them are there from the start, if there are more.
    pub first: u32,
    /// The others come later or never: such a card isn't asked for all at once.
    pub only_late: bool,
    pub tiles: u32,
    /// So many of them are there from the start, if there are more. Eight lie in a layer.
    pub tiles_first: u32,
    /// Tiles of pictures that hold numbers at most: a byte a texel, as many bytes as the others. Not in `bytes`, since there
    /// is only room for as many as came, in steps of `NUMBERS_STEP`: see `Pools::make_numbers`.
    pub numbers: u32,
    /// Clusters that may be drawn, before culling.
    pub placed: u32,
    /// Clusters in view. `fill` takes four at a time, in rows of 4,096 workgroups.
    pub seen: u32,
    /// Pages in the cut.
    pub entries: u32,
    /// Copies of models near enough to be looked at.
    pub spots: u32,
    /// `Chore`s of wgsl/cut.wgsl: portions of 16 parts of the copies in view.
    pub chores: u32,
    pub parts: u32,
    pub models: u32,
    /// `PartShape`s of all kinds with a seat for their models.
    pub part_shapes: u32,
    pub lamps: u32,
    pub instances: u32,
    pub spaces: u32,
    pub materials: u32,
    pub live: u32,
    pub tex_table: u32,
    pub indices: u32,
    /// Triangles by which detail is given away, or 0: as many as there is room for. The streamer reckons too high, so with
    /// this at the room of a shorter list far things would get coarser although they still fit.
    pub aims: u32,
    pub draw_lists: u32,
    /// Blocks of 64 plants looked at in a frame. At most 65,535, a workgroup for each.
    pub jobs: u32,
    /// Rows, shapes and maps of the fields of plants.
    pub field_words: u32,
}

/// Fields and shapes of plants, at the start of their buffer. `wgsl/grow.wgsl` has the same
/// numbers.
pub const FIELD_ROWS: u32 = 128;
pub const FIELD_ROW_WORDS: u32 = 32;
pub const PLANT_SHAPES: u32 = 2_048;
/// Where the list of blocks starts: for each field the first words of its map's blocks, row after row.
pub const FIELD_BLOCKS_AT: u32 = FIELD_ROWS * FIELD_ROW_WORDS + PLANT_SHAPES * 4;
pub const FIELD_BLOCK_ROWS: u32 = 2_048;
/// Where the blocks themselves start.
pub const FIELD_MAPS: u32 = FIELD_BLOCKS_AT + FIELD_BLOCK_ROWS;
/// Samples along x and z in a block, those it shares with the next one included.
pub const FIELD_BLOCK: [u32; 2] = [128, 64];
pub const FIELD_BLOCK_WORDS: u32 = FIELD_BLOCK[0] * FIELD_BLOCK[1] * 2;

/// One shape of a plant at one step of detail.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct PlantShapeRow {
    /// Where its first cluster's record starts in the page pool, in words.
    pub cluster: u32,
    pub clusters: u8,
    /// How wide its blades are in the mean, in half millimetres, for a plant of scale 1. 0: nobody knows.
    pub blades: u8,
    /// The lean of `format::field::ShapeRow`, 127 to 1.
    pub lean: [i8; 2],
    pub error: f32,
    pub radius: f32,
}

/// 64 plants of one tile of a field.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct FieldJob {
    /// The field's row, then which 64 << 16.
    pub field_block: u32,
    pub tile: [i32; 2],
    pub cell: u32,
}

/// Words before the cells in the cut's tables: the eight baked draw lists, and the bits of every
/// material. `wgsl/cells.wgsl` has the same numbers.
pub const TABLE_MATERIALS: u32 = 8;
/// So many kinds have the light of their own first space on the card before their file is open.
pub const SHUT_SPACES: u32 = 64;
pub const TABLE_CELLS: u32 = TABLE_MATERIALS + PoolSizes::LAPTOP.materials;
/// 81 x 81 zones, and their blocks of 3 x 3 and 9 x 9.
pub const CELLS: u32 = 7_680;
// A cluster on its way through the cut has a bit above its zone's row: `COARSE_WAY_OUT`.
const _: () = assert!(CELLS <= 0x2000);
pub const TABLE_MODELS: u32 = TABLE_CELLS + CELLS * 16;
/// The pools hold half as many rows again as the kinds with a seat may have.
pub use format::limits::PARTS_SEATED;
pub const TABLE_SHAPES: u32 = TABLE_MODELS + PoolSizes::LAPTOP.models * 8;

/// What a size is chosen by. It's known before the card opens: see `Card::asked`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Card {
    /// Apple's chips share all of the computer's memory. Any other card may have far less of its own.
    pub apple: bool,
}

/// The most that zones, blocks and movers take of the instances, however large the list is.
const POSES: u32 = 131_072;

impl PoolSizes {
    pub fn table_words(&self) -> u32 {
        TABLE_SHAPES + self.part_shapes * (size_of::<PartShape>() / 4) as u32
    }

    /// How many parts of models the kinds with a seat may have in these pools: `PARTS_SEATED`.
    pub const fn parts_seated(&self) -> u32 {
        self.part_shapes / 3 * 2
    }

    /// The numbers in architecture.md section 7.
    pub const LAPTOP: PoolSizes = PoolSizes {
        trials: Trials { lean: false, tight: false, thin: 0, most: 0, shows: 0, hides_folk: false, fixed: false, ring: false, roomy: false },
        // 1,016 MB. A city of eight storeys of streets wants more than the 49,152 before: its houses were bare from 30 m on. No zone
        // is asked for more detail for it, `client::steering::rows` ends at the same number.
        pages: 62_000,
        first: PAGES_AT_FIRST,
        only_late: false,
        // 2,048 layers of eight, the most that a picture may have. 92 % may be needed at once, 15,073: a city beside other zones
        // takes more than the 11,315 of the pool before.
        tiles: 16_384,
        tiles_first: TILES_AT_FIRST,
        // 32 MiB if all were there, and as many as a texture has layers for. The roads of one zone have 121, for 4 MiB, and a
        // quarter of a city's lamps 694.
        numbers: 2_048,
        placed: 393_216,
        seen: 393_216,
        // The list of the streamer, and one for each zone and block of zones.
        entries: 196_608,
        spots: 262_144,
        chores: 131_072,
        // All 1,713 zones that show models from 6 km up ask for 1,540,000 together at most.
        parts: 2_000_000,
        // From here on each counts once, however many zones of its kind there are, and there are half
        // as many rows again as the kinds with a seat may take: `client::needs::BUDGETS`.
        models: 98_304,
        part_shapes: PARTS_SEATED[0] / 2 * 3,
        lamps: 12_288,
        // `POSES` for what moves, and the rest for copies and plants, 20 MiB. The largest meadow asks for 184,481 at once.
        instances: 393_216,
        // Every kind whose file is open has its spaces here, and the picture of its ground in the table.
        // The last two are the light of 3 x 3 and of 9 x 9 zones, and before them `SHUT_SPACES` rows.
        spaces: 6_146 + SHUT_SPACES,
        materials: 12_288,
        // `ZoneRow::own` has no room for more.
        live: 1_024,
        tex_table: 204_800,
        // The most that was counted in one picture is 10.84 million triangles, a little below nine tenths of these.
        indices: 35 * 1024 * 1024,
        aims: 13_500_416,
        draw_lists: 256,
        jobs: 16_384,
        // The maps of plants round the camera only: 274 blocks at most in the world of release 51, and a quarter more.
        field_words: FIELD_MAPS + 340 * FIELD_BLOCK_WORDS,
    };
    /// For a card that refused more. Ten zones at 1,330 rows of pixels want 40,000 pages, and 7,250
    /// tiles at any detail: too few tiles take detail away as well, and that gains nothing. About
    /// 12,000 pages stay at the very coarsest, so the last few thousand carry most of the detail.
    ///
    /// In a city too large for them, 32,000 pages left whole house fronts out. So 22,000 more, 361 MB, come late, once such a zone is
    /// near: `late.rs`. A card that has no room for those refuses them, and all stays as it was.
    pub const MIDDLE: PoolSizes = PoolSizes {
        pages: 54_000,
        first: 32_000,
        only_late: true,
        tiles: 12_288,
        tiles_first: 12_288,
        indices: 24 * 1024 * 1024,
        aims: 0,
        ..Self::LAPTOP
    };
    /// For phones, for less than 8 GB, or for a card that refused more.
    pub const SMALL: PoolSizes = PoolSizes {
        pages: 24_000,
        tiles: 8_192,
        numbers: 256,
        part_shapes: PARTS_SEATED[1] / 2 * 3,
        instances: 262_144,
        indices: 14 * 1024 * 1024,
        aims: 0,
        // The maps of plants round the camera only: 244 blocks at most in the ten zones.
        field_words: FIELD_MAPS + 288 * FIELD_BLOCK_WORDS,
        ..Self::LAPTOP
    };
    /// For phones. Each list holds at least twice the most that ten zones put into it at this size's rows of pixels, plants
    /// and half a turn and all. What finds no room is the farthest, and the report has a line for it.
    pub const PHONE: PoolSizes = PoolSizes {
        pages: 16_384,
        tiles: 6_144,
        placed: 131_072,
        seen: 131_072,
        entries: 65_536,
        spots: 131_072,
        parts: 400_000,
        instances: 131_072,
        indices: 21 * 512 * 1024,
        ..Self::SMALL
    };
    /// An iPhone 13 ends a page that takes 1.5 GB in all, so its first try takes far less.
    pub const IPHONE: PoolSizes = PoolSizes {
        pages: 12_288,
        // It draws fewer rows, and so fewer triangles.
        indices: 8 * 1024 * 1024,
        ..Self::PHONE
    };
    /// The last way out, where not even that is to be had. Land is lumps then, but it's there.
    pub const TINY: PoolSizes = PoolSizes {
        pages: 4_096,
        tiles: 1_024,
        ..Self::IPHONE
    };

    /// Rows of pixels for which these pages hold about half the detail of the one world, or more. A
    /// phone held upright has far more of them, and so small that nobody sees a coarser shape; with
    /// detail for all of them the land would fall to a few percent, which looks like lumps.
    pub fn rows(&self) -> f32 {
        // A lean store is far smaller than what it is for. There the count of triangles steers, and the picture has all its rows.
        if self.trials.lean {
            return Self::LAPTOP.pages as f32 / 25.0;
        }
        // What may only come late counts for nothing here. The large pools' late pages do.
        self.as_plain(if self.only_late { self.pages.min(self.first) } else { self.pages }) as f32 / 25.0
    }

    /// So many plain pages hold what these do. Packed ones take five eighths of the room at most: 8.8 KiB in the mean where plain ones take
    /// 13.4, at the start of three zones. The stores of phones and small computers keep their size, and what they aim for: there it only gets finer.
    pub fn as_plain(&self, pages: u32) -> u32 {
        if self.trials.tight && (self.trials.lean || self.pages > Self::SMALL.pages) { pages / 5 * 8 } else { pages }
    }

    /// These with as much in them, packed: a computer's store gets smaller by that, all others stay as they are.
    pub fn packed(self) -> PoolSizes {
        let five_eighths = |n: u32| if self.pages > Self::SMALL.pages { n / 8 * 5 } else { n };
        PoolSizes { pages: five_eighths(self.pages), first: five_eighths(self.first), ..self }
    }

    /// The same lists as a large computer's, so that every zone fits in full, with the stores of `Trials::lean`.
    pub fn lean(self) -> PoolSizes {
        let small = (self.pages <= Self::SMALL.pages) as usize;
        PoolSizes {
            trials: self.trials,
            pages: if self.trials.roomy { ROOMY_PAGES } else { LEAN_PAGES[small] },
            first: if self.trials.roomy { ROOMY_PAGES } else { LEAN_PAGES[small] },
            tiles: LEAN_TILES[small],
            tiles_first: LEAN_TILES[small],
            indices: self.lean_all() * 3,
            aims: self.lean_all() - 131_072,
            // With so few triangles the lists before them are short as well: 21,740 clusters looked at and 13,797 seen, 17,897
            // entries and 2,083 copies were the most at rest in the first zone, the city and the wood. But with all copies asked for the first zone
            // looked at 141,596, and a list that is full before that of the triangles loses copies that would have had room there.
            placed: 262_144,
            // At four fifths of this one, all copies but the nearest take their coarsest form, however many triangles are left. With 131,072 the
            // first zone did at 111,841. With `thin` 2 a corner has no bits for more.
            seen: if self.trials.thin > 1 { crate::wgsl::THIN_ROWS } else { 196_608 },
            entries: 65_536,
            spots: 131_072,
            // The largest meadow asks for 184,481 at once.
            instances: 196_608,
            // The most that was asked for from the ground is 502,669, in the wood at full detail.
            parts: 655_360,
            ..Self::LAPTOP
        }
    }

    /// Triangles in all that a lean computer's list has room for.
    fn lean_all(&self) -> u32 {
        if self.trials.most > 0 { (self.trials.most * 1_000).max(400_000) } else { LEAN_ALL }
    }

    /// Triangles that land, houses and copies may take on a lean computer beside so many of plants.
    pub fn for_world(&self, plants: u32) -> f32 {
        let list = (self.indices / 3) as f32;
        (LEAN_FILLS * list - plants as f32).max(0.4 * list)
    }

    /// What the streamer hears on a lean computer, in triangles of `LEAN_WORLD`: how much the land, with what large copies lost, takes of
    /// what plants and copies leave it. At nine tenths it is where it should be, `Config::seen_tris`. `short`: not all fitted. Then the
    /// card fills the list with copies, and their number says nothing.
    pub fn told_lean(&self, plants: u32, land: u32, copies: u32, short: bool) -> f32 {
        let room = self.for_world(plants).max(1.0);
        let own = if short { 0.0 } else { room - copies as f32 };
        land as f32 / own.max(LEAN_LAND * room) * 0.9 * LEAN_WORLD as f32
    }

    /// And that plants of fields may take there beside so many of all else: what is left, between two bounds.
    pub fn for_plants(&self, others: u32) -> f32 {
        let list = (self.indices / 3) as f32;
        let [most, least] = LEAN_PLANTS.map(|part| part * list);
        (LEAN_FILLS * list - others as f32).clamp(least, most)
    }

    /// Rows of the instances that zones, blocks and the poses of movers may take at most. What is left is for copies and plants.
    pub fn poses(&self) -> u32 {
        (self.instances / 2).min(POSES)
    }

    /// Triangles in view. The index buffer holds a few more.
    pub fn triangles(&self) -> u32 {
        self.indices / 3 - 131_072
    }

    /// How many pages lie in the first of two buffers, on a card that binds so many bytes at once and lets a stage read so
    /// many buffers. 0: all lie in one. And whether that first one comes `late`, for whoever lets it.
    pub fn first_piece(&self, binds: f64, buffers: f64, late: bool) -> (u32, bool) {
        let fits = |pages: u32| pages as f64 * PAGE_BYTES as f64 <= binds;
        if late && self.pages > self.first && fits(self.first) && buffers >= 9.0 {
            return (self.pages - self.first, true);
        }
        (if self.pages > PAGES_A_PIECE && !fits(self.pages) { PAGES_A_PIECE } else { 0 }, false)
    }

    /// What a card gets of these that binds so much. Where the others may only come late, one that can't take them later has the first ones.
    pub fn on(&self, binds: f64, buffers: f64, late: bool) -> PoolSizes {
        let cut = self.only_late && !self.first_piece(binds, buffers, late).1;
        PoolSizes { pages: if cut { self.pages.min(self.first) } else { self.pages }, ..*self }
    }

    /// Tiles that aren't there at first, and come once somebody needs them: `Pools::grow_tiles`.
    pub fn late_tiles(&self) -> u32 {
        self.tiles.saturating_sub(self.tiles_first)
    }

    /// Blocks of the plants' maps that there is room for.
    pub fn map_blocks(&self) -> u32 {
        self.field_words.saturating_sub(FIELD_MAPS) / FIELD_BLOCK_WORDS
    }

    pub fn aims(&self) -> u32 {
        self.aims.max(self.triangles())
    }

    /// A phone's pools, or those of low graphics: what looks plainer or comes later there may do so. Never a lean computer's, however few
    /// pages it has: with 24,000 it had a phone's meadows, whose flowers lose their petals 2 m off.
    pub fn is_few(&self) -> bool {
        !self.trials.lean && self.pages <= Self::SMALL.pages
    }

    /// A computer's pools, however many pages the address asks for. Only these have trunks that hide, and a longer list of aims.
    pub fn is_large(&self) -> bool {
        self.aims > 0
    }

    /// The most that has to be bound at once, and lie in one buffer. `first`: `first_piece`.
    pub fn biggest(&self, first: u32) -> f64 {
        let pages = first.max(self.pages - first);
        (pages as f64 * PAGE_BYTES as f64).max(self.indices as f64 * 4.0)
    }

    /// Every buffer that is made at the start and never grows, with its rows and the bytes of each. `Pools::new` takes its
    /// sizes from here and from nowhere else, and `MARKS` says what they may come to.
    pub fn buffers(&self) -> [Room; 31] {
        let room = |name, rows, each: usize| Room { name, rows, each: each as u32 };
        let steps = STEP_BYTES as usize;
        // Smaller sizes have no trunks that hide.
        let large = self.is_large();
        let trunks = if large { 2 * HIDE_SLOTS as u32 * HIDE_ROOM as u32 } else { 0 };
        [
            room("pages", self.pages, PAGE_BYTES as usize),
            room("indices", self.indices, 4),
            room("model parts", self.parts, size_of::<PartRow>()),
            room("fields", self.field_words, 4),
            room("instances", self.instances, size_of::<InstanceRow>()),
            room("seen", self.seen, size_of::<SeenRow>()),
            room("placed", self.placed, size_of::<PlacedRow>()),
            room("copies", self.spots, 16),
            room("cut", self.entries, size_of::<EntryRow>()),
            room("cut tables", self.table_words(), 4),
            room("copies' parts", self.chores, 16),
            room("order in the lists", ORDER_CLEARED + self.seen, 4),
            room("spaces", self.spaces, size_of::<ZoneRow>()),
            room("texture table", self.tex_table, 4),
            room("materials", self.materials, size_of::<MaterialRow>()),
            room("lamps", self.lamps, size_of::<LampRow>()),
            room("field jobs", self.jobs, size_of::<FieldJob>()),
            room("lists", LIST_WORDS, 4),
            room("live values", self.live, 4),
            room("draws", self.draw_lists, size_of::<DrawArgs>()),
            room("frame", 1, size_of::<FrameRow>()),
            room("copies step", 1, steps),
            room("parts step", 1, steps),
            room("clusters step", 1, steps),
            room("fill step", 1, steps),
            room("fresh steps", 3, steps),
            room("second round", 1, 32),
            room("hiders", if large { HIDERS } else { FEW_HIDERS }, size_of::<PlacedRow>()),
            room("trunks", if large { WARM_CLUSTERS + trunks } else { 0 }, size_of::<SeenRow>()),
            room("trunks' indices", trunks * HIDE_INDICES as u32, 4),
            room("tiles", self.tiles, TILE_BYTES as usize),
        ]
    }

    /// The row of [`PoolSizes::buffers`] with this name.
    pub fn room(&self, name: &str) -> Room {
        *self.buffers().iter().find(|r| r.name == name).unwrap_or_else(|| panic!("no buffer is called {name}"))
    }

    pub fn bytes(&self) -> u64 {
        self.buffers().iter().map(Room::bytes).sum()
    }

    /// The same with the tiles of numbers, which come later or never.
    pub fn most_bytes(&self) -> u64 {
        self.bytes() + self.numbers as u64 * TILE_BYTES as u64
    }
}

/// One buffer of [`PoolSizes::buffers`], or the texture of all tiles.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Room {
    pub name: &'static str,
    pub rows: u32,
    /// Bytes.
    pub each: u32,
}

impl Room {
    pub fn bytes(&self) -> u64 {
        self.rows as u64 * self.each as u64
    }
}

/// Skies that can blend into each other: four zones meet at a corner.
pub const SKIES: usize = 4;

/// One of the skies the camera sees.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct SkyView {
    /// The space it belongs to.
    pub space: u32,
    /// Parameters and textures of that space's own sky shader, if it has one.
    pub material: u32,
    /// The middle of its zone, in metres from the middle of the camera's cell.
    pub from: [f32; 2],
    /// All of them together make 1. The first is never 0, and after a 0 comes nothing.
    pub share: f32,
    /// The haze of its zone, as it lies on what stands past the border: its share, density, metres where it starts, and
    /// metres over y 0 to which it stands. The share is 0 for nearly every zone.
    pub beyond: [f32; 4],
    /// The row of `space`, as the card has it. Only read where `beyond` counts.
    pub row: ZoneRow,
}

/// How much of what lies below it each zone's own sky covers, one after the other, so that in the end all of them have their share, and
/// the world's sky the rest. The last row of `View::heaven` says of each: 1 it shows below the horizon, -1 everywhere, 0 nowhere.
pub fn cover_of(view: &View) -> [f32; SKIES] {
    let shows = view.heaven[9];
    let mut below = 1.0;
    let mut out = [0.0; SKIES];
    for i in (0..SKIES).rev().filter(|&i| shows[i] != 0.0) {
        let share = view.skies[i].share.clamp(0.0, 1.0);
        out[i] = shows[i] * if below > 1e-4 { (share / below).min(1.0) } else { 0.0 };
        below -= share;
    }
    out
}

/// What waits in front of the sky until it has its right shape.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Mist {
    /// From where it was hidden: a cell, and metres in it. That goes on being so wherever the camera is.
    pub cell: [i32; 2],
    pub eye: Vec3,
    /// The first of 16 x 16 cells, and row by row to the south how much mist lies on the zone in each: a byte, 255
    /// being nothing but sky.
    pub first: [i32; 2],
    pub amounts: [[u32; 4]; 16],
}

/// Where the camera is and how it looks.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct View {
    pub cell: [i32; 2],
    /// Metres inside the cell.
    pub pos: Vec3,
    pub rotation: Quat,
    /// Top to bottom, in radians.
    pub fov_y: f32,
    pub near: f32,
    pub skies: [SkyView; SKIES],
    /// The code of their look, from [`Looks::sky`].
    pub sky_look: f32,
    /// The world's one sky: see `Heaven`. Its last row is the renderer's.
    pub heaven: Heaven,
    /// `AIR`, or other numbers in its place. 0 throughout: none.
    pub air: Air,
    /// None if there is none anywhere.
    pub mist: Option<Mist>,
    /// Seconds.
    pub time: f32,
    /// The real shaders are fully in at `.0` metres and gone at `.1`.
    pub blend: (f32, f32),
    /// For test tools: marks sky that shows through where there should be land. Holds the
    /// first and last cell of the land.
    pub holes: Option<([i32; 2], [i32; 2])>,
    /// Metres of reach for each metre of error: how far off detail is still worth having.
    pub reach: f32,
    /// `stream::Softness`: how much less that is when not everything fits.
    pub soft: [f32; 3],
    /// The same for plants in fields, and how much further out than usual all of them stand.
    pub plants: (f32, f32),
    /// So many pixels wide the blades of plants in fields are at least.
    pub blades: f32,
    /// To find out what costs what: 1 hides the zones' own shapes, 2 the copies of models, 3 both.
    /// Then how many zones away anything may be, 0 for all.
    pub test: (u32, u32),
    /// For tests, how trees stand that nothing replaces: 0 is as always. Else 1 + how much of their width
    /// is there, in hundredths, and + 128 to paint them red.
    pub crowns: u32,
    /// For test tools: every pixel gets a colour that names its shape, instead of its light.
    pub names: bool,
    /// For test tools: cyan where a zone's own shader would draw without its near page.
    pub show_missing: bool,
    /// Signs keep their own look as far as 240 m: `wgsl::signs`.
    pub signs_far: bool,
    /// The same with a fault on purpose: one near page of twenty counts as missing.
    pub lose_near: bool,
    /// For test tools: how far from the camera detail is judged from, in metres.
    pub detail_from: Vec3,
    /// The share of their distances to which copies stand that nothing coarser replaces: 1, or less where not all of them
    /// find room. See thin.rs of the client.
    pub copies_to: f32,
    /// Metres up to which every thing in view is wholly there that a plain shape stands in for from afar: nearer than that, and
    /// than its author says, such a shape isn't drawn. 0 draws them all. `stream::Brain::whole_to`.
    pub whole_to: f32,
    /// Leave out what near ground and buildings hide. The picture is the same without.
    pub hiding: bool,
    /// Where `Setup::passes` allows it, and only with `hiding`: draw this world in two passes. The picture is the same.
    pub two_passes: bool,
    /// Trunks, rocks and houses hide things too: the least radius of one as a share of half the screen's height. None: only the
    /// land does.
    pub trunks: Option<f32>,
    /// To the sun of a zone that takes its shadows from the shadow picture, as its `ZoneRow` has it. None: no such picture.
    pub sun: Option<Vec3>,
    /// Which of the world's suns that is, counted from 1: zones with another one throw shadows into the picture only from their rim, `CellRow::throws`.
    pub sun_number: u32,
    /// From how many metres towards that sun things still throw a shadow: `sun::ABOVE`, or less where that zone says so.
    pub sun_from: f32,
    /// How much that picture counts beside the baked sun, from 0 to 1. It is drawn for one zone's sun, so past a border it goes
    /// over to the next zone's in a single picture, and nobody sees that while it counts for nothing.
    pub sun_there: f32,
    /// For test tools: draw that picture anew each time.
    pub sun_always: bool,
    /// Pixels each way of the shadow picture.
    pub sun_edge: u32,
    /// How strong the dark lines are where things meet, 1 is plain. 0: none, and the picture is as without them.
    pub contact: f32,
    /// Where the camera is has shafts of sun: the way to that sun, and how strong they are. Needs bloom.
    pub shafts: Option<(Vec3, f32)>,
    /// Where the camera is has sunbeams in the air. Needs bloom, and `sun`.
    pub beams: Option<Beams>,
    /// Metres from the camera down to the ground, more or less, and 0 for whoever is on foot: from high up that
    /// picture is of less use.
    pub high: f32,
    /// A picture to compare, or from elsewhere than the last one: a zone's lens takes it whole and doesn't follow slowly.
    pub settle: bool,
}

/// `ws_haze_below` in shade.wgsl.
fn haze_below(y: f32, top: f32) -> f32 {
    let up = (y - top * 0.5).clamp(0.0, top * 0.5);
    y.min(top * 0.5) + up - up * up / top
}

/// Is a zone's haze so thick that along the zone's width, on level ground, less is left than `ws_beyond` shows any of?
fn hides_all(z: &ZoneRow) -> bool {
    let depth = z.fog[3] * (CELL_METRES - z.sun_dir[3]).max(0.0);
    (-depth * depth - z.sky_zenith[3] * CELL_METRES).exp().max(z.amb_up[3]) < 0.002
}

impl FrameRow {
    /// For low graphics, after `hazes`: says in `haze_at[i].w` whose haze gives the sky back where it hides all, instead of
    /// whether the eye is inside. Does anybody's? Only then somebody has to paint a picture of the sky.
    pub fn gives_sky(&mut self, skies: &[SkyView; SKIES]) -> bool {
        let mut any = false;
        for (s, at) in skies.iter().filter(|s| s.beyond[0] > 0.0).zip(&mut self.haze_at) {
            let gives = hides_all(&s.row);
            at[3] = gives as u32 as f32;
            any |= gives;
        }
        any
    }

    /// What `ws_beyond` needs to know of these skies for an eye at `cam_pos`: those of them whose haze lies on what stands past
    /// their border, one after another, and how many they are. Every pixel would come to the same.
    pub fn hazes(&mut self, skies: &[SkyView; SKIES]) {
        let [x, y, z, _] = self.cam_pos;
        let hazy = skies.iter().filter(|s| s.beyond[0] > 0.0);
        self.up[3] = hazy.clone().count() as f32;
        for (i, s) in hazy.enumerate() {
            let (eye, half) = ([x - s.from[0], z - s.from[1]], CELL_METRES * 0.5);
            let sides = [-half - eye[0], -half - eye[1], half - eye[0], half - eye[1]];
            let is_inside = sides[0] < 0.0 && sides[1] < 0.0 && sides[2] > 0.0 && sides[3] > 0.0;
            let ([r, g, b, _], [to_x, to_y, to_z, _]) = (s.row.fog, s.row.sun_dir);
            self.beyond[i] = s.beyond;
            self.haze_at[i] = [s.from[0], s.from[1], haze_below(y, s.beyond[3]), is_inside as u32 as f32];
            self.haze_sides[i] = sides;
            self.haze_light[i] = [r, g, b, s.row.sun_col[3]];
            self.haze_warm[i] = s.row.sun_fog;
            self.haze_sun[i] = [to_x, to_y, to_z, s.row.amb_up[3]];
            self.haze_low[i] = [s.row.sky_zenith[3], s.row.sky_horizon[3], 0.0, 0.0];
        }
    }
}

impl View {
    /// Fills the shader's record. The world is drawn relative to the camera, so nothing
    /// loses precision far from the centre. Depth is reversed: 1 is near, 0 is infinity.
    pub fn row(&self, width: u32, height: u32) -> FrameRow {
        let aspect = width as f32 / height as f32;
        let f = 1.0 / (self.fov_y * 0.5).tan();
        let proj = Mat4::from_cols(
            Vec4::new(f / aspect, 0.0, 0.0, 0.0),
            Vec4::new(0.0, f, 0.0, 0.0),
            Vec4::new(0.0, 0.0, 0.0, -1.0),
            Vec4::new(0.0, 0.0, self.near, 0.0),
        );
        let view_proj = proj * Mat4::from_quat(self.rotation.conjugate());
        let r = view_proj.transpose();
        let (x, y, w) = (r.x_axis, r.y_axis, r.w_axis);
        // The front plane sits at the eye, which is a little safe.
        let planes = [w + x, w - x, w + y, w - y, w].map(|p| (p / p.truncate().length()).into());
        let axis = |v: Vec3, scale: f32| -> [f32; 4] { (self.rotation * v * scale).extend(0.0).into() };
        let (first, last) = self.holes.unwrap_or_default();
        let edge = |cell: i32, i: usize, side: f32| {
            ((cell - self.cell[i]) as f32 + side) * CELL_METRES - [self.pos.x, self.pos.z][i]
        };
        let world = [
            edge(first[0], 0, -0.5),
            edge(first[1], 1, -0.5),
            edge(last[0], 0, 0.5),
            edge(last[1], 1, 0.5),
        ];
        let mut row = FrameRow {
            view_proj: view_proj.to_cols_array_2d(),
            planes,
            cam_pos: self.pos.extend(self.time).into(),
            cam_cell: [
                self.cell[0],
                self.cell[1],
                self.names as i32,
                self.holes.is_some() as i32
                    | (self.show_missing as i32) << 1
                    | (self.lose_near as i32) << 2
                    | (self.signs_far as i32) << 3,
            ],
            screen: [
                width as f32,
                height as f32,
                1.0 / width as f32,
                1.0 / height as f32,
            ],
            blend: [self.blend.0, self.blend.1, self.sky_look, 0.0],
            right: Vec4::from(axis(Vec3::X, aspect / f)).with_w(1.0 / self.copies_to).into(),
            up: Vec4::from(axis(Vec3::Y, 1.0 / f)).into(),
            forward: (self.rotation * Vec3::NEG_Z).extend(self.near).into(),
            world,
            cut: [
                self.reach,
                self.plants.1,
                self.plants.0,
                (self.test.0 | self.test.1 << 2) as f32,
            ],
            soft: [self.soft[0], self.soft[1], self.soft[2], 0.0],
            counts: [0; 4],
            detail: self.detail_from.extend(self.crowns as f32).into(),
            skies: self
                .skies
                .map(|s| [s.space as f32, s.material as f32, s.from[0], s.from[1]]),
            mist_from: self
                .mist
                .map_or([0; 4], |m| [m.first[0], m.first[1], 1, 0]),
            mist_eye: self.mist.map_or([0.0, 0.0, 0.0, self.blades], |m| {
                let [x, z] =
                    [0, 1].map(|k| (m.cell[k] - self.cell[k]) as f32 * CELL_METRES);
                (Vec3::new(x, 0.0, z) + m.eye - self.pos).extend(self.blades).into()
            }),
            mist: self.mist.map_or([[0; 4]; 16], |m| m.amounts),
            sun: [[0.0; 4]; 4],
            strips: [[0.0; 4]; STRIPS],
            beyond: [[0.0; 4]; SKIES],
            copies: [self.whole_to, 0.0, 0.0, 0.0],
            haze_at: [[0.0; 4]; SKIES],
            haze_sides: [[0.0; 4]; SKIES],
            haze_light: [[0.0; 4]; SKIES],
            haze_warm: [[0.0; 4]; SKIES],
            haze_sun: [[0.0; 4]; SKIES],
            haze_low: [[0.0; 4]; SKIES],
            heaven: self.heaven,
            air: self.air,
        };
        row.heaven[9] = cover_of(self);
        row.hazes(&self.skies);
        row
    }

    /// `ws_sun` of shafts.wgsl for a picture of this size, or none where there are no shafts to be seen: with the sun behind one, or
    /// where the zone has none. They come and go softly as one turns, and are weaker for whoever looks right into the sun.
    pub fn shafts_row(&self, [width, height]: [u32; 2]) -> Option<[[f32; 4]; 2]> {
        let (to_sun, strength) = self.shafts?;
        let step = |from: f32, to: f32, x: f32| {
            let t = ((x - from) / (to - from)).clamp(0.0, 1.0);
            t * t * (3.0 - 2.0 * t)
        };
        let ahead = to_sun.dot(self.rotation * Vec3::NEG_Z);
        let strength = 1.6 * strength * step(0.05, 0.5, ahead) * (1.0 - 0.5 * step(0.55, 0.92, ahead));
        if strength.is_nan() || strength <= 0.0 {
            return None;
        }
        let row = self.row(width, height);
        let at = Mat4::from_cols_array_2d(&row.view_proj) * to_sun.extend(0.0);
        let [x, y] = [0.5 + 0.5 * at.x / at.w, 0.5 - 0.5 * at.y / at.w];
        let [width, height] = [width, height].map(|n| n as f32);
        Some([[x, y, strength, width / height], [width, height, self.near, 0.0]])
    }

    /// `ws_contact_row` of contact.wgsl for a picture so many pixels high, `share` of which has come in.
    pub fn contact_row(&self, share: f32, height: u32) -> [f32; 4] {
        [self.contact * share, self.near, height as f32 / (2.0 * (self.fov_y * 0.5).tan()), 0.0]
    }

    /// Can the haze of a zone in view hide what stands past its border so well that the sky shows there? `ws_beyond` lets it in
    /// where less than 0.015 is left. A zone whose haze always leaves more never reads the sky's picture.
    pub fn may_show_sky(&self) -> bool {
        self.skies.iter().any(|s| s.beyond[0] > 0.0 && s.row.amb_up[3] < 0.016)
    }

    /// For `wgsl/warp.wgsl`: takes (x, y, 1, depth) of a pixel in the picture `old` was drawn for to x, y and w in this one.
    pub fn moves_from(&self, old: &View, width: u32, height: u32) -> [[f32; 4]; 4] {
        let (now, old_row) = (self.row(width, height), old.row(width, height));
        let to_clip = Mat4::from_cols_array_2d(&now.view_proj);
        let cells = [0, 1].map(|k| (self.cell[k] - old.cell[k]) as f32 * CELL_METRES);
        let step = Vec3::new(cells[0], 0.0, cells[1]) + self.pos - old.pos;
        let axis = |v: [f32; 4]| Vec3::new(v[0], v[1], v[2]) * old.near;
        let mut moves = [axis(old_row.right), axis(old_row.up), axis(old_row.forward), -step].map(|v| {
            let c = to_clip * v.extend(0.0);
            [c.x, c.y, 0.0, c.w]
        });
        moves[0][2] = self.near;
        moves
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// 527 things and 3,449 trees were once 34.5 M triangles, and detail went down for them.
    #[test]
    fn what_steers_detail_is_what_the_lists_draw() {
        let mut args = [DrawArgs::default(); 6 + NOTES];
        for (i, a) in args[..6].iter_mut().enumerate() {
            a.count = 3 * 100_000 * (i as u32 + 1) / 3;
        }
        args[6] = DrawArgs { count: 11, instances: 12, first: 13, base: 14, first_instance: 15 };
        args[7] = args[6];
        args[8] = DrawArgs { first_instance: 527 << 16 | 3_449, base: 0x3fff_ffff, ..args[6] };
        let lists: u32 = args[..6].iter().map(|a| a.count / 3).sum();
        assert_eq!(drawn(&args, true), lists);
        // Where there may be a first pass that word is what it drew.
        args[8].first_instance = 5_000;
        assert_eq!(drawn(&args, false), lists + 5_000);
    }

    #[test]
    fn copies_keep_their_share_of_a_full_list() {
        let trials = Trials { lean: true, tight: true, most: 850, ..Default::default() };
        let lean = PoolSizes { trials, ..PoolSizes::LAPTOP }.lean();
        let (plants, goal) = (150_000, 0.9 * LEAN_WORLD as f32);
        let rest = lean.for_world(plants);
        // The land may have half of what plants leave where not all fits, however few copies are drawn beside it.
        let land = (LEAN_LAND * rest) as u32;
        assert!((lean.told_lean(plants, land, 0, true) - goal).abs() < 2.0);
        assert!(lean.told_lean(plants, 680_000, 12_288, true) > 1.5 * goal, "the Village, 30 December");
        // How many copies fill it is all the same, and where all fits they count.
        assert_eq!(lean.told_lean(plants, land, 300_000, true), lean.told_lean(plants, land, 0, true));
        // What they don't take is the land's, and then the list is full but for a twentieth.
        let few = 80_000;
        assert!((lean.told_lean(plants, rest as u32 - few, few, false) - goal).abs() < 2.0);
        assert!((plants as f32 + rest) / 850_000.0 > 0.94);
        // The Village with a list of 1.3 million: at a quarter of its detail the land had half of its room, and stayed there.
        let longer = PoolSizes { trials: Trials { most: 1_300, ..trials }, ..PoolSizes::LAPTOP }.lean();
        assert!(longer.told_lean(227_328, 350_208, 88_064, false) < 0.45 * goal);
    }

    #[test]
    fn only_computers_have_the_larger_table_of_parts() {
        let all = [PoolSizes::LAPTOP, PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::PHONE, PoolSizes::IPHONE, PoolSizes::TINY];
        assert_eq!(all.map(|s| s.part_shapes), [294_912, 294_912, 147_456, 147_456, 147_456, 147_456]);
        assert_eq!(all.map(|s| s.parts_seated()), [0, 0, 1, 1, 1, 1].map(|k: usize| PARTS_SEATED[k]));
        // What it costs, and that `bytes` counts it.
        let before = PoolSizes { part_shapes: 147_456, ..PoolSizes::LAPTOP };
        assert_eq!(PoolSizes::LAPTOP.bytes() - before.bytes(), 2_949_120);
    }

    pub(crate) fn view() -> View {
        View {
            cell: [3, -2],
            pos: Vec3::new(10.0, 20.0, 30.0),
            rotation: Quat::from_rotation_y(0.7) * Quat::from_rotation_x(-0.3),
            fov_y: 60f32.to_radians(),
            near: 0.1,
            skies: Default::default(),
            sky_look: 0.0,
            heaven: Default::default(),
            air: Default::default(),
            mist: None,
            time: 0.0,
            blend: (160.0, 240.0),
            holes: None,
            reach: 1000.0,
            soft: [1.0, 0.0, 1.0],
            plants: (1000.0, 1.0),
            blades: 0.0,
            test: (0, 0),
            crowns: 0,
            names: false,
            show_missing: false,
            signs_far: false,
            lose_near: false,
            detail_from: Vec3::ZERO,
            copies_to: 1.0,
            whole_to: 0.0,
            hiding: true,
            two_passes: false,
            trunks: None,
            sun: None,
            sun_number: 1,
            sun_from: crate::sun::ABOVE,
            sun_there: 1.0,
            sun_always: false,
            sun_edge: 4096,
            contact: 0.0,
            shafts: None,
            beams: None,
            high: 0.0,
            settle: false,
        }
    }

    #[test]
    fn shafts_come_from_where_the_sun_stands_and_never_from_behind() {
        let look = |rotation: Quat, to_sun: Vec3| {
            View { rotation, shafts: Some((to_sun.normalize(), 1.0)), ..view() }.shafts_row([800, 400])
        };
        let ahead = look(Quat::IDENTITY, Vec3::NEG_Z).unwrap();
        assert!((ahead[0][0] - 0.5).abs() < 1e-5 && (ahead[0][1] - 0.5).abs() < 1e-5, "{ahead:?}");
        assert!((ahead[0][2] - 0.8).abs() < 1e-5 && ahead[0][3] == 2.0 && ahead[1] == [800.0, 400.0, 0.1, 0.0]);
        let [aside, ..] = look(Quat::IDENTITY, Vec3::new(0.3, 0.2, -1.0)).unwrap();
        assert!(aside[0] > 0.5 && aside[1] < 0.5, "to the right and up: {aside:?}");
        assert!(look(Quat::IDENTITY, Vec3::Z).is_none() && view().shafts_row([800, 400]).is_none());
        // Turning away from it, nothing is ever suddenly there.
        let mut last = 0.0;
        for i in 0..=1800 {
            let turn = Quat::from_rotation_y((180.0 - i as f32 * 0.1).to_radians());
            let now = look(turn, Vec3::NEG_Z).map_or(0.0, |r| r[0][2]);
            assert!((now - last).abs() < 0.01, "{i}: {last} {now}");
            last = now;
        }
    }

    #[test]
    fn a_moved_picture_puts_a_place_where_a_new_one_would() {
        let old = view();
        let rotation = Quat::from_rotation_y(0.72) * Quat::from_rotation_x(-0.29);
        let now = View { cell: [3, -1], pos: old.pos + Vec3::new(0.4, 0.1, -0.6 - CELL_METRES), rotation, ..old };
        let moves = Mat4::from_cols_array_2d(&now.moves_from(&old, 390, 699));
        // From the eye of `old`: what is near, what is far, and the sky, which is nowhere.
        for (ahead, w) in [(3.0, 1.0), (800.0, 1.0), (1.0, 0.0)] {
            let place = old.rotation * Vec3::new(0.2, -0.3, -1.0) * ahead;
            let shown = |view: &View, from: Vec3| Mat4::from_cols_array_2d(&view.row(390, 699).view_proj) * (place - from * w).extend(w);
            let before = shown(&old, Vec3::ZERO);
            let after = shown(&now, Vec3::new(0.4, 0.1, -0.6));
            let to = moves * Vec4::new(before.x / before.w, before.y / before.w, 1.0, before.z / before.w);
            for (a, b) in [(to.x / to.w, after.x / after.w), (to.y / to.w, after.y / after.w)] {
                assert!((a - b).abs() < 1e-4, "{a} is not {b} at {ahead} m");
            }
        }
    }

    /// Without a card: what the shader gets, and that it asks for it before anything else. tests/beyond.rs and tests/haze.rs
    /// show the pixels, where there is a card.
    #[test]
    fn a_view_without_haze_past_a_border_gets_the_numbers_it_always_got() {
        let plain_view = view();
        let plain = plain_view.row(1920, 1080);
        assert_eq!((plain.up[3].to_bits(), plain.beyond.map(|b| b.map(f32::to_bits))), (0, [[0; 4]; SKIES]));
        let mut dark = view();
        let fog = ZoneRow { fog: [0.1, 0.2, 0.4, 0.02], sun_col: [0.0, 0.0, 0.0, 1.15], amb_up: [0.0, 0.0, 0.0, 0.2], ..Default::default() };
        // The first sky is another zone's, as on the way out.
        dark.skies[1] = SkyView { from: [CELL_METRES, 0.0], beyond: [0.5, 0.02, 0.0, 120.0], row: fog, ..dark.skies[1] };
        let mut row = dark.row(1920, 1080);
        assert_eq!((row.up[3], row.beyond[0]), (1.0, [0.5, 0.02, 0.0, 120.0]));
        assert_eq!((row.haze_light[0], row.haze_sun[0]), ([0.1, 0.2, 0.4, 1.15], [0.0, 0.0, 0.0, 0.2]));
        let [x, _, z] = dark.pos.to_array();
        assert_eq!(row.haze_sides[0], [CELL_METRES * 0.5 - x, CELL_METRES * -0.5 - z, CELL_METRES * 1.5 - x, CELL_METRES * 0.5 - z]);
        assert_eq!((row.haze_at[0][..2].to_vec(), row.haze_at[0][3]), (vec![CELL_METRES, 0.0], 0.0));
        // A fifth of everything stays in this haze, so no sky is ever behind it.
        assert!(!plain_view.may_show_sky() && !dark.may_show_sky());
        dark.skies[1].row.amb_up[3] = 0.0;
        assert!(dark.may_show_sky());
        // Nothing else in the row knows of it but where its sky stands.
        row.skies = plain.skies;
        row.hazes(&[SkyView::default(); SKIES]);
        (row.beyond, row.haze_at, row.haze_sides) = (plain.beyond, plain.haze_at, plain.haze_sides);
        (row.haze_light, row.haze_sun) = (plain.haze_light, plain.haze_sun);
        assert_eq!(bytemuck::bytes_of(&row), bytemuck::bytes_of(&plain));
        let shade = include_str!("wgsl/shade.wgsl");
        assert!(shade.contains("fn ws_beyond(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {\n  if (ws_frame.up.w == 0.0) { return color; }\n"));
        // The haze itself is the same sum as before it had a name. Without one air for the world its tone is 1.
        assert!(shade.contains("  if (!ws_has_air || ws_frame.air[0].x <= 0.0 || z.air.y <= 0.0) { return vec4f(1.0); }\n"));
        // And a zone that asks for nothing of the world's air gets just that sum.
        let fog = shade.split("\nfn ws_fog(").nth(1).unwrap().lines().nth(1).unwrap();
        assert_eq!(fog, "  if (!ws_has_air || ws_frame.air[0].x <= 0.0 || all(z.air <= vec4f(0.0))) { return ws_own_fog(color, p, z); }");
        assert!(shade.contains("  return max(exp(-depth * depth - low), least);\n"));
        assert!(shade.contains("  return ws_beyond(mix(ws_fog_color(p.view, z) * tone.rgb, color, ws_left(depth * tone.w, low * tone.w, z.amb_up.w)), p, z);\n"));
    }

    /// Low graphics ask for the sky only behind a haze that nothing is seen through, and for no other is it painted. These are the
    /// numbers of the three zones that have one past their border: a fen at night, a misty wood where 0.0147 is left across it, and
    /// a clear evening. The wood looks right without, also in its corners, from where less is left along the diagonal. So whoever
    /// moves the limit has to look at all three again.
    #[test]
    fn low_graphics_ask_for_the_sky_only_in_a_thick_haze() {
        let of = |density: f32, low: f32, least: f32| {
            let row = ZoneRow { fog: [0.1, 0.2, 0.4, density], sky_zenith: [0.0, 0.0, 0.0, low], sky_horizon: [0.0, 0.0, 0.0, 50.0], amb_up: [0.0, 0.0, 0.0, least], ..Default::default() };
            SkyView { beyond: [0.5, density, 0.0, 120.0], row, ..Default::default() }
        };
        let (fen, wood, evening, none) = (of(0.02, 0.0, 0.0), of(0.0024, 0.00426, 0.0), of(0.000_58, 3.545e-6, 0.14), SkyView::default());
        let asks = |skies: [SkyView; SKIES]| {
            let mut row = View { skies, ..view() }.row(1920, 1080);
            let any = row.gives_sky(&skies);
            (any, row.haze_at.map(|at| at[3]))
        };
        assert_eq!(asks([none, fen, none, none]), (true, [1.0, 0.0, 0.0, 0.0]));
        for skies in [[none; SKIES], [wood, none, none, none], [none, evening, none, none], [wood, evening, none, none]] {
            assert_eq!(asks(skies), (false, [0.0; SKIES]));
        }
        // On the road between two of them each keeps its own.
        assert_eq!(asks([none, wood, fen, evening]), (true, [0.0, 1.0, 0.0, 0.0]));
    }

    #[test]
    fn the_picture_of_the_ground_is_read_as_the_format_says() {
        use format::types::{GROUND_BANDS, GROUND_CELL, cluster_flags};
        let shade = include_str!("wgsl/shade.wgsl");
        for [from, to] in GROUND_BANDS {
            let step = format!("smoothstep({from:.1}, {to:.1}, dist)");
            assert_eq!(shade.matches(&step).count(), 1, "{step}");
        }
        let code = concat!(
            include_str!("wgsl/world.wgsl"),
            include_str!("wgsl/entry.wgsl")
        );
        for line in [
            format!("const HAS_UV = {}u;", cluster_flags::HAS_UV),
            format!("const BAKED = {:#x}u;", format::BAKED),
            format!("const CELL = {GROUND_CELL};"),
        ] {
            assert!(code.contains(&line), "{line}");
        }
    }

    #[test]
    fn the_card_has_as_many_sheets_as_we_think() {
        let code = include_str!("wgsl/cut.wgsl");
        for line in [
            format!("const SHEETS = {SHEETS}u;"),
            format!("const IN_ORDER = {SHEETS_IN_ORDER}u;"),
            format!("const BUCKETS = {BUCKETS}u;"),
            format!(
                "const RINGS = {}u;",
                LIST_WORDS - 263 - 4 * SHEETS - LIST_STEPS
            ),
        ] {
            assert!(code.contains(&line), "{line}");
        }
    }

    #[test]
    fn an_average_of_looks_gives_itself_away() {
        let codes: Vec<u32> = (0..32).map(|n| Looks::code_of(n) as u32).collect();
        assert!(codes.iter().all(|&c| c <= 2048), "not exact in 16 bits");
        // All the ways four samples can be mixed.
        for a in 0..32 {
            for b in a..32 {
                for c in b..32 {
                    for d in c..32 {
                        let four = [a, b, c, d].map(|i| codes[i]);
                        let sum: u32 = four.iter().sum();
                        let mixed =
                            !sum.is_multiple_of(4) || codes.binary_search(&(sum / 4)).is_err();
                        assert!(mixed || a == d, "{four:?}");
                    }
                }
            }
        }
    }

    #[test]
    fn equal_looks_share_a_code_and_too_many_are_no_error() {
        let mut looks = Looks::default();
        let first = looks.code(3, 0.5);
        assert_ne!(looks.code(4, 0.5), first);
        assert_eq!(looks.code(3, 0.5), first);
        for i in 0..60 {
            looks.code(1, i as f32 / 63.0);
        }
        let code = looks.code(4, 0.9);
        let row = looks.rows.iter().find(|r| r[2] == code).unwrap();
        assert_eq!(row[0], 4.0);
        // Two that differ only in where their glow begins are two.
        let mut more = Looks::default();
        let (plain, high) = (more.code(1, 0.5), more.code_from(1, 0.5, 3.0));
        assert!(plain != high && more.code_from(1, 0.5, 3.0) == high && more.code(1, 0.5) == plain);
        assert_eq!((more.rows[0][3], more.rows[1][3]), (0.0, 3.0));
        // The world's sky has a look like any other, and says which.
        assert_eq!(looks.sky(code), code);
        assert_eq!(looks.rows[looks.sky_row() as usize][2], code);
        // The dark frame of two zones, by their shares. One without any only makes the other's weaker.
        let none = ([0.0; 2], 0.0);
        assert!(looks.frame([([0.4, 0.2], 0.75), ([0.0, 0.0], 0.25), none, none]));
        assert!((looks.rows[LOOKS][2] - 0.3).abs() < 1e-6 && (looks.rows[LOOKS][3] - 0.2).abs() < 1e-6);
        assert!(!looks.frame([([0.4, 0.2], 0.75), ([0.0, 0.0], 0.25), none, none]));
        // The wide glow stands beside them, and neither writes over the other.
        assert!(looks.wide() == 0.0 && looks.set_wide(0.5) && !looks.set_wide(0.5));
        looks.sky(code);
        assert!(looks.wide() == 0.5 && (looks.rows[LOOKS][3] - 0.2).abs() < 1e-6);
    }

    /// On the way over a border the shares change in every picture, and each of those writes had closed the lens again.
    #[test]
    fn how_far_a_lens_is_open_outlasts_a_change_of_the_looks() {
        let mut looks = Looks::default();
        let mut card = [9.0f32; (LOOKS + SKIES) * 4];
        let write = |looks: &Looks, card: &mut [f32], holds| {
            looks.pieces(holds).for_each(|(at, p)| card[at as usize..][..p.len()].copy_from_slice(p));
        };
        write(&looks, &mut card, false);
        assert_eq!((&card[..], card[OPENING]), (looks.rows.as_flattened(), 0.0));
        card[OPENING] = 1.4;
        looks.set_wide(0.7);
        write(&looks, &mut card, true);
        assert_eq!((card[OPENING], card[(LOOKS + 1) * 4 + 2]), (1.4, 0.7));
        card[OPENING] = 0.0;
        assert_eq!(&card[..], looks.rows.as_flattened(), "and nothing else is left out");
    }

    #[test]
    fn a_lens_goes_by_the_share_of_the_sky() {
        let own = Lens {
            exposure: 1.7,
            key: 0.05,
            share: 0.5,
            most: 1.5,
        };
        let none = (None, 0.0);
        let mut looks = Looks::default();
        assert!(!looks.set_lens([(None, 1.0), none, none, none]));
        assert!(looks.set_lens([(None, 0.75), (Some(own), 0.25), none, none]));
        let near = looks.lens.unwrap();
        assert!((near.exposure - 1.7).abs() < 1e-5 && (near.key - 0.05).abs() < 1e-6);
        assert!((near.share - 0.125).abs() < 1e-6 && near.most == 1.5);
        assert_eq!(looks.rows, Looks::default().rows, "nobody else's numbers");
        assert!(!looks.set_lens([(None, 0.75), (Some(own), 0.25), none, none]));
        // The first reading counts whole, and an hour away no more than a tenth of a second.
        assert_eq!(own.row([1.0; 2], None, 1)[6..], [1.0; 2]);
        assert_eq!(own.row([1.0; 2], Some(3600.0), 1), own.row([1.0; 2], Some(0.1), 1));
        assert_eq!(own.row([1.0; 2], Some(0.0), 1)[6..], [0.0; 2]);
    }

    #[test]
    fn depth_is_reversed_and_never_runs_out() {
        let m = Mat4::from_cols_array_2d(&view().row(1600, 900).view_proj);
        let forward = view().rotation * Vec3::NEG_Z;
        let depth = |metres: f32| {
            let c = m * (forward * metres).extend(1.0);
            c.z / c.w
        };
        assert!((depth(0.1) - 1.0).abs() < 1e-4);
        assert!(depth(100.0) > depth(60_000.0) && depth(60_000.0) > 0.0);
    }

    #[test]
    fn planes_agree_with_the_picture() {
        let row = view().row(1600, 900);
        let m = Mat4::from_cols_array_2d(&row.view_proj);
        let mut inside = 0;
        for i in 0..2000 {
            let a = i as f32;
            let p = Vec3::new((a * 1.7).sin(), (a * 2.3).cos(), (a * 0.9).sin()) * 50.0;
            let c = m * p.extend(1.0);
            let seen = c.w > 0.0 && c.x.abs() <= c.w && c.y.abs() <= c.w;
            let kept = row
                .planes
                .iter()
                .all(|q| Vec4::from(*q).dot(p.extend(1.0)) >= 0.0);
            assert_eq!(seen, kept, "{p}");
            inside += seen as u32;
        }
        assert!(inside > 50);
    }

    #[test]
    fn sky_axes_reach_the_corner() {
        let v = view();
        let row = v.row(1600, 900);
        let sum = |a: [f32; 4], b: [f32; 4]| Vec4::from(a) + Vec4::from(b);
        let corner = sum(row.forward, row.right) + Vec4::from(row.up);
        let c = Mat4::from_cols_array_2d(&row.view_proj) * corner.truncate().extend(1.0);
        assert!((c.x / c.w - 1.0).abs() < 1e-4 && (c.y / c.w - 1.0).abs() < 1e-4);
    }

    /// What the buffers of each size may come to, in MB of 1,000,000 bytes: what they came to when they last got smaller.
    /// Whoever needs more takes it from another row. A mark goes down with every cut, and up only by a decision that
    /// stands in docs/memory-plan.md.
    const MARKS: [(&str, PoolSizes, u64); 6] = [
        ("large", PoolSizes::LAPTOP, 1599),
        ("middle", PoolSizes::MIDDLE, 1345),
        ("small", PoolSizes::SMALL, 698),
        ("phone", PoolSizes::PHONE, 477),
        ("iphone", PoolSizes::IPHONE, 399),
        ("tiny", PoolSizes::TINY, 181),
    ];

    /// With fewer pages than usual a computer had no trunks that hide, and so drew 40 % more in the wood.
    #[test]
    fn fewer_pages_leave_a_computer_all_that_hides() {
        let large = |pages| PoolSizes { pages, ..PoolSizes::LAPTOP }.buffers().iter().filter(|r| r.name.contains("trunks") || r.name == "hiders").map(|r| r.rows).collect::<Vec<_>>();
        assert_eq!(large(48_000), large(PoolSizes::LAPTOP.pages));
        assert!(large(48_000).iter().all(|rows| *rows > 0));
        assert!(![PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::PHONE, PoolSizes::IPHONE].iter().any(PoolSizes::is_large));
    }

    #[test]
    fn only_a_computers_pool_on_a_fitting_card_gets_pages_later() {
        let [large, middle, iphone] = [PoolSizes::LAPTOP, PoolSizes::MIDDLE, PoolSizes::IPHONE];
        let mb = |n: f64| n * 1_048_576.0;
        assert_eq!(large.first_piece(mb(4_096.0), 10.0, true), (16_496, true));
        assert_eq!(large.biggest(16_496), mb(711.0));
        // Without room for a ninth buffer all lie in one, and where one holds too little, in two that are both there at once.
        assert_eq!(large.first_piece(mb(4_096.0), 8.0, true), (0, false));
        assert_eq!(large.first_piece(mb(4_096.0), 10.0, false), (0, false));
        assert_eq!(large.first_piece(mb(512.0), 10.0, true), (PAGES_A_PIECE, false));
        assert_eq!(large.first_piece(mb(800.0), 10.0, true), (16_496, true));
        // 500 MB at first and 844 in the end, and no zone is asked for more detail for it.
        assert_eq!(middle.first_piece(mb(512.0), 10.0, true), (22_000, true));
        assert_eq!((middle.biggest(22_000), middle.pages * 16 / 1_024, middle.rows()), (mb(500.0), 843, 1_280.0));
        // Never all of the middle's at once: whoever can't take the late ones later goes without. A large one has them from the start then.
        let has = |s: &PoolSizes, binds, buffers, late| s.on(mb(binds), buffers, late).pages;
        assert_eq!((has(&middle, 4_096.0, 10.0, true), has(&middle, 4_096.0, 8.0, true), has(&middle, 4_096.0, 10.0, false), has(&middle, 128.0, 10.0, true)), (54_000, 32_000, 32_000, 32_000));
        assert_eq!((has(&large, 4_096.0, 8.0, true), has(&large, 4_096.0, 10.0, false)), (large.pages, large.pages));
        for s in [PoolSizes::SMALL, iphone] {
            assert_eq!(s.on(mb(4_096.0), 8.0, false), s);
            assert_eq!(s.first_piece(mb(4_096.0), 10.0, true), (0, false));
        }
        assert_eq!(middle.first_piece(mb(128.0), 10.0, true), (PAGES_A_PIECE, false));
        assert_eq!(middle.biggest(0), middle.pages as f64 * PAGE_BYTES as f64);
    }

    /// The lists of a lean computer against the most that was counted there, with the lists still as long as any other computer's.
    #[test]
    fn a_lean_computers_lists_hold_twice_what_was_counted() {
        let p = PoolSizes::LAPTOP.lean();
        for (name, rows, counted) in [("placed", p.placed, 21_740), ("seen", p.seen, 13_797), ("entries", p.entries, 17_897), ("copies", p.spots, 2_083)] {
            assert!(rows >= 2 * counted, "{name}: {rows} rows for {counted}");
        }
        assert!(p.instances >= 184_481 && p.poses() >= PoolSizes::PHONE.poses(), "the largest meadow");
        assert!(p.parts >= 502_669 / 4 * 5, "model parts");
        // One cluster for each 16 triangles still finds its row. In the Village they have 24 in the mean.
        assert!(p.seen >= p.triangles() / 16);
    }

    #[test]
    fn laptop_pools_match_the_plan() {
        let p = PoolSizes::LAPTOP;
        assert!(p.pages < 65_535, "a slot's number has 16 bits");
        assert!(p.pages as u64 * PAGE_BYTES as u64 <= 1_016 << 20);
        assert_eq!(p.tiles as u64 * TILE_BYTES as u64, 256 << 20);
        assert!(p.bytes() <= 1_580 << 20, "{} bytes", p.bytes());
    }

    /// What finds no room among the copies is simply not drawn, and plants come last: the Village lost up to 41,465 of its far
    /// blades so. The card counted 184,481 copies and plants there (bed70 in tools/flight/trailer.json, 1,920 x 1,080, with
    /// those that something hid), the most that any place of the ten zones was seen to ask for.
    #[test]
    fn all_plants_of_the_largest_meadow_find_room() {
        const ASKED: u32 = 184_481;
        for p in [PoolSizes::LAPTOP, PoolSizes::MIDDLE] {
            let room = p.instances - p.poses();
            assert!(room >= ASKED / 4 * 5, "room for {room} copies and plants, and a quarter more than {ASKED} is wanted");
            assert!(p.instances as usize * size_of::<InstanceRow>() <= 128 << 20, "more than a card binds at once by default");
        }
        // Phones have what they had.
        assert_eq!([PoolSizes::SMALL, PoolSizes::PHONE, PoolSizes::IPHONE, PoolSizes::TINY].map(|p| [p.instances, p.poses()]), [[262_144, 131_072], [131_072, 65_536], [131_072, 65_536], [131_072, 65_536]]);
        // Both shaders that take rows begin after the poses and ask the list itself for its length.
        for code in [include_str!("wgsl/grow.wgsl"), include_str!("wgsl/cut_copies.wgsl")] {
            assert!(code.contains("let mine = ws_frame.counts.z + atomicAdd(&ws_chores_next.instances, 1u);") && code.contains("if (mine >= arrayLength(&ws_instances))"));
        }
    }

    #[test]
    fn no_size_takes_more_memory_than_its_mark() {
        let mut over = String::new();
        for (name, sizes, mark) in MARKS {
            assert!(sizes.pages < 65_535, "a slot's number has 16 bits");
            // Else the next one grows unseen by as much as this one got smaller.
            assert!(mark * 1_000_000 < sizes.most_bytes() + 3_000_000, "{name}: {} bytes, so its mark goes down", sizes.most_bytes());
            if sizes.most_bytes() > mark * 1_000_000 {
                over += &format!("{name}: {:.1} MB, and its mark is {mark}\n", sizes.most_bytes() as f64 / 1e6);
                let mut all = sizes.buffers();
                all.sort_by_key(|r| std::cmp::Reverse(r.bytes()));
                over += &format!("  {:20} {:9} x {TILE_BYTES:5}\n", "tiles of numbers", sizes.numbers);
                for r in all.iter().filter(|r| r.bytes() >= 100_000) {
                    over += &format!("  {:20} {:9} x {:5} = {:6.1} MB\n", r.name, r.rows, r.each, r.bytes() as f64 / 1e6);
                }
            }
        }
        assert!(over.is_empty(), "{over}");
    }

    /// Buffers with a name that the table doesn't have. Together they are below 2 MB, but for figures.
    const BESIDE: &[&str] = &[
        "hero", "hero's light", "water round the hero", "hero's shadow at first", "under the shadow", "ground under the hero",
        "names", "moves", "test", "looks", "empty tiles", "hiders' draw", "fresh hiders' draw", "trunks' draws",
        "fresh trunks' draws", "frame of the sun", "times", "readback", "nothing",
        // A word for each piece of a lean computer's store, twice: 0.6 MB. Nobody else has them.
        "pages shown", "pages shown, read back",
        // Figures have a budget of their own, 25 MB on computers: docs/memory-plan.md, piece 6.
        "hero corners", "hero indexes", "kind of a crowd", "crowd", "moments of a crowd", "bones of a crowd",
        "where the pages go", "pages that came later", "ground under a crowd", "light of a crowd", "whose light", "order of a crowd",
        "shafts", "bodies", "corners of bodies", "indexes of bodies", "moments of bodies", "bones of bodies", "order of bodies",
        "light of bodies", "whose light, of bodies", "shadows of bodies", "under the shadows of bodies", "lens", "dark lines", "beams", "now of the eye", "eye",
    ];

    /// So that nobody makes a buffer that no budget knows of.
    #[test]
    fn every_buffer_stands_in_the_table_or_beside_it() {
        let table = PoolSizes::LAPTOP.buffers();
        assert!(table.iter().enumerate().all(|(i, r)| table[..i].iter().all(|o| o.name != r.name)), "a name stands there twice");
        let mut unknown = Vec::new();
        for file in std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/src")).unwrap() {
            let path = file.unwrap().path();
            let Ok(code) = std::fs::read_to_string(&path) else { continue };
            for start in ["buffer(gpu, \"", "buffer(\n", "filled(\"", "filled(\n", "filled(gpu, pools, \"", "empty(\"", "empty(\n"] {
                for call in code.split(start).skip(1) {
                    let call = if start.ends_with('"') { call } else { call.split_once('"').map_or("", |c| c.1) };
                    let name = call.split('"').next().unwrap();
                    if !table.iter().any(|r| r.name == name) && !BESIDE.contains(&name) {
                        unknown.push(format!("{}: {name}", path.display()));
                    }
                }
            }
        }
        assert!(unknown.is_empty(), "no budget for {unknown:#?}");
    }

    #[test]
    fn a_cluster_knows_its_number() {
        let head = PageHeader { kind: page_kind::GEOMETRY, cluster_offset: 64, cluster_count: 200, ..Zeroable::zeroed() };
        let mut page = vec![0u32; PAGE_BYTES as usize / 4];
        page[..16].copy_from_slice(bytemuck::cast_slice(bytemuck::bytes_of(&head)));
        for i in 0..200 {
            page[16 + i * 16 + 11] = (i as u32 * 4) | (4095 - i as u32) << 16;
        }
        number_clusters(&mut page);
        // The same as `ws_page_of` and `ws_cluster` do.
        for i in 0..200usize {
            let at = PlacedRow::cluster_word(0, i as u32) as usize;
            let w = page[at + 11];
            assert_eq!(at - 16 - (w >> 22) as usize * 16, 0);
            assert_eq!((w & 1023, w >> 10 & 4095), (i as u32 * 4, 4095 - i as u32));
        }
        let text = crate::wgsl::WORLD;
        for part in ["at - 16u - (w11 >> 22u) * 16u", "w11 & 1023u", "((w11 >> 10u) & 4095u)", "at - 16u - (ws_pages[at + 11u] >> 22u) * 16u"] {
            assert!(text.contains(part), "{part}");
        }
        assert!(text.contains(&format!("const PIECE_WORDS = {}u;", PIECE_BYTES / 4)));
        // An entry without a page says so in the word where the others have its place.
        assert_eq!(EntryRow::NOTHING.0[0], NONE);
        assert!(include_str!("wgsl/cut_pages.wgsl").contains("piece == NONE"));
        assert!(text.contains(&format!("ws_pages[page + {}u] - 1u", NEAR_AT / 4)));
    }
}
