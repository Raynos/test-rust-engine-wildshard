//! Whoever turns round and then stands still gets the detail back that was there before, and then nothing changes any more.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, MIDDLING, World, Zone};
use stream::{Config, check};

/// Hundreds of pages: from far too few to all that is needed.
const LIMITS: [u32; 8] = [26, 28, 30, 32, 34, 36, 38, 42];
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

/// A visit that begins, in a world that needs about as much as `limit` pages.
fn visit(world: &World, limit: u32) -> Rig<'_> {
    let cfg = Config { page_slots: 2 * limit, page_limit: limit, tile_slots: 6000, tile_limit: 5500, back_px_per_s: 0.8, view_first: true, ..Config::laptop() };
    let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(cfg, net, world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
    rig
}

/// Somebody who stands in one place.
fn stand(world: &World, limit: u32) -> Rig<'_> {
    let mut rig = visit(world, limit);
    for f in 0..120 * 20 {
        look(&mut rig, 0.0, f == 0);
    }
    rig
}

/// One frame, and the detail of land and models in it.
fn look(rig: &mut Rig, yaw: f32, jump: bool) -> [f32; 2] {
    rig.brain.look([yaw.cos(), 0.0, yaw.sin()]);
    rig.frame(WorldPos::new(0, 0, [20.0, 30.0, 20.0]), [0.0; 3], jump, &mut |work| work());
    [rig.brain.stats.quality, rig.brain.stats.models]
}

/// Four times round in 8 s.
fn turn_round(rig: &mut Rig) {
    for f in 0..120 * 8 {
        look(rig, f as f32 / 120.0 * std::f32::consts::PI, false);
    }
}

/// On arrival the pool may fill to 94 %. A turn needs room for a moment, so detail goes, and it used to come back only
/// where all of it fits under 84 %: whoever had turned round once kept the coarser picture for good.
#[test]
fn detail_comes_back_after_a_turn() {
    let world = world();
    let (mut lost, mut coarse, mut restless, mut all) = (0, Vec::new(), Vec::new(), 0);
    for limit in LIMITS.map(|k| 100 * k) {
        let mut rig = stand(&world, limit);
        let (had, full) = (look(&mut rig, 0.0, false), rig.brain.stats.full[0]);
        if full > 0.95 {
            // It arrived fuller than anything may get later.
            continue;
        }
        turn_round(&mut rig);
        let down = look(&mut rig, 0.0, false);
        let mut now = down;
        for _ in 0..120 * 3 {
            now = look(&mut rig, 0.0, false);
        }
        let (after, filled) = (now, rig.brain.stats.full[0]);
        let mut changes = 0;
        for f in 0..120 * 30 {
            let next = look(&mut rig, 0.0, false);
            // The last pages may take a moment longer.
            changes += u32::from(next != now && f > 120 * 2);
            now = next;
        }
        if std::env::var_os("TRACE").is_some() {
            println!("{limit}: had {had:.3?} at {full:.3}, after the turns {down:.3?}, 3 s later {after:.3?}, then {now:.3?} at {:.3}, {changes} changes", rig.brain.stats.full[0]);
        }
        all += 1;
        lost += u32::from((0..2).any(|k| down[k] < 0.98 * had[k]));
        // A pool that arrived fuller than 90 % gets as much back as fits under that. No room is left lying idle.
        if (0..2).any(|k| after[k] < 0.98 * had[k]) && filled < 0.89 {
            coarse.push((limit, had, after));
        }
        if changes > 0 {
            restless.push((limit, changes));
        }
        rig.check().unwrap();
        check::books(&rig.brain).unwrap();
    }
    println!("{lost} of {all} pools gave detail up while it turned; not back within 3 s though there is room: {coarse:.3?}; restless: {restless:?}");
    assert!(4 * lost >= all, "only {lost} of {all} pools gave anything up: the test says nothing");
    assert!(coarse.is_empty(), "it stays coarser than before: {coarse:.3?}");
    assert!(restless.is_empty(), "it never rests: {restless:?}");
}

/// What a look aside needs may push detail down once. If every rest took it back, it would come and go with each look.
#[test]
fn detail_does_not_come_and_go_with_every_look_aside() {
    let world = world();
    let (mut worst, mut fell) = ((0, 0, 0.0), 0);
    for limit in LIMITS.map(|k| 100 * k) {
        for degrees in [10.0f32, 20.0, 45.0] {
            let mut rig = stand(&world, limit);
            turn_round(&mut rig);
            let mut was = look(&mut rig, 0.0, false);
            for _ in 0..120 * 6 {
                was = look(&mut rig, 0.0, false);
            }
            // How often it goes the other way, up or down.
            let (mut turns, mut way) = (0, 0.0f32);
            for k in 0..10 {
                let side = if k % 2 == 0 { 1.0 } else { -1.0 };
                for f in 1..=360 {
                    let part = (f as f32 / 40.0).min(1.0) - ((f as f32 - 120.0) / 40.0).clamp(0.0, 1.0);
                    let now = look(&mut rig, side * degrees.to_radians() * part, false);
                    let by = now[0] + now[1] - was[0] - was[1];
                    if by.abs() > 1.0e-4 {
                        turns += u32::from(by * way <= 0.0);
                        way = by;
                    }
                    was = now;
                }
            }
            if std::env::var_os("TRACE").is_some() {
                println!("{limit} {degrees}: {turns} times, {was:.3?} at the end");
            }
            fell += u32::from(turns > 0);
            if turns > worst.0 {
                worst = (turns, limit, degrees);
            }
        }
    }
    println!("detail moved in {fell} of {} series of ten looks, and at most {} times: {worst:?}", 3 * LIMITS.len(), worst.0);
    assert!(fell > 0, "nothing ever moved: the test says nothing");
    assert!(worst.0 <= 3, "it comes and goes: {worst:?}");
}

/// What stood there in a long rest fitted, so all of it comes back, also where the pool was fuller then than new detail may
/// make it: after rounds, and after a rest that looked another way.
#[test]
fn all_that_a_long_rest_had_comes_back() {
    let world = world();
    let (mut lost, mut coarse, mut all) = (0, Vec::new(), 0);
    for limit in LIMITS.map(|k| 100 * k) {
        let mut rig = stand(&world, limit);
        let (had, full) = (look(&mut rig, 0.0, false), rig.brain.stats.full[0]);
        turn_round(&mut rig);
        let down = look(&mut rig, 0.0, false);
        for _ in 0..120 * 13 {
            look(&mut rig, 0.0, false);
        }
        for f in 0..120 * 8 {
            look(&mut rig, f as f32 / 960.0 * 4.0, false);
        }
        for _ in 0..120 * 3 {
            look(&mut rig, 4.0, false);
        }
        let mut now = [0.0; 2];
        for _ in 0..120 * 10 {
            now = look(&mut rig, 0.0, false);
        }
        if std::env::var_os("TRACE").is_some() {
            println!("{limit}: had {had:.3?} at {full:.3}, after the rounds {down:.3?}, in the end {now:.3?} at {:.3}", rig.brain.stats.full[0]);
        }
        // No rest is fuller than its mark, so all of it counts.
        if full <= 0.97 {
            all += 1;
            lost += u32::from((0..2).any(|k| down[k] < 0.98 * had[k]));
            if (0..2).any(|k| now[k] < 0.98 * had[k]) {
                coarse.push((limit, had, now));
            }
        }
        rig.check().unwrap();
        check::books(&rig.brain).unwrap();
    }
    println!("{lost} of {all} pools had less after the turns; still less in the end: {coarse:.3?}");
    assert!(lost > 0, "nothing was lost: the test says nothing");
    assert!(coarse.is_empty(), "not all of it came back: {coarse:.3?}");
}

/// How somebody gets to a place.
type Way<'a> = &'a dyn Fn(&mut Rig);

/// One place, one way to look, seven ways to get there: the detail at rest is the same, whether somebody jumped there, turned
/// round quickly or slowly, flew in, let the key go in full flight, was put there from close by within one picture, or came
/// on foot from a rest close by. Otherwise chance decides what one sees.
#[test]
fn the_same_rest_whatever_the_way() {
    let world = world();
    let at = |x: f32| WorldPos::new(0, 0, [20.0, 30.0, 20.0]).moved([x, 0.0, 0.0]);
    let mut apart = Vec::new();
    for limit in LIMITS.map(|k| 100 * k) {
        // From so many metres off at so many metres a second, with the eyes ahead. The last 5 m take a second.
        let come = |rig: &mut Rig, metres: f32, speed: f32| {
            for f in 0..120 * 20 {
                rig.brain.look([1.0, 0.0, 0.0]);
                rig.frame(at(-metres), [0.0; 3], f == 0, &mut |work| work());
            }
            let (mut left, mut now) = (metres, speed);
            while left > 0.01 {
                now = now.min((left * 2.0).max(0.2));
                left = (left - now / 120.0).max(0.0);
                rig.brain.look([1.0, 0.0, 0.0]);
                rig.frame(at(-left), [now, 0.0, 0.0], false, &mut |work| work());
            }
        };
        // The page's camera eases out within 0.08 s once the key is let go.
        let let_go = |rig: &mut Rig| {
            for f in 0..120 * 20 {
                rig.brain.look([1.0, 0.0, 0.0]);
                rig.frame(at(-600.0), [0.0; 3], f == 0, &mut |work| work());
            }
            let (mut left, mut now) = (600.0f32, 100.0f32);
            while now > 0.02 {
                now *= if left > 8.0 { 1.0 } else { (-1.0f32 / 120.0 / 0.08).exp() };
                left -= now / 120.0;
                rig.brain.look([1.0, 0.0, 0.0]);
                rig.frame(at(-left), [now, 0.0, 0.0], false, &mut |work| work());
            }
        };
        let step = |rig: &mut Rig| {
            for f in 0..120 * 20 {
                rig.brain.look([1.0, 0.0, 0.0]);
                rig.frame(at(-14.0), [0.0; 3], f == 0, &mut |work| work());
            }
            rig.brain.look([1.0, 0.0, 0.0]);
            rig.frame(at(0.0), [14.0 * 120.0, 0.0, 0.0], false, &mut |work| work());
        };
        let ways: [(&str, Way<'_>); 7] = [
            ("jump", &|_| {}),
            ("quick rounds", &|rig| turn_round(rig)),
            ("slow round", &|rig| (0..120 * 16).for_each(|f| { look(rig, f as f32 / 960.0 * std::f32::consts::PI, false); })),
            ("flight", &|rig| come(rig, 600.0, 100.0)),
            ("on foot", &|rig| come(rig, 40.0, 5.0)),
            ("let go", &let_go),
            ("one step", &step),
        ];
        let ends = ways.map(|(name, way)| {
            // Whoever comes from elsewhere has not stood here before.
            let far = matches!(name, "flight" | "on foot" | "let go" | "one step");
            let mut rig = if far { visit(&world, limit) } else { stand(&world, limit) };
            way(&mut rig);
            for _ in 0..120 * 15 {
                look(&mut rig, 0.0, false);
            }
            check::books(&rig.brain).unwrap();
            (name, look(&mut rig, 0.0, false), rig.brain.stats.full[0])
        });
        let spread = |k: usize| ends.iter().map(|e| e.1[k]).fold(0.0, f32::max) - ends.iter().map(|e| e.1[k]).fold(1.0, f32::min);
        if std::env::var_os("TRACE").is_some() {
            println!("{limit}: land {:.3} models {:.3} apart: {ends:.3?}", spread(0), spread(1));
        }
        if spread(0).max(spread(1)) > 0.02 {
            apart.push((limit, spread(0), spread(1)));
        }
    }
    assert!(apart.is_empty(), "the way there decides what is seen, by land and models: {apart:.3?}");
}
