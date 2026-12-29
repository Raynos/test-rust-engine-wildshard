//! Does a whole world fit into the tables of the page? The program that makes `name.kinds` refuses a world that
//! doesn't, so that nobody finds out in the page. Only the page's own numbers count here, not the size of a card.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use format::field::FieldRow;
use format::{GROUND_CELL as PITCH, NONE};
use gpu::rows::{CELL_METRES, CELLS, PoolSizes};
use stream::seats::{Needs, PLANTS, SHADERS, most_of};

use crate::brief::Brief;
use crate::layout::Layout;
use crate::needs::{self, BUDGETS, NAMES};
use crate::order::REACH;
use crate::params::PHONES_OWN;
use crate::patches;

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

/// Metres above the road from which the parts in view are counted. From higher up little more comes into view, and all of it coarse.
const HEIGHTS: [f32; 4] = [60.0, 600.0, 2_000.0, 6_000.0];

/// Parts of models that this kind asks for from so far away: `World::parts_wanted`.
fn parts_from(b: &Brief, metres: f32) -> u32 {
    let last = b.head.part_errors.iter().rposition(|e| e * REACH >= metres && *e > 0.0);
    last.map_or(0, |k| b.head.part_steps[k])
}

/// The most parts of models that all zones round one place ask for together, and from which cell and height. Each place needs rows of
/// its own, so a world where the same zone stands often needs more of them. With all detail, as computers have it.
pub fn parts_in_view(layout: &Layout, kinds: &[&Brief]) -> Option<(u32, [i32; 2], f32)> {
    let farthest = |b: &&Brief| b.head.part_errors.iter().fold(0.0f32, |a, &e| a.max(e)) * REACH;
    let far = kinds.iter().map(farthest).fold(0.0, f32::max);
    let at: BTreeMap<[i32; 2], u32> = layout.places.iter().map(|p| (p.cell, p.kind)).collect();
    let [least, most] = [0, 1].map(|k| {
        let along = layout.places.iter().map(move |p| p.cell[k]);
        (along.clone().min().unwrap_or(0), along.max().unwrap_or(0))
    });
    let (wide, high) = (least.1 - least.0 + 1, most.1 - most.0 + 1);
    let mut cells = vec![NONE; (wide * high) as usize];
    for (c, &kind) in &at {
        cells[((c[1] - most.0) * wide + c[0] - least.0) as usize] = kind;
    }
    let side = ((far / PITCH).ceil() as i32 + 1).min(wide.max(high));
    let mut worst: Option<(u32, [i32; 2], f32)> = None;
    for up in HEIGHTS {
        // The kernel: what each kind asks for in a cell so many cells away.
        let mut asks: Vec<(i32, i32, Vec<u32>)> = Vec::new();
        for z in -side..=side {
            for x in -side..=side {
                // To the zone's edge, not to its middle.
                let along = [x, z].map(|v| ((v.abs() as f32 - 1.0) * PITCH + PITCH / 2.0).max(0.0));
                let metres = (along[0].powi(2) + along[1].powi(2) + up * up).sqrt();
                let each: Vec<u32> = kinds.iter().map(|b| parts_from(b, metres)).collect();
                if each.iter().any(|&n| n > 0) {
                    asks.push((x, z, each));
                }
            }
        }
        for z in 0..high {
            for x in 0..wide {
                let one = |(dx, dz, each): &(i32, i32, Vec<u32>)| {
                    let (x, z) = (x + dx, z + dz);
                    let kind = (x >= 0 && z >= 0 && x < wide && z < high).then(|| cells[(z * wide + x) as usize])?;
                    each.get(kind as usize).copied()
                };
                let sum: u32 = asks.iter().filter_map(one).sum();
                if worst.is_none_or(|(most, ..)| sum > most) {
                    worst = Some((sum, [x + least.0, z + most.0], up));
                }
            }
        }
    }
    worst
}

/// [`parts_in_view`] against the rows that computers have for them. Phones choose by a smaller picture and leave out more, so nothing
/// is known of them here.
pub fn nearly_all_parts(layout: &Layout, kinds: &[&Brief]) -> Option<String> {
    let (sum, [x, z], up) = parts_in_view(layout, kinds)?;
    let most = PoolSizes::LAPTOP.parts;
    (sum as f32 > NEARLY * most as f32).then(|| {
        let full = if sum > most { "too full" } else { "nearly full" };
        format!("{full} on computers: {sum} parts of models are in view from {up} m over ({x}, {z}), of the {most} there is room for")
    })
}

/// Tiles that hold numbers and not colours, where zones meet: if the four at a corner have more than there are places, one of
/// them gets a coarser table, and edges and tracks of its roads go soft. `tiles` and `names` by kind. The worst corner.
pub fn numbers_at_corners(layout: &Layout, tiles: &[u32], names: &[&str], places: u32) -> Option<String> {
    let at: BTreeMap<[i32; 2], u32> = layout.places.iter().map(|p| (p.cell, p.kind)).collect();
    let corner = |c: &[i32; 2]| -> BTreeSet<u32> {
        let four = [[0, 0], [1, 0], [0, 1], [1, 1]].map(|d| [c[0] + d[0], c[1] + d[1]]);
        four.iter().filter_map(|c| at.get(c).copied()).filter(|&k| tiles[k as usize] > 0).collect()
    };
    let sum = |kinds: &BTreeSet<u32>| kinds.iter().map(|&k| tiles[k as usize]).sum::<u32>();
    let (cell, kinds) = at.keys().map(|c| (c, corner(c))).max_by_key(|(_, kinds)| sum(kinds))?;
    let (all, each) = (sum(&kinds), kinds.iter().map(|&k| format!("{} {}", names[k as usize], tiles[k as usize])));
    let each = each.collect::<Vec<_>>().join(", ");
    (all > places).then(|| {
        format!("{all} tiles of numbers where the zones from ({}, {}) on meet, for {places} places: {each}. One of them gets coarser tables there", cell[0], cell[1])
    })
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

/// What the pictures that lie whole on the card take where the most of them are wanted at once, if zones of more than one
/// kind have one there. Each has room, but it comes on top of all else, so whoever puts such zones together should know. One
/// is wanted within 581 m of its zone's middle, `SKY_WITHIN` in crates/stream/src/real.rs: in 3 x 3 cells at most. `tiles` by kind.
pub fn wholes(layout: &Layout, tiles: &[u32], names: &[&str]) -> Option<String> {
    // Few zones of a world have one, and a world has thousands of cells.
    let at: BTreeMap<[i32; 2], u32> = layout.places.iter().filter(|p| tiles[p.kind as usize] > 0).map(|p| (p.cell, p.kind)).collect();
    let near = |c: &[i32; 2]| -> BTreeSet<u32> {
        // The first cell of such a square needn't have one itself, so each is looked at from the middle.
        (-1..=1).flat_map(|z| (-1..=1).map(move |x| [c[0] + x, c[1] + z])).filter_map(|c| at.get(&c).copied()).collect()
    };
    let middles = at.keys().flat_map(|c| (-1..=1).flat_map(move |z| (-1..=1).map(move |x| [c[0] + x, c[1] + z])));
    let sum = |kinds: &BTreeSet<u32>| kinds.iter().map(|&k| tiles[k as usize]).sum::<u32>();
    let (cell, kinds) = middles.map(|c| (c, near(&c))).filter(|(_, kinds)| kinds.len() > 1).max_by_key(|(_, kinds)| sum(kinds))?;
    let each: Vec<_> = kinds.iter().map(|&k| format!("{} {:.1}", names[k as usize], whole_mb(tiles[k as usize]))).collect();
    Some(format!("{:.1} MB of whole pictures at once round ({}, {}): {}", whole_mb(sum(&kinds)), cell[0], cell[1], each.join(", ")))
}
/// A tile adds 120 x 120 numbers to such a picture.
pub fn whole_mb(tiles: u32) -> f32 {
    tiles as f32 * 14_400.0 / 1e6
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
    let own = |k: u32| needs::shaders(&needs[k as usize]);
    let on_phones = |k: u32| needs::shaders(&needs::on_phone(needs[k as usize]));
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
    rung == PLANTS || needs::OWN.contains(&rung)
}

/// Where the card holds the most blocks of the plants' maps, for it holds only those round the camera.
#[derive(Debug, Default, PartialEq)]
pub struct Maps {
    pub blocks: u32,
    pub cell: [i32; 2],
    /// Metres from the middle of that zone.
    pub at: [f32; 2],
    /// Which kinds they are of, and how many of each.
    pub of: Vec<(u32, u32)>,
    /// The most of each kind with the camera in it and no other round it.
    pub alone: Vec<u32>,
}

/// Looks every 12.5 m. `fields`: those of each kind.
pub fn maps(layout: &Layout, fields: &[&[FieldRow]]) -> Maps {
    const STEPS: usize = 46;
    let at = |n: usize| [n % STEPS, n / STEPS].map(|k| (k as f32 / (STEPS - 1) as f32 - 0.5) * CELL_METRES);
    let round = (0..9).map(|n| [n % 3 - 1, n / 3 - 1]);
    // For each kind, each neighbour and each place of the camera, which blocks are held: a bit for each.
    let kinds: Vec<Vec<Vec<u64>>> = fields.iter().map(|f| {
        let places = round.clone().flat_map(|a: [i32; 2]| (0..STEPS * STEPS).map(move |n| (a, n)));
        let bits = places.map(|(a, n)| {
            let eye = [0, 1].map(|k| at(n)[k] + a[k] as f32 * CELL_METRES);
            let held: Vec<bool> = patches::held(f, eye).collect();
            held.chunks(64).map(|c| c.iter().rev().fold(0, |b, &h| b << 1 | h as u64)).collect()
        });
        bits.collect()
    }).collect();
    let count = |bits: &[u64]| bits.iter().map(|b| b.count_ones()).sum::<u32>();
    let alone = kinds.iter().map(|k| (0..STEPS * STEPS).map(|n| count(&k[4 * STEPS * STEPS + n])).max().unwrap_or(0));
    let mut most = Maps { alone: alone.collect(), ..Default::default() };
    let there: HashMap<[i32; 2], u32> = layout.places.iter().map(|p| (p.cell, p.kind)).collect();
    let mut seen = HashSet::new();
    for p in &layout.places {
        // As `World::eyes_in`: the camera is in this cell, and each neighbour sees it from its own middle.
        let near: Vec<Option<u32>> = round.clone().map(|a| there.get(&[0, 1].map(|k| p.cell[k] - a[k])).copied()).collect();
        if !seen.insert(near.clone()) {
            continue;
        }
        let mut own: Vec<u32> = near.iter().flatten().copied().collect();
        own.sort_unstable();
        own.dedup();
        for n in 0..STEPS * STEPS {
            let of = own.iter().map(|&kind| {
                // Zones of a kind share their maps.
                let mut all: Vec<u64> = Vec::new();
                for (a, _) in near.iter().enumerate().filter(|(_, k)| **k == Some(kind)) {
                    let bits = &kinds[kind as usize][a * STEPS * STEPS + n];
                    all.resize(bits.len(), 0);
                    all.iter_mut().zip(bits).for_each(|(x, b)| *x |= b);
                }
                (kind, count(&all))
            });
            let of: Vec<_> = of.filter(|k| k.1 > 0).collect();
            let blocks = of.iter().map(|k| k.1).sum();
            if blocks > most.blocks {
                most = Maps { blocks, cell: p.cell, at: at(n), of, alone: most.alone };
            }
        }
    }
    most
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

    /// `format::limits::WORLD_SIDE`, by which the cook refuses a world: so many cells a side fit with their blocks, and no more.
    #[test]
    fn the_cook_and_the_page_know_the_same_largest_world() {
        let rows = |side: u32| side * side + side.div_ceil(3).pow(2) + side.div_ceil(9).pow(2);
        let side = format::limits::WORLD_SIDE;
        assert!(side % 2 == 1 && rows(side) <= CELLS && rows(side + 2) > CELLS, "{} and {} of {CELLS}", rows(side), rows(side + 2));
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

    /// Two different cities side by side, each with the 15.2 MB of facts that the one of December 2026 has. The tables stay for a world
    /// where no such two stand near each other. `two_cities_side_by_side` in crates/stream/tests/seats.rs shows what one sees there.
    #[test]
    fn of_two_cities_side_by_side_the_place_is_named() {
        use crate::needs::KEPT;
        use stream::seats::TABLES;
        let mut needs = [Needs::default(); 27];
        for (kind, n) in needs.iter_mut().enumerate() {
            n[TABLES][KEPT] = if kind < 2 { 15_200_000 } else { 1_100_000 };
        }
        // Two rows of 25 light kinds, and the cities in the row between them, so many cells apart.
        let world = |apart: i32| {
            let light = (0..50).map(|i| Place { cell: [i % 25, i / 25 * 2 - 1], kind: 2 + i as u32 % 25 });
            let cities = [Place { cell: [8, 0], kind: 0 }, Place { cell: [8 + apart, 0], kind: 1 }];
            Layout { places: light.chain(cities).collect(), ..Default::default() }
        };
        let says = |apart| crowded(&world(apart), &needs, &BUDGETS);
        let said = says(1);
        assert!(said.len() == 1 && said[0].contains("in the 3 x 3 zones from [7, -1] on"), "{said:?}");
        assert_eq!(says(3), [""; 0], "three cells apart no nine zones have both");
    }

    #[test]
    fn the_parts_of_all_places_in_view_are_counted() {
        // Up to 5 km it asks for 100 parts, up to 400 m for 900, and a zone without models for none.
        let mut house = <Brief as bytemuck::Zeroable>::zeroed();
        (house.head.part_steps, house.head.part_errors) = ([900; 16], [0.0; 16]);
        (house.head.part_steps[0], house.head.part_errors[0], house.head.part_errors[3]) = (100, 5.0, 0.4);
        let empty = <Brief as bytemuck::Zeroable>::zeroed();
        assert_eq!([60.0, 400.0, 401.0, 5_000.0, 5_001.0].map(|m| parts_from(&house, m)), [900, 900, 100, 100, 0]);
        let of = |kinds: &[u32]| parts_in_view(&line(kinds), &[&house, &empty]).expect("a place");
        // One above it, one beside it whose edge is 281 m off, and one that is farther.
        assert_eq!(of(&[0]), (900, [-1, 0], 60.0));
        assert_eq!(of(&[0, 0, 0]), (2_700, [0, 0], 60.0));
        assert_eq!(of(&[0, 0, 1, 0]).0, 1_900);
        assert_eq!(of(&[1, 1]).0, 0);
        let many = |parts: u32| {
            let mut b = house;
            b.head.part_steps = [parts; 16];
            nearly_all_parts(&line(&[0, 0, 0]), &[&b])
        };
        assert_eq!(many(450_000), None);
        assert!(many(500_000).is_some_and(|w| w.starts_with("nearly full on computers: 1500000 parts")));
        assert!(many(700_000).is_some_and(|w| w.starts_with("too full")));
    }

    #[test]
    fn numbers_are_counted_where_four_zones_meet() {
        let says = |kinds: &[&[u32]], tiles: &[u32]| numbers_at_corners(&map(kinds), tiles, &["mill", "woods", "city", "shore"], 2_000);
        let said = says(&[&[0, 1], &[2, 3]], &[700, 700, 700, 0]).expect("three with 700 don't fit into 2000");
        assert!(said.contains("2100 tiles") && said.contains("mill 700, woods 700, city 700") && !said.contains("shore"), "{said}");
        // Any two of them fit, and a kind counts once at a corner.
        assert_eq!([says(&[&[0, 3], &[3, 2]], &[700, 700, 700, 0]), says(&[&[0, 0], &[0, 0]], &[700; 4])], [None, None]);
    }

    #[test]
    fn neighbours_with_pictures_that_lie_whole_are_added_up() {
        let says = |kinds: &[u32]| wholes(&line(kinds), &[1_000, 0, 500], &["mill", "woods", "city"]);
        for near in [&[0, 2][..], &[1, 0, 1, 2]] {
            let said = says(near).expect("two at once");
            assert!(said.starts_with("21.6 MB") && said.contains("mill 14.4, city 7.2") && !said.contains("woods"), "{said}");
        }
        // Three cells apart, the same one twice, or none.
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
    fn the_place_with_the_most_blocks_of_maps_is_found() {
        let field = |side: u32| FieldRow { origin: [-250.0; 2], step: 500.0 / (side - 1) as f32, reach: 100.0, w: side, h: side, ..Default::default() };
        let (much, little) = ([field(1001)], [field(251)]);
        let one = maps(&line(&[0]), &[&much]);
        assert_eq!((one.blocks, &one.of), (one.alone[0], &vec![(0, one.alone[0])]));
        // By hand: what is held at that place is what the card asks for there.
        assert_eq!(one.blocks as usize, patches::held(&much, one.at).filter(|h| *h).count());
        let all = crate::maps::blocks([1001, 1001]);
        assert!(one.blocks > all / 8 && one.blocks < all);
        // Neighbours of another kind add theirs at the border, and one of the same kind shares its blocks.
        let two = maps(&line(&[0, 1]), &[&much, &little]);
        assert!(two.blocks >= one.blocks && two.alone == [one.blocks, two.alone[1]]);
        assert!(maps(&line(&[0, 0]), &[&much]).blocks <= all);
        assert_eq!(maps(&Layout::default(), &[]), Maps::default());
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
