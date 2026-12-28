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
        // Only what is solid, as `crates/cook/examples/solid.rs` writes it before the rest is cooked.
        if let Some(rest) = bytes.strip_prefix(b"WSSOLID1") {
            let (len, rest) = rest.split_first_chunk::<8>().expect("its length");
            let (tables, raw) = rest.split_at(u64::from_le_bytes(*len) as usize);
            let tables = words_of(tables);
            let solid = Solid::parse(bytemuck::cast_slice(&tables), raw.len() as u64);
            let pages = solid.expect("its shapes").pages.iter();
            return Zone {
                pages: pages
                    .map(|p| raw[p.offset as usize..][..p.stored as usize].to_vec())
                    .collect(),
                tables,
                movers: vec![],
                clip_keys: vec![],
            };
        }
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
