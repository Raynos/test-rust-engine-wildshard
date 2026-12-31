//! Zones' tables sit in a fixed number of seats. The picture must stay whole however few there
//! are, however late or lost their tables, and however many kinds of zone the world has.

use stream::costs::{Costs, GroupCost};
use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::{Camera, Flight, Rig, Stop, jumpy};
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, MIDDLING, World, Zone};
use stream::seats::{MODELS, PLAIN, PLANTS, SHADERS, TABLES, THROUGH};
use stream::{Config, Needs, RUNGS, Sabotage, check};

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];

/// So many kinds, one after another, over a square of zones.
fn world_of(kinds: usize, half: i32) -> World {
    let kind = |c: usize| Kind { near: true, ..if c.is_multiple_of(3) { MIDDLING[0] } else { LIGHT[0] } };
    let zones = (0..kinds).map(|c| Zone::exact(kind(c), mix(c as u64), COUNTS, 1 + (c % 5) as u8, 650)).collect();
    let cells = (-half..=half).flat_map(|z| (-half..=half).map(move |x| (x, z)));
    let places = cells.enumerate().map(|(i, (x, z))| Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: (i % kinds) as u32 });
    World { places: places.collect(), zones, real: Vec::new() }
}

/// The file, the tables, plants, models, and shaders: those that draw far away, those one sees through, and the plain ones.
fn config(seats: [u32; RUNGS]) -> Config {
    Config { page_slots: 12_000, page_limit: 11_000, tile_slots: 6000, tile_limit: 5500, nodes: 30_000, kid_chunks: 30_000, tex_chunks: 12_000, seats, ..Config::laptop() }
}

fn fly(rig: &mut Rig, flight: &Flight, most: u32) -> Result<(), String> {
    let mut cam = Camera::new(flight);
    for f in 0..most {
        cam.step(rig.world.surface(&cam.pos));
        rig.frame(cam.pos, cam.vel, cam.jumped, &mut |work| work());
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

fn there_and_back(x: f64, up: f64, times: usize) -> Flight {
    let stops = (0..=times).map(|i| Stop { at: [if i % 2 == 0 { -x } else { x }, up, 100.0], cap: 1.0e9, jump: false });
    Flight { name: "there and back", stops: stops.collect(), laps: 1 }
}

#[test]
fn whole_with_few_seats_and_tables_that_come_late_or_never() {
    let world = world_of(81, 4);
    for (seed, seats) in [[30, 20, 4, 6, 2, 2, 2], [12, 6, 4, 2, 1, 1, 1], [4, 2, 2, 1, 1, 1, 1], [1; RUNGS]].into_iter().enumerate() {
        let net = Net { latency_s: 0.02, jitter_s: 0.6, lost: 0.05, broken: 0.1, ..Net::local() };
        let mut rig = Rig::new(Config { timeout_s: 1.0, ..config(seats) }, net, &world, seed as u64);
        fly(&mut rig, &jumpy(seed as u64, 40, 4), 3000).unwrap_or_else(|e| panic!("{seats:?}: {e}"));
        println!("{seats:?}: {} tables came", rig.host.tables_came);
        assert!(rig.host.tables_came > 20, "{seats:?}: seats changed hands");
    }
}

/// With a seat for every kind, the picture is the same as without seats.
#[test]
fn enough_seats_change_nothing() {
    let world = world_of(9, 4);
    let here = WorldPos::new(0, 0, [20.0, 60.0, 20.0]);
    let drawn = |seats| {
        let mut rig = Rig::new(config(seats), Net::local(), &world, 1);
        rig.settle(here, 60.0);
        rig.check().unwrap();
        check::by_step(&rig.brain).map(|s| s[1])
    };
    assert_eq!(drawn([0; RUNGS]), drawn([16; RUNGS]));
}

/// Of a kind that isn't open nobody asks for anything, though there are seats for all. Once it is, the
/// picture is that of a world where it always was.
#[test]
fn a_closed_kind_is_left_alone_until_it_opens() {
    let world = world_of(9, 4);
    let here = WorldPos::new(0, 0, [20.0, 60.0, 20.0]);
    let below = world.places.iter().find(|p| p.origin.cell == [0, 0]).unwrap().content;
    for seats in [[16; RUNGS], [0; RUNGS]] {
        let cfg = config(seats);
        let mut usual = Rig::new(cfg, Net::local(), &world, 1);
        usual.settle(here, 60.0);
        for shut in [below, (below + 4) % 9] {
            let mut rig = Rig::new(cfg, Net::local(), &world, 1);
            rig.brain.shut(shut);
            for _ in 0..400 {
                rig.frame(here, [0.0; 3], false, &mut |work| work());
                assert!(rig.brain.asks().iter().all(|a| a.content != shut), "pages or tiles");
                assert!(rig.brain.table_asks().iter().all(|s| s.content != shut), "a seat");
            }
            rig.check().unwrap();
            assert_eq!(rig.brain.stands_on_something(), shut != below);
            rig.brain.opened(shut);
            let mut asked = false;
            for _ in 0..30 {
                rig.frame(here, [0.0; 3], false, &mut |work| work());
                asked |= rig.brain.asks().iter().any(|a| a.content == shut);
            }
            assert!(asked, "{seats:?}: nobody asked for its top group");
            rig.settle(here, 60.0);
            rig.check().unwrap();
            assert!(rig.brain.stands_on_something());
            assert_eq!(check::by_step(&rig.brain), check::by_step(&usual.brain), "{seats:?}");
        }
    }
}

/// The nearest zones have all their detail, the rest is coarser, and nothing goes at one stroke.
#[test]
fn too_few_seats_take_from_the_farthest() {
    let world = world_of(289, 8);
    let here = WorldPos::new(0, 0, [20.0, 60.0, 20.0]);
    let near = |seats| {
        let cfg = Config { page_slots: 40_000, page_limit: 39_000, nodes: 60_000, view_tris: 1.0e9, seen_tris: 1.0e9, ..config(seats) };
        let mut rig = Rig::new(cfg, Net::local(), &world, 1);
        rig.settle(here, 60.0);
        rig.check().unwrap();
        assert_eq!(rig.brain.stats.quality, 1.0, "room for all");
        let drawn = |content| check::steps_near(&rig.brain, here, content, 0.0..1.0e6).1.iter().sum::<f32>();
        // The zone in the middle, and one in the corner.
        [drawn(144), drawn(0)]
    };
    let (all, few) = (near([0; RUNGS]), near([60, 48, 4, 24, 4, 4, 4]));
    println!("groups in the middle and in the corner: {all:?} with all tables, {few:?} with few");
    // Added up in the order in which they came, so the last digit may differ.
    assert!((all[0] - few[0]).abs() < 0.001 * all[0], "{all:?}, {few:?}");
    assert!(all[1] > 0.0 && few[1] == 0.0, "{all:?}, {few:?}");
}

/// A zone is left and wanted again while its seat is on its way to another.
#[test]
fn wanted_again_on_its_way_out() {
    let world = world_of(81, 4);
    let mut rig = Rig::new(config([20, 8, 2, 3, 2, 2, 2]), Net { jitter_s: 0.2, ..Net::local() }, &world, 1);
    // Ever shorter hops across the place where seats run out.
    let mut stops = Vec::new();
    for i in 0..60 {
        let x = 900.0 * 0.95f64.powi(i) * if i % 2 == 0 { 1.0 } else { -1.0 };
        stops.push(Stop { at: [x, 40.0, 100.0], cap: 1.0e9, jump: false });
    }
    fly(&mut rig, &Flight { name: "to and fro", stops, laps: 1 }, 12_000).unwrap();
    assert!(rig.host.tables_came > 20, "{}", rig.host.tables_came);
}

/// The costs of a kind are megabytes, so nobody keeps them beside the brain. They come back whole once it leaves its seat, and
/// then they are gone from here.
#[test]
fn costs_come_back_from_whoever_leaves() {
    let world = world_of(81, 4);
    let mut rig = Rig::new(config([20, 8, 2, 3, 2, 2, 2]), Net::local(), &world, 1);
    let of = |k: u32| Costs { groups: vec![GroupCost::default(); 5 + k as usize], ..Costs::default() };
    rig.host.costs = (0..81).map(of).collect();
    let mut cam = Camera::new(&there_and_back(1500.0, 40.0, 4));
    let (mut back, mut left) = (0, [0; RUNGS]);
    while !cam.done {
        cam.step(rig.world.surface(&cam.pos));
        rig.frame(cam.pos, cam.vel, cam.jumped, &mut |work| work());
        rig.brain.tables_gone().iter().for_each(|s| left[usize::from(s.rung)] += 1);
        for kind in 0..81 {
            let Some(costs) = rig.brain.take_costs(kind, false) else { continue };
            // One that was called off had none here.
            assert!(costs == of(kind) || costs == Costs::default(), "of kind {kind}");
            back += u32::from(costs == of(kind));
            assert!(rig.brain.take_costs(kind, false).is_none(), "twice of kind {kind}");
        }
    }
    println!("{left:?} left their seats, costs came back {back} times");
    assert!(back > 10, "{back}");
    let seated: Vec<u32> = (0..81).filter(|&k| rig.brain.take_costs(k, true) == Some(of(k))).collect();
    assert!(!seated.is_empty() && seated.len() <= 3, "{seated:?} sit at the end");
}

/// However many kinds there are, the same memory, and as many tables on the card.
#[test]
fn a_thousand_kinds_take_no_more_than_nine() {
    let bytes = [9, 100, 1000].map(|kinds| {
        let world = world_of(kinds, 16);
        let mut rig = Rig::new(config([640, 24, 24, 96, 24, 24, 24]), Net::local(), &world, 1);
        let mut cam = Camera::new(&there_and_back(8000.0, 100.0, 3));
        while !cam.done {
            cam.step(rig.world.surface(&cam.pos));
            rig.frame(cam.pos, cam.vel, false, &mut |work| work());
        }
        rig.check().unwrap();
        check::books(&rig.brain).unwrap();
        println!("{kinds} kinds: {} KB in the brain, {} tables came, quality {}", rig.brain.bytes() / 1024, rig.host.tables_came, rig.brain.stats.quality_min);
        rig.brain.bytes()
    });
    assert!(bytes[1] * 100 <= bytes[0] * 102, "{bytes:?}");
    assert!(bytes[2] * 100 <= bytes[0] * 110, "{bytes:?}");
}

/// Kinds that take a lot of a table each, and a budget for a few of them.
fn heavy_world(kinds: usize, half: i32) -> World {
    let mut world = world_of(kinds, half);
    for (c, z) in world.zones.iter_mut().enumerate() {
        z.kind.needs[TABLES] = [30 + (mix(c as u64) % 80) as u32, 1, 0, 0, 0, 0, 0, 500];
        z.kind.needs[MODELS] = [(mix(c as u64 + 99) % 700) as u32, 0, 0, 0, 0, 0, 0, 0];
    }
    world
}
fn budgets() -> Needs {
    let mut b = Needs::default();
    b[TABLES] = [1200, 0, 0, 0, 0, 0, 0, 12_000];
    b[MODELS][0] = 9000;
    b
}

/// No table ever takes more than its budget, whatever the kinds need and however late the card is.
#[test]
fn budgets_hold() {
    let world = heavy_world(289, 8);
    let net = Net { latency_s: 0.02, jitter_s: 0.3, lost: 0.05, broken: 0.05, gpu_delay: 6, ..Net::local() };
    let cfg = Config { budgets: budgets(), ..config([200, 24, 12, 96, 24, 24, 24]) };
    let mut rig = Rig::new(cfg, net, &world, 3);
    fly(&mut rig, &jumpy(3, 40, 4), 3000).unwrap();
    rig.settle(WorldPos::new(0, 0, [20.0, 60.0, 20.0]), 60.0);
    let seated = rig.brain.seated();
    println!("kinds, metres to the first without, and the fullest budget: {seated:?}");
    // The budget ends the line here, not the count.
    assert!((8..22).contains(&seated[TABLES].0) && seated[TABLES].2 > 0.7, "{seated:?}");
    // One that was there before may keep its seat until somebody needs it.
    assert!((9..=12).contains(&seated[PLANTS].0), "the cells round the camera: {seated:?}");
}

/// A kind's shaders sit on three rungs, and all of them come out of one budget, however late the card is. `Rig::check` looks in
/// every frame.
#[test]
fn shaders_of_all_sorts_stay_within_one_budget() {
    const MAY: u32 = 40;
    const OWN: [usize; 3] = [SHADERS, THROUGH, PLAIN];
    let mut world = world_of(81, 4);
    for (c, z) in world.zones.iter_mut().enumerate() {
        OWN.iter().zip(0..).for_each(|(&rung, k)| z.kind.needs[rung][0] = (mix(c as u64 * 3 + k) % 7) as u32);
    }
    let mut budgets = Needs::default();
    OWN.iter().for_each(|&rung| budgets[rung][0] = MAY);
    let net = Net { latency_s: 0.02, jitter_s: 0.3, lost: 0.05, broken: 0.05, gpu_delay: 6, ..Net::local() };
    let mut rig = Rig::new(Config { budgets, ..config([81, 24, 12, 81, 24, 24, 24]) }, net, &world, 5);
    fly(&mut rig, &jumpy(5, 40, 4), 3000).unwrap();
    rig.settle(WorldPos::new(0, 0, [20.0, 60.0, 20.0]), 60.0);
    rig.check().unwrap();
    let taken = |rung: usize| -> u32 {
        let sits = rig.host.gpu.seat_of.keys().filter(|k| usize::from(k.1) == rung);
        sits.map(|k| world.zones[k.0 as usize].kind.needs[rung][0]).sum()
    };
    let each = OWN.map(taken);
    println!("shaders far, seen through and plain: {each:?} of {MAY}");
    let all: u32 = each.iter().sum();
    assert!(all <= MAY && all > MAY / 2 && each.iter().all(|n| *n > 0), "{each:?}");
}

/// The painted ring road takes one of the 82 draw lists for solid things: `Tables::new` in crates/client. Shaders seen through count
/// against the same budget and have lists of their own, so 81 are enough. Here the zones of December 2026 stand anywhere, seats
/// change hands late and tables get lost, and still nobody finds the lists taken, and nobody is left waiting.
#[test]
fn solid_shaders_leave_a_list_for_the_road() {
    /// How many shaders each zone has: solid ones that draw far away, those seen through, and plain ones. The last 17 are small.
    const ZONES: [[u32; 3]; 27] = [
        [0, 1, 3], [1, 3, 15], [2, 2, 8], [2, 7, 12], [0, 1, 5], [3, 1, 5], [8, 1, 10], [1, 3, 6], [1, 3, 11], [1, 5, 10], [0, 1, 1], [0, 1, 1], [0, 1, 2], [0, 1, 2],
        [0, 1, 2], [0, 1, 1], [0, 1, 2], [0, 1, 2], [0, 1, 1], [0, 1, 2], [0, 1, 1], [0, 1, 2], [0, 1, 2], [0, 1, 2], [0, 1, 2], [0, 1, 1], [0, 1, 2],
    ];
    const OWN: [usize; 3] = [SHADERS, THROUGH, PLAIN];
    const LISTS: u32 = 82 - 1;
    let mut most = [0; 2];
    for (seed, own) in (0..12u64).map(|s| (s, if s % 3 == 2 { 40 } else { 82 })) {
        let mut world = world_of(27, 8);
        for (z, all) in world.zones.iter_mut().zip(ZONES) {
            OWN.iter().zip(all).for_each(|(&rung, n)| z.kind.needs[rung][0] = n);
        }
        // Every seed another map. In half of them the large zones stand together, which is the worst for the lists.
        for (i, p) in world.places.iter_mut().enumerate() {
            p.content = (mix(seed * 1000 + i as u64) % if seed % 2 == 0 { 27 } else { 10 }) as u32;
        }
        let mut budgets = Needs::default();
        OWN.iter().for_each(|&rung| budgets[rung][0] = own);
        let net = Net { latency_s: 0.02, jitter_s: 0.3, lost: 0.05, broken: 0.05, gpu_delay: 6, ..Net::local() };
        let mut rig = Rig::new(Config { budgets, ..config([81, 24, 12, 81, 24, 24, 24]) }, net, &world, seed);
        let flight = jumpy(seed, 24, 8);
        let mut cam = Camera::new(&flight);
        for f in 0..2500 {
            cam.step(rig.world.surface(&cam.pos));
            rig.frame(cam.pos, cam.vel, cam.jumped, &mut |work| work());
            rig.check().unwrap_or_else(|e| panic!("seed {seed}, frame {f}: {e}"));
            let solid = rig.host.gpu.seat_of.keys().map(|k| match usize::from(k.1) {
                rung @ (SHADERS | PLAIN) => ZONES[k.0 as usize][if rung == SHADERS { 0 } else { 2 }],
                _ => 0,
            });
            let solid: u32 = solid.sum();
            assert!(solid <= LISTS, "seed {seed}, frame {f}: {solid} lists for solid things, and {LISTS} are there");
            most[usize::from(own < 82)] = solid.max(most[usize::from(own < 82)]);
            if cam.done {
                break;
            }
        }
        rig.settle(WorldPos::new(0, 0, [20.0, 60.0, 20.0]), 60.0);
        for (c, rung) in (0..27).flat_map(|c| OWN.map(|rung| (c, rung))) {
            assert!(!rig.brain.lacks_seat(c, rung), "seed {seed}: zone {c} still waits on rung {rung}");
        }
    }
    println!("lists for solid things at once: {} of {LISTS}, and {} where 40 shaders may sit", most[0], most[1]);
    assert!(most[0] > 40, "nothing was crowded, so this proves nothing: {most:?}");
}

/// Four kinds that meet at a corner and take a ninth of a budget each all sit there.
#[test]
fn a_corner_of_heavy_kinds() {
    let mut world = heavy_world(289, 8);
    world.zones.iter_mut().for_each(|z| z.kind.needs[TABLES] = [133, 0, 0, 0, 0, 0, 0, 1333]);
    let mut rig = Rig::new(Config { budgets: budgets(), ..config([200, 24, 12, 96, 24, 24, 24]) }, Net::local(), &world, 3);
    rig.settle(WorldPos::new(0, 0, [281.0, 5.0, 281.0]), 60.0);
    rig.check().unwrap();
    check::books(&rig.brain).unwrap();
    let [_, tables, plants, ..] = rig.brain.seated();
    println!("at a corner: {tables:?}, plants {plants:?}");
    assert!(tables.0 >= 8 && tables.1 > 200.0, "{tables:?}");
}

/// Two different cities that take 15.2 MB of facts each, among 25 light kinds, and room for 33.5. Whoever stands in one of them has its
/// tables, also on the line between them, and the other is there too, if only from its file. Nothing breaks on the way from one to the other.
#[test]
fn two_cities_side_by_side() {
    let mut world = world_of(27, 6);
    for (c, z) in world.zones.iter_mut().enumerate() {
        z.kind.needs[TABLES] = [30, 1, 0, 0, if c < 2 { 15_200 } else { 1_100 }, 0, 0, 0];
    }
    // As the kinds come one after another, 0 and 1 are neighbours in every row that has them. One such pair stays.
    let pair = world.places.windows(2).position(|p| (p[0].content, p[1].content) == (0, 1) && p[0].origin.cell[0].abs() < 4 && p[0].origin.cell[1].abs() < 4);
    let pair = pair.expect("a pair well inside");
    let cells = [0, 1].map(|k| world.places[pair + k].origin.cell);
    for (i, p) in world.places.iter_mut().enumerate() {
        if p.content < 2 && i != pair && i != pair + 1 {
            p.content += 2;
        }
    }
    let mut b = Needs::default();
    b[TABLES] = [1200, 0, 0, 0, 33_554, 0, 0, 0];
    let mut rig = Rig::new(Config { budgets: b, ..config([200, 24, 12, 96, 24, 24, 24]) }, Net::local(), &world, 3);
    let at = |city: usize, x: f32| WorldPos::new(cells[city][0], cells[city][1], [x, 5.0, 20.0]);
    for (city, x) in [(0, 0.0), (0, 275.0), (1, -275.0), (1, 0.0), (0, 0.0)] {
        rig.settle(at(city, x), 60.0);
        rig.check().unwrap();
        check::books(&rig.brain).unwrap();
        assert!(rig.brain.stands_on_something());
        let finest = |content| check::steps_near(&rig.brain, at(city, x), content, 0.0..1.0e6).1;
        let there = [0, 1].map(|c| finest(c).iter().sum::<f32>());
        println!("in city {city} at {x} m: groups of the two {there:?}, seated {:?}", rig.brain.seated()[TABLES]);
        assert!(there.iter().all(|n| *n > 0.0), "one of them is gone");
        assert!(!rig.brain.lacks_seat(city as u32, TABLES) && rig.brain.drawn_from(city as u32, TABLES) > 0, "the city that one stands in has no tables");
    }
    let [from, to] = [0, 1].map(|k| cells[k].map(|c| f64::from(c) * f64::from(stream::pos::PITCH)));
    let stops = (0..=6).map(|i| if i % 2 == 0 { from } else { to }).map(|[x, z]| Stop { at: [x, 25.0, z], cap: 40.0, jump: false });
    fly(&mut rig, &Flight { name: "from city to city", stops: stops.collect(), laps: 1 }, 6000).unwrap();
}

/// The place where seats run out must not jump: what is drawn thins out towards it.
#[test]
fn a_sharp_turn_moves_the_end_of_the_line_slowly() {
    let world = heavy_world(1089, 16);
    let mut rig = Rig::new(Config { budgets: budgets(), ..config([640, 24, 12, 96, 24, 24, 24]) }, Net::local(), &world, 3);
    let (mut at, speed, step) = (WorldPos::new(-4, 0, [0.0, 40.0, 0.0]), 500.0f32, 1.0f64 / 120.0);
    rig.settle(at, 60.0);
    rig.step = step;
    let (mut before, mut most) = ([0.0f32; RUNGS], [0.0f32; RUNGS]);
    for f in 0..1800 {
        // Four sharp turns, each a right angle in a tenth of a second.
        let turned = (0..4).map(|k| ((f as f32 - 300.0 - 360.0 * k as f32) / 12.0).clamp(0.0, 1.0)).sum::<f32>();
        let yaw = turned * std::f32::consts::FRAC_PI_2;
        let vel = [yaw.cos() * speed, 0.0, yaw.sin() * speed];
        at = at.moved(vel.map(|v| v * step as f32));
        rig.frame(at, vel, false, &mut |work| work());
        rig.check().unwrap_or_else(|e| panic!("frame {f}: {e}"));
        let now = rig.brain.seated().map(|s| s.1);
        // Over a tenth of a second, as a sweep takes some frames.
        if f % 12 == 0 {
            for k in 0..RUNGS {
                if f > 120 && before[k] < 1.0e6 && now[k] < 1.0e6 {
                    most[k] = most[k].max((before[k] - now[k]) / 0.1);
                }
            }
            before = now;
        }
    }
    println!("the end of the line comes nearer by at most {most:.0?} m/s");
    assert!(most[TABLES] < 2.0 * speed && most[MODELS] < 2.0 * speed, "{most:?}");
}

/// Whoever should sit gets a seat: each one in line waits for the card at most once, behind those before it.
#[test]
fn nobody_waits_for_a_seat_for_ever() {
    const LATE: u32 = 40;
    let few = [6, 4, 2, 3, 2, 2, 2];
    let mut heavy = world_of(81, 4);
    for (c, z) in heavy.zones.iter_mut().enumerate() {
        z.kind.needs[TABLES] = [0, 0, 0, 0, 0, 0, 0, 500];
        z.kind.needs[MODELS] = [300 + (mix(c as u64) % 400) as u32, 0, 0, 0, 0, 0, 0, 0];
    }
    let mut budgets = Needs::default();
    (budgets[TABLES][7], budgets[MODELS][0]) = (4000, 2700);
    // For each rung, how many kinds can hold a seat at once: by the seats, or by the budget and the least that a kind needs.
    let cases = [("seats run out", world_of(81, 4), few, Needs::default(), few), ("budgets run out", heavy, [6, 64, 2, 64, 2, 2, 2], budgets, [6, 8, 2, 9, 2, 2, 2])];
    for (what, world, seats, budgets, most) in cases {
        let mut rig = Rig::new(Config { budgets, ..config(seats) }, Net { gpu_delay: LATE, latency_s: 0.0, jitter_s: 0.0, ..Net::local() }, &world, 1);
        let (mut waited, mut longest, mut taken) = (vec![[0u32; RUNGS]; 81], [0u32; RUNGS], [0u32; RUNGS]);
        // Before it a kind may have the whole line, each waiting for the card, and all who sit may have to go, one a frame. The
        // three rungs with shaders are one line.
        let shaders: u32 = most[SHADERS..].iter().sum();
        let limit: [u32; RUNGS] = std::array::from_fn(|k| (if k < SHADERS { most[k] } else { shaders }) * (LATE + 1));
        for (x, z) in [(-3, -3), (3, 3), (-3, 3), (3, -3), (0, 0), (-3, -3)] {
            let at = WorldPos::new(x, z, [200.0, 60.0, 150.0]);
            for f in 0..450 {
                rig.frame(at, [0.0; 3], f == 0, &mut |work| work());
                rig.check().and_then(|()| check::books(&rig.brain)).unwrap_or_else(|e| panic!("{what}, frame {f}: {e}"));
                rig.brain.tables_gone().iter().for_each(|g| taken[usize::from(g.rung)] += 1);
                for (c, k) in (0..81).flat_map(|c| (0..RUNGS).map(move |k| (c, k))) {
                    waited[c][k] = if rig.brain.lacks_seat(c as u32, k) { waited[c][k] + 1 } else { 0 };
                    longest[k] = longest[k].max(waited[c][k]);
                }
            }
            assert!(waited.iter().flatten().all(|n| *n == 0), "{what}: somebody still waits at {x}, {z}");
            let edges = rig.brain.seated().map(|s| s.1);
            assert!([TABLES, MODELS].iter().all(|&k| edges[k] < f32::MAX), "{what}: more want a seat than there are: {edges:?}");
        }
        println!("{what}: longest wait {longest:?} frames of at most {limit:?}, seats taken {taken:?}");
        assert!(longest.iter().zip(limit).all(|(n, most)| *n <= most), "{what}: {longest:?} of {limit:?}");
        assert!(longest[TABLES] >= LATE && longest[MODELS] >= LATE, "{what}: somebody had to wait for the card");
    }
}

/// What became of the seats on a flight.
#[derive(Default)]
struct Taken {
    /// Seats that changed hands, by rung.
    all: [u32; RUNGS],
    /// So many of them were in use until then, and so many are still drawn from.
    in_use: u32,
    drawn: u32,
}

/// The checks above must notice when a rule about seats is broken.
#[test]
fn broken_rules_about_seats_are_noticed() {
    let world = world_of(81, 4);
    // With jumps the farthest kind isn't always one that nobody draws.
    let flight = jumpy(5, 40, 4);
    let fault = |sabotage| {
        let mut rig = Rig::new(Config { sabotage, ..config([6, 4, 2, 2, 2, 2, 2]) }, Net { gpu_delay: 40, latency_s: 0.0, jitter_s: 0.0, ..Net::local() }, &world, 1);
        let (mut cam, mut n) = (Camera::new(&flight), Taken::default());
        for f in 0..3000 {
            let on: Vec<[u32; RUNGS]> = (0..81).map(|c| std::array::from_fn(|k| rig.brain.drawn_from(c, k))).collect();
            cam.step(rig.world.surface(&cam.pos));
            rig.frame(cam.pos, cam.vel, cam.jumped, &mut |work| work());
            for g in rig.brain.tables_gone() {
                let k = usize::from(g.rung);
                n.all[k] += 1;
                n.in_use += u32::from(on[g.content as usize][k] > 0);
                n.drawn += u32::from(rig.brain.drawn_from(g.content, k) > 0);
            }
            if let Err(e) = rig.check().and_then(|()| check::books(&rig.brain)) {
                return (n, Some(format!("frame {f}: {e}")));
            }
        }
        (n, None)
    };
    for s in [Sabotage::None, Sabotage::DrawWithoutTables, Sabotage::TakeSeatsInUse, Sabotage::IgnoreGpu] {
        let (n, noticed) = fault(s);
        println!("{s:?}: seats taken {:?}, in use {}, still drawn {}: {}", n.all, n.in_use, n.drawn, noticed.as_deref().unwrap_or("nothing noticed"));
        assert_eq!(noticed.is_some(), s != Sabotage::None, "{s:?}: {noticed:?}");
        // A fault that never happens can't be noticed.
        assert_eq!((n.in_use > 0, n.drawn > 0), (s == Sabotage::TakeSeatsInUse, s == Sabotage::TakeSeatsInUse), "{s:?}");
        assert!(s != Sabotage::None || n.all.iter().all(|&n| n > 0), "seats of every rung change hands: {:?}", n.all);
    }
}
