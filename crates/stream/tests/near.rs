//! Near pages hold what a zone's own shader needs. Without them a surface has the wrong colours, not coarser
//! ones. So what is drawn near by must have them, also right after a turn.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, Kind, World, Zone};
use stream::{Config, check};

fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -4..=4 {
        for x in -4..=4 {
            zones.push(Zone::new(Kind { near: true, ..FOREST }, mix(zones.len() as u64), 0.3, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: zones.len() as u32 - 1 });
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
