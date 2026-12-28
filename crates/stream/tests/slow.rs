//! A slow flight on a slow processor, out of thin woods into dense ones: more is needed than there is, and a sweep takes long.
#![cfg(not(debug_assertions))] // half a minute without optimization

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, Kind, World, Zone};
use stream::{Config, Sabotage};

const STEP: f64 = 1.0 / 60.0;
/// So many times slower than a laptop's fast core.
const SLOW: f32 = 24.0;

fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for c in 0..25u32 {
        // From the middle on eastwards it is six times as dense.
        let tris = if c % 5 < 2 { FOREST.tris } else { FOREST.tris.map(|n| n * 6) };
        zones.push(Zone::new(Kind { near: true, tris, ..FOREST }, mix(c.into()), 0.3, 650));
        places.push(Placement { origin: WorldPos::new(c as i32 % 5 - 2, c as i32 / 5 - 2, [0.0; 3]), content: c });
    }
    World { places, zones, real: Vec::new() }
}

/// One picture, on the slow processor.
fn draw(rig: &mut Rig, at: WorldPos, vel: [f32; 3]) {
    rig.frame(at, vel, false, &mut |work| work());
    let [cuts, wants, looks, counts, _] = rig.brain.stats.work.map(|n| n as f32);
    let ns = cuts * 50.0 + wants * 150.0 + looks * 45.0 + counts * 40.0 + rig.brain.changed().len() as f32 * 110.0;
    rig.brain.took(ns * SLOW);
}

/// Flies out of the thin woods towards the dense ones and into them, at 12 m/s.
fn fly(rig: &mut Rig, seconds: f64, mut each: impl FnMut(f64, &Rig)) {
    let from = WorldPos::new(-1, 0, [40.0, 10.0, 20.0]);
    rig.step = STEP;
    rig.brain.look([1.0, 0.0, 0.0]);
    rig.settle(from, 40.0);
    for f in 1..=(seconds / STEP) as u32 {
        let t = f64::from(f) * STEP;
        draw(rig, from.moved([12.0 * t as f32, 0.0, 0.0]), [12.0, 0.0, 0.0]);
        each(t, rig);
    }
    rig.check().unwrap();
}

/// What a flight was like: how many times the room was needed at most, the longest time over it without a step down, in seconds,
/// and how often the goal went down and up.
#[derive(Debug)]
struct Seen {
    most: f32,
    longest: f64,
    falls: u32,
    rises: u32,
}

fn seen(world: &World, limit: u32, sabotage: Sabotage) -> Seen {
    let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let cfg = Config {
        page_slots: limit * 100 / 92,
        page_limit: limit,
        nodes: 400_000,
        back_px_per_s: 0.8,
        view_first: true,
        sabotage,
        ..Config::laptop()
    };
    let (mut seen, mut over, mut was) = (Seen { most: 0.0, longest: 0.0, falls: 0, rises: 0 }, 0.0, 1.0);
    fly(&mut Rig::new(cfg, net, world, 1), 40.0, |_, r| {
        let s = &r.brain.stats;
        let full = s.pages_needed as f32 / limit as f32;
        over = if full > 1.0 && s.quality <= s.goal && s.goal >= was { over + STEP } else { 0.0 };
        (seen.most, seen.longest) = (seen.most.max(full), seen.longest.max(over));
        seen.falls += u32::from(s.goal < was);
        seen.rises += u32::from(s.goal > was);
        was = s.goal;
    });
    seen
}

#[test]
fn detail_falls_as_soon_as_the_pools_ask_for_too_much() {
    let world = world();
    for limit in [15_000, 16_500, 18_000] {
        let [old, new] = [Sabotage::WaitForSweep, Sabotage::None].map(|s| seen(&world, limit, s));
        println!("SLOW {limit}: {new:?}, and if it waits for the sweep {old:?}");
        assert!(old.longest > 5.0, "the sweep was quick enough, so this shows nothing: {old:?}");
        assert!(new.longest < 2.0 && new.most < 1.04 && new.rises == 0, "{new:?}");
    }
}

/// Flies into the dense woods at 60 m/s and stops there. Returns how much of its detail whoever stands there loses although all fits,
/// in halvings, and how much in all.
fn lost_at_rest(world: &World, limit: u32, sabotage: Sabotage) -> [f32; 2] {
    let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let cfg = Config {
        page_slots: limit * 100 / 92,
        page_limit: limit,
        nodes: 400_000,
        back_px_per_s: 0.8,
        view_first: true,
        sabotage,
        ..Config::laptop()
    };
    let mut rig = Rig::new(cfg, net, world, 1);
    let from = WorldPos::new(-1, 0, [40.0, 10.0, 20.0]);
    rig.step = STEP;
    rig.brain.look([1.0, 0.0, 0.0]);
    rig.settle(from, 40.0);
    let (mut lost, mut was) = ([0.0f32; 2], 0.0);
    for f in 1..=(28.0 / STEP) as u32 {
        let t = (f64::from(f) * STEP) as f32;
        draw(&mut rig, from.moved([60.0 * t.min(8.0), 0.0, 0.0]), [if t < 8.0 { 60.0 } else { 0.0 }, 0.0, 0.0]);
        let s = &rig.brain.stats;
        let down = -(s.quality * s.models).log2();
        // The step in which it stops may still end.
        if t > 8.05 && down > was {
            lost[1] += down - was;
            lost[0] += if s.pages_needed <= limit { down - was } else { 0.0 };
        }
        was = down;
    }
    rig.check().unwrap();
    lost
}

#[test]
fn whoever_has_stopped_keeps_the_detail_that_fits() {
    let world = world();
    let mut before = 0.0;
    for limit in [15_000, 16_500, 18_000, 21_000] {
        let [old, new] = [Sabotage::WaitForSweep, Sabotage::None].map(|s| lost_at_rest(&world, limit, s));
        println!("SLOW {limit}: lost at rest, where it fits and in all: {new:?}, and if it waits for the sweep {old:?}");
        // In the smallest pools some of it still goes although all fits, but no more than before.
        assert!(new[0] <= old[0] + 0.01, "{limit}: {new:?} and before {old:?}");
        before += old[0];
    }
    assert!(before > 0.3, "nobody lost anything before, so this shows nothing");
}

/// Flies at 60 m/s out of the dense woods into the thin ones, on that processor. Returns for how many seconds detail stayed low
/// although a quarter of the room was free.
fn low_for(world: &World, sabotage: Sabotage) -> f64 {
    let limit = 15_000;
    let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let cfg = Config { page_slots: limit * 100 / 92, page_limit: limit, nodes: 400_000, back_px_per_s: 0.8, view_first: true, sabotage, ..Config::laptop() };
    let mut rig = Rig::new(cfg, net, world, 1);
    let from = WorldPos::new(1, 0, [0.0, 10.0, 20.0]);
    rig.step = STEP;
    rig.brain.look([-1.0, 0.0, 0.0]);
    rig.settle(from, 40.0);
    assert!(rig.brain.stats.quality < 0.9, "the dense woods fit, so this shows nothing");
    let mut low = 0.0;
    for f in 1..=(20.0 / STEP) as u32 {
        let t = (f64::from(f) * STEP) as f32;
        draw(&mut rig, from.moved([-60.0 * t, 0.0, 0.0]), [-60.0, 0.0, 0.0]);
        let s = &rig.brain.stats;
        low += if s.quality < 0.9 && s.pages_needed < limit * 3 / 4 { STEP } else { 0.0 };
    }
    rig.check().unwrap();
    low
}

#[test]
fn detail_comes_back_in_flight_on_a_slow_processor_too() {
    let world = world();
    let [old, new] = [Sabotage::SweepAsItComes, Sabotage::None].map(|s| low_for(&world, s));
    println!("SLOW low although there is room: {new:.1} s, and if a sweep gets only what is left {old:.1} s");
    assert!(new < old * 0.6, "{new:.1} s instead of {old:.1} s");
}
