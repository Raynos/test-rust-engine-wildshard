//! A world file in the new form. A page never needs all of it: after the front come the pieces, one for
//! each kind of zone, which stand in for the zone where it has no seat. Each is fetched and checked by
//! itself, so a world of a thousand kinds takes no more memory than one of nine.
//!
//! The parts are those of a zone file: `zone::Part`, packed and hashed alike.

use crate::NONE;
use crate::read::{Error, Result, cast, slice};
use crate::types::records;
use crate::world::{BigLight, BigMover, FAR_POINTS, FarBlock, FarMorph, WORLD_MAGIC, WorldCell};
use crate::zone::{Entries, FIRST_BLOCK, Look, Made, Pack, Part, Unpacker, entries, made, unpack_part};
use bytemuck::{Pod, Zeroable, bytes_of, cast_slice};

pub const WORLD_MAJOR: u16 = 3;
pub const WORLD_MINOR: u16 = 0;

pub mod world_part {
    /// A `Kind` for each kind of zone.
    pub const KIND: [u8; 4] = *b"KIND";
    pub const CELL: [u8; 4] = *b"CELL";
    /// 9 x 9 blocks, then 3 x 3 blocks: the first picture.
    pub const BLK2: [u8; 4] = *b"BLK2";
    pub const BLK1: [u8; 4] = *b"BLK1";
    pub const BMOV: [u8; 4] = *b"BMOV";
    pub const BLIT: [u8; 4] = *b"BLIT";
    /// The kinds' names, each behind its length in one byte.
    pub const NAME: [u8; 4] = *b"NAME";
    /// Where the pieces lie, as for a zone's packs, and the pieces.
    pub const PACK: [u8; 4] = *b"PACK";
    pub const DATA: [u8; 4] = *b"DATA";
}

records! {
    WorldHead = 128 {
        /// As in `WorldHeader`, so that an old reader refuses the file by its version.
        magic: [u8; 8],
        major: u16,
        minor: u16,
        /// This head and the table of parts, never over `FIRST_BLOCK`.
        root_len: u32,
        file_len: u32,
        part_count: u32,
        /// Cells on a side. Cell (x, z) is number `(z + half) * side + x + half`.
        side: u32,
        /// Metres between cells.
        pitch: f32,
        kinds: u32,
        seed: u32,
        /// The front ends here: what is needed at the start. Behind it come the pieces.
        front_len: u32,
        reserved: [u32; 13],
        /// BLAKE3 of the first `root_len` bytes with this field zero.
        root_hash: [u8; 32],
    }

    /// One kind of zone.
    Kind = 192 {
        /// The zone file's `root_hash`, which leads to every other checksum in it.
        root_hash: [u8; 32],
        file_len: u32,
        flags: u32,
        bounds_min: [f32; 3],
        bounds_max: [f32; 3],
        ground: f32,
        /// Number of its piece. Pieces of kinds that stand side by side lie together.
        piece: u32,
        /// The first 13 of `ZoneHead::needs`.
        needs: [u32; 13],
        /// As in the zone's head, for the streamer: all it has to know before the zone's file is open.
        top: [u32; 8],
        /// Pages of a better far shape that never unload.
        far_pages: u32,
        shader_groups: u32,
        model_pages: u32,
        movers: u32,
        reserved: [u32; 5],
    }
}

/// What stands in for a kind of zone that has no seat.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct Piece {
    pub look: Look,
    /// What each point of its far record becomes in the block of 3 x 3 cells.
    pub morph: FarMorph,
}
impl Piece {
    pub fn check(&self) -> Result<()> {
        self.look.far.check()?;
        let n = self.look.far.header.point_count as usize;
        if n > FAR_POINTS || self.morph.0[..n].iter().any(|&t| t as usize >= n) {
            return Err(Error::Bad("morph of a far record"));
        }
        Ok(())
    }
}

/// The head and the table of parts.
#[derive(Clone, Copy, Debug)]
pub struct WorldRoot<'a> {
    pub head: &'a WorldHead,
    pub parts: &'a [Part],
}
impl<'a> WorldRoot<'a> {
    /// `bytes` is the start of the file, 4-byte aligned; more than the root is fine.
    pub fn parse(bytes: &'a [u8]) -> Result<Self> {
        let (h, rest) = bytes.split_at_checked(size_of::<WorldHead>()).ok_or(Error::Short("world header"))?;
        let head = &cast::<WorldHead>(h)?[0];
        if head.magic != WORLD_MAGIC {
            return Err(Error::Magic);
        }
        if head.major != WORLD_MAJOR {
            return Err(Error::Version { major: head.major, minor: head.minor });
        }
        let n = head.part_count.min(1024) as usize * size_of::<Part>();
        if head.root_len as usize != h.len() + n || head.root_len as usize > FIRST_BLOCK {
            return Err(Error::Bad("root length"));
        }
        let table = rest.get(..n).ok_or(Error::Short("table of parts"))?;
        if root_hash(head, table) != head.root_hash {
            return Err(Error::Hash("world root"));
        }
        let r = Self { head, parts: cast(table)? };
        r.check()?;
        Ok(r)
    }
    fn check(&self) -> Result<()> {
        let mut end = self.head.root_len as u64;
        for (i, p) in self.parts.iter().enumerate() {
            if p.offset.get() < end || self.parts[..i].iter().any(|q| q.tag == p.tag) || p.lanes != 0 {
                return Err(Error::Bad("parts of the world"));
            }
            end = p.offset.get().checked_add(p.stored as u64).ok_or(Error::Bad("offset overflow"))?;
        }
        let (pack, data) = (self.part(world_part::PACK)?, self.part(world_part::DATA)?);
        if end > self.head.file_len as u64
            || (pack.count, pack.first) != (self.head.kinds, 0)
            || data.offset.get() != self.head.front_len as u64
            || !(1..=1024).contains(&self.head.side)
            || !self.head.pitch.is_finite()
        {
            return Err(Error::Bad("world size"));
        }
        Ok(())
    }
    pub fn part(&self, tag: [u8; 4]) -> Result<&'a Part> {
        self.parts.iter().find(|p| p.tag == tag).ok_or(Error::MissingChunk(tag))
    }
}

fn root_hash(head: &WorldHead, table: &[u8]) -> [u8; 32] {
    let mut h = blake3::Hasher::new();
    h.update(bytes_of(&WorldHead { root_hash: [0; 32], ..*head }));
    h.update(table);
    *h.finalize().as_bytes()
}

/// All of a world but its pieces, opened and checked.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct WorldFront {
    pub head: WorldHead,
    pub kinds: Vec<Kind>,
    pub names: Vec<String>,
    pub cells: Vec<WorldCell>,
    pub blocks: Vec<FarBlock>,
    pub super_blocks: Vec<FarBlock>,
    pub movers: Vec<BigMover>,
    pub lights: Vec<BigLight>,
    pieces: Vec<u32>,
    list: [Part; 2],
}
impl WorldFront {
    /// `bytes` is the start of the file up to `front_len`, or more, 4-byte aligned.
    pub fn read(bytes: &[u8]) -> Result<Self> {
        let root = WorldRoot::parse(bytes)?;
        let mut u = Unpacker::default();
        let mut open = |tag| -> Result<Vec<u32>> {
            let p = root.part(tag)?;
            let mut out = Vec::new();
            unpack_part(p, slice(bytes, p.offset.get(), p.stored as u64, "part")?, &mut u, &mut out)?;
            Ok(out)
        };
        fn list<T: Pod>(raw: Vec<u32>) -> Result<Vec<T>> {
            Ok(cast::<T>(cast_slice(&raw))?.to_vec())
        }
        let names = open(world_part::NAME)?;
        let mut rest: &[u8] = cast_slice(&names);
        let mut names = Vec::new();
        for _ in 0..root.head.kinds {
            let (n, r) = rest.split_first().ok_or(Error::Bad("names"))?;
            let (name, r) = r.split_at_checked(*n as usize).ok_or(Error::Bad("names"))?;
            names.push(std::str::from_utf8(name).map_err(|_| Error::Bad("names"))?.to_string());
            rest = r;
        }
        let w = Self {
            head: *root.head,
            kinds: list(open(world_part::KIND)?)?,
            names,
            cells: list(open(world_part::CELL)?)?,
            blocks: list(open(world_part::BLK1)?)?,
            super_blocks: list(open(world_part::BLK2)?)?,
            movers: list(open(world_part::BMOV)?)?,
            lights: list(open(world_part::BLIT)?)?,
            pieces: open(world_part::PACK)?,
            list: [*root.part(world_part::PACK)?, *root.part(world_part::DATA)?],
        };
        w.check()?;
        Ok(w)
    }

    fn check(&self) -> Result<()> {
        let side = self.head.side as usize;
        let up = |n: usize| n.div_ceil(3) * n.div_ceil(3);
        if self.cells.len() != side * side
            || self.kinds.len() != self.head.kinds as usize
            || self.blocks.len() != up(side)
            || self.super_blocks.len() != up(side.div_ceil(3))
        {
            return Err(Error::Bad("world table sizes"));
        }
        self.entries()?;
        let mut used = vec![false; self.kinds.len()];
        for k in &self.kinds {
            let ends = k.bounds_min.iter().chain(&k.bounds_max).chain([&k.ground]);
            let fresh = used.get_mut(k.piece as usize).map(|u| !std::mem::replace(u, true));
            if fresh != Some(true) || !ends.into_iter().all(|v| v.is_finite()) {
                return Err(Error::Bad("kind of zone"));
            }
        }
        let inside = |first: u32, n: u16, len: usize| first as usize + n as usize <= len;
        for c in self.cells.iter().filter(|c| c.shard != NONE) {
            if c.shard as usize >= self.kinds.len()
                || c.turn > 3
                || !c.height.is_finite()
                || !inside(c.first_mover, c.mover_count, self.movers.len())
                || !inside(c.first_light, c.light_count, self.lights.len())
            {
                return Err(Error::Bad("cell"));
            }
        }
        self.blocks.iter().chain(&self.super_blocks).try_for_each(FarBlock::check)
    }

    /// Where each piece lies.
    pub fn entries(&self) -> Result<Entries<'_>> {
        Entries::of(&self.list[0], &self.list[1], &self.pieces)
    }
    /// Checks and opens the piece of a kind, from the bytes that its entry names.
    pub fn piece(&self, kind: usize, stored: &[u8], u: &mut Unpacker) -> Result<Box<Piece>> {
        let number = self.kinds.get(kind).ok_or(Error::Bad("kind of zone"))?.piece;
        let e = self.entries()?.get(number as usize).ok_or(Error::Bad("kind of zone"))?;
        let raw = u.pack(number, &e, stored)?;
        if raw.len() != size_of::<Piece>() {
            return Err(Error::Bad("length of a piece"));
        }
        let mut piece = Box::new(Piece::zeroed());
        bytemuck::bytes_of_mut(&mut *piece).copy_from_slice(raw);
        piece.check()?;
        Ok(piece)
    }
}

/// Everything a world file holds. `write` returns its bytes.
#[derive(Clone, Debug, Default)]
pub struct WorldFileParts {
    pub side: u32,
    pub pitch: f32,
    pub seed: u32,
    /// `piece` is filled in: pieces lie in the order of `near`.
    pub kinds: Vec<Kind>,
    pub names: Vec<String>,
    pub pieces: Vec<Piece>,
    /// All kinds, those that stand side by side one after another.
    pub near: Vec<u32>,
    pub cells: Vec<WorldCell>,
    pub blocks: Vec<FarBlock>,
    pub super_blocks: Vec<FarBlock>,
    pub movers: Vec<BigMover>,
    pub lights: Vec<BigLight>,
}
impl WorldFileParts {
    /// `zstd` packs bytes, since a good packer needs a C library that this crate avoids.
    pub fn write(&self, zstd: &dyn Fn(&[u8]) -> Vec<u8>) -> Result<Vec<u8>> {
        let n = self.kinds.len();
        if [self.names.len(), self.pieces.len(), self.near.len()] != [n; 3] {
            return Err(Error::Bad("kinds, names and pieces"));
        }
        let mut kinds = self.kinds.clone();
        let mut packs = Vec::new();
        for (i, &k) in self.near.iter().enumerate() {
            let piece = self.pieces.get(k as usize).ok_or(Error::Bad("kind of zone"))?;
            kinds[k as usize].piece = i as u32;
            packs.push(Pack { packing: crate::zone::packing::ZSTD, stored: zstd(bytes_of(piece)) });
        }
        let mut names = Vec::new();
        for name in &self.names {
            names.push(u8::try_from(name.len()).map_err(|_| Error::Bad("a name over 255 bytes"))?);
            names.extend(name.as_bytes());
        }
        let part = |tag, raw: &[u8]| made(Part { tag, ..Default::default() }, raw, zstd);
        let mut out: Vec<Made> = vec![
            part(world_part::KIND, cast_slice(&kinds)),
            part(world_part::CELL, cast_slice(&self.cells)),
            part(world_part::BLK2, cast_slice(&self.super_blocks)),
            part(world_part::BLK1, cast_slice(&self.blocks)),
            part(world_part::BMOV, cast_slice(&self.movers)),
            part(world_part::BLIT, cast_slice(&self.lights)),
            part(world_part::NAME, &names),
        ];
        out.extend(entries(0, 0, &packs.iter().collect::<Vec<_>>(), zstd)?);
        let root = size_of::<WorldHead>() + out.len() * size_of::<Part>();
        let mut at = root as u64;
        for (p, bytes) in &mut out {
            p.offset = crate::types::U64::new(at);
            p.stored = bytes.len() as u32;
            at += bytes.len() as u64;
        }
        let table: Vec<Part> = out.iter().map(|p| p.0).collect();
        let mut head = WorldHead {
            magic: WORLD_MAGIC,
            major: WORLD_MAJOR,
            minor: WORLD_MINOR,
            root_len: root as u32,
            file_len: u32::try_from(at).map_err(|_| Error::Bad("world file over 4 GB"))?,
            part_count: out.len() as u32,
            side: self.side,
            pitch: self.pitch,
            kinds: n as u32,
            seed: self.seed,
            front_len: table[table.len() - 1].offset.get() as u32,
            ..Default::default()
        };
        head.root_hash = root_hash(&head, cast_slice(&table));
        let mut file = [bytes_of(&head), cast_slice(&table)].concat();
        out.iter().for_each(|(_, bytes)| file.extend(bytes));
        Ok(file)
    }
}
