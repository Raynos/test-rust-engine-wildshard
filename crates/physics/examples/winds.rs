//! Sends somebody through every wind of a zone, on foot and on the board, and says where they come out:
//! `cargo run --release -p physics --example winds -- zone.wshard zone.winds [places]`
//!
//! With `WATER=zone.water` there is water, too, and whoever swims has come to rest.
//!
//! `places` has a line for each island: its name, x, y, z and radius. Each stream is entered at its mouth and by a run
//! and a jump from the ground nearest to that. Nobody touches the keys on the way. It fails if somebody comes to rest
//! further than an island's radius from where the wind ends, or on ground without a way on.
//!
//! With `falls 400` at the end, so many people fall from random places of the zone instead, whose home is `x y z`, the
//! three numbers after that. It says who is still away from home after 25 s on ground without a wind or a way on.
//!
//! With `hard x y z` at the end, people whose home that is fall 60 m onto each island that is hard to leave, and others
//! come down from 8 m. With `stand`, people stand for 6 s all over the islands that have a way
//! on, and none may be put back. With `jumps file`, somebody jumps along chains of stones, one in a line: a name and x y z radius
//! for each stone, the islands at its ends as well.

#[allow(dead_code)]
mod zone;

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, Rider, Touch, Walker, Water, Winds, Wish};
use zone::Zone;

const DT: f32 = 1.0 / 60.0;

#[allow(clippy::large_enum_variant, reason = "there is only one of them")]
enum Who {
    Foot(Walker),
    Board(Rider),
}
impl Who {
    fn at(&self) -> Vec3 {
        match self {
            Who::Foot(w) => w.feet(),
            Who::Board(r) => r.feet(),
        }
    }
    fn velocity(&self) -> Vec3 {
        match self {
            Who::Foot(w) => w.velocity(),
            Who::Board(r) => r.velocity(),
        }
    }
    fn carried(&self) -> bool {
        match self {
            Who::Foot(w) => w.is_carried(),
            Who::Board(r) => r.is_carried(),
        }
    }
    fn stands(&self) -> bool {
        match self {
            Who::Foot(w) => w.stands_on().is_some(),
            Who::Board(r) => r.rides(),
        }
    }
    fn swims(&self) -> bool {
        matches!(self, Who::Foot(w) if w.swims().is_some())
    }
    fn put_back(&self) -> u32 {
        match self {
            Who::Foot(w) => w.counts.rescued + w.counts.freed,
            Who::Board(r) => r.counts.rescued + r.counts.freed,
        }
    }
    fn go(&mut self, touch: &Touch, near: &[Near], wish: Wish) {
        match self {
            Who::Foot(w) => w.go(touch, near, wish, DT),
            Who::Board(r) => r.go(touch, near, wish, None, DT),
        }
    }
}

struct World<'a> {
    touch: Touch,
    near: Vec<Near>,
    solid: Solid<'a>,
    tables: &'a [u8],
    pages: &'a [Vec<u8>],
    page: Box<[u32; SLOT]>,
}
impl World<'_> {
    fn fetch(&mut self, at: Vec3, velocity: Vec3) {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        loop {
            let n = self.touch.plan(&self.near, at, velocity, &mut asks);
            if n == 0 {
                return;
            }
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => self.touch.put_tables(zone, self.tables),
                    Ask::Page { zone, page: p } => {
                        let stored = &self.pages[p as usize];
                        self.solid.unpack(p as usize, stored, &mut self.page).expect("a page");
                        self.touch.put_page(zone, p, Some(&self.page[..]));
                    }
                }
            }
        }
    }
    fn step(&mut self, who: &mut Who, wish: Wish) {
        self.fetch(who.at(), who.velocity());
        who.go(&self.touch, &self.near, wish);
    }
    /// The ground nearest to a place, no higher than 3 m above it and 8 below.
    fn ground(&mut self, at: Vec3) -> Option<Vec3> {
        self.fetch(at, Vec3::ZERO);
        let mut best: Option<Vec3> = None;
        for r in 0..=20 {
            for k in 0..if r == 0 { 1 } else { 16 } {
                let a = k as f32 * std::f32::consts::TAU / 16.0;
                let from = at + Vec3::new(a.cos(), 0.0, a.sin()) * r as f32 + Vec3::Y * 3.0;
                let hit = self.touch.sweep(&self.near, &Body::ball(0.3), from, Vec3::Y * -11.0);
                let Some(h) = hit.filter(|h| h.normal.y > 0.85) else { continue };
                let feet = Vec3::new(from.x, h.point.y + 0.05, from.z);
                let body = Body::capsule(0.3, physics::TALL);
                let free = self.touch.out_of(&self.near, &body, feet + Vec3::Y * 0.95).length() < 0.02;
                if free && best.is_none_or(|b| feet.distance(at) < b.distance(at)) {
                    best = Some(feet);
                }
            }
            if best.is_some() {
                return best;
            }
        }
        None
    }
}

struct Wind {
    what: String,
    name: String,
    line: Vec<Vec3>,
    ends: Vec3,
}
type Place = (String, Vec3, f32);

fn numbers(words: &[&str]) -> Vec<f32> {
    words.iter().filter_map(|w| w.parse().ok()).collect()
}
fn here(places: &[Place], at: Vec3) -> String {
    let over = |p: &&Place| (at - p.1).with_y(0.0).length() < p.2 * 1.25 && (at.y - p.1.y).abs() < 30.0;
    let far = |p: &Place| p.1.distance(at);
    let near = places.iter().filter(over).min_by(|a, b| far(a).total_cmp(&far(b)));
    near.map_or("nowhere".into(), |p| p.0.clone())
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = Zone::open(&args[0]);
    let text = std::fs::read_to_string(&args[1]).expect("its winds");
    let mut touch = Touch::new();
    touch.put_winds(0, Winds::read(&text).expect("winds"));
    if let Ok(path) = std::env::var("WATER") {
        let text = std::fs::read_to_string(path).expect("its water");
        touch.put_water(0, Water::read(&text).expect("water"));
    }
    let mut world = World {
        touch,
        near: vec![Near { zone: 0, at: Vec3::ZERO }],
        solid: file.solid(),
        tables: file.tables(),
        pages: &file.pages,
        page: Box::new([0; SLOT]),
    };
    let places: Vec<Place> = (args.get(2).map(|p| std::fs::read_to_string(p).expect("places")))
        .unwrap_or_default()
        .lines()
        .map(|l| {
            let w: Vec<&str> = l.split(' ').collect();
            let n = numbers(&w[1..]);
            (w[0].to_string(), Vec3::from_slice(&n), n[3])
        })
        .collect();
    let lost: Vec<(Vec3, f32, f32)> = (text.lines().filter(|l| l.starts_with("lost ")))
        .map(|l| {
            let n = numbers(&l.split(' ').skip(2).collect::<Vec<_>>());
            (Vec3::from_slice(&n), n[3], n[4])
        })
        .collect();
    let is_lost = |p: Vec3| lost.iter().any(|l| (p - l.0).with_y(0.0).length() < l.1 && (p.y - l.0.y).abs() < l.2);
    let mut winds = Vec::new();
    for l in text.lines() {
        let w: Vec<&str> = l.split(' ').collect();
        let n = numbers(w.get(2..).unwrap_or_default());
        let (line, ends): (Vec<Vec3>, Vec3) = match w[0] {
            "stream" => {
                let line: Vec<Vec3> = n[6..].as_chunks::<3>().0.iter().map(|p| Vec3::from_array(*p)).collect();
                (line.clone(), line[line.len() - 1])
            }
            "lift" => {
                let at = Vec3::from_slice(&n);
                (vec![at, at.with_y(n[3])], if n.len() == 9 { Vec3::from_slice(&n[6..]) } else { at.with_y(n[3]) })
            }
            "blast" => (vec![Vec3::from_slice(&n), Vec3::from_slice(&n[3..])], Vec3::from_slice(&n[3..])),
            _ => continue,
        };
        winds.push(Wind { what: w[0].into(), name: w[1].into(), line, ends });
    }
    if args.get(3).is_some_and(|a| a == "falls") {
        return falls(&mut world, &numbers(&args[4..].iter().map(String::as_str).collect::<Vec<_>>()), &places, &winds);
    }
    match args.get(3).map(String::as_str) {
        Some("hard") => {
            let home = Vec3::from_slice(&numbers(&args[4..].iter().map(String::as_str).collect::<Vec<_>>()));
            return hard(&mut world, &text, home);
        }
        Some("stand") => {
            return stand(&mut world, places.iter().filter(|p| !text.contains(&format!("lost {} ", p.0))));
        }
        Some("jumps") => return jumps(&mut world, &std::fs::read_to_string(&args[4]).expect("chains")),
        _ => {}
    }

    let mut bad = 0;
    println!("{:32} {:16} {:>5} {:>5}  {:>22}  {:>5}  on", "wind", "how", "s", "off", "comes to rest at", "from");
    let only = std::env::var("ONE").ok();
    // SIDES=8: into its mouth on foot from so many sides, 5 m away, and nothing else.
    let sides: u32 = std::env::var("SIDES").map_or(0, |n| n.parse().expect("a number"));
    for w in winds.iter().filter(|w| only.as_ref().is_none_or(|o| w.name.starts_with(o))) {
        let mouth = w.line[0];
        for k in 0..sides {
            let (z, x) = (k as f32 / sides as f32 * std::f32::consts::TAU).sin_cos();
            let Some(start) = world.ground(mouth + Vec3::new(x, 0.0, z) * 5.0) else { continue };
            let mut who = Who::Foot(Walker::new(start + Vec3::Y * EYES, Vec3::ZERO));
            let (mut nearest, mut t) = (f32::MAX, 0.0f32);
            while t < 12.0 && !who.carried() {
                let to = (mouth - who.at()).with_y(0.0);
                nearest = nearest.min(to.length());
                let jump = to.length() < 2.0 && ((t * 60.0) as u32).is_multiple_of(60);
                world.step(&mut who, Wish { way: to.clamp_length_max(1.0), jump, ..Default::default() });
                t += DT;
            }
            let how = if who.carried() { "caught" } else { "NOT CAUGHT" };
            println!("{:32} from {start:6.1} {how} after {t:4.1} s, at {:6.1}, the nearest {nearest:.1} m", w.name, who.at());
        }
        if sides > 0 {
            continue;
        }
        let ground = world.ground(mouth);
        for how in ["foot, in the air", "foot, walks in", "board, by a run"] {
            let runs = how != "foot, in the air" || w.what != "stream";
            let from = match ground {
                Some(g) if runs => g,
                _ if !runs => w.line[1] + Vec3::Y,
                _ => {
                    println!("{:32} {how:16} NO GROUND within 20 m of its mouth", w.name);
                    continue;
                }
            };
            // A few steps away from the mouth, if there is ground too.
            let far = (from - mouth).with_y(0.0).try_normalize().unwrap_or(Vec3::X) * 4.0;
            let back = runs.then(|| world.ground(from + far)).flatten().filter(|b| {
                let other = |o: &Wind| o.name != w.name && o.line[0].distance(*b) < 6.0;
                b.distance(from) < 6.0 && !winds.iter().any(other)
            });
            let start = back.unwrap_or(from);
            let mut who = if how.starts_with("board") {
                Who::Board(Rider::new(start, Vec3::ZERO, 0.0))
            } else {
                Who::Foot(Walker::new(start + Vec3::Y * EYES, Vec3::ZERO))
            };
            let (mut t, mut caught, mut off, mut rest, mut went) = (0.0f32, None, 0.0f32, 0.0f32, 0.0f32);
            let (mut reached, mut in_rock) = (false, Vec::new());
            let mut dark = 0;
            while t < 60.0 && rest < 1.0 {
                // To its mouth, and from there on the way that it goes.
                reached |= w.what == "stream" && ((who.at() - mouth).with_y(0.0).length() < 1.5 || t > 4.0);
                let on = w.line[4.min(w.line.len() - 1)] - w.line[0];
                let to = if reached { who.at() + on * 9.0 } else { mouth };
                let way = (to - who.at()).with_y(0.0).clamp_length_max(1.0);
                let still = Wish::default();
                let wish = if caught.is_some() || !runs || t < 0.5 {
                    still
                } else {
                    // Into one that begins straight upwards one jumps.
                    let near = (who.at() - mouth).with_y(0.0).length() < 1.5;
                    Wish { way, jump: near && ((t * 60.0) as u32).is_multiple_of(60), ..still }
                };
                world.step(&mut who, wish);
                t += DT;
                if only.is_some() && ((t * 60.0) as u32).is_multiple_of(6) && t < 9.0 {
                    let (p, v) = (who.at(), who.velocity());
                    println!("   {t:4.1} {} {} {p:7.1} {v:6.1}", who.carried() as u8, who.stands() as u8);
                }
                if who.carried() {
                    caught.get_or_insert(t);
                    let line = w.line.windows(2).map(|p| {
                        let by = p[1] - p[0];
                        let k = ((who.at() - p[0]).dot(by) / by.length_squared()).clamp(0.0, 1.0);
                        (p[0] + by * k).distance(who.at())
                    });
                    went = t;
                    if world.touch.inside(&world.near, who.at() + Vec3::Y * 0.95) {
                        in_rock.push(who.at());
                        dark += world.touch.is_dark(&world.near, who.at()) as u32;
                    }
                    if w.what == "stream" && t - caught.unwrap_or(t) > 1.0 {
                        off = off.max(line.reduce(f32::min).unwrap_or(0.0));
                    }
                }
                rest = if caught.is_some() && (who.stands() || who.swims()) && !who.carried() && who.velocity().length() < 0.5 { rest + DT } else { 0.0 };
                if caught.is_none() && t > 12.0 {
                    break;
                }
            }
            let at = who.at();
            // Two mouths may lie side by side: then it is the other one that took them, and where that ends counts.
            let own = (at - w.ends).length();
            let by = winds.iter().min_by(|a, b| a.ends.distance(at).total_cmp(&b.ends.distance(at)));
            let other = by.filter(|b| own > 45.0 && b.line[0].distance(mouth) < 12.0);
            let from = other.map_or(own, |b| b.ends.distance(at));
            let fine = caught.is_some() && rest >= 1.0 && who.put_back() == 0 && !is_lost(at) && from < 45.0;
            bad += !fine as u32;
            println!(
                "{:32} {how:16} {:5.1} {off:5.1}  {:6.1} {:7.1} {:7.1}  {from:5.1}  {}{}{}{}{}",
                w.name, went - caught.unwrap_or(went), at.x, at.y, at.z, here(&places, at),
                other.map_or(String::new(), |b| format!(", by {}", b.name)),
                if caught.is_none() { "  NOT CAUGHT" } else if rest < 1.0 { "  NO REST" } else { "" },
                if who.put_back() > 0 { "  PUT BACK" } else { "" },
                if fine { "" } else { "  <--" },
            );
            if let (Some(a), Some(b)) = (in_rock.first(), in_rock.last()) {
                println!("  {:.2} s of that inside something solid, {:.2} s in the dark, from {a:.1} to {b:.1}", in_rock.len() as f32 * DT, dark as f32 * DT);
            }
        }
    }
    println!("{bad} wrong");
    std::process::exit((bad > 0) as i32);
}

/// `n`: how many, and their home.
fn falls(world: &mut World, n: &[f32], places: &[Place], winds: &[Wind]) {
    let (count, home) = (n[0] as u32, Vec3::from_slice(&n[1..]));
    let mut seed = 7u32;
    let mut next = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 8) as f32 / (1 << 24) as f32
    };
    let (mut back, mut roads, mut stuck, mut slowest) = (0, 0, 0, 0.0f32);
    for _ in 0..count {
        let from = Vec3::new(next() * 540.0 - 270.0, next() * 330.0 - 130.0, next() * 540.0 - 270.0);
        world.fetch(from, Vec3::ZERO);
        if world.touch.inside(&world.near, from) {
            continue;
        }
        let mut w = Who::Foot(Walker::new(from, Vec3::ZERO).with_home(Some(home)));
        let mut t = 0.0;
        while t < 40.0 && (w.put_back() == 0 && (t < 25.0 || w.carried())) {
            world.step(&mut w, Wish::default());
            t += DT;
        }
        let at = w.at();
        if w.put_back() > 0 {
            (back, slowest) = (back + 1, slowest.max(t));
            continue;
        }
        let wind = winds.iter().map(|w| w.line[0].distance(at)).fold(f32::MAX, f32::min);
        let on = here(places, at);
        if on == "nowhere" {
            stuck += 1;
            println!("  from {from:.0} to {at:.1}, {}, the next wind begins {wind:.0} m away", on);
        }
        roads += 1;
    }
    println!("{back} put back, the slowest after {slowest:.1} s; {roads} still there, {stuck} of them on none of the islands");
}

fn hard(world: &mut World, text: &str, home: Vec3) {
    let mut wrong = 0;
    let home = world.ground(home).expect("ground at home");
    for l in text.lines().filter(|l| l.starts_with("hard ") && !l.contains("stone-")) {
        let w: Vec<&str> = l.split(' ').collect();
        let n = numbers(&w[2..]);
        let (mut back, mut stays, mut other) = (0, 0, 0);
        for k in 0..16 {
            let a = k as f32 * 2.4;
            let over = Vec3::from_slice(&n) + Vec3::new(a.cos(), 0.0, a.sin()) * n[3] / 1.45 * 0.8 * (k as f32 / 16.0).sqrt();
            let Some(top) = world.ground(over) else { continue };
            for (high, falls) in [(60.0, true), (8.0, false)] {
                for board in [false, true] {
                    let from = top + Vec3::Y * high;
                    world.fetch(from, Vec3::ZERO);
                    // A tree or a roof in between is another fall.
                    let hit = world.touch.sweep(&world.near, &Body::ball(0.5), from, Vec3::Y * -(high - 1.0));
                    if hit.is_some() || world.touch.inside(&world.near, from) {
                        other += 1;
                        continue;
                    }
                    let mut who = if board {
                        Who::Board(Rider::new(from, Vec3::ZERO, 0.0).with_home(Some(home)))
                    } else {
                        Who::Foot(Walker::new(from + Vec3::Y * EYES, Vec3::ZERO).with_home(Some(home)))
                    };
                    if board && k > 3 {
                        continue;
                    }
                    for _ in 0..540 {
                        world.step(&mut who, Wish::default());
                    }
                    let is_home = who.at().distance(home) < 3.0;
                    if is_home != falls {
                        wrong += 1;
                        println!("  {} from {high} m, board {board}: at {:.1}, put back {}", w[1], who.at(), who.put_back());
                    } else if falls {
                        back += 1;
                    } else {
                        stays += 1;
                    }
                }
            }
        }
        println!("{:10} {back} fell and are home, {stays} came down softly and stay, {other} not tried", w[1]);
    }
    println!("{wrong} wrong");
}

fn stand<'p>(world: &mut World, places: impl Iterator<Item = &'p Place>) {
    let (mut all, mut wrong) = (0, 0);
    for (name, middle, wide) in places {
        let mut back = 0;
        for k in 0..60 {
            let (a, far) = (k as f32 * 2.4, wide * (k as f32 / 60.0).sqrt());
            let at = *middle + Vec3::new(a.cos(), 0.0, a.sin()) * far;
            let Some(feet) = world.ground(at).filter(|g| (*g - at).with_y(0.0).length() < 2.0) else { continue };
            let mut who = Who::Foot(Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO).with_home(Some(feet)));
            for _ in 0..360 {
                world.step(&mut who, Wish::default());
            }
            (all, back) = (all + 1, back + who.put_back().min(1));
        }
        wrong += back;
        if back > 0 {
            println!("{name}: {back} put back");
        }
    }
    println!("{all} stood on good ground, {wrong} wrong");
}

/// Whether somebody gets from one stone to the next, with some ways to time the two jumps.
fn leap(world: &mut World, from: (Vec3, f32), to: (Vec3, f32), board: bool) -> Option<Vec3> {
    let on = (to.0 - from.0).with_y(0.0).normalize();
    for before in [0.4, 1.0, 1.8, 3.0] {
        for second in [3.0, 0.0, -4.0, -8.0] {
            let Some(start) = world.ground(from.0 + on * (from.1 - 6.0).max(0.0)) else { continue };
            let mut who = if board {
                Who::Board(Rider::new(start, on * 6.0, 0.0))
            } else {
                Who::Foot(Walker::new(start + Vec3::Y * EYES, on * 6.0))
            };
            let mut leaps = 0;
            for _ in 0..480 {
                let (at, stands) = (who.at(), who.stands());
                let left = (to.0 - at).with_y(0.0);
                if leaps > 0 && stands && left.length() < to.1 * 1.3 && (at.y - to.0.y).abs() < to.1 + 6.0 {
                    return Some(at);
                }
                if at.y < from.0.y.min(to.0.y) - 25.0 || who.put_back() > 0 {
                    break;
                }
                let ahead = at + left.normalize_or_zero() * before + Vec3::Y * 0.6;
                let edge = || world.touch.sweep(&world.near, &Body::ball(0.2), ahead, Vec3::Y * -3.0).is_none();
                let jump = if stands { leaps == 0 && edge() } else { leaps == 1 && who.velocity().y < second };
                leaps += jump as u32;
                let way = (left / to.1.max(2.0)).clamp_length_max(1.0);
                world.step(&mut who, Wish { way, run: true, jump, ..Default::default() });
            }
        }
    }
    None
}

fn jumps(world: &mut World, text: &str) {
    for l in text.lines() {
        let w: Vec<&str> = l.split(' ').collect();
        let stones: Vec<(Vec3, f32)> =
            numbers(&w[1..]).as_chunks::<4>().0.iter().map(|n| (Vec3::from_slice(n), n[3])).collect();
        for back in [false, true] {
            let line: Vec<_> = if back { stones.iter().rev().copied().collect() } else { stones.clone() };
            for board in [false, true] {
                let got: String = line
                    .windows(2)
                    .map(|p| if leap(world, p[0], p[1], board).is_some() { '+' } else { '-' })
                    .collect();
                println!("{:34} {} {} {got}", w[0], if back { "back " } else { "there" }, if board { "board" } else { "foot " });
            }
        }
    }
}
