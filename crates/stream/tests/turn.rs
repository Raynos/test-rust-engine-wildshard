//! What a sudden turn shows while much is still waiting.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, Kind, World, Zone};
use stream::{Config, Fill, Sabotage, check};

fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -5..=5 {
        for x in -5..=5 {
            zones.push(Zone::new(Kind { near: true, ..FOREST }, mix(zones.len() as u64), 0.3, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: zones.len() as u32 - 1 });
        }
    }
    World { places, zones, real: Vec::new() }
}

/// Lands somewhere with nothing loaded, and turns right round once at least `queue` things wait. Returns the most pixels that the new
/// view is wrong by after each frame, and how many shapes are missing in it.
fn turn(world: &World, high: f32, queue: u32, sabotage: Sabotage) -> Vec<(f32, usize)> {
    let cfg = Config { sabotage, ..Config::laptop() };
    let mut rig = Rig::new(cfg, Net { bytes_per_s: 60.0e6, ..Net::local() }, world, 7);
    rig.step = 1.0 / 60.0;
    let at = WorldPos::new(0, 0, [40.0, high, 60.0]);
    let mut frame = |z: f32, jump| {
        rig.brain.look([0.0, -0.1, z]);
        rig.frame(at, [0.0; 3], jump, &mut |f| f());
        rig.check().unwrap();
        (check::missing(&rig.brain), rig.brain.stats.queued)
    };
    frame(1.0, true);
    let mut waiting = 0;
    for _ in 0..6000 {
        waiting = waiting.max(frame(1.0, false).1);
        if waiting >= queue {
            break;
        }
    }
    println!("{high} m up: {waiting} waiting when it turns");
    assert!(waiting >= queue, "never more than {waiting} waiting");
    (0..120).map(|_| frame(-1.0, false).0).collect()
}

/// Frames until the picture is within so many pixels, and until nothing in it is missing.
fn frames(v: &[(f32, usize)]) -> [usize; 3] {
    let until = |done: &dyn Fn(&(f32, usize)) -> bool| v.iter().rposition(|x| !done(x)).map_or(0, |k| k + 1);
    [until(&|x| x.0 <= 4.0), until(&|x| x.0 <= 2.0), until(&|x| x.1 == 0)]
}

/// It turns while a thousand things wait. Later it would show nothing: what is wrong by more than 4 pixels comes first
/// all round, so by the time that thousands wait it's there behind the camera too, whatever the order.
#[test]
fn a_sudden_turn_loads_what_is_seen_now() {
    let world = world();
    let mut all = [0; 2];
    for high in [2.0, 30.0, 100.0] {
        let [new, old] = [Sabotage::None, Sabotage::KeepOldOrder].map(|s| frames(&turn(&world, high, 1000, s)));
        println!("  frames to 4 px, to 2 px, and to all in view: {new:?}, in the order of the old view {old:?}");
        assert!(new[0] < old[0] && new[1] < old[1], "{high} m up: the order of the old view must do worse");
        all = [all[0] + new[1], all[1] + old[1]];
    }
    assert!(all[0] * 10 < all[1] * 9, "{all:?} frames to 2 px");
}

/// Whoever turns round wants what is on its way and is in view now before all else. The loaders may have put it last.
#[test]
fn a_sudden_turn_says_what_is_more_urgent_now() {
    let world = world();
    // So slow that a lot is on its way at any time.
    let mut rig = Rig::new(Config::laptop(), Net { bytes_per_s: 6.0e6, ..Net::local() }, &world, 7);
    rig.step = 1.0 / 60.0;
    let at = WorldPos::new(0, 0, [40.0, 30.0, 60.0]);
    let mut unseen = std::collections::HashSet::new();
    for f in 0..900 {
        rig.brain.look([0.0, -0.1, 1.0]);
        rig.frame(at, [0.0; 3], f == 0, &mut |f| f());
        unseen.extend(rig.brain.asks().iter().filter(|a| a.px == 0.0).map(|a| a.ticket));
        assert!(f == 0 || rig.brain.sooner().is_empty(), "nobody turned");
    }
    rig.brain.look([0.0, -0.1, -1.0]);
    rig.frame(at, [0.0; 3], false, &mut |f| f());
    let sooner = rig.brain.sooner();
    println!("{} are more urgent now", sooner.len());
    assert!(!sooner.is_empty() && sooner.iter().all(|s| s.px > 0.0 && unseen.contains(&s.ticket)));
}

/// Turns half round in so many seconds, at rest in a pool that is too small to hold all round. Returns the seconds from
/// the end of the turn until nothing in view is off by more than 3 pixels, and the most things that changed at once in a
/// frame: in the first `new` ones, and after them.
fn half_round(world: &World, secs: f32, new: usize, sabotage: Sabotage) -> (f32, [u32; 2]) {
    let cfg = Config { view_first: true, page_slots: 9_000, page_limit: 7_650, sabotage, ..Config::laptop() };
    let mut rig = Rig::new(cfg, Net { bytes_per_s: 60.0e6, ..Net::local() }, world, 7);
    rig.step = 1.0 / 60.0;
    let (rest, turn) = (1500, ((secs * 60.0) as usize).max(1));
    let (mut pace, mut last, mut jumps) = (check::Pace::default(), 0, [0; 2]);
    for f in 0..rest + turn + 300 {
        let yaw = 0.7 + std::f32::consts::PI * (f.saturating_sub(rest - 1) as f32 / turn as f32).min(1.0);
        rig.brain.look([-yaw.sin(), 0.0, -yaw.cos()]);
        rig.frame(WorldPos::new(0, 0, [270.0, 2.0, 270.0]), [0.0; 3], false, &mut |f| f());
        rig.check().unwrap();
        pace.look(&rig.brain, rig.step as f32);
        // The turn's last frame is the first of the new view.
        if let Some(since) = (f + 2).checked_sub(rest + turn).filter(|&s| s > 0) {
            last = if check::off(&rig.brain, 3.0).0 > 0 { since } else { last };
            let part = &mut jumps[usize::from(since > new)];
            *part = pace.jumps.max(*part);
        }
    }
    (last as f32 / 60.0, jumps)
}

/// What a quick turn shows is there soon. And nothing jumps in front of somebody who has stopped turning.
#[test]
fn after_a_quick_turn_things_hurry_and_none_jumps() {
    let world = world();
    for (secs, new, less) in [(0.0, 4, 0.8), (0.4, 1, 1.0)] {
        let [slow, now] = [Sabotage::TurnSlowly, Sabotage::None].map(|s| half_round(&world, secs, new, s));
        println!("half round in {secs} s: nothing is off after {:.2} s, {:?} jump; as slowly as ever {:.2} s, {:?}", now.0, now.1, slow.0, slow.1);
        assert!(now.0 <= less * slow.0, "{now:?} against {slow:?}");
        assert!(now.1[1] <= 11, "{now:?}");
        assert!(secs > 0.0 || now.1[0] > 11, "what is new in view is there at once: {now:?}");
    }
}

/// What there is at the end of a rest: how much is missing in view, the pixels that the worst of it is off by, and the share
/// of their distances that land and models keep.
#[derive(Clone, Copy, Debug)]
struct Rest {
    missing: u32,
    px: f32,
    keeps: [f32; 2],
}

/// Looks round and back in a pool too small for all round, and then stands still. Returns each rest, and how full the pool
/// ever was.
fn look_round(world: &World, high: f32, slots: u32, fill_gaps: Fill, sabotage: Sabotage) -> (Vec<Rest>, f32) {
    let cfg = Config { view_first: true, page_slots: slots, page_limit: slots / 20 * 17, fill_gaps, sabotage, ..Config::laptop() };
    let mut rig = Rig::new(cfg, Net { bytes_per_s: 60.0e6, ..Net::local() }, world, 7);
    rig.step = 1.0 / 60.0;
    let (mut out, mut full) = (Vec::new(), 0.0f32);
    // A half turn, one back, a quarter, and slow rounds: those leave the most behind.
    for (from, to, turn, rest) in [(0.0, 0.0, 1, 1200), (0.0, 1.0, 30, 480), (1.0, 0.0, 30, 480), (0.0, 0.5, 20, 480), (0.5, 2.5, 480, 480), (0.5, 2.5, 754, 480), (0.5, -1.5, 480, 480)] {
        for f in 1..=turn + rest {
            let yaw = 0.7 + std::f32::consts::PI * (from + (to - from) * (f as f32 / turn as f32).min(1.0));
            rig.brain.look([-yaw.sin(), -0.1, -yaw.cos()]);
            rig.frame(WorldPos::new(0, 0, [270.0, high, 270.0]), [0.0; 3], false, &mut |f| f());
            full = if out.is_empty() { 0.0 } else { full.max(rig.brain.stats.full[0]) };
        }
        rig.check().unwrap();
        let ((missing, px), s) = (check::absent(&rig.brain), &rig.brain.stats);
        out.push(Rest { missing, px, keeps: [s.quality, s.models] });
    }
    (out, full)
}

/// What was let go behind the camera can't say that it is in view again. For somebody who looked round and stood still
/// it stayed away for good.
#[test]
fn nothing_in_view_is_missing_after_looking_round() {
    let world = world();
    let (mut forgotten, mut missing, mut unloaded) = (0, 0, 0);
    for (high, slots) in [(2.0, 3_000), (2.0, 7_000), (30.0, 4_000), (100.0, 3_000), (100.0, 4_000)] {
        let [now, rest, old] = [Fill::InTurns, Fill::AtRest, Fill::Moved].map(|f| look_round(&world, high, slots, f, Sabotage::None));
        let coarse = look_round(&world, high, slots, Fill::InTurns, Sabotage::LoadForGoal);
        for (what, (v, full)) in [("in turns", &now), ("at rest", &rest), ("never", &old), ("in turns, but loads only for the goal", &coarse)] {
            println!("{high} m up, {slots} pages, told {what}: at most {full:.3} full");
            v.iter().for_each(|r| println!("    {} missing, {:.1} px, keeps {:.3} {:.3}", r.missing, r.px, r.keeps[0], r.keeps[1]));
        }
        missing += now.0.iter().map(|r| r.missing).sum::<u32>();
        // In a small pool what comes into view loads for the goal alone. Nothing else may be missing there.
        for (r, c) in rest.0.iter().zip(&coarse.0) {
            assert!(r.missing <= c.missing, "missing at rest: {r:?}, by what is loaded for alone {c:?}");
        }
        forgotten += old.0.iter().map(|r| r.missing).sum::<u32>();
        unloaded += coarse.0.iter().map(|r| r.missing).sum::<u32>();
        for (r, o) in rest.0.iter().zip(&old.0) {
            assert!((0..2).all(|k| r.keeps[k] >= o.keeps[k] - 0.001), "what comes back at rest takes nothing: {r:?}, without {o:?}");
        }
        assert!(rest.1 <= old.1.max(0.97), "{} full", rest.1);
    }
    assert!(forgotten > 50, "only {forgotten} are missing if nobody is told: this wouldn't find the fault");
    assert!(unloaded > 50, "only {unloaded} are missing if less is loaded for than is shown: this wouldn't find the fault");
    assert_eq!(missing, 0, "missing in view at rest");
}

/// The counter of what is missing in view, tried on groups that are taken away on purpose. Also while less is loaded for
/// than is shown: there an earlier one was blind.
#[test]
fn the_counter_finds_each_group_that_is_taken_away() {
    let world = world();
    for (high, slots) in [(2.0, 20_000), (30.0, 20_000), (2.0, 4_000)] {
        let cfg = Config { view_first: true, page_slots: slots, page_limit: slots / 20 * 17, fill_gaps: Fill::InTurns, ..Config::laptop() };
        let mut rig = Rig::new(cfg, Net { bytes_per_s: 60.0e6, ..Net::local() }, &world, 7);
        rig.step = 1.0 / 60.0;
        for _ in 0..1200 {
            rig.brain.look([-0.7, -0.1, -0.7]);
            rig.frame(WorldPos::new(0, 0, [270.0, high, 270.0]), [0.0; 3], false, &mut |f| f());
        }
        for coarser in [false, true] {
            let [took, found] = check::finds_each(&mut rig.brain, 200, coarser);
            println!("{high} m up, {slots} pages, loads for less: {coarser}. Took {took}, found {found}");
            assert!(took > 20 && found == took, "took {took}, found {found}");
        }
        rig.check().unwrap();
    }
}

/// Flies straight on, stands still, and turns round. Returns the pages asked for in flight, the halvings behind the camera
/// in flight and after the rest, and how many pixels what is in view is off by, right after the half turn.
fn straight(world: &World, behind_in_flight: f32) -> (u32, [f32; 2], f32) {
    let cfg = Config { view_first: true, page_slots: 20_000, page_limit: 17_000, behind_in_flight, ..Config::laptop() };
    let mut rig = Rig::new(cfg, Net { bytes_per_s: 60.0e6, ..Net::local() }, world, 7);
    rig.step = 1.0 / 60.0;
    let (mut asked, mut behind) = (0, [0.0; 2]);
    let at = |f: usize| WorldPos::new(0, 0, [270.0, 30.0, -600.0 + f as f32]);
    for f in 0..600 + 1200 + 600 {
        let flies = (600..1800).contains(&f);
        rig.brain.look([0.0, -0.1, 1.0]);
        let v = [0.0, 0.0, if flies { 60.0 } else { 0.0 }];
        rig.frame(at(f.clamp(600, 1800) - 600), v, f == 0, &mut |f| f());
        rig.check().unwrap();
        if flies {
            let pages = |a: &stream::brain::Ask| if a.near { a.first_page.count_ones() } else { a.pages.into() };
            asked += rig.brain.asks().iter().map(pages).sum::<u32>();
            behind[0] = rig.brain.stats.behind;
        }
    }
    behind[1] = rig.brain.stats.behind;
    rig.brain.look([0.0, -0.1, -1.0]);
    rig.frame(at(1200), [0.0; 3], false, &mut |f| f());
    (asked, behind, check::absent(&rig.brain).1)
}

/// A phone loads less in flight when nothing fine is kept behind the camera. Whoever has stood for a while has it all again.
#[test]
fn what_lies_behind_a_flight_is_coarser_until_it_ends() {
    let world = world();
    let (all, less) = (straight(&world, 0.0), straight(&world, 2.0));
    println!("pages, halvings in flight and at rest, pixels after a turn: {less:?}, without {all:?}");
    assert_eq!(all.1, [0.0; 2]);
    assert_eq!(less.1, [2.0, 0.0]);
    assert!(less.0 < all.0, "it must load less");
    assert!(less.2 <= all.2 + 0.5, "after a rest a turn shows the same");
}
