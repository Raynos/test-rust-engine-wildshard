//! `name.floor`: one picture of a zone's floors, seen from above, for the low graphics. `cook floor` makes it, for exactly
//! one zone file.
//!
//! All little-endian: "WSFL", the version, how many rows, 0; the zone file's `root_hash`; the [`Row`]s; then each mip's blocks of ASTC 4 x 4, sRGB, the
//! largest first. Alpha is 0 where there is no floor, [`PLAIN`] where there is, and more where it glows.

use bytemuck::{Pod, Zeroable};

/// Of the first mip.
pub const SIZE: [usize; 2] = [1536, 1024];
pub const MIPS: usize = 5;
/// The alpha of a floor that doesn't glow. Above it lies the root of its share of [`Row::glow`].
pub const PLAIN: f32 = 0.25;
const MAGIC: [u8; 4] = *b"WSFL";
const VERSION: u32 = 2;
/// More materials than any zone has floors.
const MOST_ROWS: usize = 256;

/// Where one material's floor is in the picture.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct Row {
    /// Its number in the zone's file.
    pub material: u32,
    /// From this height up, in zone metres.
    pub low: f32,
    /// How many times its colour the strongest glow is.
    pub glow: f32,
    /// What finished light was divided by, where a material lights itself.
    pub light: f32,
    /// u and v in a metre of x and z, and at 0.
    pub scale: [f32; 2],
    pub from: [f32; 2],
    /// The least and the greatest u and v that are its own.
    pub part: [f32; 4],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Floor<'a> {
    /// `root_hash` of the zone file that it was made for. A zone cooked anew has other materials under the same numbers.
    pub of: [u8; 32],
    pub rows: Vec<Row>,
    /// All mips.
    pub blocks: &'a [u8],
}

/// The sizes of the mips in texels, each with its bytes.
pub fn mips() -> impl Iterator<Item = ([usize; 2], usize)> {
    (0..MIPS).map(|m| SIZE.map(|s| s >> m)).map(|[w, h]| ([w, h], w * h))
}

pub fn write(of: &[u8; 32], rows: &[Row], blocks: &[u8]) -> Vec<u8> {
    let head = [u32::from_le_bytes(MAGIC), VERSION, rows.len() as u32, 0];
    [bytemuck::cast_slice(&head), of, bytemuck::cast_slice(rows), blocks].concat()
}

/// None: it isn't one, or it isn't whole.
pub fn read(file: &[u8]) -> Option<Floor<'_>> {
    let (head, rest) = file.split_at_checked(16)?;
    let head: [u32; 4] = bytemuck::pod_read_unaligned(head);
    let (&of, rest) = rest.split_first_chunk()?;
    let rows = head[2] as usize;
    if head[..2] != [u32::from_le_bytes(MAGIC), VERSION] || rows > MOST_ROWS {
        return None;
    }
    let (rows, blocks) = rest.split_at_checked(rows * size_of::<Row>())?;
    let rows: Vec<Row> = rows.as_chunks::<{ size_of::<Row>() }>().0.iter().map(|r| bytemuck::pod_read_unaligned(r)).collect();
    let is_whole = blocks.len() == mips().map(|m| m.1).sum::<usize>();
    let is_good = |r: &Row| bytemuck::cast_ref::<Row, [f32; 12]>(r)[1..].iter().all(|v| v.is_finite());
    (is_whole && rows.iter().all(is_good)).then_some(Floor { of, rows, blocks })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_written_is_read_and_nothing_broken() {
        let rows = [Row { material: 7, low: 221.0, scale: [0.1; 2], ..Row::default() }, Row::default()];
        let blocks: Vec<u8> = (0..mips().map(|m| m.1).sum::<usize>()).map(|i| i as u8).collect();
        let file = write(&[9; 32], &rows, &blocks);
        let odd = [&[0], &file[..]].concat(); // at an odd address
        assert_eq!(read(&odd[1..]), Some(Floor { of: [9; 32], rows: rows.to_vec(), blocks: &blocks }));
        for cut in [0, 15, 16, 40, 48, 80, file.len() - 1] {
            assert_eq!(read(&file[..cut]), None);
        }
        let with = |at: usize, v: u32| {
            let mut f = file.clone();
            f[at..at + 4].copy_from_slice(&v.to_le_bytes());
            f
        };
        for bad in [with(0, 1), with(4, 1), with(8, 3), with(8, u32::MAX), with(52, f32::NAN.to_bits())] {
            assert_eq!(read(&bad), None);
        }
    }
}
