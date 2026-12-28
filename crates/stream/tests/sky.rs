//! After a jump the sky that one stands under is there first. On foot over a border nothing goes before anything else for it.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::{PITCH, WorldPos};
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::brain::SKY_HERE_PX;
use stream::sim::model::{Kind, LIGHT, SKY, World, Zone};
use stream::{Config, Fill, Sabotage};

const MANY: [u32; 10] = [3000, 1200, 2400, 700, 1000, 300, 400, 80, 30, 1];
const FEW: [u32; 10] = [40, 20, 30, 10, 20, 8, 10, 4, 6, 1];
const FROM: WorldPos = WorldPos { cell: [-1, 0], m: [20.0, 5.0, 20.0] };
/// Further than any sky comes ahead of itself.
const FAR: WorldPos = WorldPos { cell: [-3, 0], m: [20.0, 5.0, 20.0] };
const TO: WorldPos = WorldPos { cell: [0, 0], m: [20.0, 5.0, 20.0] };

/// One zone with a great deal in it, and small ones round it. Every one has a sky with clouds.
fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -1..=1 {
        for x in -3..=1 {
            let c = zones.len();
            let counts = if [x, z] == TO.cell { MANY } else { FEW };
            zones.push(Zone::exact(Kind { near: true, sky: true, ..LIGHT[0] }, mix(c as u64), counts, 1, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: c as u32 });
        }
    }
    World { places, zones, real: Vec::new() }
}
fn at(world: &World, cell: [i32; 2]) -> u32 {
    world.places.iter().position(|p| p.origin.cell == cell).expect("a zone") as u32
}

fn rig(world: &World, too_large: bool, sabotage: Sabotage) -> Rig<'_> {
    let cfg = Config {
        page_slots: 3000,
        page_limit: 2550,
        tile_slots: 6000,
        tile_limit: 5500,
        lists_drop: true,
        view_first: true,
        winners: false,
        back_px_per_s: 0.8,
        fill_gaps: Fill::InTurns,
        timeout_s: f64::INFINITY,
        sabotage,
        ..Config::laptop()
    };
    let net = Net { bytes_per_s: 4.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(cfg, net, world, 1);
    rig.step = 1.0 / 60.0;
    rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
    rig.brain.look([1.0, 0.0, 0.0]);
    rig.brain.is_too_large(at(world, TO.cell), too_large);
    rig
}

/// How a jump went: how many questions about shapes were sent before the one for the sky, by how many pixels the loaders were told
/// that the picture is wrong without it, and at most without any other thing, and the seconds until it was there, until there was a floor, and until all within 30 m was.
struct Came {
    before: usize,
    px: [f32; 2],
    sky: f64,
    floor: f64,
    near: f64,
}

/// `hurried`: by way of another place that was left at once, before anything was good there.
fn jump(world: &World, too_large: bool, hurried: bool, sabotage: Sabotage) -> Came {
    let mut rig = rig(world, too_large, sabotage);
    rig.frame(FAR, [0.0; 3], true, &mut |work| work());
    rig.settle(FAR, 30.0);
    for f in 0..if hurried { 3 } else { 0 } {
        rig.frame(WorldPos { cell: [-3, 1], ..FAR }, [0.0; 3], f == 0, &mut |work| work());
    }
    let (zone, began) = (at(world, TO.cell), rig.now);
    assert!(rig.brain.tile_block(zone, SKY[0].block).is_none(), "else the jump shows nothing");
    let mut out = Came { before: 0, px: [0.0; 2], sky: f64::NAN, floor: f64::NAN, near: f64::NAN };
    let mut asked = false;
    for f in 0..60 * 60 {
        rig.frame(TO, [0.0; 3], f == 0, &mut |work| work());
        if f % 8 == 0 {
            rig.check().unwrap();
        }
        for a in rig.brain.asks() {
            if a.tiles && [a.content, a.what] == [zone, SKY[0].block] {
                (asked, out.px[0]) = (true, a.px);
                continue;
            }
            out.before += usize::from(!asked && !a.tiles && !a.near);
            // (what the zone hangs on as a whole comes first in any case)
            out.px[1] = if a.px.is_finite() { out.px[1].max(a.px) } else { out.px[1] };
        }
        let since = rig.now - began;
        if out.sky.is_nan() && rig.brain.tile_block(zone, SKY[0].block).is_some_and(|b| !b.0.is_empty()) {
            out.sky = since;
        }
        if out.floor.is_nan() && f > 0 && rig.brain.stands_on_something() {
            out.floor = since;
        }
        if out.near.is_nan() && f > 3 && rig.brain.stands_near(30.0) {
            out.near = since;
        }
    }
    out
}

#[test]
fn after_a_jump_the_sky_comes_before_the_shapes_and_keeps_nobody_waiting() {
    let world = world();
    for (too_large, hurried) in [(false, false), (true, false), (true, true)] {
        let [now, was] = [Sabotage::None, Sabotage::SkyWaits].map(|s| jump(&world, too_large, hurried, s));
        for (what, c) in [("first", &now), ("as before", &was)] {
            println!("too large {too_large}, hurried {hurried}, sky {what}: after {} shapes, there after {:.2} s; floor {:.2} s, near {:.2} s; {:.0} px, others at most {:.0}", c.before, c.sky, c.floor, c.near, c.px[0], c.px[1]);
        }
        // The zone's first group is asked for before anybody knows what sky it has.
        assert!(now.px[0] == SKY_HERE_PX && now.px[1] < SKY_HERE_PX * 0.1, "by the loaders' own order");
        assert!(now.before <= 2, "{} shapes were asked for before it", now.before);
        assert!(was.before > now.before, "else this shows nothing");
        assert!(now.sky <= was.sky, "{} s, and before {} s", now.sky, was.sky);
        for (now, was) in [(now.floor, was.floor), (now.near, was.near)] {
            assert!(now <= was + 0.1, "{now} s, and before {was} s");
        }
    }
}

/// Walks, rides and flies from a small zone into the large one, and says all that was asked for, in its order.
fn cross(world: &World, speed: f32, sabotage: Sabotage) -> Vec<(u64, bool, bool, u32, u32, u32)> {
    let mut rig = rig(world, true, Sabotage::None);
    let start = WorldPos { cell: FROM.cell, m: [PITCH * 0.5 - 40.0, 5.0, 20.0] };
    rig.frame(start, [0.0; 3], true, &mut |work| work());
    rig.settle(start, 60.0);
    // Only the way itself is compared: how one came to its start is another matter.
    rig.brain.cfg.sabotage = sabotage;
    let mut asked = Vec::new();
    for f in 0..(80.0 / speed * 60.0) as u64 {
        let far = speed * f as f32 / 60.0;
        rig.frame(start.moved([far, 0.0, 0.0]), [speed, 0.0, 0.0], false, &mut |work| work());
        asked.extend(rig.brain.asks().iter().map(|a| (f, a.tiles, a.near, a.content, a.what, a.px.to_bits())));
    }
    asked
}

#[test]
fn on_a_way_over_a_border_nothing_is_asked_for_in_another_order() {
    let world = world();
    for speed in [1.5, 12.0, 60.0] {
        let [now, was] = [Sabotage::None, Sabotage::SkyWaits].map(|s| cross(&world, speed, s));
        println!("{speed} m/s: {} questions", now.len());
        assert!(!was.is_empty() && now == was, "{speed} m/s: {} questions, and before {}", now.len(), was.len());
    }
}
