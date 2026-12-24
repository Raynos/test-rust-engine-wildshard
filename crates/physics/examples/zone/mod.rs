//! What is solid in a zone file and what moves in it, out of either form that zone files have.

use format::solid::Solid;
use format::zone::{SOLIDS, Unpacker, ZoneFile};
use format::{ClipKey, Mover, Shard};

pub struct Zone {
    /// In whole words, since its records need that.
    tables: Vec<u32>,
    /// Each page as `Solid::unpack` takes it.
    pub pages: Vec<Vec<u8>>,
    pub movers: Vec<Mover>,
    pub clip_keys: Vec<ClipKey>,
}

impl Zone {
    pub fn open(path: &str) -> Zone {
        let file = std::fs::read(path).expect("a .wshard");
        let mut words = vec![0u128; file.len().div_ceil(16)];
        let bytes: &mut [u8] = bytemuck::cast_slice_mut(&mut words);
        bytes[..file.len()].copy_from_slice(&file);
        let bytes = &bytes[..file.len()];
        if let Ok(shard) = Shard::parse(bytes) {
            let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64);
            let pages = solid.expect("its shapes").pages.iter();
            return Zone {
                tables: words_of(shard.solid),
                pages: pages
                    .map(|p| shard.solid_pages[p.offset as usize..][..p.stored as usize].to_vec())
                    .collect(),
                movers: shard.movers.to_vec(),
                clip_keys: shard.clip_keys.to_vec(),
            };
        }
        let zone = ZoneFile::read(bytes).expect("a zone file");
        let things = zone.things().expect("its tables");
        let mut unpacker = Unpacker::default();
        let count = zone.front.head.solid_pages as usize;
        Zone {
            tables: words_of(things.solid),
            pages: (0..count)
                .map(|i| {
                    zone.pack(SOLIDS, i, &mut unpacker)
                        .expect("a solid page")
                        .to_vec()
                })
                .collect(),
            movers: things.movers.to_vec(),
            clip_keys: things.clip_keys.to_vec(),
        }
    }
    /// The tables of what is solid, for `Touch::put_tables`.
    pub fn tables(&self) -> &[u8] {
        bytemuck::cast_slice(&self.tables)
    }
    pub fn solid(&self) -> Solid<'_> {
        Solid::trusted(self.tables()).expect("its shapes")
    }
}

fn words_of(bytes: &[u8]) -> Vec<u32> {
    let words = bytes.as_chunks::<4>().0.iter();
    words.map(|w| u32::from_ne_bytes(*w)).collect()
}
