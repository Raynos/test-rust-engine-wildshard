//! Rides everything of a zone that carries people for a whole round, and says how that went:
//! `cargo run --release -p physics --example carries -- zone.wshard zone.carries`
//!
//! Each is ridden standing, walking to and fro, running in circles, jumping, and on the board. It fails if somebody is
//! left behind, slides, is in something solid, or is put back. The same from places all over it, its edges too,
//! from each of its stops on: standing, walking, running, on the board, and coming down on it when it has already left. Then it says where one can walk off it while it rests, and back on. With `ONE=name` only those whose name begins so, and
//! with `SAY=0.5` where the rider is every half second. `ROUNDS=10` rides ten rounds.
//! `LADDER="ladder a x y z x y z nx nz half"`: somebody takes this one from the highest stop, and must stay on it.

mod zone;

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, Carries, EYES, Near, Rider, TALL, Touch, Walker, Winds, Wish};
use zone::Zone;

const DT: f32 = 1.0 / 60.0;
const HERE: Near = Near {
    zone: 0,
    at: Vec3::ZERO,
};

/// One rides on their backs, and else on the lowest floor.
const BACKS: [&str; 2] = ["walking-hill", "mover-156"];

struct World<'a> {
    backs: bool,
    /// Nobody is put nearer to the edge of a mover than this.
    edge: f32,
    touch: Touch,
    solid: Solid<'a>,
    zone: &'a Zone,
    page: Box<[u32; SLOT]>,
}
impl World<'_> {
    fn fetch(&mut self, at: Vec3) {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        loop {
            let n = self.touch.plan(&[HERE], at, Vec3::ZERO, &mut asks);
            if n == 0 {
                return;
            }
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => self.touch.put_tables(zone, self.zone.tables()),
                    Ask::Page { zone, page: p } => {
                        let stored = &self.zone.pages[p as usize];
                        self.solid
                            .unpack(p as usize, stored, &mut self.page)
                            .expect("a page");
                        self.touch.put_page(zone, p, Some(&self.page[..]));
                    }
                }
            }
        }
    }
    fn in_things(&self, feet: Vec3) -> f32 {
        let body = Body::capsule(0.3, TALL);
        self.touch
            .out_of(&[HERE], &body, feet + Vec3::Y * (TALL * 0.5))
            .length()
    }
    /// The same for all but the head, which a lift may carry into something low.
    fn without_head(&self, feet: Vec3) -> f32 {
        let body = Body::capsule(0.3, 1.4);
        self.touch
            .out_of(&[HERE], &body, feet + Vec3::Y * 0.7)
            .length()
    }
    /// Places on a mover where somebody can stand, the best first: level, with room, near its middle and low.
    fn places(&mut self, index: usize, seconds: f64) -> Vec<Vec3> {
        let (_, _, pose, [min, max]) =
            self.touch.carries(0).expect("its movers").list(seconds)[index].clone();
        self.touch.set_time(seconds);
        self.fetch(pose.pos);
        let mut found = Vec::new();
        let ball = Body::ball(0.25);
        for i in 0..13 {
            for k in 0..13 {
                // Not on its edge, outside its walls.
                let part = |i: i32, a: f32, b: f32| {
                    let edge = ((b - a) * 0.25).min(self.edge);
                    a + edge + (b - a - 2.0 * edge) * (i as f32 + 0.5) / 13.0
                };
                let top = Vec3::new(part(i, min.x, max.x), max.y + 1.0, part(k, min.z, max.z));
                let mut from = pose.pos + pose.turn * top;
                let end = pose.pos.y + min.y - 4.0;
                for _ in 0..8 {
                    let Some(h) = self
                        .touch
                        .sweep(&[HERE], &ball, from, Vec3::Y * (end - from.y))
                    else {
                        break;
                    };
                    let feet = Vec3::new(from.x, h.point.y + 0.01, from.z);
                    let own = h.on.is_some_and(|o| o.number() == index);
                    // Not in a hollow box, whose walls are solid only from outside.
                    let head = feet + Vec3::Y * (TALL + 0.05);
                    let inside = (self.touch)
                        .sweep(&[HERE], &Body::ball(0.1), head, Vec3::Y * -(TALL - 0.2))
                        .is_some();
                    if own && !inside && h.normal.y > 0.95 && self.in_things(feet) < 0.02 {
                        let p = pose.turn.inverse() * (feet - pose.pos);
                        let aside = (p - (min + max) * 0.5).with_y(0.0).length();
                        let high = if self.backs { max.y - p.y } else { p.y - min.y };
                        found.push((aside * 0.3 + high, feet));
                    }
                    from.y = h.point.y - 0.3;
                }
            }
        }
        found.sort_by(|a, b| a.0.total_cmp(&b.0));
        found.into_iter().map(|f| f.1).collect()
    }
}

impl World<'_> {
    /// Walks one way for `secs` seconds from a time on.
    fn walk(&mut self, w: &mut Walker, from: f64, secs: f64, way: Vec3) {
        let mut t = 0.0;
        while t < secs {
            t += DT as f64;
            self.touch.set_time(from + t);
            self.fetch(w.feet());
            let wish = Wish {
                way,
                ..Default::default()
            };
            w.go(&self.touch, &[HERE], wish, DT);
        }
    }
    /// Somebody takes a ladder beside its highest stop just before it leaves, and does nothing more for a round.
    fn leaves(&mut self, index: usize, period: f64, mark: &str) -> Result<String, String> {
        let list = Winds::read(&format!("winds 1\n{mark}\n"))?;
        self.touch.put_winds(0, list);
        let n: Vec<f32> = (mark.split(' ').skip(2))
            .map(|v| v.parse().expect("a number"))
            .collect();
        let (foot, out) = (Vec3::new(n[0], n[1], n[2]), Vec3::new(n[6], 0.0, n[7]));
        let at = |w: &Self, s: f64| w.touch.carries(0).expect("its movers").list(s)[index].2.pos;
        let begin = (0..400)
            .map(|k| 1000.0 + period * k as f64 / 400.0)
            .filter(|&s| at(self, s).distance(at(self, s + 1.5)) < 0.05)
            .max_by(|&a, &b| at(self, a).y.total_cmp(&at(self, b).y))
            .ok_or("it never rests")?;
        let far = |p: &Vec3| (*p - foot - out * 0.8).with_y(0.0).length();
        let place = (self.places(index, begin).into_iter())
            .min_by(|a, b| far(a).total_cmp(&far(b)))
            .ok_or("nobody can stand on it")?;
        self.fetch(place);
        let mut w = Walker::new(place + Vec3::Y * EYES, Vec3::ZERO);
        self.walk(&mut w, begin, 0.2, Vec3::ZERO);
        self.walk(&mut w, begin + 0.2, 1.2, -out);
        self.walk(&mut w, begin + 1.4, 0.1, Vec3::ZERO);
        let held = w.feet();
        if w.climbing().is_none() {
            return Err(format!("not taken, from {place:.2} to {held:.2}"));
        }
        let (mut went, mut goes) = (0.0f32, 0.0f32);
        let mut t = 1.5;
        while t < period {
            self.walk(&mut w, begin + t, 0.1, Vec3::ZERO);
            t += 0.1;
            went = went.max(w.feet().distance(held));
            goes = goes.max(at(self, begin + t).distance(at(self, begin)));
        }
        let said = format!("held at {held:.2}, moved {went:.3} m while it went {goes:.1} m");
        if went < 0.05 && w.climbing().is_some() && !w.rides_along() {
            Ok(said)
        } else {
            Err(said)
        }
    }
    /// From places all over it, its edges too, and from each of its stops on: somebody does that for some rounds, and
    /// must never be off it. `late`: they come down on it a while after it has left. Gives how many did, and those who
    /// didn't: from which height, where on it, when they were off, and where they were then.
    fn stays(&mut self, index: usize, period: f64, rounds: f64, how: &str) -> (u32, Vec<String>) {
        let pose = |w: &Self, s: f64| w.touch.carries(0).expect("its movers").list(s)[index].2;
        let [min, max] = self.touch.carries(0).expect("its movers").list(0.0)[index].3;
        let (mut all, mut lost, mut stops) = (0, Vec::new(), Vec::<f32>::new());
        for k in 0..160 {
            let mut s = 1000.0 + period * k as f64 / 160.0;
            let rests = pose(self, s).pos.distance(pose(self, s + 1.5).pos) < 0.05;
            // What never rests begins somewhere.
            let last = k == 159 && stops.is_empty();
            let high = pose(self, s).pos.y;
            if !(rests || last) || stops.iter().any(|y| (y - high).abs() < 1.0) {
                continue;
            }
            stops.push(high);
            if let Some(after) = how.strip_prefix("late ") {
                let begins = pose(self, s).pos;
                while rests && pose(self, s).pos.distance(begins) < 0.05 {
                    s += 0.1;
                }
                s += after.parse::<f64>().expect("seconds");
            }
            let at = pose(self, s);
            let own = |p: Vec3| at.turn.inverse() * (p - at.pos);
            // A board is so long that nobody hovers right at the edge.
            self.edge = if how == "board" { 0.3 } else { 0.05 };
            let mut places = self.places(index, s);
            self.edge = 0.4;
            // Its floor, and not the tops of its walls.
            let low = places.iter().map(|p| p.y).fold(f32::MAX, f32::min);
            if !self.backs {
                places.retain(|p| p.y < low + 0.5);
            }
            // Whoever comes down on it can't have been in its walls.
            if how.starts_with("late") {
                places.retain(|p| self.in_things(*p + Vec3::Y * 0.9) < 0.02);
            }
            let mut done: Vec<Vec3> = Vec::new();
            for i in 0..49 {
                let part = |i: i32| i as f32 / 6.0;
                let to = min + (max - min) * Vec3::new(part(i % 7), 0.0, part(i / 7));
                let far = |p: &Vec3| (own(*p) - to).with_y(0.0).length();
                let near = places.iter().min_by(|a, b| far(a).total_cmp(&far(b)));
                let Some(&place) = near.filter(|p| !done.contains(p)) else {
                    continue;
                };
                done.push(place);
                self.touch.set_time(s);
                self.fetch(place);
                let first = own(place);
                // Where they walk to and fro they stay on it. Whoever runs needs room to turn.
                let room = if how == "runs" { 0.7 } else { 0.35 };
                let middle = ((min + max) * 0.5).with_y(0.0);
                let reach = ((max - min) * 0.5 - room).with_y(0.0).max(Vec3::ZERO);
                let home = first.with_y(0.0);
                let above = if how.starts_with("late") { 0.9 } else { 0.0 };
                let from = place + Vec3::Y * above;
                let mut who = if how == "board" {
                    Who::Board(Box::new(Rider::new(from, Vec3::ZERO, 0.0)))
                } else {
                    Who::Foot(Box::new(Walker::new(from + Vec3::Y * EYES, Vec3::ZERO)))
                };
                all += 1;
                let (mut t, mut feet, mut away) = (0.0f64, from, 0.0);
                while t < period * rounds {
                    t += DT as f64;
                    self.touch.set_time(s + t);
                    self.fetch(feet);
                    let p = pose(self, s + t);
                    let secs = t as f32;
                    let to = match how {
                        "walks" => Vec3::X * if secs % 2.0 < 1.0 { 0.5 } else { -0.5 },
                        "runs" => Vec3::new((secs * 3.0).sin(), 0.0, (secs * 3.0).cos()) * 0.6,
                        _ => Vec3::ZERO,
                    };
                    let mine = p.turn.inverse() * (feet - p.pos);
                    let way = if to == Vec3::ZERO {
                        to
                    } else {
                        let to = (home + to - middle).clamp(-reach, reach) + middle;
                        ((to - mine) * 3.0).with_y(0.0).clamp_length_max(1.0)
                    };
                    let wish = Wish {
                        way: (p.turn * way).with_y(0.0),
                        run: how == "runs",
                        ..Default::default()
                    };
                    let (rides, put);
                    match &mut who {
                        Who::Foot(w) => {
                            w.go(&self.touch, &[HERE], wish, DT);
                            (feet, rides) = (w.feet(), w.rides_along());
                            put = w.counts.rescued + w.counts.freed;
                        }
                        Who::Board(r) => {
                            r.go(&self.touch, &[HERE], wish, None, DT);
                            (feet, rides) = (r.feet(), r.rides_along());
                            put = r.counts.rescued + r.counts.freed;
                        }
                    }
                    let by = p.turn.inverse() * (feet - p.pos) - first;
                    let begins = secs < 1.5;
                    // At its end a lift's floor may lie a little below the one that it comes to.
                    // The ground there may reach into it, by up to 1.05 m in the Powder Hoist, and a board hovers half
                    // a metre over what is below it.
                    let most = if how == "board" { 1.7 } else { 1.3 };
                    // It may lead them further onto its floor, but not over its edge.
                    let on_it = first + by;
                    let over = on_it
                        .clamp(min, max)
                        .with_y(0.0)
                        .distance(on_it.with_y(0.0))
                        > 0.25;
                    let gone = over || !(-0.7..most).contains(&by.y);
                    // Where it rests its floor may lie just under the one that they stand on.
                    let rests = pose(self, s + t - DT as f64).pos.distance(p.pos) < 1e-4;
                    away = if rides || rests { 0.0 } else { away + DT };
                    if put > 0 || !begins && (gone || away > 1.0) {
                        lost.push(format!(
                            "{how} from y {:.1} at {first:.2} on it: off after {t:.1} s at {feet:.2}, {by:.2} from there, put {put}",
                            at.pos.y
                        ));
                        break;
                    }
                }
            }
        }
        (all, lost)
    }
    /// The heights at which it rests, with the number of 16 ways that lead off it there and those that lead back on.
    fn stops(&mut self, index: usize, period: f64) -> Vec<(f32, u32, u32)> {
        let at = |w: &Self, s: f64| w.touch.carries(0).expect("its movers").list(s)[index].2.pos;
        let mut stops: Vec<(f32, u32, u32)> = Vec::new();
        // Where one stands on it, seen from the mover: its floor may lie under the ground at a stop.
        let mut own = Vec::new();
        for k in 0..10 {
            let s = 1000.0 + period * k as f64 / 10.0;
            let p = self.touch.carries(0).expect("its movers").list(s)[index].2;
            let first = self.places(index, s).first().copied();
            own.extend(first.map(|f| p.turn.inverse() * (f - p.pos)));
        }
        let Some(own) = own.into_iter().min_by(|a, b| a.y.total_cmp(&b.y)) else {
            return stops;
        };
        for k in 0..160 {
            let s = 1000.0 + period * k as f64 / 160.0;
            let here = at(self, s);
            let rests = here.distance(at(self, s + 1.5)) < 0.05;
            if !rests || stops.iter().any(|p| (p.0 - here.y).abs() < 1.0) {
                continue;
            }
            let turn = self.touch.carries(0).expect("its movers").list(s)[index]
                .2
                .turn;
            let mut place = here + turn * own;
            self.touch.set_time(s);
            self.fetch(place);
            let (ball, up) = (Body::ball(0.25), Vec3::Y * 1.2);
            if let Some(h) = self.touch.sweep(&[HERE], &ball, place + up, -up * 2.0) {
                place.y = h.point.y + 0.01;
            }
            let (mut off, mut on) = (0, 0);
            for a in 0..16 {
                let a = a as f32 * std::f32::consts::TAU / 16.0;
                let way = Vec3::new(a.cos(), 0.0, a.sin());
                self.fetch(place);
                let mut w = Walker::new(place + Vec3::Y * EYES, Vec3::ZERO);
                self.walk(&mut w, s, 0.2, Vec3::ZERO);
                // For so long that it is well off: the mover may leave meanwhile.
                self.walk(&mut w, s + 0.2, 6.0, way);
                // Whoever pushes against a steep wall stands on nothing: hands off first.
                self.walk(&mut w, s + 6.2, 1.0, Vec3::ZERO);
                let put = w.counts.rescued + w.counts.freed;
                if std::env::var("SAY").is_ok() {
                    let (to, rides) = (w.feet() - place, w.rides_along());
                    println!("   {way:5.2} leads by {to:6.2} from {place:.2}, {rides} {put}");
                }
                let near = (w.feet() - place).with_y(0.0).length() < 1.5;
                if near || w.rides_along() || w.stands_on().is_none() || put > 0 {
                    continue;
                }
                off += 1;
                let mut b = Walker::new(w.feet() + Vec3::Y * EYES, Vec3::ZERO);
                let back = (place - w.feet()).with_y(0.0);
                self.walk(&mut b, s, 0.1, Vec3::ZERO);
                let secs = (back.length() / 5.0) as f64;
                self.walk(&mut b, s + 0.1, secs, back.normalize_or_zero());
                // It may have to come up first.
                let mut waits = s + 0.1 + secs;
                while !b.rides_along() && waits < s + period {
                    self.walk(&mut b, waits, 1.0, Vec3::ZERO);
                    waits += 1.0;
                }
                on += b.rides_along() as u32;
            }
            stops.push((here.y, off, on));
        }
        stops
    }
}

enum Who {
    Foot(Box<Walker>),
    Board(Box<Rider>),
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let zone = Zone::open(&args[0]);
    let text = std::fs::read_to_string(&args[1]).expect("its .carries");
    let mut carries = Carries::read(&text).expect("what carries people");
    let mut bad = 0;
    for name in carries.tie(&zone.movers, &zone.clip_keys) {
        println!("{name}: NOT IN THIS ZONE FILE  <--");
        bad += 1;
    }
    let list = carries.list(0.0);
    let mut touch = Touch::new();
    touch.put_carries(0, carries);
    let mut world = World {
        backs: false,
        edge: 0.4,
        touch,
        solid: zone.solid(),
        zone: &zone,
        page: Box::new([0; SLOT]),
    };
    let only = std::env::var("ONE").ok();
    let rounds = std::env::var("ROUNDS").map_or(1.0, |s| s.parse().expect("a number of rounds"));
    let says = std::env::var("SAY").is_ok();
    let every = std::env::var("SAY").map_or(1.0, |s| s.parse().unwrap_or(1.0f32));
    println!(
        "{:26} {:8} {:>5} {:>6} {:>5} {:>6} {:>6} {:>6} {:>6} {:>5} {:>7}",
        "mover", "how", "s", "on %", "went", "slid", "then", "in", "head", "put", "us/step"
    );
    for (i, (name, period, ..)) in list.iter().enumerate() {
        if only.as_ref().is_some_and(|o| !name.starts_with(o)) {
            continue;
        }
        // Where the world leaves room to get on.
        world.backs = BACKS.iter().any(|b| name.starts_with(b));
        // While it rests, if it ever does: nobody can get on in the middle of a fast ride.
        let mut times: Vec<(f32, f64)> = (0..64)
            .map(|k| {
                let s = 1000.0 + *period as f64 * k as f64 / 64.0;
                let at = |s: f64| world.touch.carries(0).expect("its movers").list(s)[i].2.pos;
                ((at(s).distance(at(s + 1.0)) * 10.0).round(), s)
            })
            .collect();
        times.sort_by(|a, b| a.0.total_cmp(&b.0));
        let start = (times.into_iter().step_by(4))
            .find_map(|(_, s)| world.places(i, s).first().map(|p| (s, *p)));
        let Some((begin, place)) = start else {
            println!("{name:26} NOBODY CAN STAND ON IT  <--");
            bad += 1;
            continue;
        };
        let pose = |world: &World, s: f64| world.touch.carries(0).expect("its movers").list(s)[i].2;
        let local = |world: &World, s: f64, p: Vec3| {
            let at = pose(world, s);
            at.turn.inverse() * (p - at.pos)
        };
        for how in ["stands", "walks", "runs", "jumps", "board"] {
            world.touch.set_time(begin);
            world.fetch(place);
            let mut who = if how == "board" {
                Who::Board(Box::new(Rider::new(place, Vec3::ZERO, 0.0)))
            } else {
                Who::Foot(Box::new(Walker::new(place + Vec3::Y * EYES, Vec3::ZERO)))
            };
            let first = local(&world, begin, place);
            let (mut t, mut on, mut near, mut all) = (0.0f64, 0, 0, 0);
            let (mut slid, mut deep, mut head, mut went) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
            let mut last = place;
            // How far they shift in the first round, and from then on.
            let (mut settled, mut stays, mut drifts) = (None, None, 0.0f32);
            let mut off = None;
            // Seconds for which it has been in something. A lift may take them past what it passes through itself.
            let mut is_in = 0.0f32;
            let clock = std::time::Instant::now();
            let mut work = std::time::Duration::ZERO;
            while t < *period as f64 * rounds + 2.0 {
                t += DT as f64;
                let now = begin + t;
                world.touch.set_time(now);
                world.fetch(last);
                let turn = pose(&world, now).turn;
                let secs = t as f32;
                let way = match how {
                    // To where it began and beyond it, there and back.
                    "walks" => {
                        let to = first + Vec3::X * if secs % 2.0 < 1.0 { 0.5 } else { -0.5 };
                        (to - local(&world, now, last))
                            .with_y(0.0)
                            .clamp_length_max(1.0)
                    }
                    "runs" => {
                        let to =
                            first + Vec3::new((secs * 3.0).sin(), 0.0, (secs * 3.0).cos()) * 0.6;
                        ((to - local(&world, now, last)) * 3.0)
                            .with_y(0.0)
                            .clamp_length_max(1.0)
                    }
                    _ => Vec3::ZERO,
                };
                let jump = how == "jumps" && secs > 1.0 && (secs % 1.5) < DT;
                let wish = Wish {
                    way: (turn * way).with_y(0.0),
                    run: how == "runs",
                    jump,
                    ..Default::default()
                };
                let began = clock.elapsed();
                let (feet, rides, put) = match &mut who {
                    Who::Foot(w) => {
                        w.go(&world.touch, &[HERE], wish, DT);
                        (
                            w.eyes() - Vec3::Y * EYES,
                            w.rides_along(),
                            w.counts.rescued + w.counts.freed,
                        )
                    }
                    Who::Board(r) => {
                        r.go(&world.touch, &[HERE], wish, None, DT);
                        (r.feet(), r.rides_along(), r.counts.rescued + r.counts.freed)
                    }
                };
                work += clock.elapsed() - began;
                // Where the body is now. What is seen of it eases up a step a little later, on still ground too.
                let stood = match &who {
                    Who::Foot(w) => Some(w.feet()),
                    Who::Board(_) => None,
                };
                went += feet.distance(last);
                last = feet;
                all += 1;
                on += rides as u32;
                let p = local(&world, now, feet);
                // At its end a lift's floor may lie a little below the one that it comes to.
                let left = (p - first).with_y(0.0).length() > 2.5 || (p.y - first.y).abs() > 3.0;
                near += (!left) as u32;
                if left {
                    off.get_or_insert((secs, feet));
                }
                if secs > 1.0 {
                    let s = *settled.get_or_insert(p);
                    if how == "stands" || how == "board" {
                        slid = slid.max((p - s).with_y(0.0).length());
                        if t > *period as f64 + 1.0 {
                            let s = *stays.get_or_insert(p);
                            drifts = drifts.max((p - s).with_y(0.0).length());
                        }
                    }
                    if rides && how != "board" {
                        // The body is up to one step ahead of the time that is shown.
                        let body = stood.unwrap_or(feet);
                        let here = [world.without_head(body), world.in_things(body)];
                        world.touch.set_time(now + DT as f64 * 0.5);
                        let now_in = [
                            here[0].min(world.without_head(body)),
                            here[1].min(world.in_things(body)),
                        ];
                        is_in = if now_in[1] > 0.05 { is_in + DT } else { 0.0 };
                        if is_in == 0.0 || is_in > 0.6 {
                            deep = deep.max(now_in[0]);
                            head = head.max(now_in[1]);
                        }
                        world.touch.set_time(now);
                    }
                }
                if says && (secs % every) < DT {
                    println!(
                        "   {secs:5.1} {} at {feet:7.2}, on it {p:6.2} {put}",
                        rides as u8
                    );
                }
                if put > 0 {
                    off.get_or_insert((secs, feet));
                    break;
                }
            }
            let put = match &who {
                Who::Foot(w) => w.counts.rescued + w.counts.freed,
                Who::Board(r) => r.counts.rescued + r.counts.freed,
            };
            // Whoever stands nearer to the landing than they are wide is moved aside by it once, and stays there.
            let slid_well = slid < 0.3 && drifts < 0.05;
            let fine =
                near == all && on * 2 > all && put == 0 && slid_well && deep < 0.05 && head < 0.05;
            bad += !fine as u32;
            println!(
                "{name:26} {how:8} {t:5.0} {:6.1} {went:5.0} {slid:6.3} {drifts:6.3} {deep:6.3} {head:6.3} {put:5} {:7.1}{}{}",
                on as f32 * 100.0 / all as f32,
                work.as_micros() as f64 / all as f64 / 2.0,
                if fine { "" } else { "  <--" },
                off.map_or(String::new(), |(s, p)| format!(
                    "  off after {s:.1} s at {p:.1}"
                )),
            );
        }
        if let Ok(mark) = std::env::var("LADDER") {
            let said = world.leaves(i, *period as f64, &mark);
            bad += said.is_err() as u32;
            println!("{name:26} a ladder beside it: {said:?}");
        }
        for how in [
            "stands", "walks", "runs", "board", "late 0.3", "late 1", "late 2",
        ] {
            let (all, lost) = world.stays(i, *period as f64, rounds, how);
            bad += lost.len() as u32;
            println!(
                "{name:26} all over it, {how}: {} of {all} stay for {rounds} rounds",
                all as usize - lost.len()
            );
            lost.iter().for_each(|l| println!("   {l}  <--"));
        }
        for (y, off, on) in world.stops(i, *period as f64) {
            println!(
                "{name:26} rests at y {y:.1}: {off} of 16 ways lead off it, {on} of them back on"
            );
        }
    }
    println!("{bad} wrong");
    std::process::exit((bad > 0) as i32);
}
