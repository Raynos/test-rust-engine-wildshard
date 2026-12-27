//! `world.grain`: how the zones' grounds look from close by, for the low graphics, a small tile for each. `cook grain` makes it.
//! The picture of a floor, [`super::floor`], has a texel every half a metre; this has what is finer.
//!
//! All little-endian: "WSGR", the version, how many rows, how many tiles; the [`Row`]s; then the tiles, a byte a texel: how
//! bright a spot is against its surroundings, [`EVEN`] is the same. A tile fits its own other edge.

use bytemuck::{Pod, Zeroable};

/// Texels each way.
pub const SIDE: usize = 128;
/// Metres each way.
pub const METRES: f32 = 3.2;
pub const EVEN: f32 = 128.0;
/// The card has room for so many tiles.
pub const MOST: usize = 24;
const MAGIC: [u8; 4] = *b"WSGR";
const VERSION: u32 = 1;
const MOST_ROWS: usize = 1024;

/// A material that wears a tile.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct Row {
    /// `root_hash` of its zone's file.
    pub of: [u8; 32],
    /// Its number in there.
    pub material: u32,
    pub tile: u32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Grain<'a> {
    pub rows: Vec<Row>,
    pub tiles: Vec<&'a [u8]>,
}

pub fn write(rows: &[Row], tiles: &[Vec<u8>]) -> Vec<u8> {
    let head = [u32::from_le_bytes(MAGIC), VERSION, rows.len() as u32, tiles.len() as u32];
    [bytemuck::cast_slice(&head), bytemuck::cast_slice(rows), &tiles.concat()].concat()
}

/// None: it isn't one, or it isn't whole.
pub fn read(file: &[u8]) -> Option<Grain<'_>> {
    let (head, rest) = file.split_at_checked(16)?;
    let head: [u32; 4] = bytemuck::pod_read_unaligned(head);
    let [rows, tiles] = [head[2] as usize, head[3] as usize];
    if head[..2] != [u32::from_le_bytes(MAGIC), VERSION] || rows > MOST_ROWS || tiles > MOST {
        return None;
    }
    let (rows, rest) = rest.split_at_checked(rows * size_of::<Row>())?;
    let rows: Vec<Row> = rows.as_chunks::<{ size_of::<Row>() }>().0.iter().map(|r| bytemuck::pod_read_unaligned(r)).collect();
    let is_whole = rest.len() == tiles * SIDE * SIDE && rows.iter().all(|r| (r.tile as usize) < tiles);
    is_whole.then(|| Grain { rows, tiles: rest.as_chunks::<{ SIDE * SIDE }>().0.iter().map(|t| &t[..]).collect() })
}

/// A tile and the smaller ones of it, down to one texel.
pub fn mips(tile: &[u8]) -> Vec<Vec<u8>> {
    let mut all = vec![tile.to_vec()];
    let mut side = SIDE;
    while side > 1 {
        let of = &all[all.len() - 1];
        let half = side / 2;
        let at = |i: usize| {
            let (x, y) = (i % half * 2, i / half * 2);
            let sum: u32 = [0, 1, side, side + 1].iter().map(|k| u32::from(of[y * side + x + k])).sum();
            ((sum + 2) / 4) as u8
        };
        let next = (0..half * half).map(at).collect();
        all.push(next);
        side = half;
    }
    all
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_written_is_read_and_nothing_broken() {
        let rows = [Row { of: [3; 32], material: 7, tile: 1 }, Row::default()];
        let tiles: Vec<Vec<u8>> = (0..2u8).map(|t| (0..SIDE * SIDE).map(|i| i as u8 ^ t).collect()).collect();
        let file = write(&rows, &tiles);
        let odd = [&[0], &file[..]].concat();
        let made = read(&odd[1..]).unwrap();
        assert_eq!((made.rows, made.tiles), (rows.to_vec(), tiles.iter().map(Vec::as_slice).collect()));
        for cut in [0, 15, 16, 95, file.len() - 1] {
            assert_eq!(read(&file[..cut]), None);
        }
        let with = |at: usize, v: u32| {
            let mut f = file.clone();
            f[at..at + 4].copy_from_slice(&v.to_le_bytes());
            f
        };
        // Another magic, another version, too many rows, too many tiles, and a tile that isn't there.
        for bad in [with(0, 1), with(4, 9), with(8, u32::MAX), with(12, 3), with(12, u32::MAX), with(52, 2)] {
            assert_eq!(read(&bad), None);
        }
    }

    #[test]
    fn smaller_tiles_are_as_bright() {
        let tile: Vec<u8> = (0..SIDE * SIDE).map(|i| if (i / 4 + i / SIDE / 4).is_multiple_of(2) { 100 } else { 156 }).collect();
        let all = mips(&tile);
        assert_eq!(all.iter().map(Vec::len).collect::<Vec<_>>(), (0..8).map(|m| (SIDE >> m) * (SIDE >> m)).collect::<Vec<_>>());
        assert_eq!(all[7], [128]);
    }
}
