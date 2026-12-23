//! What the brain needs to know about zones. `crates/format` supplies it from real files;
//! `sim` makes it up from the measured statistics.

use crate::pos::{Box3, WorldPos};

pub const MAX_PAGES: usize = 16;
pub const MAX_PARENTS: usize = 8;
pub const MAX_KIDS: usize = 32;
pub const MAX_TEX: usize = 64;
/// A finer group must carry at most this share of its coarser group's error. Then the
/// coarser one has always finished sliding before the finer one starts.
pub const BAND: f32 = 0.75;

/// One finer group, as described inside each coarser group it replaces part of. 32 bytes.
///
/// The cook must keep three promises:
/// 1. wherever this group is within reach, so is every coarser group that lists it, and [`BAND`]
///    times nearer. Its `bounds` needn't lie inside theirs: they reach further;
/// 2. `error` is at most [`BAND`] times the error of every coarser group that lists it;
/// 3. `parents` is the number of coarser groups that list it.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
#[repr(C)]
pub struct ChildRef {
    /// Zone metres times 32, rounded outwards. Reaches 1,023 m from the zone's origin.
    pub bounds: [i16; 6],
    pub group: u32,
    pub first_page: u32,
    /// Metres wrong if the coarser version is shown instead.
    pub error: f32,
    /// Room it takes in the renderer's list: 96 for each cluster, full or not.
    pub tris: u16,
    pub pages: u8,
    pub parents: u8,
    /// Triangles, in 1/255 of `tris`, that this group's coarser version has. What keeps its distance has none, and
    /// says here how early it may leave a small picture: see [`ChildRef::often`].
    pub coarse: u8,
    pub space: u8,
    /// The zone's own shader group, 0 to 7, or 255 for none.
    pub shader: u8,
    /// The step of detail ([`STEP`]), plus [`MODEL`], [`COPIES`], [`LASTS`] and [`IN_METRES`].
    pub tier: u8,
}

/// Marks, in [`ChildRef::tier`], a part of a model that is drawn in copies.
pub const MODEL: u8 = 1 << 7;
/// Marks there what needs a zone's models: their parts, and the batches that say where copies stand.
pub const COPIES: u8 = 1 << 6;
/// Marks there a batch that nothing stands for once it is gone, and the model it waits for. When detail falls,
/// all else gets plainer, but this would vanish. So it keeps its distance.
pub const LASTS: u8 = 1 << 5;
/// Marks there what the card lets go at a distance in metres, whatever the size of the picture: its error is
/// that distance divided by `K_OVER_LIMIT`.
pub const IN_METRES: u8 = 1 << 4;
pub const STEP: u8 = 0x0F;
/// In [`ChildRef::coarse`]: this keeps its distance, but it goes by the size of the picture, like all else.
pub const FOLLOWS: u8 = 255;
/// Steps to a doubling there.
pub const OFTEN_STEPS: f32 = 16.0;
/// A copy so many pixels across may leave a small picture before the metres that its file says.
pub const LEAVES_PX: f32 = 3.0;
/// The pixels that a metre has at a metre's distance, on 1,964 rows at 60 degrees.
pub const PX_AT_1M: f32 = format::lod::K_OVER_LIMIT * 1.7;

const _: () = assert!(size_of::<ChildRef>() == 32);

impl ChildRef {
    pub fn pack_bounds(b: &Box3) -> [i16; 6] {
        std::array::from_fn(|i| {
            let v = b[i] * 32.0;
            (if i < 3 { v.floor() } else { v.ceil() }) as i16
        })
    }
    #[inline]
    pub fn bounds(&self) -> Box3 {
        std::array::from_fn(|i| f32::from(self.bounds[i]) / 32.0)
    }
    #[inline]
    pub fn coarse_tris(&self) -> u32 {
        if self.tier & LASTS != 0 { 0 } else { u32::from(self.tris) * u32::from(self.coarse) / 255 }
    }
    /// For [`LASTS`]: so many times smaller than 1,964 rows a picture may be until the largest copy leaves with
    /// [`LEAVES_PX`] pixels. From there on it leaves earlier. [`FOLLOWS`] for what goes by the size of the picture.
    #[inline]
    pub fn often(&self) -> f32 {
        (f32::from(self.coarse) / OFTEN_STEPS).exp2()
    }
    /// Never less than it says.
    pub fn pack_often(often: f32) -> u8 {
        (often.max(1.0).log2() * OFTEN_STEPS - 1.0e-3).ceil().clamp(0.0, 254.0) as u8
    }
}

/// Marks a [`TexRef`] that isn't a texture: the near pages of a group, which hold the points'
/// extra values. They live in the page pool. The rest of `block` is the group's number, and
/// `tiles` is their count, plus one bit from bit 16 for each of the group's pages that has one.
pub const NEAR: u32 = 1 << 31;

/// Marks, in `tiles`, a mip of the zone's picture of its ground. It fades in and out as a whole:
/// see [`crate::Brain::picture`].
pub const PICTURE: u32 = 1 << 16;
/// Marks, in `tiles`, a mip that the zone's sky wears. A sky shows at any height over its own zone and
/// near its edges, so `reach` counts along the ground, from the zone's middle to the north, south, east
/// or west.
pub const SKY: u32 = 1 << 17;

/// Up to 16 texture tiles in a row that load together: one sharpness step of a texture, or
/// a run of a big one. 12 bytes.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
#[repr(C)]
pub struct TexRef {
    /// Number of its first tile, in the zone's file.
    pub block: u32,
    /// Metres within which this sharpness can be seen. For near pages: see [`TexRef::near`].
    pub reach: f32,
    pub tiles: u32,
}

impl TexRef {
    /// The near pages of `group`. Bit `i` of `which` is set if its page `i` has one. `bare` is the
    /// least error, in metres, of the finer groups that stand in for all of it: nearer than the
    /// reach of that, nothing of the group is drawn. 0 if some of it always is.
    pub fn near(group: u32, which: u16, bare: f32) -> Self {
        Self { block: NEAR | group, reach: bare, tiles: u32::from(which) << 16 | which.count_ones() }
    }
    pub fn is_near(&self) -> bool {
        self.block & NEAR != 0
    }
    pub fn count(&self) -> u32 {
        self.tiles & 0xFFFF
    }
}

/// Arrives with a group's pages: what can replace them, and the textures they use.
#[derive(Clone, Copy, Debug, Default)]
pub struct Record<'a> {
    pub kids: &'a [ChildRef],
    pub tex: &'a [TexRef],
}

#[derive(Clone, Copy, Debug)]
pub struct ZoneInfo {
    /// Everything solid, in zone metres.
    pub bounds: Box3,
    /// The single group that replaces the zone's always-loaded record. `parents` is 1.
    pub top: ChildRef,
    /// Pages of a better far shape that never unload. 0 for most zones.
    pub far_pages: u8,
    pub shader_groups: u8,
}

/// One zone standing somewhere. `content` names the file.
#[derive(Clone, Copy, Debug)]
pub struct Placement {
    pub origin: WorldPos,
    pub content: u32,
}

/// The always-loaded facts, from the world file. Only read by `Brain::new`.
pub trait WorldSource {
    fn placements(&self) -> &[Placement];
    fn contents(&self) -> u32;
    fn zone(&self, content: u32) -> ZoneInfo;
    /// What a kind takes of each table, by rung: see `seats.rs`. Counts against `Config::budgets`.
    fn needs(&self, _content: u32) -> crate::seats::Needs {
        Default::default()
    }
}
