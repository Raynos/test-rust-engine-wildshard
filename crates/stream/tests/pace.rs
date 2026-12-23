//! What comes late may only change slowly.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, Kind, World, Zone};
use stream::{Config, Sabotage, check};

/// Metres and bytes a second at which much comes late.
const FAST: [f32; 2] = [300.0, 6.0e6];

/// Flies low over woods on a slow line, there and back, so that things come late and turn round in the middle
/// of a slide. With `turns` the camera also turns right round in 0.3 s every second, as a hand does.
fn fly(late_px_per_s: f32, view_first: bool, turns: bool, way: [f32; 2]) -> check::Pace {
    fly_with(Sabotage::None, late_px_per_s, view_first, turns, way)
}

fn fly_with(sabotage: Sabotage, late_px_per_s: f32, view_first: bool, turns: bool, [fast, line]: [f32; 2]) -> check::Pace {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -4..=4 {
        for x in -4..=4 {
            zones.push(Zone::new(Kind { near: true, ..FOREST }, mix(zones.len() as u64), 0.3, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: zones.len() as u32 - 1 });
        }
    }
    let world = World { places, zones, real: Vec::new() };
    let cfg = Config { late_px_per_s, view_first, late_most_s: [60.0; 2], sabotage, ..Config::laptop() };
    let mut rig = Rig::new(cfg, Net { bytes_per_s: line.into(), ..Net::local() }, &world, 7);
    rig.step = 1.0 / 60.0;
    let mut at = WorldPos::new(0, 0, [40.0, 20.0, 60.0]);
    let mut pace = check::Pace::default();
    for n in 0..900 {
        let speed = if n / 90 % 3 == 2 { -fast } else { fast };
        at = at.moved([0.0, 0.0, speed * rig.step as f32]);
        let yaw = if turns { ((n / 60) as f32 + ((n % 60) as f32 / 18.0).min(1.0)) * std::f32::consts::PI } else { 0.0 };
        rig.brain.look([yaw.sin(), -0.1, yaw.cos()]);
        rig.frame(at, [0.0, 0.0, speed], n == 0, &mut |f| f());
        rig.check().unwrap();
        // The first second is the start, where all may change at once.
        if n > 60 {
            pace.look(&rig.brain, rig.step as f32);
        }
    }
    pace
}

#[test]
fn nothing_late_changes_faster_than_allowed() {
    let [slow, before] = [8.0, 0.0].map(|px| fly(px, false, false, FAST).most[0]);
    println!("at most {slow} px a second, {before} without the rule");
    assert!(slow <= 8.0 * 1.05, "{slow} px a second");
    assert!(before > 8.0 * 1.2, "nothing came late enough to show it: {before}");
}

#[test]
fn a_quick_turn_shows_no_slide_that_began_out_of_sight() {
    let before = fly_with(Sabotage::TurnSlowly, 0.0, false, true, FAST).half;
    assert!(before > 0, "nothing slid out of sight, so this shows nothing");
    // Two rules see to it, and each is enough: a slide out of sight is over at once, and so is one that comes into view.
    for (sabotage, px, view_first) in [(Sabotage::TurnSlowly, 8.0, false), (Sabotage::TurnSlowly, 8.0, true), (Sabotage::None, 0.0, true), (Sabotage::None, 8.0, false), (Sabotage::None, 8.0, true)] {
        let half = fly_with(sabotage, px, view_first, true, FAST).half;
        println!("{half} slides came into view half way, {before} without the rules");
        assert_eq!(half, 0, "{sabotage:?}, {px} px a second, view first: {view_first}");
    }
}

/// It may take as long as `late_most_s` says, but no more than 100 m of flight: 2.5 s at the 40 m/s here
/// (`GROW_WAY`).
#[test]
fn what_grows_out_of_nothing_keeps_its_pace() {
    let [slow, before] = [8.0, 0.0].map(|px| fly(px, false, false, [40.0, 20.0e6]).growth);
    println!("at most {slow} of what is allowed, {before} without the rule");
    assert!(slow <= 1.05 && before > 1.5, "{slow}, {before}");
}
