//! The parts that are always loaded: each zone's far record, and the world file.

use crate::point::{COORD_MAX, Point};
use crate::read::{Error, MAX_ROOT, Result, cast, slice};
use crate::types::U64;
use crate::{PAGE_SIZE, hash16};
use bytemuck::{Pod, Zeroable};

pub const FAR_RECORD_SIZE: usize = 4096;
pub const FAR_POINTS: usize = 156;
pub const FAR_TRIANGLES: usize = 224;
pub const BLOCK_SIZE: usize = 8192;
pub const BLOCK_POINTS: usize = 270;
pub const BLOCK_TRIANGLES: usize = 680;
/// Bytes the always-loaded world data may take in memory.
pub const WORLD_BUDGET: usize = 40 * 1024 * 1024;

/// Set in the top bits of a packed far triangle.
pub const FAR_TRI_FLAT: u32 = 1 << 30;
pub const FAR_TRI_UNLIT: u32 = 1 << 31;

/// A `FarRecord` triangle: three 8-bit point numbers, its space (6 bits) and two flags.
pub fn pack_far_triangle(t: [u32; 3], space: u32, flags: u32) -> u32 {
    t[0] | (t[1] << 8) | (t[2] << 16) | (space.min(63) << 24) | flags
}
/// Point numbers and space.
pub fn unpack_far_triangle(t: u32) -> ([u32; 3], u32) {
    ([t & 255, (t >> 8) & 255, (t >> 16) & 255], (t >> 24) & 63)
}
/// A `FarBlock` triangle: three 10-bit point numbers and two flags.
pub fn pack_triangle(t: [u32; 3], flags: u32) -> u32 {
    t[0] | (t[1] << 10) | (t[2] << 20) | flags
}
pub fn unpack_triangle(t: u32) -> [u32; 3] {
    [t & 1023, (t >> 10) & 1023, (t >> 20) & 1023]
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct FarHeader {
    pub sphere: [f32; 4],
    pub origin: [f32; 3],
    pub grid_log2: i32,
    /// Metres between this shape and the source.
    pub error: f32,
    pub point_count: u16,
    pub triangle_count: u16,
    /// Linear mean colour, by area.
    pub average: [f32; 3],
    pub reserved: [u32; 3],
}
const _: () = assert!(size_of::<FarHeader>() == 64);

macro_rules! far {
    ($name:ident, $size:expr, $points:expr, $tris:expr, $unpack:expr) => {
        #[repr(C)]
        #[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
        pub struct $name {
            pub header: FarHeader,
            pub points: [Point; $points],
            pub triangles: [u32; $tris],
            pub pad: [u32; ($size - 64 - $points * 20 - $tris * 4) / 4],
        }
        const _: () = assert!(size_of::<$name>() == $size);
        impl $name {
            pub fn points(&self) -> &[Point] {
                &self.points[..(self.header.point_count as usize).min($points)]
            }
            pub fn triangles(&self) -> &[u32] {
                &self.triangles[..(self.header.triangle_count as usize).min($tris)]
            }
            /// Position of a point in metres.
            pub fn position(&self, p: &Point) -> [f32; 3] {
                let s = 2f32.powi(-self.header.grid_log2);
                let q = p.pos();
                [0, 1, 2].map(|i| self.header.origin[i] + q[i] as f32 * s)
            }
            pub fn check(&self) -> Result<()> {
                let h = &self.header;
                let floats = [h.error, h.average[0], h.average[1], h.average[2]];
                if h.point_count as usize > $points
                    || h.triangle_count as usize > $tris
                    || !(-8..=24).contains(&h.grid_log2)
                    || !floats.iter().chain(&h.sphere).chain(&h.origin).all(|x| x.is_finite())
                {
                    return Err(Error::Bad("far record"));
                }
                let n = h.point_count as u32;
                let unpack: fn(u32) -> [u32; 3] = $unpack;
                if self.triangles().iter().any(|&t| unpack(t).iter().any(|&v| v >= n)) {
                    return Err(Error::Bad("far record triangle"));
                }
                Ok(())
            }
        }
    };
}
far!(FarRecord, FAR_RECORD_SIZE, FAR_POINTS, FAR_TRIANGLES, |t| unpack_far_triangle(t).0);
far!(FarBlock, BLOCK_SIZE, BLOCK_POINTS, BLOCK_TRIANGLES, unpack_triangle);
const _: () = assert!(COORD_MAX == 262_143 && PAGE_SIZE == 16_384);

pub const WORLD_MAGIC: [u8; 8] = *b"WSWORLD1";

macro_rules! world_records {
    ($($(#[$m:meta])* $name:ident = $size:literal { $($(#[$fm:meta])* $f:ident: $t:ty,)* })*) => {
        $(
            $(#[$m])*
            #[repr(C)]
            #[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
            pub struct $name { $($(#[$fm])* pub $f: $t,)* }
            const _: () = assert!(size_of::<$name>() == $size && align_of::<$name>() <= 4);
            impl Default for $name { fn default() -> Self { Self::zeroed() } }
        )*
    };
}

world_records! {
    WorldHeader = 128 {
        magic: [u8; 8],
        major: u16,
        minor: u16,
        root_len: u32,
        file_len: U64,
        chunk_count: u32,
        /// Cells on a side. Cell (x, z) is number `(z + half) * side + x + half`.
        side: u32,
        /// Metres between cells.
        pitch: f32,
        shard_count: u32,
        /// Bytes of this file that stay in memory, all of them counted.
        resident_bytes: u32,
        seed: u32,
        reserved: [u32; 12],
        root_hash: [u8; 32],
    }

    WorldChunk = 32 {
        tag: [u8; 4],
        stride: u32,
        offset: u32,
        count: u32,
        hash: [u8; 16],
    }

    /// One kind of zone.
    WorldShard = 128 {
        /// The shard's `root_hash`, which leads to every other checksum in it.
        root_hash: [u8; 32],
        file_len: U64,
        name: [u8; 40],
        bounds_min: [f32; 3],
        bounds_max: [f32; 3],
        ground: f32,
        /// Pages it asks to keep loaded, and all its pages.
        pinned_pages: u32,
        page_count: u32,
        flags: u32,
        reserved: [u32; 2],
    }

    WorldCell = 64 {
        /// Shard number, or `NONE` for an empty cell.
        shard: u32,
        /// Quarter turns, anti-clockwise from above.
        turn: u8,
        flags: u8,
        reserved0: u16,
        /// Metres added to the zone's Y.
        height: f32,
        /// Number in FARR.
        far_record: u32,
        /// Real bounds in the cell, turned and lifted.
        bounds_min: [f32; 3],
        bounds_max: [f32; 3],
        /// Its big movers in BMOV and lights in BLIT.
        first_mover: u32,
        first_light: u32,
        mover_count: u16,
        light_count: u16,
        reserved: [u32; 3],
    }

    /// A mover big enough to see from far away, as a coloured box on a path.
    BigMover = 128 {
        cell: u32,
        name: u32,
        period: f32,
        phase: f32,
        /// 8 evenly spaced places on its path, in zone metres.
        path: [[f32; 3]; 8],
        color: [f32; 3],
        half_size: f32,
    }

    BigLight = 32 {
        pos: [f32; 3],
        range: f32,
        color: [f32; 3],
        cell: u32,
    }
}

pub mod world_tag {
    pub const SHRD: [u8; 4] = *b"SHRD";
    pub const CELL: [u8; 4] = *b"CELL";
    /// Far records.
    pub const FARR: [u8; 4] = *b"FARR";
    /// 3 x 3 blocks, 8 KiB each.
    pub const BLK1: [u8; 4] = *b"BLK1";
    /// 9 x 9 blocks, 8 KiB each.
    pub const BLK2: [u8; 4] = *b"BLK2";
    /// For each cell, the point each far-record point goes to in its 3 x 3 block.
    pub const FMRF: [u8; 4] = *b"FMRF";
    pub const BMOV: [u8; 4] = *b"BMOV";
    pub const BLIT: [u8; 4] = *b"BLIT";
}

/// Morph targets of one cell's far record towards its block.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Pod, Zeroable)]
pub struct FarMorph(pub [u8; 160]);

/// A whole `.wsworld`, checked.
#[derive(Clone, Copy, Debug)]
pub struct World<'a> {
    pub header: &'a WorldHeader,
    pub shards: &'a [WorldShard],
    pub cells: &'a [WorldCell],
    pub far: &'a [FarRecord],
    pub far_morphs: &'a [FarMorph],
    pub blocks: &'a [FarBlock],
    pub super_blocks: &'a [FarBlock],
    pub movers: &'a [BigMover],
    pub lights: &'a [BigLight],
}

fn world_root_hash(root: &[u8]) -> [u8; 32] {
    let mut h = blake3::Hasher::new();
    h.update(&root[..96]);
    h.update(&[0; 32]);
    h.update(&root[128..]);
    *h.finalize().as_bytes()
}

/// A world file as it goes online may be packed with zstd. This gives it as it was, as far as somebody reads.
pub fn opened(file: &[u8]) -> Result<Box<dyn std::io::Read + '_>> {
    if !file.starts_with(&[0x28, 0xb5, 0x2f, 0xfd]) {
        return Ok(Box::new(file));
    }
    let from = ruzstd::decoding::StreamingDecoder::new(file);
    Ok(Box::new(from.map_err(|_| Error::Bad("packing"))?))
}

/// The zones' names, and for each cell the number of its zone. Reads no more of a world file than that takes, which
/// is its first few per cent: whoever only asks for this never has the rest in memory.
pub fn plan_of(mut from: impl std::io::Read) -> Result<(Vec<String>, Vec<u32>)> {
    // In words, since records begin on one.
    let mut words: Vec<u32> = Vec::new();
    let mut up_to = |words: &mut Vec<u32>, len: usize| {
        let had = words.len();
        words.resize(len.div_ceil(4).max(had), 0);
        let new = bytemuck::cast_slice_mut::<u32, u8>(&mut words[had..]);
        from.read_exact(new).map_err(|_| Error::Short("world file"))
    };
    up_to(&mut words, 128)?;
    let header = cast::<WorldHeader>(bytemuck::cast_slice(&words))?[0];
    if header.magic != WORLD_MAGIC {
        return Err(Error::Magic);
    }
    if header.major != 1 {
        return Err(Error::Version { major: header.major, minor: header.minor });
    }
    let len = header.root_len as usize;
    if !(128..=MAX_ROOT).contains(&len) || !(len - 128).is_multiple_of(32) {
        return Err(Error::Bad("root length"));
    }
    up_to(&mut words, len)?;
    let root = &bytemuck::cast_slice::<u32, u8>(&words)[..len];
    if world_root_hash(root) != header.root_hash {
        return Err(Error::Hash("world root"));
    }
    let chunk = |tag| {
        let chunks = cast::<WorldChunk>(&root[128..])?;
        chunks.iter().find(|c| c.tag == tag).copied().ok_or(Error::MissingChunk(tag))
    };
    let (shards, cells) = (chunk(world_tag::SHRD)?, chunk(world_tag::CELL)?);
    let end = |c: &WorldChunk| u64::from(c.offset) + u64::from(c.count) * u64::from(c.stride);
    let end = end(&shards).max(end(&cells));
    if end > header.file_len.get() || end > WORLD_BUDGET as u64 {
        return Err(Error::Bad("world chunk"));
    }
    up_to(&mut words, end as usize)?;
    fn get<T: Pod>(file: &[u8], c: WorldChunk) -> Result<&[T]> {
        if c.stride as usize != size_of::<T>() {
            return Err(Error::Bad("world chunk stride"));
        }
        let len = u64::from(c.count) * u64::from(c.stride);
        let bytes = slice(file, c.offset.into(), len, "world chunk")?;
        if hash16(bytes) != c.hash {
            return Err(Error::Hash("world chunk"));
        }
        cast(bytes)
    }
    let file = bytemuck::cast_slice(&words);
    let name = |s: &WorldShard| {
        let name = String::from_utf8_lossy(&s.name);
        name.trim_end_matches('\0').to_string()
    };
    let names: Vec<String> = get(file, shards)?.iter().map(name).collect();
    let cells: Vec<u32> = get(file, cells)?.iter().map(|c: &WorldCell| c.shard).collect();
    let is_known = |c: &u32| *c == crate::NONE || (*c as usize) < names.len();
    if cells.len() != (header.side as usize).saturating_pow(2) || !cells.iter().all(is_known) {
        return Err(Error::Bad("world table sizes"));
    }
    Ok((names, cells))
}

/// What a zone is called, from the name of its file: all of it before `.wshard`. The one way to get it: `my.zone.wshard` is `my.zone`
/// and `four-woods` isn't `woods`, wherever one asks.
pub fn zone_name(file: &str) -> &str {
    file.strip_suffix(".wshard").unwrap_or(file)
}

impl<'a> World<'a> {
    pub fn parse(file: &'a [u8]) -> Result<Self> {
        let bad = |s| Err(Error::Bad(s));
        let head = file.get(..128).ok_or(Error::Short("world header"))?;
        let header = &cast::<WorldHeader>(head)?[0];
        if header.magic != WORLD_MAGIC {
            return Err(Error::Magic);
        }
        if header.major != 1 {
            return Err(Error::Version { major: header.major, minor: header.minor });
        }
        let len = header.root_len as usize;
        if !(128..=MAX_ROOT).contains(&len) || !(len - 128).is_multiple_of(32) {
            return bad("root length");
        }
        let root = file.get(..len).ok_or(Error::Short("world chunks"))?;
        if world_root_hash(root) != header.root_hash {
            return Err(Error::Hash("world root"));
        }
        let chunks = cast::<WorldChunk>(&root[128..])?;
        if chunks.len() != header.chunk_count as usize || header.file_len.get() != file.len() as u64
        {
            return bad("world size");
        }
        fn get<'a, T: Pod>(file: &'a [u8], chunks: &[WorldChunk], tag: [u8; 4]) -> Result<&'a [T]> {
            let c = chunks.iter().find(|c| c.tag == tag).ok_or(Error::MissingChunk(tag))?;
            if c.stride as usize != size_of::<T>() {
                return Err(Error::Bad("world chunk stride"));
            }
            let len = c.count as u64 * c.stride as u64;
            let bytes = slice(file, c.offset as u64, len, "world chunk")?;
            if hash16(bytes) != c.hash {
                return Err(Error::Hash("world chunk"));
            }
            cast(bytes)
        }
        let w = Self {
            header,
            shards: get(file, chunks, world_tag::SHRD)?,
            cells: get(file, chunks, world_tag::CELL)?,
            far: get(file, chunks, world_tag::FARR)?,
            far_morphs: get(file, chunks, world_tag::FMRF)?,
            blocks: get(file, chunks, world_tag::BLK1)?,
            super_blocks: get(file, chunks, world_tag::BLK2)?,
            movers: get(file, chunks, world_tag::BMOV)?,
            lights: get(file, chunks, world_tag::BLIT)?,
        };
        let side = header.side as usize;
        let up = |n: usize| n.div_ceil(3) * n.div_ceil(3);
        if side == 0
            || side > 1024
            || w.cells.len() != side * side
            || w.far_morphs.len() != w.cells.len()
            || w.blocks.len() != up(side)
            || w.super_blocks.len() != up(side.div_ceil(3))
            || w.shards.len() != header.shard_count as usize
            || !header.pitch.is_finite()
        {
            return bad("world table sizes");
        }
        for (c, m) in w.cells.iter().zip(w.far_morphs) {
            if c.shard == crate::NONE {
                continue;
            }
            let Some(f) = w.far.get(c.far_record as usize) else {
                return bad("cell far record");
            };
            let n = f.header.point_count as usize;
            if n > FAR_POINTS || m.0[..n].iter().any(|&t| t as usize >= n) {
                return bad("cell far morph");
            }
            if c.shard as usize >= w.shards.len() || c.turn > 3 || !c.height.is_finite() {
                return bad("cell");
            }
            if c.first_mover as usize + c.mover_count as usize > w.movers.len()
                || c.first_light as usize + c.light_count as usize > w.lights.len()
            {
                return bad("cell movers or lights");
            }
        }
        for f in w.far {
            f.check()?;
        }
        for b in w.blocks.iter().chain(w.super_blocks) {
            b.check()?;
        }
        Ok(w)
    }
}

/// Everything a world file holds. `write` returns its bytes.
#[derive(Clone, Debug, Default)]
pub struct WorldParts {
    pub side: u32,
    pub pitch: f32,
    pub seed: u32,
    pub shards: Vec<WorldShard>,
    pub cells: Vec<WorldCell>,
    pub far: Vec<FarRecord>,
    pub far_morphs: Vec<FarMorph>,
    pub blocks: Vec<FarBlock>,
    pub super_blocks: Vec<FarBlock>,
    pub movers: Vec<BigMover>,
    pub lights: Vec<BigLight>,
}

impl WorldParts {
    /// Bytes that stay in memory in the honest run, where every cell has its own far
    /// record, whatever this file shares.
    pub fn resident_bytes(&self) -> usize {
        self.shards.len() * size_of::<WorldShard>()
            + self.cells.len()
                * (size_of::<WorldCell>() + size_of::<FarRecord>() + size_of::<FarMorph>())
            + (self.blocks.len() + self.super_blocks.len()) * size_of::<FarBlock>()
            + self.movers.len() * size_of::<BigMover>()
            + self.lights.len() * size_of::<BigLight>()
    }

    /// Refuses a world that doesn't fit the always-loaded pool.
    pub fn write(&self) -> std::result::Result<Vec<u8>, String> {
        let resident = self.resident_bytes();
        if resident > WORLD_BUDGET {
            return Err(format!(
                "always-loaded data is {resident} bytes, over the {WORLD_BUDGET} byte pool"
            ));
        }
        let parts: [([u8; 4], usize, &[u8]); 8] = [
            (world_tag::SHRD, size_of::<WorldShard>(), bytemuck::cast_slice(&self.shards)),
            (world_tag::CELL, size_of::<WorldCell>(), bytemuck::cast_slice(&self.cells)),
            // Coarse blocks first: they are the first picture.
            (world_tag::BLK2, BLOCK_SIZE, bytemuck::cast_slice(&self.super_blocks)),
            (world_tag::BLK1, BLOCK_SIZE, bytemuck::cast_slice(&self.blocks)),
            (world_tag::FARR, FAR_RECORD_SIZE, bytemuck::cast_slice(&self.far)),
            (world_tag::FMRF, size_of::<FarMorph>(), bytemuck::cast_slice(&self.far_morphs)),
            (world_tag::BMOV, size_of::<BigMover>(), bytemuck::cast_slice(&self.movers)),
            (world_tag::BLIT, size_of::<BigLight>(), bytemuck::cast_slice(&self.lights)),
        ];
        let root_len = 128 + parts.len() * size_of::<WorldChunk>();
        let mut out = vec![0u8; root_len];
        let mut chunks = Vec::new();
        for (tag, stride, bytes) in parts {
            out.resize(out.len().next_multiple_of(16), 0);
            chunks.push(WorldChunk {
                tag,
                stride: stride as u32,
                offset: u32::try_from(out.len()).map_err(|_| "world file over 4 GB")?,
                count: (bytes.len() / stride) as u32,
                hash: hash16(bytes),
            });
            out.extend_from_slice(bytes);
        }
        let header = WorldHeader {
            magic: WORLD_MAGIC,
            major: 1,
            minor: 0,
            root_len: root_len as u32,
            file_len: U64::new(out.len() as u64),
            chunk_count: chunks.len() as u32,
            side: self.side,
            pitch: self.pitch,
            shard_count: self.shards.len() as u32,
            resident_bytes: resident as u32,
            seed: self.seed,
            ..Default::default()
        };
        out[..128].copy_from_slice(bytemuck::bytes_of(&header));
        out[128..root_len].copy_from_slice(bytemuck::cast_slice(&chunks));
        let hash = world_root_hash(&out[..root_len]);
        out[96..128].copy_from_slice(&hash);
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_plan_needs_only_the_first_tables() {
        let mut parts = WorldParts { side: 3, pitch: 400.0, ..Default::default() };
        for name in ["one.wshard", "two.wshard"] {
            let mut s = WorldShard::default();
            s.name[..name.len()].copy_from_slice(name.as_bytes());
            parts.shards.push(s);
        }
        let of = [0, 1, crate::NONE, 1, 0, 0, crate::NONE, 1, 1];
        parts.cells = of.map(|shard| WorldCell { shard, ..Default::default() }).to_vec();
        parts.lights = vec![BigLight::default(); 999];
        let file = parts.write().unwrap();
        let mut from = std::io::Cursor::new(&file);
        let (names, cells) = plan_of(&mut from).unwrap();
        assert_eq!(names, ["one.wshard", "two.wshard"]);
        assert_eq!(cells, of);
        let read = from.position() as usize;
        assert!(read < 1300, "{read} of {}", file.len());

        assert!(plan_of(&file[..700]).is_err());
        for at in [0, 200, 500, 900] {
            let mut bad = file.clone();
            bad[at] ^= 1;
            assert!(plan_of(&bad[..]).is_err(), "{at}");
        }
        let as_it_is = ruzstd::encoding::CompressionLevel::Uncompressed;
        let packed = ruzstd::encoding::compress_to_vec(&file[..], as_it_is);
        for f in [&file, &packed] {
            assert_eq!(plan_of(opened(f).unwrap()).unwrap().1, of);
        }
    }
}

#[cfg(test)]
mod names {
    use super::zone_name;

    #[test]
    fn a_zone_has_one_name() {
        for (file, name) in [("woods.wshard", "woods"), ("my.zone.wshard", "my.zone"), ("four-woods.wshard", "four-woods"), ("woods", "woods")] {
            assert_eq!(zone_name(file), name);
        }
    }
}
