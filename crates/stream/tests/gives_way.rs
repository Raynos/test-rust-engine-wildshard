//! In a store that is too small even for the least detail there was, detail goes on giving way until all that is wanted fits.
//! Else some of it is never loaded, the ground among it, and nobody ever comes to rest: in December 2026 a computer with 24,000 pages
//! stood in the largest city there is, 52,385 pages were wanted, 19,000 groups waited, and there was no ground.
#![cfg(not(debug_assertions))] // minutes without optimization

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, World, Zone};
use stream::{Config, Fill, Sabotage, check};

const COUNTS: [u32; 10] = [3000, 1200, 2400, 700, 1000, 300, 400, 80, 30, 1];
const FEW: [u32; 10] = [40, 20, 30, 10, 20, 8, 10, 4, 6, 1];
const FROM: WorldPos = WorldPos { cell: [-1, 0], m: [20.0, 5.0, 20.0] };
const TO: WorldPos = WorldPos { cell: [0, 0], m: [20.0, 5.0, 20.0] };
/// The store has so many times the pages that may be needed: up to there nothing waits for room.
const ROOM: f32 = 20.0 / 19.0;
/// So many pixels wrong, a twentieth of the picture's height, is no coarser shape of what should stand there. Less is.
const HOLE_PX: f32 = 1964.0 / 20.0;
/// The middle one of the nine.
const LARGE: u32 = 4;

/// One zone with a great deal in it, and small ones round it.
fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -1..=1 {
        for x in -1..=1 {
            let c = zones.len();
            let counts = if [x, z] == TO.cell { COUNTS } else { FEW };
            zones.push(Zone::exact(Kind { near: true, ..LIGHT[0] }, mix(c as u64), counts, 1, 650));
            places.push(Placement { origin: WorldPos::new(x, z, [0.0; 3]), content: c as u32 });
        }
    }
    World { places, zones, real: Vec::new() }
}

/// As a page sets it up that has a small store.
fn rig(world: &World, pages: u32, mb_s: f64) -> Rig<'_> {
    rig_with(world, pages, mb_s, 5500, false)
}

/// `pieces`: each page takes only as many pieces of 2 KiB as it needs, side by side in one room of 16.
fn rig_with(world: &World, pages: u32, mb_s: f64, tiles: u32, pieces: bool) -> Rig<'_> {
    let numbers = if pieces { pages * 2 } else { pages };
    let cfg = Config {
        page_slots: numbers,
        page_limit: if pieces { numbers } else { pages / 20 * 19 },
        tile_slots: tiles / 19 * 20,
        tile_limit: tiles,
        lists_drop: true,
        view_first: true,
        back_px_per_s: 0.8,
        fill_gaps: Fill::AtRest,
        begins_least: true,
        feeds_fast: true,
        timeout_s: f64::INFINITY,
        ..Config::laptop()
    };
    let net = Net { bytes_per_s: mb_s * 1.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(cfg, net, world, 1);
    rig.step = 1.0 / 60.0;
    if pieces {
        rig.host.packed = true;
        rig.brain.place_pages(pages, pages / 20 * 19, 0).unwrap();
    }
    rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
    rig.brain.is_too_large(LARGE, true);
    rig
}

/// How a stay ended.
struct End {
    says: String,
    full: f32,
    left: u32,
    /// In view, not there at all, and more wrong than a flight may begin with.
    missing: u32,
    /// The fullest that the store ever was, and after how many seconds the player might go on.
    peak: f32,
    goes: Option<f64>,
    /// For so many frames after that there was a hole right round the player again.
    lost: u32,
}

/// `stalls`: so many seconds after the arrival the line brings nothing, for so long. `slow`: so many times slower than a laptop's fast core.
fn stay(rig: &mut Rig, yaw: f32, jump: bool, seconds: f64, stalls: [f64; 2], slow: f32) -> End {
    let (began, usual) = (rig.now, rig.host.net);
    let mut says = String::new();
    let (sin, cos) = yaw.sin_cos();
    let (mut next, mut peak, mut goes) = (0.0, 0.0f32, None);
    let (mut lost, mut went) = (0, 0.0);
    while rig.now - began < seconds {
        let since = rig.now - began;
        rig.host.net.latency_s = if since >= stalls[0] && since < stalls[0] + stalls[1] { stalls[0] + stalls[1] - since } else { usual.latency_s };
        // The eye is told in each frame, as a page does it: who is told once counts as turning until somebody tells it again.
        rig.brain.look([cos, 0.0, sin]);
        rig.frame(TO, [0.0; 3], jump && since == 0.0, &mut |work| work());
        if slow > 1.0 {
            rig.brain.took(rig.brain.reckons_ns() * slow);
        }
        peak = peak.max(rig.brain.stats.full[0]);
        let stands = rig.brain.stands_near(30.0);
        if goes.is_none() && since > 0.05 && stands {
            (goes, went) = (Some(since), rig.brain.cfg.rows);
        }
        // By the distances of that moment: they still grow, and what comes into them later was coarse before.
        let share = (went / rig.brain.cfg.rows).min(1.0);
        lost += u32::from(goes.is_some() && check::holes(&rig.brain, Some(30.0), share, HOLE_PX) > 0);
        if since >= next {
            let s = &rig.brain.stats;
            says += &format!(" {:.3}/{:.2}/{}", s.quality, s.full[0], s.queued + s.in_flight);
            next += 2.0;
        }
    }
    rig.check().unwrap();
    check::books(&rig.brain).unwrap();
    let s = &rig.brain.stats;
    End { says, full: s.full[0], left: s.queued + s.in_flight, missing: check::holes(&rig.brain, None, 1.0, rig.brain.fly_px()), peak, goes, lost }
}

fn stays(hows: &[(f64, [f64; 2], f32)]) {
    let world = world();
    let (mut bad, mut all) = (Vec::new(), 0);
    for pages in [2400, 1600, 1100, 800] {
        for &(mb_s, stalls, slow) in hows {
            let mut r = rig(&world, pages, mb_s);
            r.brain.look([1.0, 0.0, 0.0]);
            for _ in 0..120 {
                r.frame(FROM, [0.0; 3], false, &mut |work| work());
            }
            // Four directions: the first by a jump, the others by turning on the spot.
            for turn in 0..4 {
                let how = if turn == 0 { stalls } else { [0.0; 2] };
                let end = stay(&mut r, turn as f32 * std::f32::consts::FRAC_PI_2, turn == 0, if turn == 0 { 40.0 } else { 15.0 }, how, slow);
                let what = format!(
                    "{pages} pages, {mb_s} MB/s, stalls {stalls:?}, {slow} times slower, direction {turn}: {:.2} full, at most {:.2}, {} left, {} missing, goes on after {:.1} s, then {} frames with holes",
                    end.full, end.peak, end.left, end.missing, end.goes.unwrap_or(f64::NAN), end.lost
                );
                println!("{what}:{}", end.says);
                all += 1;
                if end.full > 1.0 || end.left > 0 || end.missing > 0 || end.goes.is_none() || turn == 0 && (end.peak > ROOM || end.lost > 0) {
                    bad.push(what);
                }
            }
        }
    }
    assert!(bad.is_empty(), "not as it should be in {} of {all}:\n{}", bad.len(), bad.join("\n"));
}

/// Distances begin as small as they surely fit. So nothing is ever wanted that has no room, not even on the way, and in the end nothing
/// waits and nothing is missing.
#[test]
fn in_too_small_a_store_all_fits_from_the_first_moment() {
    stays(&[(12.0, [0.0; 2], 1.0), (12.0, [0.2, 3.0], 1.0), (12.0, [1.0, 3.0], 1.0), (3.0, [0.0; 2], 1.0), (12.0, [0.0; 2], 40.0), (12.0, [0.5, 4.0], 40.0)]);
}

/// Who turns without a stop for a quarter of a minute never rests, and what only a rest brings has to wait. So many seconds after the
/// turning ends everything stands.
const STANDS_AFTER_S: f64 = 3.0;

#[test]
fn who_turns_for_long_sees_all_soon_after() {
    let world = world();
    let mut bad = Vec::new();
    for pages in [2400, 1600, 1100, 800] {
        let mut r = rig(&world, pages, 12.0);
        r.brain.look([1.0, 0.0, 0.0]);
        for _ in 0..120 {
            r.frame(FROM, [0.0; 3], false, &mut |work| work());
        }
        stay(&mut r, 0.0, true, 40.0, [0.0; 2], 1.0);
        for turn in 1..=4 {
            // A quarter of a circle in 15 s, a little in each frame.
            for f in 1..=900 {
                let (sin, cos) = ((turn as f32 - 1.0 + f as f32 / 900.0) * std::f32::consts::FRAC_PI_2).sin_cos();
                r.brain.look([cos, 0.0, sin]);
                r.frame(TO, [0.0; 3], false, &mut |work| work());
            }
            let turning = check::holes(&r.brain, None, 1.0, r.brain.fly_px());
            let end = stay(&mut r, turn as f32 * std::f32::consts::FRAC_PI_2, false, STANDS_AFTER_S, [0.0; 2], 1.0);
            let what = format!("{pages} pages, turn {turn}: {turning} missing as it ends, {} after {STANDS_AFTER_S} s, {:.2} full, {} left", end.missing, end.full, end.left);
            println!("LONG {what}");
            if end.missing > 0 || end.full > 1.0 {
                bad.push(what);
            }
        }
    }
    assert!(bad.is_empty(), "not whole in {} of 16:\n{}", bad.len(), bad.join("\n"));
}

/// The same where nobody has said that the zone doesn't fit: then it begins at full detail, and gives way until all is there.
#[test]
fn who_begins_at_full_detail_there_comes_to_rest_too() {
    let world = world();
    for pages in [2400, 800] {
        let mut r = rig(&world, pages, 12.0);
        r.brain.is_too_large(LARGE, false);
        let end = stay(&mut r, 0.0, true, 40.0, [0.0; 2], 1.0);
        println!("{pages} pages from full detail: {:.2} full, {} left, {} missing:{}", end.full, end.left, end.missing, end.says);
        assert!(end.full <= 1.0 && end.left == 0 && end.missing == 0, "{pages} pages: {:.2} full, {} left, {} missing", end.full, end.left, end.missing);
    }
}

/// As a card has it: pages of all sizes that share rooms, and fewer tiles than even the least sharp textures take. Then what is free may
/// lie in pieces too small for the next page, and the tiles that find no room mustn't count as something still to come.
#[test]
fn it_comes_to_rest_with_pages_in_pieces_and_too_few_tiles() {
    let world = world();
    let mut bad = Vec::new();
    for pages in [1600, 1100, 800, 600, 450] {
        for tiles in [5500, 380, 95] {
            let mut r = rig_with(&world, pages, 12.0, tiles, true);
            for _ in 0..120 {
                r.frame(FROM, [0.0; 3], false, &mut |work| work());
            }
            for turn in 0..4 {
                let end = stay(&mut r, turn as f32 * std::f32::consts::FRAC_PI_2, turn == 0, if turn == 0 { 40.0 } else { 15.0 }, [0.0; 2], 1.0);
                let s = &r.brain.stats;
                let left = end.left.saturating_sub(s.no_room);
                let what = format!("{pages} pages, {tiles} tiles, direction {turn}: {:.2} and {:.2} full, {left} left and {} without room, {} missing", end.full, s.full[1], s.no_room, end.missing);
                println!("{what}, rows {:.0}:{}", r.brain.cfg.rows, end.says);
                if left > 0 || end.missing > 0 {
                    bad.push(what);
                }
            }
        }
    }
    assert!(bad.is_empty(), "not at rest in {} of 60:\n{}", bad.len(), bad.join("\n"));
}

/// Whoever stands still loads nothing for ever, and neither does who only looks about a little: where a store is just so full, what lies
/// behind the camera was brought back and thrown out again every 10 frames. The eye is told in each frame, as a page does it.
#[test]
fn who_stands_there_loads_nothing_for_ever() {
    let world = world();
    let mut stays = Vec::new();
    for turn in 0..4 {
        for pages in [1600, 2000, 2400, 3200, 4800, 8192] {
            stays.push((pages, true, Fill::AtRest, turn));
        }
        stays.extend([(2400, false, Fill::AtRest, turn), (2400, false, Fill::InTurns, turn), (2400, true, Fill::InTurns, turn)]);
    }
    let count = |(pages, sways, fill, turn): (u32, bool, Fill, u32)| {
        let mut r = rig_with(&world, pages, 12.0, 5500, true);
        (r.brain.cfg.begins_least, r.brain.cfg.fill_gaps) = (false, fill);
        for _ in 0..120 {
            r.frame(FROM, [0.0; 3], false, &mut |work| work());
        }
        let mut slots = r.host.gpu.slots.clone();
        let mut gone = std::collections::HashMap::new();
        let mut again = 0;
        // 30 s to come to rest, then 60 s in which nothing may come back that went less than 10 s before.
        for f in 0..5400u32 {
            let sway = if sways { (f as f32 / 60.0).sin() * 0.0017 } else { 0.0 };
            let (sin, cos) = (turn as f32 * std::f32::consts::FRAC_PI_2 + sway).sin_cos();
            r.brain.look([cos, 0.0, sin]);
            r.frame(TO, [0.0; 3], f == 0, &mut |work| work());
            for (was, now) in slots.iter_mut().zip(&r.host.gpu.slots).filter(|(was, now)| was != now) {
                again += u32::from(f >= 1800 && gone.get(&(now.content, now.group, now.part)).is_some_and(|g| f - g < 600));
                gone.insert((was.content, was.group, was.part), f);
                *was = *now;
            }
        }
        let s = &r.brain.stats;
        let says = format!("{pages} pages, {}, direction {turn}, {}: {again} came again; detail {:.3}, {:.2} full, behind {:.2}", if sways { "sways" } else { "still" }, if fill == Fill::AtRest { "small" } else { "large" }, s.quality, s.full[0], s.behind);
        println!("REST {says}");
        (again > 0).then_some(says)
    };
    let next = std::sync::atomic::AtomicUsize::new(0);
    let bad: Vec<String> = std::thread::scope(|s| {
        let work = || std::iter::from_fn(|| stays.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)).copied()).filter_map(count).collect::<Vec<_>>();
        let hands: Vec<_> = (0..4).map(|_| s.spawn(work)).collect();
        hands.into_iter().flat_map(|h| h.join().unwrap()).collect()
    });
    assert!(bad.is_empty(), "loads at rest in {} of {}:\n{}", bad.len(), stays.len(), bad.join("\n"));
}

/// Where each page takes only its pieces, what is free may lie in gaps too short for the next one. That one waits, but what has come after it
/// and fits goes in: on a phone 296 groups stood in line behind 32, some of them all there was of a thing. These stores are a little too
/// small even for the least detail, so some wait in any case.
#[test]
fn what_fits_goes_in_before_what_finds_no_place() {
    let world = world();
    let wait = |sabotage: Sabotage| {
        let mut left = 0;
        for pages in [1650, 1700, 1750] {
            let mut r = rig_with(&world, pages, 12.0, 5500, true);
            (r.brain.cfg.begins_least, r.brain.cfg.sabotage) = (false, sabotage);
            for _ in 0..120 {
                r.frame(FROM, [0.0; 3], false, &mut |work| work());
            }
            for turn in 0..4 {
                let end = stay(&mut r, turn as f32 * std::f32::consts::FRAC_PI_2, turn == 0, if turn == 0 { 40.0 } else { 20.0 }, [0.0; 2], 1.0);
                left += end.left;
            }
        }
        left
    };
    let [now, before] = [Sabotage::None, Sabotage::WaitBehindLongOnes].map(wait);
    println!("{now} groups wait in twelve stays, and {before} if each waits behind the one before it");
    assert!(before > 0 && now * 10 < before * 9, "{now} wait, {before} before");
}
