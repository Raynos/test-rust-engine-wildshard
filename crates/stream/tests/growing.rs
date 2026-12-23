//! Copies that grow out of nothing: how fast they do, at any speed of flight, and that a change of speed in the
//! middle of a slide is no jump.
#![cfg(not(debug_assertions))] // two minutes without optimization

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, World, Zone};
use stream::sim::parting::{all_weights, weights};
use stream::Config;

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

/// The first picture that has a batch, the last one, and those in which it comes back into view after a turn.
#[test]
fn a_batch_comes_with_nothing_and_leaves_with_nothing() {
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
    let mut before = all_weights(&rig.brain);
    // How many came in view, left in view, came back into view, and of those in the middle of a slide.
    let (mut came, mut left, mut back, mut halfway) = (0u32, 0u32, 0u32, 0u32);
    let mut worst = [0.0f32; 3];
    for n in 0..1800 {
        // Out and home again, and every two seconds a turn of half a circle in a third of a second.
        let speed = if n / 300 % 2 == 0 { 100.0f32 } else { -100.0 };
        let turn = (n / 120) as f32 + ((n % 120) as f32 / 20.0).min(1.0);
        let (sin, cos) = (turn * std::f32::consts::PI).sin_cos();
        at = at.moved([0.0, 0.0, speed * dt]);
        rig.brain.look([sin, -0.1, cos]);
        rig.frame(at, [0.0, 0.0, speed], false, &mut |f| f());
        rig.check().unwrap();
        let now = all_weights(&rig.brain);
        // Growing takes at least 0.4 s, at this speed a second.
        let most = dt * 1.01;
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
        if n % 120 > 20 {
            for (_, &(w, _)) in before.iter().filter(|(id, v)| v.1 && !now.contains_key(id)) {
                worst[1] = worst[1].max(w);
            }
        }
        assert!(worst.iter().all(|w| *w <= most), "frame {n}: first, last and between {worst:?}, allowed {most}");
        before = now;
    }
    println!("came {came}, left {left}, back in view {back}, of those {halfway} halfway; most at the first, the last and between: {worst:?}");
    assert!(came > 100 && left > 20 && back > 500, "{came} {left} {back}");
}
