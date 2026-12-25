//! Somebody who stands still sees nothing change, so nothing may go on working behind it: groups that leave to make
//! room and come back into it, for ever.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, MIDDLING, World, Zone};
use stream::{Config, Sabotage, check};

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];

fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for c in 0..25u32 {
        let kind = if c.is_multiple_of(3) { MIDDLING[0] } else { LIGHT[0] };
        zones.push(Zone::exact(Kind { near: true, ..kind }, mix(c.into()), COUNTS, 1 + (c % 5) as u8, 650));
        places.push(Placement { origin: WorldPos::new(c as i32 % 5 - 2, c as i32 / 5 - 2, [0.0; 3]), content: c });
    }
    World { places, zones, real: Vec::new() }
}

/// The pool gets a little too full for what is shown, or much too full. Over 97 % nothing is loaded any more that a
/// coarser picture wouldn't need, but up to 98 % nobody who stands still gets that picture. What leaves for it makes
/// room, and that room mustn't bring back what has just left.
#[test]
fn whoever_stands_still_lets_it_rest() {
    let world = world();
    let (mut all, mut there, mut restless) = (0, 0, Vec::new());
    for (view_first, to) in [(false, 0.975), (true, 0.975), (false, 1.0), (true, 1.0)] {
        for limit in (0..8).map(|k| 1500 + 300 * k) {
            let cfg = Config {
                page_slots: 2 * limit,
                page_limit: limit,
                tile_slots: 6000,
                tile_limit: 5500,
                back_px_per_s: 0.8,
                view_first,
                ..Config::laptop()
            };
            let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
            let mut rig = Rig::new(cfg, net, &world, 1);
            rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
            let (mut was, way) = (None, std::cell::Cell::new(1.0));
            let mut frame = |rig: &mut Rig| {
                rig.brain.look([way.get(), 0.0, 0.0]);
                rig.frame(WorldPos::new(0, 0, [20.0, 30.0, 20.0]), [0.0; 3], false, &mut |work| work());
                let s = &rig.brain.stats;
                let now = (s.goal, s.behind, s.margin);
                was.replace(now).is_some_and(|w| w != now)
            };
            for _ in 0..120 * 25 {
                frame(&mut rig);
            }
            // It first loads less far ahead, and that makes room. So the pool shrinks until nothing is left to give
            // but detail.
            let mut tight = 0;
            for f in 0..120 * 40 {
                frame(&mut rig);
                let full = rig.brain.stats.full[0];
                tight = if (full - to).abs() < 0.005 { tight + 1 } else { 0 };
                if tight > 60 {
                    break;
                }
                if f % 60 == 0 && full < to - 0.005 {
                    rig.brain.cfg.page_limit = (rig.brain.cfg.page_limit as f32 * full / to) as u32;
                }
            }
            // Detail may still go down to where it fits. After that nothing changes any more.
            let (mut changes, mut fullest) = (0, 0.0f32);
            // Then it looks the other way, and that has to come to rest as well.
            for look in [1.0, -1.0] {
                way.set(look);
                for f in 0..120 * 30 {
                    let changed = frame(&mut rig);
                    changes += u32::from(changed && f >= 120 * 10);
                    fullest = fullest.max(rig.brain.stats.full[0]);
                }
            }
            let s = &rig.brain.stats;
            all += 1;
            there += u32::from(fullest >= 0.97);
            if std::env::var_os("TRACE").is_some() {
                println!("{view_first} {to} {limit}: tight {tight}, most {fullest:.3}, goal {:.3}, shown {:.3}, full {:.3}, margin {:.2}, {changes} changes", s.goal, s.quality, s.full[0], s.margin);
            }
            if changes > 0 {
                restless.push((view_first, to, limit, changes, s.full[0], s.quality));
            }
            rig.check().unwrap();
            check::books(&rig.brain).unwrap();
        }
    }
    println!("{there} of {all} pools were at least 97 % full; restless: {} {restless:?}", restless.len());
    assert!(4 * there >= 3 * all, "only {there} of {all} pools were ever 97 % full: the test says nothing");
    assert!(restless.is_empty(), "it never rests: {restless:?}");
}

/// The same where the textures don't fit, not even the least sharp ones. What is behind the camera goes, because the pages
/// don't fit either, and then more seems to fit than does: nobody knows yet what hangs on it. That may be tried once,
/// and not over and over.
#[test]
fn too_few_tiles_keep_nobody_busy() {
    let world = world();
    let (mut all, mut both, mut busy) = (0, 0, Vec::new());
    // In the first two it never stopped loading.
    let cases = [(3940, 1.0f32), (4125, 2.1)].into_iter().chain((0..16).map(|k| (3900 + 60 * k, [0.0, 1.0, 2.1, 4.0][k as usize % 4])));
    for (limit, yaw) in cases {
        let cfg = Config {
            page_slots: 2 * limit,
            page_limit: limit,
            tile_slots: 6000,
            tile_limit: 60,
            back_px_per_s: 0.8,
            view_first: true,
            sabotage: Sabotage::MissingLooksCheap,
            ..Config::laptop()
        };
        let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
        let mut rig = Rig::new(cfg, net, &world, 1);
        rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
        let (mut asks, mut changes, mut woken, mut was, mut let_go) = (0, 0, 0, None, 0.0f32);
        for f in 0..120 * 60 {
            rig.brain.look([yaw.cos(), 0.0, yaw.sin()]);
            rig.frame(WorldPos::new(0, 0, [20.0, 30.0, 20.0]), [0.0; 3], f == 0, &mut |work| work());
            let s = &rig.brain.stats;
            let now = (s.goal, s.behind, s.margin);
            if f >= 120 * 30 {
                asks += rig.brain.asks().len();
                changes += u32::from(was.is_some_and(|w| w != now));
                woken += u32::from(s.want_left > 64);
                let_go = let_go.max(s.behind);
            }
            was = Some(now);
        }
        let s = &rig.brain.stats;
        all += 1;
        both += u32::from(let_go > 0.0 && s.full[1] > 1.0);
        if std::env::var_os("TRACE").is_some() {
            println!("{limit} {yaw}: pages {:.3}, tiles {:.3}, let go {let_go:.2}, land {:.2}; {asks} asks, {changes} changes, all looked at again in {woken} frames in the last 30 of 60 s", s.full[0], s.full[1], s.quality);
        }
        if asks > 0 || changes > 0 || woken > 0 {
            busy.push((limit, yaw, asks, changes, woken));
        }
    }
    println!("{both} of {all} had too few tiles and let things go behind the camera; busy: {}", busy.len());
    assert!(4 * both >= all, "only {both} of {all} had both: the test says nothing");
    assert!(busy.is_empty(), "limit, yaw, asks, changes and frames with more than 64 to look at in 30 s of rest: {busy:?}");
}

/// Where even the least sharp textures find no room, many of them wait for as long as somebody stands there. The arrival
/// ends all the same, and what counts the rest says 0: a page waits for that before it calls the picture sharp.
#[test]
fn an_arrival_ends_though_textures_find_no_room() {
    let world = world();
    let (mut all, mut many, mut faults) = (0, 0, Vec::new());
    for (k, slots) in [40u32, 80, 120, 160, 240, 320].into_iter().enumerate() {
        for yaw in [0.0f32, 1.0, 2.1, 4.0] {
            let cfg = Config { page_slots: 9000, page_limit: 8000 - 700 * k as u32, tile_slots: slots, tile_limit: slots * 19 / 20, back_px_per_s: 0.8, view_first: true, ..Config::laptop() };
            let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
            let mut rig = Rig::new(cfg, net, &world, 1);
            rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
            // When it last loaded something, when it had arrived, when nothing was left to do, and what came after that.
            let (mut last, mut arrived, mut done, mut later, mut sharp) = (0.0f32, None, None, 0, 1.0);
            for f in 0..120 * 40 {
                let t = f as f32 / 120.0;
                rig.brain.look([yaw.cos(), 0.0, yaw.sin()]);
                rig.frame(WorldPos::new(0, 0, [20.0, 30.0, 20.0]), [0.0; 3], f == 0, &mut |work| work());
                if !rig.brain.asks().is_empty() {
                    last = t;
                }
                if rig.brain.is_settled() {
                    arrived.get_or_insert(t);
                } else {
                    sharp = rig.brain.stats.sharp;
                }
                if rig.brain.stats.unsettled() > 0 {
                    done = None;
                } else {
                    done.get_or_insert(t);
                }
                later += u32::from(t > 30.0 && !rig.brain.asks().is_empty());
            }
            check::books(&rig.brain).unwrap();
            let s = &rig.brain.stats;
            all += 1;
            many += u32::from(s.queued >= 32);
            if std::env::var_os("TRACE").is_some() {
                println!("{slots} slots, {yaw}: {} in the queue, {} without room, sharp {sharp:.3} on arrival and {:.3} in the end; last load {last:.1} s, arrived {arrived:?}, nothing left {done:?}, {later} loads after 30 s", s.queued, s.no_room, s.sharp);
            }
            if arrived.is_none_or(|t| t > last + 5.0) || done.is_none_or(|t| t > last + 5.0) || later > 0 {
                faults.push((slots, yaw, s.queued, last, arrived, done, later));
            }
        }
    }
    println!("{many} of {all} had 32 or more in the queue at the end; faults: {}", faults.len());
    assert!(4 * many >= all, "only {many} of {all} had so many: the test says nothing");
    assert!(faults.is_empty(), "slots, yaw, queue, last load, arrived, nothing left, later loads: {faults:?}");
}
