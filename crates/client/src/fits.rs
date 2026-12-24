//! Does a whole world fit into the tables of the page? The program that makes `name.kinds` refuses a world that
//! doesn't, so that nobody finds out in the page. Only the page's own numbers count here, not the size of a card.

use gpu::rows::{CELLS, PoolSizes};
use stream::seats::{Needs, PLANTS, SHADERS, most_of};

use crate::brief::Brief;
use crate::layout::Layout;
use crate::needs::{BUDGETS, NAMES};

/// A table fuller than this gets a warning: a few more kinds of zone, and nothing loads.
const NEARLY: f32 = 0.7;

/// What stands in the world, against the rows there are for it. An error if there are too few, or else what is
/// nearly full. The number of zones and blocks goes with the size of the world, not with the number of kinds: it is
/// known when the world is made and never changes, so nobody is warned of it. 82 x 82 zones are the most.
pub fn rows(layout: &Layout, kinds: &[&Brief], sizes: &PoolSizes) -> Result<Vec<String>, String> {
    let stills = (layout.places.len() + layout.blocks.len()) as u32;
    let most = |of: fn(&Brief) -> u32| kinds.iter().map(|b| of(b)).max().unwrap_or(0);
    if stills > CELLS {
        return Err(format!(
            "{stills} zones and blocks, and there is room for {CELLS}"
        ));
    }
    let mut nearly = Vec::new();
    for (what, have, most) in [
        ("parts of models", most(|b| b.parts), sizes.parts),
        ("movers", stills + most(|b| b.movers), sizes.instances / 2),
    ] {
        if have > most {
            return Err(format!("{have} {what}, and there is room for {most}"));
        }
        if have as f32 > NEARLY * most as f32 {
            nearly.push(format!("{have} {what} of the {most} there is room for"));
        }
    }
    Ok(nearly)
}

/// Where neighbours together take more of a budget than there is: the furthest of them then goes without its
/// plants, models, shaders or fine land. For each budget the worst place. 3 x 3 zones always have to sit, and four
/// at a corner where only the nearest count.
pub fn crowded(layout: &Layout, needs: &[Needs]) -> Vec<String> {
    let Some(first) = layout.places.first() else {
        return Vec::new();
    };
    let mut ends = [first.cell; 2];
    for p in &layout.places {
        for k in 0..2 {
            ends[0][k] = ends[0][k].min(p.cell[k]);
            ends[1][k] = ends[1][k].max(p.cell[k]);
        }
    }
    let [wide, high] = [0, 1].map(|k| (ends[1][k] - ends[0][k] + 1) as usize);
    let mut kinds = vec![u32::MAX; wide * high];
    for p in &layout.places {
        let [x, z] = [0, 1].map(|k| (p.cell[k] - ends[0][k]) as usize);
        kinds[z * wide + x] = p.kind;
    }
    let mut worst = [[(0u32, [0usize; 2]); 8]; BUDGETS.len()];
    for from in (0..wide * high).map(|i| [i % wide, i / wide]) {
        // The kinds in 3 x 3 cells from here on. The first `four` of them are also in 2 x 2.
        let (mut here, mut count, mut four) = ([0u32; 9], 0, 0);
        for (n, [x, z]) in [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
            [2, 0],
            [2, 1],
            [0, 2],
            [1, 2],
            [2, 2],
        ]
        .into_iter()
        .enumerate()
        {
            let (x, z) = (from[0] + x, from[1] + z);
            if x < wide && z < high {
                let kind = kinds[z * wide + x];
                if kind != u32::MAX && !here[..count].contains(&kind) {
                    here[count] = kind;
                    count += 1;
                }
            }
            if n < 4 {
                four = count;
            }
        }
        for (rung, (worst, budgets)) in worst.iter_mut().zip(&BUDGETS).enumerate() {
            let near = if near_only(rung) { four } else { count };
            for (what, worst) in worst
                .iter_mut()
                .enumerate()
                .filter(|(k, _)| budgets[*k] > 0)
            {
                let sum = here[..near]
                    .iter()
                    .map(|&k| needs[k as usize][rung][what])
                    .sum::<u32>();
                if sum > worst.0 {
                    *worst = (sum, from);
                }
            }
        }
    }
    let mut out = Vec::new();
    for (rung, worst) in worst.iter().enumerate() {
        for (what, &(sum, from)) in worst.iter().enumerate() {
            let fit = most_of(BUDGETS[rung][what]);
            if BUDGETS[rung][what] > 0 && sum > fit {
                let cell = [0, 1].map(|k| ends[0][k] + from[k] as i32);
                let side = if near_only(rung) { 2 } else { 3 };
                out.push(format!(
                    "{sum} {} in the {side} x {side} zones from {cell:?} on, and {fit} fit",
                    NAMES[rung][what]
                ));
            }
        }
    }
    out
}

fn near_only(rung: usize) -> bool {
    matches!(rung, PLANTS | SHADERS)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::layout::{Block, Place};
    use crate::needs::MAP_BLOCKS;

    fn line(kinds: &[u32]) -> Layout {
        let place = |(x, &kind): (i32, &u32)| Place {
            cell: [x - 1, 0],
            kind,
        };
        Layout {
            places: (0..).zip(kinds).map(place).collect(),
            ..Default::default()
        }
    }

    #[test]
    fn only_neighbours_that_do_not_fit_together_are_named() {
        let mut needs = [Needs::default(); 4];
        for (n, blocks) in needs.iter_mut().zip([256, 153, 500, 600]) {
            n[PLANTS][MAP_BLOCKS] = blocks;
        }
        // 256 is more than a quarter of the budget, and yet there is room for its neighbours.
        assert_eq!(crowded(&line(&[0, 1, 0, 1]), &needs), [""; 0]);
        // 0 and 2 don't fit side by side, but one zone apart they do.
        assert_eq!(crowded(&line(&[0, 1, 2]), &needs), [""; 0]);
        assert_eq!(
            crowded(&line(&[1, 1, 0, 2]), &needs),
            ["756 blocks of field maps in the 2 x 2 zones from [1, 0] on, and 704 fit"]
        );
        // Two of a kind share one seat.
        assert_eq!(crowded(&line(&[3, 3, 3]), &needs), [""; 0]);
        assert_eq!(crowded(&Layout::default(), &needs), [""; 0]);
    }

    #[test]
    fn a_world_with_too_many_zones_is_an_error() {
        // So many zones along each side, with their blocks of 3 x 3 and 9 x 9.
        let with = |side: usize| Layout {
            places: vec![Place::default(); side * side],
            blocks: vec![Block::default(); side.div_ceil(3).pow(2) + side.div_ceil(9).pow(2)],
            ..Default::default()
        };
        let says = |side| rows(&with(side), &[], &PoolSizes::SMALL);
        // The table is nearly full, and there is nothing to warn of.
        assert_eq!(says(81), Ok(vec![]));
        assert_eq!(says(82), Ok(vec![]));
        let much = "7773 zones and blocks, and there is room for 7680";
        assert_eq!(says(83), Err(much.into()));
    }

    #[test]
    fn what_kinds_fill_is_still_warned_of() {
        let brief = Brief {
            parts: PoolSizes::SMALL.parts / 4 * 3,
            ..bytemuck::Zeroable::zeroed()
        };
        let nearly = rows(&Layout::default(), &[&brief], &PoolSizes::SMALL);
        assert_eq!(
            nearly.unwrap(),
            ["1500000 parts of models of the 2000000 there is room for"]
        );
    }
}
