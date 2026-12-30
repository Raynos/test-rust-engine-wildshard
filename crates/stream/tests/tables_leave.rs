//! A zone's tables may be taken away in any picture, also while the search for what stays goes through that very zone.

use stream::costs::{Clump, Costs, Curves, GroupCost, STEPS};
use stream::nearest::Stands;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::layout::mix;
use stream::meta::Placement;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, World, Zone};
use stream::{Config, Fill};

/// Far more batches that stay than one picture's search goes through, none of them ever in view: so it stands in the middle of a zone
/// after nearly every picture.
fn hidden(z: &Zone) -> (Costs, Stands) {
    let n = z.pages() as usize;
    let one = |i: usize| GroupCost { first_clump: i as u32, clumps: 1, ..GroupCost::default() };
    let clump = Clump { at: [0.0, -5_000.0, 0.0], radius: 6.0, count: 1.0, thin_from: 9_000.0, gone_at: 9_500.0, ..Clump::default() };
    let costs = Costs { groups: (0..n).map(one).collect(), clumps: vec![clump; n], curves: Curves::of(&[[[1.0, 90.0]; STEPS]]), ..Costs::default() };
    let stands = Stands::of_batches((0..n as u32).map(|b| (b, 9_500.0)));
    (costs, stands)
}

#[test]
fn tables_may_leave_in_the_middle_of_the_search() {
    let zones = vec![Zone::new(FOREST, mix(1), 0.3, 650)];
    let places = vec![Placement { origin: WorldPos::new(0, 0, [0.0; 3]), content: 0 }];
    let (costs, stands) = hidden(&zones[0]);
    let pages = costs.groups.len();
    let world = World { places, zones, real: Vec::new() };
    let cfg = Config { page_slots: 9_000, page_limit: 8_000, view_first: true, copies_stay: true, begins_least: true, fill_gaps: Fill::InTurns, ..Config::laptop() };
    let mut rig = Rig::new(cfg, Net { bytes_per_s: 60.0e6, ..Net::local() }, &world, 7);
    rig.brain.set_stands(0, stands);
    rig.brain.set_costs(0, costs);
    let at = WorldPos::new(0, 0, [40.0, 12.0, 60.0]);
    let frame = |rig: &mut Rig<'_>, jump: bool| {
        rig.brain.look([0.0, 0.0, 1.0]);
        rig.frame(at, [0.0; 3], jump, &mut |f| f());
        rig.brain.look_for_left(0);
    };
    for n in 0..600 {
        frame(&mut rig, n == 0);
    }
    assert!(pages > 2_500, "one picture goes through all {pages}: this shows nothing");
    // Away for a picture, and there again for a few: each time it stands somewhere else.
    for _ in 0..100 {
        let gone = rig.brain.take_costs(0, true).unwrap();
        frame(&mut rig, false);
        rig.brain.set_costs(0, gone);
        for _ in 0..7 {
            frame(&mut rig, false);
        }
    }
}
