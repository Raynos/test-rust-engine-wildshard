//! Where pages lie in pieces of 2 KiB, a store of 62,000 whole pages holds more than 65,535 of them. Their numbers have to go on
//! beyond what 16 bits can count, or a page would be drawn from a place where another one lies.
#![cfg(not(debug_assertions))] // slow without optimization

use stream::Config;
use stream::check;
use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FLOOR_STACK, World, Zone};

#[test]
fn more_pages_than_sixteen_bits_count() {
    let zones: Vec<_> = (0..25).map(|c| Zone::new(FLOOR_STACK, mix(c), 0.3, 650)).collect();
    let cells = (-2..=2i32).flat_map(|z| (-2..=2i32).map(move |x| (x, z)));
    let places = cells.enumerate().map(|(i, (x, z))| Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: i as u32 });
    let world = World { places: places.collect(), zones, real: Vec::new() };
    let cfg = Config { page_slots: 82_666, page_limit: 82_666, nodes: 98_304, kid_chunks: 98_304, tex_chunks: 98_304, view_tris: 1.0e9, seen_tris: 1.0e9, ..Config::laptop() };
    let mut rig = Rig::new(cfg, Net::local(), &world, 1);
    rig.host.packed = true;
    rig.brain.place_pages(62_000, 57_000, 0).unwrap();
    let mut most = 0;
    // There, away until most of it has gone, and there again: each number is given out a second time.
    for (n, x) in [0.0, 900.0, 0.0].into_iter().enumerate() {
        for f in 0..900 {
            rig.frame(WorldPos::new(0, 0, [x, 40.0, 20.0]), [0.0; 3], f == 0, &mut |work| work());
            rig.check().unwrap_or_else(|e| panic!("stand {n}, frame {f}: {e}"));
            most = rig.brain.copies().iter().filter(|c| !c.tiles).map(|c| c.slot).fold(most, u32::max);
        }
        check::books(&rig.brain).unwrap();
        println!("stand {n}: highest number {most}, {} needed, quality {}", rig.brain.stats.pages_needed, rig.brain.stats.quality);
    }
    assert!(most > 70_000, "{most}: that was no test");
}
