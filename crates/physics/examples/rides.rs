//! Rides about in a cooked zone on the hoverboard, 20 s at a time, each from a random place on top of
//! whatever is there, and every other one from a road:
//! `cargo run --release -p physics --example rides -- zone.wshard [rides] [water's height]`
//!
//! Pages come six at a time and a tenth of a second late, as over a network. It steers at random, turns
//! back, lets go and jumps. After each step a second, thin sweep looks whether a surface lies between where
//! the body was and where it is: that is a wall it went through. It also counts falls out of the world,
//! rides that end inside something, and traps: places that no way and no jump leads out of in 8 s, though
//! it hops back by itself when it is stuck.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, HOVERS, Near, Rider, TALL, Touch, Wish};
use std::collections::VecDeque;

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

struct Loader<'a> {
    shard: &'a format::Shard<'a>,
    solid: Solid<'a>,
    page: Box<[u32; SLOT]>,
    under_way: VecDeque<(u32, Ask)>,
    now: u32,
}
impl Loader<'_> {
    fn put(&mut self, touch: &mut Touch, ask: Ask) {
        match ask {
            Ask::Tables { zone } => touch.put_tables(zone, self.shard.solid),
            Ask::Page { zone, page } => {
                let e = &self.solid.pages[page as usize];
                let stored = &self.shard.solid_pages[e.offset as usize..][..e.stored as usize];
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
    let water: Option<f32> = args.next().map(|n| n.parse().expect("a height"));
    let bytes = std::fs::read(&path).expect("the file");
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let shard = format::Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()]);
    let shard = shard.expect("a shard");
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).expect("its shapes");
    let mut loader = Loader {
        shard: &shard,
        solid,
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
    let mut rng = Rng(7);
    let (mut metres, mut fastest, mut walls, mut inside, mut traps) = (0.0, 0.0f32, 0, 0, 0);
    let (mut held, mut rescued, mut done, mut steps, mut slow) = (0, 0, 0, 0u32, 0.0f64);
    let (mut begins, mut enters) = (0, 0);
    let (mut on_time, mut fast, mut freed) = (0.0, 0, 0);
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
        let start = Vec3::new(x, top.max(water.unwrap_or(top)) + 0.3, z);
        let turn = rng.next() * std::f32::consts::TAU;
        let turn = if ride % 2 == 0 {
            (turn / std::f32::consts::FRAC_PI_2).round() * std::f32::consts::FRAC_PI_2
        } else {
            turn
        };
        let mut r = Rider::new(start, Vec3::ZERO, turn);
        done += 1;
        let (mut heading, mut push, mut next) = (turn, 1.0, 2.0 + rng.next() * 4.0);
        let (mut anchor, mut since) = (start, 0.0f32);
        let mid = |r: &Rider| r.feet() + Vec3::Y * (TALL * 0.5);
        // Where its middle was free the last time, and whether it began free at all.
        let mut free = (!touch.inside(&near, mid(&r))).then_some((r.feet(), 0.0));
        begins += free.is_none() as u32;
        for step in 0..(SECONDS / DT) as u32 {
            let t = step as f32 * DT;
            if t > next {
                next = t + 0.3 + rng.next() * 2.5;
                let kind = rng.next();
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
                run: false,
                jump: rng.next() < 0.002,
                ..Default::default()
            };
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
    println!(
        "{done} rides, {:.1} km, {fastest:.1} m/s at most, {:.0}% of the time over 30: \
         {walls} walls passed, {rescued} falls out of the world, {freed} freed from gaps, {enters} got inside something, {begins} began there and {inside} ended there, {traps} traps, \
         {held} steps held, {:.0} µs a step, {:.1} ms at most (hovers at {HOVERS} m)",
        metres / 1000.0,
        fast as f32 / steps.max(1) as f32 * 100.0,
        on_time / steps.max(1) as f64 * 1e6,
        slow * 1e3,
    );
}
