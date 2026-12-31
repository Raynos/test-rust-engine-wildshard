//! Rides everything of a zone that carries people for a whole round, and says how that went:
//! `cargo run --release -p physics --example carries -- zone.wshard zone.carries`
//!
//! Each is ridden standing, walking to and fro, running in circles, jumping, and on the board. It fails if somebody is
//! left behind, slides, is in something solid, or is put back. Then it says where one can walk off it while it rests, and
//! back on. With `ONE=name` only those whose name begins so, and
//! with `SAY=0.5` where the rider is every half second. `ROUNDS=10` rides ten rounds.
//! `ALL=16` rides from so many places spread over all of its floor, its corners and edges among them, and then somebody
//! runs up from the landing and jumps on as it leaves, from 16 sides and at eight moments: whoever got on has to stay.
//! Two things are no fault there. **Giving way:** whoever only stands may be moved aside if something of the world comes
//! through their old place on the deck within a second and a half, by half a metre at most, and has to be on the deck at
//! the end; without that it is sliding. **The board's start:** it starts where its middle is over the deck's floor. At a
//! round deck's rim feet can stand up to a hand's breadth further out. How many would be wrong without these two stands
//! beside it, from the same rides.
//! With `ALL=16`: `PLACE="0.71 -1.06 stands"` rides only from that place on the deck, `LAST=1` tells the last 2.4 seconds
//! of a ride that went wrong (`LAST=300` the last 30), `DECK=1` only what a film from the page needs to know, `HEIGHTS=1` only which floor it
//! takes, `OLD=1` begins where it used to, on a cage perhaps on its roof. `SOLID=file`: the solids of another file, such
//! as those of a zone that isn't cooked yet. `SEED=7`: other places on the deck, other moments, other ways round, always the
//! same ones for the same number. Everybody begins with the deck's own speed, and whoever rides the board stood there on foot for
//! half a second before, as every player did; `THROWN=1` puts them down at rest in the world, also on a deck that goes at 5 m/s,
//! as this program used to.
//! `YAW=180`: the way the board faces at the start, which matters where something passes its nose. `ENDS=1` tells to the
//! millimetre where each ride ended, to compare two programs, and of the board on its next line, over the whole ride and ten
//! times a second, how deep its rider was in something, how near to it they came, and how far its nose was in it.
//! Nobody starts inside a hollow wall or a closed box; how many places that cost stands at the end of each line. A ride that
//! went wrong is looked at again, on a line that begins with AGAIN: whoever ran or walked goes the same way on the lift
//! standing still, step by step in its own metres. If they fall there as well, the lift did nothing to them.

mod zone;

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::mover::Pose;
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
    /// Metres of its edge where nobody is put.
    rim: f32,
    /// The triangles of each mover, in its own metres and in the order of the list.
    shapes: Vec<Vec<[Vec3; 3]>>,
    /// How many places `places` left out last, as they are inside a wall.
    walled: usize,
    /// What `SEED` shifts, from 0 to 1 each: the places along and across, the moment, the ways. Without it the middles.
    shift: [f32; 4],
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
    /// Metres from the skin of somebody there to the nearest thing beside them, up to a metre.
    fn clear(&self, feet: Vec3) -> f32 {
        let middle = feet + Vec3::Y * (TALL * 0.5);
        let meets = |k: &i32| {
            let wider = Body::capsule(0.3 + *k as f32 * 0.01, TALL);
            self.touch.out_of(&[HERE], &wider, middle).length() > 1e-4
        };
        (0..100).find(meets).unwrap_or(100) as f32 * 0.01
    }
    /// How far the nose of that board is in something, in metres.
    fn nose_in(&self, r: &Rider) -> f32 {
        let (yaw, long) = (r.riding().yaw, r.mount().nose);
        let from = r.feet() + Vec3::Y * (TALL * 0.5 + 0.1);
        let way = Vec3::new(yaw.sin(), 0.0, yaw.cos()) * long;
        let hit = self.touch.sweep(&[HERE], &Body::capsule(0.3, TALL), from, way);
        hit.map_or(0.0, |h| (1.0 - h.part) * long)
    }
    /// Somebody there has a wall in them. A wall is hollow: whoever stands in the middle of a thin one touches neither
    /// side with their skin, and `in_things` finds nothing. So it looks from their middle outwards, and back.
    fn in_a_wall(&self, feet: Vec3) -> bool {
        const WITHIN: f32 = 0.27;
        let ball = Body::ball(0.01);
        [0.5, 0.9, 1.3].iter().any(|&high| {
            let middle = feet + Vec3::Y * high;
            (0..16).any(|k| {
                let (sin, cos) = (k as f32 * std::f32::consts::TAU / 16.0).sin_cos();
                let out = Vec3::new(sin, 0.0, cos) * WITHIN;
                let steep = |from: Vec3, way: Vec3| {
                    let hit = self.touch.sweep(&[HERE], &ball, from, way);
                    hit.is_some_and(|h| h.normal.y.abs() < 0.64)
                };
                steep(middle, out) || steep(middle + out, -out)
            })
        })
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
        self.walled = 0;
        let ball = Body::ball(0.25);
        for i in 0..13 {
            for k in 0..13 {
                // Not on its edge, outside its walls.
                let part = |i: i32, a: f32, b: f32, shift: f32| {
                    let edge = ((b - a) * 0.25).min(self.rim);
                    a + edge + (b - a - 2.0 * edge) * (i as f32 + shift) / 13.0
                };
                let top = Vec3::new(
                    part(i, min.x, max.x, self.shift[0]),
                    max.y + 1.0,
                    part(k, min.z, max.z, self.shift[1]),
                );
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
                    let free = own && h.normal.y > 0.95 && self.in_things(feet) < 0.02;
                    let p = pose.turn.inverse() * (feet - pose.pos);
                    let closed = || is_closed_in(&self.shapes[index], p + Vec3::Y * 0.9);
                    if free && (self.in_a_wall(feet) || closed()) {
                        self.walled += 1;
                    } else if free {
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
    /// Somebody on foot on that mover, there, at that time, with its own speed: they came aboard before that. Set down at rest on a
    /// deck that arrives with 5 m/s, somebody at its rim is behind it at once.
    fn stands(&self, index: usize, seconds: f64, place: Vec3) -> Walker {
        let pose = |s: f64| self.touch.carries(0).expect("its movers").list(s)[index].2;
        let (now, soon) = (pose(seconds), pose(seconds + DT as f64));
        let then = soon.pos + soon.turn * (now.turn.inverse() * (place - now.pos));
        let goes = if std::env::var("THROWN").is_ok() { Vec3::ZERO } else { (then - place) / DT };
        Walker::new(place + Vec3::Y * EYES, goes)
    }
    /// The board under somebody who stood on that mover, there, at that time.
    fn boards(&mut self, index: usize, begin: f64, place: Vec3) -> Rider {
        if std::env::var("THROWN").is_ok() {
            return Rider::new(place, Vec3::ZERO, faces());
        }
        const STOOD: f64 = 0.5;
        let pose = |w: &Self, s: f64| w.touch.carries(0).expect("its movers").list(s)[index].2;
        let (then, now) = (pose(self, begin - STOOD), pose(self, begin));
        let from = then.pos + then.turn * (now.turn.inverse() * (place - now.pos));
        self.fetch(from);
        self.touch.set_time(begin - STOOD);
        let mut w = self.stands(index, begin - STOOD, from);
        self.walk(&mut w, begin - STOOD, STOOD - DT as f64 * 0.5, Vec3::ZERO);
        self.touch.set_time(begin);
        self.fetch(place);
        Rider::new(w.feet(), w.velocity(), faces()).with_ride(w.ride())
    }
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

/// Which way they want to go on it, in its own metres: from the place towards the middle and back, or in a circle that
/// begins there.
fn steers(how: &str, secs: f32, first: Vec3, inner: Vec3, shift: f32, at: Vec3) -> Vec3 {
    let to = match how {
        "walks" if secs % 2.0 < 1.0 => first + inner,
        "runs" => {
            let round = if shift < 0.5 { -0.5 } else { 0.5 };
            first
                + inner * (0.5 - 0.5 * (secs * 3.0).cos())
                + inner.cross(Vec3::Y) * round * (secs * 3.0).sin()
        }
        _ => first,
    };
    let way = (to - at).with_y(0.0);
    match how {
        "walks" => way.clamp_length_max(0.5),
        "runs" => (way * 3.0).clamp_length_max(1.0),
        _ => Vec3::ZERO,
    }
}

/// How a second look at a ride goes: as in the count; on the lift standing still, with the very steps of the first,
/// which are written down in the lift's own metres; or there, steering for the same course again.
enum Look<'a> {
    Rides,
    Steps(&'a [Vec3]),
    Course,
}
/// A ride of the count: on which lift, from when and where on, how, and the way from there towards the middle.
struct Ride<'a> {
    i: usize,
    begin: f64,
    place: Vec3,
    how: &'a str,
    inner: Vec3,
}
/// What came of it: the steps, when they left it for good, and how far they were from their place at most and last.
struct Seen {
    steps: Vec<Vec3>,
    off: Option<f64>,
    most: f32,
    end: f32,
}

/// One ride again, for `secs` seconds, that no shove ends. Off it is who for half a second stands on something else, or
/// falls a metre.
fn look(world: &mut World, ride: &Ride, secs: f64, look: &Look) -> Seen {
    let &Ride { i, begin, place, how, inner } = ride;
    let pose = |w: &World, s: f64| w.touch.carries(0).expect("its movers").list(s)[i].2;
    let local = |at: Pose, p: Vec3| at.turn.inverse() * (p - at.pos);
    world.touch.set_time(begin);
    world.fetch(place);
    let mut who = if how == "board" {
        Who::Board(Box::new(world.boards(i, begin, place)))
    } else {
        Who::Foot(Box::new(world.stands(i, begin, place)))
    };
    let first = local(pose(world, begin), place);
    let mut seen = Seen { steps: vec![], off: None, most: 0.0, end: 0.0 };
    let (mut t, mut last, mut away) = (0.0f64, place, None::<f64>);
    while t < secs {
        t += DT as f64;
        let now = if matches!(look, Look::Rides) { begin + t } else { begin };
        world.touch.set_time(now);
        world.fetch(last);
        let deck = pose(world, now);
        let way = match look {
            Look::Steps(all) => all.get(seen.steps.len()).copied().unwrap_or(Vec3::ZERO),
            _ => steers(how, t as f32, first, inner, world.shift[3], local(deck, last)),
        };
        seen.steps.push(way);
        let wish = Wish {
            way: (deck.turn * way).with_y(0.0),
            run: how == "runs",
            ..Default::default()
        };
        let on = match &mut who {
            Who::Foot(w) => {
                w.go(&world.touch, &[HERE], wish, DT);
                last = w.eyes() - Vec3::Y * EYES;
                w.rides_on()
            }
            Who::Board(r) => {
                r.go(&world.touch, &[HERE], wish, None, DT);
                last = r.feet();
                r.rides_on()
            }
        };
        let p = local(deck, last);
        seen.end = (p - first).with_y(0.0).length();
        seen.most = seen.most.max(seen.end);
        if on.is_some_and(|o| o.number() == i) && p.y > first.y - 1.0 {
            away = None;
        } else if t - *away.get_or_insert(t) > 0.5 || p.y < first.y - 1.0 {
            seen.off = away;
            break;
        }
    }
    seen
}

/// A ride that went wrong once more. Whoever stood: off it or not, and how far they were shoved. Whoever walked or ran:
/// whether the same way leads over the edge on the lift standing still, too.
fn again(world: &mut World, ride: &Ride, secs: f64) -> String {
    let tell = |s: &Seen| s.off.map_or("stays on".into(), |t| format!("off after {t:.1} s"));
    let rides = look(world, ride, secs, &Look::Rides);
    let mut told = format!("rides: {}, at most {:.2} m from its place, {:.2} m at the end", tell(&rides), rides.most, rides.end);
    if matches!(ride.how, "walks" | "runs") {
        let end = rides.steps.len() as f64 * DT as f64;
        let steps = look(world, ride, end, &Look::Steps(&rides.steps));
        let course = look(world, ride, end, &Look::Course);
        told += &format!("; standing still, same steps: {}; same course: {}", tell(&steps), tell(&course));
    }
    told
}

/// Rides from `many` places spread over its floor, and then jumps on late. Says how often that went wrong.
fn everywhere(
    world: &mut World,
    i: usize,
    name: &str,
    period: f64,
    begin: f64,
    many: usize,
    rounds: f64,
) -> u32 {
    let pose = |w: &World, s: f64| w.touch.carries(0).expect("its movers").list(s)[i].2;
    let local = |w: &World, s: f64, p: Vec3| {
        let at = pose(w, s);
        at.turn.inverse() * (p - at.pos)
    };
    let found = world.places(i, begin);
    let (free, walled) = (found.len(), world.walled);
    // Its lowest floor alone, not a rim or a rail under or over it: at least a third as many places as the widest has.
    let wide = |y: f32| found.iter().filter(|p| (p.y - y).abs() < 0.15).count();
    let widest = found.iter().map(|p| wide(p.y)).max().expect("a place");
    let part = std::env::var("PART").map_or(3, |p| p.parse().expect("a number"));
    let floor = (found
        .iter()
        .filter(|p| wide(p.y) * part >= widest || wide(p.y) >= 8))
    .map(|p| p.y)
    .fold(f32::MAX, f32::min);
    if std::env::var("HEIGHTS").is_ok() {
        let mut heights: Vec<(i32, usize)> = found
            .iter()
            .map(|p| ((p.y - pose(world, begin).pos.y) * 10.0).round() as i32)
            .map(|h| (h, 1))
            .collect();
        heights.sort();
        heights.dedup_by(|a, b| {
            a.0 == b.0 && {
                b.1 += 1;
                true
            }
        });
        println!(
            "{name}: tenths of a metre over its middle, and places there: {heights:?}; taken {:.2}",
            floor - pose(world, begin).pos.y
        );
        return 0;
    }
    // The next place is always the one furthest from all that are taken.
    let left: Vec<Vec3> = found
        .into_iter()
        .filter(|p| (p.y - floor).abs() < 0.3)
        .collect();
    let own = pose(world, begin);
    let stands = own.turn.inverse() * (left[0] - own.pos);
    let mut taken = vec![left[0]];
    while taken.len() < many {
        let far = |p: &Vec3| {
            taken
                .iter()
                .map(|t| t.distance(*p))
                .fold(f32::MAX, f32::min)
        };
        let next = *left
            .iter()
            .max_by(|a, b| far(a).total_cmp(&far(b)))
            .expect("a place");
        if far(&next) < 0.3 {
            break;
        }
        taken.push(next);
    }
    let middle = left.iter().sum::<Vec3>() / left.len() as f32;
    // DECK: for a film from the page. When it rests, where one can stand, and where the deck is every tenth of a second.
    if std::env::var("DECK").is_ok() {
        let tell = |p: Vec3| format!("{:.3},{:.3},{:.3}", p.x, p.y, p.z);
        let far = |p: &Vec3| (*p - middle).with_y(0.0).length();
        let mut corners = taken.clone();
        corners.sort_by(|a, b| far(b).total_cmp(&far(a)));
        let inmost = taken
            .iter()
            .min_by(|a, b| far(a).total_cmp(&far(b)))
            .expect("a place");
        let places: Vec<String> = [*inmost]
            .iter()
            .chain(corners.iter().take(4))
            .map(|p| tell(*p))
            .collect();
        let steps = (period * 10.0).ceil() as usize;
        let deck: Vec<String> = (0..steps)
            .map(|k| tell(pose(world, k as f64 * period / steps as f64).pos))
            .collect();
        println!(
            "DECK {name} {period} {:.3} {} {} {}",
            begin.rem_euclid(period),
            tell(own.pos),
            places.join(" "),
            deck.join(" ")
        );
        return 0;
    }
    let ends = std::env::var("ENDS").is_ok();
    let (mut bad, mut rides, mut gave, mut before) = (0, 0, 0, 0);
    for place in &taken {
        for how in ["stands", "walks", "runs", "board"] {
            world.touch.set_time(begin);
            // PLACE: only that one ride, such as "1.05 1.48 stands".
            let named = local(world, begin, *place);
            if std::env::var("PLACE").is_ok_and(|p| {
                !p.split(',')
                    .any(|p| p == format!("{:.2} {:.2} {how}", named.x, named.z))
            }) {
                continue;
            }
            world.fetch(*place);
            // At a round deck's rim feet stand with their middle beside it. A board slides off there.
            let mut from = *place;
            let on_deck = |w: &World, p: Vec3| {
                let h = w.touch.sweep(
                    &[HERE],
                    &Body::ball(0.01),
                    p + Vec3::Y * 0.5,
                    // Its floor, and not the slope of its rim.
                    Vec3::Y * -0.55,
                );
                h.is_some_and(|h| h.on.is_some_and(|o| o.number() == i))
            };
            while how == "board" && !on_deck(world, from) && (from - middle).with_y(0.0).length() > 0.1 {
                from += (middle - from).with_y(0.0).clamp_length_max(0.05);
            }
            // Without the rule about its start the board begins at the place itself. That ride counts only there.
            let moved = from != *place;
            for (place, counts, old_rule) in [(&from, true, !moved), (place, false, true)] {
                if !counts && !moved {
                    continue;
                }
                let mut who = if how == "board" {
                    Who::Board(Box::new(world.boards(i, begin, *place)))
                } else {
                    Who::Foot(Box::new(world.stands(i, begin, *place)))
                };
                let first = local(world, begin, *place);
                let inner = (local(world, begin, middle) - first)
                    .with_y(0.0)
                    .clamp_length_max(1.0);
                let (mut t, mut last, mut head, mut why) = (0.0f64, *place, 0.0f32, None);
                // Of the board, once it stands there: how far its rider was in something, how near to it, and its nose.
                let mut board = [0.0f32, 1.0, 0.0];
                let mut ring: Vec<String> = vec![];
                let tells: usize = std::env::var("LAST").map_or(0, |n| n.parse().unwrap_or(0));
                let mut settled = None;
                // What the ride would be called without the rules, and since when and from where it gives way.
                let (mut plain, mut gives, mut given) = (None, None::<(f64, Vec3)>, false);
                while t < period * rounds + 2.0 && why.is_none() {
                    t += DT as f64;
                    let now = begin + t;
                    world.touch.set_time(now);
                    world.fetch(last);
                    let secs = t as f32;
                    let way = steers(how, secs, first, inner, world.shift[3], local(world, now, last));
                    let wish = Wish {
                        way: (pose(world, now).turn * way).with_y(0.0),
                        run: how == "runs",
                        ..Default::default()
                    };
                    let (feet, put, body) = match &mut who {
                        Who::Foot(w) => {
                            w.go(&world.touch, &[HERE], wish, DT);
                            (
                                w.eyes() - Vec3::Y * EYES,
                                w.counts.rescued + w.counts.freed,
                                w.rides_along().then(|| w.feet()),
                            )
                        }
                        Who::Board(r) => {
                            r.go(&world.touch, &[HERE], wish, None, DT);
                            let tenth = ((t / DT as f64).round() as u32).is_multiple_of(6);
                            if ends && tenth && secs > 1.0 {
                                let nose = world.nose_in(r);
                                board[0] = board[0].max(world.in_things(r.feet()));
                                board[1] = board[1].min(world.clear(r.feet()));
                                board[2] = board[2].max(nose);
                            }
                            (r.feet(), r.counts.rescued + r.counts.freed, None)
                        }
                    };
                    last = feet;
                    let p = local(world, now, feet);
                    if let (Some(body), true) = (body, secs > 1.0) {
                        let here = world.in_things(body);
                        world.touch.set_time(now + DT as f64 * 0.5);
                        head = head.max(here.min(world.in_things(body)));
                        world.touch.set_time(now);
                    }
                    if std::env::var("LAST").is_ok()
                        && ((t / DT as f64).round() as u32).is_multiple_of(6)
                    {
                        let on = if let Who::Foot(w) = &who {
                            (w.stands_on().is_some(), w.rides_along(), w.velocity())
                        } else {
                            (false, false, Vec3::ZERO)
                        };
                        ring.push(format!("  {t:.2} s feet {feet:.2}, on it {p:.2}, deck {:.2}, stands, rides, speed {on:.2?}, in something {:.3}", pose(world, now).pos, world.in_things(feet)));
                        if ring.len() > tells.max(24) {
                            ring.remove(0);
                        }
                    }
                    let shift = (p - first).with_y(0.0).length();
                    let wrong = if put > 0 {
                        Some("put back")
                    } else if (p.y - first.y).abs() > 3.0 || shift > 3.5 {
                        Some("left behind")
                    } else if head > 0.05 {
                        Some("in a beam")
                    } else {
                        None
                    };
                    why = why.or(wrong);
                    plain = plain.or(wrong);
                    if let Some((since, was)) = gives {
                        if (p - was).with_y(0.0).length() > 0.5 {
                            why = why.or(Some("is moved too far"));
                        }
                        if t - since > 1.5 {
                            (gives, settled) = (None, Some(p));
                        }
                    } else if wrong.is_none()
                        && how == "stands"
                        && secs > 1.0
                        && (p - *settled.get_or_insert(p)).with_y(0.0).length() > 0.3
                    {
                        let was = settled.expect("a place");
                        plain = plain.or(Some("slides"));
                        let mut meets = false;
                        for k in 0..40 {
                            let s = now - 1.5 + k as f64 * 0.08;
                            let deck = pose(world, s);
                            let there = deck.pos + deck.turn * was;
                            world.touch.set_time(s);
                            world.fetch(there);
                            meets |= world.in_things(there) > 0.02;
                        }
                        world.touch.set_time(now);
                        gave += u32::from(meets && counts);
                        given |= meets;
                        if meets {
                            gives = Some((t, was));
                        } else {
                            why = why.or(Some("slides"));
                        }
                    }
                }
                if given && why.is_none() {
                    let p = local(world, begin + t, last);
                    if matches!(&who, Who::Foot(w) if !w.rides_along())
                        || (p.y - first.y).abs() > 0.4
                    {
                        why = Some("not on it at the end");
                    }
                }
                before += u32::from(old_rule && (plain.is_some() || why.is_some()));
                if !counts {
                    continue;
                }
                rides += 1;
                if ends {
                    let to = local(world, begin + t, last);
                    println!("END {name} {how} {first:.3} {t:.2} s {last:.3} {to:.3} {why:?}");
                    if how == "board" {
                        let [deep, near, nose] = board;
                        println!("NEAR {name} {first:.3} in {deep:.3} near {near:.2} nose {nose:.2}");
                    }
                }
                if let Some(why) = why {
                    bad += 1;
                    for line in &ring {
                        println!("{line}");
                    }
                    println!(
                        "{name:26} {how:8} from {place:.2} ({first:.2} on it): {why} after {t:.1} s at {last:.2}  <--"
                    );
                    let whole = period * rounds + 2.0;
                    let told = again(world, &Ride { i, begin, place: *place, how, inner }, whole);
                    println!("AGAIN {name} {how} {first:.2} {told}");
                }
            }
        }
    }
    println!(
        "{name:26} {} places on its floor, {rides} rides of {rounds} rounds, {bad} wrong ({before} without the rules); {gave} times one gave way; {walled} of {} places left out, inside a wall",
        taken.len(),
        free + walled
    );
    // The moments at which it leaves a stop.
    let still = |w: &World, s: f64| pose(w, s).pos.distance(pose(w, s + 0.1).pos) < 0.002;
    let mut leaves: Vec<(f64, Vec3)> = Vec::new();
    for k in 0..(period * 10.0) as usize {
        let s = 1000.0 + k as f64 * 0.1;
        let at = pose(world, s).pos;
        if still(world, s)
            && !still(world, s + 0.1)
            && leaves.iter().all(|l| l.1.distance(at) > 1.0)
        {
            leaves.push((s + 0.1, at));
        }
    }
    let (mut tries, mut got, mut lost) = (0, 0, 0);
    for (leave, _) in leaves {
        let rests = pose(world, leave - 0.2);
        let here = rests.pos + rests.turn * stands;
        for a in 0..16 {
            let a = (a as f32 + world.shift[3] - 0.5) * std::f32::consts::TAU / 16.0;
            let out = Vec3::new(a.cos(), 0.0, a.sin());
            // Off it while it rests: whoever comes to stand on the landing is who runs up.
            world.touch.set_time(leave - 0.2);
            world.fetch(here);
            let mut on_land = None;
            for far in 2..12 {
                let from = here + out * far as f32 * 0.75 + Vec3::Y * 1.0;
                world.fetch(from);
                if let Some(h) = world
                    .touch
                    .sweep(&[HERE], &Body::ball(0.25), from, Vec3::Y * -1.8)
                {
                    let feet = Vec3::new(from.x, h.point.y + 0.01, from.z);
                    if h.on.is_none() && h.normal.y > 0.9 && world.in_things(feet) < 0.02 {
                        on_land = Some(feet);
                        break;
                    }
                }
            }
            let Some(land) = on_land else { continue };
            for late in 0..8 {
                let late = (late as f64 + world.shift[2] as f64 - 0.5).max(0.0) * 0.15;
                // They jump at its rim, so that they come down on it `late` after it left.
                let far = (here - land).with_y(0.0).length();
                let secs = (far / 6.0) as f64;
                let start = leave + late - secs;
                world.touch.set_time(start);
                world.fetch(land);
                let mut w = Walker::new(land + Vec3::Y * EYES, Vec3::ZERO);
                let (mut t, mut on, mut since, mut off) = (0.0f64, false, 0.0f64, false);
                while t < secs + 3.0 + period * if on { 1.0 } else { 0.0 } {
                    t += DT as f64;
                    let now = start + t;
                    world.touch.set_time(now);
                    world.fetch(w.feet());
                    let deck = pose(world, now);
                    let to = (deck.pos + deck.turn * stands - w.feet()).with_y(0.0);
                    let way = if to.length() > 0.4 {
                        to.normalize()
                    } else {
                        Vec3::ZERO
                    };
                    let jump = !on && (t - secs * 0.4).abs() < DT as f64 * 0.6;
                    w.go(
                        &world.touch,
                        &[HERE],
                        Wish {
                            way,
                            run: true,
                            jump,
                            ..Default::default()
                        },
                        DT,
                    );
                    if w.rides_along() && !on && to.length() < 0.8 {
                        (on, since) = (true, t);
                    }
                    let p = local(world, now, w.feet()) - local(world, leave - 0.2, here);
                    if std::env::var("FOLLOW").is_ok()
                        && (late - 0.6).abs() < 0.01
                        && ((t / DT as f64).round() as u32).is_multiple_of(2)
                    {
                        println!(
                            "  {t:.2} s feet {:.2} over the deck's floor {:.2}, aside {:.2}, rides {}, stands {:?}, speed {:.2}",
                            w.feet(),
                            p.y,
                            to.length(),
                            w.rides_along(),
                            w.stands_on(),
                            w.velocity()
                        );
                    }
                    // Late enough, they come down on its roof, and that carries them as well.
                    if on
                        && t > since + 1.0
                        && (!(-1.0..6.5).contains(&p.y) || w.counts.rescued + w.counts.freed > 0)
                    {
                        off = true;
                        break;
                    }
                    // It rests again: they are there.
                    if on && t > since + 3.0 && still(world, now) {
                        break;
                    }
                }
                tries += 1;
                got += u32::from(on);
                if off {
                    lost += 1;
                    let p = local(world, start + t, w.feet()) - local(world, leave - 0.2, here);
                    println!(
                        "  then {:.1} m over the deck's floor, rides {}, put back {}",
                        p.y,
                        w.rides_along(),
                        w.counts.rescued + w.counts.freed
                    );
                    println!(
                        "{name:26} jumps on {late:.2} s late from {land:.2}: got on and lost it after {t:.1} s at {:.2}  <--",
                        w.feet()
                    );
                }
            }
        }
    }
    println!("{name:26} {tries} late jumps, {got} got on, {lost} of them lost it");
    bad + lost
}

/// The triangles of each mover in a `.carries` file.
fn shapes(text: &str) -> Vec<Vec<[Vec3; 3]>> {
    let (mut all, mut points): (Vec<Vec<[Vec3; 3]>>, Vec<Vec3>) = (Vec::new(), Vec::new());
    for line in text.lines() {
        let mut words = line.split_whitespace();
        match words.next() {
            Some("mover") => all.push(Vec::new()),
            Some("points") => {
                let n: Vec<f32> = words.map(|w| w.parse().expect("a number")).collect();
                points = n.as_chunks::<3>().0.iter().map(|p| Vec3::from(*p) / 100.0).collect();
            }
            // What it is of, and whether it counts from both sides, come first.
            Some("faces") => {
                let n: Vec<usize> = (words.skip(2)).map(|w| w.parse().expect("a number")).collect();
                let mover = all.last_mut().expect("a mover");
                mover.extend(n.as_chunks::<3>().0.iter().map(|t| t.map(|k| points[k])));
            }
            _ => {}
        }
    }
    all
}

/// The place is inside something closed, such as a tank or a whole coach made of one box: on each of three ways out of
/// there one leaves more than one enters. A roof over a cage is entered and left again.
fn is_closed_in(shape: &[[Vec3; 3]], at: Vec3) -> bool {
    // Not quite along the axes, or it would go through edges.
    let ways = [Vec3::new(0.013, 1.0, 0.017), Vec3::new(1.0, 0.019, 0.011), Vec3::new(0.007, 0.023, 1.0)];
    ways.iter().all(|way| {
        let leaves = |t: &[Vec3; 3]| {
            let (u, v) = (t[1] - t[0], t[2] - t[0]);
            let across = way.cross(v);
            let det = u.dot(across);
            if det.abs() < 1e-9 {
                return 0;
            }
            let from = at - t[0];
            let a = from.dot(across) / det;
            let q = from.cross(u);
            let (b, far) = (way.dot(q) / det, v.dot(q) / det);
            let meets = a >= 0.0 && b >= 0.0 && a + b <= 1.0 && far > 0.0;
            if meets { det.signum() as i32 } else { 0 }
        };
        shape.iter().map(leaves).sum::<i32>() != 0
    })
}

/// The way the board faces when a ride begins, from `YAW` in degrees: 0 is +Z, 90 is +X.
fn faces() -> f32 {
    let yaw = std::env::var("YAW").map_or(0.0, |y| y.parse::<f32>().expect("degrees"));
    yaw.to_radians()
}

/// Four shares between 0.05 and 0.95 out of `SEED`, or the middles.
fn shifts() -> [f32; 4] {
    let Some(mut n) = (std::env::var("SEED").ok()).map(|s| s.parse::<u64>().expect("a number"))
    else {
        return [0.5; 4];
    };
    std::array::from_fn(|_| {
        // Splitmix64.
        n = n.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let z = (n ^ (n >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        let z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        0.05 + 0.9 * ((z ^ (z >> 31)) >> 40) as f32 / (1u64 << 24) as f32
    })
}

enum Who {
    Foot(Box<Walker>),
    Board(Box<Rider>),
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut zone = Zone::open(&args[0]);
    // The solids alone from elsewhere, such as those of a zone that isn't cooked yet; what moves comes from the zone's file.
    if let Ok(file) = std::env::var("SOLID") {
        let alone = Zone::open(&file);
        let cooked = std::mem::replace(&mut zone, alone);
        (zone.movers, zone.clip_keys) = (cooked.movers, cooked.clip_keys);
    }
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
        rim: if std::env::var("ALL").is_ok() {
            0.1
        } else {
            0.4
        },
        shapes: shapes(&text),
        walled: 0,
        shift: shifts(),
        touch,
        solid: zone.solid(),
        zone: &zone,
        page: Box::new([0; SLOT]),
    };
    let moment = world.shift[2] as f64 - 0.5;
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
                let s = 1000.0 + *period as f64 * (k as f64 + moment) / 64.0;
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
        if std::env::var("WHERE").is_ok() {
            // Where to stand on it, and when: seconds into its round.
            println!(
                "{name} {period} {:.3} {:.2} {:.2} {:.2}",
                begin % *period as f64,
                place.x,
                place.y,
                place.z
            );
            continue;
        }
        if let Ok(many) = std::env::var("ALL") {
            // A cage has a roof, and at some stops the landing's edge leaves no room on its floor. The rest at which
            // most places are free on the lowest floor that is ever free.
            let mut rests: Vec<(f64, Vec<f32>)> = vec![];
            for k in 0..64 {
                let s = 1000.0 + *period as f64 * (k as f64 + moment) / 64.0;
                if pose(&world, s).pos.distance(pose(&world, s + 0.5).pos) < 0.002 {
                    let found = world.places(i, s);
                    rests.push((s, found.iter().map(|p| local(&world, s, *p).y).collect()));
                }
            }
            let low = rests
                .iter()
                .flat_map(|r| r.1.iter())
                .copied()
                .fold(f32::MAX, f32::min);
            let free = |r: &(f64, Vec<f32>)| r.1.iter().filter(|y| **y < low + 0.5).count();
            let best = rests.iter().fold(None, |b: Option<&(f64, Vec<f32>)>, r| {
                if b.is_some_and(|b| free(b) >= free(r)) {
                    b
                } else {
                    Some(r)
                }
            });
            if std::env::var("HEIGHTS").is_ok() {
                let all: Vec<String> = rests
                    .iter()
                    .map(|r| {
                        format!(
                            "{:.0} s at {:.1}: {} of {}",
                            r.0 - 1000.0,
                            pose(&world, r.0).pos.y,
                            free(r),
                            r.1.len()
                        )
                    })
                    .collect();
                println!(
                    "{name}: rests, free places on the lowest floor ({low:.2}) of all: {}",
                    all.join("; ")
                );
            }
            let begin = if std::env::var("OLD").is_ok() {
                begin
            } else {
                best.map_or(begin, |b| b.0)
            };
            bad += everywhere(
                &mut world,
                i,
                name,
                *period as f64,
                begin,
                many.parse().expect("a number"),
                rounds,
            );
            continue;
        }
        for how in ["stands", "walks", "runs", "jumps", "board"] {
            world.touch.set_time(begin);
            world.fetch(place);
            let mut who = if how == "board" {
                Who::Board(Box::new(world.boards(i, begin, place)))
            } else {
                Who::Foot(Box::new(world.stands(i, begin, place)))
            };
            let first = local(&world, begin, place);
            let (mut t, mut on, mut near, mut all) = (0.0f64, 0, 0, 0);
            let (mut slid, mut deep, mut head, mut went) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
            let mut last = place;
            // How far they shift in the first round, and from then on.
            let (mut settled, mut stays, mut drifts) = (None, None, 0.0f32);
            let mut off = None;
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
                        deep = deep.max(here[0].min(world.without_head(body)));
                        head = head.max(here[1].min(world.in_things(body)));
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
        for (y, off, on) in world.stops(i, *period as f64) {
            println!(
                "{name:26} rests at y {y:.1}: {off} of 16 ways lead off it, {on} of them back on"
            );
        }
    }
    println!("{bad} wrong");
    std::process::exit((bad > 0) as i32);
}
