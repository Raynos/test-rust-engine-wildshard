//! Who keeps holding S and a sideways key on a wall, and doesn't come down: `circles zone.wshard zone.winds [name,name]`.
//! From five parts of the width and four heights they press away from the wall in 11 directions, 75 degrees to either
//! side of straight back, and keep on for 15 s longer than the way down takes. Whoever still holds on then is caught: in
//! a circle if they went up again in the last 5 s, else hanging. Then they press straight back for 8 s. `BARE=1`: nothing can be climbed.
//! `UP=1`: the same on the way up, until they are over the top. For each who is caught it tells which key frees them within
//! 8 s. Whoever comes off within two minutes more isn't caught: they are told as `later`. Whoever gets over the top and stands up there on their own feet for half a second, time and again, isn't
//! caught: they are told as `over`. `AIR=1`: they begin everywhere in the air round the upper 6 m where somebody has room, not only on the wall.
//! Nobody begins inside something: put there, they were pushed out to where nobody gets by themselves, and hung there.

#![allow(dead_code)]

#[allow(dead_code)] // Nothing moves here.
mod zone;

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, How, Near, TALL, Touch, Walker, Winds, Wish};
use zone::Zone;

const DT: f32 = 1.0 / 60.0;
const CELL: f32 = format::GROUND_CELL;
/// Hand over hand is no faster than this, and a fall is.
#[allow(dead_code)]
const FALLS: f32 = 7.0;
/// Nor does anybody drop so far, from where they last stood or held on to where they do next. A step down has up to
/// half a metre.
#[allow(dead_code)]
const DROPS: f32 = 0.7;

/// So many frames on their own feet at the top, and somebody got over it.
const OVER: i32 = 30;

struct World<'a> {
    touch: Touch,
    near: Vec<Near>,
    zone: &'a Zone,
}
impl World<'_> {
    fn fetch(&mut self, at: Vec3) {
        let solid = self.zone.solid();
        let mut page = Box::new([0u32; SLOT]);
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < self.near.len() {
            let n = self.touch.plan(&self.near, at, Vec3::ZERO, &mut asks);
            quiet = if n == 0 { quiet + 1 } else { 0 };
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => self.touch.put_tables(zone, self.zone.tables()),
                    Ask::Page { zone, page: p } => {
                        let stored = &self.zone.pages[p as usize];
                        solid.unpack(p as usize, stored, &mut page).expect("a page");
                        self.touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
        }
    }
    fn hits(&self, body: &Body, a: Vec3, b: Vec3) -> bool {
        self.touch.sweep(&self.near, body, a, b - a).is_some()
    }
}

impl World<'_> {
    /// What is in the way up from there, for a wide and for a slim body.
    fn stops(&self, feet: Vec3) -> String {
        let hits = [0.3, 0.12].map(|r| {
            let from = feet + Vec3::Y * TALL * 0.5;
            let hit = self
                .touch
                .sweep(&self.near, &Body::capsule(r, TALL), from, Vec3::Y * 0.5);
            hit.map_or("free".into(), |h| {
                format!("{:.2} m, facing {:.2}", h.part * 0.5, h.normal)
            })
        });
        hits.join("; ")
    }
}

struct Mark {
    wall: bool,
    foot: Vec3,
    head: Vec3,
    out: Vec3,
    half: f32,
}

/// Somebody, and what went wrong with them.
struct One {
    w: Walker,
    through: bool,
    inside: f32,
    /// Where they were deepest in the rock, and for how many frames deeper than the 2 cm allowed.
    deepest: Vec3,
    deep_for: i32,
    fastest: f32,
    /// The height at which they last stood or held on, and the most metres that they came down without either.
    rested: Option<f32>,
    dropped: f32,
    /// Frames that they still go back over the head, from where they got off beside it or behind it. Less than 0:
    /// for so many they don't do it again.
    returns: i32,
    /// Frames for which they have stood before the head up there without taking hold.
    waits: i32,
    /// The part of it that they go to: metres beside its middle.
    aside: f32,
    run: bool,
}
impl One {
    fn at(world: &mut World, feet: Vec3) -> Self {
        world.fetch(feet);
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
        w.unstick(&world.touch, &world.near);
        Self {
            w,
            through: false,
            inside: 0.0,
            deepest: Vec3::ZERO,
            deep_for: 0,
            fastest: 0.0,
            rested: None,
            dropped: 0.0,
            returns: 0,
            waits: 0,
            aside: 0.0,
            run: false,
        }
    }
    fn go(&mut self, world: &mut World, mark: &Mark, way: Vec3, jump: bool) {
        world.fetch(self.w.feet());
        let a = self.w.feet();
        let wish = Wish {
            way,
            jump,
            run: self.run,
            ..Default::default()
        };
        self.w.go(&world.touch, &world.near, wish, DT);
        let b = self.w.feet();
        if self.w.climbing().is_some() {
            let ball = Body::ball(0.08);
            self.through |= [0.2, 0.9, 1.6].iter().any(|&h| {
                let (a, b) = (a + Vec3::Y * h, b + Vec3::Y * h);
                world.hits(&ball, a, b) || world.hits(&ball, b, a)
            });
            // On a ladder they make themselves slim.
            let person = Body::capsule(if mark.wall { 0.3 } else { 0.12 }, TALL);
            let deep = world
                .touch
                .out_of(&world.near, &person, b + Vec3::Y * TALL * 0.5);
            if deep.length() > self.inside {
                self.inside = deep.length();
                self.deepest = b;
            }
            self.deep_for += (deep.length() > 0.02) as i32;
        }
        // Whoever is wedged between two rocks falls nowhere, and whoever steps down half a metre isn't falling.
        let falls = -self.w.velocity().y;
        self.fastest = self.fastest.max(falls.min((a.y - b.y) / DT));
        let held = self.w.climbing().is_some();
        if let Some(y) = self.rested
            && !held
        {
            self.dropped = self.dropped.max(y - b.y);
        }
        if held || self.stands() {
            self.rested = Some(b.y);
        }
    }
    /// From here on it counts how they come down.
    fn counts(&mut self) {
        (self.fastest, self.dropped) = (0.0, 0.0);
    }
    fn falls(&self) -> bool {
        self.fastest >= FALLS || self.dropped >= DROPS
    }
    fn stands(&self) -> bool {
        self.w.climbing().is_none() && self.w.stands_on().is_some()
    }
    /// One frame of the way up. Whether they are there.
    fn up(&mut self, world: &mut World, m: &Mark) -> bool {
        let to = (m.foot - self.w.feet()).with_y(0.0);
        let aside = to - m.out * to.dot(m.out);
        let free = f32::from(self.w.climbing().is_none());
        let way = (-m.out + aside * 2.0 * free).normalize();
        self.go(world, m, way, false);
        self.stands() && self.w.feet().y > m.head.y - 0.4
    }
    /// The same for the way down.
    fn down(&mut self, world: &mut World, m: &Mark) -> bool {
        let part = Vec3::new(-m.out.z, 0.0, m.out.x) * self.aside;
        let to = (m.head + part - self.w.feet()).with_y(0.0);
        let aside = to - m.out * to.dot(m.out);
        // A pull over an edge up there is no way down.
        let free = self.w.climbing().is_none_or(|c| c.how == How::Ledge);
        let high = self.w.feet().y > m.head.y - 0.3;
        // From where they got off beside it or behind it they come back, until they are well over its head or get no
        // further, and then they turn round.
        let beyond = (self.w.feet() - m.head).dot(m.out);
        self.returns -= self.returns.signum();
        self.waits = if free && high && beyond > 0.35 {
            self.waits + 1
        } else {
            0
        };
        if !(free && high) {
            self.returns = 0;
        } else if self.returns == 0 && beyond > 0.35 && (beyond > 0.7 || self.waits > 20) {
            self.returns = 60;
        } else if self.returns == 1 || self.returns > 0 && beyond < -0.3 {
            self.returns = -120;
        }
        let ahead = if self.returns > 0 { -m.out } else { m.out };
        let way = (ahead + aside * 2.0 * f32::from(free)).normalize();
        self.go(world, m, way, false);
        self.stands() && self.w.feet().y < m.foot.y + 0.6
    }
    fn rest(&mut self, world: &mut World, m: &Mark, frames: usize) {
        for _ in 0..frames {
            self.go(world, m, Vec3::ZERO, false);
        }
    }
    fn whole(&self) -> bool {
        !self.through && self.inside < 0.02
    }
}

#[derive(PartialEq)]
enum Ends {
    Off,
    Over,
    Never,
}
impl One {
    /// What becomes of them if they keep that key pressed: they come off, as whoever was only on their way down the wall
    /// next to it, or they get over the top time and again: three times, and between two of them they climb no more than
    /// once up the wall. Whoever climbs more than that, or neither within two minutes, goes in a circle or hangs.
    ///
    /// The second number is the longest that they stood up there, in seconds.
    fn goes_on(mut self, world: &mut World, m: &Mark, way: Vec3) -> (Ends, f32) {
        let mut free = 0;
        let most = (m.head.y - m.foot.y) * 1.25 + 2.0;
        let (mut climbed, mut stood, mut times, mut longest) = (0.0f32, 0, 0, 0);
        for _ in 0..7200 {
            let y = self.w.feet().y;
            self.go(world, m, way, false);
            climbed += (self.w.feet().y - y).max(0.0);
            free = if self.w.climbing().is_none() {
                free + 1
            } else {
                0
            };
            if free > 90 {
                return (Ends::Off, longest as f32 * DT);
            }
            let there = self.stands() && self.w.feet().y > m.head.y - 0.4;
            stood = if there { stood + 1 } else { 0 };
            longest = longest.max(stood);
            if stood == OVER {
                times += 1;
                climbed = 0.0;
            }
            if times == 3 {
                return (Ends::Over, longest as f32 * DT);
            }
            if climbed > most {
                break;
            }
        }
        (Ends::Never, longest as f32 * DT)
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let text = std::fs::read_to_string(args.next().expect("a .winds")).expect("the marks");
    let names = args.next();
    let zone = Zone::open(&path);
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    if std::env::var("BARE").is_err() {
        touch.put_winds(0, Winds::read(&text).expect("the marks"));
    }
    let world = &mut World {
        touch,
        near,
        zone: &zone,
    };
    let rises_up = std::env::var("UP").is_ok();
    // TRACE=part,height,degrees: where that one is, ten times a second. With ONLY=1 no other one begins.
    let trace = std::env::var("TRACE").ok();
    let only = trace.clone().filter(|_| std::env::var("ONLY").is_ok());
    let ahead = if rises_up { -1.0 } else { 1.0 };
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        let (Some(what @ ("ladder" | "wall")), Some(name)) = (parts.next(), parts.next()) else {
            continue;
        };
        if names
            .as_ref()
            .is_some_and(|n| n.split(',').all(|n| n != name))
        {
            continue;
        }
        let n: Vec<f32> = parts.map(|p| p.parse().expect("a number")).collect();
        let m = &Mark {
            wall: what == "wall",
            foot: Vec3::from_slice(&n[0..3]),
            head: Vec3::from_slice(&n[3..6]),
            out: Vec3::new(n[6], 0.0, n[7]).normalize(),
            half: n[8],
        };
        let side = Vec3::new(-m.out.z, 0.0, m.out.x);
        let (mut tries, mut off, mut circles, mut hangs, mut fast) = (0, 0, 0, 0, 0);
        let (mut later, mut overs, mut sideways) = (0, 0, 0);
        let mut told = Vec::new();
        let air = std::env::var("AIR").is_ok();
        let long = m.head.y - m.foot.y;
        let (mut inside, mut buried) = (0, 0);
        let starts: Vec<[f32; 3]> = if air {
            let outs = (0..5).map(|o| 0.32 + o as f32 * 0.25);
            let all = outs.flat_map(|out| (-6..=6).map(move |p| [out, p as f32 * 0.17 / m.half]));
            all.flat_map(|[out, part]| {
                let high = move |h| [out, part, 1.0 - (0.6 + h as f32 * 0.4) / long];
                (0..16).map(high)
            })
            .filter(|s| s[2] > 0.0)
            .collect()
        } else {
            let ks = if rises_up {
                [0.05, 0.25, 0.5, 0.7]
            } else {
                [0.3, 0.5, 0.75, 0.95]
            };
            let parts = [-1.0, -0.5, 0.0, 0.5, 1.0];
            parts
                .iter()
                .flat_map(|&p| ks.map(|k| [0.35, p, k]))
                .collect()
        };
        for [gap, part, k] in starts {
            let from = m.foot.lerp(m.head, k) + m.out * gap + side * m.half * part;
            world.fetch(from);
            let person = Body::capsule(0.3, TALL);
            let middle = from + Vec3::Y * TALL * 0.5;
            if world.touch.out_of(&world.near, &person, middle).length() > 0.005 {
                inside += 1;
                continue;
            }
            // Nor is anybody under ground that is solid from above only: nothing lies over them, but from above something does.
            let (ball, high) = (Body::ball(0.05), Vec3::Y * 8.0);
            let lies = |from, way| world.touch.sweep(&world.near, &ball, from, way).is_some();
            if !lies(middle, high) && lies(middle + high, -high) {
                buried += 1;
                continue;
            }
            for turn in (-75..=75).step_by(if air { 30 } else { 15 }) {
                if only
                    .as_ref()
                    .is_some_and(|o| *o != format!("{part},{k},{turn}"))
                {
                    continue;
                }
                let mut e = One::at(world, from);
                for _ in 0..if air { 40 } else { 12 } {
                    e.go(world, m, -m.out, false);
                }
                if e.w.climbing().is_none_or(|c| c.how == How::Ledge) {
                    continue;
                }
                tries += 1;
                let (s, c) = (turn as f32).to_radians().sin_cos();
                let way = m.out * c * ahead + side * s;
                let (mut low, mut high, mut free, mut done, mut left) =
                    (f32::MAX, f32::MIN, 0, false, Vec3::ZERO);
                let left_to_go = if rises_up {
                    m.head.y - from.y
                } else {
                    from.y - m.foot.y
                };
                let most = 900 + (left_to_go.max(0.0) / (2.5 * c) * 60.0) as usize;
                let (mut last, mut rises) = (e.w.feet().y, 0.0f32);
                for i in 0..most {
                    e.go(world, m, way, false);
                    let y = e.w.feet().y;
                    if i % 6 == 0
                        && i < 9000
                        && trace.as_deref() == Some(&format!("{part},{k},{turn}"))
                    {
                        let to = e.w.feet() - m.foot;
                        println!(
                            "T {:.1} s up {:.2} out {:.2} aside {:.2} {:?} | {}",
                            i as f32 * DT,
                            to.y,
                            to.dot(m.out),
                            to.dot(side),
                            e.w.climbing().map(|c| c.how),
                            world.stops(e.w.feet())
                        );
                    }
                    if i + 300 >= most {
                        rises += ((y - last) * ahead).max(0.0);
                        (low, high) = (low.min(y), high.max(y));
                    }
                    last = y;
                    if e.w.climbing().is_some() {
                        left = e.w.feet();
                    }
                    free = if e.w.climbing().is_none() {
                        free + 1
                    } else {
                        0
                    };
                    if free > 90 {
                        done = true;
                        break;
                    }
                }
                if done {
                    off += 1;
                    if e.fastest > 12.0 {
                        fast += 1;
                        told.push(format!("    FALLS {part} from {:.1} m up, {turn} degrees: let go at {left:.2}, {:.1} m up, {:.2} beside its middle, now {:.2}, {:.1} m/s",
                                from.y - m.foot.y, left.y - m.foot.y, (left - m.foot).dot(side), e.w.feet(), e.fastest));
                    }
                    continue;
                }
                let round = rises > 0.3;
                let again = One {
                    w: e.w,
                    ..One::at(world, e.w.feet())
                };
                let (ends, stood) = again.goes_on(world, m, way);
                match ends {
                    Ends::Off => later += 1,
                    Ends::Over => overs += 1,
                    Ends::Never => {}
                }
                if ends != Ends::Never {
                    continue;
                }
                // By then they may hold on to the wall next to it, which faces another way. Whoever presses along that one
                // is asked neither up nor down.
                let along = |c: physics::Climbing| way.dot(c.into).abs() < 0.25;
                if !round && e.w.climbing().is_some_and(along) {
                    sideways += 1;
                    continue;
                }
                if round {
                    circles += 1
                } else {
                    hangs += 1
                }
                let at = e.w.feet();
                // Which key frees them within 8 s, and how they hold on.
                let how = e.w.climbing().map(|c| c.how);
                let keys = [
                    ("on", m.out * ahead, false),
                    ("back", -m.out * ahead, false),
                    ("left", side, false),
                    ("right", -side, false),
                    ("jump", m.out, true),
                ];
                let mut frees = Vec::new();
                for (key, way, jump) in keys {
                    let mut w = One {
                        w: e.w,
                        ..One::at(world, at)
                    };
                    for i in 0..480 {
                        w.go(world, m, way, jump && i == 0);
                        if w.stands() || w.w.feet().distance(at) > 2.0 {
                            frees.push(key);
                            break;
                        }
                    }
                }
                let freed = format!(
                    "{frees:?}, {how:?}, put at {:.2}, stood {stood:.2} s on the top",
                    from
                );
                told.push(format!(
                        "    {} part {part} from {:.1} m up, {turn} degrees: at {at:.2}, {low:.2} to {high:.2} m; freed by {}",
                        if round { "CIRCLES" } else { "HANGS" }, from.y - m.foot.y, freed
                    ));
            }
        }
        println!(
            "ROUND {name}: {tries} held on, {off} came off ({fast} of them faster than 12 m/s), {circles} in a circle, {hangs} hang, {later} came off later, {overs} over the top each time, {sideways} press only sideways; {inside} places had no room, {buried} lay under the ground"
        );
        told.iter().for_each(|t| println!("{t}"));
    }
}
