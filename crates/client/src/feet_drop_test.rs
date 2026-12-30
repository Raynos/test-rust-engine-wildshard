//! How long it takes from the key F to the ground in a cooked zone, of either form that zone files have, and whether
//! all who fall there land on it: not through it, not put back, and not for ever in the air.
//! `ZONES=a.wshard,b.wshard cargo test --release -p client drops_in_zones -- --ignored --nocapture`

use bytemuck::cast_slice;
use format::solid::SLOT;
use glam::Vec3;
use touch::{Ask, EYES, Wish};

use super::{Feet, Way, ask_of, ticket};
use crate::camera::WorldPos;
use crate::layout::Place;

#[allow(dead_code)] // Nothing moves here.
#[path = "../../physics/examples/zone/mod.rs"]
mod file;

const DT: f32 = 1.0 / 60.0;
/// Whoever is in the air for so many seconds doesn't land.
const LONGEST: f32 = 30.0;
/// As wide as their feet are, and half as wide as what goes their way again to see what they went through.
const WIDE: f32 = 0.3;
const THIN: f32 = 0.02;
/// Known: whoever falls so far onto such a place, x and z, hangs in the air. Anything else is a fault.
const HANGS: &str = include_str!("../../../zones/hangs.txt");

/// Those of the zone in this file: x and z, and how high they fall from.
fn hangs_in(path: &str) -> Vec<([f32; 2], f32)> {
    let places = HANGS.lines().filter(|l| !l.is_empty() && !l.starts_with('#')).filter_map(|l| l.split_once(' '));
    let own = places.filter(|(zone, _)| path.contains(zone));
    let numbers = own.map(|(_, at)| at.split(' ').map(|n| n.parse().expect("a number in hangs.txt")).collect::<Vec<f32>>());
    numbers.map(|n| ([n[0], n[1]], n[2])).collect()
}

/// Places all over a zone from which they fall.
const PLACES: u32 = 40;

struct Zone {
    tables: Vec<u32>,
    pages: Vec<Vec<u32>>,
}

fn read(path: &str) -> Zone {
    let file = file::Zone::open(path);
    let solid = file.solid();
    let page = |(i, stored): (usize, &Vec<u8>)| {
        let mut out = [0u32; SLOT];
        solid.unpack(i, stored, &mut out).unwrap();
        out.to_vec()
    };
    Zone {
        tables: cast_slice(file.tables()).to_vec(),
        pages: file.pages.iter().enumerate().map(page).collect(),
    }
}

struct Page<'a> {
    zone: &'a Zone,
    feet: Feet,
    at: WorldPos,
    velocity: Vec3,
    wait: f32,
    now: f32,
    under_way: Vec<(f32, u32)>,
}

impl Page<'_> {
    fn frame(&mut self, calm: bool) {
        self.now += DT;
        let now = self.now;
        let (come, stay): (Vec<_>, Vec<_>) = std::mem::take(&mut self.under_way)
            .into_iter()
            .partition(|a| a.0 <= now);
        self.under_way = stay;
        for (_, ticket) in come {
            let bytes: &[u8] = match ask_of(ticket) {
                Ask::Tables { .. } => cast_slice(&self.zone.tables),
                Ask::Page { page, .. } => cast_slice(&self.zone.pages[page as usize]),
            };
            let fill = |to: &mut [u8]| to.copy_from_slice(bytes);
            self.feet.arrived(ticket, Some(bytes.len()), fill);
        }
        // The zone with itself on each side.
        let places: Vec<Place> = (-1..=1)
            .flat_map(|x| (-1..=1).map(move |z| [x, z]))
            .map(|cell| Place { cell, kind: 0 })
            .collect();
        let mut new = vec![];
        self.feet
            .load(&places, self.at, self.velocity, calm, DT, &mut |a, _| {
                new.push(ticket(a))
            });
        if self.feet.idle() {
            let send = &mut |a, _| new.push(ticket(a));
            self.feet
                .look_below(&places, self.at, self.velocity, 50.0, calm, send);
            self.at = self.at.moved(self.velocity * DT);
        }
        let due = now + self.wait;
        self.under_way.extend(new.into_iter().map(|t| (due, t)));
        if self.feet.way == Way::Walking {
            self.at = self
                .feet
                .walk(self.at, Wish::default(), 0.0, None, DT, || 0.0);
            self.velocity = self.feet.velocity();
        } else if !self.feet.idle() {
            self.feet.fly(self.at, Vec3::ZERO);
        }
    }
}

impl<'a> Page<'a> {
    fn new(zone: &'a Zone, at: Vec3, wait: f32) -> Page<'a> {
        Page {
            zone,
            feet: Feet::default(),
            at: WorldPos::new([0, 0], at),
            velocity: Vec3::ZERO,
            wait,
            now: 0.0,
            under_way: vec![],
        }
    }
}

/// Where the highest ground is at a place, if there is any.
fn ground(zone: &Zone, x: f32, z: f32) -> Option<Vec3> {
    let mut p = Page::new(zone, Vec3::new(x, 60.0, z), 0.0);
    p.feet.set(Way::Solid, p.at, Vec3::ZERO);
    (0..600).for_each(|_| p.frame(true));
    let hit = p
        .feet
        .sweep(0.3, Vec3::new(x, 200.0, z), Vec3::Y * -250.0)?;
    Some(Vec3::new(x, hit.point.y, z))
}

#[derive(Clone, Copy)]
struct Case {
    name: &'static str,
    /// Their feet are so far over the ground.
    high: f32,
    /// All that is near is here before the key, or it comes after `wait` seconds, one at a time.
    all: bool,
    wait: f32,
    speed: Vec3,
    /// They flew there low for four seconds.
    low: bool,
}

struct Fall {
    moves: Option<f32>,
    lands: Option<f32>,
    top: f32,
    held: u32,
    /// Metres down, each 0.25 s.
    track: Vec<f32>,
    /// Pages that were there before the key.
    pages: u32,
    put_back: u32,
    /// At the end: metres aside from where they began, and over the ground there.
    aside: f32,
    over: f32,
    /// The middle of their feet went through something solid, which may have come only later.
    through: bool,
}

impl Fall {
    /// Whoever flew aside may miss an island. All others have ground under them.
    fn fault(&self, case: &Case) -> Option<String> {
        if case.speed.with_y(0.0) != Vec3::ZERO {
            return None;
        }
        match self {
            Fall { lands: None, .. } => Some("doesn't land".into()),
            f if f.put_back > 0 => Some("is put back".into()),
            // Off an edge or a steep side that the ball in `ground` stays on, they slide to what is lower beside it.
            f if f.aside < 1.0 && f.over < -1.0 && f.through => {
                Some(format!("is {:.1} m under it", -f.over))
            }
            _ => None,
        }
    }
}

fn fall(zone: &Zone, ground: Vec3, case: &Case) -> Fall {
    let from = ground + Vec3::Y * (case.high + EYES);
    let mut p = Page::new(zone, from, case.wait);
    if case.all {
        p.feet.set(Way::Solid, p.at, Vec3::ZERO);
        (0..1200).for_each(|_| p.frame(true));
    }
    let mut pages = 0;
    if case.low {
        p.velocity = Vec3::X * 20.0;
        p.at = p.at.moved(p.velocity * -4.0);
        (0..240).for_each(|_| p.frame(true));
        p.at = WorldPos::new([0, 0], from);
        pages = p.feet.stats().pages;
    }
    p.velocity = case.speed;
    p.feet.set(Way::Walking, p.at, case.speed);
    let (mut moves, mut lands, mut top, mut track) = (None, None, 0.0f32, vec![]);
    let middle = |p: &Page| p.at.pos - Vec3::Y * (EYES - WIDE);
    let mut way = vec![middle(&p)];
    for i in 1..(LONGEST / DT) as u32 {
        p.frame(case.all);
        way.push(middle(&p));
        let y = p.at.pos.y - from.y;
        top = top.max(y);
        if y < -0.05 && moves.is_none() {
            moves = Some(i as f32 * DT);
        }
        if i % 15 == 0 {
            track.push(y);
        }
        if p.feet.stands() {
            lands = Some(i as f32 * DT);
            break;
        }
    }
    let [held, put_back] = p.feet.counts();
    let by = p.at.pos - from;
    let through = (way.windows(2)).any(|w| p.feet.sweep(THIN, w[0], w[1] - w[0]).is_some());
    Fall {
        moves,
        lands,
        top,
        held,
        track,
        pages,
        put_back,
        aside: by.with_y(0.0).length(),
        over: by.y + case.high,
        through,
    }
}

/// Always the same places, up to 230 m from the middle.
fn places() -> impl Iterator<Item = [f32; 2]> {
    let mut luck = 0x9e37_79b9u32;
    let mut dice = move || {
        luck ^= luck << 13;
        luck ^= luck >> 17;
        luck ^= luck << 5;
        (luck >> 8) as f32 / (1 << 24) as f32 * 460.0 - 230.0
    };
    (0..PLACES).map(move |_| [dice(), dice()])
}

#[test]
#[ignore = "needs ZONES"]
fn drops_in_zones() {
    let zones = std::env::var("ZONES").expect("ZONES, with commas between the files");
    let mut faults = vec![];
    for path in zones.split(',') {
        let zone = read(path);
        println!("{path}: {} pages", zone.pages.len());
        let known = hangs_in(path);
        let mut hung = vec![0; known.len()];
        let mut note = |case: &Case, at: Vec3, fall: &Fall| {
            let Some(why) = fall.fault(case) else { return };
            let is_here = |&([x, z], high): &([f32; 2], f32)| {
                high == case.high && Vec3::new(at.x - x, 0.0, at.z - z).length() < 0.1
            };
            if fall.lands.is_none() || fall.put_back > 0 {
                if let Some(i) = known.iter().position(is_here) {
                    hung[i] += 1;
                    return;
                }
            }
            let Case { high, name, .. } = case;
            let fault = format!("{path}: over {at:.1}, {high} m high, {name}: {why}");
            println!("  FAULT {fault}");
            faults.push(fault);
        };
        how_long(&zone, &mut note);
        all_over(&zone, &mut note);
        for (([x, z], high), hung) in known.into_iter().zip(hung) {
            if hung > 0 {
                println!("  KNOWN: over {x} {z}, {high} m high, {hung} falls hang in the air or are taken out of there, see zones/hangs.txt");
                continue;
            }
            let fault = format!("{path}: over {x} {z}, {high} m high: nobody hangs there any more, take it out of zones/hangs.txt");
            println!("  FAULT {fault}");
            faults.push(fault);
        }
    }
    assert!(faults.is_empty(), "{} faults: {faults:#?}", faults.len());
}

/// Four places near the middle, in all ways that somebody comes there.
fn how_long(zone: &Zone, note: &mut impl FnMut(&Case, Vec3, &Fall)) {
    let near = [[0.0, 0.0], [40.0, 30.0], [-60.0, 20.0], [25.0, -70.0]];
    let near: Vec<Vec3> = (near.iter())
        .filter_map(|&[x, z]| ground(zone, x, z))
        .collect();
    println!("  from  speed   shapes       moves  lands  rises  held  way down, m, each 0.25 s");
    let case = |name, wait, speed| Case {
        name,
        high: 0.0,
        all: wait == 0.0,
        wait,
        speed,
        low: name.starts_with("low"),
    };
    let cases = [
        case("here", 0.0, Vec3::ZERO),
        case("here", 0.0, Vec3::Y * 60.0),
        case("here", 0.0, Vec3::X * 60.0),
        case("0.03 s", 0.03, Vec3::ZERO),
        case("0.15 s", 0.15, Vec3::ZERO),
        case("0.5 s", 0.5, Vec3::ZERO),
        case("low 0.15 s", 0.15, Vec3::ZERO),
        case("low 0.5 s", 0.5, Vec3::ZERO),
    ];
    for high in [5.0f32, 20.0, 60.0, 200.0] {
        for case in cases {
            let case = Case { high, ..case };
            let falls: Vec<Fall> = near.iter().map(|&at| fall(zone, at, &case)).collect();
            falls
                .iter()
                .zip(&near)
                .for_each(|(f, &at)| note(&case, at, f));
            let Some(first) = falls.first() else { continue };
            let mean =
                |of: &dyn Fn(&Fall) -> f32| falls.iter().map(of).sum::<f32>() / falls.len() as f32;
            let track = first.track.iter().take(14).map(|y| format!("{y:.0}"));
            let way = match case.speed {
                s if s.y > 0.0 => "up 60",
                s if s.x > 0.0 => "on 60",
                _ => "none",
            };
            let pages = falls.iter().map(|f| f.pages).max().unwrap_or(0);
            println!(
                "  {high:4.0}  {way:6}  {:10}  {:5.2}  {:5.2}  {:5.1}  {:4.0}  {}{}",
                case.name,
                mean(&|f| f.moves.unwrap_or(LONGEST)),
                mean(&|f| f.lands.unwrap_or(LONGEST)),
                mean(&|f| f.top),
                mean(&|f| f.held as f32),
                track.collect::<Vec<_>>().join(" "),
                if pages > 0 {
                    format!(
                        ", {pages} pages before, {} KB",
                        pages * SLOT as u32 * 4 / 1024
                    )
                } else {
                    String::new()
                }
            );
        }
    }
}

/// Falls from all over the zone, with everything here and with pages that come later than the shortest fall takes.
fn all_over(zone: &Zone, note: &mut impl FnMut(&Case, Vec3, &Fall)) {
    let (mut falls, mut bare, mut longest) = (0, 0, 0.0f32);
    for [x, z] in places() {
        let Some(at) = ground(zone, x, z) else {
            bare += 1;
            continue;
        };
        for high in [5.0f32, 60.0] {
            for (name, wait) in [("here", 0.0), ("0.5 s", 0.5)] {
                let case = Case {
                    name,
                    high,
                    all: wait == 0.0,
                    wait,
                    speed: Vec3::ZERO,
                    low: false,
                };
                let f = fall(zone, at, &case);
                note(&case, at, &f);
                falls += 1;
                longest = longest.max(f.lands.unwrap_or(LONGEST));
            }
        }
    }
    println!(
        "  {falls} falls from {} of {PLACES} places, {bare} have no ground; the longest took {longest:.2} s",
        PLACES - bare
    );
    assert!(falls > 0, "no ground anywhere");
}

/// Whoever flew into a hill with noclip and gets off there, on foot or onto something, falls out below it: how long it
/// takes until they stand on the ground again, and how deep they came.
#[test]
#[ignore = "needs ZONES"]
fn starts_inside_a_hill() {
    let zones = std::env::var("ZONES").expect("ZONES, with commas between the files");
    let mut faults = 0;
    for path in zones.split(',') {
        let zone = read(path);
        let winds = std::fs::read_to_string(std::path::Path::new(path).with_extension("winds"));
        println!("{path}");
        let mut found = 0;
        for [x, z] in places() {
            let Some(top) = ground(&zone, x, z) else {
                continue;
            };
            let from = top - Vec3::Y * 8.0;
            let mut p = Page::new(&zone, from + Vec3::Y * EYES, 0.0);
            p.feet.set(Way::Solid, p.at, Vec3::ZERO);
            (0..1200).for_each(|_| p.frame(true));
            // Nothing in the hill there that they could stand on.
            if p.feet.sweep(0.3, from, Vec3::Y * -60.0).is_some() {
                continue;
            }
            found += 1;
            for (name, mount) in [
                ("on foot", None),
                ("board", Some(&touch::BOARD)),
                ("horse", Some(&touch::HORSE)),
            ] {
                let mut p = Page::new(&zone, from + Vec3::Y * EYES, 0.1);
                (0..120).for_each(|_| p.frame(true));
                if let Ok(text) = &winds {
                    p.feet
                        .put_winds(0, touch::Winds::read(text).expect("its winds"));
                }
                p.feet.set(Way::Walking, p.at, Vec3::ZERO);
                p.feet.mount(mount);
                let (mut low, mut secs, mut stood) = (0.0f32, 0.0, 0.0);
                while secs < LONGEST && stood < 1.0 {
                    p.frame(false);
                    secs += DT;
                    low = low.min(p.at.pos.y - from.y - EYES);
                    stood = if p.feet.stands() { stood + DT } else { 0.0 };
                }
                let up = p.at.pos.y - EYES - top.y;
                // From the top of a steep rock they may slide down its side.
                let near = &p.feet.near[..p.feet.count];
                let touch = p.feet.touch.as_ref().unwrap();
                let inside = touch.inside(near, p.at.pos - Vec3::Y * 0.8);
                let fault = stood < 1.0 || inside || secs - stood > 7.0;
                faults += u32::from(fault);
                println!(
                    "  {top:.0} {name}: stands after {:.1} s, came {:.0} m down, now {up:.1} m over the ground, put back {}{}",
                    secs - stood,
                    -low,
                    p.feet.counts()[1],
                    if fault { "  FAULT" } else { "" }
                );
            }
            if found == 3 {
                break;
            }
        }
        assert!(found > 0, "{path}: no hill that is hollow");
    }
    assert_eq!(faults, 0);
}
