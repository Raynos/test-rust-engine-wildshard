//! A picture that is always whole on the card lies beside the pool of tiles: it takes no place there, all of it comes wherever
//! its zone is near, and nothing else gets lost for it.

use std::collections::BTreeSet;

use stream::brain::NO_SLOT;
use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::{PITCH, WorldPos};
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, MIDDLING, WHOLE, World, Zone};
use stream::{Config, Sabotage, check};

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];
/// Near enough to the middle that the lamps next door are in reach: 581 m from the middle of theirs.
const HERE: [f32; 3] = [10.0, 30.0, 10.0];

/// 7 x 3 zones in a row from west to east, with or without lamps in a whole picture.
fn world(lamps: bool) -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -1..=1 {
        for x in -3..=3 {
            let c = zones.len();
            let kind = if c.is_multiple_of(3) { MIDDLING[0] } else { LIGHT[0] };
            zones.push(Zone::exact(Kind { near: true, whole: lamps, ..kind }, mix(c as u64), COUNTS, 1 + (c % 5) as u8, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: c as u32 });
        }
    }
    World { places, zones, real: Vec::new() }
}

fn with_tiles(tiles: u32) -> Config {
    Config { page_slots: 12_000, page_limit: 11_000, tile_slots: tiles, tile_limit: tiles / 100 * 85, nodes: 14_000, kid_chunks: 40_000, tex_chunks: 12_000, ..Config::laptop() }
}

fn net() -> Net {
    Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() }
}

fn is_lamp(block: u32) -> bool {
    (WHOLE[0].block..WHOLE[2].block + 16).contains(&block)
}

fn stand(rig: &mut Rig, x: i32) {
    let at = WorldPos::new(x, 0, HERE);
    rig.settle(at, 60.0);
    rig.check().unwrap();
    check::books(&rig.brain).unwrap();
}

/// All tiles that lie in the pool and are wanted: whose, and the first of each block.
fn wanted(rig: &Rig) -> BTreeSet<(u32, u32)> {
    check::tiles_wanted(&rig.brain).into_iter().filter(|t| !is_lamp(t.1)).collect()
}

/// All blocks of the lamps of the zone in this cell are there, and none of them has a slot.
fn lights(rig: &Rig, world: &World, cell: [i32; 2]) -> bool {
    let i = world.places.iter().position(|p| p.origin.cell == cell).unwrap();
    WHOLE.iter().all(|t| {
        let there = rig.brain.tile_block(i as u32, t.block);
        assert!(there.is_none_or(|(slots, _)| slots.len() == t.count() as usize && slots.iter().all(|&s| s == NO_SLOT)));
        there.is_some()
    })
}

/// Where the pool has room and where it is far too small: the same tiles are wanted and there, as sharp, as if no zone had lamps.
#[test]
fn nothing_that_is_read_gets_lost_for_it() {
    for tiles in [6000, 600, 200] {
        let (with, without) = (world(true), world(false));
        let mut rigs = [&with, &without].map(|w| Rig::new(with_tiles(tiles), net(), w, 1));
        for x in [0, 1, 3, -2, 0] {
            for rig in &mut rigs {
                rig.brain.line_brings(net().bytes_per_s as f32, 0.04);
                stand(rig, x);
            }
            let [a, b] = &rigs;
            assert_eq!(wanted(a), wanted(b), "{tiles} tiles, cell {x}");
            assert_eq!(a.brain.stats.tiles_needed, b.brain.stats.tiles_needed, "{tiles} tiles, cell {x}: lamps count for the pool");
            // It goes in steps, and by when what came: with the lamps there it may stand one step further.
            let sharp = [a, b].map(|r| r.brain.stats.sharp);
            assert!((sharp[0] / sharp[1]).log2().abs() <= 1.0 / 32.0, "{tiles} tiles, cell {x}: {sharp:?}");
            for r in &rigs {
                let blocks = wanted(r);
                let there: Vec<_> = blocks.iter().filter_map(|t| r.brain.tile_block(t.0, t.1)).map(|b| b.0.len() as u32).collect();
                // What is wanted and isn't there finds no room: less than a whole block is free.
                let full = there.iter().sum::<u32>() + 16 > tiles;
                assert!(there.len() == blocks.len() || full, "{tiles} tiles, cell {x}: {} of {} blocks are there", there.len(), blocks.len());
                assert!(tiles < 6000 || there.len() == blocks.len(), "with room all of it is there");
            }
        }
    }
}

/// Every zone that has lamps in such a picture has all of them while one is there, however full the pool is, and gives them up
/// behind. In flight too nobody draws from a place that something else has.
#[test]
fn every_zones_lamps_light() {
    let world = world(true);
    for tiles in [6000, 200] {
        let mut rig = Rig::new(with_tiles(tiles), net(), &world, 1);
        rig.brain.line_brings(net().bytes_per_s as f32, 0.04);
        for x in -3..=3 {
            stand(&mut rig, x);
            for (cx, cz) in (-3..=3).flat_map(|cx| (-1..=1).map(move |cz| (cx, cz))) {
                let away = (cx - x).abs().max(i32::abs(cz));
                assert!(away > 1 || lights(&rig, &world, [cx, cz]), "{tiles} tiles, standing in {x}: the zone at {cx}, {cz} is dark");
                assert!(away < 3 || !lights(&rig, &world, [cx, cz]), "{tiles} tiles, standing in {x}: the zone at {cx}, {cz} keeps its lamps");
            }
        }
        // Back over all of them at 100 m/s.
        let (speed, mut far) = (100.0, 0.0);
        while far < 6.0 * PITCH {
            far += speed / 120.0;
            rig.frame(WorldPos::new(3, 0, HERE).moved([-far, 0.0, 0.0]), [-speed, 0.0, 0.0], false, &mut |work| work());
            rig.check().unwrap();
        }
        stand(&mut rig, -3);
        assert!(lights(&rig, &world, [-3, 0]));
    }
}

/// Jumps from three zones away over a slow line into one with a great deal in it. In seconds: when its lamps light, when one is let go
/// for what stands near by, when for the whole view, and when nothing is to come any more.
fn jump(sabotage: Sabotage) -> [f64; 4] {
    let mut world = world(true);
    let many = [3000, 1200, 2400, 700, 1000, 300, 400, 80, 30, 1];
    let to = world.places.iter().position(|p| p.origin.cell == [0, 0]).unwrap();
    world.zones[to] = Zone::exact(Kind { near: true, whole: true, ..LIGHT[0] }, 7, many, 1, 650);
    let slow = Net { bytes_per_s: 4.0e6, ..net() };
    let mut rig = Rig::new(Config { sabotage, ..with_tiles(6000) }, slow, &world, 1);
    rig.brain.line_brings(slow.bytes_per_s as f32, 0.04);
    stand(&mut rig, -3);
    assert!(!lights(&rig, &world, [0, 0]), "else the jump shows nothing");
    let (began, mut out) = (rig.now, [f64::NAN; 4]);
    for f in 0..60 * 120 {
        rig.frame(WorldPos::new(0, 0, HERE), [0.0; 3], f == 0, &mut |work| work());
        let s = &rig.brain.stats;
        let done = f > 60 && s.queued + s.in_flight == 0;
        let now = [lights(&rig, &world, [0, 0]), rig.brain.stands_near(30.0), rig.brain.fit_to_fly(), done];
        for (at, is) in out.iter_mut().zip(now) {
            if is && at.is_nan() {
                *at = rig.now - began;
            }
        }
        if done {
            break;
        }
    }
    println!("{sabotage:?}: lamps after {:.2} s, near by after {:.2} s, the view after {:.2} s, all after {:.2} s", out[0], out[1], out[2], out[3]);
    rig.check().unwrap();
    out
}

/// Whoever jumps into the city stands under its lamps long before all of it is sharp, and never sees them come on. Nor do they wait
/// longer for that.
#[test]
fn after_a_jump_nobody_is_let_go_before_the_lamps_light() {
    let [now, was] = [Sabotage::None, Sabotage::LampsWait].map(jump);
    assert!(now[0] < 0.4 * now[3], "lamps after {} s, all of it after {} s", now[0], now[3]);
    assert!(now[1] >= now[0] && now[2] >= now[0], "let go in the dark: {now:?}");
    assert!(was[1] < was[0], "else it shows nothing: {was:?}");
    assert!(now[1] <= was[1] + 0.5, "the wait got longer: {now:?}, {was:?}");
}
