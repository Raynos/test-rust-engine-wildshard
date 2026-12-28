//! Copies that grow out of nothing: how fast they do, at any speed of flight, and that a change of speed in the
//! middle of a slide is no jump.
#![cfg(not(debug_assertions))] // two minutes without optimization

use stream::costs::{Clump, Costs, Curves, GroupCost, STEPS};
use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, World, Zone};
use stream::sim::parting::{all_weights, unmarked, weights};
use stream::{Config, Sabotage};

#[test]
fn braking_and_speeding_up_never_make_a_slide_jump() {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -4..=4 {
        for x in -4..=4 {
            zones.push(Zone::new(FOREST, mix(zones.len() as u64), 0.3, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: zones.len() as u32 - 1 });
        }
    }
    let world = World { places, zones, real: Vec::new() };
    let mut rig = Rig::new(Config::laptop(), Net { bytes_per_s: 60.0e6, ..Net::local() }, &world, 7);
    rig.step = 1.0 / 60.0;
    let dt = rig.step as f32;
    let mut at = WorldPos::new(0, 0, [40.0, 20.0, 60.0]);
    rig.brain.look([0.0, -0.1, 1.0]);
    rig.settle(at, 60.0);
    let mut before = weights(&rig.brain);
    // Slides seen at each speed, those that were under way when the speed changed, and the fastest step.
    let (mut seen, mut across, mut fastest, mut was) = ([0u32; 3], 0, [0.0f32; 3], 0.0f32);
    for n in 0..1200 {
        // Changes every 0.35 s, which is shorter than any slide.
        let (k, speed) = [(2, 200.0f32), (0, 0.0), (1, 50.0), (2, -200.0), (0, 0.0), (1, -50.0)][n / 21 % 6];
        at = at.moved([0.0, 0.0, speed * dt]);
        rig.brain.look([0.0, -0.1, 1.0]);
        rig.frame(at, [0.0, 0.0, speed], false, &mut |f| f());
        rig.check().unwrap();
        let now = weights(&rig.brain);
        let long = (100.0 / speed.abs().max(1.0)).clamp(0.4, 2.0);
        for (id, w) in &now {
            let Some(from) = before.get(id).filter(|v| *v != w) else { continue };
            let step = (w - from).abs();
            assert!(step <= dt / long * 1.01, "a step of {step} at {speed} m/s");
            seen[k] += 1;
            across += u32::from(speed != was);
            fastest[k] = fastest[k].max(step * long / dt);
        }
        (before, was) = (now, speed);
    }
    println!("steps at 0, 50 and 200 m/s: {seen:?}, in the frame of a change {across}, fastest {fastest:?} of what is allowed");
    assert!(seen.iter().all(|n| *n > 100) && across > 20, "{seen:?} {across}");
    assert!(fastest.iter().all(|f| *f > 0.9), "{fastest:?}");
}

/// With few seats a kind's nodes often come before the tables that say which copies thin out, and when it has
/// lost its seat and gets another, everything begins again.
#[test]
fn the_mark_comes_with_the_seat() {
    let zones: Vec<_> = (0..9).map(|k| Zone::new(FOREST, mix(k), 0.3, 650)).collect();
    let mut places = Vec::new();
    for z in -4..=4i32 {
        for x in -4..=4i32 {
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: ((x + 4) % 3 + (z + 4) % 3 * 3) as u32 });
        }
    }
    let world = World { places, zones, real: Vec::new() };
    // Its end is farther than anything is seen here: groups whose copies are gone aren't wanted, and it's their mark that counts.
    let clump = Clump { radius: 10.0, count: 9.0, thin_from: 100.0, gone_at: 5000.0, ..Clump::default() };
    let costs = Costs { groups: vec![GroupCost { clumps: 1, ..GroupCost::default() }; 200_000], clumps: vec![clump], curves: Curves::of(&[[[1.0, 90.0]; STEPS]]), ..Costs::default() };
    let truth = vec![costs; 9];
    let net = Net { latency_s: 0.1, ..Net::local() };
    let mut rig = Rig::new(Config { seats: [9, 6, 4, 3, 2], ..Config::laptop() }, net, &world, 7);
    rig.host.costs = truth.clone();
    let mut at = WorldPos::new(-1, -1, [0.0, 20.0, 0.0]);
    let (mut drawn, mut early, mut back) = (0, 0, 0);
    for n in 0..1800 {
        let speed = if n / 450 % 2 == 0 { 300.0 } else { -300.0 };
        at = at.moved([speed / 60.0, 0.0, 0.0]);
        rig.step = 1.0 / 60.0;
        rig.frame(at, [speed, 0.0, 0.0], n == 0, &mut |f| f());
        rig.check().unwrap();
        let [thin, bare, before] = unmarked(&rig.brain, &truth);
        assert_eq!(bare, 0, "of {thin} thinning groups in frame {n}");
        (drawn, early) = (drawn + thin, early + before);
        // Nobody else keeps them, so whoever leaves a seat hands them back whole.
        for (content, costs) in truth.iter().enumerate() {
            let left = rig.brain.take_costs(content as u32, false);
            back += u32::from(left.is_some());
            assert!(left.is_none_or(|c| c == *costs), "of {content} in frame {n}");
        }
    }
    println!("{drawn} drawn, {early} linked before their costs, {} tables came", rig.host.tables_came);
    assert!(drawn > 1000 && early > 100 && rig.host.tables_came > 60 && back > 10, "{back} came back");
    let seated = (0..9).filter(|c| rig.brain.take_costs(*c, true) == Some(truth[0].clone())).count();
    assert!(seated > 0, "and from one that ends all of them come");
}

/// The first picture that has a batch, the last one, and those in which it comes back into view after a turn.
#[test]
fn a_batch_comes_with_nothing_and_leaves_with_nothing() {
    comes_and_leaves(Sabotage::TurnSlowly);
    comes_and_leaves(Sabotage::None);
}

fn comes_and_leaves(sabotage: Sabotage) {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -4..=4 {
        for x in -4..=4 {
            zones.push(Zone::new(FOREST, mix(zones.len() as u64), 0.3, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: zones.len() as u32 - 1 });
        }
    }
    let world = World { places, zones, real: Vec::new() };
    let mut rig = Rig::new(Config { sabotage, ..Config::laptop() }, Net { bytes_per_s: 60.0e6, ..Net::local() }, &world, 7);
    rig.step = 1.0 / 60.0;
    let dt = rig.step as f32;
    let mut at = WorldPos::new(0, 0, [40.0, 20.0, 60.0]);
    rig.brain.look([0.0, -0.1, 1.0]);
    rig.settle(at, 60.0);
    let mut before = all_weights(&rig.brain);
    // How many came in view, left in view, came back into view, and of those in the middle of a slide.
    let (mut came, mut left, mut back, mut halfway) = (0u32, 0u32, 0u32, 0u32);
    let mut all = [[0.0f32; 3]; 3];
    // Long enough that what hurries after a turn is over.
    let every = if sabotage == Sabotage::TurnSlowly { 120 } else { 180 };
    for n in 0..15 * every {
        // Out and home again, and every two or three seconds a turn of half a circle in a third of a second.
        let speed = if n / 300 % 2 == 0 { 100.0f32 } else { -100.0 };
        let part = n % every;
        let turn = (n / every) as f32 + (part as f32 / 20.0).min(1.0);
        let (sin, cos) = (turn * std::f32::consts::PI).sin_cos();
        at = at.moved([0.0, 0.0, speed * dt]);
        rig.brain.look([sin, -0.1, cos]);
        rig.frame(at, [0.0, 0.0, speed], false, &mut |f| f());
        rig.check().unwrap();
        let now = all_weights(&rig.brain);
        // Growing takes at least 0.4 s, at this speed a second.
        let calm = dt * 1.01;
        // Only after the quick turn may what is late hurry: a tenth of a second at least. In the turn itself, and for the
        // first three pictures of what it shows, nobody can tell.
        let most = match part {
            _ if sabotage == Sabotage::TurnSlowly => calm,
            0..=23 => 1.0,
            24..=134 => dt * 10.0 * 1.01,
            _ => calm,
        };
        let mut worst = [0.0f32; 3];
        for (id, &(w, _)) in now.iter().filter(|(_, v)| v.1) {
            match before.get(id) {
                Some(&(_, false)) => {
                    back += u32::from(w > 0.0);
                    halfway += u32::from(w > 0.0 && w < 1.0);
                }
                was => {
                    let was = was.map_or(0.0, |v| v.0);
                    let which = if was == 0.0 { 0 } else if w == 0.0 { 1 } else { 2 };
                    came += u32::from(which == 0 && w > 0.0);
                    left += u32::from(which == 1);
                    worst[which] = worst[which].max((w - was).abs());
                }
            }
        }
        // What isn't even linked any more must have been out of the picture, or gone. In a turn nobody can say.
        if part > 20 {
            for (_, &(w, _)) in before.iter().filter(|(id, v)| v.1 && !now.contains_key(id)) {
                worst[1] = worst[1].max(w);
            }
        }
        assert!(worst.iter().all(|w| *w <= most), "frame {n}: first, last and between {worst:?}, allowed {most}");
        for (all, now) in all.iter_mut().zip(worst) {
            let part = usize::from(part > 23) + usize::from(part > 134);
            all[part] = all[part].max(now);
        }
        before = now;
    }
    println!("{sabotage:?}: came {came}, left {left}, back in view {back}, of those {halfway} halfway; most at the first, the last and between, each in the turn, soon after and later: {all:?}");
    assert!(came > 100 && left > 20 && back > 500, "{came} {left} {back}");
}
