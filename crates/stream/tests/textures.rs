//! Textures load as sharp as the picture can show them, and where the card has too few tiles all give a little.

use stream::Config;
use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{MIDDLING, World, Zone};

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];

fn world() -> World {
    let zones = (0..9u32).map(|c| Zone::exact(MIDDLING[0], mix(c.into()), COUNTS, 1, 650));
    let places = (0..9).map(|c| Placement { origin: WorldPos::new(c as i32 % 3 - 1, c as i32 / 3 - 1, [0.0; 3]), content: c });
    World { places: places.collect(), zones: zones.collect(), real: Vec::new() }
}

/// Stands for so many seconds. Returns the tiles that are needed, how sharp they are, and by how much that changed in
/// the last third of the time.
fn stand(world: &World, cfg: Config, seconds: usize) -> (u32, f32, f32) {
    let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(cfg, net, world, 1);
    let mut seen = [f32::MAX, f32::MIN];
    for f in 0..120 * seconds {
        rig.brain.look([1.0, 0.0, 0.0]);
        rig.frame(WorldPos::new(0, 0, [20.0, 90.0, 20.0]), [0.0; 3], false, &mut |work| work());
        if f > 80 * seconds {
            seen = [seen[0].min(rig.brain.stats.sharp), seen[1].max(rig.brain.stats.sharp)];
        }
    }
    rig.check().unwrap();
    (rig.brain.stats.tiles_needed, rig.brain.stats.sharp, seen[1] - seen[0])
}

/// With half the rows and half the error allowed, all shapes stay as they are. Only the sharpest mips are too small for
/// a pixel then.
#[test]
fn half_the_rows_take_fewer_tiles() {
    let world = world();
    let full = Config::laptop();
    let half = Config { rows: full.rows * 0.5, limit_px: full.limit_px * 0.5, ..full };
    let [(all, a, _), (few, b, _)] = [full, half].map(|c| stand(&world, c, 15));
    println!("{all} tiles at {} rows, {few} at {}", full.rows, half.rows);
    assert!(a == 1.0 && b == 1.0, "there was no room for all: {a} {b}");
    assert!(few * 20 < all * 19, "{few} of {all} tiles at half the rows");
}

/// Textures load a second of flight ahead, all round. Blurring all of them made no room in that, and it went on until
/// nothing in view was sharp and the pool still overflowed.
#[test]
fn too_few_tiles_blur_a_little_and_come_to_rest() {
    let world = world();
    let full = Config::laptop();
    let (all, _, _) = stand(&world, full, 15);
    let mut bad = Vec::new();
    for share in [0.8, 0.6, 0.45, 0.35] {
        let limit = (all as f32 * share) as u32;
        let (needed, sharp, moved) = stand(&world, Config { tile_limit: limit, tile_slots: limit * 20 / 19, ..full }, 45);
        println!("{share} of {all} tiles: {:.3} full, {sharp:.3} sharp, {moved:.3} of that still coming and going", needed as f32 / limit as f32);
        if needed as f32 > 0.98 * limit as f32 || sharp < 0.8 || moved > 0.0 {
            bad.push((share, sharp, moved));
        }
    }
    assert!(bad.is_empty(), "{bad:?}");
}
