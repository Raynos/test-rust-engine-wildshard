//! What this needs of a cooked zone, from a file of the old form or the new one.

use format::solid::{SLOT, Solid};
use format::types::Space;
use format::zone::{SOLIDS, Unpacker, ZoneFile};
use format::{Shard, read};
use glam::Vec3;

pub struct Zone {
    /// Hashes of their names.
    pub spaces: Vec<u32>,
    pub movers: Vec<u32>,
    boxes: Vec<Space>,
    /// The tables of its solid shapes, aligned, and all their pages.
    tables: Vec<u128>,
    len: usize,
    pub pages: Vec<Box<[u32; SLOT]>>,
}

fn aligned(bytes: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(bytes);
    words
}

fn text(e: read::Error) -> String {
    format!("{e:?}")
}

impl Zone {
    pub fn open(path: &str) -> Result<Self, String> {
        let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
        let words = aligned(&bytes);
        let bytes = &bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()];
        if let Ok(shard) = Shard::parse(bytes) {
            let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).map_err(text)?;
            return Self::of(&shard.things, solid.pages.len(), |i, out| {
                let e = &solid.pages[i];
                solid.unpack(i, &shard.solid_pages[e.offset as usize..][..e.stored as usize], out)
            })
            .map_err(text);
        }
        let zone = ZoneFile::read(bytes).map_err(text)?;
        let things = zone.things().map_err(text)?;
        let solid = zone.solid().map_err(text)?.ok_or("nothing in it is solid")?;
        let mut u = Unpacker::default();
        Self::of(&things, solid.pages.len(), |i, out| solid.unpack(i, zone.pack(SOLIDS, i, &mut u)?, out))
            .map_err(text)
    }
    fn of(
        t: &read::Things<'_>,
        pages: usize,
        mut page: impl FnMut(usize, &mut [u32; SLOT]) -> Result<(), read::Error>,
    ) -> Result<Self, read::Error> {
        let mut all = Vec::with_capacity(pages);
        for i in 0..pages {
            let mut p = Box::new([0u32; SLOT]);
            page(i, &mut p)?;
            all.push(p);
        }
        Ok(Self {
            spaces: t.spaces.iter().map(|s| s.name).collect(),
            movers: t.movers.iter().map(|m| m.name).collect(),
            boxes: t.spaces.to_vec(),
            tables: aligned(t.solid),
            len: t.solid.len(),
            pages: all,
        })
    }
    pub fn tables(&self) -> &[u8] {
        &bytemuck::cast_slice::<u128, u8>(&self.tables)[..self.len]
    }
    /// The name's hash of the space a point is in: the smallest box round it, else the first space.
    pub fn space_at(&self, p: Vec3) -> u32 {
        let (min, max) = (|s: &Space| Vec3::from(s.box_min), |s: &Space| Vec3::from(s.box_max));
        let size = |s: &Space| (max(s) - min(s)).element_product();
        let round = |s: &&Space| p.cmpge(min(s)).all() && p.cmple(max(s)).all();
        let inner = self.boxes.iter().skip(1).filter(round).min_by(|a, b| size(a).total_cmp(&size(b)));
        inner.or(self.boxes.first()).map_or(0, |s| s.name)
    }
}
