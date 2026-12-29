//! After a jump into a place that is too large for the pools, detail begins low and only grows.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, World, Zone};
use stream::{Config, Fill, Sabotage, check};

const COUNTS: [u32; 10] = [3000, 1200, 2400, 700, 1000, 300, 400, 80, 30, 1];
const FEW: [u32; 10] = [40, 20, 30, 10, 20, 8, 10, 4, 6, 1];
const FROM: WorldPos = WorldPos { cell: [-1, 0], m: [20.0, 5.0, 20.0] };
const TO: WorldPos = WorldPos { cell: [0, 0], m: [20.0, 5.0, 20.0] };

/// One zone with a great deal in it, and small ones round it.
fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -1..=1 {
        for x in -1..=1 {
            let c = zones.len();
            let counts = if [x, z] == TO.cell { COUNTS } else { FEW };
            zones.push(Zone::exact(Kind { near: true, ..LIGHT[0] }, mix(c as u64), counts, 1, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: c as u32 });
        }
    }
    World { places, zones, real: Vec::new() }
}
/// The middle one of the nine.
const LARGE: u32 = 4;

/// As the page sets it up.
fn config(pages: u32, sabotage: Sabotage) -> Config {
    Config {
        page_slots: pages,
        page_limit: pages / 100 * 85,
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
    }
}

/// How an arrival went: the detail in every frame, the seconds until rest, and what was asked for.
struct Arrived {
    detail: Vec<f32>,
    rest: f64,
    asked: f64,
    /// When there was a floor, when one could go on, and by how many pixels the coarsest thing near by was wrong then.
    floor: f64,
    free: f64,
    px: f32,
    had: f32,
    fly: f32,
    /// How much of the fullest pool is needed at the end.
    filled: f32,
}

impl Arrived {
    /// How much of the best detail so far was left at the worst moment.
    fn fell(&self) -> f32 {
        self.detail.iter().fold((0.0f32, 1.0f32), |(best, fell), &d| (best.max(d), fell.min(d / best.max(d)))).1
    }
    fn end(&self) -> f32 {
        *self.detail.last().expect("frames")
    }
}

fn arrive(rig: &mut Rig, at: WorldPos, jump: bool) -> Arrived {
    arrive_and(rig, at, jump, false, 1.0)
}

/// `walks`: as soon as one is let go one walks off and looks round, for ten seconds. `slow`: so many times slower than a
/// laptop's fast core is the processor.
fn arrive_and(rig: &mut Rig, mut at: WorldPos, jump: bool, walks: bool, slow: f32) -> Arrived {
    let (began, wire) = (rig.now, rig.host.wire_bytes);
    let mut out = Arrived { detail: Vec::new(), rest: 0.0, asked: 0.0, floor: f64::NAN, free: f64::NAN, px: 0.0, had: 0.0, fly: 0.0, filled: 0.0 };
    for f in 0..40 * 60 {
        let since = (rig.now - began - out.free) as f32;
        let goes = walks && since > 0.0 && since < 10.0;
        let (sin, cos) = if goes { (since * 0.6).sin_cos() } else { (0.0, 1.0) };
        let vel = if goes { [1.5, 0.0, 0.0] } else { [0.0; 3] };
        at.m[0] += vel[0] * rig.step as f32;
        rig.brain.look([cos, 0.0, sin]);
        rig.frame(at, vel, jump && f == 0, &mut |work| work());
        if slow > 1.0 {
            rig.brain.took(rig.brain.reckons_ns() * slow);
        }
        if f % 8 == 0 {
            rig.check().unwrap();
        }
        if out.floor.is_nan() && f > 0 && rig.brain.stands_on_something() {
            out.floor = rig.now - began;
        }
        if out.free.is_nan() && f > 3 && rig.brain.stands_near(30.0) {
            out.fly = rig.brain.fly_px();
            (out.free, out.px, out.had) = (rig.now - began, rig.brain.coarsest_near(30.0), rig.brain.stats.quality);
        }
        let s = &rig.brain.stats;
        if out.detail.last().is_some_and(|&d| (d - s.quality).abs() > 0.002) || s.queued + s.in_flight > 0 {
            out.rest = rig.now - began;
        }
        out.detail.push(s.quality);
    }
    check::books(&rig.brain).unwrap();
    out.asked = rig.host.wire_bytes - wire;
    // Textures have a rule of their own.
    out.filled = rig.brain.stats.full[..6].iter().enumerate().filter(|(i, _)| *i != 1).fold(0.0, |most, (_, &f)| most.max(f));
    out
}

fn rig(world: &World, pages: u32, sabotage: Sabotage) -> Rig<'_> {
    let net = Net { bytes_per_s: 12.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(config(pages, sabotage), net, world, 1);
    rig.step = 1.0 / 60.0;
    rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
    rig
}

fn say(what: &str, a: &Arrived) {
    let some: Vec<String> = a.detail.iter().step_by(30).take(40).map(|d| format!("{d:.2}")).collect();
    println!("{what}: floor after {:.2} s, free after {:.2} s with {:.0} px (a flight may begin with {:.0}), rest after {:.1} s at {:.3} with {:.3} of the room, fell to {:.2}, {:.1} MB: {}", a.floor, a.free, a.px, a.fly, a.rest, a.end(), a.filled, a.fell(), a.asked / 1.0e6, some.join(" "));
}

/// First by a jump from a small zone, and then again, when it is known how much fits there. And as the very first place.
#[test]
fn in_a_place_that_is_too_large_detail_only_grows() {
    let world = world();
    for pages in [3400, 3000, 2600] {
        let run = |sabotage: Sabotage| {
            let mut r = rig(&world, pages, sabotage);
            r.brain.is_too_large(LARGE, true);
            arrive(&mut r, FROM, true);
            let first = arrive(&mut r, TO, true);
            arrive(&mut r, FROM, true);
            let again = arrive(&mut r, TO, true);
            let mut r = rig(&world, pages, sabotage);
            r.brain.is_too_large(LARGE, true);
            [first, again, arrive(&mut r, TO, false)]
        };
        let (now, full) = (run(Sabotage::None), run(Sabotage::BeginAtFull));
        for ((what, n), f) in ["first", "again", "at the start"].iter().zip(&now).zip(&full) {
            say(&format!("{pages} pages, {what}"), n);
            say("  begun at full", f);
        }
        let rest = |of: &[Arrived]| of.iter().map(|a| a.rest).sum::<f64>();
        assert!(rest(&now) < rest(&full), "{pages} pages: at rest after {} s, all three, and {} s from full detail", rest(&now), rest(&full));
        assert!(full[0].fell() < 0.8, "the test must be about a place that is too large: {}", full[0].fell());
        for (n, f) in now.iter().zip(&full) {
            assert!(n.fell() > 0.99, "{pages} pages: it fell to {}", n.fell());
            assert!(n.free <= n.floor + 2.1, "{pages} pages: free after {} s, the floor came after {} s", n.free, n.floor);
            // Before that nobody goes on among lumps that are about to go.
            let good = n.px <= n.fly * 1.03 || n.free >= n.floor + 1.9 || n.had > n.end() * 0.8;
            assert!(good, "{pages} pages: free after {} s, {} px off and with {} of the detail", n.free, n.px, n.had);
            // Where a good part of it does fit after all, growing takes a moment longer than falling.
            assert!(n.rest < f.rest + 1.0, "{pages} pages: rest after {} s, and {} s from full detail", n.rest, f.rest);
            // Growing ends when the pools are nearly full. Falling ends as soon as they just do, so its end may be finer by that bit.
            assert!(n.end() > f.end() * 0.9 || n.filled > 0.95, "{pages} pages: rests at {} with {} of the room, and at {} from full detail", n.end(), n.filled, f.end());
        }
    }
}

/// What held on one visit is known on the next, in another brain: nearly all the detail is there from the first picture on, and it
/// neither falls nor grows for long. A picture of twice the rows needs twice as much there, and knows that too.
#[test]
fn what_held_on_the_last_visit_is_there_at_once() {
    let world = world();
    for pages in [3400, 3000] {
        let mut r = rig(&world, pages, Sabotage::None);
        r.brain.is_too_large(LARGE, true);
        assert!(!r.brain.has_rested_anew());
        let first = arrive(&mut r, TO, false);
        assert!(r.brain.has_rested_anew(), "{pages} pages: nobody has moved yet, and who closes the page now never will");
        assert!(!r.brain.has_rested_anew(), "it is said once");
        let known: Vec<_> = r.brain.known_rests().filter(|k| k.0 == LARGE).map(|k| k.1).collect();
        assert_eq!(known.len(), 1);
        let mut r = rig(&world, pages, Sabotage::None);
        r.brain.is_too_large(LARGE, true);
        known.iter().for_each(|k| r.brain.knows_rest(LARGE, k));
        let again = arrive(&mut r, TO, false);
        say(&format!("{pages} pages, first visit"), &first);
        say("  next visit", &again);
        assert!(again.fell() > 0.99, "{pages} pages: it fell to {}", again.fell());
        assert!(again.detail[0] > first.end() * 0.75, "{pages} pages: begins at {}, and {} held", again.detail[0], first.end());
        assert!(again.detail[0] > first.detail[0] * 1.5, "{pages} pages: begins at {}, and at {} before", again.detail[0], first.detail[0]);
        assert!(again.end() > first.end() * 0.9 && again.rest < first.rest, "{pages} pages: rests at {} after {} s", again.end(), again.rest);

        let mut fine = rig(&world, pages, Sabotage::None);
        fine.brain.is_too_large(LARGE, true);
        fine.brain.set_picture(config(pages, Sabotage::None).rows * 2.0, 1.5);
        known.iter().for_each(|k| fine.brain.knows_rest(LARGE, k));
        let down = fine.brain.known_rests().map(|k| k.1.down).collect::<Vec<_>>();
        assert!((down[0] - known[0].down).abs() < 1e-3, "the same in every picture: {down:?} and {}", known[0].down);
    }
}

/// Whoever walks off and looks once all round as soon as they may: other views need more, but there is no fall from full detail.
#[test]
fn who_walks_off_meanwhile_sees_no_great_fall() {
    let world = world();
    for pages in [3400, 3000] {
        let run = |sabotage: Sabotage| {
            let mut r = rig(&world, pages, sabotage);
            r.brain.is_too_large(LARGE, true);
            arrive(&mut r, FROM, true);
            arrive_and(&mut r, TO, true, true, 1.0)
        };
        let (n, f) = (run(Sabotage::None), run(Sabotage::BeginAtFull));
        say(&format!("{pages} pages, walks off"), &n);
        say("  begun at full", &f);
        assert!(n.fell() > 0.45 && n.fell() > f.fell() * 3.0, "{pages} pages: it fell to {}, and to {} from full detail", n.fell(), f.fell());
        assert!(n.end() > f.end() * 0.9, "{pages} pages: ends at {}, and at {} from full detail", n.end(), f.end());
    }
}

/// On a busy processor a sweep of all sizes takes many seconds. There detail has to grow as well, only later.
#[test]
fn on_a_busy_processor_it_grows_too() {
    let world = world();
    for pages in [3400, 3000] {
        let run = |sabotage: Sabotage, slow: f32| {
            let mut r = rig(&world, pages, sabotage);
            r.brain.is_too_large(LARGE, true);
            arrive_and(&mut r, FROM, true, false, slow);
            arrive_and(&mut r, TO, true, false, slow)
        };
        let (n, f, quick) = (run(Sabotage::None, 40.0), run(Sabotage::BeginAtFull, 40.0), run(Sabotage::None, 1.0));
        say(&format!("{pages} pages, 40 times slower"), &n);
        say("  begun at full", &f);
        assert!(n.fell() > 0.99, "{pages} pages: it fell to {}", n.fell());
        assert!(n.end() > quick.end() * 0.75, "{pages} pages: ends at {}, and at {} on a quick one", n.end(), quick.end());
    }
}

/// Where all fits nothing changes, not even which byte comes when.
#[test]
fn where_all_fits_it_is_as_it_was() {
    let world = world();
    let run = |sabotage: Sabotage| {
        let mut r = rig(&world, 40_000, sabotage);
        [FROM, TO, FROM, TO].map(|at| arrive(&mut r, at, true))
    };
    for (n, f) in run(Sabotage::None).iter().zip(&run(Sabotage::BeginAtFull)) {
        println!("rest after {:.2} and {:.2} s, {:.3} and {:.3} MB", n.rest, f.rest, n.asked / 1.0e6, f.asked / 1.0e6);
        assert_eq!(n.detail, f.detail);
        assert!((n.rest - f.rest).abs() < 0.05 && (n.asked - f.asked).abs() < 0.001 * f.asked.max(1.0));
        assert_eq!(n.end(), 1.0);
    }
}
