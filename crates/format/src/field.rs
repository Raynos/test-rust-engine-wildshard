//! Fields of plants: the records of a field, and the one rule for where its plants stand and
//! how they thin with distance. The cook and the renderer both use it; the shader in
//! `crates/gpu/src/wgsl/grow.wgsl` is the same rule and a test compares the two.
//!
//! The land is cut into tiles of 8 m in zone metres. Everything about plant `i` of a tile
//! follows from the field's seed, the tile and `i`. Places come from whole numbers, so every
//! machine agrees on them to the bit.
//!
//! In a file all of it is one optional chunk, `FELD`: a [`FieldsHeader`], the fields, their
//! shapes, a [`FieldBlock`] for the pages and one for each field's map, then those blocks.

use crate::check::{PageLimits, check_page};
use crate::read::{Error, Page, Result};
use crate::types::{PageEntry, page_kind};
use crate::{NONE, PAGE_SIZE};
use bytemuck::{Pod, Zeroable, bytes_of, cast_slice, try_cast_slice};

/// Metres along the side of a tile.
pub const TILE: f32 = 8.0;
pub const MAX_SHAPES: u32 = 4;
pub const MAX_STEPS: u32 = 4;
/// Samples along one side of a map.
pub const MAX_SIDE: u32 = 2048;
/// Plants a tile may have: 256 in a square metre.
pub const MAX_PLANTS: u32 = 16_384;
/// Fields in a zone, and pages of all their shapes, near pages too.
pub const MAX_FIELDS: usize = 32;
pub const MAX_PAGES: usize = 64;
pub const VERSION: u32 = 1;

/// `FieldRow::flags`: the map says how tall plants are. Otherwise a hash does.
pub const TALL: u32 = 1;

/// The word of `FieldRow::reserved` that says up to how many metres every plant stands, as the bits of an f32. The page
/// works in the words before it. 0, as in all older files: up to an eighth of `reach`.
pub const WHOLE: usize = 3;
/// A field can't stand whole further out than this much of its reach: from there on its last plants go.
pub const WHOLE_MOST: f32 = 0.8;

/// One field.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct FieldRow {
    pub material: u32,
    pub space: u32,
    /// Its shapes are rows `first_shape + shape * steps + step`, finest step first.
    pub first_shape: u32,
    pub shapes: u32,
    pub steps: u32,
    pub seed: u32,
    pub flags: u32,
    /// Zero in a file. The renderer notes here where it put the map.
    pub map: u32,
    /// x and z of the first sample, in zone metres.
    pub origin: [f32; 2],
    /// Metres between samples.
    pub step: f32,
    /// Metres at which the last plant is gone.
    pub reach: f32,
    pub w: u32,
    pub h: u32,
    pub per_m2: f32,
    /// 1 stands straight up, 0 along the slope.
    pub upright: f32,
    /// Smallest and biggest scale of a plant.
    pub size: [f32; 2],
    /// A sample's height is `height[0] + height[1] * its u16 / 65535`.
    pub height: [f32; 2],
    pub reserved: [u32; 12],
}

/// One shape of a plant at one step of detail.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct ShapeRow {
    /// A geometry page of the chunk's own, counted from 0. The next one is its near page.
    pub page: u32,
    pub first_cluster: u16,
    pub clusters: u16,
    /// Metres it differs from the finest step, for a plant of scale 1.
    pub error: f32,
    /// Of a ball round the plant's root that holds all of it, for a plant of scale 1.
    pub radius: f32,
    /// Which way it leans, x and z, as long as all of it leans one way: 1 for a single bent
    /// stalk, 0 for a tuft. A plant that widens keeps its lean, or its head would lie down.
    pub lean: [f32; 2],
}

const _: () = assert!(size_of::<FieldRow>() == 128 && size_of::<ShapeRow>() == 24);

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct FieldsHeader {
    pub version: u32,
    pub fields: u32,
    pub shapes: u32,
    pub pages: u32,
    pub reserved: [u32; 4],
}

/// Bytes of one zstd frame, packed and unpacked.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct FieldBlock {
    pub stored: u32,
    pub raw: u32,
}

/// One sample of a field's map. They go row by row from `origin`, x first.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Pod, Zeroable)]
pub struct Sample {
    pub height: u16,
    /// 255 is `per_m2` plants.
    pub density: u8,
    /// 0 to 255 between the two sizes.
    pub tall: u8,
    /// Multiplies the plant's colour. Linear.
    pub tint: [u8; 3],
    /// How much of the sun reaches the ground here in the low four bits, and of the sky in
    /// the high four.
    pub light: u8,
}

/// `ws_pcg` of packages/shader/prelude/helpers.wgsl.
pub fn pcg(v: u32) -> u32 {
    let s = v.wrapping_mul(747_796_405).wrapping_add(2_891_336_453);
    let w = ((s >> ((s >> 28) + 4)) ^ s).wrapping_mul(277_803_737);
    (w >> 22) ^ w
}

/// `ws_unit`: 0 up to but not including 1.
pub fn unit(h: u32) -> f32 {
    (h >> 8) as f32 * (1.0 / 16_777_216.0)
}

/// A plant that may stand in a tile. Whether it does is up to the map.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Plant {
    /// Its place in the tile, in 2^32ths of the tile's side.
    pub at: [u32; 2],
    /// It stands if this is below the density there, 0 to 1.
    pub chance: f32,
    /// In turns.
    pub turn: f32,
    /// Between the two sizes, for a field without `TALL`.
    pub tall: f32,
    pub shape: u32,
    /// 0 to 1. The highest go first with distance.
    pub rank: f32,
}

impl FieldRow {
    pub fn samples(&self) -> usize {
        self.w as usize * self.h as usize
    }

    /// Plants a tile would have at full density.
    pub fn plants(&self) -> u32 {
        ((self.per_m2 * TILE * TILE).ceil() as u32).min(MAX_PLANTS)
    }

    /// What the plants of a tile start from. Tiles are numbered from the zone's origin.
    pub fn start(&self, tile: [i32; 2]) -> u32 {
        pcg((tile[1] as u32).wrapping_add(pcg((tile[0] as u32).wrapping_add(pcg(self.seed)))))
    }

    /// Plant `i` of `n = self.plants()`.
    ///
    /// The places follow the R2 sequence, with a little disorder: the first so many plants of
    /// a tile, however many, are always spread evenly over all of it. So plants can go by
    /// rank without leaving bare corners.
    pub fn plant(&self, start: u32, i: u32, n: u32) -> Plant {
        let mut h = pcg(i.wrapping_add(start));
        let mut next = || {
            h = pcg(h);
            h
        };
        let disorder = (32 - n.leading_zeros()) / 2; // about the space between two plants
        let along = |from: u32, by: u32, h: u32| {
            from.wrapping_add(i.wrapping_mul(by)).wrapping_add(h >> disorder)
        };
        Plant {
            at: [
                along(start, 3_242_174_889, next()),
                along(pcg(start), 2_447_445_413, next()),
            ],
            chance: unit(next()),
            turn: unit(next()),
            tall: unit(next()),
            shape: ((unit(next()) * self.shapes as f32) as u32).min(self.shapes.max(1) - 1),
            rank: (i as f32 + 0.5) / n as f32,
        }
    }

    /// How a field looks from `d` metres. Up to `reach / 8` everything stands.
    pub fn thin(&self, d: f32) -> Thin {
        self.thin_more(d, 1.0)
    }

    /// The same, with everything standing `more` times as far out.
    pub fn thin_more(&self, d: f32, more: f32) -> Thin {
        let near = self.reach / 8.0 * more;
        let share = near / d.max(near);
        let end = ((self.reach - d) / (0.2 * self.reach)).clamp(0.0, 1.0);
        let keep = share * share * end;
        Thin { keep }
    }
}

/// The widest plant in a field, in units of the original width.
pub const WIDEST: f32 = 1.65;

impl Plant {
    /// Longer-lived tufts start broader. Widening a whole fan as the eye moves
    /// sweeps its tips sideways. For uniform ranks, min(M, a/sqrt(rank)) has
    /// mean 2a - a²/M, so 0.615 gives unit mean width to within 0.1%.
    pub fn width(&self) -> f32 {
        (0.615 / self.rank.sqrt()).min(WIDEST)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Thin {
    /// The share of plants still there.
    pub keep: f32,
}

impl Thin {
    /// How far a plant of this rank has grown: 0 is gone, 1 is its full size.
    pub fn grown(&self, rank: f32) -> f32 {
        ((self.keep * 1.1 - rank) * 10.0).clamp(0.0, 1.0)
    }
}

/// The `FELD` chunk of a file, checked. Pages and maps are unpacked one by one, so that a
/// client can spread the work over frames.
#[derive(Clone, Copy, Debug)]
pub struct Fields<'a> {
    pub rows: &'a [FieldRow],
    pub shapes: &'a [ShapeRow],
    pages: usize,
    blocks: &'a [FieldBlock],
    data: &'a [u8],
}

fn part<'a, T: Pod>(rest: &mut &'a [u8], count: usize) -> Result<&'a [T]> {
    let len = count.checked_mul(size_of::<T>()).ok_or(Error::Bad("a number of fields"))?;
    let (list, after) = rest.split_at_checked(len).ok_or(Error::Short("fields"))?;
    *rest = after;
    try_cast_slice(list).map_err(|_| Error::Alignment)
}

impl<'a> Fields<'a> {
    /// `bytes` is the whole chunk; none at all is a zone without fields.
    pub fn parse(bytes: &'a [u8], materials: u32, spaces: u32) -> Result<Self> {
        if bytes.is_empty() {
            return Ok(Self { rows: &[], shapes: &[], pages: 0, blocks: &[], data: &[] });
        }
        let mut rest = bytes;
        let h = part::<FieldsHeader>(&mut rest, 1)?[0];
        if h.version != VERSION {
            return Err(Error::Bad("version of the fields"));
        }
        let (fields, pages) = (h.fields as usize, h.pages as usize);
        if fields == 0 || fields > MAX_FIELDS || pages > MAX_PAGES {
            return Err(Error::Bad("a number of fields"));
        }
        let rows = part::<FieldRow>(&mut rest, fields)?;
        let shapes = part::<ShapeRow>(&mut rest, h.shapes as usize)?;
        let blocks = part::<FieldBlock>(&mut rest, fields + 1)?;
        for (i, b) in blocks.iter().enumerate() {
            let raw = match i.checked_sub(1) {
                None => pages * PAGE_SIZE,
                Some(f) => {
                    check_row(&rows[f], shapes.len(), materials, spaces).map_err(Error::Bad)?;
                    rows[f].samples() * size_of::<Sample>()
                }
            };
            if b.raw as usize != raw {
                return Err(Error::Bad("size of a field's block"));
            }
        }
        if blocks.iter().map(|b| b.stored as u64).sum::<u64>() != rest.len() as u64 {
            return Err(Error::Short("fields"));
        }
        for s in shapes {
            let good = |v: f32| v.is_finite() && (0.0..1e6).contains(&v);
            if s.clusters == 0 || s.page as usize + 1 >= pages {
                return Err(Error::Bad("a plant's page"));
            }
            if !(good(s.error) && good(s.radius) && s.radius > 0.0) {
                return Err(Error::Bad("a plant's numbers"));
            }
        }
        Ok(Self { rows, shapes, pages, blocks, data: rest })
    }

    pub fn page_count(&self) -> usize {
        self.pages
    }

    fn unpack(&self, block: usize) -> Result<Vec<u8>> {
        let at: usize = self.blocks[..block].iter().map(|b| b.stored as usize).sum();
        let b = self.blocks[block];
        let stored = &self.data[at..at + b.stored as usize];
        let mut raw = vec![0; b.raw as usize];
        let got = ruzstd::decoding::FrameDecoder::new().decode_all(stored, &mut raw);
        if got.ok() != Some(raw.len()) {
            return Err(Error::Decode("fields"));
        }
        Ok(raw)
    }

    /// Unpacks and checks the pages. Allocates.
    pub fn unpack_pages(&self, materials: u32, spaces: u32) -> Result<Vec<u8>> {
        let bytes = self.unpack(0)?;
        let limits = PageLimits { groups: NONE, materials, spaces, models: 0, movers: 0 };
        let pages = bytes.as_chunks::<PAGE_SIZE>().0;
        let mut clusters = [0u16; MAX_PAGES];
        for (i, page) in pages.iter().enumerate() {
            let h = Page::header(page)?;
            let kind = if i % 2 == 0 { page_kind::GEOMETRY } else { page_kind::NEAR };
            check_page(page, i as u32, &PageEntry {
                kind,
                tier: h.tier,
                point_count: h.point_count,
                first_group: h.first_group,
                group_count: h.group_count,
                cluster_count: h.cluster_count,
                ..Default::default()
            }, &limits)?;
            if i % 2 == 0 {
                clusters[i] = h.cluster_count;
            } else if h.point_count != Page::header(&pages[i - 1])?.point_count {
                return Err(Error::Bad("a plant's near page"));
            }
        }
        for s in self.shapes {
            if s.first_cluster as u32 + s.clusters as u32 > clusters[s.page as usize] as u32 {
                return Err(Error::Bad("a plant's clusters"));
            }
        }
        Ok(bytes)
    }

    /// Unpacks the map of a field. Allocates.
    pub fn unpack_map(&self, field: usize) -> Result<Vec<Sample>> {
        let planes = self.unpack(field + 1)?;
        let (w, n) = (self.rows[field].w as usize, self.rows[field].samples());
        let mut out = vec![Sample::default(); n];
        for i in 0..n {
            let before = if i % w == 0 { [0; 8] } else { bytemuck::cast(out[i - 1]) };
            let mut now: [u8; 8] = std::array::from_fn(|k| {
                planes[k * n + i].wrapping_add(if k < 2 { 0 } else { before[k] })
            });
            let step = u16::from_le_bytes([now[0], now[1]]);
            let height = u16::from_le_bytes([before[0], before[1]]).wrapping_add(step);
            [now[0], now[1]] = height.to_le_bytes();
            out[i] = bytemuck::cast(now);
        }
        Ok(out)
    }
}

/// The bytes of a `FELD` chunk. `pages` are whole pages, each followed by its near page, and
/// `zstd` packs one block. Only the cook uses it.
pub fn write(
    rows: &[FieldRow],
    shapes: &[ShapeRow],
    pages: &[u8],
    maps: &[Vec<Sample>],
    zstd: impl Fn(&[u8]) -> Vec<u8>,
) -> Vec<u8> {
    let mut raw = vec![pages.to_vec()];
    for (f, map) in rows.iter().zip(maps) {
        let n = map.len();
        let mut planes = vec![0; n * 8];
        for (i, s) in map.iter().enumerate() {
            let before = if i % f.w as usize == 0 { Sample::default() } else { map[i - 1] };
            let (now, old): ([u8; 8], [u8; 8]) = (bytemuck::cast(*s), bytemuck::cast(before));
            let step = s.height.wrapping_sub(before.height).to_le_bytes();
            for k in 0..8 {
                planes[k * n + i] = if k < 2 { step[k] } else { now[k].wrapping_sub(old[k]) };
            }
        }
        raw.push(planes);
    }
    let stored: Vec<Vec<u8>> = raw.iter().map(|b| zstd(b)).collect();
    let blocks: Vec<FieldBlock> = raw
        .iter()
        .zip(&stored)
        .map(|(r, s)| FieldBlock { stored: s.len() as u32, raw: r.len() as u32 })
        .collect();
    let header = FieldsHeader {
        version: VERSION,
        fields: rows.len() as u32,
        shapes: shapes.len() as u32,
        pages: (pages.len() / PAGE_SIZE) as u32,
        ..Default::default()
    };
    let mut out = bytes_of(&header).to_vec();
    out.extend_from_slice(cast_slice(rows));
    out.extend_from_slice(cast_slice(shapes));
    out.extend_from_slice(cast_slice(&blocks));
    out.extend(stored.iter().flatten());
    out
}

fn check_row(
    f: &FieldRow,
    shapes: usize,
    materials: u32,
    spaces: u32,
) -> std::result::Result<(), &'static str> {
    let whole = |v: f32| v.is_finite() && v.abs() < 1e6;
    if f.material >= materials || f.space >= spaces {
        return Err("a field's material or space");
    }
    if !(1..=MAX_SHAPES).contains(&f.shapes) || !(1..=MAX_STEPS).contains(&f.steps) {
        return Err("a field's number of shapes or steps");
    }
    if f.first_shape as u64 + f.shapes as u64 * f.steps as u64 > shapes as u64 {
        return Err("a field's shapes");
    }
    if !(2..=MAX_SIDE).contains(&f.w) || !(2..=MAX_SIDE).contains(&f.h) {
        return Err("the size of a field's map");
    }
    let numbers = [f.origin, [f.step, f.reach], [f.per_m2, f.upright], f.size, f.height];
    if !numbers.as_flattened().iter().all(|&v| whole(v))
        || !(f.step > 0.01 && f.reach > 0.0 && f.per_m2 > 0.0)
        || f.per_m2 * TILE * TILE > MAX_PLANTS as f32
        || !(f.size[0] >= 0.0 && f.size[1] >= f.size[0])
    {
        return Err("a field's numbers");
    }
    let to = f32::from_bits(f.reserved[WHOLE]);
    if !(0.0..=f.reach).contains(&to) {
        return Err("how far a field stands whole");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn field() -> FieldRow {
        FieldRow {
            shapes: 3,
            steps: 2,
            seed: 7,
            step: 1.0,
            reach: 160.0,
            w: 11,
            h: 9,
            per_m2: 45.0,
            size: [0.5, 1.0],
            ..Default::default()
        }
    }

    /// However few of a tile's plants are left, they are spread over all of it.
    #[test]
    fn the_first_plants_are_spread_evenly() {
        let f = field();
        let n = f.plants();
        assert_eq!(n, 2880);
        for tile in [[0, 0], [-3, 5], [34, -35]] {
            let start = f.start(tile);
            for (first, side) in [(n / 10, 4), (n / 3, 8), (n, 16)] {
                let mut count = vec![0u32; side * side];
                for i in 0..first {
                    let p = f.plant(start, i, n);
                    let cell = |v: u32| ((v as u64 * side as u64) >> 32) as usize;
                    count[cell(p.at[1]) * side + cell(p.at[0])] += 1;
                }
                let mean = first as f32 / (side * side) as f32;
                let (least, most) = (count.iter().min().unwrap(), count.iter().max().unwrap());
                assert!(
                    *least as f32 > mean * 0.5 && (*most as f32) < mean * 1.6,
                    "{tile:?}: the first {first} plants, {least} to {most} around {mean}"
                );
            }
        }
    }

    #[test]
    fn plants_are_always_the_same_and_differ_between_tiles() {
        let f = field();
        let of = |tile, i| f.plant(f.start(tile), i, 2880);
        assert_eq!(of([1, 2], 9), of([1, 2], 9));
        assert_ne!(of([1, 2], 9).at, of([2, 1], 9).at);
        let mut shapes = [0; 3];
        for i in 0..2880 {
            let p = of([-1, -1], i);
            shapes[p.shape as usize] += 1;
            assert!(p.chance < 1.0 && p.turn < 1.0 && p.tall < 1.0 && p.rank < 1.0);
        }
        assert!(shapes.iter().all(|&s| s > 800), "{shapes:?}");
    }

    #[test]
    fn longest_lived_plants_are_widest_without_changing_mean_width() {
        let f = field();
        let n = 1024;
        let mut last = WIDEST;
        let mut sum = 0.0;
        for i in 0..n {
            let w = f.plant(17, i, n).width();
            assert!(w > 0.0 && w <= last);
            last = w;
            sum += w;
        }
        assert!((sum / n as f32 - 1.0).abs() < 0.001);
    }

    #[test]
    fn plants_go_one_by_one_and_never_jump() {
        let f = field();
        let near = f.thin(10.0);
        assert_eq!((near.keep, near.grown(0.999)), (1.0, 1.0));
        assert_eq!(f.thin(160.0).grown(0.0001), 0.0);
        let mut before = near;
        for d in 200..1600 {
            let now = f.thin(d as f32 / 10.0);
            assert!(now.keep <= before.keep);
            for rank in [0.01, 0.1, 0.5, 0.9] {
                assert!((before.grown(rank) - now.grown(rank)).abs() < 0.15);
            }
            before = now;
        }
    }

    /// A zstd frame of one raw block.
    fn stored(b: &[u8]) -> Vec<u8> {
        let n = b.len() as u32;
        let mut out = vec![0x28, 0xb5, 0x2f, 0xfd, 0xa0];
        out.extend(n.to_le_bytes());
        out.extend(&(1 | n << 3).to_le_bytes()[..3]);
        out.extend(b);
        out
    }

    #[test]
    fn maps_come_back_as_they_were() {
        let rows = [FieldRow { shapes: 1, steps: 1, ..field() }; 2];
        let map = |k: u32| (0..99).map(|i| bytemuck::cast([pcg(i + k), pcg(i * k)])).collect();
        let maps: Vec<Vec<Sample>> = vec![map(3), map(900)];
        let shape = ShapeRow { clusters: 1, radius: 1.0, ..Default::default() };
        let pages = vec![0; 2 * PAGE_SIZE];
        let bytes = write(&rows, &[shape], &pages, &maps, stored);
        let f = Fields::parse(&bytes, 1, 1).unwrap();
        assert_eq!((f.rows, f.shapes, f.page_count()), (&rows[..], &[shape][..], 2));
        assert_eq!(f.unpack_map(0).unwrap(), maps[0]);
        assert_eq!(f.unpack_map(1).unwrap(), maps[1]);
        assert!(f.unpack_pages(1, 1).is_err(), "empty pages aren't pages");
        assert!(Fields::parse(&[], 1, 1).unwrap().rows.is_empty());
        for len in 1..bytes.len().min(700) {
            assert!(Fields::parse(&bytes[..len], 1, 1).is_err(), "{len} bytes");
        }
        // No single wrong byte may cause a panic, wherever it is.
        for at in (0..700).chain((700..bytes.len()).step_by(97)) {
            let mut bad = bytes.clone();
            bad[at] ^= 0x91;
            if let Ok(f) = Fields::parse(&bad, 1, 1) {
                let _ = (f.unpack_pages(1, 1), f.unpack_map(0), f.unpack_map(1));
            }
        }
    }

    #[test]
    fn bad_fields_are_refused() {
        let f = FieldRow { shapes: 1, steps: 1, ..field() };
        assert_eq!(check_row(&f, 1, 1, 1), Ok(()));
        for bad in [
            FieldRow { material: 1, ..f },
            FieldRow { space: 1, ..f },
            FieldRow { shapes: 0, ..f },
            FieldRow { shapes: 5, ..f },
            FieldRow { steps: 2, ..f },
            FieldRow { first_shape: u32::MAX, ..f },
            FieldRow { w: 1, ..f },
            FieldRow { h: MAX_SIDE + 1, ..f },
            FieldRow { step: 0.0, ..f },
            FieldRow { reach: f32::NAN, ..f },
            FieldRow { per_m2: 1e5, ..f },
            FieldRow { size: [1.0, 0.5], ..f },
        ] {
            assert!(check_row(&bad, 1, 1, 1).is_err(), "{bad:?}");
        }
    }
}
