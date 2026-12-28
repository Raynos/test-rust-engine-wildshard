//! Pages that aren't there at first (`Config::pages_closed`): none is given out before `Brain::open_pages`, and with them
//! detail comes that had no room before.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{Kind, MIDDLING, World, Zone};
use stream::Config;

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];
const SLOTS: u32 = 12_000;
const CLOSED: u32 = 10_000;

fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for c in 0..25u32 {
        zones.push(Zone::exact(Kind { near: true, ..MIDDLING[0] }, mix(c.into()), COUNTS, 1 + (c % 5) as u8, 650));
        places.push(Placement { origin: WorldPos::new(c as i32 % 5 - 2, c as i32 / 5 - 2, [0.0; 3]), content: c });
    }
    World { places, zones, real: Vec::new() }
}

/// Flies to and fro for so many seconds. Returns the lowest slot that a page was copied to.
fn fly(rig: &mut Rig, seconds: u32) -> u16 {
    let mut lowest = u16::MAX;
    for f in 0..seconds * 120 {
        let t = f as f32 / 120.0;
        let (at, speed) = ((t * 0.8).sin() * 125.0, (t * 0.8).cos() * 100.0);
        rig.brain.look([1.0, 0.0, 0.0]);
        rig.frame(WorldPos::new(0, 0, [at, 30.0, 20.0]), [speed, 0.0, 0.0], false, &mut |work| work());
        let pages = rig.brain.copies().iter().filter(|c| !c.tiles).map(|c| c.slot);
        lowest = pages.fold(lowest, u16::min);
        rig.check().unwrap();
    }
    lowest
}

#[test]
fn closed_pages_are_used_only_once_they_are_open() {
    let world = world();
    let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let few = SLOTS - CLOSED;
    let cfg = Config { page_slots: SLOTS, pages_closed: CLOSED, page_limit: few / 100 * 85, tile_slots: 6000, tile_limit: 5500, back_px_per_s: 0.8, view_first: true, ..Config::laptop() };
    let mut rig = Rig::new(cfg, net, &world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
    let before = fly(&mut rig, 20);
    assert!(u32::from(before) >= CLOSED, "a page went to slot {before} before that was there");
    let was = rig.brain.stats.quality;
    assert!(was < 0.5, "it has to be too small for all, but detail is {was}");
    assert_eq!(rig.brain.cfg.far_first, 0.75, "the far parts give way first as long as there is so little room");
    // Every distance changes with that, in the middle of a flight: whoever sleeps on would be found by `check`.
    rig.brain.gives_way(0.0);
    rig.brain.open_pages(SLOTS / 100 * 92);
    assert_eq!(rig.brain.cfg.far_first, 0.0);
    let after = fly(&mut rig, 60);
    assert!(u32::from(after) < CLOSED, "nothing uses the new pages");
    let now = rig.brain.stats.quality;
    assert!(now > was * 2.0 && now > 0.5, "detail was {was} and is {now}");
}

/// The last tiles come later, where the last pages are the first.
#[test]
fn closed_tiles_are_used_only_once_they_are_open() {
    const ALL: u32 = 3_000;
    const OPEN: u32 = 600;
    let world = world();
    let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let cfg = Config { page_slots: SLOTS, page_limit: SLOTS / 100 * 92, tile_slots: ALL, tiles_closed: ALL - OPEN, tile_limit: OPEN / 100 * 92, back_px_per_s: 0.8, view_first: true, ..Config::laptop() };
    let mut rig = Rig::new(cfg, net, &world, 1);
    let highest = |rig: &mut Rig, seconds: u32| {
        let (mut highest, mut fullest) = (0, 0.0f32);
        for f in 0..seconds * 120 {
            let t = f as f32 / 120.0;
            let (at, speed) = ((t * 0.8).sin() * 125.0, (t * 0.8).cos() * 100.0);
            rig.brain.look([1.0, 0.0, 0.0]);
            rig.frame(WorldPos::new(0, 0, [at, 30.0, 20.0]), [speed, 0.0, 0.0], false, &mut |work| work());
            highest = rig.brain.copies().iter().filter(|c| c.tiles).map(|c| u32::from(c.slot)).fold(highest, u32::max);
            fullest = fullest.max(rig.brain.stats.full[1]);
            rig.check().unwrap();
        }
        (highest, fullest)
    };
    let (before, full) = highest(&mut rig, 15);
    assert!(before < OPEN, "a tile went to slot {before} before that was there");
    assert!(full > 0.9, "more tiles have to be wanted than are there, but they are {full} full");
    rig.brain.open_tiles(ALL / 100 * 92);
    let (after, _) = highest(&mut rig, 30);
    assert!(after >= OPEN, "nothing uses the new tiles");
}
