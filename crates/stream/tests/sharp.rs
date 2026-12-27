//! Textures that got less sharp in a place with too many of them are sharp again in the next one, as sharp as for
//! somebody who has never been elsewhere.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{LIGHT, MIDDLING, World, Zone};
use stream::{Config, check};

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];

fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for c in 0..25u32 {
        let kind = if c.is_multiple_of(3) { MIDDLING[0] } else { LIGHT[0] };
        zones.push(Zone::exact(kind, mix(c.into()), COUNTS, 1 + (c % 5) as u8, 650));
        places.push(Placement { origin: WorldPos::new(c as i32 % 5 - 2, c as i32 / 5 - 2, [0.0; 3]), content: c });
    }
    World { places, zones, real: Vec::new() }
}

/// Stands there for so many seconds. The last of them say whether it rests: tiles needed, sharpness, how often that changed, and
/// what was asked for.
fn stand(rig: &mut Rig, seconds: u32) -> (u32, f32, u32, usize) {
    let (mut was, mut changes, mut asks) = (rig.brain.stats.sharp, 0, 0);
    for f in 0..120 * seconds {
        rig.frame(WorldPos::new(0, 0, [20.0, 30.0, 20.0]), [0.0; 3], false, &mut |work| work());
        let now = std::mem::replace(&mut was, rig.brain.stats.sharp);
        if f + 1200 >= 120 * seconds {
            changes += u32::from(now != was);
            asks += rig.brain.asks().len();
        }
    }
    check::books(&rig.brain).unwrap();
    (rig.brain.stats.tiles_needed, rig.brain.stats.sharp, changes, asks)
}

#[test]
fn after_a_place_with_too_many_textures_they_are_as_sharp_as_ever() {
    let world = world();
    let rig = |limit: u32| {
        let cfg = Config { page_slots: 60_000, page_limit: 59_000, tile_slots: 12_000, tile_limit: limit, nodes: 60_000, back_px_per_s: 0.8, view_first: true, ..Config::laptop() };
        let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
        let mut rig = Rig::new(cfg, net, &world, 1);
        rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
        rig
    };
    let (needs, sharp, ..) = stand(&mut rig(11_000), 20);
    assert!(needs > 500 && needs < 9000 && sharp == 1.0, "{needs} tiles, {sharp}: the test says nothing");
    let mut faults = Vec::new();
    // So full is the pool here, for somebody who comes from nowhere.
    for full in [0.5, 0.75, 0.82, 0.86, 0.9, 0.93] {
        let limit = (needs as f32 / full) as u32;
        let (_, alone, ..) = stand(&mut rig(limit), 30);
        // The place before this one asked for half as much again as fits, or for a tenth more. One left it when textures were
        // so far less sharp.
        for (more, most) in [(1.5, 0.7), (1.12, 0.9)] {
            let mut rig = rig((needs as f32 / more) as u32);
            let mut before = 1.0;
            for _ in 0..120 {
                if before > most {
                    (_, before, ..) = stand(&mut rig, 1);
                }
            }
            rig.brain.cfg.tile_limit = limit;
            let (_, after, changes, asks) = stand(&mut rig, 60);
            println!("{full} full, before it {more}: sharp {before:.3}, then {after:.4}, alone {alone:.4}; {changes} changes, {asks} asks at rest");
            if before > most || after != alone || changes > 0 || asks > 0 {
                faults.push((full, more, before, after, alone, changes, asks));
            }
        }
    }
    assert!(faults.is_empty(), "full, more, sharp before, after and alone, changes and asks at rest: {faults:?}");
}
