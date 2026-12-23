//! What comes late may only change slowly.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, Kind, World, Zone};
use stream::{Config, check};

/// Flies low over woods on a slow line, there and back, so that things come late and turn round in the middle
/// of a slide. Returns the most pixels a second that a group in view changed by.
fn fastest(late_px_per_s: f32) -> f32 {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -4..=4 {
        for x in -4..=4 {
            zones.push(Zone::new(Kind { near: true, ..FOREST }, mix(zones.len() as u64), 0.3, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: zones.len() as u32 - 1 });
        }
    }
    let world = World { places, zones, real: Vec::new() };
    let cfg = Config { late_px_per_s, late_most_s: [60.0; 2], ..Config::laptop() };
    let mut rig = Rig::new(cfg, Net { bytes_per_s: 6.0e6, ..Net::local() }, &world, 7);
    rig.step = 1.0 / 60.0;
    let mut at = WorldPos::new(0, 0, [40.0, 20.0, 60.0]);
    let mut pace = check::Pace::default();
    for n in 0..900 {
        let speed = if n / 90 % 3 == 2 { -300.0 } else { 300.0 };
        at = at.moved([0.0, 0.0, speed * rig.step as f32]);
        rig.brain.look([0.0, -0.1, 1.0]);
        rig.frame(at, [0.0, 0.0, speed], n == 0, &mut |f| f());
        rig.check().unwrap();
        // The first second is the start, where all may change at once.
        if n > 60 {
            pace.look(&rig.brain, rig.step as f32);
        }
    }
    pace.most[0]
}

#[test]
fn nothing_late_changes_faster_than_allowed() {
    let (slow, before) = (fastest(8.0), fastest(0.0));
    println!("at most {slow} px a second, {before} without the rule");
    assert!(slow <= 8.0 * 1.05, "{slow} px a second");
    assert!(before > 8.0 * 1.2, "nothing came late enough to show it: {before}");
}
