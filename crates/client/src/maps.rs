//! Maps of fields, cut into blocks of one size. Any free block serves any zone, so what is free never
//! falls apart into pieces too small for the next one. A block holds the last samples of its neighbour
//! too: a plant stands between four samples, and `wgsl/grow.wgsl` finds all four in one block.

use std::ops::Range;

use format::field::Sample;
use gpu::rows::{FIELD_BLOCK, FIELD_BLOCK_WORDS};

/// Samples from the start of one block to the start of the next.
pub const STEP: [u32; 2] = [FIELD_BLOCK[0] - 1, FIELD_BLOCK[1] - 1];

/// Blocks along x and z for a map of so many samples.
pub fn grid(samples: [u32; 2]) -> [u32; 2] {
    [0, 1].map(|i| samples[i].saturating_sub(1).div_ceil(STEP[i]))
}

/// How many blocks that is.
pub fn blocks(samples: [u32; 2]) -> u32 {
    let [x, z] = grid(samples);
    x * z
}

/// Cuts block `n` out of a map, row after row. What lies beyond the map's edge keeps what `block` had:
/// no plant stands there.
fn cut<T: Copy>(map: &[T], [w, h]: [u32; 2], n: u32, block: &mut [T]) {
    assert!(map.len() == (w * h) as usize && block.len() == SAMPLES);
    let cols = grid([w, h])[0];
    let (x, z) = (n % cols * STEP[0], n / cols * STEP[1]);
    let wide = FIELD_BLOCK[0].min(w - x) as usize;
    let rows = block.chunks_mut(FIELD_BLOCK[0] as usize);
    for (row, to) in (z..h).zip(rows) {
        let from = (row * w + x) as usize;
        to[..wide].copy_from_slice(&map[from..from + wide]);
    }
}

/// Samples of a block. Each is two words.
const SAMPLES: usize = FIELD_BLOCK_WORDS as usize / 2;

/// The map of one field, for a message to the drawing worker.
pub struct CutMap {
    size: [u32; 2],
    samples: Vec<Sample>,
}

impl CutMap {
    pub fn new(size: [u32; 2], samples: Vec<Sample>) -> CutMap {
        CutMap { size, samples }
    }

    /// How many blocks there are.
    pub fn blocks(&self) -> u32 {
        blocks(self.size)
    }

    /// Hands over these blocks, one after another. Each is `FIELD_BLOCK_WORDS` long.
    pub fn pack(&self, which: &[u32], out: &mut dyn FnMut(&[u8])) {
        let mut block = vec![Sample::default(); SAMPLES];
        for &n in which {
            block.fill(Sample::default());
            cut(&self.samples, self.size, n, &mut block);
            out(bytemuck::cast_slice(&block));
        }
    }
}

/// A map as it came.
pub trait Blocks {
    /// How many blocks it has.
    fn blocks(&self) -> f64;
}

/// Kinds that wait for their maps, and how much of them is on the card. Each field's map is asked for
/// by itself, and it doesn't matter which comes first. `T` is what the maps are for, and `B` a map.
pub struct Waits<T, B> {
    all: Vec<Wait<T, B>>,
    /// No two maps ever have the same ticket, so an answer for a seat that is gone finds nobody.
    ticket: u32,
}

struct Wait<T, B> {
    what: T,
    tickets: Range<u32>,
    fields: Vec<Field<B>>,
    broken: bool,
}

struct Field<B> {
    /// Its first block among those of all fields.
    first: u32,
    blocks: u32,
    written: u32,
    came: Option<B>,
}

impl<T, B: Blocks> Waits<T, B> {
    pub fn new(room: usize) -> Self {
        Waits {
            all: Vec::with_capacity(room),
            ticket: 0,
        }
    }

    pub fn is_empty(&self) -> bool {
        self.all.is_empty()
    }

    /// Waits for maps of so many blocks, and says which tickets to ask for them with.
    pub fn begin(&mut self, what: T, blocks: impl Iterator<Item = u32>) -> Range<u32> {
        let mut first = 0;
        let field = |blocks| {
            first += blocks;
            Field {
                first: first - blocks,
                blocks,
                written: 0,
                came: None,
            }
        };
        let fields: Vec<_> = blocks.map(field).collect();
        let tickets = self.ticket..self.ticket + fields.len() as u32;
        self.ticket = tickets.end;
        self.all.push(Wait {
            what,
            tickets: tickets.clone(),
            fields,
            broken: false,
        });
        tickets
    }

    /// A map has come, or never will. One that nobody waits for any more is dropped.
    pub fn take(&mut self, ticket: u32, came: Option<B>) {
        let Some(w) = self.all.iter_mut().find(|w| w.tickets.contains(&ticket)) else {
            return;
        };
        let field = &mut w.fields[(ticket - w.tickets.start) as usize];
        match came {
            Some(b) if b.blocks() == field.blocks as f64 => field.came = Some(b),
            _ => w.broken = true,
        }
    }

    /// Has up to `most` blocks written: number so many of all fields', from that place in a map.
    pub fn write(&mut self, most: usize, mut write: impl FnMut(&T, u32, &B, u32)) {
        let mut left = most as u32;
        for w in self.all.iter_mut().filter(|w| !w.broken) {
            for f in &mut w.fields {
                let Some(map) = &f.came else {
                    continue;
                };
                let now = left.min(f.blocks - f.written);
                for n in f.written..f.written + now {
                    write(&w.what, f.first + n, map, n);
                }
                (f.written, left) = (f.written + now, left - now);
                if f.written == f.blocks {
                    f.came = None;
                }
            }
        }
    }

    /// Somebody who needn't wait any longer, and whether all maps are written.
    pub fn done(&mut self) -> Option<(T, bool)> {
        let over = |w: &Wait<T, B>| w.broken || w.fields.iter().all(|f| f.written == f.blocks);
        let w = self.all.remove(self.all.iter().position(over)?);
        Some((w.what, !w.broken))
    }

    /// Somebody who doesn't want them any longer.
    pub fn remove(&mut self, is: impl Fn(&T) -> bool) -> Option<T> {
        let i = self.all.iter().position(|w| is(&w.what))?;
        Some(self.all.remove(i).what)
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
            let map: Vec<[u32; 2]> = (0..w * h).map(|i| [i * 2, i * 2 + 1]).collect();
            let n = blocks([w, h]);
            // The blocks lie anywhere, here the last one first.
            let mut pool = vec![[u32::MAX; 2]; n as usize * SAMPLES];
            for i in 0..n {
                let at = (n - 1 - i) as usize * SAMPLES;
                cut(&map, [w, h], i, &mut pool[at..][..SAMPLES]);
            }
            let pool = pool.as_flattened();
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

    #[test]
    fn a_map_packs_into_its_blocks() {
        let sample = |i: u32| Sample {
            height: i as u16,
            ..Default::default()
        };
        let map = CutMap::new([130, 65], (0..130 * 65).map(sample).collect());
        let mut out: Vec<Vec<u8>> = Vec::new();
        map.pack(&[0, 1, 2, 3], &mut |b| out.push(b.to_vec()));
        assert_eq!((out.len(), map.blocks()), (4, 4));
        let mut two: Vec<Vec<u8>> = Vec::new();
        map.pack(&[3, 1], &mut |b| two.push(b.to_vec()));
        assert!(two[0] == out[3] && two[1] == out[1]);
        let height = |block: usize, x: usize, z: usize| {
            let at = (z * 128 + x) * 8;
            u16::from_le_bytes([out[block][at], out[block][at + 1]]) as usize
        };
        assert_eq!(height(0, 5, 2), 2 * 130 + 5);
        // The second one has only three columns of the map, and nothing of the first one's beyond them.
        let edge = [height(1, 0, 3), height(1, 2, 3)];
        assert_eq!(edge, [3 * 130 + 127, 3 * 130 + 129]);
        assert_eq!(height(1, 3, 3), 0);
        assert_eq!(height(3, 2, 1), 64 * 130 + 129);
    }

    impl Blocks for (char, u32) {
        fn blocks(&self) -> f64 {
            self.1 as f64
        }
    }

    /// Whose maps come late holds up nobody else, and leaves nothing behind when its seat goes.
    #[test]
    fn maps_come_in_any_order() {
        let mut free: Vec<u32> = (0..10).collect();
        let mut waits = Waits::new(4);
        let mut sit = |waits: &mut Waits<_, _>, name, fields: &[u32]| {
            let own = free.split_off(free.len() - fields.iter().sum::<u32>() as usize);
            waits.begin((name, own), fields.iter().copied())
        };
        let slow = sit(&mut waits, "slow", &[2, 3]);
        let quick = sit(&mut waits, "quick", &[1, 0, 3]);
        assert_eq!((slow.clone(), quick.clone()), (0..2, 2..5));

        // Its last field comes first. Three blocks fit into a frame.
        waits.take(quick.start + 2, Some(('c', 3)));
        let mut card = vec![None; 10];
        let mut frame = |waits: &mut Waits<(&str, Vec<u32>), (char, u32)>, most| {
            let mut n = 0;
            waits.write(most, |(_, own), block, map, at| {
                card[own[block as usize] as usize] = Some((map.0, at));
                n += 1;
            });
            (n, card.clone())
        };
        assert_eq!(frame(&mut waits, 2).0, 2);
        assert!(waits.done().is_none());
        waits.take(quick.start, Some(('a', 1)));
        assert_eq!(frame(&mut waits, 3).0, 2);
        let ((name, own), whole) = waits.done().unwrap();
        assert_eq!((name, whole, waits.done()), ("quick", true, None));
        let (_, on_card) = frame(&mut waits, 3);
        let its: Vec<_> = own.iter().map(|&b| on_card[b as usize].unwrap()).collect();
        assert_eq!(its, [('a', 0), ('c', 0), ('c', 1), ('c', 2)]);
        free.extend(own);

        // The other one goes when a part of it is on the card. What comes later finds nobody.
        waits.take(slow.start + 1, Some(('e', 3)));
        assert_eq!(frame(&mut waits, 1).0, 1);
        let (_, own) = waits.remove(|w| w.0 == "slow").unwrap();
        free.extend(own);
        free.sort_unstable();
        assert_eq!(free, (0..10).collect::<Vec<_>>());
        waits.take(slow.start, Some(('d', 2)));
        assert_eq!(frame(&mut waits, 9).0, 0);
        assert!(waits.is_empty() && waits.done().is_none());

        // The same kind again has other tickets, and one map is damaged.
        let again = waits.begin(("slow", vec![1, 2, 3]), [2, 1].into_iter());
        assert_eq!(again, 5..7);
        waits.take(again.start + 1, Some(('e', 3)));
        assert_eq!(waits.done(), Some((("slow", vec![1, 2, 3]), false)));
    }
}
