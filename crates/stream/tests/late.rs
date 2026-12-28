//! Pages that aren't there at first (`Config::pages_closed`): none is given out before `Brain::open_pages`, and with them
//! detail comes that had no room before.

use stream::check;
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
    rig.brain.open_pages(SLOTS / 100 * 92, 0.0);
    assert_eq!(rig.brain.cfg.far_first, 0.0);
    let after = fly(&mut rig, 60);
    assert!(u32::from(after) < CLOSED, "nothing uses the new pages");
    let now = rig.brain.stats.quality;
    assert!(now > was * 2.0 && now > 0.5, "detail was {was} and is {now}");
}

/// Whoever stands still for a while gets no other quality any more, and that would have woken everybody.
#[test]
fn nobody_sleeps_on_when_detail_is_shared_anew() {
    let world = world();
    let net = Net { bytes_per_s: 200.0e6, latency_s: 0.01, jitter_s: 0.0, segment: 1, ..Net::local() };
    let at = WorldPos::new(0, 0, [10.0, 30.0, 20.0]);
    let stand = |rig: &mut Rig, seconds: u32| {
        for _ in 0..seconds * 120 {
            rig.frame(at, [0.0; 3], false, &mut |work| work());
        }
        rig.check().unwrap();
        (rig.brain.stats.quality, rig.brain.stats.pages_needed, check::off(&rig.brain, 0.5))
    };
    let (mut shared, mut seen) = (0, Vec::new());
    for closed in [9_000, 8_000, 7_000, 6_000] {
        let limit = (SLOTS - closed) / 100 * 85;
        let cfg = Config { page_slots: SLOTS, pages_closed: closed, page_limit: limit, tile_slots: 6000, tile_limit: 5500, back_px_per_s: 0.8, view_first: true, ..Config::laptop() };
        let mut rig = Rig::new(cfg, net, &world, 1);
        rig.brain.look([1.0, 0.0, 0.0]);
        let was = stand(&mut rig, 40);
        // In a pool that can't even hold the coarsest nobody ever rests, and one with room for all shares nothing out. Neither says
        // anything here: this test once stood on the first kind and blamed the sleepers for it.
        if was.2.0 > 0 || was.0 >= 0.5 {
            seen.push(format!("{closed} closed, not looked at: {was:?}"));
            continue;
        }
        // The same room, shared otherwise.
        rig.brain.open_pages(limit, 0.0);
        let now = stand(&mut rig, 10);
        seen.push(format!("{closed} closed: {was:?}, then {now:?}"));
        assert_eq!(now.2.0, 0, "some sleep on: {}", seen.join("\n"));
        shared += u32::from(now.1 != was.1);
    }
    assert!(shared > 0, "nothing was shared anew in any of them, so this shows nothing: {}", seen.join("\n"));
}
