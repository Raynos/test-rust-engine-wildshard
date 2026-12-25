//! Rides about in a cooked zone on the hoverboard, 20 s at a time, each from a random place on top of
//! whatever is there, and every other one from a road:
//! `cargo run --release -p physics --example rides -- zone.wshard [rides] [water's height]`
//! `MOUNT=elk`, or `horse`, `camel` or `boar`: on that instead. Then it gallops half of the time, and its rider gets
//! off every few seconds, walks a little and gets on again. The water may be a zone's own file, `zone.water`, too.
//!
//! Pages come six at a time and a tenth of a second late, as over a network. It steers at random, turns
//! back, lets go and jumps. After each step a second, thin sweep looks whether a surface lies between where
//! the body was and where it is: that is a wall it went through. It also counts falls out of the world,
//! rides that end inside something, and traps: places that no way and no jump leads out of in 8 s, though
//! it hops back by itself when it is stuck.

#[allow(dead_code)]
mod zone;

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{
    Ask, BOAR, BOARD, Body, CAMEL, ELK, HORSE, Near, Rider, TALL, Touch, Walker, Water, Wish,
};
use std::collections::VecDeque;
use zone::Zone;

const CELL: f32 = format::GROUND_CELL;
/// A step of the rider.
const DT: f32 = 1.0 / 120.0;
const SECONDS: f32 = 20.0;
/// Steps until what was asked for is here.
const LATE: u32 = 12;

struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1664525).wrapping_add(1013904223);
        (self.0 >> 8) as f32 / 16777216.0
    }
}

/// Whether somebody on foot gets 3 m away from there, to a place outside of everything, in one of 16 ways of 2 s.
fn gets_out(touch: &Touch, near: &[Near], from: Walker) -> bool {
    (0..16).any(|k| {
        let (mut w, (s, c)) = (from, ((k % 8) as f32 * std::f32::consts::FRAC_PI_4).sin_cos());
        (0..(2.0 / DT) as u32).any(|step| {
            let wish = Wish { way: Vec3::new(c, 0.0, s), run: true, jump: k > 7 && step % 60 == 0, ..Default::default() };
            w.go(touch, near, wish, DT + 1e-6);
            let far = (w.feet() - from.feet()).with_y(0.0).length() > 3.0;
            far && w.counts.rescued == from.counts.rescued && !touch.inside(near, w.feet() + Vec3::Y * (TALL * 0.5))
        })
    })
}

struct Loader<'a> {
    file: &'a Zone,
    solid: Solid<'a>,
    page: Box<[u32; SLOT]>,
    under_way: VecDeque<(u32, Ask)>,
    now: u32,
}
impl Loader<'_> {
    fn put(&mut self, touch: &mut Touch, ask: Ask) {
        match ask {
            Ask::Tables { zone } => touch.put_tables(zone, self.file.tables()),
            Ask::Page { zone, page } => {
                let stored = &self.file.pages[page as usize];
                self.solid
                    .unpack(page as usize, stored, &mut self.page)
                    .expect("a page");
                touch.put_page(zone, page, Some(&self.page[..]));
            }
        }
    }
    /// One picture's worth of asking, and what comes until then.
    fn go(&mut self, touch: &mut Touch, near: &[Near], rider: &Rider) {
        self.now += 1;
        while self.under_way.front().is_some_and(|a| a.0 <= self.now) {
            let (_, ask) = self.under_way.pop_front().expect("the first");
            self.put(touch, ask);
        }
        let mut asks = [Ask::Tables { zone: 0 }; 6];
        let free = 6 - self.under_way.len().min(6);
        let asks = &mut asks[..free];
        let mut n = touch.plan_way(near, rider.needs(), asks);
        if n == 0 {
            n = touch.plan(near, rider.feet(), rider.velocity(), asks);
        }
        let late = self.now + LATE;
        self.under_way.extend(asks[..n].iter().map(|a| (late, *a)));
    }
    fn all(&mut self, touch: &mut Touch, near: &[Near], at: Vec3) {
        for (_, ask) in std::mem::take(&mut self.under_way) {
            self.put(touch, ask);
        }
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut none = 0;
        while none < near.len() {
            let n = touch.plan(near, at, Vec3::ZERO, &mut asks);
            none = if n == 0 { none + 1 } else { 0 };
            for a in &asks[..n] {
                self.put(touch, *a);
            }
        }
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let rides: u32 = args
        .next()
        .map_or(200, |n| n.parse().expect("how many rides"));
    let water = args.next();
    let flat: Option<f32> = water.as_ref().and_then(|w| w.parse().ok());
    let lakes = water.filter(|_| flat.is_none()).map(|path| {
        let text = std::fs::read_to_string(path).expect("a height or a file");
        Water::read(&text).expect("water")
    });
    let mount = match std::env::var("MOUNT").as_deref() {
        Err(_) | Ok("board") => &BOARD,
        Ok("horse") => &HORSE,
        Ok("elk") => &ELK,
        Ok("camel") => &CAMEL,
        Ok("boar") => &BOAR,
        Ok(other) => panic!("no mount {other}"),
    };
    let file = Zone::open(&path);
    let mut loader = Loader {
        file: &file,
        solid: file.solid(),
        page: Box::new([0u32; SLOT]),
        under_way: VecDeque::new(),
        now: 0,
    };
    // The zone with itself all round, so nobody comes to an end of the world.
    let around = |mid: Vec3| {
        let mut near: Vec<Near> = (-1..=1)
            .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
            .map(|at| Near {
                zone: 0,
                at: at + mid,
            })
            .collect();
        near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
        near
    };
    let near = around(Vec3::ZERO);
    let mut touch = Touch::new();
    let wet = lakes.is_some();
    if let Some(w) = lakes {
        touch.put_water(0, w);
    }
    let level = |touch: &Touch, at: Vec3| {
        if wet {
            touch.water_level(&near, at)
        } else {
            flat
        }
    };
    let mut rng = Rng(7);
    let (mut metres, mut fastest, mut walls, mut inside, mut traps) = (0.0, 0.0f32, 0, 0, 0);
    let (mut held, mut rescued, mut done, mut steps, mut slow) = (0, 0, 0, 0u32, 0.0f64);
    let (mut begins, mut enters) = (0, 0);
    let (mut on_time, mut fast, mut freed) = (0.0, 0, 0);
    // How often somebody got off, was inside something then or fell out of the world, and how often it leapt.
    let (mut offs, mut off_inside, mut off_fell, mut leaps) = (0, 0, 0, 0);
    let (mut off_walked, mut off_held) = (0u32, 0u32);
    // How often there was no room, and the longest that anybody looked for some, in seconds.
    let (mut stay, mut off_slow) = (0, 0.0f64);
    // Metres up, and the deepest water that it stood in.
    let (mut climbed, mut deepest) = (0.0f32, 0.0f32);
    for ride in 0..rides {
        // The road runs along the zone's edges.
        let far = (rng.next() - 0.5) * CELL * 0.96;
        let aside = CELL * 0.5 - 1.0 - rng.next() * 5.0;
        let (x, z) = match ride % 4 {
            0 => (far, aside),
            2 => (aside, far),
            _ => (far, (rng.next() - 0.5) * CELL * 0.96),
        };
        loader.all(&mut touch, &near, Vec3::new(x, 0.0, z));
        let from = Vec3::new(x, 1500.0, z);
        let top = touch.sweep(&near, &Body::ball(0.5), from, Vec3::Y * -2500.0);
        let Some(top) = top.filter(|h| h.normal.y > 0.65).map(|h| h.point.y) else {
            continue;
        };
        let high = level(&touch, Vec3::new(x, top, z)).unwrap_or(top);
        if mount.paces.is_some() && high - top > 0.5 {
            // Nobody calls it in the middle of a lake.
            continue;
        }
        let start = Vec3::new(x, top.max(high) + 0.3, z);
        let turn = rng.next() * std::f32::consts::TAU;
        let turn = if ride % 2 == 0 {
            (turn / std::f32::consts::FRAC_PI_2).round() * std::f32::consts::FRAC_PI_2
        } else {
            turn
        };
        let mut r = Rider::on(mount, start, Vec3::ZERO, turn);
        done += 1;
        let (mut heading, mut push, mut next) = (turn, 1.0, 2.0 + rng.next() * 4.0);
        let (mut anchor, mut since) = (start, 0.0f32);
        let mid = |r: &Rider| r.feet() + Vec3::Y * (TALL * 0.5);
        // Where its middle was free the last time, and whether it began free at all.
        let mut free = (!touch.inside(&near, mid(&r))).then_some((r.feet(), 0.0));
        begins += free.is_none() as u32;
        let (mut run, mut gets_off) = (false, 4.0 + rng.next() * 4.0);
        for step in 0..(SECONDS / DT) as u32 {
            let t = step as f32 * DT;
            if mount.paces.is_some() && t > gets_off {
                gets_off = t + 4.0 + rng.next() * 4.0;
                offs += 1;
                let clock = std::time::Instant::now();
                let place = r.gets_off(&touch, &near);
                off_slow = off_slow.max(clock.elapsed().as_secs_f64());
                stay += place.is_none() as u32;
                if let Some((eyes, velocity)) = place {
                    let mut w = Walker::new(eyes, velocity);
                    let way = Vec3::new(heading.cos(), 0.0, -heading.sin());
                    let mut was_in = false;
                    for s in 0..(1.5 / DT) as u32 {
                        let wish = Wish {
                            way,
                            ..Default::default()
                        };
                        w.go(&touch, &near, wish, DT + 1e-6);
                        let at = w.feet();
                        if s % 6 == 0 && !was_in && touch.inside(&near, at + Vec3::Y * (TALL * 0.5))
                        {
                            was_in = true;
                            // Set down in it, or walked into it, as through the open back of a cliff.
                            let (how, out) = (if s == 0 { "gets off into" } else { "walks into" }, gets_out(&touch, &near, w));
                            off_inside += u32::from(s == 0);
                            (off_walked, off_held) = (off_walked + u32::from(s > 0), off_held + u32::from(!out));
                            println!("  {how} something at {at:.2}, off at {:.2}, gets out again: {out}", r.feet());
                        }
                    }
                    off_fell += w.counts.rescued;
                    // Up into the saddle as in the game: as far as there is room.
                    let head = Body::ball(0.3);
                    let up = Vec3::Y * mount.hovers;
                    let hit = touch.sweep(&near, &head, w.feet() + Vec3::Y * (TALL - 0.3), up);
                    let feet = w.feet() + up * hit.map_or(1.0, |h| (h.part - 0.05).max(0.0));
                    let counts = r.counts;
                    r = Rider::on(mount, feet, w.velocity(), heading);
                    r.counts = counts;
                    (anchor, since) = (feet, 0.0);
                    free = (!touch.inside(&near, mid(&r))).then_some((feet, t));
                }
            }
            if t > next {
                next = t + 0.3 + rng.next() * 2.5;
                let kind = rng.next();
                run = mount.paces.is_some() && rng.next() < 0.5;
                push = if kind < 0.08 { 0.0 } else { 1.0 };
                heading += if kind > 0.92 {
                    std::f32::consts::PI
                } else {
                    (rng.next() - 0.5) * 2.4
                };
            }
            if step % 2 == 0 {
                loader.go(&mut touch, &near, &r);
            }
            // Every other one keeps to its road for the first half, at full speed.
            if ride % 2 == 0 && t < SECONDS * 0.5 {
                let at = r.feet();
                let (along, off) = if ride % 4 == 0 {
                    (
                        Vec3::X,
                        Vec3::Z * (at.z.rem_euclid(CELL) - CELL * 0.5 + 3.0),
                    )
                } else {
                    (
                        Vec3::Z,
                        Vec3::X * (at.x.rem_euclid(CELL) - CELL * 0.5 + 3.0),
                    )
                };
                let way =
                    along * if turn > 3.0 { 1.0 } else { -1.0 } - (off * 0.1).clamp_length_max(0.6);
                (heading, push) = (way.x.atan2(way.z), 1.0);
            }
            let wish = Wish {
                way: Vec3::new(heading.sin(), 0.0, heading.cos()) * push,
                run,
                jump: rng.next() < 0.002,
                ..Default::default()
            };
            let water = level(&touch, r.feet());
            leaps += (wish.jump && r.rides()) as u32;
            let before = r;
            let clock = std::time::Instant::now();
            r.go(&touch, &near, wish, water, DT + 1e-6);
            let took = clock.elapsed().as_secs_f64();
            (steps, on_time, slow) = (steps + 1, on_time + took, slow.max(took));
            let (a, b) = (before.feet(), r.feet());
            let put_back =
                [r.counts.rescued, r.counts.freed] != [before.counts.rescued, before.counts.freed];
            let speed = r.velocity().with_y(0.0).length();
            fastest = fastest.max(speed);
            fast += (speed > 30.0) as u32;
            if ride < 6 && step % 60 == 0 && std::env::var_os("TRACE").is_some() {
                println!("  {ride} {t:.1} at {:.1}, {speed:.1} m/s {:?}", r.feet(), r);
            }
            if !put_back {
                metres += a.distance(b);
                if r.rides() {
                    climbed += (b.y - a.y).max(0.0);
                    let under = water.filter(|w| *w - r.ground().y < 5.0);
                    deepest = deepest.max(under.map_or(0.0, |w| w - r.ground().y));
                }
                for high in [0.31, TALL * 0.5, TALL - 0.31] {
                    let up = Vec3::Y * high;
                    let hit = touch.sweep(&near, &Body::ball(0.01), a + up, b - a);
                    if let Some(h) = hit.filter(|_| a.distance(b) > 0.001) {
                        walls += 1;
                        if walls <= 12 {
                            println!(
                                "  through {:?} at {:.2} going {:.1} m/s, {high:.2} m up",
                                h.kind,
                                h.point,
                                before.velocity().length()
                            );
                        }
                        break;
                    }
                }
            }
            if step % 6 == 0
                && let Some((was, _)) = free
            {
                free = (!touch.inside(&near, mid(&r))).then_some((r.feet(), t));
                if free.is_none() {
                    enters += 1;
                    println!(
                        "  gets inside at {:.2} from {was:.2}, {t:.2} s after {start:.2}, {speed:.1} m/s",
                        r.feet()
                    );
                }
            }
            if r.feet().distance(anchor) > 1.0 || push == 0.0 {
                (anchor, since) = (r.feet(), 0.0);
            }
            since += DT;
            if since > 3.0 {
                since = 0.0;
                let out = (0..12).any(|k| {
                    let a = k as f32 * std::f32::consts::TAU / 12.0;
                    let mut other = r;
                    (0..(8.0 / DT) as u32).any(|s| {
                        let wish = Wish {
                            way: Vec3::new(a.sin(), 0.0, a.cos()),
                            run: false,
                            jump: k % 2 == 1 && s % 60 == 10,
                            ..Default::default()
                        };
                        other.go(&touch, &near, wish, water, DT + 1e-6);
                        other.feet().with_y(0.0).distance(r.feet().with_y(0.0)) > 1.5
                    })
                });
                if !out {
                    traps += 1;
                    println!("  trap at {:.2}", r.feet());
                    break;
                }
            }
            // It rides on into the next zone, which is the same one.
            let over = (r.feet() / CELL).round().with_y(0.0) * CELL;
            if over != Vec3::ZERO {
                r.shift(over);
                anchor -= over;
                free = free.map(|(f, t)| (f - over, t));
            }
        }
        held += r.counts.held;
        rescued += r.counts.rescued;
        freed += r.counts.freed;
        if touch.inside(&near, r.feet() + Vec3::Y * (TALL * 0.5)) {
            inside += 1;
            println!("  ends inside something at {:.2}", r.feet());
        }
    }
    if mount.paces.is_some() {
        println!(
            "{leaps} jumps, {climbed:.0} m up, {deepest:.2} m of water at most; got off and on {offs} times: \
             {off_inside} into something, {off_walked} walked into something right after, {off_held} of these didn't get \
             out again, {off_fell} fell out of the world, {stay} found no room and stayed up, \
             {:.1} ms at most to look for it",
            off_slow * 1e3
        );
    }
    println!(
        "{done} rides, {:.1} km, {fastest:.1} m/s at most, {:.0}% of the time over 30: \
         {walls} walls passed, {rescued} falls out of the world, {freed} freed from gaps, {enters} got inside something, {begins} began there and {inside} ended there, {traps} traps, \
         {held} steps held, {:.0} µs a step, {:.1} ms at most (hovers at {} m)",
        metres / 1000.0,
        fast as f32 / steps.max(1) as f32 * 100.0,
        on_time / steps.max(1) as f64 * 1e6,
        slow * 1e3,
        mount.hovers,
    );
}
