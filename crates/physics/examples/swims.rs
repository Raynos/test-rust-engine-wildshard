//! Swims about in a cooked zone, each time from a random place on its water:
//! `cargo run --release -p physics --example swims -- zone.wshard zone.water [swims]`
//!
//! Turns, dives, comes up, jumps, and walks on where it comes to land. It counts swims that are put back or freed,
//! and steps inside something, and says how often a swim ends without reaching the shore in the zone's own water.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Water, Wish};

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;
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
    let water = args.next().expect("its .water");
    let water = std::fs::read_to_string(water).expect("the water");
    let water = Water::read(&water).expect("water");
    let count: u32 = args
        .next()
        .map_or(200, |n| n.parse().expect("a number of swims"));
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
    // The same without water, to tell what the water has to do with it.
    if args.next().is_none_or(|a| a != "dry") {
        touch.put_water(0, water.clone());
    }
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
    let (mut done, mut rescued, mut freed, mut held, mut overlaps) = (0, 0, 0, 0, 0);
    let (mut top_secs, mut under_secs, mut ashore, mut changes) = (0.0f64, 0.0f64, 0, 0);
    let (mut deepest, mut most, mut slowest) = (0.0f32, 0u32, 0.0f64);
    while done < count {
        let half = CELL * 0.5;
        let place = Vec3::new(rng.next() * CELL - half, 0.0, rng.next() * CELL - half);
        let highs = (0..(top - low) as u32).map(|k| water.over(place + Vec3::Y * (top - k as f32)));
        let Some(high) = highs.flatten().next() else {
            continue;
        };
        fetch(&mut touch, place, Vec3::ZERO, true);
        let feet = place + Vec3::Y * (high - 1.3);
        let body = Body::capsule(0.3, TALL);
        let middle = Vec3::Y * TALL * 0.5;
        // On the shore the ground is higher than that, and it would start below it.
        let ball = Body::ball(0.3);
        let way = Vec3::Y * -40.0;
        let bed = touch.sweep(&near, &ball, feet + Vec3::Y * 40.3, way);
        if bed.is_some() || touch.out_of(&near, &body, feet + middle) != Vec3::ZERO {
            continue;
        }
        done += 1;
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
        let (mut turn, mut dips, mut next, mut up, mut jumps) =
            (0.0f32, 0.0f32, 0.0f32, 0.0f32, false);
        let (mut swam, mut own, mut dry) = (false, 0, 0.0f32);
        for _ in 0..(LONGEST / DT) as u32 {
            fetch(&mut touch, w.feet(), w.velocity(), false);
            next -= DT;
            if next <= 0.0 {
                next = 1.0 + rng.next() * 4.0;
                turn += (rng.next() - 0.5) * 3.0;
                dips = rng.next() * 1.6 - 1.0;
                up = [0.0, 0.0, 0.0, -1.0, 1.0][(rng.next() * 5.0) as usize % 5];
                jumps = rng.next() < 0.15;
            }
            let look = Vec3::new(turn.cos(), dips, turn.sin()).normalize();
            let wish = Wish {
                way: look.with_y(0.0).normalize(),
                run: rng.next() < 0.5,
                jump: std::mem::take(&mut jumps),
                holds: up > 0.0,
                look,
                up,
            };
            let was = (w.feet(), w.velocity());
            let began = std::time::Instant::now();
            w.go(&touch, &near, wish, DT);
            slowest = slowest.max(began.elapsed().as_secs_f64() * 1e3);
            overlaps += u32::from(touch.out_of(&near, &body, w.feet() + middle).length() > 0.01);
            match w.swims() {
                Some(true) => under_secs += DT as f64,
                Some(false) => top_secs += DT as f64,
                None => {}
            }
            own += u32::from(w.swims().is_some() != swam);
            if std::env::var("TELL").is_ok_and(|n| n == done.to_string())
                && w.swims().is_some() != swam
            {
                println!(
                    "    {:.2} {:.2} {:?} {:?}, was at {:.2} {:.2}, water {:?}",
                    w.feet(),
                    w.velocity(),
                    w.stands_on(),
                    w.swims(),
                    was.0,
                    was.1,
                    water.over(w.feet())
                );
            }
            swam = w.swims().is_some();
            dry = if swam { 0.0 } else { dry + DT };
            deepest = deepest.min(w.feet().y - high);
            if w.counts.rescued + w.counts.freed > 0 {
                println!(
                    "  swim {done}: {:?} at {:.1} going {:.1}, {dry:.1} s after the last water, now at {:.1}",
                    w.counts,
                    was.0,
                    was.1,
                    w.feet()
                );
                break;
            }
        }
        if own > 12 {
            println!(
                "  swim {done} goes in or out {own} times, and ends at {:.1}",
                w.feet()
            );
        }
        ashore += u32::from(!swam);
        (most, changes) = (most.max(own), changes + own);
        rescued += w.counts.rescued;
        freed += w.counts.freed;
        held += w.counts.held;
    }
    println!(
        "{path}: {done} swims of {LONGEST} s, {ashore} end ashore, {rescued} put back, {freed} freed, {overlaps} steps inside something, {held} held"
    );
    println!(
        "  {top_secs:.0} s on top, {under_secs:.0} s under, {:.0} m the deepest; in or out {changes} times, {most} the most in one swim; {slowest:.2} ms the slowest step",
        -deepest
    );
}
