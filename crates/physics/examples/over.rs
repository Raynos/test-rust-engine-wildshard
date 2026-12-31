//! Who gets over a zone's border, and where: from every floor within 25 m of it, on all levels, outwards on foot, running
//! and jumping, and with a jump that is held for a glide, at five angles: `cargo run --release -p physics --example over -- zone.wshard [LIST]`
//!
//! The zone meets itself on every side; ALONE=1 leaves the neighbours away, so that only its own walls hold. A walk ends as
//! soon as its feet are over the line. On the road's level that is what the road is for; under it one would be inside the
//! neighbour's bank. LIST gets a line for each walk that ends over the line anywhere but on the road. Whoever ends in
//! one of the gaps beside a gate's bridge gets 60 s to come out again. What moves (lifts, ferries) isn't there.
//! `OPEN=1` takes the starts 1.5 m BEHIND the line and walks on, to see that this program notices who is over it.

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Wish};
use std::collections::BTreeMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

#[allow(dead_code)] // Nothing moves here.
mod zone;
#[path = "zone/beside.rs"]
mod beside;

const CELL: f32 = format::GROUND_CELL;
const LINE: f32 = CELL / 2.0;
const DT: f32 = 1.0 / 60.0;
const SIDES: [(&str, Vec3); 4] = [("north", Vec3::NEG_Z), ("south", Vec3::Z), ("west", Vec3::NEG_X), ("east", Vec3::X)];
type Pages = Vec<Box<[u32; SLOT]>>;
/// How many walks end there, and the first of them: its start, turn, way of going and end.
type Spot = (u32, Start, f32, usize, Vec3);

struct Eye<'a> {
    near: Vec<Near>,
    touch: Touch,
    pages: &'a Pages,
    tables: &'a [u8],
    steps: u32,
    /// Somebody who got no farther, as they were at the end of their walk.
    last: Option<Walker>,
}
impl Eye<'_> {
    fn fetch(&mut self, at: Vec3, velocity: Vec3) {
        if self.touch.has(&self.near, at, Vec3::Y * -4.5, Vec3::new(2.5, 3.0, 2.5)) {
            return;
        }
        self.load(at, velocity);
    }
    fn load(&mut self, at: Vec3, velocity: Vec3) {
        let (mut asks, mut quiet) = ([Ask::Tables { zone: 0 }; 8], 0);
        while quiet < self.near.len() {
            let n = self.touch.plan(&self.near, at, velocity, &mut asks);
            quiet = if n == 0 { quiet + 1 } else { 0 };
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => self.touch.put_tables(zone, self.tables),
                    Ask::Page { zone, page } => self.touch.put_page(zone, page, Some(&self.pages[page as usize][..])),
                }
            }
        }
    }
    /// The floors of a column on which a person has room, from the top down.
    fn floors(&mut self, x: f32, z: f32) -> Vec<Vec3> {
        let (mut y, mut out) = (160.0, vec![]);
        while y > -160.0 {
            let at = Vec3::new(x, y, z);
            self.fetch(at, Vec3::ZERO);
            let Some(h) = self.touch.sweep(&self.near, &Body::ball(0.05), at, Vec3::Y * -4.0) else {
                y -= 4.0;
                continue;
            };
            let feet = at - Vec3::Y * (4.0 * h.part + 0.05);
            if h.part > 0.0 && h.normal.y > 0.6 {
                self.fetch(feet, Vec3::ZERO);
                let person = Body::capsule(0.29, TALL);
                if self.touch.out_of(&self.near, &person, feet + Vec3::Y * (TALL * 0.5 + 0.03)).length() < 0.02 {
                    out.push(feet);
                }
            }
            y = feet.y - 0.3;
        }
        out
    }
    fn go(&mut self, w: &mut Walker, way: Vec3, run: bool, jump: bool, holds: bool) {
        self.fetch(w.feet(), w.velocity());
        // At full speed a fall needs the pages farther below too, or the walker waits for them for ever.
        let (at, wide, down) = w.needs();
        if !self.touch.ready(&self.near, at, wide, down) {
            self.load(w.feet(), w.velocity());
        }
        self.steps += 1;
        w.go(&self.touch, &self.near, Wish { way, run, jump, holds, look: way, ..Default::default() }, DT);
    }
}

#[derive(Clone, Copy)]
struct Start {
    side: usize,
    along: f32,
    feet: Vec3,
}
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
enum End {
    Stops,
    FallsAndStands,
    PutBack,
    PutBackInAir,
    RoadAtGate,
    RoadElsewhere,
    Above,
    Below,
    StillOn,
}

/// The gaps between the spans of a gate's bridge.
fn gap(side: usize, feet: Vec3) -> bool {
    let (out, along) = split(side, feet);
    (250.0..274.0).contains(&out) && (0.8..4.5).contains(&along.abs()) && feet.y < -2.5
}
fn split(side: usize, feet: Vec3) -> (f32, f32) {
    let out = feet.dot(SIDES[side].1);
    (out, if side < 2 { feet.x } else { feet.z })
}

/// Seconds that somebody has after they were put back: AFTER, or 2.
fn after() -> f32 {
    static AFTER: std::sync::OnceLock<f32> = std::sync::OnceLock::new();
    *AFTER.get_or_init(|| std::env::var("AFTER").map_or(2.0, |s| s.parse().expect("AFTER=seconds")))
}

thread_local! {
    /// Where the walk of this thread is every half second until it ends or is set back.
    static PATH: std::cell::RefCell<String> = const { std::cell::RefCell::new(String::new()) };
}

fn walk(e: &mut Eye, s: Start, turn: f32, mode: usize) -> (End, Vec3) {
    PATH.with_borrow_mut(String::clear);
    let out = SIDES[s.side].1;
    let (sin, cos) = turn.to_radians().sin_cos();
    let way = Vec3::new(out.x * cos - out.z * sin, 0.0, out.x * sin + out.z * cos);
    let mut w = Walker::new(s.feet + Vec3::Y * (EYES + 0.05), Vec3::ZERO);
    let (mut best, mut since, mut high, mut air) = (f32::MIN, 0.0, s.feet.y, 0u32);
    // LONG=seconds instead of 25.
    let long: f32 = std::env::var("LONG").map_or(25.0, |s| s.parse().expect("LONG=seconds"));
    let letgo: f32 = std::env::var("LETGO").map_or(f32::MAX, |s| s.parse().expect("LETGO=seconds"));
    for k in 0..(long / DT) as u32 {
        if k % 30 == 0 {
            let f = w.feet();
            PATH.with_borrow_mut(|p| *p += &format!("{:.4},{:.4},{:.4};", f.x, f.y, f.z));
        }
        // (a glide opens with a second press in the air that is held)
        air = if w.stands_on().is_some() { 0 } else { air + 1 };
        let press = mode == 2 && k > 20 && k.is_multiple_of(45) || mode == 3 && (k > 20 && k.is_multiple_of(30) && air == 0 || air == 15);
        // LETGO=seconds: from then on no key is pressed, and standing still doesn't end it.
        if k as f32 * DT >= letgo {
            e.go(&mut w, Vec3::ZERO, false, false, false);
        } else {
            e.go(&mut w, way, mode > 0, press, mode == 3 && air >= 15);
        }
        let f = w.feet();
        // TRACE=1: where they are four times a second, and what is within a metre of them on each side.
        if std::env::var_os("TRACE").is_some() && k % 15 == 0 {
            let at = f + Vec3::Y * 0.9;
            let hits: Vec<String> = [Vec3::X, Vec3::NEG_X, Vec3::Z, Vec3::NEG_Z, Vec3::Y, Vec3::NEG_Y]
                .iter()
                .filter_map(|d| e.touch.sweep(&e.near, &Body::ball(0.3), at, *d).map(|h| format!("{d:.0} {:.2} m facing {:.2}", h.part, h.normal)))
                .collect();
            println!("      T {:.2} {:.3} {:.3} {:.3} | stands {} | {}", k as f32 * DT, f.x, f.y, f.z, w.stands_on().is_some(), hits.join("; "));
        }
        if w.counts.rescued + w.counts.freed > 0 {
            let tell = std::env::var_os("ONLY").is_some();
            if tell {
                println!("      put back after {:.2} s to {f:.2}", k as f32 * DT);
            }
            for n in 1..=(after() / DT).round() as u32 {
                let before = w.counts.rescued + w.counts.freed;
                e.go(&mut w, Vec3::ZERO, false, false, false);
                if tell && (w.counts.rescued + w.counts.freed > before || n % 120 == 0) {
                    println!("      {:.1} s later at {:.2}, stands: {}, put back {} times", n as f32 * DT, w.feet(), w.stands_on().is_some(), w.counts.rescued + w.counts.freed);
                }
            }
            return (if w.stands_on().is_some() { End::PutBack } else { End::PutBackInAir }, w.feet());
        }
        if f.x.abs().max(f.z.abs()) > LINE + 0.05 {
            let along = if f.x.abs() > f.z.abs() { f.z } else { f.x };
            let end = match f.y {
                y if y < -0.8 => End::Below,
                y if y > 2.2 => End::Above,
                _ if along.abs() < 6.0 => End::RoadAtGate,
                _ => End::RoadElsewhere,
            };
            return (end, f);
        }
        let far = split(s.side, f).0;
        if far > best + 0.25 || (f.y - high).abs() > 1.0 {
            (best, since, high) = (best.max(far), 0.0, f.y);
        }
        since += DT;
        if since > 2.5 && letgo == f32::MAX {
            e.last = Some(w);
            return (if f.y < s.feet.y - 3.0 { End::FallsAndStands } else { End::Stops }, f);
        }
    }
    (End::StillOn, w.feet())
}

/// Whether and after how many seconds somebody comes out of a gap, and whether the engine helped.
fn leaves(e: &mut Eye, side: usize, from: Vec3) -> Option<(f32, bool)> {
    let mut found: Option<(f32, bool)> = None;
    for first in 0..4 {
        let mut w = Walker::new(from + Vec3::Y * (EYES + 0.05), Vec3::ZERO);
        for k in 0..(60.0 / DT) as u32 {
            let (n, t) = (k / 210 + first * 4, k % 210);
            let (s, c) = (n as f32 * std::f32::consts::TAU * 5.0 / 16.0).sin_cos();
            e.go(&mut w, Vec3::new(c, 0.0, s), true, n % 2 == 1 && t % 50 == 10, false);
            let (out, along) = split(side, w.feet());
            let helped = w.counts.rescued + w.counts.freed + w.counts.led > 0;
            if w.stands_on().is_some() && (w.feet().y > -1.5 || !(248.0..276.0).contains(&out) || along.abs() > 6.0) {
                let now = (k as f32 * DT, helped);
                if found.is_none_or(|f| (now.1, now.0) < (f.1, f.0)) {
                    found = Some(now);
                }
                break;
            }
        }
    }
    found
}

/// The keys of `walk` until the engine puts them back for the first time, or for so long.
fn until_back(e: &mut Eye, mut w: Walker, way: Vec3, mode: usize, long: f32) -> (Option<f32>, Walker) {
    let mut air = 0u32;
    for k in 0..(long / DT) as u32 {
        air = if w.stands_on().is_some() { 0 } else { air + 1 };
        let press = mode == 2 && k > 20 && k.is_multiple_of(45) || mode == 3 && (k > 20 && k.is_multiple_of(30) && air == 0 || air == 15);
        e.go(&mut w, way, mode > 0, press, mode == 3 && air >= 15);
        if w.counts.rescued + w.counts.freed > 0 {
            return (Some(k as f32 * DT), w);
        }
    }
    (None, w)
}

/// LEAVE=1 beside SAME: 48 ways on from the end of a walk, by the very walker that got no farther there: up to 10 s to one of 16
/// sides, walking, running and jumping or gliding, until 3 m away or put back, then a minute without a key.
fn leaves_from(e: &mut Eye, end: Walker) -> String {
    let (at, puts) = (end.feet(), end.counts.rescued + end.counts.freed);
    let (mut n, mut ends) = ([[0u32; 5]; 3], String::new());
    for way in 0..48u32 {
        let (mode, side) = ((way / 16) as usize, way % 16);
        let (s, c) = (side as f32 * std::f32::consts::FRAC_PI_8).sin_cos();
        let (mut w, mut air) = (end, 0u32);
        for k in 0..(10.0 / DT) as u32 {
            air = if w.stands_on().is_some() { 0 } else { air + 1 };
            let press = mode == 1 && k.is_multiple_of(45) || mode == 2 && (k.is_multiple_of(30) && air == 0 || air == 15);
            e.go(&mut w, Vec3::new(c, 0.0, s), mode > 0, press, mode == 2 && air >= 15);
            if w.counts.rescued + w.counts.freed > puts || w.feet().distance(at) > 3.0 {
                break;
            }
        }
        let mut firm = 0u32;
        for _ in 0..(60.0 / DT) as u32 {
            e.go(&mut w, Vec3::ZERO, false, false, false);
            firm = if w.stands_on().is_some() { firm + 1 } else { 0 };
        }
        let fate = match (w.counts.rescued + w.counts.freed > puts, w.feet().distance(at) < 3.0, firm >= 120) {
            (true, _, true) => 0,
            (false, true, _) => 1,
            (false, false, true) if w.feet().y > at.y - 3.0 => 2,
            (false, false, true) => 3,
            _ => 4,
        };
        n[mode][fate] += 1;
        if fate == 2 || fate == 3 {
            let (all, f) = (format!("{w:?}"), w.feet());
            let up = all.find(" ground: Some(Vec3(").and_then(|i| all[i + 19..].split(", ").nth(1).map(|y| y.to_string())).unwrap_or("none".to_string());
            ends += &format!("{:.1},{:.1},{:.1}/{up}/{};", f.x, f.y, f.z, all.contains(" settled: true"));
        }
    }
    let mut still = (end, 0u32);
    for _ in 0..(60.0 / DT) as u32 {
        e.go(&mut still.0, Vec3::ZERO, false, false, false);
        still.1 = if still.0.stands_on().is_some() { still.1 + 1 } else { 0 };
    }
    let all = format!("{end:?}");
    let ground = all.find(" ground: ").map_or("-", |i| &all[i + 9..(i + 70).min(all.len())]);
    format!(
        "LEAVE walk/jump/glide: put back {}/{}/{} stays {}/{}/{} away {}/{}/{} deeper {}/{}/{} else {}/{}/{} | no key: moved {:.1} puts {} stands {} | ground {ground} | ENDS {ends}",
        n[0][0], n[1][0], n[2][0], n[0][1], n[1][1], n[2][1], n[0][2], n[1][2], n[2][2], n[0][3], n[1][3], n[2][3], n[0][4], n[1][4], n[2][4],
        still.0.feet().distance(at),
        still.0.counts.rescued + still.0.counts.freed - puts,
        still.1 >= 120
    )
}

/// Whoever was put back does nothing for a minute: how often they are put back again, how often of that in the last ten
/// seconds, and whether they stand then.
fn does_nothing(e: &mut Eye, mut w: Walker) -> (u32, u32, bool, Vec3, f32) {
    let (began, mut late) = (w.counts.rescued + w.counts.freed, 0);
    let mut since = 0;
    for k in 0..(60.0 / DT) as u32 {
        if k == (50.0 / DT) as u32 {
            late = w.counts.rescued + w.counts.freed;
        }
        e.go(&mut w, Vec3::ZERO, false, false, false);
        if w.stands_on().is_none() {
            since = k + 1;
        }
    }
    let all = w.counts.rescued + w.counts.freed;
    (all - began, all - late, w.stands_on().is_some(), w.feet(), if w.stands_on().is_some() { since as f32 * DT } else { f32::INFINITY })
}

/// The same with keys, to one of 16 sides, for a minute: after how long they stand for two seconds on end, and where.
fn gets_out(e: &mut Eye, mut w: Walker, side: usize, mode: usize) -> Option<(f32, Vec3)> {
    let (sin, cos) = (side as f32 * std::f32::consts::FRAC_PI_8).sin_cos();
    let (mut air, mut firm) = (0u32, 0u32);
    let mut puts = w.counts.rescued + w.counts.freed;
    for k in 0..(60.0 / DT) as u32 {
        air = if w.stands_on().is_some() { 0 } else { air + 1 };
        let press = mode == 2 && k.is_multiple_of(45) || mode == 3 && (k.is_multiple_of(30) && air == 0 || air == 15);
        // Once they stand they let go, or they would run off the next edge.
        let way = if firm > 0 { Vec3::ZERO } else { Vec3::new(cos, 0.0, sin) };
        e.go(&mut w, way, firm == 0, press && firm == 0, mode == 3 && air >= 15);
        let now = w.counts.rescued + w.counts.freed;
        firm = if w.stands_on().is_some() && now == puts { firm + 1 } else { 0 };
        puts = now;
        if firm >= 120 {
            return Some((k as f32 * DT, w.feet()));
        }
    }
    None
}

/// What is round somebody who was put back: every tenth of a second for two seconds without a key, then with a run and a jump
/// to each side in turn, what the walker says of itself and what a body of theirs touches.
fn probe(e: &mut Eye, mut w: Walker) -> String {
    let mut say = String::new();
    for k in 0..(6.0 / DT) as u32 {
        let side = (k / 45) as f32 * std::f32::consts::FRAC_PI_4;
        let way = if k < 120 { Vec3::ZERO } else { Vec3::new(side.cos(), 0.0, side.sin()) };
        e.go(&mut w, way, k >= 120, k >= 120 && k.is_multiple_of(45), false);
        if k < 12 || k.is_multiple_of(15) {
            let (f, person) = (w.feet(), Body::capsule(0.29, TALL));
            let mid = f + Vec3::Y * (TALL * 0.5 + 0.03);
            let (at, wide, down) = w.needs();
            let touches: Vec<String> = [Vec3::X, Vec3::NEG_X, Vec3::Z, Vec3::NEG_Z, Vec3::Y, Vec3::NEG_Y]
                .iter()
                .filter_map(|d| e.touch.sweep(&e.near, &person, mid, *d).map(|h| format!("{d:.0} {:.3} facing {:.2} at {:.2}", h.part, h.normal, h.point)))
                .collect();
            say += &format!(
                "\n     P {:.2} {f:.3} v {:.2} stands {:?} ready {} in something {} out by {:.3} counts {:?} | {}",
                k as f32 * DT,
                w.velocity(),
                w.stands_on(),
                e.touch.ready(&e.near, at, wide, down),
                e.touch.inside(&e.near, f + Vec3::Y * 0.9),
                e.touch.out_of(&e.near, &person, mid),
                w.counts,
                touches.join("; ")
            );
        }
    }
    say
}

/// LOOPS=file: `x,y,z turn mode`: a walk of the rows until it is put back; `spot x,y,z dx,dz mode home`: from that place in the
/// air, where `home` is `x,y,z` or `here`. Then a minute without a key; from a spot also a minute with keys in 48 ways.
fn loops<'a>(list: &str, eye: &(dyn Fn() -> Eye<'a> + Sync)) {
    let v = |s: &str| -> Vec<f32> { s.split(',').map(|n| n.parse().expect("a number")).collect() };
    let lines: Vec<&str> = list.lines().filter(|l| !l.trim().is_empty()).collect();
    let (next, told) = (AtomicUsize::new(0), Mutex::new(std::collections::BTreeMap::new()));
    std::thread::scope(|t| {
        for _ in 0..4 {
            t.spawn(|| {
                while let Some((i, l)) = Some(next.fetch_add(1, Ordering::Relaxed)).and_then(|i| lines.get(i).map(|l| (i, *l))) {
                    let (mut e, p) = (eye(), l.split_whitespace().collect::<Vec<_>>());
                    let is_spot = p[0] == "spot";
                    // (`x,y,z turn mode out`: also the ways out)
                    let ways = is_spot || p.last() == Some(&"out");
                    let n = v(p[usize::from(is_spot)]);
                    let at = Vec3::new(n[0], n[1], n[2]);
                    let got = if is_spot {
                        // (`none`: they never stood anywhere)
                        let (d, home) = (v(p[2]), if p[4] == "none" { None } else if p[4] == "here" { Some(at) } else { Some(Vec3::from_slice(&v(p[4]))) });
                        let w = Walker::new(at + Vec3::Y * EYES, Vec3::ZERO).with_home(home);
                        Some(until_back(&mut e, w, Vec3::new(d[0], 0.0, d[1]), p[3].parse().expect("a mode"), 200.0))
                    } else {
                        let side = if n[0].abs() > n[2].abs() { if n[0] < 0.0 { 2 } else { 3 } } else if n[2] < 0.0 { 0 } else { 1 };
                        let (sin, cos) = p[1].parse::<f32>().expect("degrees").to_radians().sin_cos();
                        let out = SIDES[side].1;
                        let way = Vec3::new(out.x * cos - out.z * sin, 0.0, out.x * sin + out.z * cos);
                        e.floors(n[0], n[2]).into_iter().find(|f| (f.y - n[1]).abs() < 0.02).map(|feet| {
                            until_back(&mut e, Walker::new(feet + Vec3::Y * (EYES + 0.05), Vec3::ZERO), way, p[2].parse().expect("a mode"), 30.0)
                        })
                    };
                    let mut say = match &got {
                        None => format!("LOOP {l} | no floor there"),
                        Some((after, w)) => {
                            let (to, (puts, late, stands, ends, since)) = (w.feet(), does_nothing(&mut e, *w));
                            let word = if late > 0 || !stands { "LOOPS" } else { "stands" };
                            let first = after.map_or(format!("not put back, is at {to:.2}"), |t| format!("put back after {t:.1} s to {to:.2}"));
                            format!("LOOP {l} | {first} | a minute without a key: {word}, put back {puts} times more, {late} in the last 10 s, ends at {ends:.1} | STANDS FROM {since:.1}")
                        }
                    };
                    if let Some((_, w)) = got.filter(|_| ways) {
                        if std::env::var_os("PROBE").is_some() {
                            say += &probe(&mut e, w);
                        }
                        for (mode, name) in [(1, "walking"), (2, "jumping"), (3, "gliding")] {
                            let outs: Vec<(f32, Vec3)> = (0..16).filter_map(|side| gets_out(&mut e, w, side, mode)).collect();
                            let first = outs.iter().min_by(|a, b| a.0.total_cmp(&b.0));
                            say += &format!("\n     {name}: {} of 16 stand within a minute, the first {first:.1?}", outs.len());
                        }
                    }
                    told.lock().unwrap().insert(i, say);
                }
            });
        }
    });
    told.into_inner().unwrap().values().for_each(|l| println!("{l}"));
}

fn main() {
    let path = std::env::args().nth(1).expect("a .wshard");
    let list = std::env::args().nth(2);
    let file = zone::Zone::open(&path);
    let solid = file.solid();
    let pages: Pages = (0..file.pages.len())
        .map(|p| {
            let mut page = Box::new([0u32; SLOT]);
            solid.unpack(p, &file.pages[p], &mut page).expect("a page");
            page
        })
        .collect();
    println!("{path}: {} solid pages", pages.len());
    let round = if std::env::var_os("ALONE").is_some() { 0 } else { 1 };
    let mut near: Vec<Near> = (-round..=round)
        .flat_map(|x| (-round..=round).map(move |z| Near { zone: 0, at: Vec3::new(x as f32, 0.0, z as f32) * CELL }))
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let eye = || {
        let mut touch = Touch::new();
        beside::put(&mut touch, 0, &path);
        Eye { near: near.clone(), touch, pages: &pages, tables: file.tables(), steps: 0, last: None }
    };
    // SAME=file: each walk with an eye of its own, so that none depends on the one before: its end, where, and after how many steps.
    if let Ok(list) = std::env::var("SAME") {
        let text = std::fs::read_to_string(list).expect("the walks");
        let lines: Vec<&str> = text.lines().collect();
        let (next, told) = (AtomicUsize::new(0), Mutex::new(vec![String::new(); lines.len()]));
        std::thread::scope(|t| {
            for _ in 0..4 {
                t.spawn(|| {
                    while let Some((i, l)) = Some(next.fetch_add(1, Ordering::Relaxed)).and_then(|i| lines.get(i).map(|l| (i, *l))) {
                        let p: Vec<&str> = l.split_whitespace().collect();
                        let n: Vec<f32> = p[0].split(',').map(|n| n.parse().expect("a number")).collect();
                        let side = if n[0].abs() > n[2].abs() { if n[0] < 0.0 { 2 } else { 3 } } else if n[2] < 0.0 { 0 } else { 1 };
                        let mut e = eye();
                        let say = match e.floors(n[0], n[2]).into_iter().find(|f| (f.y - n[1]).abs() < 0.02) {
                            None => "no floor".to_string(),
                            Some(feet) => {
                                let (end, at) = walk(&mut e, Start { side, along: 0.0, feet }, p[1].parse().expect("degrees"), p[2].parse().expect("a mode"));
                                let say = format!("{end:?} {:.3},{:.3},{:.3} {}", at.x, at.y, at.z, e.steps);
                                let path = PATH.with_borrow(String::clone);
                                match e.last.take().filter(|_| std::env::var_os("LEAVE").is_some()) {
                                    Some(w) => format!("{say} {}", leaves_from(&mut e, w)),
                                    None => format!("{say}\nPATH {l} {path}"),
                                }
                            }
                        };
                        told.lock().unwrap()[i] = format!("{l} {say}");
                    }
                });
            }
        });
        told.into_inner().unwrap().iter().for_each(|l| println!("SAME {l}"));
        return;
    }
    if let Ok(list) = std::env::var("LOOPS") {
        loops(&std::fs::read_to_string(list).expect("the list"), &eye);
        return;
    }
    // ONLY=file: only these walks (x,y,z turn mode), each three times from a fresh start, then three times after a look at another place 40, 80 and 120 m aside, so that other pages come first.
    if let Ok(only) = std::env::var("ONLY") {
        for l in std::fs::read_to_string(only).expect("the walks").lines() {
            let p: Vec<&str> = l.split_whitespace().collect();
            let n: Vec<f32> = p[0].split(',').map(|n| n.parse().expect("a number")).collect();
            let (turn, mode): (f32, usize) = (p[1].parse().expect("degrees"), p[2].parse().expect("0 to 3"));
            println!("WALK {l}");
            for run in 0..if std::env::var_os("TRACE").is_some() { 1 } else { 6 } {
                let mut e = eye();
                if run > 2 {
                    let by = 40.0 * (run - 2) as f32;
                    e.floors(n[0] - by * n[0].signum(), n[2] - by * n[2].signum());
                }
                let near_side = if n[0].abs() > n[2].abs() { if n[0] < 0.0 { 2 } else { 3 } } else if n[2] < 0.0 { 0 } else { 1 };
                let Some(feet) = e.floors(n[0], n[2]).into_iter().find(|f| (f.y - n[1]).abs() < 0.02) else {
                    println!("    run {run}: no floor there");
                    continue;
                };
                let (end, at) = walk(&mut e, Start { side: near_side, along: 0.0, feet }, turn, mode);
                println!("    {} {run}: {end:?} at {at:.2}", if run > 2 { "OTHER ORDER" } else { "fresh" });
            }
        }
        return;
    }
    let threads: usize = std::env::var("THREADS").map_or(4, |n| n.parse().expect("a number"));
    // Every 3 m along each side, every half metre at the gates, three rows, 2, 10 and 22 m inside the line.
    let mut columns = vec![];
    let behind = std::env::var_os("OPEN").is_some();
    // BACKS=32,45: other rows, so many metres inside the line.
    let backs: Vec<f32> = std::env::var("BACKS").map_or(vec![2.0, 10.0, 22.0], |b| b.split(',').map(|n| n.parse().expect("metres")).collect());
    let only = std::env::var("SIDE").ok(); // SIDE=north: only that one
    for (side, (name, out)) in SIDES.iter().enumerate() {
        if only.as_ref().is_some_and(|o| o != name) {
            continue;
        }
        let mut along: Vec<f32> = (-93..=93).map(|n| n as f32 * 3.0).collect();
        along.extend((-24..=24).map(|n| n as f32 * 0.5 + 0.1));
        for a in along {
            for back in if behind { vec![-1.5] } else { backs.clone() } {
                let at = *out * (LINE - back) + (if side < 2 { Vec3::X } else { Vec3::Z }) * a;
                columns.push((side, a, at));
            }
        }
    }
    let (next, starts) = (AtomicUsize::new(0), Mutex::new(vec![]));
    std::thread::scope(|t| {
        for _ in 0..threads {
            t.spawn(|| {
                let mut e = eye();
                while let Some(&(side, along, at)) = columns.get(next.fetch_add(1, Ordering::Relaxed)) {
                    let found = e.floors(at.x, at.z);
                    starts.lock().unwrap().extend(found.into_iter().map(|feet| Start { side, along, feet }));
                }
            });
        }
    });
    let mut starts = starts.into_inner().unwrap();
    starts.sort_by(|a, b| (a.side, a.along, a.feet.to_array()).partial_cmp(&(b.side, b.along, b.feet.to_array())).unwrap());
    println!("{} columns, {} places to stand on", columns.len(), starts.len());
    let (next, ends) = (AtomicUsize::new(0), Mutex::new(vec![]));
    std::thread::scope(|t| {
        for _ in 0..threads {
            t.spawn(|| {
                let mut e = eye();
                while let Some(&s) = starts.get(next.fetch_add(1, Ordering::Relaxed)) {
                    let mut mine = vec![];
                    for turn in [0.0, 30.0, -30.0, 60.0, -60.0] {
                        for mode in 0..4 {
                            let (end, at) = walk(&mut e, s, turn, mode);
                            mine.push((s, turn, mode, end, at));
                        }
                    }
                    ends.lock().unwrap().extend(mine);
                }
            });
        }
    });
    let ends = ends.into_inner().unwrap();
    let mut text = String::new();
    // ALL=file: every walk with its end, to lay two files side by side.
    if let Ok(all) = std::env::var("ALL") {
        let mut rows: Vec<String> = ends.iter().map(|(s, turn, mode, end, at)| format!("{:.2},{:.2},{:.2} {turn} {mode} {end:?} {:.2},{:.2},{:.2}", s.feet.x, s.feet.y, s.feet.z, at.x, at.y, at.z)).collect();
        rows.sort();
        std::fs::write(all, rows.join("\n")).expect("the walks");
    }
    for (side, (name, _)) in SIDES.iter().enumerate() {
        if only.as_ref().is_some_and(|o| o != name) {
            continue;
        }
        let mut how: BTreeMap<End, u32> = BTreeMap::new();
        let mut deep: BTreeMap<i32, u32> = BTreeMap::new();
        let mut spots: BTreeMap<(End, i32, i32), Spot> = BTreeMap::new();
        for &(s, turn, mode, end, at) in ends.iter().filter(|e| e.0.side == side) {
            *how.entry(end).or_default() += 1;
            if matches!(end, End::FallsAndStands) {
                *deep.entry((at.y / 10.0).floor() as i32 * 10).or_default() += 1;
            }
            if matches!(end, End::Below | End::Above | End::StillOn) {
                let along = if at.x.abs() > at.z.abs() { at.z } else { at.x };
                spots.entry((end, along.round() as i32, at.y.round() as i32)).or_insert((0, s, turn, mode, at)).0 += 1;
            }
        }
        let places = starts.iter().filter(|s| s.side == side).count();
        println!("{name}: {places} places, {} walks: {how:?}", places * 20);
        println!("  falls and stands on its own ground at a height of (from, walks): {deep:?}");
        println!("  spots over the line but not on the road, or without an end: {}", spots.len());
        for ((end, along, _), (n, s, turn, mode, at)) in &spots {
            let l = format!("{name} {end:?} at {along} along, ends {at:.2}, {n} walks, first from {:.2} turned {turn}, {}\n", s.feet, ["walking", "running", "running and jumping", "gliding"][*mode]);
            text.push_str(&l);
        }
        // The gaps: each place there once.
        let mut held: BTreeMap<[i32; 3], Vec3> = BTreeMap::new();
        for (_, _, _, _, at) in ends.iter().filter(|e| e.0.side == side && matches!(e.3, End::FallsAndStands | End::Stops) && gap(side, e.4)) {
            held.entry([at.x.round() as i32, at.y.round() as i32, at.z.round() as i32]).or_insert(*at);
        }
        let mut e = eye();
        let out: Vec<_> = held.values().map(|at| (*at, leaves(&mut e, side, *at))).collect();
        let alone = out.iter().filter(|o| matches!(o.1, Some((_, false)))).count();
        let helped = out.iter().filter(|o| matches!(o.1, Some((_, true)))).count();
        let slow = out.iter().filter_map(|o| o.1).map(|o| o.0).fold(0.0, f32::max);
        println!("  gaps beside the bridge: {} places where a walk ends, {alone} out by themselves, {helped} led out or put back by the engine, {} not within 60 s, slowest {slow:.1} s", out.len(), out.len() - alone - helped);
        for (at, _) in out.iter().filter(|o| o.1.is_none()) {
            println!("    NOT OUT of {at:.2}");
        }
    }
    if let Some(list) = list {
        std::fs::write(list, text).expect("the list");
    }
}
