//! Near pages hold what a zone's own shader needs. Without them a surface has the wrong colours, not coarser
//! ones. So what is drawn near by must have them, also right after a turn.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, Kind, World, Zone};
use stream::{Config, Sabotage, check};

fn world() -> World {
    world_of(81)
}

/// Nine by nine zones of so many kinds.
fn world_of(kinds: u32) -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -4..=4 {
        for x in -4..=4 {
            if zones.len() < kinds as usize {
                zones.push(Zone::new(Kind { near: true, ..FOREST }, mix(zones.len() as u64), 0.3, 650));
            }
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: places.len() as u32 % kinds });
        }
    }
    World { places, zones, real: Vec::new() }
}

/// Pages in view that lack their near pages: the most in one frame, and frames with any.
#[derive(Debug, Default)]
struct Lacks {
    most: u32,
    frames: u32,
    /// Pages in view whose near pages came or went while they were drawn.
    flips: u32,
}

/// Stands in the corner of four zones with a pool that is too small, turns by `rate` radians a second for half a
/// round, or at once, and stands again. At rest, during the turn, and at rest again.
fn turn(world: &World, slots: u32, rate: f32) -> [Lacks; 3] {
    let cfg = Config { view_first: true, page_slots: slots, page_limit: slots * 85 / 100, ..Config::laptop() };
    let mut rig = Rig::new(cfg, Net { bytes_per_s: 60.0e6, ..Net::local() }, world, 7);
    rig.step = 1.0 / 60.0;
    let at = WorldPos::new(0, 0, [270.0, 2.0, 270.0]);
    let mut stand = |yaw: &mut dyn FnMut(u32) -> f32, frames: u32| {
        let (mut lacks, flips) = (Lacks::default(), rig.brain.stats.near_flips);
        for f in 0..frames {
            let yaw = yaw(f);
            rig.brain.look([-yaw.sin(), 0.0, -yaw.cos()]);
            rig.frame(at, [0.0; 3], false, &mut |work| work());
            rig.check().unwrap_or_else(|e| panic!("{e}"));
            let [seen, _] = check::near_lacks(&rig.brain);
            lacks.most = lacks.most.max(seen);
            lacks.frames += u32::from(seen > 0);
        }
        lacks.flips = rig.brain.stats.near_flips - flips;
        (lacks, rig.brain.stats)
    };
    let (_, first) = stand(&mut |_| 0.7, 1500);
    let (rest, s) = stand(&mut |_| 0.7, 60);
    let round = std::f32::consts::PI;
    let (turning, _) = stand(&mut |f| 0.7 + (rate * f as f32 / 60.0).min(round), if rate > 100.0 { 180 } else { (round / rate * 60.0) as u32 });
    let _ = stand(&mut |_| 0.7 + round, 900);
    let (after, t) = stand(&mut |_| 0.7 + round, 60);
    println!(
        "{slots} slots, {rate} rad/s: outside -{:.2} (-{:.2}), detail {:.2}, near pages {}; rest {rest:?}, turning {turning:?}, rest {after:?}; {} pages now",
        s.behind, first.behind, s.quality, check::near_held(&rig.brain), t.pages_needed
    );
    assert!(s.behind > 0.0, "the pool must be so full that what is outside gives way");
    [rest, turning, after]
}

#[test]
fn what_a_turn_shows_has_its_near_pages() {
    let (world, mut all) = (world(), 0);
    for slots in [6_000, 9_000] {
        for rate in [0.55, 3.0, 1000.0] {
            let [rest, turning, after] = turn(&world, slots, rate);
            all += [rest, turning, after].map(|l| l.most + l.flips).iter().sum::<u32>();
        }
    }
    assert_eq!(all, 0, "at rest nothing lacks them, nor while it turns");
}

/// Looks another way every second, with a full pool and little time a frame. So room is made while many
/// groups still wait to be asked what they need.
#[test]
fn what_comes_on_holds_on_to_its_near_pages() {
    let (world, mut all) = (world(), 0);
    for (slots, budget) in [(6_000, 200), (7_500, 200), (9_000, 200), (7_500, 1_000)] {
        let cfg = Config { view_first: true, page_slots: slots, page_limit: slots * 85 / 100, want_budget: budget, ..Config::laptop() };
        let mut rig = Rig::new(cfg, Net { bytes_per_s: 60.0e6, ..Net::local() }, &world, 7);
        rig.step = 1.0 / 60.0;
        let at = WorldPos::new(0, 0, [270.0, 2.0, 270.0]);
        let mut lacks = Lacks::default();
        let mut before = 0;
        for f in 0..5400u32 {
            let yaw = 0.7 + if f < 1800 { 0.0 } else { (f / 60 * 7 % 12) as f32 * std::f32::consts::PI / 6.0 };
            rig.brain.look([-yaw.sin(), 0.0, -yaw.cos()]);
            rig.frame(at, [0.0; 3], false, &mut |work| work());
            if f == 1800 {
                before = rig.brain.stats.near_flips;
            }
            if f >= 1800 {
                let [seen, _] = check::near_lacks(&rig.brain);
                lacks.most = lacks.most.max(seen);
                lacks.frames += u32::from(seen > 0);
            }
        }
        lacks.flips = rig.brain.stats.near_flips - before;
        all += lacks.most + lacks.flips;
        println!("{slots} slots, {budget} looks a frame: {lacks:?}; outside -{:.2}", rig.brain.stats.behind);
    }
    assert_eq!(all, 0, "nothing lacks them, and nothing changes its look");
}

/// Looks the other way every two and a half seconds, on a slow line. Returns for how many groups in view their shape, or
/// the near pages it waits for, stood behind what is only half as wrong, summed over the frames.
fn stood_behind(world: &World, slots: u32, sabotage: Sabotage) -> [u32; 2] {
    let cfg = Config { view_first: true, page_slots: slots, page_limit: slots * 85 / 100, sabotage, ..Config::laptop() };
    let mut rig = Rig::new(cfg, Net { bytes_per_s: 5.0e6, ..Net::local() }, world, 7);
    rig.step = 1.0 / 60.0;
    let mut sum = [0; 2];
    for f in 0..1800 {
        let yaw = 0.7 + std::f32::consts::PI * (f / 150) as f32;
        rig.brain.look([-yaw.sin(), 0.0, -yaw.cos()]);
        rig.frame(WorldPos::new(0, 0, [270.0, 2.0, 270.0]), [0.0; 3], false, &mut |work| work());
        // Not all are looked at again in the frame of the turn.
        if f % 150 > 5 {
            let now = check::stand_behind(&rig.brain);
            sum = [sum[0] + now[0], sum[1] + now[1]];
        }
    }
    println!("{sabotage:?}: {sum:?}");
    sum
}

/// A shape that waits for its near pages is as wrong as before. So they must not wait longer than a shape would.
#[test]
fn near_pages_are_as_urgent_as_the_shape_that_waits_for_them() {
    let world = world();
    let [was, is] = [Sabotage::NearLast, Sabotage::None].map(|s| stood_behind(&world, 7_500, s)[1]);
    assert!(is == 0 && was > 30);
}

/// Zones of one kind share their pages. What the one in view lacks must not wait because the first that asked is far off.
#[test]
fn shared_pages_are_as_urgent_as_for_whoever_needs_them_most() {
    let world = world_of(8);
    let [was, is] = [Sabotage::FirstUserCounts, Sabotage::None].map(|s| stood_behind(&world, 3_500, s)[0]);
    // A few are left: who spoke for them has turned away, and they haven't been looked at since.
    assert!(is * 10 < was && was > 100);
}

/// A group may name as many blocks as `MAX_TEX` says, and its near pages come after all of them. Each block needs a mark of its
/// own: once the 65th shared the first one's, near pages counted as held as soon as that was, nobody asked for them, and
/// after a jump the surfaces near by kept the painted look for good.
#[test]
fn near_pages_at_the_end_of_a_long_list_come_after_a_jump() {
    let most = stream::meta::MAX_TEX as u32;
    for names in [most / 4, most / 2, most - 12] {
        let kind = Kind { near: true, names, ..FOREST };
        let (mut zones, mut places) = (Vec::new(), Vec::new());
        for c in 0..25 {
            zones.push(Zone::new(kind, mix(c), 0.3, 650));
            places.push(Placement { origin: WorldPos::new(c as i32 % 5 - 2, c as i32 / 5 - 2, [0.0; 3]), content: c as u32 });
        }
        let world = World { places, zones, real: Vec::new() };
        let mut rig = Rig::new(Config { view_first: true, ..Config::laptop() }, Net { bytes_per_s: 60.0e6, ..Net::local() }, &world, 7);
        rig.step = 1.0 / 60.0;
        for (jump, x) in [-200.0, 200.0, -200.0, 0.0, 200.0].into_iter().enumerate() {
            for f in 0..900 {
                rig.brain.look([0.0, 0.0, -1.0]);
                rig.frame(WorldPos::new(0, 0, [x, 2.0, x]), [0.0; 3], f == 0, &mut |work| work());
            }
            rig.check().unwrap_or_else(|e| panic!("{e}"));
            let (lacks, held) = (check::near_lacks(&rig.brain), check::near_held(&rig.brain));
            assert!(held > 50, "{held} near pages: the test says nothing");
            assert_eq!(lacks, [0, 0], "{names} names, jump {jump}: {:?}", check::near_why(&rig.brain));
        }
    }
}
