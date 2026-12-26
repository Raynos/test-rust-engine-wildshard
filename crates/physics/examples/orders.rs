//! The same solids with their triangles in another order: `orders -- zone.wshard other.solid 3`. Nothing moves, so whatever
//! a walk does otherwise in it hangs on the order alone. Seed 0 changes nothing.
//!
//! Pages of land change places in their list, halves of a page's tree change sides, and in each leaf the triangles and
//! their first corners are shuffled. What stands near each other stays so, and it takes no longer to look through.

use format::coder::solid::triangles;
use format::solid::{LAND, LEAF, SLOT, SolidHead, SolidPage, filter, hash8, write_triangles};

#[allow(dead_code, reason = "each example uses its own part")]
mod zone;

struct Dice(u64);
impl Dice {
    fn below(&mut self, n: usize) -> usize {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        ((z ^ (z >> 31)) % n as u64) as usize
    }
    fn mix<T>(&mut self, list: &mut [T]) {
        for i in (1..list.len()).rev() {
            list.swap(i, self.below(i + 1));
        }
    }
    /// Halves of whole subtrees change sides; one that isn't full stays where it is.
    fn turn(&mut self, leaves: &mut [usize], from: usize, size: usize) {
        if size < 2 || from >= leaves.len() {
            return;
        }
        let half = size / 2;
        self.turn(leaves, from, half);
        self.turn(leaves, from + half, half);
        if from + size <= leaves.len() && self.below(2) == 1 {
            leaves[from..from + size].rotate_left(half);
        }
    }
}

/// A frame of zstd that holds the bytes as they are.
fn frame(bytes: &[u8]) -> Vec<u8> {
    assert!(bytes.len() < 128 * 1024);
    let mut out = vec![0x28, 0xB5, 0x2F, 0xFD, 0xA0];
    out.extend((bytes.len() as u32).to_le_bytes());
    out.extend(&((bytes.len() as u32) << 3 | 1).to_le_bytes()[..3]);
    out.extend(bytes);
    out
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [from, to, seed] = &args[..] else { panic!("zone.wshard other.solid seed") };
    let seed: u64 = seed.parse().expect("a number");
    let file = zone::Zone::open(from);
    let all = file.solid();
    let mut tables = file.tables().to_vec();
    let mut dice = Dice(seed);
    let mut page = Box::new([0u32; SLOT]);
    let mut entries: Vec<(SolidPage, Vec<u8>)> = vec![];
    for (i, stored) in file.pages.iter().enumerate() {
        let mut entry = all.pages[i];
        let mut bytes = stored.clone();
        if seed > 0 && entry.kind == LAND {
            all.unpack(i, stored, &mut page).expect("a page");
            let t = triangles(&page[..]).expect("triangles");
            let n = t.tris.len() / LEAF;
            let mut leaves: Vec<usize> = (0..n).collect();
            dice.turn(&mut leaves, 0, n.next_power_of_two());
            let (mut tris, mut kinds) = (vec![], vec![]);
            for l in leaves {
                let mut leaf: Vec<([u16; 3], u8)> =
                    (l * LEAF..(l + 1) * LEAF).map(|k| (t.tris[k], t.kinds[k])).collect();
                dice.mix(&mut leaf);
                for (mut tri, kind) in leaf {
                    tri.rotate_left(dice.below(3));
                    tris.push(tri);
                    kinds.push(kind);
                }
            }
            let raw = write_triangles(LAND, t.origin, t.step, &t.points, &tris, &kinds);
            bytes = frame(&filter(&raw).expect("a page"));
            entry.stored = bytes.len() as u32;
            entry.hash = hash8(&bytes);
        }
        entries.push((entry, bytes));
    }
    if seed > 0 {
        let slots: Vec<usize> = (0..entries.len()).filter(|&i| entries[i].0.kind == LAND).collect();
        for i in (1..slots.len()).rev() {
            entries.swap(slots[i], slots[dice.below(i + 1)]);
        }
    }
    let mut raw = vec![];
    for (i, (mut entry, bytes)) in entries.into_iter().enumerate() {
        entry.offset = raw.len() as u32;
        let at = size_of::<SolidHead>() + i * size_of::<SolidPage>();
        tables[at..at + size_of::<SolidPage>()].copy_from_slice(bytemuck::bytes_of(&entry));
        raw.extend(bytes);
    }
    let mut out = b"WSSOLID1".to_vec();
    out.extend((tables.len() as u64).to_le_bytes());
    out.extend(tables);
    out.extend(raw);
    std::fs::write(to, out).expect("the new file");
}
