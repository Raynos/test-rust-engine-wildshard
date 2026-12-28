//! Does a whole world fit into the tables of the page? The program that makes `name.kinds` refuses a world that
//! doesn't, so that nobody finds out in the page. Only the page's own numbers count here, not the size of a card.

use std::collections::{BTreeMap, BTreeSet};

use gpu::rows::{CELLS, PoolSizes};
use stream::seats::{Needs, PLANTS, SHADERS, most_of};

use crate::brief::Brief;
use crate::layout::Layout;
use crate::needs::{self, BUDGETS, NAMES};
use crate::params::PHONES_OWN;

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
        ("movers", stills + most(|b| b.movers), sizes.poses()),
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

/// The sizes of memory that a page may take, as somebody would call them who puts a world together.
const SIZES: [(&str, PoolSizes); 4] = [
    ("computers", PoolSizes::LAPTOP),
    ("computers with little memory", PoolSizes::SMALL),
    ("Android phones", PoolSizes::PHONE),
    ("iPhones", PoolSizes::IPHONE),
];

/// [`rows`] in every size, each line with where it is so.
pub fn rows_of_all(layout: &Layout, kinds: &[&Brief]) -> Result<Vec<String>, String> {
    let mut nearly: Vec<(String, Vec<&str>)> = Vec::new();
    for (called, sizes) in SIZES {
        for line in rows(layout, kinds, &sizes).map_err(|e| format!("on {called}: {e}"))? {
            match nearly.iter_mut().find(|n| n.0 == line) {
                Some(same) => same.1.push(called),
                None => nearly.push((line, vec![called])),
            }
        }
    }
    let told = nearly.iter().map(|(line, on)| format!("nearly full on {}: {line}", on.join(", ")));
    Ok(told.collect())
}

/// Where neighbours together take more of a budget than there is: the furthest of them then goes without its
/// plants, models, shaders or fine land. For each budget the worst place. 3 x 3 zones always have to sit, and four
/// at a corner where only the nearest count. `all`: `needs::budgets`.
pub fn crowded(layout: &Layout, needs: &[Needs], all: &Needs) -> Vec<String> {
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
        for (rung, (worst, budgets)) in worst.iter_mut().zip(all).enumerate() {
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
            let fit = most_of(all[rung][what]);
            if all[rung][what] > 0 && sum > fit {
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

/// Two kinds with a picture that lies whole on the card, near enough to be wanted at once: the card has room for one such
/// picture, so the second zone's shaders would read nothing. Such a world is refused. It is wanted within 581 m of its
/// zone's middle, `SKY_WITHIN` in crates/stream/src/real.rs, so that is two cells to each side. `whole` by kind: whether
/// it has one.
pub fn wholes(layout: &Layout, whole: &[bool], names: &[&str]) -> Option<String> {
    let all: Vec<_> = layout.places.iter().filter(|p| whole[p.kind as usize]).collect();
    // Few zones of a world have one, and a world has thousands of cells.
    let at: BTreeMap<[i32; 2], u32> = all.iter().map(|p| (p.cell, p.kind)).collect();
    let (one, other, [x, z]) = all.iter().find_map(|p| {
        let round = (-2..=2).flat_map(|z| (-2..=2).map(move |x| [p.cell[0] + x, p.cell[1] + z]));
        round.filter_map(|c| at.get(&c)).find(|k| **k != p.kind).map(|&k| (p.kind, k, p.cell))
    })?;
    let [one, other] = [one, other].map(|k| names[k as usize]);
    Some(format!(
        "{one} and {other} both have a picture that lies whole in memory, `whole()`, and there is room for one where zones \
         are near each other, as at ({x}, {z}). Take it out of one of them, or put three cells between them"
    ))
}

/// Whose own shaders don't all fit where zones meet: the furthest zone there then stands in the painted look, close by.
#[derive(Debug, Default, PartialEq)]
pub struct Corners {
    /// Four zones around one corner need more than there is room for. Such a world is refused.
    pub refused: Option<String>,
    /// What this world doesn't show, or only on phones.
    pub warnings: Vec<String>,
}

/// `needs` and `names` by kind. It counts the pipelines that the page makes of the cooked files, one for each group of
/// shaders and way of drawing in it.
pub fn corners(layout: &Layout, needs: &[Needs], names: &[&str]) -> Corners {
    let kinds: BTreeMap<[i32; 2], u32> = layout.places.iter().map(|p| (p.cell, p.kind)).collect();
    let own = |k: u32| needs[k as usize][SHADERS][0];
    let on_phones = |k: u32| needs::on_phone(needs[k as usize])[SHADERS][0];
    let list = |of: &[u32], need: &dyn Fn(u32) -> u32| {
        let each = of.iter().map(|&k| format!("{} {}", names[k as usize], need(k)));
        each.collect::<Vec<_>>().join(", ")
    };
    // Cells along x and z from this one on, each kind once and the neediest first.
    let from = |cell: [i32; 2], along: [i32; 2], need: &dyn Fn(u32) -> u32| {
        let cells = (0..=along[1]).flat_map(|z| (0..=along[0]).map(move |x| [cell[0] + x, cell[1] + z]));
        let mut here: Vec<u32> = cells.filter_map(|c| kinds.get(&c).copied()).collect();
        here.sort_unstable_by_key(|&k| (std::cmp::Reverse(need(k)), k));
        here.dedup();
        here
    };
    let sum = |of: &[u32], need: &dyn Fn(u32) -> u32| of.iter().map(|&k| need(k)).sum::<u32>();

    let mut out = Corners::default();
    let fit = most_of(BUDGETS[SHADERS][0]);
    // Each corner by the cell before it, which may itself be empty.
    let before = kinds.keys().flat_map(|&[x, z]| [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]]);
    let meet: BTreeSet<[i32; 2]> = before.collect();
    let all = meet.iter().map(|&c| (c, from(c, [1, 1], &own)));
    let over: Vec<_> = all.filter(|(_, here)| sum(here, &own) > fit).collect();
    if let Some(([x, z], here)) = over.iter().max_by_key(|(c, here)| (sum(here, &own), std::cmp::Reverse(*c))) {
        out.refused = Some(format!(
            "around the corner of the cells ({x}, {z}) and ({}, {}) the zones need {} shaders of their own, and {fit} fit: {}. \
             It is so at {} corners, and there the furthest zone loses its own. What helps, in {} first: fewer \
             ways of drawing (solid, cut out, blended, added, each from one side or both) among its shaders, or, where shaders \
             of different ways share a group because all groups are taken, more groups by its `budget`",
            x + 1,
            z + 1,
            sum(here, &own),
            list(here, &own),
            over.len(),
            names[here[0] as usize],
        ));
    } else {
        let mut most: Vec<u32> = kinds.values().copied().collect();
        most.sort_unstable_by_key(|&k| (std::cmp::Reverse(own(k)), k));
        most.dedup();
        most.truncate(4);
        if sum(&most, &own) > fit {
            let (n, who) = (sum(&most, &own), list(&most, &own));
            out.warnings.push(format!("in another order four zones could need {n} shaders of their own, and {fit} fit: {who}"));
        }
    }

    // On an iPhone at a border: the zone one stands in, and the one beside it. In low graphics nothing is short there.
    let fit = most_of(needs::budgets(Some(PHONES_OWN), &PoolSizes::IPHONE)[SHADERS][0]);
    let mut pairs = BTreeMap::new();
    for &c in kinds.keys() {
        for here in [[1, 0], [0, 1]].map(|along| from(c, along, &on_phones)) {
            if here.len() == 2 && sum(&here, &on_phones) > fit {
                *pairs.entry(here).or_insert(0) += 1;
            }
        }
    }
    let line = |(here, n): (&Vec<u32>, &i32)| format!("{} at {n} borders", list(here, &on_phones));
    if !pairs.is_empty() {
        let pairs = pairs.iter().map(line).collect::<Vec<_>>().join("; ");
        out.warnings.push(format!("on iPhones with high graphics {fit} shaders fit, and the further of these two loses its own: {pairs}"));
    }
    let crowded = meet.iter().filter(|&&c| sum(&from(c, [1, 1], &on_phones), &on_phones) > fit).count();
    if crowded > 0 {
        let of = meet.len();
        out.warnings.push(format!("on iPhones with high graphics {fit} shaders fit, and at {crowded} of {of} corners the furthest zone loses its own"));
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
    use crate::needs::{FAR_LOOKS, MAP_BLOCKS};
    use stream::seats::TABLES;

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
        for (n, blocks) in needs.iter_mut().zip([256, 153, 520, 600]) {
            n[PLANTS][MAP_BLOCKS] = blocks;
        }
        // 256 is more than a quarter of the budget, and yet there is room for its neighbours.
        assert_eq!(crowded(&line(&[0, 1, 0, 1]), &needs, &BUDGETS), [""; 0]);
        // 0 and 2 don't fit side by side, but one zone apart they do.
        assert_eq!(crowded(&line(&[0, 1, 2]), &needs, &BUDGETS), [""; 0]);
        assert_eq!(
            crowded(&line(&[1, 1, 0, 2]), &needs, &BUDGETS),
            ["776 blocks of field maps in the 2 x 2 zones from [1, 0] on, and 763 fit"]
        );
        // Two of a kind share one seat.
        assert_eq!(crowded(&line(&[3, 3, 3]), &needs, &BUDGETS), [""; 0]);
        assert_eq!(crowded(&Layout::default(), &needs, &BUDGETS), [""; 0]);
    }

    #[test]
    fn a_city_and_its_neighbours_fit_on_a_computer_and_not_on_a_phone() {
        use crate::needs::PART_SHAPES;
        use stream::seats::MODELS;
        let mut needs = [Needs::default(); 3];
        for (n, parts) in needs.iter_mut().zip([86_000, 10_000, 9_000]) {
            n[MODELS][PART_SHAPES] = parts;
        }
        let says = |sizes| crowded(&line(&[1, 0, 2]), &needs, &needs::budgets(None, &sizes));
        assert_eq!(says(PoolSizes::LAPTOP), [""; 0]);
        assert_eq!(says(PoolSizes::IPHONE), ["105000 parts of models in the 3 x 3 zones from [-1, 0] on, and 90112 fit"]);
    }

    #[test]
    fn two_zones_with_a_picture_that_lies_whole_keep_apart() {
        let says = |kinds: &[u32]| wholes(&line(kinds), &[true, false, true], &["mill", "woods", "city"]);
        for near in [&[0, 2][..], &[1, 0, 1, 2]] {
            let said = says(near).expect("it is refused");
            assert!(said.contains("mill") && said.contains("city") && !said.contains("woods"), "{said}");
        }
        assert_eq!([says(&[0, 1, 1, 2]), says(&[0, 0, 1, 0]), says(&[1, 1])], [None, None, None]);
    }

    /// Kinds in rows, from the cell (0, 0) on.
    fn map(rows: &[&[u32]]) -> Layout {
        let cells = (0..).zip(rows).flat_map(|(z, row)| (0..).zip(*row).map(move |(x, &kind)| Place { cell: [x, z], kind }));
        Layout { places: cells.collect(), ..Default::default() }
    }

    fn with_shaders(own: &[u32]) -> Vec<Needs> {
        let of = |&n: &u32| {
            let mut needs = Needs::default();
            needs[SHADERS][0] = n;
            needs
        };
        own.iter().map(of).collect()
    }

    #[test]
    fn four_zones_that_fill_the_room_for_shaders_pass_and_one_more_is_refused_by_name() {
        let names = ["oak", "elm", "ash", "fir", "yew"];
        let fit = most_of(BUDGETS[SHADERS][0]);
        let world = map(&[&[4, 4, 4], &[4, 0, 1], &[4, 2, 3]]);
        let full = [20, 19, 18, fit - 57, 1];
        assert_eq!(corners(&world, &with_shaders(&full), &names).refused, None);
        let mut over = full;
        over[2] += 1;
        let said = corners(&world, &with_shaders(&over), &names).refused.expect("one too many");
        assert!(said.contains("cells (1, 1) and (2, 2)"), "{said}");
        assert!(said.contains(&format!("need {} shaders of their own, and {fit} fit: oak 20, elm 19, ash 19, fir {}. ", fit + 1, fit - 57)), "{said}");
        assert!(said.contains("at 1 corners") && said.contains("What helps, in oak first: fewer ways") && !said.contains("yew"), "{said}");
        // Two of a kind share their shaders, whichever way round they lie.
        for rows in [[[0, 1], [2, 0]], [[1, 0], [0, 2]], [[2, 0], [0, 1]]] {
            let world = map(&[&rows[0], &rows[1]]);
            assert_eq!(corners(&world, &with_shaders(&[fit - 2, 1, 1]), &names).refused, None);
            assert!(corners(&world, &with_shaders(&[fit - 1, 1, 1]), &names).refused.is_some());
        }
        // Also where the cell before the corner is empty.
        let mut three = map(&[&[4, 0], &[1, 2]]);
        three.places.remove(0);
        assert!(corners(&three, &with_shaders(&[fit - 1, 1, 1]), &names).refused.is_some());
    }

    #[test]
    fn an_order_that_would_not_fit_and_a_crowded_phone_are_only_warned_of() {
        let names = ["oak", "elm", "ash", "fir"];
        let (fit, phone) = (most_of(BUDGETS[SHADERS][0]), most_of(PHONES_OWN));
        // In a row no four of them meet.
        let row = map(&[&[0, 1, 2, 3]]);
        let said = corners(&row, &with_shaders(&[fit - 6, 3, 2, 2]), &names);
        assert_eq!(said.refused, None);
        assert!(said.warnings[0].starts_with(&format!("in another order four zones could need {} ", fit + 1)), "{said:?}");
        let said = corners(&row, &with_shaders(&[2, phone - 10, 10, 2]), &names);
        assert_eq!(said, Corners::default());
        let mut needs = with_shaders(&[2, phone - 10, 10, 2]);
        // A phone counts a look from afar with them.
        needs[2][TABLES][FAR_LOOKS] = 1;
        let said = corners(&row, &needs, &names);
        assert_eq!((said.refused, said.warnings.len()), (None, 2));
        assert!(said.warnings[0].ends_with(&format!(": elm {}, ash 11 at 1 borders", phone - 10)), "{:?}", said.warnings);
        assert!(said.warnings[1].contains(" at 2 of 10 corners "), "{:?}", said.warnings);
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

    #[test]
    fn whoever_makes_the_world_is_told_where_it_is_nearly_full() {
        let of = |parts| Brief { parts, ..bytemuck::Zeroable::zeroed() };
        let says = |parts| rows_of_all(&Layout::default(), &[&of(parts)]);
        assert_eq!(says(280_000), Ok(vec![]));
        let phones = "nearly full on Android phones, iPhones: 300000 parts of models of the 400000 there is room for";
        assert_eq!(says(300_000), Ok(vec![phones.into()]));
        assert_eq!(says(1_500_000), Err("on Android phones: 1500000 parts of models, and there is room for 400000".into()));
    }
}
