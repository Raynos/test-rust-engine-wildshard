//! Which draw list a zone's own shader gets. What this decides is drawn for all zones in the order of the numbers.

use gpu::wgsl::{Alpha, Variant};

/// A free list for something with this look. Lists are drawn by number, so the lowest goes first and a zone's
/// shaders follow the order of its file. But what is cut out by a picture gets the highest: leaves then come after
/// the solid things of all zones, however often zones have come and gone, and nobody shades leaves behind a trunk.
pub fn take_list(free: &mut Vec<u32>, look: Variant) -> Option<u32> {
    let all = free.iter().enumerate();
    let (at, _) = match look.alpha {
        Alpha::Mask => all.max_by_key(|l| l.1)?,
        _ => all.min_by_key(|l| l.1)?,
    };
    Some(free.swap_remove(at))
}

#[cfg(test)]
mod tests {
    use stream::seats::SHADERS;

    use super::*;
    use crate::needs::BUDGETS;

    /// Whoever jumped between Driftwood and Pine Hollow had the boughs drawn sometimes before the trunks and sometimes
    /// after them, and paid 0.75 ms more for the first.
    #[test]
    fn leaves_come_after_solid_things_however_often_zones_come_and_go() {
        const LEAF: Variant = Variant {
            alpha: Alpha::Mask,
            double_sided: true,
        };
        const LISTS: u32 = BUDGETS[SHADERS][0];
        const SOLID: Variant = Variant::SOLID;
        // The own shaders of six kinds in the order of their files. The second one is a pine wood: ground, boughs,
        // trunks, lamps.
        let kinds: [&[Variant]; 6] = [
            &[SOLID, SOLID, LEAF, SOLID, SOLID, LEAF],
            &[SOLID, LEAF, SOLID, SOLID],
            &[SOLID, SOLID, SOLID],
            &[LEAF, SOLID],
            &[SOLID, SOLID, SOLID, SOLID, SOLID],
            &[SOLID, LEAF, LEAF, SOLID],
        ];
        let mut free: Vec<u32> = (4..4 + LISTS).rev().collect();
        let mut has: [Vec<u32>; 6] = Default::default();
        let mut seed = 7u32;
        for _ in 0..2_000 {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            let kind = (seed >> 8) as usize % 6;
            if has[kind].is_empty() {
                let taken = kinds[kind].iter().map(|&look| take_list(&mut free, look));
                has[kind] = taken.map(|l| l.expect("a free list")).collect();
            } else {
                free.append(&mut has[kind]);
            }
            let of = |leaf: bool| {
                let all = has
                    .iter()
                    .zip(kinds)
                    .flat_map(|(has, looks)| has.iter().zip(looks));
                all.filter(move |(_, look)| (look.alpha == Alpha::Mask) == leaf)
                    .map(|(&l, _)| l)
            };
            if let (Some(last), Some(first)) = (of(false).max(), of(true).min()) {
                assert!(
                    last < first,
                    "list {first} has leaves, and {last} something solid: {has:?}"
                );
            }
            // Solid things of one kind may stand in any order, as before. Nobody has the same list twice.
            let mut all: Vec<u32> = has.iter().flatten().chain(&free).copied().collect();
            all.sort_unstable();
            assert!(all.iter().copied().eq(4..4 + LISTS));
        }
    }
}
