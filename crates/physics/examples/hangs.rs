//! Lets somebody fall onto every place of a cooked zone, and says who stops in the air or can't walk away:
//! `cargo run --release -p physics --example hangs -- zone.wshard [metres between the places] [half the width]`
//! THREADS: how many at a time (3).
//!
//! Each place is fallen on twice, from rest 15 m over the highest thing there, and at 55 m/s from 3 m over it. Seen
//! from below counts too: some rock is open from above. They press a key for the first picture only, each another
//! way. The water is that of `zone.water` beside the file, if there is one.
//!
//! - `hangs`: for the last second within 0.3 m of one place over the ground and 2 m in height, and not standing.
//!   So who only hops in one place hangs too.
//! - `through`: the middle of the body went through a surface from the side that stops people.
//!
//! From each place where somebody hangs they try 16 ways for 5 s each: walking, running, and walking with one jump. A
//! way leads out if they are 1.5 m away over the ground at the end, or have fallen past everything after that.

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Water, Wish};
use zone::Zone;

#[allow(dead_code)]
mod zone;

const DT: f32 = 1.0 / 60.0;
const CELL: f32 = format::GROUND_CELL;

struct World<'a> {
    touch: Touch,
    near: Vec<Near>,
    zone: &'a Zone,
    page: Box<[u32; SLOT]>,
}

#[derive(Default)]
struct Found {
    falls: u32,
    hangs: Vec<(Vec3, Walker)>,
    through: Vec<(Vec3, Vec3)>,
    inside: Vec<Vec3>,
    nothing: u32,
}

impl World<'_> {
    fn fetch(&mut self, at: Vec3, speed: Vec3) {
        let solid = self.zone.solid();
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < self.near.len() {
            let n = self.touch.plan(&self.near, at, speed, &mut asks);
            quiet = if n == 0 { quiet + 1 } else { 0 };
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => self.touch.put_tables(zone, self.zone.tables()),
                    Ask::Page { zone, page: p } => {
                        let stored = &self.zone.pages[p as usize];
                        let page = &mut self.page;
                        solid.unpack(p as usize, stored, page).expect("a page");
                        self.touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
        }
    }

    /// A picture, with all shapes there first.
    fn go(&mut self, w: &mut Walker, wish: Wish) {
        let mut asked = 0;
        loop {
            let (before, held) = (*w, w.counts.held);
            w.go(&self.touch, &self.near, wish, DT);
            if w.counts.held == held || asked == 4 {
                return;
            }
            *w = before;
            asked += 1;
            self.fetch(w.feet(), w.velocity());
        }
    }

    fn drop(&mut self, from: Vec3, speed: f32, found: &mut Found) {
        let person = Body::capsule(0.29, TALL);
        let half = Vec3::Y * TALL * 0.5;
        self.fetch(from, Vec3::Y * speed);
        if self.touch.out_of(&self.near, &person, from + half) != Vec3::ZERO {
            return;
        }
        found.falls += 1;
        let mut w = Walker::new(from + Vec3::Y * EYES, Vec3::Y * speed);
        let (mut stood, mut anchor, mut still) = (0, from, 0);
        for i in 0..480 {
            let before = w;
            let a = found.falls as f32 * 2.4;
            let first = Vec3::new(a.cos(), 0.0, a.sin()) * if i == 0 { 1.0 } else { 0.0 };
            self.go(&mut w, Wish { way: first, ..Default::default() });
            if w.counts.rescued > 0 {
                found.nothing += 1;
                return;
            }
            let leg = w.feet() - before.feet();
            let thin = Body::ball(0.02);
            if w.counts.freed == before.counts.freed
                && let Some(h) = (self.touch).sweep(&self.near, &thin, before.feet() + half, leg)
            {
                found.through.push((h.point, h.normal));
            }
            stood = if w.stands_on().is_some() || w.swims().is_some() { stood + 1 } else { 0 };
            let moved = w.feet() - anchor;
            if moved.with_y(0.0).length() > 0.3 || moved.y.abs() > 2.0 {
                (anchor, still) = (w.feet(), 0);
            }
            still += 1;
            if stood > 30 || still > 180 && i > 60 {
                break;
            }
        }
        if stood <= 30 && still > 60 {
            found.hangs.push((from, w));
        }
        if self.touch.inside(&self.near, w.feet() + half) {
            found.inside.push(w.feet());
        }
    }

    /// How many of 16 ways lead out: walking, running, with a jump. And how many of those only past everything.
    fn ways(&mut self, start: Walker) -> [[u32; 5]; 3] {
        [(false, false), (true, false), (false, true)].map(|(run, jumps)| {
            let mut all = [0; 5];
            for k in 0..16 {
                let a = k as f32 * std::f32::consts::TAU / 16.0;
                let way = Vec3::new(a.cos(), 0.0, a.sin());
                let (mut w, mut far, mut through) = (start, 0.0f32, false);
                for i in 0..300 {
                    let jump = jumps && i == 30;
                    let before = w;
                    self.go(&mut w, Wish { way, run, jump, ..Default::default() });
                    if w.counts.rescued > start.counts.rescued {
                        break;
                    }
                    far = (w.feet() - start.feet()).with_y(0.0).length();
                    let half = Vec3::Y * TALL * 0.5;
                    let leg = w.feet() - before.feet();
                    through |= w.counts.freed == before.counts.freed
                        && (self.touch.sweep(&self.near, &Body::ball(0.02), before.feet() + half, leg)).is_some();
                }
                let falls = w.counts.rescued > start.counts.rescued;
                all[0] += u32::from(far > 1.5);
                all[1] += u32::from(far > 1.5 && falls);
                all[2] += u32::from(!falls && (w.stands_on().is_some() || w.swims().is_some()));
                all[3] += u32::from(through);
                let half = Vec3::Y * TALL * 0.5;
                all[4] += u32::from(!falls && self.touch.inside(&self.near, w.feet() + half));
            }
            all
        })
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let step: f32 = args.next().map_or(1.0, |n| n.parse().expect("metres"));
    let wide: f32 = args.next().map_or(320.0, |n| n.parse().expect("metres"));
    let zone = Zone::open(&path);
    let near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    let water = std::fs::read_to_string(path.replace(".wshard", ".water")).ok();
    let water = water.map(|t| Water::read(&t).expect("its water"));
    let filled = || {
        let mut touch = Touch::new();
        if let Some(w) = &water {
            touch.put_water(0, w.clone());
        }
        touch
    };
    let world = || World {
        touch: filled(),
        near: near.clone(),
        zone: &zone,
        page: Box::new([0; SLOT]),
    };
    let pages = zone.solid().pages;
    let high = pages.iter().fold(f32::MIN, |t, p| t.max(p.max[1]));
    let low = pages.iter().fold(f32::MAX, |t, p| t.min(p.min[1]));
    let threads = std::env::var("THREADS").map_or(3, |n| n.parse().expect("a number of threads"));
    let rows = (2.0 * wide / step) as usize + 1;
    let row = std::sync::atomic::AtomicUsize::new(0);
    let parts: Vec<Found> = std::thread::scope(|s| {
        let work = || {
            let (mut world, mut found) = (world(), Found::default());
            loop {
                let n = row.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                if n >= rows {
                    return found;
                }
                let x = n as f32 * step - wide;
                for m in 0..rows {
                    let at = Vec3::new(x, 0.0, m as f32 * step - wide);
                    // All the way down in bits, so that the shapes of each are there.
                    let foot = Body::ball(0.29);
                    let mut top = None;
                    let mut y = high + 1.0;
                    while top.is_none() && y > low - 1.0 {
                        let from = at + Vec3::Y * y;
                        world.fetch(from, Vec3::ZERO);
                        world.fetch(from - Vec3::Y * 8.0, Vec3::ZERO);
                        let down = Vec3::Y * -8.0;
                        let front = world.touch.sweep(&world.near, &foot, from, down);
                        // The same way back meets what faces down.
                        let back = world.touch.sweep(&world.near, &foot, from + down, -down);
                        let y_of = |h: physics::Hit| h.point.y;
                        top = front.map(y_of).into_iter().chain(back.map(y_of)).reduce(f32::max);
                        y -= 8.0;
                    }
                    let Some(top) = top else { continue };
                    world.drop(at + Vec3::Y * (top + 15.0), 0.0, &mut found);
                    world.drop(at + Vec3::Y * (top + 3.0), -55.0, &mut found);
                }
            }
        };
        let all: Vec<_> = (0..threads).map(|_| s.spawn(work)).collect();
        all.into_iter().map(|t| t.join().expect("a thread")).collect()
    });
    let mut all = Found::default();
    for p in parts {
        all.falls += p.falls;
        all.nothing += p.nothing;
        all.hangs.extend(p.hangs);
        all.through.extend(p.through);
        all.inside.extend(p.inside);
    }
    let mut places: Vec<(Vec3, Walker, u32)> = Vec::new();
    for (from, w) in &all.hangs {
        match places.iter_mut().find(|p| p.1.feet().distance(w.feet()) < 0.5) {
            Some(p) => p.2 += 1,
            None => places.push((*from, *w, 1)),
        }
    }
    let mut world = world();
    let (mut shut, mut sums) = ([0; 2], [[0; 5]; 3]);
    for (from, w, times) in &places {
        let ways = world.ways(*w);
        for (s, w) in sums.iter_mut().flatten().zip(ways.iter().flatten()) {
            *s += w;
        }
        let [walk, run, jump] = ways;
        shut[0] += u32::from(walk[0] == 0);
        shut[1] += u32::from(walk[0] + run[0] + jump[0] == 0);
        println!(
            "  hangs at {:.2}, from {from:.2}, {times} times; ways out walking {}, running {}, with a jump {}; of them past everything {} {} {}",
            w.feet(), walk[0], run[0], jump[0], walk[1], run[1], jump[1]
        );
    }
    for (at, facing) in all.through.iter().take(20) {
        println!("  through something at {at:.2}, facing {facing:.2}");
    }
    for at in all.inside.iter().take(20) {
        println!("  ends inside something at {at:.2}");
    }
    for (how, s) in ["walking", "running", "with a jump"].iter().zip(sums) {
        println!(
            "  {how}: of {} ways {} lead out, {} of them past everything; at the end {} stand and {} are inside something; {} went through something",
            places.len() * 16, s[0], s[1], s[2], s[4], s[3]
        );
    }
    println!(
        "{path}: {} falls, {} hang at {} places; at {} of them no way out walking, at {} none at all; through something {} times, {} end inside something, {} fall past everything",
        all.falls, all.hangs.len(), places.len(), shut[0], shut[1], all.through.len(), all.inside.len(), all.nothing
    );
}
