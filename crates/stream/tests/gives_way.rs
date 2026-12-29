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
use stream::{Config, Fill, check};

const COUNTS: [u32; 10] = [3000, 1200, 2400, 700, 1000, 300, 400, 80, 30, 1];
const FEW: [u32; 10] = [40, 20, 30, 10, 20, 8, 10, 4, 6, 1];
const FROM: WorldPos = WorldPos { cell: [-1, 0], m: [20.0, 5.0, 20.0] };
const TO: WorldPos = WorldPos { cell: [0, 0], m: [20.0, 5.0, 20.0] };
/// The store has so many times the pages that may be needed: up to there nothing waits for room.
const ROOM: f32 = 20.0 / 19.0;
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
fn rig(world: &World, pages: u32, mb_s: f64, begins_least: bool) -> Rig<'_> {
    let cfg = Config {
        page_slots: pages,
        page_limit: pages / 20 * 19,
        tile_slots: 6000,
        tile_limit: 5500,
        lists_drop: true,
        view_first: true,
        back_px_per_s: 0.8,
        fill_gaps: Fill::AtRest,
        begins_least,
        timeout_s: f64::INFINITY,
        ..Config::laptop()
    };
    let net = Net { bytes_per_s: mb_s * 1.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
    let mut rig = Rig::new(cfg, net, world, 1);
    rig.step = 1.0 / 60.0;
    rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
    rig.brain.is_too_large(LARGE, true);
    rig
}

/// How a stay ended.
struct End {
    says: String,
    full: f32,
    left: u32,
    /// In view, and not there at all.
    missing: u32,
    /// The fullest that the store ever was, and after how many seconds the player might go on.
    peak: f32,
    goes: Option<f64>,
    /// For so many frames after that something was missing right round the player again.
    lost: u32,
}

/// `stalls`: so many seconds after the arrival the line brings nothing, for so long. `slow`: so many times slower than a laptop's fast core.
fn stay(rig: &mut Rig, yaw: f32, jump: bool, seconds: f64, stalls: [f64; 2], slow: f32) -> End {
    let (began, usual) = (rig.now, rig.host.net);
    let mut says = String::new();
    let (sin, cos) = yaw.sin_cos();
    rig.brain.look([cos, 0.0, sin]);
    let (mut next, mut peak, mut goes) = (0.0, 0.0f32, None);
    let mut lost = 0;
    while rig.now - began < seconds {
        let since = rig.now - began;
        rig.host.net.latency_s = if since >= stalls[0] && since < stalls[0] + stalls[1] { stalls[0] + stalls[1] - since } else { usual.latency_s };
        rig.frame(TO, [0.0; 3], jump && since == 0.0, &mut |work| work());
        if slow > 1.0 {
            rig.brain.took(rig.brain.reckons_ns() * slow);
        }
        peak = peak.max(rig.brain.stats.full[0]);
        let stands = rig.brain.stands_near(30.0);
        if goes.is_none() && since > 0.05 && stands {
            goes = Some(since);
        }
        lost += u32::from(goes.is_some() && !stands);
        if lost == 1 && !stands {
            says += &format!(" [at {since:.2} s: {}]", rig.brain.lacks_near_by(30.0));
        }
        if since >= next {
            let s = &rig.brain.stats;
            says += &format!(" {:.3}/{:.2}/{}", s.quality, s.full[0], s.queued + s.in_flight);
            next += 2.0;
        }
    }
    rig.check().unwrap();
    check::books(&rig.brain).unwrap();
    let s = &rig.brain.stats;
    End { says, full: s.full[0], left: s.queued + s.in_flight, missing: check::holes_in_view(&rig.brain), peak, goes, lost }
}

/// With `least` distances begin as small as they surely fit: then nothing is ever wanted that has no room, not even on the way.
fn stays(least: bool, hows: &[(f64, [f64; 2], f32)]) {
    let world = world();
    let (mut bad, mut all) = (Vec::new(), 0);
    for pages in [2400, 1600, 1100, 800] {
        for &(mb_s, stalls, slow) in hows {
            let mut r = rig(&world, pages, mb_s, least);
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
                if end.full > 1.0 || end.left > 0 || end.missing > 0 || end.goes.is_none() || least && turn == 0 && (end.peak > ROOM || end.lost > 0) {
                    bad.push(what);
                }
            }
        }
    }
    assert!(bad.is_empty(), "not as it should be in {} of {all}:\n{}", bad.len(), bad.join("\n"));
}

#[test]
fn in_too_small_a_store_all_comes_to_rest_in_the_end() {
    stays(false, &[(12.0, [0.0; 2], 1.0), (12.0, [0.2, 3.0], 1.0), (12.0, [1.0, 3.0], 1.0), (3.0, [0.0; 2], 1.0), (12.0, [0.0; 2], 40.0), (12.0, [0.5, 4.0], 40.0)]);
}

#[test]
fn who_begins_with_the_least_never_wants_more_than_there_is() {
    stays(true, &[(12.0, [0.0; 2], 1.0), (12.0, [0.2, 3.0], 1.0), (12.0, [1.0, 3.0], 1.0), (3.0, [0.0; 2], 1.0), (12.0, [0.0; 2], 40.0), (12.0, [0.5, 4.0], 40.0)]);
}
