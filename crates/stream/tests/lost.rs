//! A zone whose file is gone costs only itself: every other zone looks as it would without it, the picture is
//! complete at some point, and the zone loads as usual once it is back.
//!
//! The brain needs no rule for giving a zone up: it goes on asking, now and then, and doesn't count what is lost
//! as something to wait for. A rule that gave zones up was tried. On a line that spoils one answer in twelve it
//! gave up zones that were there.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, MIDDLING, World, Zone};
use stream::follow::NotYet;
use stream::{Config, RUNGS, check};

const COUNTS: [u32; 10] = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];
/// The zone in the middle, right under the camera, and the one beside it.
const HERE: u32 = 12;
const BESIDE: u32 = 13;

/// 5 x 5 zones, each with a file of its own. `without`: that place is empty.
fn world(without: Option<u32>) -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for c in 0..25u32 {
        let kind = if c.is_multiple_of(3) { MIDDLING[0] } else { LIGHT[0] };
        zones.push(Zone::exact(Kind { near: true, ..kind }, mix(c.into()), COUNTS, 1 + (c % 5) as u8, 650));
        if without != Some(c) {
            places.push(Placement { origin: WorldPos::new(c as i32 % 5 - 2, c as i32 / 5 - 2, [0.0; 3]), content: c });
        }
    }
    World { places, zones, real: Vec::new() }
}

fn config(seats: bool) -> Config {
    let seats = if seats { [30, 30, 30, 0, 0] } else { [0; RUNGS] };
    Config { page_slots: 12_000, page_limit: 11_000, tile_slots: 6000, tile_limit: 5500, nodes: 14_000, kid_chunks: 40_000, tex_chunks: 12_000, back_px_per_s: 0.8, seats, ..Config::laptop() }
}

const EYE: [f32; 3] = [20.0, 30.0, 20.0];

fn rig(world: &World, seats: bool) -> Rig<'_> {
    let net = Net { bytes_per_s: 30.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(config(seats), net, world, 1);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
    rig.brain.look([1.0, 0.0, 0.0]);
    rig
}

/// Stands there. Returns after how many seconds nothing was missing any more, and in how many of the frames after
/// that something was.
fn stand(rig: &mut Rig, at: WorldPos, seconds: u32) -> (f32, u32) {
    let (mut quiet, mut done, mut later) = (0, None, 0);
    for f in 0..seconds * 120 {
        rig.frame(at, [0.0; 3], false, &mut |work| work());
        rig.check().unwrap();
        let s = &rig.brain.stats;
        let open = if rig.host.gone.is_some() { s.in_flight - s.lost_pages.min(s.in_flight) } else { s.queued + s.in_flight };
        quiet = if open + s.easing == 0 { quiet + 1 } else { 0 };
        if done.is_some() {
            later += u32::from(quiet == 0);
        } else if quiet == 60 && f > 120 {
            done = Some(f as f32 / 120.0);
        }
    }
    check::books(&rig.brain).unwrap();
    (done.unwrap_or(f32::MAX), later)
}

/// Pages drawn, by kind of zone.
fn drawn(rig: &Rig) -> [u32; 25] {
    let mut out = [0; 25];
    for ([cell, _, pages], _) in check::standing(&rig.brain) {
        out[rig.world.places[cell as usize].content as usize] += pages;
    }
    out
}

fn a_lost_zone(gone: u32, seats: bool) {
    let at = WorldPos::new(0, 0, EYE);
    let (whole, less) = (world(None), world(Some(gone)));
    let mut without = rig(&less, seats);
    let there = stand(&mut without, at, 40);
    let mut all = rig(&whole, seats);
    let full = stand(&mut all, at, 40);
    let mut lost = rig(&whole, seats);
    lost.host.gone = Some((gone, seats));
    let came = stand(&mut lost, at, 40);
    let s = lost.brain.stats;
    println!(
        "zone {gone}, seats {seats}: complete after {:.1} s without it, {:.1} s with it, {:.1} s while it is lost; wants {:.2} px; {} questions in 40 s, pages {} without it and {} now, missing again in {} frames",
        there.0, full.0, came.0, lost.brain.wanted_px(), lost.host.in_vain, without.brain.stats.pages_needed, s.pages_needed, came.1
    );
    assert!(there.0 < 40.0 && full.0 < 40.0, "the test itself never gets there");
    assert!(came.0 < there.0 + 3.0, "never complete, or late");
    assert_eq!(came.1, 0, "a question now and then isn't something missing");
    assert!((lost.brain.wanted_px() - without.brain.wanted_px()).abs() < 1.0e-3);
    let (a, b) = (drawn(&without), drawn(&lost));
    for c in (0..25).filter(|&c| c != gone as usize) {
        assert!(b[c] >= a[c], "zone {c} is coarser: {} pages for {}", b[c], a[c]);
    }
    let before = lost.host.in_vain;
    stand(&mut lost, at, 60);
    let more = lost.host.in_vain - before;
    println!("  {more} questions in the next minute");
    // One every eight seconds for each thing that is wanted of it: its first group, and with few seats its tables.
    assert!((1..=60).contains(&more), "{more} questions");
    let (room, more_room) = (without.brain.stats.pages_needed, lost.brain.stats.pages_needed);
    assert!(more_room <= room + room / 100, "it takes room: {more_room} pages for {room}");
    // It is back.
    lost.host.gone = None;
    let back = stand(&mut lost, at, 60);
    println!("  complete {:.1} s after it was back", back.0);
    assert_eq!(drawn(&lost), drawn(&all));
}

#[test]
fn others_get_every_detail_without_the_zone_below() {
    a_lost_zone(HERE, false);
}
#[test]
fn others_get_every_detail_without_the_zone_beside() {
    a_lost_zone(BESIDE, false);
}
#[test]
fn nor_do_they_wait_for_its_tables() {
    a_lost_zone(HERE, true);
}

/// The file goes while the zone is half loaded. What is there stays.
#[test]
fn a_file_that_goes_in_the_middle_leaves_what_is_there() {
    let whole = world(None);
    let mut rig = rig(&whole, false);
    let high = WorldPos::new(0, 0, [20.0, 900.0, 20.0]);
    stand(&mut rig, high, 20);
    let some = drawn(&rig)[HERE as usize];
    rig.host.gone = Some((HERE, false));
    let low = WorldPos::new(0, 0, EYE);
    let (done, later) = stand(&mut rig, low, 60);
    let now = drawn(&rig)[HERE as usize];
    println!("{some} pages before, {now} after; complete after {done:.1} s, missing again in {later} frames");
    assert!(some > 0 && now > 0 && done < 60.0 && later == 0);
    rig.host.gone = None;
    stand(&mut rig, low, 60);
    assert!(drawn(&rig)[HERE as usize] > 2 * now);
}

/// A dead line isn't a lost zone.
#[test]
fn a_dead_line_gives_nothing_up_at_once() {
    let whole = world(None);
    let mut rig = rig(&whole, false);
    let at = WorldPos::new(0, 0, EYE);
    for _ in 0..60 {
        rig.frame(at, [0.0; 3], false, &mut |work| work());
    }
    rig.host.net.broken = 1.0;
    for _ in 0..120 * 5 {
        rig.frame(at, [0.0; 3], false, &mut |work| work());
    }
    let s = rig.brain.stats;
    println!("after 5 s without a good answer: {} still waited for", s.queued + s.in_flight);
    assert!(s.queued + s.in_flight > 0);
    rig.host.net.broken = 0.0;
    let (done, _) = stand(&mut rig, at, 60);
    println!("complete {done:.1} s after the line was back");
    assert!(done < 40.0);
}

/// Loads for some seconds, and says what is still in the way of flying at the end.
fn waits_for(gone: Option<u32>, at: WorldPos, looks: [f32; 3]) -> (Option<NotYet>, bool) {
    let world = world(None);
    let mut rig = rig(&world, false);
    rig.host.gone = gone.map(|c| (c, false));
    let mut early = false;
    for f in 0..15 * 120 {
        rig.brain.look(looks);
        rig.frame(at, [0.0; 3], false, &mut |work| work());
        early |= rig.brain.has_ground() && f < 2;
    }
    assert!(!early, "nobody can know yet");
    (rig.brain.not_yet(), rig.brain.has_ground())
}

/// One may fly once there is ground under the camera and no zone is missing close by, wherever one looks. What is
/// lost further off doesn't keep anybody waiting.
#[test]
fn a_flight_begins_with_ground_and_all_neighbours() {
    let (middle, edge) = (WorldPos::new(0, 0, EYE), WorldPos::new(0, 0, [275.0, 30.0, 20.0]));
    assert_eq!(waits_for(None, middle, [1.0, 0.0, 0.0]), (None, true));
    assert_eq!(waits_for(Some(HERE), middle, [1.0, 0.0, 0.0]), (Some(NotYet::Ground), false));
    assert_eq!(waits_for(Some(BESIDE), edge, [1.0, 0.0, 0.0]), (Some(NotYet::Lacks), true));
    assert_eq!(waits_for(Some(BESIDE), edge, [-1.0, 0.0, 0.0]), (Some(NotYet::Lacks), true), "it is behind the camera");
}
