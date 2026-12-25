#![allow(dead_code, unused)]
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
    // Straight over Brasscap's south-east rim, both ways, walking and galloping, every half metre.
    let (mut all, mut over, mut worst) = (0, 0, 0.0f32);
    for east in [true, false] {
        for k in 0..13 {
            let s = 243.8 + k as f32 * 0.5;
            let place = |d: f32| if east { Vec3::new(250.0 + d, 0.0, s) } else { Vec3::new(s, 0.0, 250.0 + d) };
            for (a, b) in [(6.0, -4.0), (-4.0, 6.0)] {
                for run in [false, true] {
                    let ends = [a, b].map(|d| {
                        let p = place(d);
                        loader.all(&mut touch, &near, p);
                        touch.sweep(&near, &Body::ball(0.3), p.with_y(40.0), Vec3::Y * -120.0).map(|h| (h.point, h.normal.y))
                    });
                    let [Some((from, up)), Some((to, _))] = ends else { println!("no ground at {:?} {s}", east); continue };
                    let way = (to - from).with_y(0.0).normalize();
                    let mut r = Rider::on(mount, from + Vec3::Y * 0.3, Vec3::ZERO, way.x.atan2(way.z));
                    all += 1;
                    let (mut last, mut stood, mut t, mut there) = (r.feet(), 0.0f32, 0.0f32, false);
                    let mut jolt = 0.0f32;
                    while t < 8.0 && !there {
                        t += DT;
                        r.go(&touch, &near, Wish { way, run, ..Default::default() }, None, DT + 1e-6);
                        let at = r.feet();
                        let along = (at - last).with_y(0.0).length() / DT;
                        if t > 0.7 { stood += if along < 0.8 { DT } else { 0.0 }; jolt = jolt.max((at.y - last.y).abs()); }
                        last = at;
                        there = (at - to).with_y(0.0).dot(way) > -0.3;
                    }
                    over += there as u32;
                    worst = worst.max(jolt);
                    if !there || stood > 0.2 || r.counts.rescued + r.counts.freed > 0 {
                        println!("  {} at {s:.1}, {} {}: there {there} after {t:.1} s, stood {stood:.1} s, at {last:.2}, from {from:.2} (up {up:.2}) to {to:.2}, put back {}", if east { "east" } else { "south" }, if a > 0.0 { "in" } else { "out" }, if run { "galloping" } else { "walking" }, r.counts.rescued + r.counts.freed);
                    }
                }
            }
        }
    }
    println!("{over} of {all} ways over the rim, the greatest step in height within 1/120 s {:.0} cm", worst * 100.0);
}
