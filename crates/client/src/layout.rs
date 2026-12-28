//! Which zone stands where.

use std::collections::BTreeMap;

use bytemuck::{Pod, Zeroable, cast_slice};
use format::PAGE_SIZE;
use format::world::{FarRecord, World};

use crate::order::AROUND;
use crate::packed::{self, Source};
use crate::shadergen::Rng;
use crate::zone::block_page;

/// One zone standing in the world.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Pod, Zeroable)]
pub struct Place {
    pub cell: [i32; 2],
    /// Which kind of zone.
    pub kind: u32,
}

/// A coarse shape for 3 x 3 or 9 x 9 zones, as a page.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Block {
    /// The cell whose middle its metres count from.
    pub cell: [i32; 2],
    /// Without the zeros at its end: there are hundreds of these, and most are nearly empty.
    pub page: Vec<u32>,
}

/// Without what is empty at the end of a page.
fn trimmed(mut page: Vec<u32>) -> Vec<u32> {
    page.truncate(page.iter().rposition(|w| *w != 0).map_or(0, |last| last + 1));
    page.shrink_to_fit();
    page
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Layout {
    pub places: Vec<Place>,
    /// The 3 x 3 blocks and then the 9 x 9 ones, in the streamer's order. Empty if nobody
    /// cooked any, which is fine for a world too small to need them.
    pub blocks: Vec<Block>,
    /// The far shape of each kind, from the world file. Empty without one.
    pub far: Vec<FarRecord>,
}

/// `side` x `side` cells round the middle, with no two neighbours alike where that can be.
pub fn shuffled(side: i32, kinds: u32) -> Layout {
    let mut rng = Rng::new(7);
    let mut places: Vec<Place> = Vec::new();
    for i in 0..side * side {
        let cell = [i % side - side / 2, i / side - side / 2];
        let near = |p: &&Place| {
            let away = [p.cell[0] - cell[0], p.cell[1] - cell[1]].map(i32::abs);
            away[0] <= 1 && away[1] <= 1
        };
        let mut left: Vec<u32> = (0..kinds).collect();
        left.retain(|&k| !places.iter().filter(near).any(|p| p.kind == k));
        let kind = match left.len() {
            0 => rng.below(kinds as usize) as u32,
            n => left[rng.below(n)],
        };
        places.push(Place { cell, kind });
    }
    // The first kind stands where the flight starts.
    if let Some(middle) = places.iter().position(|p| p.cell == [0, 0]) {
        let was = places[middle].kind;
        for p in &mut places {
            p.kind = match p.kind {
                k if k == was => 0,
                0 => was,
                k => k,
            };
        }
    }
    Layout {
        places,
        ..Layout::default()
    }
}

/// The cells of the 3 x 3 blocks and then the 9 x 9 ones, in the order the streamer numbers
/// them, as places in the world file's own lists.
fn block_order(places: &[Place], half: i32, wide: i32) -> [Vec<usize>; 2] {
    let mut tree: BTreeMap<(i32, i32), BTreeMap<(i32, i32), ()>> = BTreeMap::new();
    for p in places {
        let at = |size: i32| ((p.cell[1] + half) / size, (p.cell[0] + half) / size);
        tree.entry(at(9)).or_default().insert(at(3), ());
    }
    let wider = (wide + 2) / 3;
    let number = |(z, x): (i32, i32), n: i32| (z * n + x) as usize;
    let threes = tree.values().flat_map(|m| m.keys());
    [
        threes.map(|&at| number(at, wide)).collect(),
        tree.keys().map(|&at| number(at, wider)).collect(),
    ]
}

/// The file of one kind of zone.
#[derive(Clone)]
pub struct KindFile {
    pub name: String,
    /// What the file's hash was when the world was made, if there is a world file.
    pub hash: Option<[u8; 32]>,
    /// Bytes of the file, or 0 if there is no world file.
    pub size: u64,
}

/// Reads a world file. It has to start on a 4-byte boundary.
pub fn from_world(file: &[u8]) -> Result<(Vec<KindFile>, Layout), String> {
    let w = World::parse(file).map_err(|e| e.to_string())?;
    let names = w.shards.iter().map(|s| {
        let name = String::from_utf8_lossy(&s.name);
        KindFile {
            name: name.trim_end_matches('\0').to_string(),
            hash: Some(s.root_hash),
            size: s.file_len.get(),
        }
    });
    let side = w.header.side as i32;
    let half = side / 2;
    let mut places = Vec::new();
    // One that stands nowhere keeps an empty shape.
    let mut far = vec![FarRecord::zeroed(); w.shards.len()];
    for (i, c) in w.cells.iter().enumerate() {
        if c.shard == format::NONE {
            continue;
        }
        if c.turn != 0 || c.height != 0.0 {
            return Err("this world turns or lifts a zone, which the page can't draw yet".into());
        }
        far[c.shard as usize] = w.far[c.far_record as usize];
        let i = i as i32;
        places.push(Place {
            cell: [i % side - half, i / side - half],
            kind: c.shard,
        });
    }
    // The streamer counts blocks from the first cell that has a zone in it.
    let low = |k: usize| places.iter().map(|p| p.cell[k]).min();
    if low(0) != Some(-half) || low(1) != Some(-half) {
        return Err("the first row or column of this world is empty".into());
    }
    let wide = (side + 2) / 3;
    let [threes, nines] = block_order(&places, half, wide);
    let mut blocks = Vec::new();
    for (list, from, n, size) in [
        (threes, w.blocks, wide, 3),
        (nines, w.super_blocks, (wide + 2) / 3, 9),
    ] {
        for i in list {
            let block = from.get(i).ok_or("the world file is missing a block")?;
            let i = i as i32;
            blocks.push(Block {
                cell: [i % n, i / n].map(|b| b * size + size / 2 - half),
                page: trimmed(block_page(block)?),
            });
        }
    }
    Ok((
        names.collect(),
        Layout {
            places,
            blocks,
            far,
        },
    ))
}

impl Layout {
    /// The kind that stands in this cell.
    pub fn kind_at(&self, cell: [i32; 2]) -> Option<u32> {
        let place = self.places.iter().find(|p| p.cell == cell);
        place.map(|p| p.kind)
    }

    /// The kinds that stand in the 5 x 5 cells round this one.
    pub fn kinds_round(&self, cell: [i32; 2]) -> Vec<u32> {
        let near = |p: &&Place| (0..2).all(|k| (p.cell[k] - cell[k]).abs() <= AROUND);
        let mut kinds: Vec<u32> = self.places.iter().filter(near).map(|p| p.kind).collect();
        kinds.sort_unstable();
        kinds.dedup();
        kinds
    }

    /// Hands over how many places there are, the places, the same for the far shapes, and then the cell and the page of each block.
    pub fn pack(&self, out: &mut dyn FnMut(&[u8])) {
        out(&(self.places.len() as u32).to_le_bytes());
        out(cast_slice(&self.places));
        out(&(self.far.len() as u32).to_le_bytes());
        out(cast_slice(&self.far));
        for b in &self.blocks {
            out(cast_slice(&b.cell));
            out(&(b.page.len() as u32).to_le_bytes());
            out(cast_slice(&b.page));
        }
    }

    /// Reads what `pack` handed over, or nothing if it is something else.
    pub fn from_packed(from: &mut impl Source) -> Option<Layout> {
        let count = packed::number(from)? as usize;
        let places = packed::list(from, count.checked_mul(size_of::<Place>())?)?;
        let count = packed::number(from)? as usize;
        let far = packed::list(from, count.checked_mul(size_of::<FarRecord>())?)?;
        let mut blocks = Vec::new();
        while from.left() > 0 {
            let cell = [packed::number(from)?, packed::number(from)?].map(|v| v as i32);
            let words = packed::number(from)? as usize;
            let page = packed::list(from, Some(words * 4).filter(|b| *b <= PAGE_SIZE)?)?;
            blocks.push(Block { cell, page });
        }
        Some(Layout {
            places,
            blocks,
            far,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_loses_only_its_empty_end() {
        assert_eq!(trimmed(vec![1, 0, 2, 0, 0]), [1, 0, 2]);
        assert_eq!(trimmed(vec![0; 9]), []);
        assert_eq!(trimmed(vec![3; 4]), [3; 4]);
    }

    #[test]
    fn neighbours_differ_and_the_first_kind_is_in_the_middle() {
        let l = shuffled(9, 5);
        assert_eq!(l.places.len(), 81);
        let alike = |a: &Place, b: &Place| {
            a.kind == b.kind && (a.cell[0] - b.cell[0]).abs() + (a.cell[1] - b.cell[1]).abs() == 1
        };
        let pairs = l
            .places
            .iter()
            .flat_map(|a| l.places.iter().map(move |b| (a, b)));
        assert!(!pairs.into_iter().any(|(a, b)| alike(a, b)));
        let middle = l.places.iter().find(|p| p.cell == [0, 0]).unwrap();
        assert_eq!(middle.kind, 0);
        assert_eq!(shuffled(1, 1).places.len(), 1);
    }

    #[test]
    fn a_layout_survives_the_trip() {
        let mut l = shuffled(3, 2);
        l.blocks.push(Block {
            cell: [-4, 5],
            page: vec![7; format::PAGE_SIZE / 4],
        });
        l.far = vec![FarRecord::zeroed(); 2];
        l.far[1].header.error = 9.0;
        let mut bytes = Vec::new();
        l.pack(&mut |b| bytes.extend(b));
        assert_eq!(Layout::from_packed(&mut &bytes[..]), Some(l));
        let short = &mut &bytes[..bytes.len() - 1];
        assert_eq!(Layout::from_packed(short), None);
    }

    #[test]
    fn blocks_are_in_the_streamers_order() {
        // 12 x 12 cells make 4 x 4 blocks, in 2 x 2 blocks of blocks.
        let places: Vec<Place> = (0..144)
            .map(|i| Place {
                cell: [i % 12, i / 12],
                kind: 0,
            })
            .collect();
        let [threes, nines] = block_order(&places, 0, 4);
        assert_eq!(threes[..4], [0, 1, 2, 4]);
        assert_eq!(threes[9..12], [3, 7, 11]);
        assert_eq!(nines, [0, 1, 2, 3]);
    }

    /// `WORLD_FILE=/path/x.wsworld cargo test -p client` also tries a real one.
    #[test]
    fn a_real_world_can_be_read() {
        let Ok(path) = std::env::var("WORLD_FILE") else {
            return;
        };
        let (names, l) = from_world(&std::fs::read(path).unwrap()).unwrap();
        assert!(l.places.iter().all(|p| (p.kind as usize) < names.len()));
        let names: Vec<_> = names.iter().map(|n| &n.name).collect();
        println!(
            "{names:?}: {} zones, {} blocks",
            l.places.len(),
            l.blocks.len()
        );
    }
}
