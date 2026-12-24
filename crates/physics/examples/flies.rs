//! Flies about in a cooked zone, each time from a random place at its ground or in its air:
//! `cargo run --release -p physics --example flies -- zone.wshard [flights]`
//!
//! Calls the ship, flies up, down and into things, gets off, and counts how often it doesn't come, is inside something,
//! sticks, and whoever gets off is in something.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, Rider, SHIP, TALL, Touch, Wish};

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
    let count: u32 = args
        .next()
        .map_or(200, |n| n.parse().expect("a number of flights"));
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
    let mut rng = Rng(11);
    let (mut done, mut none, mut overlaps, mut sticks) = (0, 0, 0, 0);
    let (mut wedged, mut far, mut slowest, mut calls) = (0, 0.0f64, 0.0f64, 0.0f64);
    let (mut steps, mut all, mut slow, mut freed) = (0u32, 0.0f64, 0, 0);
    while done < count {
        // The islands are within 250 m of the middle.
        let any = |r: &mut Rng, wide: f32| (r.next() - 0.5) * wide;
        let (x, z) = (any(&mut rng, 480.0), any(&mut rng, 480.0));
        let mut feet = Vec3::new(x, any(&mut rng, 400.0), z);
        fetch(&mut touch, feet, Vec3::ZERO, true);
        if touch.inside(&near, feet + Vec3::Y) {
            continue;
        }
        if done % 2 == 0 {
            let down = touch.sweep(&near, &Body::ball(0.3), feet + Vec3::Y, Vec3::Y * -200.0);
            let Some(h) = down.filter(|h| h.normal.y > 0.7) else {
                continue;
            };
            feet.y = h.point.y + 0.02;
            fetch(&mut touch, feet, Vec3::ZERO, true);
        }
        done += 1;
        let began = std::time::Instant::now();
        let ship = Rider::called(&SHIP, &touch, &near, (feet, Vec3::ZERO), rng.next() * 6.0);
        calls = calls.max(began.elapsed().as_secs_f64() * 1e3);
        let Some(mut r) = ship else {
            none += 1;
            println!("  flight {done}: no ship comes to {feet:.1}");
            continue;
        };
        let (mut turn, mut next, mut run) = (r.riding().yaw, 3.0f32, false);
        let (mut tilt, mut keys) = (-0.2f32, 0.0f32);
        let (mut anchor, mut stays, mut inside, mut stuck) = (r.ground(), 0.0f32, 0, false);
        let mut tries = false;
        for _ in 0..(LONGEST / DT) as u32 {
            fetch(&mut touch, r.feet(), r.velocity(), false);
            next -= DT;
            if next <= 0.0 {
                next = 1.0 + rng.next() * 5.0;
                turn += (rng.next() - 0.5) * 3.0;
                run = rng.next() < 0.4;
                tilt = -0.2 + any(&mut rng, 1.2);
                keys = [-1.0, 0.0, 0.0, 1.0][(rng.next() * 3.99) as usize];
            }
            let way = Vec3::new(turn.sin(), 0.0, turn.cos());
            let wish = Wish {
                way,
                run,
                look: way * tilt.cos() + Vec3::Y * tilt.sin(),
                up: keys,
                ..Default::default()
            };
            let (was, began) = (r.ground(), std::time::Instant::now());
            r.go(&touch, &near, wish, None, DT);
            // As in the game, it stays in its zone.
            let end = Vec3::splat(CELL * 0.5 - 4.0);
            r.keep_in(-end, end);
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
            inside += u32::from([-1.5, 0.0, 1.5].iter().any(|k| {
                let at = r.ground() + along * *k + Vec3::Y * 0.6;
                touch.out_of(&near, &Body::ball(1.48), at).length() > 0.02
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
                "  flight {done} from {feet:.1}: {inside} steps inside something, stuck: {stuck}, now at {:.1} facing {:.1}",
                r.ground(),
                r.riding().yaw
            );
        }
        freed += r.counts.freed;
        overlaps += inside;
        sticks += u32::from(stuck);
        let off = r.gets_off(&touch, &near).0 - Vec3::Y * EYES;
        let body = Body::capsule(0.3, TALL);
        let middle = off + Vec3::Y * (TALL * 0.5);
        wedged += u32::from(touch.out_of(&near, &body, middle).length() > 0.01);
    }
    println!(
        "{path}: {done} flights of {LONGEST} s, {:.0} km; {none} without a ship, {overlaps} steps inside something, {freed} put back, {sticks} stuck",
        far / 1e3
    );
    println!(
        "  {wedged} got off into something; {:.3} ms a step, {slow} of {steps} over 2 ms, {slowest:.2} the slowest, {calls:.1} ms the slowest call",
        all / steps as f64
    );
}
