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

fn rig(world: &World, limit: u32) -> Rig<'_> {
    let cfg = Config { page_slots: 60_000, page_limit: 59_000, tile_slots: 12_000, tile_limit: limit, nodes: 60_000, back_px_per_s: 0.8, view_first: true, ..Config::laptop() };
    let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(cfg, net, world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
    rig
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
    let rig = |limit: u32| rig(&world, limit);
    let (needs, sharp, ..) = stand(&mut rig(11_000), 20);
    assert!(needs > 500 && needs < 9000 && sharp == 1.0, "{needs} tiles, {sharp}: the test says nothing");
    let mut faults = Vec::new();
    // So full is the pool here, for somebody who comes from nowhere.
    for full in [0.5, 0.75, 0.82, 0.86, 0.9, 0.93, 0.955, 0.965, 0.98, 0.995] {
        let limit = (needs as f32 / full) as u32;
        let (_, alone, ..) = stand(&mut rig(limit), 30);
        // The place before this one had room for a little more than half of that, or for five eighths: with more it's enough that they come
        // with less lead. One left it when textures were so far less sharp: whoever rests has the best that fits.
        for (more, most) in [(1.9, 0.9), (1.6, 0.97)] {
            let mut rig = rig((needs as f32 / more) as u32);
            let mut before = 1.0;
            for _ in 0..60 {
                if before > most {
                    (_, before, ..) = stand(&mut rig, 1);
                }
            }
            rig.brain.cfg.tile_limit = limit;
            let (_, after, changes, asks) = stand(&mut rig, 60);
            println!("{full} full, before it {more}: sharp {before:.3}, then {after:.4}, alone {alone:.4}; {changes} changes, {asks} asks at rest");
            // Counted, not guessed: what fits is whole.
            let count = check::tiles_at(&rig.brain, 1.0);
            if before > most || after != 1.0 || alone != 1.0 || count != needs || changes > 0 || asks > 0 {
                faults.push((full, more, before, after, alone, changes, asks));
            }
        }
    }
    assert!(faults.is_empty(), "full, more, sharp before, after and alone, changes and asks at rest: {faults:?}");
}

/// Whoever comes blurred to a place where it just fits sees it get sharp once, and it stays so for a minute, also while they look
/// about and turn round. Where it doesn't fit, textures find the sharpness that does and stay with that.
#[test]
fn where_it_just_fits_textures_get_sharp_once_and_stay_so() {
    let world = world();
    let look = |rig: &mut Rig, f: u32| {
        let t = f as f32 / 120.0;
        // A small look to one side or the other every 5 s, which takes one, and half a turn after 30 s.
        let looks = (t / 5.0).floor() + (t % 5.0).min(1.0);
        let yaw = 0.7 + 0.2 * (looks * std::f32::consts::PI * 0.5).sin() + std::f32::consts::PI * ((t - 30.0) * 2.0).clamp(0.0, 1.0);
        rig.brain.look([-yaw.sin(), -0.1, -yaw.cos()]);
        rig.frame(WorldPos::new(0, 0, [20.0, 30.0, 20.0]), [0.0; 3], false, &mut |work| work());
    };
    let mut free = rig(&world, 11_000);
    let mut needs = 0;
    for f in 0..120 * 50 {
        look(&mut free, f);
        needs = needs.max(free.brain.stats.tiles_needed);
    }
    let (mut faults, mut fit) = (Vec::new(), 0);
    // From where it fits once what is spare has gone to where it doesn't.
    for over in 0..12 {
        let limit = (needs as f32 / (1.32 + over as f32 * 0.015)) as u32;
        let mut rig = rig(&world, needs / 2);
        for f in 0..120 * 10 {
            look(&mut rig, f);
        }
        let before = rig.brain.stats.sharp;
        rig.brain.cfg.tile_limit = limit;
        // Sharpness after each half of the minute, how often it went down, how often it rose, and when that ended.
        let (mut was, mut ends, mut downs, mut ups, mut last) = (before, [0.0; 2], 0, 0, 0);
        for f in 0..120 * 60 {
            look(&mut rig, f);
            let now = rig.brain.stats.sharp;
            (downs, ups) = (downs + u32::from(now < was), ups + u32::from(now > was));
            if now != was {
                last = f / 120;
            }
            (was, ends[(f / 3600) as usize]) = (now, now);
        }
        check::books(&rig.brain).unwrap();
        let fits = check::tiles_at(&rig.brain, 1.0) <= limit;
        println!("{limit} of {needs}: from {before:.3} to {ends:.3?}, {ups} up, {downs} down, the last after {last} s, {} needed, fits: {fits}", rig.brain.stats.tiles_needed);
        fit += u32::from(fits);
        if before > 0.95 || downs > 0 || last > 20 || ends[0] != ends[1] || fits != (ends[1] == 1.0) {
            faults.push((limit, before, ends, ups, downs, last, fits));
        }
    }
    assert!((3..12).contains(&fit), "{fit} of 12 fit: the test says nothing");
    assert!(faults.is_empty(), "limit, sharp before and after each half, ups, downs, the last in seconds, fits: {faults:?}");
}

/// A pool so small that only the least sharp textures fit: then those come, all of them, and nothing waits for room that never comes.
/// What one stands in the middle of is 0 m away, and gives way like all else.
#[test]
fn where_only_the_least_sharp_fit_nothing_waits() {
    let world = world();
    let mut free = rig(&world, 11_000);
    let (needs, ..) = stand(&mut free, 20);
    let [whole, half, least] = [1.0, 0.5, 1.0 / 64.0].map(|sharp| check::tiles_at(&free.brain, sharp));
    println!("{needs} needed, by the count {whole} whole, {half} at half, {least} at the least");
    assert!(whole == needs && half < whole && least < half, "the test says nothing");
    for limit in [least + least / 50, (least + half) / 2] {
        let mut rig = rig(&world, limit);
        let (now, sharp, changes, asks) = stand(&mut rig, 60);
        let s = &rig.brain.stats;
        println!("{limit}: {now} needed, sharp {sharp:.3}, {changes} changes, {asks} asks, {} queued, {} on the way, {} without room", s.queued, s.in_flight, s.no_room);
        assert!(now <= limit && sharp < 1.0, "{now} of {limit} at {sharp}");
        assert_eq!((changes, asks, s.queued, s.in_flight, s.no_room), (0, 0, 0, 0, 0), "{limit}");
    }
}

/// A picture that is drawn smaller than its canvas reads coarser steps of the textures by itself, so fewer of their tiles are asked
/// for. All of them come back with the whole picture.
#[test]
fn a_smaller_picture_asks_for_fewer_tiles() {
    let world = world();
    let mut rig = rig(&world, 11_000);
    let rows = rig.brain.cfg.rows;
    let mut goes = |share: f32, drawn: f32| {
        rig.brain.set_drawn(drawn);
        rig.brain.set_picture(rows * share, 1.5);
        let (tiles, sharp, changes, asks) = stand(&mut rig, 40);
        assert_eq!((sharp, changes, asks), (1.0, 0, 0), "{share} of the rows, {drawn} of the picture: no rest");
        tiles
    };
    // Fewer rows alone bring zones' own look nearer, and the tiles that only it reads go. With a smaller picture that look stays where it
    // is with all rows, and so do its tiles: what is left to save is 4 % in this world. Before the look stayed it was more than 10 %.
    let [whole, rows_alone, both, again] = [(1.0, 1.0), (0.8, 1.0), (0.79, 0.8), (1.0, 1.0)].map(|(share, drawn)| goes(share, drawn));
    println!("tiles: {whole} whole, {rows_alone} with fewer rows, {both} with a smaller picture too, {again} again");
    assert!(both * 100 < whole * 97 && both < rows_alone, "{both} for {whole}, and {rows_alone} with fewer rows alone");
    assert!((whole..=whole + whole / 10).contains(&again));
}

/// Detail for fewer rows makes shapes coarser, but a zone's own look ends where it did: ripples in the sand may not go, nor come
/// nearer for a while and go back.
#[test]
fn a_zones_own_look_ends_at_the_same_place_with_fewer_rows() {
    let world = world();
    let mut rig = rig(&world, 11_000);
    // Fewer than the largest canvas has, or it would end at the most there is anyway.
    let rows = rig.brain.cfg.rows * 0.7;
    rig.brain.set_picture(rows, 1.5);
    stand(&mut rig, 40);
    let whole = check::own_look_until(&rig.brain);
    assert!(whole > 60.0 && whole < stream::shaders::LIVE_AT, "{whole} m");
    for share in [0.8, 1.0, 0.7, 1.0] {
        rig.brain.set_drawn(share);
        rig.brain.set_picture(rows * share, 1.5);
        for _ in 0..12 {
            stand(&mut rig, 1);
            let now = check::own_look_until(&rig.brain);
            assert!((now / whole - 1.0).abs() < 0.03, "{share} of the rows: {now} m and not {whole}");
        }
        stand(&mut rig, 40);
    }
    // Without the picture being smaller nobody asked for that: a small window has its own look nearer.
    rig.brain.set_drawn(1.0);
    rig.brain.set_picture(rows * 0.8, 1.5);
    stand(&mut rig, 40);
    assert!(check::own_look_until(&rig.brain) < whole * 0.85);
}
