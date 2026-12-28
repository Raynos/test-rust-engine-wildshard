//! After a jump one may go on once all is there right round one, whatever is still missing further off: `Brain::stands_near`.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::{WorldPos, box_dist};
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, MIDDLING, TIERS, World, Zone};
use stream::{Config, check};

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];
const NEAR_M: f32 = 30.0;
/// Where one jumps from, and to: in the middle of the world, and there each in a zone of its own.
const FROM: ([i32; 2], [f32; 3]) = ([-1, -1], [-20.0, 30.0, 10.0]);
const TO: ([i32; 2], [f32; 3]) = ([0, 0], [20.0, 3.0, 20.0]);

fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -1..=1 {
        for x in -1..=1 {
            let c = zones.len();
            let kind = if c.is_multiple_of(3) { MIDDLING[0] } else { LIGHT[0] };
            zones.push(Zone::exact(Kind { near: true, ..kind }, mix(c as u64), COUNTS, 1 + (c % 5) as u8, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: c as u32 });
        }
    }
    World { places, zones, real: Vec::new() }
}

/// The file of the zone that one jumps into.
fn there(world: &World) -> u32 {
    world.places.iter().find(|p| p.origin.cell == TO.0).expect("a zone").content
}

fn roomy() -> Config {
    Config { page_slots: 12_000, page_limit: 11_000, tile_slots: 6000, tile_limit: 5500, nodes: 14_000, kid_chunks: 40_000, tex_chunks: 12_000, ..Config::laptop() }
}

/// What a jump came to: seconds until everything near stood, and until the whole view was good enough; and then what was
/// on within `NEAR_M` in the first moment and in the second.
#[derive(Debug, Default)]
struct Jumped {
    near: Option<f64>,
    whole: Option<f64>,
    on: [Vec<u32>; 2],
}

fn jump(cfg: Config, world: &World, never: &dyn Fn(u32, u32) -> bool, (gone, no_pictures): (Option<(u32, bool)>, bool), seconds: u32) -> Jumped {
    let net = Net { bytes_per_s: 12.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(cfg, net, world, 1);
    rig.step = 1.0 / 60.0;
    rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
    rig.brain.look([1.0, 0.0, 0.0]);
    for (c, z) in world.zones.iter().enumerate() {
        rig.host.never.extend((0..z.pages()).map(|g| (c as u32, g)).filter(|&(c, g)| never(c, g)));
    }
    (rig.host.gone, rig.host.no_pictures) = (gone, no_pictures);
    for _ in 0..5 * 60 {
        rig.frame(WorldPos::new(FROM.0[0], FROM.0[1], FROM.1), [0.0; 3], false, &mut |work| work());
    }
    let (began, mut out) = (rig.now, Jumped::default());
    for f in 0..seconds * 60 {
        rig.frame(WorldPos::new(TO.0[0], TO.0[1], TO.1), [0.0; 3], f == 0, &mut |work| work());
        rig.check().unwrap();
        assert!(f > 0 || !rig.brain.stands_near(NEAR_M), "in the frame of the jump nobody knows yet what is missing");
        if f < 4 {
            continue;
        }
        let on = |rig: &Rig| {
            let here = there(world);
            check::held_by(&rig.brain).iter().filter(|(is, who, bx)| is[2] && who[0] == here && box_dist(TO.1, bx) <= NEAR_M).map(|h| h.1[1]).collect()
        };
        if out.near.is_none() && rig.brain.stands_near(NEAR_M) {
            (out.near, out.on[0]) = (Some(rig.now - began), on(&rig));
        }
        if out.whole.is_none() && rig.brain.fit_to_fly() {
            (out.whole, out.on[1]) = (Some(rig.now - began), on(&rig));
        }
    }
    check::books(&rig.brain).unwrap();
    if out.near.is_none() {
        println!("{}", rig.brain.lacks_near_by(NEAR_M));
    }
    out
}

/// Metres from where one lands to a group, for the zone there. Other zones are far off.
fn away(world: &World, content: u32, group: u32) -> f32 {
    let z = &world.zones[content as usize];
    let (t, i) = z.place_of(group);
    if content == there(world) { box_dist(TO.1, &z.bounds(t, i)) } else { f32::MAX }
}

/// Whatever lies far off never comes. The view is never good enough then, and only the clock would have let go.
#[test]
fn who_has_jumped_goes_on_while_far_pieces_wait_for_ever() {
    let world = world();
    let far = |c: u32, g: u32| world.zones[c as usize].place_of(g).0 < TIERS - 1 && away(&world, c, g) > 60.0;
    let to = jump(roomy(), &world, &far, (None, false), 20);
    println!("near after {:?} s, the whole view after {:?} s", to.near, to.whole);
    assert_eq!(to.whole, None, "the test must hold the view back");
    assert!(to.near.expect("one can go on") < 5.0, "{:?}", to.near);
}

/// The same with too little room instead of a bad line.
#[test]
fn a_store_that_is_too_small_holds_nobody() {
    let world = world();
    for pages in [600, 300] {
        let cfg = Config { page_slots: pages, page_limit: pages / 100 * 85, ..roomy() };
        let to = jump(cfg, &world, &|_, _| false, (None, false), 20);
        println!("{pages} pages: near after {:?} s, the whole view after {:?} s", to.near, to.whole);
        assert!(to.near.expect("one can go on") < 5.0, "{pages} pages: {:?}", to.near);
    }
}

/// Surfaces that stay blurred hold for two seconds at most once there is a floor, for they may take half a minute.
#[test]
fn pictures_that_never_come_hold_for_two_seconds_at_most() {
    let world = world();
    let to = jump(roomy(), &world, &|_, _| false, (None, true), 12);
    println!("without pictures: near after {:?} s, the whole view after {:?} s", to.near, to.whole);
    assert_eq!(to.whole, None, "the test must hold the view back");
    let near = to.near.expect("one can go on");
    assert!((1.5..3.0).contains(&near), "{near}");
}

/// Each large group near by in turn never comes: then nobody may go on, whichever way it lies.
#[test]
fn a_piece_near_by_that_is_missing_holds() {
    let world = world();
    let here = there(&world);
    let whole = jump(roomy(), &world, &|_, _| false, (None, false), 8);
    let zone = &world.zones[here as usize];
    // Steps so coarse that they show at any detail that a flight begins with.
    let large: Vec<u32> = whole.on[0].iter().copied().filter(|&g| (6..TIERS - 1).contains(&zone.place_of(g).0) && away(&world, here, g) < 10.0).collect();
    assert!(large.len() > 2, "{large:?} of {:?}", whole.on[0]);
    for &one in &large {
        let to = jump(roomy(), &world, &|c, g| (c, g) == (here, one), (None, false), 12);
        assert_eq!(to.near, None, "group {one} is missing, {:.0} m off", away(&world, here, one));
    }
}

/// Without a floor nobody goes on, even if everything else came.
#[test]
fn nobody_goes_on_without_a_floor() {
    let world = world();
    let to = jump(roomy(), &world, &|_, _| false, (Some((there(&world), true)), false), 12);
    assert_eq!(to.near, None);
}

/// Where there is room, it is no later than the whole view, and what is near is no coarser then.
#[test]
fn with_room_it_is_no_later_and_no_coarser() {
    let world = world();
    let to = jump(roomy(), &world, &|_, _| false, (None, false), 20);
    let (near, whole) = (to.near.expect("one can go on"), to.whole.expect("the view is good enough"));
    println!("near after {near:.2} s with {} groups, the whole view after {whole:.2} s with {}", to.on[0].len(), to.on[1].len());
    assert!(near <= whole, "{near} and {whole}");
    let zone = &world.zones[there(&world) as usize];
    // A flight begins with an error of 13.6 pixels at most, which at this size is a step of so many metres.
    let coarse = |on: &[u32]| (5..TIERS).map(|t| on.iter().filter(|&&g| zone.place_of(g).0 == t).count()).collect::<Vec<_>>();
    assert_eq!(coarse(&to.on[0]), coarse(&to.on[1]));
}
