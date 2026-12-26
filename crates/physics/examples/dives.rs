//! Whoever dives has to be able to come up again:
//! `cargo run --release -p physics --example dives -- ZONE.wshard ZONE.water [dives] [x,z,rx,rz [from to]]`
//!
//! Each dive begins at the surface over water at least 6 m deep (DEEP=n), at a random place in the whole zone, or in a
//! band round the ellipse that is given, from 0.7 to 1.4 times its size. They sink to the bottom, go about down there
//! for 20 s, swimming, walking and jumping, and then swim up: straight up, and to another side whenever that stops them,
//! with four times as long as the way takes at the slower speed and a minute more.
//!
//! Who still isn't up may only be slow. So the water is then searched from where they are, half a metre at a time and
//! only in the direction in which they would go, since most shapes stop a body from one side only. Whoever has no way at
//! all to the surface is caught, and that ends with 1. Who came into the dry (a cave, the land under the sea) is counted
//! on their own. SEED=n, THREADS=n (4).

#[allow(dead_code)]
mod zone;

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Water, Wish};
use std::collections::{BinaryHeap, HashSet};
use std::sync::atomic::{AtomicU32, Ordering};
use zone::Zone;

const DT: f32 = 1.0 / 60.0;
/// The slower speed under water (`BELOW` in swim.rs).
const SWIMS: f32 = 5.0;
/// Metres between two places of the search, and at how many of them it gives up.
const STEP: f32 = 0.5;
const MOST: usize = 400_000;

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 40) as f32 / (1 << 24) as f32
    }
    fn side(&mut self) -> Vec3 {
        let (s, c) = (self.next() * std::f32::consts::TAU).sin_cos();
        Vec3::new(c, 0.0, s)
    }
}

struct Sea<'a> {
    file: &'a Zone,
    solid: Solid<'a>,
    water: &'a Water,
    touch: Touch,
    page: Box<[u32; SLOT]>,
}
const NEAR: [Near; 1] = [Near { zone: 0, at: Vec3::ZERO }];

impl Sea<'_> {
    fn fetch(&mut self, at: Vec3, velocity: Vec3) {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        loop {
            let n = self.touch.plan(&NEAR, at, velocity, &mut asks);
            if n == 0 {
                return;
            }
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => self.touch.put_tables(zone, self.file.tables()),
                    Ask::Page { zone, page: p } => {
                        self.solid.unpack(p as usize, &self.file.pages[p as usize], &mut self.page).expect("a page");
                        self.touch.put_page(zone, p, Some(&self.page[..]));
                    }
                }
            }
        }
    }
    fn go(&mut self, w: &mut Walker, wish: Wish) {
        self.fetch(w.feet(), w.velocity());
        w.go(&self.touch, &NEAR, wish, DT);
    }
    /// Whether there is a way through the water from `from`, a body's middle, to the surface: how many places it took.
    fn way_up(&mut self, from: Vec3) -> Result<usize, usize> {
        let body = Body::capsule(0.28, TALL - 0.08);
        let place = |s: [i32; 3]| from + Vec3::new(s[0] as f32, s[1] as f32, s[2] as f32) * STEP;
        let mut seen = HashSet::from([[0; 3]]);
        let mut next = BinaryHeap::from([(0, [0; 3])]);
        let mut here = from;
        self.fetch(from, Vec3::ZERO);
        while let Some((_, s)) = next.pop() {
            let p = place(s);
            let Some(high) = self.water.over(p) else { continue };
            if p.y > high - 1.5 {
                return Ok(seen.len());
            }
            if seen.len() > MOST {
                break;
            }
            if p.distance(here) > 8.0 {
                here = p;
                self.fetch(p, Vec3::ZERO);
            }
            for i in 0..26 {
                let k = if i < 13 { i } else { i + 1 };
                let t = [s[0] + k % 3 - 1, s[1] + k / 9 - 1, s[2] + k / 3 % 3 - 1];
                if !seen.contains(&t) && self.touch.sweep(&NEAR, &body, p, place(t) - p).is_none() {
                    seen.insert(t);
                    next.push((t[1], t));
                }
            }
        }
        Err(seen.len())
    }
}

enum End {
    Up,
    Slow,
    Dry,
    Caught(String),
}

fn dive(sea: &mut Sea, rng: &mut Rng, feet: Vec3, high: f32) -> (End, f32) {
    let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
    let (mut way, mut up, mut jump) = (Vec3::ZERO, -1.0f32, false);
    // Down, straight or a little to a side, until they no longer sink.
    let lean = rng.side() * if rng.next() < 0.5 { 0.0 } else { 0.3 };
    let mut before = feet.y;
    for k in 0..(90.0 / DT) as u32 {
        let look = (lean - Vec3::Y).normalize();
        sea.go(&mut w, Wish { way: lean, look, up: -1.0, ..Default::default() });
        if k % 60 == 59 {
            if w.feet().y > before - 0.3 {
                break;
            }
            before = w.feet().y;
        }
    }
    let mut deep = w.feet().y;
    // About on the bottom.
    for k in 0..(20.0 / DT) as u32 {
        if k % 50 == 0 {
            (way, jump) = (rng.side(), rng.next() < 0.3);
            up = [-1.0, -1.0, 0.0, 1.0][(rng.next() * 4.0) as usize % 4];
        }
        let look = (way + Vec3::Y * up).normalize();
        let run = rng.next() < 0.5;
        sea.go(&mut w, Wish { way, run, jump: std::mem::take(&mut jump), holds: up > 0.0, look, up });
        deep = deep.min(w.feet().y);
    }
    let bottom = w.feet();
    // And up.
    let mut last = bottom.y;
    way = Vec3::ZERO;
    let time = 60.0 + 4.0 * (high - bottom.y).max(0.0) / SWIMS;
    for k in 0..(time / DT) as u32 {
        if k % 60 == 59 {
            // Along what holds them for a while, not to and fro.
            if w.feet().y > last + 0.4 {
                way = Vec3::ZERO;
            } else if way == Vec3::ZERO || rng.next() < 0.2 {
                way = rng.side();
            }
            last = w.feet().y;
        }
        sea.go(&mut w, Wish { way, run: true, holds: true, look: Vec3::X, up: 1.0, ..Default::default() });
        if w.feet().y > high - 3.0 {
            return (End::Up, deep);
        }
    }
    let at = w.feet();
    if sea.water.over(at + Vec3::Y * 0.9).is_none() {
        return (End::Dry, deep);
    }
    match sea.way_up(at + Vec3::Y * 0.9) {
        Ok(_) => (End::Slow, deep),
        Err(n) => {
            let much = if n > MOST { "no way found within" } else { "no way at all in" };
            (End::Caught(format!("from {feet:.1}, on the bottom at {bottom:.1}, held at {at:.1}: {much} {n} places")), deep)
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [path, water, more @ ..] = &args[..] else { panic!("a zone and its water") };
    let env = |name: &str, or: f32| std::env::var(name).map_or(or, |v| v.parse().expect("a number"));
    let water = Water::read(&std::fs::read_to_string(water).expect("the water")).expect("water");
    let many: u32 = more.first().map_or(400, |n| n.parse().expect("a number of dives"));
    let ring: Option<Vec<f32>> = more.get(1).map(|r| r.split(',').map(|v| v.parse().expect("x,z,rx,rz")).collect());
    let band = [2, 3].map(|i| more.get(i).map(|v| v.parse::<f32>().expect("a share")));
    let (from, to) = (band[0].unwrap_or(0.7), band[1].unwrap_or(1.4));
    let (least, seed, half) = (env("DEEP", 6.0), env("SEED", 11.0) as u64, format::GROUND_CELL / 2.0 - 3.0);
    let file = Zone::open(path);
    let (next, tries) = (AtomicU32::new(0), AtomicU32::new(0));
    let ends: Vec<(End, f32)> = std::thread::scope(|scope| {
        let threads: Vec<_> = (0..env("THREADS", 4.0) as u64)
            .map(|t| {
                let (file, water, ring, next, tries) = (&file, &water, &ring, &next, &tries);
                scope.spawn(move || {
                    let mut touch = Touch::new();
                    touch.put_water(0, water.clone());
                    let mut sea = Sea { file, solid: file.solid(), water, touch, page: Box::new([0; SLOT]) };
                    let mut rng = Rng((seed * 1000 + t + 1).wrapping_mul(0x9e37_79b9_7f4a_7c15));
                    let mut ends = vec![];
                    while next.load(Ordering::Relaxed) < many && tries.fetch_add(1, Ordering::Relaxed) < many.saturating_mul(400) {
                        let (a, b) = (rng.next(), rng.next());
                        let at = match ring {
                            Some(r) => {
                                let ((s, c), k) = ((a * std::f32::consts::TAU).sin_cos(), from + (to - from) * b);
                                Vec3::new(r[0] + c * k * r[2], 0.0, r[1] + s * k * r[3])
                            }
                            None => Vec3::new((a * 2.0 - 1.0) * half, 0.0, (b * 2.0 - 1.0) * half),
                        };
                        if at.x.abs() > half || at.z.abs() > half {
                            continue;
                        }
                        // (the water's own surface: the highest that is found from above)
                        let Some(high) = (0..240).find_map(|k| water.over(at + Vec3::Y * (120.0 - k as f32))) else { continue };
                        let feet = at + Vec3::Y * (high - 1.4);
                        let middle = feet + Vec3::Y * TALL * 0.5;
                        sea.fetch(feet, Vec3::ZERO);
                        let body = Body::capsule(0.3, TALL);
                        if water.over(feet - Vec3::Y * (least - 1.4)).is_none()
                            || sea.touch.out_of(&NEAR, &body, middle) != Vec3::ZERO
                            || sea.touch.sweep(&NEAR, &body, middle, Vec3::Y * (1.4 - least)).is_some()
                        {
                            continue;
                        }
                        next.fetch_add(1, Ordering::Relaxed);
                        ends.push(dive(&mut sea, &mut rng, feet, high));
                    }
                    ends
                })
            })
            .collect();
        threads.into_iter().flat_map(|t| t.join().expect("a diver")).collect()
    });
    let (mut up, mut slow, mut dry, mut caught) = (0, 0, 0, vec![]);
    let deep = ends.iter().map(|e| e.1).fold(f32::MAX, f32::min);
    let all = ends.len();
    for (end, _) in ends {
        match end {
            End::Up => up += 1,
            End::Slow => slow += 1,
            End::Dry => dry += 1,
            End::Caught(how) => caught.push(how),
        }
    }
    for how in caught.iter().take(40) {
        println!("  CAUGHT {how}");
    }
    if all == 0 {
        println!("{path}: no place where the water is {least} m deep");
        std::process::exit(1);
    }
    println!("{path}: {all} dives, the deepest to {deep:.1}: {up} came up, {slow} only slow, {dry} in the dry, {} CAUGHT", caught.len());
    std::process::exit(i32::from(!caught.is_empty()));
}
