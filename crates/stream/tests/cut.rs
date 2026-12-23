//! The picture must be whole after every single frame, whatever goes wrong. And each rule is
//! switched off once, to prove the checks would notice.

use stream::layout::{Rng, mix};
use stream::meta::{Placement, WorldSource, ZoneInfo};
use stream::pos::WorldPos;
use stream::sim::flight::{Camera, Flight, Rig, Stop, jumpy};
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, MIDDLING, World, Zone};
use stream::{Brain, Config, Sabotage, Stall, check};

/// Step counts chosen so groups have up to seven coarser ones, unlike the tidy real mix.
const AWKWARD: [[u32; 10]; 3] = [
    [400, 60, 300, 50, 200, 40, 100, 20, 30, 1],
    [97, 89, 83, 13, 71, 11, 7, 31, 5, 1],
    [640, 320, 160, 80, 40, 20, 10, 5, 2, 1],
];

fn small_world(half: i32) -> World {
    let mut zones = Vec::new();
    let mut places = Vec::new();
    for z in -half..=half {
        for x in -half..=half {
            let c = zones.len();
            let kind = if c % 3 == 0 { MIDDLING[0] } else { LIGHT[0] };
            zones.push(Zone::exact(
                Kind { near: true, ..kind },
                mix(c as u64),
                AWKWARD[c % 3],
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
        kid_chunks: 30_000,
        tex_chunks: 12_000,
        ..Config::laptop()
    }
}

fn rough() -> Net {
    Net {
        latency_s: 0.02,
        jitter_s: 0.6,
        lost: 0.03,
        broken: 0.05,
        ..Net::local()
    }
}

/// Flies, checking after every frame. Returns the first fault and the frame it was seen.
fn fly(rig: &mut Rig, flight: &Flight, most: u32) -> Result<(), String> {
    let mut cam = Camera::new(flight);
    for f in 0..most {
        cam.step(rig.world.surface(&cam.pos));
        rig.frame(cam.pos, cam.vel, false, &mut |work| work());
        rig.check().map_err(|e| format!("frame {f}: {e}"))?;
        if f % 16 == 0 {
            check::books(&rig.brain).map_err(|e| format!("frame {f}, books: {e}"))?;
        }
        if cam.done {
            break;
        }
    }
    Ok(())
}

#[test]
fn whole_through_jumps_losses_and_damage() {
    let world = small_world(4);
    for seed in 0..3 {
        let mut rig = Rig::new(
            Config {
                timeout_s: 1.0,
                ..small()
            },
            rough(),
            &world,
            seed,
        );
        fly(&mut rig, &jumpy(seed, 60, 4), 4000).unwrap_or_else(|e| panic!("seed {seed}: {e}"));
        let s = rig.brain.stats;
        assert!(
            s.retries > 20 && s.timeouts > 5 && s.cancelled > 20,
            "the rough parts were flown: {s:?}"
        );
        assert!(s.late_pages > 100);
        assert!(
            rig.host
                .gpu
                .near
                .iter()
                .any(|&n| n != stream::brain::NO_SLOT),
            "near pages came too"
        );
    }
}

/// A group may be wanted through one coarser group while another one it needs is out of reach. Then
/// it waits, on the way in and on the way out, and the picture stays coarser there but whole.
#[test]
fn whole_when_a_coarser_group_is_out_of_reach() {
    let mut world = small_world(3);
    world.zones.iter_mut().for_each(|z| z.kind.crooked = true);
    let mut waited = 0;
    let mut drawn = 0;
    for seed in 0..3 {
        let mut rig = Rig::new(small(), rough(), &world, seed);
        let flight = jumpy(seed + 70, 60, 3);
        let mut cam = Camera::new(&flight);
        for f in 0..3000 {
            cam.step(world.surface(&cam.pos));
            rig.frame(cam.pos, cam.vel, false, &mut |work| work());
            rig.check().unwrap_or_else(|e| panic!("frame {f}: {e}"));
            if f % 16 == 0 {
                check::books(&rig.brain).unwrap_or_else(|e| panic!("frame {f}, books: {e}"));
            }
            waited = waited.max(check::without_parents(&rig.brain));
            drawn = drawn.max(rig.brain.stats.entries);
        }
    }
    println!("at most {waited} groups waited for a coarser one out of reach, with {drawn} drawn");
    assert!(
        waited > 20 && drawn > 500,
        "{waited} waited and {drawn} were drawn: the test must try it"
    );
}

#[test]
fn whole_when_reversing_in_the_middle_of_a_slide() {
    let world = small_world(2);
    let mut rng = Rng(8);
    let mut at = [0.0, 40.0, 0.0];
    let stops = (0..400)
        .map(|_| {
            // Hops of a few metres to a few hundred, there and back.
            let far = f64::from(10f32.powf(rng.unit() * 2.2));
            at = [0, 1, 2].map(|k| {
                if k == 1 {
                    f64::from(5.0 + rng.unit() * 500.0)
                } else {
                    at[k] * 0.5 + far * f64::from(rng.unit() * 2.0 - 1.0)
                }
            });
            Stop {
                at,
                cap: 1.0e9,
                jump: false,
            }
        })
        .collect();
    let mut rig = Rig::new(
        small(),
        Net {
            jitter_s: 0.3,
            ..Net::local()
        },
        &world,
        1,
    );
    fly(
        &mut rig,
        &Flight {
            name: "to and fro",
            stops,
            laps: 1,
        },
        5000,
    )
    .unwrap();
}

#[test]
fn a_pool_far_too_small_gets_coarser_and_recovers() {
    let world = small_world(4);
    let cfg = Config {
        page_slots: 700,
        page_limit: 600,
        nodes: 2000,
        tile_slots: 200,
        tile_limit: 170,
        kid_chunks: 1500,
        tex_chunks: 900,
        ..Config::laptop()
    };
    let mut rig = Rig::new(cfg, Net::local(), &world, 1);
    let stops = [
        [0.0, 3000.0, 0.0],
        [0.0, 20.0, 0.0],
        [1500.0, 20.0, 0.0],
        [1500.0, 30_000.0, 0.0],
    ];
    let stops = stops
        .map(|at| Stop {
            at,
            cap: 1.0e9,
            jump: false,
        })
        .to_vec();
    fly(
        &mut rig,
        &Flight {
            name: "squeeze",
            stops,
            laps: 1,
        },
        6000,
    )
    .unwrap();
    assert!(rig.brain.stats.quality_min < 0.8, "{:?}", rig.brain.stats);
    let top = WorldPos::from_metres([1500.0, 30_000.0, 0.0]);
    rig.settle(top, 60.0);
    // At a few per cent a second of flight.
    let there_and_back = (0..14)
        .map(|i| Stop {
            at: [f64::from(i % 2) * 3000.0, 30_000.0, 0.0],
            cap: 200.0,
            jump: false,
        })
        .collect();
    fly(
        &mut rig,
        &Flight {
            name: "high up",
            stops: there_and_back,
            laps: 1,
        },
        60_000,
    )
    .unwrap();
    assert_eq!(rig.brain.stats.quality, 1.0, "quality comes back");
    rig.check().unwrap();
}

/// The setting that fits is worked out, not felt for: nobody should watch it creep.
#[test]
fn quality_finds_its_level_at_once_and_stays() {
    let world = small_world(8);
    // Room for about a quarter of what is in view.
    let mut free = Rig::new(
        Config {
            page_slots: 40_000,
            page_limit: 39_000,
            nodes: 60_000,
            ..Config::laptop()
        },
        Net::local(),
        &world,
        1,
    );
    let near = WorldPos::new(0, 0, [20.0, 40.0, 20.0]);
    free.settle(near, 60.0);
    let tris = free.brain.stats.view_tris;
    assert_eq!(free.brain.stats.quality, 1.0);
    let mut rig = Rig::new(
        Config {
            view_tris: tris * 0.25,
            ..free.brain.cfg
        },
        Net::local(),
        &world,
        1,
    );
    let high = WorldPos::new(-6, 6, [0.0, 9000.0, 0.0]);
    for (name, at) in [
        ("cold start", near),
        ("into the sky", high),
        ("back down", near),
    ] {
        let mut q = Vec::new();
        for i in 0..1200 {
            rig.frame(at, [0.0; 3], i == 0, &mut |work| work());
            rig.check().unwrap();
            q.push(rig.brain.stats.quality);
        }
        let end = q[1199];
        let settled = q
            .iter()
            .rposition(|v| (v / end - 1.0).abs() > 0.1)
            .map_or(0, |i| i + 1);
        let ups = q.windows(2).filter(|w| w[1] > w[0] * 1.05).count();
        let downs = q.windows(2).filter(|w| w[1] < w[0] * 0.95).count();
        println!(
            "{name}: {end:.3} after {settled} frames, {ups} up, {downs} down, full {:.2?}",
            rig.brain.stats.full
        );
        assert!(settled < 240, "{name}: {settled} frames to find {end}");
        assert!(ups == 0 || downs == 0, "{name}: swings");
        assert!(rig.brain.stats.full[6] <= 1.03, "{name}: too much is drawn");
        assert!(
            end == 1.0 || rig.brain.stats.full[6] > 0.8,
            "{name}: far too little is drawn"
        );
    }
}

/// A smaller canvas needs less. Detail slides there, and ends where a page that began with that
/// size would be.
#[test]
fn detail_follows_the_canvas() {
    let world = small_world(4);
    let at = WorldPos::new(0, 0, [20.0, 40.0, 20.0]);
    let fresh = |rows: f32| {
        let mut rig = Rig::new(small(), Net::local(), &world, 1);
        rig.brain.set_picture(rows, 1.5);
        rig.settle(at, 60.0);
        assert_eq!(rig.brain.cfg.rows, rows, "at once, before the first frame");
        rig
    };
    let needs = |rig: &Rig| [rig.brain.stats.pages_needed, rig.brain.stats.tiles_needed];
    let small = needs(&fresh(1117.0));
    let mut rig = fresh(1964.0);
    let large = needs(&rig);
    println!("pages and tiles: {large:?} at 1964 rows, {small:?} at 1117");
    assert!(small[0] * 10 < large[0] * 8);
    for (rows, end) in [(1117.0, small), (1964.0, large)] {
        rig.brain.set_picture(rows, 1.5);
        rig.brain.forget_history();
        let mut frames = 0;
        while rig.brain.cfg.rows != rows {
            let was = rig.brain.cfg.rows;
            rig.frame(at, [0.0; 3], false, &mut |work| work());
            rig.check().unwrap();
            check::books(&rig.brain).unwrap();
            assert!(
                (rig.brain.cfg.rows / was - 1.0).abs() < 0.02,
                "a step from {was} to {}",
                rig.brain.cfg.rows
            );
            frames += 1;
            assert!(frames < 6000, "never gets there");
        }
        let seconds = f64::from(frames) * rig.step;
        assert!((12.0..25.0).contains(&seconds), "{seconds} s");
        rig.settle(at, 60.0);
        rig.check().unwrap();
        // What is there already is kept a little longer than it would be fetched.
        for (has, fresh) in needs(&rig).into_iter().zip(end) {
            assert!(
                (fresh..=fresh + fresh / 10).contains(&has),
                "{rows} rows: {:?}, and {end:?} from the start",
                needs(&rig)
            );
        }
        assert_eq!(
            [rig.brain.stats.late_pages, rig.brain.stats.late_after],
            [0, 0]
        );
        assert_eq!(
            rig.brain.stats.quality_min, 1.0,
            "that is not the last resort"
        );
    }
}

/// What is drawn never changes by more than a few per cent in a second, and not at all while the
/// camera stands, however much the world before it asks for.
#[test]
fn quality_slides_and_never_steps() {
    let world = small_world(8);
    let cfg = Config {
        page_slots: 40_000,
        page_limit: 39_000,
        nodes: 60_000,
        ..Config::laptop()
    };
    let mut free = Rig::new(cfg, Net::local(), &world, 1);
    let high = [-9000.0, 6000.0, 0.0];
    free.settle(WorldPos::from_metres([0.0, 300.0, 0.0]), 60.0);
    let room = free.brain.stats.view_tris * 0.5;
    let mut rig = Rig::new(
        Config {
            view_tris: room,
            ..cfg
        },
        Net::local(),
        &world,
        1,
    );
    rig.settle(WorldPos::from_metres(high), 60.0);
    let first = rig.brain.stats.quality;
    let run = |rig: &mut Rig, from: [f64; 3], to: [f64; 3], seconds: f64| {
        let frames = (seconds * 120.0) as usize;
        let vel: [f32; 3] = std::array::from_fn(|k| ((to[k] - from[k]) / seconds) as f32);
        let (mut before, mut worst, mut full) = (rig.brain.stats.quality, 0.0f32, 0.0f32);
        let mut second = Vec::new();
        for i in 1..=frames {
            let t = i as f64 / frames as f64;
            let at =
                WorldPos::from_metres(std::array::from_fn(|k| from[k] + (to[k] - from[k]) * t));
            rig.frame(at, vel, false, &mut |work| work());
            let q = rig.brain.stats.quality;
            assert!(
                (q / before - 1.0).abs() < 0.0125
                    || rig.brain.stats.full.iter().any(|&f| f >= 0.95),
                "{before} to {q} in one frame"
            );
            before = q;
            second.push(q);
            if let Some(&then) = i.checked_sub(121).and_then(|k| second.get(k)) {
                worst = worst.max(then / q - 1.0).max(q / then - 1.0);
            }
            full = full.max(rig.brain.stats.full[6]);
        }
        rig.check().unwrap();
        (worst, full)
    };
    let (low, far) = ([0.0, 300.0, 0.0], [9000.0, 6000.0, 0.0]);
    let down = run(&mut rig, high, low, 60.0);
    let q = rig.brain.stats.quality;
    println!("down: {down:?}, quality {q}, {:.2?}", rig.brain.stats.full);
    assert!(
        q < first * 0.9,
        "it was meant to be too heavy: {first} to {q}"
    );
    let stood = run(&mut rig, low, low, 20.0);
    assert!(stood.0 == 0.0, "it changed while nothing moved: {stood:?}");
    let up = run(&mut rig, low, far, 60.0);
    println!("up: {up:?}, quality {}", rig.brain.stats.quality);
    assert!(rig.brain.stats.quality > q * 1.1, "it comes back");
    for (name, (worst, full)) in [("down", down), ("up", up)] {
        assert!(worst < 0.07, "{name}: {worst} in a second");
        // The lists have a tenth more room than the limit says.
        assert!(full < 1.08, "{name}: {full}");
    }
}

/// After a fall detail is back within seconds, by a bounded number of pixels a second, and also for somebody
/// who stands still. There it may rise and never falls.
#[test]
fn detail_comes_back_where_there_is_room() {
    let world = small_world(8);
    let cfg = Config {
        page_slots: 40_000,
        page_limit: 39_000,
        nodes: 60_000,
        ..Config::laptop()
    };
    let (low, high) = ([0.0, 300.0, 0.0], [0.0, 30_000.0, 0.0]);
    let mut free = Rig::new(cfg, Net::local(), &world, 1);
    free.settle(WorldPos::from_metres(low), 60.0);
    let room = free.brain.stats.view_tris * 0.4;
    for (back_px_per_s, returns) in [(0.0, false), (0.8, true)] {
        let mut rig = Rig::new(
            Config {
                view_tris: room,
                back_px_per_s,
                ..cfg
            },
            Net::local(),
            &world,
            1,
        );
        rig.settle(WorldPos::from_metres(low), 60.0);
        // Up and away faster than detail can follow, and then it stands.
        let (mut q, mut stood) = (Vec::new(), 0);
        for i in 0..120 * 14 {
            let t = (f64::from(i) / 240.0).min(1.0);
            let at = WorldPos::from_metres([0.0, low[1] + (high[1] - low[1]) * t, 0.0]);
            let vel = if t < 1.0 {
                [0.0, 14_850.0, 0.0]
            } else {
                [0.0; 3]
            };
            stood = if t < 1.0 { i as usize + 1 } else { stood };
            rig.frame(at, vel, false, &mut |work| work());
            q.push([rig.brain.stats.quality, rig.brain.stats.models]);
        }
        rig.check().unwrap();
        let (at_first, last) = (q[stood], q[q.len() - 1]);
        println!(
            "{back_px_per_s} px a second: {at_first:?} when it stopped, then {last:?}, full {:.2?}",
            rig.brain.stats.full
        );
        assert!(at_first[0] < 0.8, "it was meant to be too heavy");
        assert_eq!(last[0] > 0.95 && last[1] > 0.95, returns);
        for k in 0..2 {
            let px = |i: usize| cfg.limit_px / q[i][k];
            let most = (stood + 120..q.len())
                .map(|i| px(i - 120) - px(i))
                .fold(0.0, f32::max);
            assert!(most < 0.9, "{most} px in a second");
            assert!(
                q[stood..].windows(2).all(|w| w[1][k] >= w[0][k]),
                "it fell while nobody moved"
            );
        }
    }
}

#[test]
fn a_limit_that_moves_with_the_picture_makes_no_pulse() {
    // The renderer sets the limit from what it could really draw, so finer detail can lower it.
    let world = small_world(8);
    let mut free = Rig::new(
        Config {
            page_slots: 40_000,
            page_limit: 39_000,
            nodes: 60_000,
            ..Config::laptop()
        },
        Net::local(),
        &world,
        1,
    );
    let at = WorldPos::new(0, 0, [20.0, 40.0, 20.0]);
    free.settle(at, 60.0);
    let room = free.brain.stats.view_tris * 0.3;
    let mut rig = Rig::new(
        Config {
            view_tris: room * 0.75,
            ..free.brain.cfg
        },
        Net::local(),
        &world,
        1,
    );
    rig.settle(at, 10.0);
    let too_fine = rig.brain.stats.quality * 1.08;
    let mut q = Vec::new();
    for _ in 0..120 * 60 {
        rig.brain.cfg.view_tris = if rig.brain.stats.quality > too_fine {
            room * 0.75
        } else {
            room
        };
        rig.frame(at, [0.0; 3], false, &mut |work| work());
        q.push(rig.brain.stats.quality);
    }
    let changes: Vec<_> = q
        .windows(2)
        .enumerate()
        .filter(|(_, w)| w[0] != w[1])
        .map(|(i, w)| (i / 120, w[1]))
        .collect();
    println!("{changes:.3?}");
    let late = &q[120 * 30..];
    let (low, high) = late
        .iter()
        .fold((f32::MAX, 0.0f32), |(l, h), &v| (l.min(v), h.max(v)));
    assert!(
        high / low < 1.1,
        "still going from {low} to {high} after half a minute"
    );
}

#[test]
fn spare_pages_never_cost_quality() {
    // Slots for everything, but lists for only part of it: the spare pages must give way.
    let world = small_world(4);
    let cfg = Config {
        page_slots: 60_000,
        page_limit: 59_000,
        tex_chunks: 7000,
        ..small()
    };
    let mut rig = Rig::new(cfg, Net::local(), &world, 1);
    let ring = [
        [-1500.0, -1500.0],
        [1500.0, -1500.0],
        [1500.0, 1500.0],
        [-1500.0, 1500.0],
        [-1500.0, -1500.0],
    ];
    let stops = ring
        .map(|[x, z]| Stop {
            at: [x, 25.0, z],
            cap: 300.0,
            jump: false,
        })
        .to_vec();
    fly(
        &mut rig,
        &Flight {
            name: "round",
            stops,
            laps: 1,
        },
        6000,
    )
    .unwrap();
    let s = rig.brain.stats;
    println!(
        "{:?}, {} spare, margin {}",
        s.full, s.pages_spare, s.margin_min
    );
    assert_eq!(s.quality_frames, 0, "{s:?}");
}

#[test]
fn a_full_draw_list_gets_coarser_too() {
    // Groups refused for want of entries would hang back at any size of error, unseen.
    let world = small_world(4);
    let mut rig = Rig::new(
        Config {
            entries: 700,
            ..small()
        },
        Net::local(),
        &world,
        1,
    );
    let at = [0.0, 25.0, 0.0];
    rig.settle(WorldPos::from_metres(at), 60.0);
    rig.check().unwrap();
    let s = rig.brain.stats;
    assert!(s.quality < 1.0 && s.full[3] <= 1.0, "{s:?}");
    assert_eq!(s.cut_left, 0, "nothing is left waiting for room");
}

#[test]
fn how_you_got_there_does_not_matter() {
    // Detail depends on distance alone, so two routes to one spot end the same.
    let world = small_world(3);
    let end = [130.0, 35.0, -220.0];
    let picture = |from: [f64; 3], seed| {
        let mut rig = Rig::new(small(), rough(), &world, seed);
        let stops = vec![
            Stop {
                at: from,
                cap: 1.0e9,
                jump: false,
            },
            Stop {
                at: end,
                cap: 1.0e9,
                jump: false,
            },
        ];
        fly(
            &mut rig,
            &Flight {
                name: "to the spot",
                stops,
                laps: 1,
            },
            3000,
        )
        .unwrap();
        rig.settle(WorldPos::from_metres(end), 60.0);
        let gpu = &rig.host.gpu;
        let mut seen: Vec<_> = gpu
            .entries
            .iter()
            .filter(|e| e.slot != u16::MAX && e.kind == 0)
            .map(|e| {
                (
                    e.cell,
                    gpu.slots[usize::from(e.slot)].group,
                    gpu.slots[usize::from(e.slot)].part,
                    e.morph / 2100,
                    e.hidden,
                )
            })
            .collect();
        seen.sort_unstable();
        seen
    };
    let (a, b) = (
        picture([-1500.0, 25.0, 900.0], 1),
        picture([200.0, 9000.0, 0.0], 2),
    );
    assert!(a.len() > 300);
    let same = |x: &(u16, u32, u8, u16, u32), y: &(u16, u32, u8, u16, u32)| {
        (x.0, x.1, x.2, x.4) == (y.0, y.1, y.2, y.4) && x.3.abs_diff(y.3) <= 1
    };
    assert_eq!(a.len(), b.len());
    assert!(a.iter().zip(&b).all(|(x, y)| same(x, y)));
}

#[test]
fn a_calm_flight_is_never_late() {
    let world = small_world(4);
    let start = [-900.0, 30.0, -900.0];
    let mut rig = Rig::new(small(), Net::local(), &world, 1);
    rig.settle(WorldPos::from_metres(start), 60.0);
    rig.brain.forget_history();
    let stops = vec![
        Stop {
            at: start,
            cap: 1.0e9,
            jump: false,
        },
        Stop {
            at: [900.0, 30.0, 900.0],
            cap: 1.0e9,
            jump: false,
        },
    ];
    fly(
        &mut rig,
        &Flight {
            name: "calm",
            stops,
            laps: 1,
        },
        3000,
    )
    .unwrap();
    let s = rig.brain.stats;
    assert_eq!(
        (
            s.late_pages,
            s.late_after,
            s.overdue_pages,
            s.quality_frames
        ),
        (0, 0, 0, 0),
        "{s:?}"
    );
}

#[test]
fn the_late_count_works() {
    // The same calm flight with a hopeless network must be called late by both measures.
    let world = small_world(4);
    let start = [-900.0, 30.0, -900.0];
    let mut rig = Rig::new(
        small(),
        Net {
            bytes_per_s: 1.5e6,
            latency_s: 0.5,
            ..Net::local()
        },
        &world,
        1,
    );
    let stops = vec![
        Stop {
            at: start,
            cap: 1.0e9,
            jump: false,
        },
        Stop {
            at: [900.0, 30.0, 900.0],
            cap: 1.0e9,
            jump: false,
        },
    ];
    fly(
        &mut rig,
        &Flight {
            name: "starved",
            stops,
            laps: 1,
        },
        3000,
    )
    .unwrap();
    let s = rig.brain.stats;
    assert!(s.late_pages > 50 && s.overdue_pages > 50, "{s:?}");
}

#[test]
fn every_check_can_fail() {
    let world = small_world(3);
    for (sabotage, expect) in [
        (Sabotage::None, ""),
        (Sabotage::DontWaitForParents, "crack"),
        (Sabotage::DontWaitForKids, "crack"),
        (Sabotage::TellOneParent, "drawn twice"),
        (Sabotage::IgnoreGpu, "overwritten"),
        (Sabotage::DrawBeforeCopy, "hole"),
    ] {
        let mut found = None;
        for seed in 0..4 {
            // A tight pool and a slow GPU, so slots are wanted again before it has finished.
            let tight = Config {
                page_slots: 700,
                page_limit: 600,
                sabotage,
                ..small()
            };
            let mut rig = Rig::new(
                tight,
                Net {
                    gpu_delay: 12,
                    ..rough()
                },
                &world,
                seed,
            );
            let flight = jumpy(seed + 40, 60, 3);
            let mut cam = Camera::new(&flight);
            for _ in 0..3000 {
                cam.step(world.surface(&cam.pos));
                rig.frame(cam.pos, cam.vel, false, &mut |work| work());
                if let Err(e) = rig.check() {
                    found = Some(e);
                    break;
                }
            }
            if found.is_some() {
                break;
            }
        }
        if sabotage == Sabotage::None {
            assert_eq!(found, None, "nothing was broken");
            continue;
        }
        let e = found.unwrap_or_else(|| panic!("{sabotage:?} went unnoticed"));
        println!("{sabotage:?}: {e}");
        assert!(
            e.contains(expect),
            "{sabotage:?} should give '{expect}', gave: {e}"
        );
    }
}

/// The same world, but its zones' always-loaded shapes are rougher than they should be.
struct Rough(World, f32);
impl WorldSource for Rough {
    fn placements(&self) -> &[Placement] {
        self.0.placements()
    }
    fn contents(&self) -> u32 {
        self.0.contents()
    }
    fn zone(&self, content: u32) -> ZoneInfo {
        let mut z = self.0.zone(content);
        z.top.error = self.1;
        z
    }
}

#[test]
fn a_rough_zone_may_stand_in_a_small_world_only() {
    let warned = |half: i32, error: f32| {
        Brain::new(small(), &Rough(small_world(half), error)).map(|b| b.warnings().len())
    };
    assert_eq!(warned(4, 36.0), Ok(0));
    assert_eq!(warned(4, 64.0), Ok(81), "one warning for each kind of zone");
    assert!(
        warned(4, 73.0).is_err(),
        "the next record up can't take over in time"
    );
    assert!(warned(5, 64.0).is_err(), "11 x 11 is not a small world");
    // From the ground to far above, where the blocks do take over, the picture stays whole.
    let world = small_world(4);
    let brain = Brain::new(small(), &Rough(small_world(4), 64.0)).unwrap();
    let mut rig = Rig::new(small(), Net::local(), &world, 7);
    rig.brain = brain;
    for f in 0..900 {
        let t = f as f32 / 900.0;
        let up = 10.0 + 150_000.0 * (0.5 - 0.5 * (t * std::f32::consts::TAU).cos()).powi(3);
        rig.frame(
            WorldPos::new(0, 0, [40.0, up, 0.0]),
            [0.0; 3],
            false,
            &mut |work| work(),
        );
        rig.check()
            .unwrap_or_else(|e| panic!("frame {f}, {up:.0} m up: {e}"));
    }
}

/// A world far too heavy for its pools gets softer from the horizon inwards. It never gets a
/// hole, and never sends more in a frame than it may.
#[test]
fn too_heavy_a_world_softens_from_afar() {
    let world = small_world(5);
    let near_steps = |far_first: f32| {
        let cfg = Config {
            page_slots: 2600,
            page_limit: 2200,
            far_first,
            ..small()
        };
        let mut rig = Rig::new(cfg, Net::local(), &world, 3);
        let at = WorldPos::new(0, 0, [60.0, 12.0, 60.0]);
        let mut calm = 0;
        for f in 0..2400 {
            let open = rig.brain.stats.seen_px.iter().all(|&px| px < 4.0) && f > 0;
            rig.frame(at, [0.0; 3], false, &mut |work| work());
            rig.check().unwrap_or_else(|e| panic!("frame {f}: {e}"));
            let s = rig.brain.stats;
            // The first picture may come in faster.
            let most = cfg.frame_bytes + if open { 0 } else { cfg.open_bytes };
            calm += u32::from(open);
            assert!(
                s.copied_bytes + s.entry_bytes + rig.pose_bytes <= most,
                "frame {f} sends too much"
            );
        }
        assert!(calm > 2000, "the first picture took {} frames", 2400 - calm);
        assert!(
            rig.brain.stats.quality < 0.9,
            "the world was meant to be too heavy"
        );
        // Groups wanted at the four finest steps, all within 250 m or so.
        check::by_step(&rig.brain)[..4]
            .iter()
            .map(|s| s[0])
            .sum::<u32>()
    };
    let (evenly, far_first) = (near_steps(0.0), near_steps(0.75));
    assert!(
        far_first > evenly + evenly / 10,
        "{far_first} fine groups near the camera, and {evenly} when all soften alike"
    );
}

/// Moving things may take all of what is sent in a frame, or claim far more. The world must
/// still load, and the picture still change.
#[test]
fn moving_things_never_stop_the_loading() {
    let world = small_world(2);
    let here = WorldPos::new(0, 0, [10.0, 30.0, 0.0]);
    let load = |sabotage, times: u32| {
        // Not the first picture, which has a limit of its own.
        let cfg = Config {
            sabotage,
            open_bytes: 0,
            ..small()
        };
        let mut rig = Rig::new(cfg, Net::local(), &world, 3);
        rig.pose_bytes = cfg.frame_bytes * times;
        let took = rig.settle(here, 60.0);
        rig.check().expect("whole, if coarse");
        (
            took,
            rig.brain.stats.copied_pages,
            rig.brain.stats.quality,
            rig.brain.stalled(),
        )
    };
    for times in [0, 1, 100] {
        let (took, pages, quality, stall) = load(Sabotage::None, times);
        println!("moving things ask for {times} times all there is: {pages} pages in {took:.1} s");
        assert!(
            took < 59.0 && pages > 100 && quality == 1.0 && stall.is_none(),
            "{times}: {took} s, {pages} pages, {quality}, {stall:?}"
        );
    }
    let (_, pages, _, stall) = load(Sabotage::NoShareForPages, 1);
    let stall = stall.expect("nothing came in, and nobody said so");
    println!("without the rule: {pages} pages; {stall}");
    assert!(
        pages == 0 && matches!(stall, Stall::Uploads { .. }),
        "{pages} pages, {stall:?}"
    );
}

#[test]
fn a_dead_connection_is_reported_and_a_poor_one_is_not() {
    let world = small_world(1);
    let here = WorldPos::new(0, 0, [10.0, 30.0, 0.0]);
    let mut rig = Rig::new(
        small(),
        Net {
            lost: 1.0,
            ..Net::local()
        },
        &world,
        3,
    );
    rig.settle(here, 6.0);
    assert_eq!(rig.brain.stalled(), None, "too soon to say");
    rig.settle(here, 10.0);
    assert!(
        matches!(rig.brain.stalled(), Some(Stall::Downloads { .. })),
        "{:?}",
        rig.brain.stalled()
    );
    let mut rig = Rig::new(
        small(),
        Net {
            latency_s: 0.5,
            ..rough()
        },
        &world,
        3,
    );
    for f in 0..3000 {
        rig.frame(here, [0.0; 3], false, &mut |work| work());
        assert_eq!(rig.brain.stalled(), None, "frame {f}");
    }
}

/// Limits are per frame, and meant for 120 of them a second. When frames take longer, each must
/// do more, or fast flight outruns the work.
#[test]
fn long_frames_do_more_each() {
    let world = small_world(8);
    let late = |sabotage| {
        let cfg = Config {
            page_slots: 40_000,
            page_limit: 39_000,
            nodes: 60_000,
            view_tris: 1.0e9,
            sabotage,
            cut_budget: 2000,
            ..Config::laptop()
        };
        let mut rig = Rig::new(cfg, Net::local(), &world, 1);
        rig.pose_bytes = 250_000;
        rig.settle(WorldPos::from_metres([-2000.0, 40.0, 100.0]), 60.0);
        rig.brain.forget_history();
        rig.step = 1.0 / 30.0;
        for i in 1..=600 {
            let at = WorldPos::from_metres([-2000.0 + 300.0 * f64::from(i) / 30.0, 40.0, 100.0]);
            rig.frame(at, [300.0, 0.0, 0.0], false, &mut |work| work());
            if i % 20 == 0 {
                rig.check().unwrap();
            }
        }
        let s = rig.brain.stats;
        println!(
            "{sabotage:?}: {} late behind others, {} for want of pages, {:.1} px, quality {}",
            s.late_after, s.late_pages, s.late_px, s.quality_min
        );
        s.late_after + s.late_pages
    };
    let (with, without) = (late(Sabotage::None), late(Sabotage::SamePace));
    assert!(
        with * 4 < without,
        "{with} late, and {without} when every frame does the same"
    );
}

/// After a jump from a heavy place to a light one, detail comes back while the camera stands, even
/// when frames are very long. And it may turn in no time without anything stepping.
#[test]
fn a_light_place_gets_its_detail_after_a_jump() {
    let world = small_world(8);
    let cfg = Config {
        page_slots: 40_000,
        page_limit: 39_000,
        nodes: 60_000,
        ..Config::laptop()
    };
    let mut free = Rig::new(cfg, Net::local(), &world, 1);
    let (heavy, light) = (
        WorldPos::from_metres([0.0, 300.0, 0.0]),
        WorldPos::from_metres([-9000.0, 12_000.0, 0.0]),
    );
    free.settle(heavy, 60.0);
    let room = free.brain.stats.view_tris * 0.4;
    let mut rig = Rig::new(
        Config {
            view_tris: room,
            ..cfg
        },
        Net::local(),
        &world,
        1,
    );
    for fps in [120.0, 5.0] {
        rig.step = 1.0 / fps;
        let mut stand = |at: WorldPos| {
            for i in 0..(8.0 * fps) as u32 {
                rig.brain.look([0.0, -0.6, 0.8]);
                rig.frame(at, [0.0; 3], i == 0, &mut |work| work());
            }
            rig.check().unwrap();
            rig.brain.stats.quality
        };
        let (low, high) = (stand(heavy), stand(light));
        println!("{fps} a second: {low} in the heavy place, {high} in the light one");
        assert!(
            low < 0.8 && high == 1.0,
            "{fps} a second: {low}, then {high}"
        );
    }
}

/// From an empty start, what is near and in view gets sharp long before everything is loaded.
#[test]
fn what_is_near_loads_first() {
    let world = small_world(8);
    let cfg = Config {
        page_slots: 40_000,
        page_limit: 39_000,
        nodes: 60_000,
        open_bytes: 0,
        ..Config::laptop()
    };
    let mut rig = Rig::new(cfg, Net::local(), &world, 1);
    rig.step = 1.0 / 60.0;
    let at = WorldPos::from_metres([40.0, 3.0, 30.0]);
    let (mut pages, mut near, mut seen) = (0, None, None);
    for f in 0..6000 {
        rig.brain.look([0.8, 0.0, 0.6]);
        rig.frame(at, [0.0; 3], false, &mut |work| work());
        let s = rig.brain.stats;
        pages += s.copied_pages;
        rig.brain.forget_history();
        near = if s.near_px[0] < 4.0 {
            near.or(Some(pages))
        } else {
            None
        };
        seen = if s.seen_px[0] < 16.0 {
            seen.or(Some(pages))
        } else {
            None
        };
        if f > 60 && s.queued + s.in_flight + s.want_left == 0 {
            break;
        }
    }
    let (near, seen) = (near.unwrap(), seen.unwrap());
    println!(
        "{near} of {pages} pages until what is near is sharp, {seen} until nothing in view is far off"
    );
    assert!(pages > 3000 && near * 2 < pages && seen * 2 < pages);
}
