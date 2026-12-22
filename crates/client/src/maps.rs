//! Maps of fields, cut into blocks of one size. Any free block serves any zone, so what is free never
//! falls apart into pieces too small for the next one. A block holds the last samples of its neighbour
//! too: a plant stands between four samples, and `wgsl/grow.wgsl` finds all four in one block.

use gpu::rows::{FIELD_BLOCK, FIELD_BLOCK_WORDS};

/// Samples from the start of one block to the start of the next.
const STEP: [u32; 2] = [FIELD_BLOCK[0] - 1, FIELD_BLOCK[1] - 1];

/// Blocks along x and z for a map of so many samples.
pub fn grid(samples: [u32; 2]) -> [u32; 2] {
    [0, 1].map(|i| samples[i].saturating_sub(1).div_ceil(STEP[i]))
}

/// How many blocks that is.
pub fn blocks(samples: [u32; 2]) -> u32 {
    let [x, z] = grid(samples);
    x * z
}

/// Cuts block `n` out of a map, two words to a sample, row after row. What lies beyond the map's edge
/// keeps what `block` had: no plant stands there.
pub fn cut(map: &[u32], [w, h]: [u32; 2], n: u32, block: &mut [u32]) {
    assert!(map.len() == (w * h * 2) as usize && block.len() == FIELD_BLOCK_WORDS as usize);
    let cols = grid([w, h])[0];
    let (x, z) = (n % cols * STEP[0], n / cols * STEP[1]);
    let wide = FIELD_BLOCK[0].min(w - x) as usize * 2;
    let rows = block.as_chunks_mut::<{ FIELD_BLOCK[0] as usize * 2 }>().0;
    for (row, to) in (z..h).zip(rows) {
        let from = ((row * w + x) * 2) as usize;
        to[..wide].copy_from_slice(&map[from..from + wide]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What `grow` reads: the four samples round a place, by way of the list of blocks.
    #[test]
    fn a_plant_finds_its_four_samples_in_one_block() {
        for [w, h] in [
            [501, 501],
            [128, 64],
            [129, 65],
            [2, 2],
            [178, 262],
            [255, 127],
        ] {
            let map: Vec<u32> = (0..w * h * 2).collect();
            let n = blocks([w, h]);
            // The blocks lie anywhere, here the last one first.
            let mut pool = vec![u32::MAX; (n * FIELD_BLOCK_WORDS) as usize];
            for i in 0..n {
                let at = ((n - 1 - i) * FIELD_BLOCK_WORDS) as usize;
                cut(
                    &map,
                    [w, h],
                    i,
                    &mut pool[at..][..FIELD_BLOCK_WORDS as usize],
                );
            }
            for z in 0..h - 1 {
                for x in 0..w - 1 {
                    let i = z / 63 * ((w + 125) / 127) + x / 127;
                    let first = (n - 1 - i) * FIELD_BLOCK_WORDS + (z % 63 * 128 + x % 127) * 2;
                    let got = [first, first + 2, first + 256, first + 258];
                    let is = [
                        z * w + x,
                        z * w + x + 1,
                        (z + 1) * w + x,
                        (z + 1) * w + x + 1,
                    ];
                    assert_eq!(
                        got.map(|g| pool[g as usize]),
                        is.map(|s| s * 2),
                        "{w}x{h}: {x}, {z}"
                    );
                    assert_eq!(pool[got[3] as usize + 1], is[3] * 2 + 1);
                }
            }
        }
    }

    #[test]
    fn half_a_kilometre_at_a_metre_a_sample_wastes_little() {
        assert_eq!(blocks([501, 501]), 32);
        const { assert!(32 * FIELD_BLOCK_WORDS < 501 * 501 * 2 * 105 / 100) };
        assert_eq!((blocks([1, 9]), blocks([0, 0])), (0, 0));
    }
}
