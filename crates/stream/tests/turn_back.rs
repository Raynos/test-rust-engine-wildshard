//! Turning there and back in a store that is too small for all of it: what has to stay whatever the detail stands again each time.

use stream::costs::{Clump, Costs, Curves, GroupCost, STEPS};
use stream::layout::mix;
use stream::meta::Placement;
use stream::nearest::Stands;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, World, Zone};
use stream::{Config, Fill, Sabotage, check};

/// Walls begin to go at the first and are gone at the second, far beyond where little detail still asks for the land that they hang from:
/// that lies in pieces much smaller than such a distance. In the first world one of them hangs from land that is only half blended in.
const LEAVES: [[f32; 2]; 2] = [[400.0, 500.0], [500.0, 600.0]];
const TIER: usize = 4;
/// One group of so many has a wall.
const EACH: u32 = 8;

/// One wall in the middle of each group of one step.
fn walls(z: &Zone, each: u32, leaves: [f32; 2]) -> (Costs, Stands) {
    let mut groups = vec![GroupCost::default(); z.pages() as usize];
    let mut clumps = Vec::new();
    for group in 0..z.pages() {
        let (tier, i) = z.place_of(group);
        if tier == TIER && i % each == 0 {
            let b = z.bounds(tier, i);
            groups[group as usize] = GroupCost { first_clump: clumps.len() as u32, clumps: 1, ..GroupCost::default() };
            let at = [0.5 * (b[0] + b[3]), b[1] + 3.0, 0.5 * (b[2] + b[5])];
            clumps.push(Clump { at, radius: 6.0, count: 1.0, thin_from: leaves[0], gone_at: leaves[1], ..Clump::default() });
        }
    }
    let costs = Costs { groups, clumps, curves: Curves::of(&[[[1.0, 90.0]; STEPS]]), ..Costs::default() };
    let lists: Vec<_> = (0..).zip(&costs.groups).filter(|(_, g)| g.clumps > 0).map(|(group, _)| (group, 0.87 * (1 << TIER) as f32 / 32.0)).collect();
    (costs, Stands::of_batches(lists))
}

/// Stores that are too small for full detail, and one with room for all of it. What that one lacks is too far off for a small one too: it
/// stands in a zone that isn't open, whose far shape has it.
const LIMITS: [u32; 3] = [2_000, 2_200, 2_500];
const ROOMY: u32 = 8_000;

#[test]
fn all_that_stays_stands_again_after_every_turn() {
    let red = turns(Sabotage::None);
    assert!(red.is_empty(), "walls are missing after a turn: {red:?}");
    // The largest of them has so much detail left that the nearer walls stand without any order too. So it can show that the order harms
    // nothing, but not that it is needed: that has to show in every world with each of the two smaller ones.
    let without = turns(Sabotage::LandGoes);
    let shows = without.iter().filter(|(limit, _)| *limit < LIMITS[2]).count();
    assert_eq!(shows, LEAVES.len() * 2, "the land goes by its error alone, and nobody misses a wall: this shows nothing. {without:?}");
}

type Gone = (u32, Vec<[u32; 2]>);

fn turns(sabotage: Sabotage) -> Vec<Gone> {
    LEAVES.into_iter().flat_map(|leaves| turns_with(sabotage, EACH, leaves)).collect()
}

fn turns_with(sabotage: Sabotage, each: u32, leaves: [f32; 2]) -> Vec<Gone> {
    let zones: Vec<Zone> = (0..9).map(|k| Zone::new(FOREST, mix(k), 0.3, 650)).collect();
    let places = (0..49).map(|c| Placement { origin: WorldPos::new(c % 7 - 3, c / 7 - 3, [0.0; 3]), content: (c % 9) as u32 }).collect();
    let costs: Vec<_> = zones.iter().map(|z| walls(z, each, leaves)).collect();
    let world = World { places, zones, real: Vec::new() };
    let mut red = Vec::new();
    let mut roomy = Vec::new();
    for limit in [ROOMY].into_iter().chain(LIMITS) {
        let cfg = Config { page_slots: limit + 1_000, page_limit: limit, view_first: true, copies_stay: true, begins_least: true, sabotage, fill_gaps: Fill::InTurns, ..Config::laptop() };
        let mut rig = Rig::new(cfg, Net { bytes_per_s: 60.0e6, ..Net::local() }, &world, 7);
        rig.step = 1.0 / 60.0;
        for (content, (costs, stands)) in (0..).zip(costs.clone()) {
            rig.brain.set_stands(content, stands);
            rig.brain.set_costs(content, costs);
        }
        let at = WorldPos::new(0, 0, [40.0, 12.0, 60.0]);
        let looks = |rig: &mut Rig<'_>, from: f32, seconds: u32, jump: bool| {
            for n in 0..seconds * 60 {
                let yaw = std::f32::consts::PI * (from + (n as f32 / 30.0).min(1.0));
                rig.brain.look([yaw.sin(), -0.05, yaw.cos()]);
                rig.frame(at, [0.0; 3], jump && n == 0, &mut |f| f());
            }
            let e = check::ends_early(&rig.brain);
            [e.gone[0], e.stand[0]]
        };
        // [Missing, all there are] in view: after 20 s, and 5 s after each half turn.
        let mut gone = vec![looks(&mut rig, 0.0, 20, true)];
        for turn in 1..=6 {
            gone.push(looks(&mut rig, turn as f32, 5, false));
        }
        println!("{leaves:?} {sabotage:?} {limit} pages: full {:.2}, detail {:.2}, missing of all in view {gone:?}", rig.brain.stats.full[0], rig.brain.stats.quality);
        rig.check().unwrap();
        assert!(rig.brain.stats.full[0] <= 1.0, "{limit} pages don't hold it: {:.2}", rig.brain.stats.full[0]);
        assert!(gone.iter().all(|g| g[1] > 3), "too few walls to say anything: {gone:?}");
        if limit == ROOMY {
            roomy = gone;
        } else if gone.iter().zip(&roomy).any(|(g, all)| g[0] > all[0]) {
            red.push((limit, gone));
        }
    }
    red
}
