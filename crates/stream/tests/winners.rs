//! Fine detail loads only where the card saw something. The picture stays whole whatever the card says,
//! however late, and what is seen ends up as fine as it would without all this.

use stream::layout::{Rng, mix};
use stream::meta::Placement;
use stream::pos::{Box3, WorldPos};
use stream::sim::flight::{Camera, Rig, jumpy};
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, MIDDLING, World, Zone};
use stream::{Config, Sabotage, check};
use std::collections::VecDeque;

const AWKWARD: [[u32; 10]; 3] = [
    [400, 60, 300, 50, 200, 40, 100, 20, 30, 1],
    [97, 89, 83, 13, 71, 11, 7, 31, 5, 1],
    [640, 320, 160, 80, 40, 20, 10, 5, 2, 1],
];

fn small_world(half: i32, crooked: bool) -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -half..=half {
        for x in -half..=half {
            let c = zones.len();
            let kind = if c % 3 == 0 { MIDDLING[0] } else { LIGHT[0] };
            zones.push(Zone::exact(Kind { near: true, crooked, ..kind }, mix(c as u64), AWKWARD[c % 3], 1 + (c % 5) as u8, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: c as u32 });
        }
    }
    World { places, zones, real: Vec::new() }
}

fn small() -> Config {
    Config { page_slots: 12_000, page_limit: 11_000, tile_slots: 6000, tile_limit: 5500, nodes: 14_000, kid_chunks: 40_000, tex_chunks: 12_000, ..Config::laptop() }
}

/// A wall runs from north to south through `x`, in metres of the world. Nothing west of it is seen, and
/// one group in five hides behind something else.
fn behind_a_wall(world: &World, x: f32) -> impl Fn(u32, &Box3) -> bool + '_ {
    move |cell, b| {
        let hides = mix(b.iter().fold(u64::from(cell), |h, v| mix(h ^ u64::from(v.to_bits())))).is_multiple_of(5);
        !hides && world.places[cell as usize].origin.rel(&WorldPos::new(0, 0, [0.0; 3]))[0] + b[3] > x
    }
}

/// A card that lies: it names things at random, twice, late, from old pictures, or not at all.
#[test]
fn whole_whatever_the_card_says() {
    for (seed, crooked) in [(0, false), (1, true), (2, false)] {
        let world = small_world(3, crooked);
        let net = Net { latency_s: 0.02, jitter_s: 0.4, lost: 0.03, broken: 0.05, ..Net::local() };
        let mut rig = Rig::new(Config { winners: true, ..small() }, net, &world, seed);
        let mut cam = Camera::new(&jumpy(seed + 70, 60, 3));
        let mut rng = Rng(seed + 9);
        let mut late: VecDeque<(u32, Vec<(u32, u32)>)> = VecDeque::new();
        for f in 0..3000u32 {
            let wall = (rng.unit() - 0.5) * 3000.0;
            if f % 3 == 0 {
                let mut hits = check::answer(&rig.brain, &behind_a_wall(&world, wall));
                hits.retain(|_| rng.unit() < 0.8);
                if rng.unit() < 0.2 {
                    hits.push(((rng.unit() * 200_000.0) as u32, rng.unit().to_bits()));
                }
                late.push_back((rig.brain.frame, hits));
            }
            while late.len() > (f as usize / 300) % 6 {
                let (frame, hits) = late.pop_front().unwrap();
                rig.brain.won(frame, &hits);
            }
            cam.step(world.surface(&cam.pos));
            rig.frame(cam.pos, cam.vel, false, &mut |work| work());
            rig.check().unwrap_or_else(|e| panic!("seed {seed}, frame {f}: {e}"));
            if f % 16 == 0 {
                check::books(&rig.brain).unwrap_or_else(|e| panic!("seed {seed}, frame {f}, books: {e}"));
            }
        }
        let s = rig.brain.stats;
        println!("seed {seed}: {} pages copied, {} groups late", s.copied_pages, s.late_pages + s.late_after);
        assert!(s.copied_pages > 1000);
    }
}

/// Stands behind a wall until all is quiet. What isn't as it should be, and the pages needed.
fn stands(world: &World, wall: f32, sabotage: Sabotage, card: bool) -> ([usize; 2], u32) {
    let mut rig = Rig::new(Config { sabotage, winners: card, ..small() }, Net::local(), world, 1);
    let sees = behind_a_wall(world, wall);
    rig.brain.look([1.0, 0.0, 0.0]);
    let at = WorldPos::new(0, 0, [20.0, 30.0, 20.0]);
    for _ in 0..3600 {
        if card {
            let hits = check::answer(&rig.brain, &sees);
            rig.brain.won(rig.brain.frame, &hits);
        }
        rig.frame(at, [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
    }
    check::books(&rig.brain).unwrap();
    (check::misplaced(&rig.brain, &sees), rig.brain.stats.pages_needed)
}

#[test]
fn all_that_is_seen_gets_fine_and_nothing_else() {
    let world = small_world(3, false);
    let ([missing, _], all) = stands(&world, -1.0e6, Sabotage::None, false);
    assert_eq!(missing, 0, "without a card everything is as fine as it should be");
    let mut without_calls = 0;
    for wall in [-300.0, 0.0, 137.0, 400.0] {
        let ([missing, too_fine], pages) = stands(&world, wall, Sabotage::None, true);
        let ([starved, _], _) = stands(&world, wall, Sabotage::DontCallParents, true);
        println!("wall at {wall} m: {pages} pages, {all} without a card; {missing} missing, {too_fine} too fine; {starved} missing if nobody calls the coarser groups");
        assert_eq!(missing, 0, "wall at {wall}");
        assert_eq!(too_fine, 0, "wall at {wall}");
        assert!(pages < all);
        without_calls += starved;
    }
    assert!(without_calls > 0, "the test must try it");
}

/// Without a card, only the view decides. It turns, jumps and stands still, in a pool that is too small.
#[test]
fn whole_when_only_the_view_decides() {
    for seed in 0..3 {
        let world = small_world(3, seed == 1);
        let net = Net { latency_s: 0.02, jitter_s: 0.4, lost: 0.03, broken: 0.05, ..Net::local() };
        let mut rig = Rig::new(Config { view_first: true, page_slots: 2700, page_limit: 2400, ..small() }, net, &world, seed);
        let mut cam = Camera::new(&jumpy(seed + 170, 60, 3));
        let mut rng = Rng(seed + 19);
        let (mut yaw, mut turn, mut most, mut pages) = (0.0f32, 0.0f32, 0.0f32, 0);
        for f in 0..3000u32 {
            if f % 90 == 0 {
                turn = if rng.unit() < 0.5 { 0.0 } else { (rng.unit() - 0.5) * 0.2 };
                yaw += if rng.unit() < 0.3 { rng.unit() * 6.0 } else { 0.0 };
            }
            yaw += turn;
            rig.brain.look([-yaw.sin(), 0.0, -yaw.cos()]);
            cam.step(world.surface(&cam.pos));
            rig.frame(cam.pos, cam.vel, false, &mut |work| work());
            rig.check().unwrap_or_else(|e| panic!("seed {seed}, frame {f}: {e}"));
            if f % 16 == 0 {
                check::books(&rig.brain).unwrap_or_else(|e| panic!("seed {seed}, frame {f}, books: {e}"));
            }
            most = most.max(rig.brain.stats.behind);
            pages = pages.max(rig.brain.stats.pages_needed);
        }
        println!("seed {seed}: what is outside the view lost up to {most} halvings, {pages} pages, detail {:.2}", rig.brain.stats.models);
        assert!(most > 0.0, "the pool must get full");
    }
}

/// Whoever is first to ask for something that keeps its distance, one of the coarser groups that list it or a
/// finer one that needs it, and whatever the size of the picture then: it ends where the file says.
#[test]
fn a_distance_in_metres_is_the_same_whoever_asked_first() {
    let mut world = small_world(2, false);
    for z in &mut world.zones {
        *z = Zone::exact(Kind { lasts: true, ..z.kind }, z.seed, z.count, 1, 650);
    }
    let mut called = 0;
    for seed in 0..3 {
        let net = Net { latency_s: 0.02, jitter_s: 0.4, ..Net::local() };
        let mut rig = Rig::new(Config { winners: true, rows: 560.0, ..small() }, net, &world, seed);
        // One group in five is hidden, so finer ones are seen whose coarser ones nobody asked for.
        let sees = behind_a_wall(&world, -1.0e6);
        let mut cam = Camera::new(&jumpy(seed + 90, 30, 2));
        for f in 0..1500u32 {
            let hits = check::answer(&rig.brain, &sees);
            rig.brain.won(rig.brain.frame, &hits);
            if f % 500 == 250 {
                rig.brain.set_picture([830.0, 1504.0, 560.0][f as usize / 500], 1.989);
            }
            cam.step(world.surface(&cam.pos));
            rig.frame(cam.pos, cam.vel, false, &mut |work| work());
            rig.check().unwrap_or_else(|e| panic!("seed {seed}, frame {f}: {e}"));
            let [all, wrong] = check::lasting(&rig.brain);
            assert_eq!(wrong, 0, "of {all}, seed {seed}, frame {f}");
            called += all;
        }
    }
    assert!(called > 10_000, "the test must try it: {called}");
}
