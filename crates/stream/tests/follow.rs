//! Detail follows the line. The first picture is there early and gets finer, a slow line costs detail
//! and not time, and the picture is whole at every moment.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::{PITCH, WorldPos};
use stream::sim::flight::{Camera, Rig, jumpy};
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, MIDDLING, SKY, World, Zone};
use stream::{Config, check, follow::SLOW_PX};

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];

fn small_world(half: i32) -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -half..=half {
        for x in -half..=half {
            let c = zones.len();
            let kind = if c.is_multiple_of(3) { MIDDLING[0] } else { LIGHT[0] };
            zones.push(Zone::exact(Kind { near: true, ..kind }, mix(c as u64), COUNTS, 1 + (c % 5) as u8, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: c as u32 });
        }
    }
    World { places, zones, real: Vec::new() }
}

fn small() -> Config {
    Config { page_slots: 12_000, page_limit: 11_000, tile_slots: 6000, tile_limit: 5500, nodes: 14_000, kid_chunks: 40_000, tex_chunks: 12_000, ..Config::laptop() }
}

const HERE: [f32; 3] = [20.0, 30.0, 20.0];

#[test]
fn the_first_picture_is_there_early_and_gets_finer() {
    let world = small_world(3);
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let start = |says: bool| {
        let mut rig = Rig::new(small(), net, &world, 1);
        if says {
            rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
        }
        rig.brain.look([1.0, 0.0, 0.0]);
        let (mut fit, mut finest) = (None, f32::MAX);
        for _ in 0..60 * 120 {
            rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
            rig.check().unwrap();
            if fit.is_none() && rig.brain.fit_to_fly() {
                fit = Some((rig.host.wire_bytes, rig.brain.wanted_px()));
                assert!(rig.brain.stats.rough > 0.2, "it isn't fine yet: {}", rig.brain.stats.rough);
            }
            let want = rig.brain.wanted_px();
            assert!(rig.brain.frame < 3 || want <= finest + 1.0e-3, "standing still it only gets finer: {finest} to {want}");
            finest = want;
        }
        assert!((finest - 1.7).abs() < 1.0e-3, "all of it came in the end: {finest}");
        assert_eq!(rig.brain.stats.rough, 0.0, "nothing in view is rougher than it should be");
        check::books(&rig.brain).unwrap();
        let (bytes, px) = fit.expect("one can fly");
        (bytes, [px, rig.brain.fly_px()], check::by_step(&rig.brain).map(|s| s[1]))
    };
    let (soon, [px, most], with) = start(true);
    let (late, _, without) = start(false);
    println!("fit to fly at {px:.1} px after {:.1} MB, without the rule after {:.1} MB", soon / 1e6, late / 1e6);
    assert!(px > 3.0 && px <= most * 1.01, "{px} of {most}");
    assert!(soon < late * 0.8);
    assert_eq!(with, without, "the same picture in the end");
}

#[test]
fn a_slow_line_costs_detail_and_a_fast_one_nothing() {
    let world = small_world(3);
    let fly = |bytes_per_s: f64| {
        let net = Net { bytes_per_s, segment: 1, ..Net::local() };
        let mut rig = Rig::new(small(), net, &world, 3);
        rig.brain.line_brings(bytes_per_s as f32, 0.01);
        let mut cam = Camera::new(&jumpy(5, 40, 3));
        let mut worst = 0.0f32;
        for f in 0..3000 {
            cam.step(world.surface(&cam.pos));
            rig.frame(cam.pos, cam.vel, cam.jumped, &mut |work| work());
            rig.check().unwrap_or_else(|e| panic!("{bytes_per_s} bytes a second, frame {f}: {e}"));
            if f % 16 == 0 {
                check::books(&rig.brain).unwrap();
            }
            assert!(rig.brain.wanted_px() <= SLOW_PX * 1.01);
            worst = worst.max(rig.brain.wanted_px());
        }
        worst
    };
    let (slow, fast) = (fly(0.5e6), fly(400.0e6));
    println!("wanted at most {slow:.1} px on the slow line, {fast:.1} on the fast one");
    assert!(slow > 5.0 && fast < 1.8);
}

/// A zone's file goes from the server, or this visit can't have it for another reason. All others get as fine
/// as they would, and the world gets calm. If it comes after all, it is taken in without a step back.
#[test]
fn a_lost_zone_holds_up_no_other() {
    let world = small_world(3);
    let net = Net { bytes_per_s: 30.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let here = WorldPos::new(0, 0, HERE);
    // The one under the camera: without it the picture is never good enough.
    let victim = world.places.iter().find(|p| p.origin == WorldPos::new(0, 0, [0.0; 3])).unwrap().content;
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    rig.host.gone = Some((victim, false));
    let mut calm = 0;
    for f in 0..60 * 60 {
        rig.frame(here, [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
        let s = &rig.brain.stats;
        calm = if s.in_flight == s.lost_pages && rig.brain.copies().is_empty() { calm + 1 } else { 0 };
        assert!(f < 60 * 30 || rig.brain.wanted_px() < 1.701, "frame {f}: still {} px", rig.brain.wanted_px());
    }
    assert!(rig.brain.stats.queued > 0, "it is still wanted");
    assert!(calm > 60 * 20, "calm for only {calm} frames");
    let asked = rig.brain.stats.asked;
    for _ in 0..60 * 16 {
        rig.frame(here, [0.0; 3], false, &mut |work| work());
    }
    let (again, waits) = (rig.brain.stats.asked - asked, rig.brain.stats.queued);
    println!("{again} questions in 16 s for the {waits} that are lost");
    assert!((1..=waits * 3).contains(&again));

    rig.host.gone = None;
    for f in 0..60 * 30 {
        rig.frame(here, [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
        assert!(rig.brain.wanted_px() < 1.701, "frame {f}: back to {} px", rig.brain.wanted_px());
    }
    let s = &rig.brain.stats;
    assert_eq!((s.queued, s.in_flight, s.lost_pages), (0, 0, 0), "all of it is there");
    assert_eq!(s.rough, 0.0);
    check::books(&rig.brain).unwrap();
}

/// What the first picture shows large opens first, and nothing gets finer until it is there. A neighbour behind the
/// camera or a small one far off can wait.
#[test]
fn a_flight_begins_with_the_closed_zones_that_the_picture_shows() {
    let world = small_world(1);
    let mut rig = Rig::new(small(), Net::local(), &world, 1);
    let kind = |x: i32, z: i32| ((z + 1) * 3 + x + 1) as u32;
    (0..9).filter(|&k| k != kind(0, 0)).for_each(|k| rig.brain.shut(k));
    rig.brain.look([1.0, 0.0, 0.0]);
    rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
    let mut errors = [40.0; 9];
    // To the right in front, so not quite as near as the one straight ahead, but worse.
    errors[kind(1, 1) as usize] = 90.0;
    assert_eq!(rig.brain.closed_in_view(0.075, &errors)[..2], [kind(1, 1), kind(1, 0)]);
    let seen = rig.brain.closed_in_view(0.0, &errors);
    assert!((-1..=1).all(|z| !seen.contains(&kind(-1, z))), "behind the camera: {seen:?}");
    errors[kind(1, 0) as usize] = 4.0;
    assert_eq!(rig.brain.closed_in_view(0.075, &errors)[0], kind(1, 1));
    assert!(!rig.brain.closed_in_view(0.075, &errors).contains(&kind(1, 0)), "its far shape will do");
}

#[test]
fn nothing_gets_finer_while_zones_are_awaited() {
    let world = small_world(1);
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    let wants = |rig: &mut Rig, waits: bool| {
        rig.brain.wait_for_zones(waits);
        for _ in 0..30 * 120 {
            rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
        }
        (rig.brain.wanted_px(), rig.host.wire_bytes)
    };
    let (coarse, few) = wants(&mut rig, true);
    assert!(coarse > rig.brain.fly_px() * 0.7, "{coarse}");
    assert!(rig.brain.fit_to_fly(), "what one needs to fly comes all the same");
    let (fine, all) = wants(&mut rig, false);
    assert!(fine < 1.8 && all > few * 2.0, "{fine} px, {few} bytes and then {all}");
}

/// What may be wrong at take-off goes by the height of the picture: a phone has more pixels on each millimetre.
#[test]
fn a_flight_begins_as_sharp_on_every_screen() {
    let world = small_world(1);
    let mut rig = Rig::new(small(), Net::local(), &world, 1);
    let mut most = |rows: f32| {
        rig.brain.set_picture(rows, 1.5);
        rig.brain.fly_px()
    };
    let (screen, phone, tiny) = (most(1117.0), most(2142.0), most(100.0));
    assert!((6.5..7.0).contains(&screen), "{screen}");
    assert!(phone > 1.8 * screen && phone <= SLOW_PX, "{phone}");
    assert_eq!(most(4320.0), SLOW_PX);
    assert_eq!(tiny, small().limit_px);
    // The line is known before the canvas, and slow.
    let mut rig = Rig::new(small(), Net::local(), &world, 1);
    rig.brain.line_brings(1.0e6, 0.06);
    rig.brain.set_picture(1117.0, 1.5);
    for _ in 0..2 {
        rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
    }
    let (wanted, most) = (rig.brain.wanted_px(), rig.brain.fly_px());
    assert!(wanted <= most * 1.01, "{wanted} of {most}");
}

#[test]
fn a_flight_begins_with_fewer_bytes_when_nothing_else_is_asked_for() {
    let world = small_world(3);
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let bytes = |only: bool| {
        let mut rig = Rig::new(small(), net, &world, 1);
        rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
        rig.brain.look([1.0, 0.0, 0.0]);
        let mut fit = None;
        for _ in 0..60 * 120 {
            rig.brain.only_to_fly(only && fit.is_none());
            rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
            rig.check().unwrap();
            if fit.is_none() && rig.brain.fit_to_fly() {
                fit = Some(rig.host.wire_bytes);
            }
        }
        assert!(rig.brain.wanted_px() < 1.8, "all else comes after it");
        assert_eq!(rig.brain.stats.rough, 0.0);
        fit.expect("one can fly")
    };
    let (few, usual) = (bytes(true), bytes(false));
    assert!(few < usual, "{few} bytes, and without it {usual}");
}

/// Whoever comes to a zone should find its sky there, and not wait for it. But before one can fly nobody pays for a
/// sky that is out of sight.
#[test]
fn skies_are_there_two_zones_ahead_once_the_picture_is_good() {
    let mut world = small_world(3);
    for z in &mut world.zones {
        z.kind.sky = true;
    }
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    // By how many cells away: zones that have their coarse clouds, or their sharp ones.
    let skies = |rig: &Rig, which: usize| {
        let mut n = [0; 4];
        for (i, p) in world.places.iter().enumerate() {
            let there = rig.brain.tile_block(i as u32, SKY[which].block).is_some();
            n[p.origin.cell[0].abs().max(p.origin.cell[1].abs()) as usize] += u32::from(there);
        }
        n
    };
    let mut fit = None;
    for _ in 0..60 * 120 {
        rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
        if fit.is_none() && rig.brain.fit_to_fly() {
            fit = Some(skies(&rig, 0));
        }
    }
    assert_eq!(fit.expect("one can fly")[2..], [0, 0], "none of these before one can fly");
    assert_eq!(skies(&rig, 0), [1, 8, 16, 0]);
    // Those within 300 m of here, which is 20 m from the middle of the zone.
    assert_eq!(skies(&rig, 1), [1, 3, 0, 0], "a sharp sky is large, and nobody sees it from two zones away");
}

/// In flight the picture is never as good as when one stands, and the line never idle. The sharp sky of the zone ahead
/// has to come all the same, and nothing of the other zones'.
#[test]
fn in_flight_the_sharp_sky_of_the_zone_ahead_is_there_at_its_border() {
    let mut world = small_world(3);
    for z in &mut world.zones {
        z.kind.sky = true;
    }
    let net = Net { bytes_per_s: 1.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    let sharp = |rig: &Rig, cell: [i32; 2]| {
        let i = world.places.iter().position(|p| p.origin.cell == cell).unwrap();
        rig.brain.tile_block(i as u32, SKY[1].block).is_some()
    };
    let (speed, mut far) = (100.0, 0.0);
    let mut late = Vec::new();
    for x in 0..2 {
        // To 31 m before the border: there one sky begins to go over into the next.
        while far < PITCH * (x as f32 + 0.5) - HERE[0] - 31.0 {
            far += speed / 120.0;
            rig.frame(WorldPos::new(0, 0, HERE).moved([far, 0.0, 0.0]), [speed, 0.0, 0.0], false, &mut |work| work());
            rig.check().unwrap();
        }
        if !sharp(&rig, [x + 1, 0]) {
            late.push(x + 1);
        }
        assert!(!sharp(&rig, [x + 1, 2]) && !sharp(&rig, [x + 1, -2]), "nobody flies there");
    }
    assert!(late.is_empty(), "too late for zones {late:?}");
}

#[test]
fn what_stands_against_the_sky_is_finer_when_a_flight_begins() {
    let world = small_world(3);
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let bytes = |times: f32| {
        let mut rig = Rig::new(small(), net, &world, 1);
        rig.brain.sky_counts(times);
        rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
        rig.brain.look([1.0, 0.0, 0.0]);
        let mut fit = None;
        for _ in 0..60 * 120 {
            if fit.is_some() {
                rig.brain.sky_counts(1.0);
            }
            rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
            rig.check().unwrap();
            if fit.is_none() && rig.brain.fit_to_fly() {
                fit = Some(rig.host.wire_bytes);
            }
        }
        assert!(rig.brain.wanted_px() < 1.8, "all else comes after it");
        assert_eq!(rig.brain.stats.rough, 0.0);
        fit.expect("one can fly")
    };
    let (usual, more) = (bytes(1.0), bytes(2.0));
    assert!(more > usual, "{more} bytes, and without it {usual}");
}

#[test]
fn mist_only_lifts_once_one_flies_and_is_gone_in_the_end() {
    let world = small_world(3);
    let net = Net { bytes_per_s: 3.0e6, latency_s: 0.05, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.mist_over(0.005, vec![5.0; 64]);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    let bytes = |b: &stream::Brain| -> Vec<u8> {
        let table = b.mist().map_or([[0; 4]; 16], |m| m.2);
        table.iter().flatten().flat_map(|w| w.to_le_bytes()).collect()
    };
    let (mut flies, mut before) = (false, Vec::new());
    for _ in 0..60 * 60 {
        rig.brain.flies(flies);
        rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
        let now = bytes(&rig.brain);
        if flies {
            assert!(now.iter().zip(&before).all(|(n, b)| n <= b && b - n <= 4), "it lifts slowly and never comes back");
        }
        before = now;
        if !flies && rig.brain.fit_to_fly() {
            flies = true;
            assert!(before.contains(&255), "some of it isn't ready yet");
        }
    }
    assert!(flies && rig.brain.mist().is_none());
}
