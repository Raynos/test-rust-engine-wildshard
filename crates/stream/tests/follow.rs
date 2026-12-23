//! Detail follows the line. The first picture is there early and gets finer, a slow line costs detail
//! and not time, and the picture is whole at every moment.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::{Camera, Rig, jumpy};
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, MIDDLING, World, Zone};
use stream::{Config, check, follow::FLY_PX};

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];

fn small_world(half: i32) -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -half..=half {
        for x in -half..=half {
            let c = zones.len();
            let kind = if c.is_multiple_of(3) {
                MIDDLING[0]
            } else {
                LIGHT[0]
            };
            zones.push(Zone::exact(
                Kind { near: true, ..kind },
                mix(c as u64),
                COUNTS,
                1 + (c % 5) as u8,
                650,
            ));
            places.push(Placement {
                origin: WorldPos::new(x, z, [0.0; 3]),
                content: c as u32,
            });
        }
    }
    World {
        places,
        zones,
        real: Vec::new(),
    }
}

fn small() -> Config {
    Config {
        page_slots: 12_000,
        page_limit: 11_000,
        tile_slots: 6000,
        tile_limit: 5500,
        nodes: 14_000,
        kid_chunks: 40_000,
        tex_chunks: 12_000,
        ..Config::laptop()
    }
}

const HERE: [f32; 3] = [20.0, 30.0, 20.0];

#[test]
fn the_first_picture_is_there_early_and_gets_finer() {
    let world = small_world(3);
    let net = Net {
        bytes_per_s: 3.0e6,
        latency_s: 0.05,
        jitter_s: 0.01,
        segment: 1,
        ..Net::local()
    };
    let start = |says: bool| {
        let mut rig = Rig::new(small(), net, &world, 1);
        if says {
            rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
        }
        rig.brain.look([1.0, 0.0, 0.0]);
        let (mut fit, mut finest) = (None, f32::MAX);
        for _ in 0..60 * 120 {
            rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], false, &mut |work| {
                work()
            });
            rig.check().unwrap();
            if fit.is_none() && rig.brain.fit_to_fly() {
                fit = Some((rig.host.wire_bytes, rig.brain.wanted_px()));
                assert!(
                    rig.brain.stats.rough > 0.2,
                    "it isn't fine yet: {}",
                    rig.brain.stats.rough
                );
            }
            let want = rig.brain.wanted_px();
            assert!(
                rig.brain.frame < 3 || want <= finest + 1.0e-3,
                "standing still it only gets finer: {finest} to {want}"
            );
            finest = want;
        }
        assert!(
            (finest - 1.7).abs() < 1.0e-3,
            "all of it came in the end: {finest}"
        );
        assert_eq!(
            rig.brain.stats.rough, 0.0,
            "nothing in view is rougher than it should be"
        );
        check::books(&rig.brain).unwrap();
        let (bytes, px) = fit.expect("one can fly");
        (bytes, px, check::by_step(&rig.brain).map(|s| s[1]))
    };
    let (soon, px, with) = start(true);
    let (late, _, without) = start(false);
    println!(
        "fit to fly at {px:.1} px after {:.1} MB, without the rule after {:.1} MB",
        soon / 1e6,
        late / 1e6
    );
    assert!(px > 3.0 && px <= FLY_PX * 1.01, "{px}");
    assert!(soon < late * 0.8);
    assert_eq!(with, without, "the same picture in the end");
}

#[test]
fn a_slow_line_costs_detail_and_a_fast_one_nothing() {
    let world = small_world(3);
    let fly = |bytes_per_s: f64| {
        let net = Net {
            bytes_per_s,
            segment: 1,
            ..Net::local()
        };
        let mut rig = Rig::new(small(), net, &world, 3);
        rig.brain.line_brings(bytes_per_s as f32, 0.01);
        let mut cam = Camera::new(&jumpy(5, 40, 3));
        let mut worst = 0.0f32;
        for f in 0..3000 {
            cam.step(world.surface(&cam.pos));
            rig.frame(cam.pos, cam.vel, cam.jumped, &mut |work| work());
            rig.check()
                .unwrap_or_else(|e| panic!("{bytes_per_s} bytes a second, frame {f}: {e}"));
            if f % 16 == 0 {
                check::books(&rig.brain).unwrap();
            }
            assert!(rig.brain.wanted_px() <= FLY_PX * 1.01);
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
    let net = Net {
        bytes_per_s: 30.0e6,
        latency_s: 0.05,
        jitter_s: 0.01,
        segment: 1,
        ..Net::local()
    };
    let here = WorldPos::new(0, 0, HERE);
    // The one under the camera: without it the picture is never good enough.
    let victim = world
        .places
        .iter()
        .find(|p| p.origin == WorldPos::new(0, 0, [0.0; 3]))
        .unwrap()
        .content;
    let mut rig = Rig::new(small(), net, &world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.06);
    rig.brain.look([1.0, 0.0, 0.0]);
    rig.host.gone = Some((victim, false));
    let mut calm = 0;
    for f in 0..60 * 60 {
        rig.frame(here, [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
        let s = &rig.brain.stats;
        calm = if s.in_flight == s.lost_pages && rig.brain.copies().is_empty() {
            calm + 1
        } else {
            0
        };
        assert!(
            f < 60 * 30 || rig.brain.wanted_px() < 1.701,
            "frame {f}: still {} px",
            rig.brain.wanted_px()
        );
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
        assert!(
            rig.brain.wanted_px() < 1.701,
            "frame {f}: back to {} px",
            rig.brain.wanted_px()
        );
    }
    let s = &rig.brain.stats;
    assert_eq!(
        (s.queued, s.in_flight, s.lost_pages),
        (0, 0, 0),
        "all of it is there"
    );
    assert_eq!(s.rough, 0.0);
    check::books(&rig.brain).unwrap();
}
