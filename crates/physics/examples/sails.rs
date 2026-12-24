//! Sails about in a cooked zone, each time from a random place at its water:
//! `cargo run --release -p physics --example sails -- zone.wshard zone.water [voyages]`
//!
//! Calls the boat, sails and turns, gets off, and counts how often it doesn't come, is inside something, sticks,
//! and whoever gets off stands in something.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, BOAT, Body, EYES, Near, Rider, TALL, Touch, Water, Wish};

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
        .map_or(200, |n| n.parse().expect("a number of voyages"));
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
    touch.put_water(0, water.clone());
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
    let mut rng = Rng(11);
    let (mut done, mut none, mut overlaps, mut sticks) = (0, 0, 0, 0);
    let (mut ashore, mut wedged, mut far, mut slowest, mut calls) = (0, 0, 0.0f64, 0.0f64, 0.0f64);
    let (mut steps, mut all, mut slow, mut freed) = (0u32, 0.0f64, 0, 0);
    while done < count {
        let half = CELL * 0.5;
        let place = Vec3::new(rng.next() * CELL - half, 0.0, rng.next() * CELL - half);
        // Somebody on the ground near the water, or in it.
        let round = (0..32).filter_map(|k| {
            let a = k as f32 * 0.196;
            water.level(place + Vec3::new(a.cos(), 0.0, a.sin()) * (k % 4) as f32 * 6.0)
        });
        let Some(high) = round.reduce(f32::max) else {
            continue;
        };
        let feet = place.with_y(high - 1.35);
        fetch(&mut touch, feet, Vec3::ZERO, true);
        let ball = Body::ball(0.3);
        let from = feet + Vec3::Y * 41.35;
        let hit = touch.sweep(&near, &ball, from, Vec3::Y * -41.3);
        let feet = hit.map_or(feet, |h| feet.with_y(h.point.y));
        if feet.y > high + 6.0 {
            continue;
        }
        done += 1;
        let began = std::time::Instant::now();
        let boat = Rider::afloat(&BOAT, &touch, &near, feet, rng.next() * 6.0);
        calls = calls.max(began.elapsed().as_secs_f64() * 1e3);
        let Some(mut r) = boat else {
            none += 1;
            println!("  voyage {done}: no boat comes to {feet:.1}");
            continue;
        };
        let (mut turn, mut next, mut run) = (r.riding().yaw, 3.0f32, false);
        let (mut anchor, mut stays, mut inside, mut stuck) = (r.ground(), 0.0f32, 0, false);
        let mut tries = false;
        for _ in 0..(LONGEST / DT) as u32 {
            fetch(&mut touch, r.feet(), r.velocity(), false);
            next -= DT;
            if next <= 0.0 {
                next = 1.0 + rng.next() * 5.0;
                turn += (rng.next() - 0.5) * 3.0;
                run = rng.next() < 0.4;
            }
            let way = Vec3::new(turn.sin(), 0.0, turn.cos());
            let wish = Wish {
                way,
                run,
                ..Default::default()
            };
            let (was, began) = (r.ground(), std::time::Instant::now());
            r.go(&touch, &near, wish, None, DT);
            let took = began.elapsed().as_secs_f64() * 1e3;
            (slowest, steps, all, slow) = (
                slowest.max(took),
                steps + 1,
                all + took,
                slow + u32::from(took > 2.0),
            );
            far += r.ground().distance(was) as f64;
            let yaw = r.riding().yaw;
            let along = Vec3::new(yaw.sin(), 0.0, yaw.cos());
            inside += u32::from([-1.7, 0.0, 1.7].iter().any(|k| {
                let at = r.ground() + along * *k + Vec3::Y * 0.55;
                touch.out_of(&near, &Body::ball(0.88), at).length() > 0.02
            }));
            stays += DT;
            if r.ground().distance(anchor) > 1.5 {
                (anchor, stays, tries) = (r.ground(), 0.0, false);
            }
            if stays > 12.0 && !tries {
                // Whoever sits there turns round.
                (tries, turn, next) = (true, yaw + std::f32::consts::PI, 15.0);
            }
            stuck |= stays > 26.0;
        }
        if inside > 0 || stuck {
            println!(
                "  voyage {done} from {feet:.1}: {inside} steps inside something, stuck: {stuck}, now at {:.1} facing {:.1}",
                r.ground(),
                r.riding().yaw
            );
        }
        freed += r.counts.freed;
        overlaps += inside;
        sticks += u32::from(stuck);
        let off = r.off_board(&touch, &near) - Vec3::Y * EYES;
        let body = Body::capsule(0.3, TALL);
        let middle = off + Vec3::Y * (TALL * 0.5);
        wedged += u32::from(touch.out_of(&near, &body, middle).length() > 0.01);
        ashore += u32::from(off.y > r.ground().y - 0.4);
    }
    println!(
        "{path}: {done} voyages of {LONGEST} s, {:.0} km; {none} without a boat, {overlaps} steps inside something, {freed} put back, {sticks} stuck",
        far / 1e3
    );
    println!(
        "  {ashore} got off on dry ground, {wedged} into something; {:.3} ms a step, {slow} of {steps} over 2 ms, {slowest:.2} the slowest, {calls:.1} ms the slowest call",
        all / steps as f64
    );
}
