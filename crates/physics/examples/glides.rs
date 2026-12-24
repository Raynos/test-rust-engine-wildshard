//! Glides about in a cooked zone, each time from a random place on top of whatever is there and 40 m above it:
//! `cargo run --release -p physics --example glides -- zone.wshard [glides]`
//!
//! Steers by looking round, lets go at times and opens again. It counts glides that end on the ground, that are
//! put back, and that are ever inside something, and says how far and how fast they went.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Wish};

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;
const HIGH: f32 = 40.0;
const LONGEST: f32 = 60.0;

struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.0 >> 8) as f32 / (1 << 24) as f32
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let count: u32 = args
        .next()
        .map_or(200, |n| n.parse().expect("a number of glides"));
    let bytes = std::fs::read(&path).expect("the file");
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let shard = format::Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()]);
    let shard = shard.expect("a shard");
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).expect("its shapes");
    // The zone with itself all round, so nobody comes to an end of the world.
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    let mut page = Box::new([0u32; SLOT]);
    let mut fetch = |touch: &mut Touch, at: Vec3, velocity: Vec3, whole: bool| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < if whole { near.len() } else { 1 } {
            let n = touch.plan(&near, at, velocity, &mut asks);
            quiet = if n == 0 { quiet + 1 } else { 0 };
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => touch.put_tables(zone, shard.solid),
                    Ask::Page { zone, page: p } => {
                        let e = &solid.pages[p as usize];
                        let stored = &shard.solid_pages[e.offset as usize..][..e.stored as usize];
                        solid.unpack(p as usize, stored, &mut page).expect("a page");
                        touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
        }
    };
    let (low, top) = solid.pages.iter().fold((f32::MAX, f32::MIN), |(l, t), p| {
        (l.min(p.min[1]), t.max(p.max[1]))
    });
    let mut rng = Rng(11);
    let (mut done, mut landed, mut rescued, mut held, mut overlaps) = (0, 0, 0, 0, 0);
    let (mut metres, mut secs, mut sunk) = (0.0f64, 0.0f64, 0.0f64);
    let (mut farthest, mut slowest) = (0.0f32, 0.0f64);
    while done < count {
        let half = CELL * 0.5;
        let place = Vec3::new(rng.next() * CELL - half, 0.0, rng.next() * CELL - half);
        fetch(&mut touch, place, Vec3::ZERO, true);
        let (from, down) = (place + Vec3::Y * (top + 2.0), Vec3::Y * (low - top - 3.0));
        let Some(hit) = touch.sweep(&near, &Body::ball(0.3), from, down) else {
            continue;
        };
        done += 1;
        let start = from + down * hit.part + Vec3::Y * HIGH;
        let mut w = Walker::new(start + Vec3::Y * EYES, Vec3::ZERO);
        let (mut turn, mut dips, mut next, mut lets) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
        for i in 0..(LONGEST / DT) as u32 {
            fetch(&mut touch, w.feet(), w.velocity(), false);
            next -= DT;
            lets -= DT;
            if next <= 0.0 {
                next = 1.0 + rng.next() * 4.0;
                turn += (rng.next() - 0.5) * 3.0;
                dips = rng.next().powi(3);
                lets = if rng.next() < 0.2 { 0.3 } else { 0.0 };
            }
            let holds = lets <= 0.0;
            let look = Vec3::new(turn.cos(), -dips, turn.sin()).normalize();
            let press = i == 0 || holds && lets + DT > 0.0;
            let wish = Wish {
                jump: press,
                holds,
                look,
                ..Default::default()
            };
            let (before, stands) = (w.feet(), w.stands_on().is_some());
            let began = std::time::Instant::now();
            w.go(&touch, &near, wish, DT);
            slowest = slowest.max(began.elapsed().as_secs_f64() * 1e3);
            let out = touch.out_of(
                &near,
                &Body::capsule(0.3, TALL),
                w.feet() + Vec3::Y * TALL * 0.5,
            );
            overlaps += u32::from(out.length() > 0.01);
            if w.glides() {
                let by = w.feet() - before;
                metres += by.with_y(0.0).length() as f64;
                sunk -= by.y as f64;
                secs += DT as f64;
            }
            if w.counts.rescued > 0 {
                break;
            }
            if stands {
                landed += 1;
                break;
            }
        }
        farthest = farthest.max((w.feet() - start).with_y(0.0).length());
        rescued += w.counts.rescued;
        held += w.counts.held;
    }
    println!(
        "{path}: {done} glides, {landed} landed within {LONGEST} s, {rescued} put back, {overlaps} steps inside something, {held} held"
    );
    println!(
        "  {:.1} m/s ahead and {:.1} down, {:.0} m the farthest, {slowest:.2} ms the slowest step",
        metres / secs,
        sunk / secs,
        farthest
    );
}
