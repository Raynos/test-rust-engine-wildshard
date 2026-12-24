//! The streamer admits only groups that fit the fixed buffer. A slot owns
//! up to sixteen independent KiB blocks. The shader continues to see 16 KiB
//! addresses. No second copy of a resident page is kept on the CPU.
use crate::rows::PAGE_BYTES;
use std::collections::HashMap;

pub(crate) const BLOCK: usize = 1024;
const PER: usize = PAGE_BYTES as usize / BLOCK;
const CODED: u32 = 1 << 31;
pub(crate) const SMALL_BYTES: usize = 284 * 1024 * 1024;

#[cfg(test)]
pub(crate) fn maximum(slots: u32) -> usize {
    slots as usize * PER * BLOCK + (slots as usize * PER * 4).next_multiple_of(BLOCK)
}

#[derive(Default)]
pub struct Columns {
    dict: HashMap<u32, u32>,
    keys: Vec<u32>,
    values: Vec<u32>,
    offsets: Vec<u32>,
    packed: Vec<u32>,
}

fn word(bytes: &[u8], i: usize) -> u32 {
    u32::from_le_bytes(bytes[i * 4..][..4].try_into().unwrap())
}
fn bits(x: u32) -> u32 {
    u32::BITS - x.leading_zeros()
}

impl Columns {
    /// Four lossless lanes of two f16 values. Compare base + delta to a
    /// dictionary for each lane. Every lookup uses i * width, including 0 and 32.
    fn encode(&mut self, page: &[u8], count: usize) {
        let out = &mut self.packed;
        out.clear();
        out.extend((0..16).map(|i| word(page, i)));
        out.resize(24, 0);
        for lane in 0..4 {
            self.keys.clear();
            self.dict.clear();
            self.values.clear();
            self.offsets.clear();
            let (mut lo, mut hi) = (u32::MAX, 0);
            for i in 0..count {
                let x = word(page, 16 + i * 4 + lane);
                lo = lo.min(x);
                hi = hi.max(x);
                self.values.push(x);
                let id = *self.dict.entry(x).or_insert_with(|| {
                    let id = self.keys.len() as u32;
                    self.keys.push(x);
                    id
                });
                self.offsets.push(id);
            }
            let n = self.keys.len();
            let (delta, index) = (bits(hi - lo), bits(n as u32 - 1));
            let palette = n * 32 + index as usize * count < delta as usize * count;
            let width = if palette { index } else { delta };
            out[16 + lane * 2] = if palette { n as u32 } else { lo };
            out[17 + lane * 2] = out.len() as u32 | (width << 16) | ((palette as u32) << 24);
            if palette {
                out.extend_from_slice(&self.keys);
            }
            let start = out.len();
            out.resize(start + (count * width as usize).div_ceil(32), 0);
            if width == 0 {
                continue;
            }
            for i in 0..count {
                let x = if palette {
                    self.offsets[i]
                } else {
                    self.values[i] - lo
                };
                let bit = i * width as usize;
                let j = start + bit / 32;
                let shift = bit % 32;
                out[j] |= x << shift;
                if shift + width as usize > 32 {
                    out[j + 1] |= x >> (32 - shift);
                }
            }
        }
    }
}

/// Number of blocks explicitly reserved by the streamer's logical slots.
/// The table and all pages outside its jurisdiction are charged up front.
pub fn budget(slots: u32, permanent: u32) -> Option<u32> {
    let table = (slots as usize * PER * 4).div_ceil(BLOCK);
    (SMALL_BYTES / BLOCK)
        .checked_sub(table + permanent as usize * PER)
        .map(|n| n as u32)
}
pub fn blocks(descriptor: u32) -> u8 {
    let bytes = descriptor & !CODED;
    if (64..=PAGE_BYTES).contains(&bytes) && bytes.is_multiple_of(4) {
        bytes.div_ceil(BLOCK as u32) as u8
    } else {
        0
    }
}
impl Columns {
    /// Called by a loader, only after validation and in-place fixups. A page
    /// still occupies its original position in the transferred answer. The
    /// descriptor says how much to upload and whether to decode the four lanes.
    pub fn prepare(&mut self, page: &mut [u8]) -> u32 {
        assert_eq!(page.len(), PAGE_BYTES as usize);
        let points = (word(page, 4) >> 16) as usize;
        let n = (word(page, 5) >> 16) as usize;
        let tris = (word(page, 5) & 65535) as usize;
        let count = (word(page, 6) & 65535) as usize;
        let kind = word(page, 0) & 255;
        let tail = match kind {
            1 if tris >= 64 && tris >= points + 20 * n => tris + count * 4,
            2 if points == 64 => points + 16 * n,
            3 if points >= 64 => points + 32 * n,
            _ => page.len(),
        };
        if kind == 2 && points == 64 && n > 0 && tail <= page.len() {
            self.encode(page, n);
            let bytes = bytemuck::cast_slice(&self.packed);
            if bytes.len() < tail {
                page[..bytes.len()].copy_from_slice(bytes);
                return CODED | bytes.len() as u32;
            }
        }
        tail.min(page.len()) as u32
    }
}

/// Payload range and block addresses are checked before changing ownership.
#[cfg(any(target_arch = "wasm32", test))]
pub(crate) struct Arena {
    table: Vec<u32>,
    free: Vec<u32>,
    next: usize,
}
#[cfg(any(target_arch = "wasm32", test))]
impl Arena {
    pub(crate) fn new(slots: u32) -> Self {
        let table = vec![0; slots as usize * PER];
        let next = (table.len() * 4).div_ceil(BLOCK);
        Self {
            table,
            free: Vec::new(),
            next,
        }
    }
    /// A slot has passed its original frame fence. No GPU table write is
    /// necessary until reuse, when all sixteen entries are replaced.
    pub(crate) fn release(&mut self, slot: u16) {
        let first = slot as usize * PER;
        for v in self.table[first..first + PER].iter_mut().rev() {
            if *v != 0 {
                self.free.push(std::mem::take(v) & !CODED);
            }
        }
    }
    pub(crate) fn row(&self, slot: u32) -> &[u32] {
        &self.table[slot as usize * PER..][..PER]
    }
    // A failed allocation touches neither the existing mapping nor the GPU.
    pub(crate) fn place(
        &mut self,
        slot: u32,
        descriptor: u32,
        cap: usize,
        mut write: impl FnMut(usize, std::ops::Range<usize>),
    ) -> bool {
        let flag = descriptor & CODED;
        let len = (descriptor & !CODED) as usize;
        assert!((64..=PAGE_BYTES as usize).contains(&len) && len.is_multiple_of(4));
        let blocks = len.div_ceil(BLOCK);
        let first = slot as usize * PER;
        let row = &mut self.table[first..first + PER];
        let old = row.iter().take_while(|&&x| x != 0).count();
        let needed = blocks.saturating_sub(old + self.free.len());
        if self.next + needed > cap / BLOCK {
            return false;
        }
        if old > blocks {
            for v in row[blocks..old].iter_mut().rev() {
                self.free.push(*v & !CODED);
                *v = 0;
            }
        }
        for v in &mut row[..blocks] {
            let idx = if *v != 0 {
                *v & !CODED
            } else {
                self.free.pop().unwrap_or_else(|| {
                    let k = self.next;
                    self.next += 1;
                    k as u32
                })
            };
            *v = idx | flag;
        }
        let mut i = 0;
        while i < blocks {
            let mut j = i + 1;
            while j < blocks && row[j] == row[i] + (j - i) as u32 {
                j += 1;
            }
            write(
                (row[i] & !CODED) as usize * BLOCK,
                i * BLOCK..len.min(j * BLOCK),
            );
            i = j;
        }

        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    impl Arena {
        fn put(
            &mut self,
            slot: u32,
            page: &[u8],
            cap: usize,
            mut write: impl FnMut(usize, &[u8]),
        ) -> bool {
            let mut bytes = page.to_vec();
            let descriptor = Columns::default().prepare(&mut bytes);
            if !self.place(slot, descriptor, cap, |at, r| write(at, &bytes[r])) {
                return false;
            }
            write(
                slot as usize * PER * 4,
                bytemuck::cast_slice(self.row(slot)),
            );
            true
        }
    }
    #[test]
    fn one_fixed_buffer_with_full_permanent_pages_and_repeated_reuse() {
        let slots = 24000;
        let fixed = 1012;
        let available = budget(slots, fixed).unwrap() as usize;
        let mut arena = Arena::new(slots);
        let cap = SMALL_BYTES;
        let mut max = 0;
        let mut record = |at: usize, r: std::ops::Range<usize>| {
            max = max.max(at + r.len());
            assert!(at + r.len() <= cap)
        };
        let first = slots - fixed;
        for s in first..slots {
            assert!(arena.place(s, PAGE_BYTES, cap, &mut record));
        }
        let full = available / PER;
        for s in 0..full {
            assert!(arena.place(s as u32, PAGE_BYTES, cap, &mut record));
        }
        assert!(!arena.place(full as u32, PAGE_BYTES, cap, |_, _| panic!("second buffer")));
        for i in 0..64 {
            arena.release(i);
            assert!(arena.place(full as u32 + i as u32, PAGE_BYTES, cap, &mut record));
        }
        assert!(max <= SMALL_BYTES);
    }
    fn read(memory: &[u8], slot: usize, i: usize) -> u32 {
        let b = word(memory, slot * PER + i / 256) & !CODED;
        word(memory, b as usize * 256 + i % 256)
    }
    fn decode(memory: &[u8], slot: usize, lane: usize, i: usize) -> u32 {
        let load = |at| read(memory, slot, at);
        let base = load(16 + lane * 2);
        let d = load(17 + lane * 2);
        let first = (d & 65535) as usize;
        let width = ((d >> 16) & 255) as usize;
        if width == 0 {
            return base;
        }
        let palette = d >> 24 != 0;
        let j = first + if palette { base as usize } else { 0 } + i * width / 32;
        let s = i * width % 32;
        let mut x = load(j) >> s;
        if s + width > 32 {
            x |= load(j + 1) << (32 - s);
        }
        if width < 32 {
            x &= (1 << width) - 1;
        }
        if palette {
            load(first + x as usize)
        } else {
            base + x
        }
    }
    #[test]
    fn small_capacity_and_literal_record_ends() {
        let slots = crate::rows::PoolSizes::SMALL.pages;
        assert_eq!(maximum(slots), 394_752_000);
        assert_eq!(
            slots as usize * PAGE_BYTES as usize - SMALL_BYTES,
            95_420_416
        );
        let mut a = Arena::new(1);
        let mut page = [0u32; 4096];
        // Geometry with one cluster and point, last triangle beyond the first block.
        page[0] = 1;
        page[3] = 1 << 16;
        page[4] = 64 | 128 << 16;
        page[5] = 1024 | 1 << 16;
        page[6] = 1;
        page[256] = 0x10203;
        let mut m = vec![0u8; maximum(1)];
        let mut write = |at: usize, b: &[u8]| m[at..at + b.len()].copy_from_slice(b);
        assert!(a.put(0, bytemuck::cast_slice(&page), 3 * BLOCK, &mut write));
        assert_eq!(read(&m, 0, 256), 0x10203);
        // A copy can also cross a block boundary. Then an unknown kind must
        // be retained literally at full size, even over the same slot.
        for (kind, last) in [(3, 263), (99, 4095)] {
            page[0] = kind;
            page[4] = 64 | 1024 << 16;
            page[last] = 77;
            let mut end = 0;
            assert!(a.put(0, bytemuck::cast_slice(&page), m.len(), |at, b| {
                m[at..at + b.len()].copy_from_slice(b);
                end = end.max(at + b.len());
            }));
            assert_eq!(end, BLOCK + (last + 1) * 4);
            assert_eq!(read(&m, 0, last), 77);
        }
    }

    #[test]
    fn lanes_match_across_words_blocks_and_reuse() {
        let mut a = Arena::new(3);
        let mut m = vec![0u8; maximum(3)];
        let mut page = [0u32; 4096];
        for pass in 0..18 {
            let n = if pass % 2 == 0 { 1000 } else { 245 };
            let slot = pass % 3;
            page[0] = 2;
            page[4] = 64 << 16;
            page[5] = (n as u32) << 16;
            for i in 0..n {
                page[16 + i * 4..20 + i * 4].copy_from_slice(&[
                    0x80007c00,
                    (i * 17 % 511) as u32 + 99,
                    if i % 3 == 0 { u32::MAX } else { 0 },
                    (i as u32).wrapping_mul(2654435761),
                ]);
            }
            assert!(a.put(
                slot as u32,
                bytemuck::cast_slice(&page),
                m.len(),
                |at, b| m[at..at + b.len()].copy_from_slice(b)
            ));
            assert_ne!(word(&m, slot * PER) & CODED, 0);
            for i in 0..n {
                for l in 0..4 {
                    assert_eq!(decode(&m, slot, l, i), page[16 + i * 4 + l]);
                }
            }
        }
    }
    #[test]
    fn exhaustion_does_not_publish_a_partial_page() {
        let mut a = Arena::new(2);
        let mut m = vec![0u8; maximum(2)];
        let mut page = [0u32; 4096];
        page[0] = 1;
        page[5] = 64;
        assert!(a.put(0, bytemuck::cast_slice(&page), 2 * BLOCK, |at, b| {
            m[at..at + b.len()].copy_from_slice(b)
        }));
        let before = a.table.clone();
        page[0] = 0;
        page[4095] = 991;
        assert!(
            !a.put(0, bytemuck::cast_slice(&page), 2 * BLOCK, |_, _| panic!(
                "partial upload"
            ))
        );
        assert_eq!(before, a.table);
        for slot in 0..2 {
            assert!(a.put(slot, bytemuck::cast_slice(&page), m.len(), |at, b| {
                m[at..at + b.len()].copy_from_slice(b)
            }));
            assert_eq!(read(&m, slot as usize, 4095), 991);
        }
    }
}
