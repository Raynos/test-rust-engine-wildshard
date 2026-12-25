//! Climbs every ladder and wall that is marked in a zone, on what is solid there: on from the ground, up, off at the
//! top, on again up there, down, and off at the bottom. Then up and down at its left edge, its right edge and between, standing, walking and running, on by a jump from either side, off by a jump half way, and two at once who meet. `cargo run --release -p physics --example ladders -- a.wshard a.winds`
//!
//! `COMES=name,name` (or `COMES=all`) instead: how a player comes to those. From the foot it goes everywhere up to 12 m
//! off from where somebody gets there, on foot or with a jump, and from up to 150 of these places somebody runs and
//! somebody walks to it by that way, round corners too, up and down again. They aim at five parts of its width in turn.
//! Then it tells how fast they were as they took hold, at which part, and where in front of it one can stand at all.
//! `TOPS=name,name` (or `TOPS=all`): over the edge at its head from 21 places across it, and straight down until they stand.
//! Whoever still hangs there after that tries it with a jump, and by going along it to either side.
//! `BARE=1`, broken on purpose: nothing can be climbed, and nobody may come out right.

#[allow(dead_code)] // Nothing moves here.
mod zone;

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, How, Near, TALL, Touch, Walker, Winds, Wish};
use zone::Zone;

const DT: f32 = 1.0 / 60.0;
const CELL: f32 = format::GROUND_CELL;
/// Hand over hand is no faster than this, and a fall is.
const FALLS: f32 = 7.0;
/// Nor does anybody drop so far, from where they last stood or held on to where they do next. A step down has up to
/// half a metre.
const DROPS: f32 = 0.7;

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
            self.inside = self.inside.max(deep.length());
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

fn say(good: bool) -> &'static str {
    if good { "yes" } else { "NO" }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let text = std::fs::read_to_string(args.next().expect("a .winds")).expect("the marks");
    let zone = Zone::open(&path);
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    // Broken on purpose: nothing there can be climbed, so nobody may get up.
    if std::env::var("BARE").is_err() {
        touch.put_winds(0, Winds::read(&text).expect("the marks"));
    }
    let world = &mut World {
        touch,
        near,
        zone: &zone,
    };
    let (mut all, mut good, mut why) = (0, 0, Vec::new());
    println!("{path}");
    println!(
        "| what | m | on | up | off | on top | down | off | edges | straight | side | let go | two | drop |"
    );
    println!("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        let (Some(what @ ("ladder" | "wall")), Some(name)) = (parts.next(), parts.next()) else {
            continue;
        };
        let n: Vec<f32> = parts.map(|p| p.parse().expect("a number")).collect();
        let m = &Mark {
            wall: what == "wall",
            foot: Vec3::from_slice(&n[0..3]),
            head: Vec3::from_slice(&n[3..6]),
            out: Vec3::new(n[6], 0.0, n[7]),
            half: n[8],
        };
        let asks = ["COMES", "TOPS"].map(|a| std::env::var(a).ok());
        if asks.iter().any(Option::is_some) {
            let [come, tops] =
                asks.map(|a| a.is_some_and(|a| a == "all" || a.split(',').any(|n| n == name)));
            if come {
                comes(world, name, m);
            }
            if tops {
                from_the_top(world, name, m);
            }
            continue;
        }
        all += 1;
        let long = m.head.y - m.foot.y;
        let most = (60.0 * (5.0 + long)) as usize;
        world.fetch(m.foot);
        // Is there anything at all behind the mark?
        let bare = !(1..10).any(|i| {
            let at = m.foot.lerp(m.head, i as f32 * 0.1);
            world.hits(&Body::ball(0.2), at + m.out * 0.8, at - m.out * 0.8)
        });

        // Up and down.
        let start = m.foot + m.out * 1.2 + Vec3::Y * 0.4;
        if all == 1 {
            // Does the check see a drop at all? One of half a metre is a step, one of a metre is not.
            for high in [0.5, 1.0] {
                let mut d = One::at(world, start);
                d.rest(world, m, 30);
                let from = d.w.feet() + Vec3::Y * high;
                d = One::at(world, from);
                d.rested = Some(from.y);
                d.rest(world, m, 60);
                let marked = d.falls();
                println!(
                    "a made-up drop of {high} m: {:.2} m, {:.1} m/s, counts as wrong: {marked}",
                    d.dropped, d.fastest
                );
            }
        }
        let mut one = One::at(world, start);
        one.rest(world, m, 30);
        let begins = one.w.feet();
        let (mut on, mut up, mut secs) = (false, false, 0.0);
        for _ in 0..most {
            up = one.up(world, m);
            on |= one.w.climbing().is_some();
            secs += DT;
            if up {
                break;
            }
        }
        let reached = one.w.feet().y > m.head.y - 0.6;
        let top = one.w.feet();
        one.rest(world, m, 30);
        // A lift or a step away: they still stand up there.
        let off = up && one.stands() && one.w.feet().y > m.head.y - 0.4;
        one.counts();
        let (mut on_top, mut down, mut back) = (false, false, 0.0);
        for _ in 0..if up { most } else { 0 } {
            down = one.down(world, m);
            on_top |= one.w.climbing().is_some();
            back += DT;
            if down {
                break;
            }
        }
        let slow = !one.falls();
        let bottom = down && slow;
        let last = one.w.feet();
        let whole = one.whole();

        // From five places across it, standing, walking and running: straight ahead and up, then down again at the
        // same part of it. Nobody steers.
        let side = Vec3::new(-m.out.z, 0.0, m.out.x);
        let (mut tries, mut edges) = (0, Vec::new());
        let mut most_down = 0.0f32;
        for part in [-1.0, -0.5, 0.0, 0.5, 1.0] {
            for (how, far, run) in [
                ("stands", 0.55, false),
                ("walks", 1.3, false),
                ("runs", 3.0, true),
            ] {
                let from = m.foot + m.out * far + side * m.half * part;
                let mut e = One::at(world, from + Vec3::Y * 0.4);
                (e.aside, e.run) = (m.half * part, run);
                e.rest(world, m, 30);
                let begins = e.w.feet();
                // No room there, or far below or above its foot: nobody comes from there.
                let by = (begins - from).with_y(0.0).length();
                if by > 0.15 || (begins.y - m.foot.y).abs() > 0.9 || !e.stands() {
                    edges.push((true, format!("{how} at {part}: no room there, {begins:.2}")));
                    continue;
                }
                tries += 1;
                let (mut held, mut up, mut down) = (None, false, false);
                for _ in 0..most {
                    e.go(world, m, -m.out, false);
                    if held.is_none() && e.w.climbing().is_some_and(|c| c.how != How::Ledge) {
                        held = Some(e.w.feet());
                    }
                    up = e.stands() && e.w.feet().y > m.head.y - 0.4;
                    if up {
                        break;
                    }
                }
                let top = e.w.feet();
                e.rest(world, m, 30);
                let stays = up && e.stands() && e.w.feet().y > m.head.y - 0.4;
                e.counts();
                for _ in 0..if stays { most } else { 0 } {
                    down = e.down(world, m);
                    if down {
                        break;
                    }
                }
                most_down = most_down.max(e.dropped);
                if !(down && !e.falls() && e.whole()) {
                    edges.push((
                        false,
                        format!(
                            "{how} at {part}: from {begins:.2}, held {held:.2?}, up {up} {top:.2}, stays {stays}, \
                             down {down} {:.2}, {:.1} m/s, a drop of {:.2} m, through {}, inside {:.3}, {:?}",
                            e.w.feet(),
                            e.fastest,
                            e.dropped,
                            e.through,
                            e.inside,
                            e.w.climbing()
                        ),
                    ));
                }
            }
        }
        let wrong = edges.iter().filter(|e| !e.0).count();
        // Straight up and straight back down again, wherever they came to rest up there: nobody steers at all.
        for part in [
            -1.0, -0.75, -0.5, -0.35, -0.2, 0.0, 0.2, 0.35, 0.5, 0.75, 1.0,
        ] {
            for late in [0, 12, 24] {
                let from = m.foot + m.out * 1.3 + side * m.half * part + Vec3::Y * 0.3;
                let mut e = One::at(world, from);
                e.rest(world, m, 60);
                let mut left = late;
                for _ in 0..most {
                    e.go(world, m, -m.out, false);
                    left -= i32::from(e.stands() && e.w.feet().y > m.head.y - 0.4);
                    if left < 0 {
                        break;
                    }
                }
                e.rest(world, m, 60);
                let top = e.w.feet();
                let (mut low, mut since, mut held) = (top.y, 0, false);
                while since < 300 && low > m.foot.y + 0.8 {
                    e.go(world, m, m.out, false);
                    // Over a landing they may get to the next ladder. That one isn't asked for here.
                    let off = e.w.feet() - m.head;
                    let here = off.dot(m.out).abs() < 1.5 && off.dot(side).abs() < m.half + 1.0;
                    held |= here && e.w.climbing().is_some_and(|c| c.how != How::Ledge);
                    since += 1;
                    if e.w.feet().y < low - 0.05 {
                        (low, since) = (e.w.feet().y, 0);
                    }
                }
                // Whoever didn't get up or doesn't come back to it says nothing about the way down.
                if left < 0 && held && low > m.foot.y + 0.8 {
                    let why = format!(
                        "straight at {part}, {late} frames on: from {top:.2} no lower than {:.2} m over its foot, \
                         then at {:.2}",
                        low - m.foot.y,
                        e.w.feet()
                    );
                    edges.push((false, why));
                }
            }
        }
        let straight = edges.iter().filter(|e| !e.0).count() - wrong;

        // On by a jump from either side, if there is room to come from there.
        let (mut jumps, mut told) = (Vec::new(), Vec::new());
        for s in [side, -side] {
            // They jump at its nearest part.
            let aim = m.foot + s * (m.half - 0.4).max(0.0);
            let chest = Vec3::Y * 0.9;
            let from = [1.4, 1.1, 0.8].into_iter().find_map(|far| {
                let from = m.foot + m.out * 0.9 + s * (m.half + far) + Vec3::Y * 0.3;
                let to = aim + m.out * 0.6 + Vec3::Y * 0.3 + chest;
                let clear = !world.hits(&Body::ball(0.3), from + chest, to);
                let ground = world.hits(&Body::ball(0.1), from + chest, from - Vec3::Y * 1.0);
                (clear && ground).then_some(from)
            });
            let Some(from) = from else {
                continue;
            };
            let mut j = One::at(world, from);
            j.rest(world, m, 20);
            let (mut caught, mut air) = (false, false);
            for i in 0..90 {
                let way = (aim - j.w.feet()).with_y(0.0).normalize_or_zero();
                let was = j.w.stands_on().is_some();
                j.go(world, m, way, i == 6);
                air |= i > 6 && !was;
                if j.w.climbing().is_some() {
                    caught = true;
                    break;
                }
            }
            let high = j.w.feet().y;
            // And it holds them.
            for _ in 0..60 {
                j.go(world, m, -m.out, false);
            }
            // Up a low one the jump leads by itself.
            let over = j.w.feet().y > m.head.y - 0.1;
            let up = over || caught && j.w.feet().y > high + 0.3;
            jumps.push(air && up && j.whole());
            told.push((caught, air, up, j.through, j.inside, from, j.w.feet()));
        }

        // Half way up they let go by a jump and touch nothing any more.
        let mut l = One::at(world, start);
        l.rest(world, m, 30);
        for _ in 0..most {
            l.up(world, m);
            if l.w.feet().y > m.foot.y + long * 0.5 {
                break;
            }
        }
        let half = l.w.climbing().is_some();
        l.go(world, m, Vec3::ZERO, true);
        l.rest(world, m, 240);
        let person = Body::capsule(0.29, TALL);
        let deep = world
            .touch
            .out_of(&world.near, &person, l.w.feet() + Vec3::Y * TALL * 0.5);
        let lets = half && l.stands() && deep.length() < 0.03 && l.whole();

        // One comes down while the next one goes up.
        let mut a = One::at(world, start);
        a.rest(world, m, 30);
        let mut b = One::at(world, start);
        let (mut a_up, mut a_down, mut b_up, mut met) = (false, false, false, 0);
        for _ in 0..most * 2 {
            if !a_up {
                a_up = a.up(world, m);
                a.counts();
                continue;
            }
            if !a_down {
                a_down = a.down(world, m);
            }
            if !b_up {
                b_up = b.up(world, m);
            }
            met += u32::from(a.w.climbing().is_some() && b.w.climbing().is_some());
        }
        let two = a_down && b_up && met > 0 && a.whole() && b.whole() && !a.falls();

        let from = match (jumps.len(), jumps.iter().all(|j| *j)) {
            (0, _) => "no room",
            (_, all) => say(all),
        };
        let fine = !bare
            && whole
            && on
            && off
            && on_top
            && bottom
            && wrong + straight == 0
            && jumps.iter().all(|j| *j)
            && lets
            && two;
        good += u32::from(fine);
        println!(
            "| {name}{} | {long:.1} | {} | {} | {} | {} | {} | {} | {} of {tries} | {} | {from} | {} | {} | {:.2} |",
            if m.wall { " (wall)" } else { "" },
            say(on),
            say(reached),
            say(off),
            say(on_top),
            say(on_top && slow),
            say(bottom),
            tries - wrong,
            say(straight == 0),
            say(lets),
            say(two),
            most_down.max(one.dropped).max(a.dropped),
        );
        for (_, e) in edges {
            why.push(format!("EDGE {name} {e}"));
        }
        if !fine {
            why.push(format!(
                "WRONG {what} {name}: {}foot {:.2} head {:.2} out {:.2}; begins {begins:.2}, up {secs:.1} s to \
                 {top:.2}, down {back:.1} s to {last:.2} at most {:.1} m/s, through {}, inside {:.3}; jumps {told:.2?}; \
                 let go {half} at {:.2} deep {:.3} {:?}; two {a_up} {a_down} {b_up} met {met} {:.1} m/s, a {:.2} {:?}, b {:.2} {:?}; {:?}; over them {}; a stands {:?}, over a {}, over b {}",
                if bare { "NOTHING SOLID THERE, " } else { "" },
                m.foot,
                m.head,
                m.out,
                one.fastest,
                one.through,
                one.inside,
                l.w.feet(),
                deep.length(),
                l.w.climbing().is_some(),
                a.fastest,
                a.w.feet(),
                a.w.climbing(),
                b.w.feet(),
                b.w.climbing(),
                one.w.climbing(),
                world.stops(one.w.feet()),
                a.w.stands_on(),
                world.stops(a.w.feet()),
                world.stops(b.w.feet()),
            ));
        }
    }
    if all == 0 {
        return;
    }
    why.iter().for_each(|w| println!("{w}"));
    println!("{path}: {good} of {all} are right in everything");
}

/// Five parts of its width.
const PARTS: [f32; 5] = [-1.0, -0.5, 0.0, 0.5, 1.0];

/// Goes from place to place without haste, with a rest at each, and then straight at the ladder. What it is by then, and whether they hold on.
fn careful(world: &mut World, m: &Mark, places: &[(Vec3, usize, f32, bool)], first: usize, from: Vec3) -> (bool, Vec3) {
    let mut e = One::at(world, from);
    e.rest(world, m, 12);
    let mut now = first;
    let is_there = |e: &One, to: Vec3| {
        let by = to - e.w.feet();
        e.stands() && by.with_y(0.0).length() < 0.25 && by.y.abs() < 0.4
    };
    loop {
        let to = places[now].0;
        for k in 0..8 {
            if is_there(&e, to) {
                break;
            }
            for i in 0..70 {
                let left = (to - e.w.feet()).with_y(0.0);
                if left.length() < 0.08 && e.stands() {
                    break;
                }
                e.go(world, m, left / left.length().max(0.3), k % 2 == 1 && i == 0);
            }
            e.rest(world, m, 12);
        }
        if !is_there(&e, to) {
            return (false, e.w.feet());
        }
        if places[now].1 == now {
            break;
        }
        now = places[now].1;
    }
    for i in 0..240 {
        e.go(world, m, -m.out, i == 120);
        if e.w.climbing().is_some_and(|c| c.how != How::Ledge) {
            return (true, e.w.feet());
        }
    }
    (false, e.w.feet())
}

/// Gets from one place straight to another near by, on foot or with a jump at the start.
fn gets_to(world: &mut World, m: &Mark, from: Vec3, to: Vec3, jump: bool) -> bool {
    let mut e = One::at(world, from);
    e.rest(world, m, 6);
    for i in 0..45 {
        let left = (to - e.w.feet()).with_y(0.0);
        if left.length() < 0.08 && e.stands() {
            break;
        }
        e.go(world, m, left / left.length().max(0.3), jump && i == 0);
    }
    e.rest(world, m, 12);
    let at = e.w.feet();
    e.stands() && (at - to).with_y(0.0).length() < 0.2 && (at.y - to.y).abs() < 0.3
}

/// Where somebody stands who is put down there, from a metre over that height to three metres under it.
fn ground_at(world: &mut World, m: &Mark, at: Vec3) -> Option<Vec3> {
    world.fetch(at);
    let ball = Body::ball(0.25);
    for over in [0.6, 1.4] {
        let from = at + Vec3::Y * (over + 0.25);
        let Some(h) = world.touch.sweep(&world.near, &ball, from, Vec3::Y * -4.0) else {
            continue;
        };
        let mut e = One::at(world, at + Vec3::Y * (over - 4.0 * h.part + 0.05));
        e.rest(world, m, 20);
        let feet = e.w.feet();
        if e.stands() && (feet - at).with_y(0.0).length() < 0.2 {
            return Some(feet);
        }
    }
    None
}

/// All the ways to it: from every place round its foot from where somebody gets to it on foot.
fn comes(world: &mut World, name: &str, m: &Mark) {
    let side = Vec3::new(-m.out.z, 0.0, m.out.x);
    let key = |p: Vec3| [p.x * 2.0, p.y, p.z * 2.0].map(|v| v.round() as i32);
    // Places, each with the one through which it leads to the foot, and metres to there.
    // way: and whether that begins with a jump.
    let mut places: Vec<(Vec3, usize, f32, bool)> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut ground = Vec::new();
    for part in PARTS {
        let mut fits = Vec::new();
        for k in 2..=15 {
            let far = k as f32 * 0.2;
            let from = m.foot + m.out * far + side * m.half * part;
            let mut e = One::at(world, from + Vec3::Y * 0.4);
            e.rest(world, m, 30);
            let at = e.w.feet();
            if e.stands()
                && (at - from).with_y(0.0).length() < 0.15
                && (at.y - m.foot.y).abs() < 0.9
            {
                fits.push(format!("{far:.1}"));
                if far < 1.4 && seen.insert(key(at)) {
                    places.push((at, places.len(), 0.0, false));
                }
            }
        }
        ground.push(format!(
            "{part}: {}",
            if fits.is_empty() {
                "none".into()
            } else {
                fits.join(" ")
            }
        ));
    }
    let (mut next, mut long) = (0, false);
    while next < places.len() {
        let (at, _, way, _) = places[next];
        let hops: &[f32] = if long {
            &[0.5, 1.0, 1.5, 2.0, 2.5]
        } else {
            &[0.5]
        };
        for (turn, hop) in hops.iter().flat_map(|h| (0..8).map(move |t| (t, *h))) {
            let (sin, cos) = (turn as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
            let to = at + Vec3::new(cos, 0.0, sin) * hop;
            let off = to - m.foot;
            if off.with_y(0.0).length() > 12.0 || off.y.abs() > 4.0 {
                continue;
            }
            let Some(there) = ground_at(world, m, to) else {
                continue;
            };
            if seen.contains(&key(there)) {
                continue;
            }
            // Whoever is there gets here: that is what counts, not the way back.
            let Some(jump) = [false, true]
                .into_iter()
                .find(|&j| gets_to(world, m, there, at, j))
            else {
                continue;
            };
            seen.insert(key(there));
            places.push((there, next, way + hop, jump));
        }
        next += 1;
        // They end close by: then it needs a longer jump, over a gap or down from somewhere.
        if next == places.len() && !long && places.iter().all(|p| p.2 < 3.0) {
            long = true;
            next = 0;
        }
    }
    let on_foot = (0..places.len())
        .filter(|&(mut k)| {
            while places[k].1 != k && !places[k].3 {
                k = places[k].1;
            }
            places[k].1 == k
        })
        .count();
    let far = places.iter().map(|p| p.2).fold(0.0, f32::max);
    println!(
        "COMES {name}: {} places round it from where one gets to it, {} of them without a jump, up to {far:.1} m of way",
        places.len(),
        on_foot
    );
    println!(
        "  metres in front of it where one can stand, by part: {}",
        ground.join(" | ")
    );
    let most = (60.0 * (5.0 + m.head.y - m.foot.y)) as usize;
    for run in [true, false] {
        let (mut tries, mut right, mut missed) = (0, 0, Vec::new());
        let (mut fast, mut parts, mut sides) = (Vec::new(), [0; 5], [0; 8]);
        let (mut wrong, mut full, mut stepped) = (Vec::new(), Vec::new(), 0);
        // An odd step, so that all five parts get their turn.
        let each = (places.len() / 150) | 1;
        let each = if each.is_multiple_of(5) {
            each + 2
        } else {
            each
        };
        for (k, &(start, _, way, _)) in places.iter().enumerate().step_by(each) {
            // Whoever runs needs some way for it.
            if run && way < 2.0 {
                continue;
            }
            tries += 1;
            let part = PARTS[k % 5];
            let aim = m.foot + side * m.half * part;
            let mut e = One::at(world, start);
            (e.aside, e.run) = (m.half * part, run);
            e.rest(world, m, 12);
            let (mut now, mut held, mut up) = (k, None, false);
            let mut speeds = [Vec3::ZERO; 6];
            // What they did, every tenth of a second, and for how long they have been on another one than this.
            let (mut ring, mut other) = (Vec::new(), 0);
            let tell = |i: usize, e: &One, ring: &mut Vec<String>| {
                if i.is_multiple_of(6) {
                    ring.push(format!(
                        "{:5.1} s {:.2} {:?} {}",
                        i as f32 / 60.0,
                        e.w.feet(),
                        e.w.climbing().map(|c| c.how),
                        if e.w.stands_on().is_some() {
                            "stands"
                        } else {
                            ""
                        }
                    ));
                }
            };
            for i in 0..most + (way * 24.0) as usize {
                let feet = e.w.feet();
                // Along the places to its front, and from there straight at it.
                // They turn to the next one as soon as nothing stands between.
                let mut jump = false;
                while places[now].1 != now && (places[now].0 - feet).with_y(0.0).length() < 0.7 {
                    let next = places[places[now].1].0;
                    let chest = Vec3::Y * 0.95;
                    if !places[now].3
                        && (places[now].0 - feet).with_y(0.0).length() > 0.15
                        && world.hits(&Body::ball(0.32), feet + chest, next.with_y(feet.y) + chest)
                    {
                        break;
                    }
                    jump |= places[now].3;
                    now = places[now].1;
                }
                let end = places[now].1 == now;
                // Whoever is beside it goes in front of it first.
                let beside = (feet - aim).dot(side).abs() > 0.35
                    && (feet - m.foot).dot(side).abs() > m.half + 0.1;
                let front = if beside { m.out * 0.8 } else { Vec3::ZERO };
                let to = if end { aim + front } else { places[now].0 };
                let to = (to - feet).with_y(0.0);
                let way = if held.is_some() || end && !beside {
                    -m.out
                } else {
                    to.normalize_or_zero()
                };
                speeds[i % 6] = e.w.velocity().with_y(0.0);
                e.go(world, m, way, jump && e.stands());
                tell(i, &e, &mut ring);
                let holds = e.w.climbing().is_some_and(|c| c.how != How::Ledge);
                let by = e.w.feet() - m.foot;
                let ours = by.dot(side).abs() < m.half + 0.6 && by.dot(m.out).abs() < 1.5;
                other = if holds && !ours && held.is_none() {
                    other + 1
                } else {
                    0
                };
                if other > 60 {
                    break;
                }
                if held.is_none() && holds && ours {
                    let v = speeds.into_iter().fold(Vec3::ZERO, |a, b| {
                        if b.length() > a.length() { b } else { a }
                    });
                    held = Some((e.w.feet(), v));
                }
                up = e.stands() && e.w.feet().y > m.head.y - 0.4;
                if up {
                    break;
                }
            }
            let top = e.w.feet();
            e.rest(world, m, 30);
            // Between two rocks they may be held without standing.
            let stays = up && e.w.climbing().is_none() && e.w.feet().y > m.head.y - 0.4;
            e.counts();
            let mut down = false;
            for i in 0..if stays { most } else { 0 } {
                down = e.down(world, m);
                tell(i, &e, &mut ring);
                if down {
                    break;
                }
            }
            let Some((hold, v)) = held else {
                let what = if other > 60 { ", on another one" } else { "" };
                let ended = e.w.feet();
                let (whole, last) = careful(world, m, &places, k, start);
                // And from where they ended: to any of the nearest places from which a way leads there.
                let far = |p: usize| (places[p].0 - ended).with_y(0.0).length();
                let mut near: Vec<usize> = (0..places.len())
                    .filter(|&p| far(p) < 2.6 && (places[p].0.y - ended.y).abs() < 2.0)
                    .collect();
                near.sort_by(|&a, &b| far(a).total_cmp(&far(b)));
                near.truncate(40);
                let out = near.iter().position(|&p| careful(world, m, &places, p, ended).0);
                let one = if whole { "GETS THERE".into() } else { format!("doesn't, last at {last:.2}") };
                let two = out.map_or(format!("NO WAY in {} tries", near.len()), |n| format!("WAY OUT by try {}", n + 1));
                println!("    MISSED {name} {start:.2} to {ended:.2}{what}: without haste {one}; from where they ended {two}");
                missed.push(format!("{start:.2} to {ended:.2}{what}"));
                continue;
            };
            // Whoever lets go over ground that falls away steps down up to a metre, and runs on.
            let steps = down && e.dropped >= DROPS && e.dropped < 1.0 && e.fastest < FALLS;
            stepped += usize::from(steps);
            if !(down && (steps || !e.falls()) && e.whole()) {
                if std::env::var("TELL").is_ok_and(|n| wrong.len() < n.parse().unwrap_or(1)) {
                    ring.iter().for_each(|l| println!("      {l}"));
                }
                let ended = format!(
                    "up {up} {top:.2}, stays {stays}, down {down} {:.2}, a drop of {:.2} m, {:.1} m/s, through {}, \
                     inside {:.3}, {}",
                    e.w.feet(),
                    e.dropped,
                    e.fastest,
                    e.through,
                    e.inside,
                    if e.w.climbing().is_some() {
                        "hangs"
                    } else if e.stands() {
                        "stands"
                    } else {
                        "neither"
                    },
                );
                // What frees them, one thing after the other: back, forwards, along it to either side, a jump.
                let mut frees = String::from("nothing frees them");
                let before = e.w.feet();
                for (what, way, jump) in [
                    ("S", m.out, false),
                    ("W", -m.out, false),
                    ("one side", side, false),
                    ("the other side", -side, false),
                    ("a jump", m.out, true),
                ] {
                    for i in 0..90 {
                        e.go(world, m, way, jump && i % 45 == 0);
                    }
                    if !down && (e.w.feet() - before).length() > 1.0 {
                        frees = format!("freed by {what}, then at {:.2}", e.w.feet());
                        break;
                    }
                }
                wrong.push(format!(
                    "from {start:.2}, {way:.1} m of way, at part {part}, held {hold:.2} at {:.1} m/s, {ended}; {}",
                    v.length(),
                    if down { "" } else { &frees }
                ));
                continue;
            }
            right += 1;
            let across = (hold - m.foot).dot(side) / m.half;
            parts[((across.clamp(-1.0, 1.0) + 1.0) * 2.0).round() as usize] += 1;
            let from = start - m.foot;
            let turn = from.dot(side).atan2(from.dot(m.out)) / std::f32::consts::FRAC_PI_4;
            sides[(turn.round() as i32).rem_euclid(8) as usize] += 1;
            fast.push(v.length());
            let slant = v
                .normalize_or_zero()
                .dot(-m.out)
                .clamp(-1.0, 1.0)
                .acos()
                .to_degrees();
            full.push((v.length(), start, way, slant, across));
        }
        fast.sort_by(f32::total_cmp);
        let at = |k: usize| fast.get(k).copied().unwrap_or(0.0);
        println!(
            "  {}: from {tries} places, {right} right up and down, {} wrong, {} never got to it; took hold at {:.1} m/s \
             in the middle, {:.1} at most, {} of them over 6; {stepped} stepped down 0.7 to 1 m at its foot; by part {parts:?}; by the side they came from, from in front \
             and round it {sides:?}",
            if run { "runs" } else { "walks" },
            wrong.len(),
            missed.len(),
            at(fast.len() / 2),
            at(fast.len().saturating_sub(1)),
            fast.iter().filter(|v| **v > 6.0).count(),
        );
        // The fastest ones that don't begin beside each other.
        full.sort_by(|a, b| b.0.total_cmp(&a.0));
        let mut told: Vec<Vec3> = Vec::new();
        for (v, start, way, slant, across) in full {
            if told.len() < 8 && told.iter().all(|t| t.distance(start) > 1.0) {
                told.push(start);
                println!(
                    "    right: from {start:.2}, {way:.1} m of way, took hold at {v:.1} m/s, {slant:.0} degrees aslant, at {across:.2} of its half width"
                );
            }
        }
        wrong
            .iter()
            .take(12)
            .for_each(|w| println!("    WRONG {w}"));
        missed
            .iter()
            .take(6)
            .for_each(|w| println!("    never got to it: from {w}"));
    }
}

/// Over the edge from the floor at its head, at many places across it, and straight down.
fn from_the_top(world: &mut World, name: &str, m: &Mark) {
    let side = Vec3::new(-m.out.z, 0.0, m.out.x);
    let most = (60.0 * (5.0 + m.head.y - m.foot.y)) as usize;
    let (mut tries, mut fine) = (0, 0);
    // A short one ends sooner.
    let far = ((m.head.y - m.foot.y) * 0.6).min(1.0);
    let mut told = Vec::new();
    for k in -10..=10 {
        let part = k as f32 * 0.1;
        let start = [0.7, 1.0, 1.4, 0.4].into_iter().find_map(|far| {
            let from = m.head - m.out * far + side * m.half * part;
            let mut e = One::at(world, from + Vec3::Y * 0.3);
            e.rest(world, m, 30);
            let at = e.w.feet();
            let by = (at - from).with_y(0.0).length();
            (e.stands() && by < 0.15 && (at.y - m.head.y).abs() < 0.6).then_some(at)
        });
        let Some(start) = start else {
            continue;
        };
        let mut e = One::at(world, start);
        e.rest(world, m, 6);
        let (mut held, mut low, mut since) = (false, start.y, 0);
        for _ in 0..most {
            e.go(world, m, m.out, false);
            held |= e.w.climbing().is_some_and(|c| c.how != How::Ledge);
            since += 1;
            if e.w.feet().y < low - 0.05 {
                (low, since) = (e.w.feet().y, 0);
            }
            if held && e.stands() && e.w.feet().y < m.head.y - far || since > 300 {
                break;
            }
        }
        if !held {
            told.push(format!("{part:.1}: took no hold, {:.2}", e.w.feet()));
            continue;
        }
        tries += 1;
        let at = e.w.feet();
        if e.stands() && at.y < m.head.y - far {
            fine += 1;
            // Every step on the ground beside it counts, also one that lies higher than its foot.
            if at.y > m.foot.y + 0.9 {
                told.push(format!(
                    "{part:.1}: stands on something at {at:.2}, {:.2} m over its foot",
                    at.y - m.foot.y
                ));
            }
            continue;
        }
        let hangs = e.w.climbing().is_some();
        if !hangs && std::env::var("TELL").is_ok() && told.is_empty() {
            for i in 0..12 {
                let way = if i < 6 { m.out } else { Vec3::ZERO };
                e.go(world, m, way, false);
                println!(
                    "      {i} {:.3} {:?} {:.2}",
                    e.w.feet(),
                    e.w.stands_on(),
                    e.w.velocity()
                );
            }
        }
        // What frees them.
        let ways = [
            ("a jump", Vec3::ZERO, true),
            ("to one side", side, false),
            ("to the other", -side, false),
        ]
        .map(|(what, way, jump)| {
            let mut e = One::at(world, start);
            e.rest(world, m, 6);
            for _ in 0..most {
                e.go(world, m, m.out, false);
            }
            e.counts();
            for i in 0..180 {
                // Along it for a second and a half, then down again.
                let way = if !jump && i > 90 { m.out } else { way };
                e.go(world, m, way, jump && i == 0);
            }
            e.rest(world, m, 60);
            format!(
                "{what}: {} at {:.2}",
                if e.stands() { "stands" } else { "STILL NOT" },
                e.w.feet()
            )
        });
        told.push(format!(
            "{part:.1}: {} at {at:.2}, {:.2} m over its foot; {}",
            if hangs {
                "HANGS"
            } else {
                "NEITHER STANDS NOR HANGS"
            },
            at.y - m.foot.y,
            ways.join("; ")
        ));
    }
    println!("TOPS {name}: {fine} of {tries} came down from the top and stand");
    told.iter().for_each(|t| println!("    {t}"));
}
