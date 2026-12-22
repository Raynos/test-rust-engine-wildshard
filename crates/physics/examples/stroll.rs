//! Walks about in a cooked zone, 15 s at a time, each from a random place on top of whatever
//! is there: `cargo run --release -p physics --example stroll -- zone.wshard [walks]`
//!
//! Every other walk never jumps. It counts falls out of the world, ending inside something, and
//! traps. Whoever hasn't got 0.7 m away in 3 s tries 16 ways from there for 5 s each: a trap
//! is where none leads out, first without a jump and then with jumps too.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, Touch, Walker, Wish};

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;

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
        .map_or(400, |n| n.parse().expect("a number of walks"));
    let bytes = std::fs::read(&path).expect("the file");
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let shard = format::Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()]);
    let shard = shard.expect("a shard");
    if shard.solid.is_empty() {
        println!("{path}: no solid shapes");
        std::process::exit(1);
    }
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).expect("its shapes");
    println!("{path}: {} solid pages", solid.pages.len());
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
    let mut rng = Rng(5);
    let (mut walks, mut tries, mut fell, mut sank, mut held, mut waited) = (0, 0, 0, 0, 0, 0);
    let (mut metres, mut spent, mut climbed) = (0.0f64, 0.0f64, 0.0f64);
    let (mut lost, mut freed, mut overlaps, mut deepest) = (0, 0, 0, 0.0f32);
    let mut times: Vec<f32> = Vec::new();
    while walks < count && tries < count * 50 {
        tries += 1;
        let half = CELL * 0.5;
        let place = Vec3::new(rng.next() * CELL - half, 0.0, rng.next() * CELL - half);
        fetch(&mut touch, place, Vec3::ZERO, true);
        let (top, low) = (solid.pages.iter()).fold((f32::MIN, f32::MAX), |(t, l), p| {
            (t.max(p.max[1]), l.min(p.min[1]))
        });
        // From the top, or from below something that is on top.
        let from = place + Vec3::Y * (low + (top + 2.0 - low) * (1.0 - rng.next().powi(3)));
        let down = Vec3::Y * (low - from.y - 1.0);
        let Some(hit) = touch.sweep(&near, &Body::ball(0.3), from, down) else {
            continue;
        };
        let feet = from + down * hit.part - Vec3::Y * 0.28;
        fetch(&mut touch, feet, Vec3::ZERO, true);
        if hit.normal.y < 0.75 || touch.inside(&near, feet + Vec3::Y * 0.9) {
            continue;
        }
        let jumps = walks % 2 == 0;
        walks += 1;
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
        let (mut turn, mut run, mut next, mut jump) = (0.0f32, false, 0.0f32, false);
        let (mut anchor, mut since, mut tried, mut told) = (feet, 0.0f32, 0.0f32, false);
        for _ in 0..(15.0 / DT) as u32 {
            fetch(&mut touch, w.feet(), w.velocity(), false);
            next -= DT;
            if next <= 0.0 {
                next = 1.0 + rng.next() * 4.0;
                turn = rng.next() * std::f32::consts::TAU;
                (run, jump) = (rng.next() < 0.5, jumps && rng.next() < 0.4);
            }
            let before = w.feet();
            let way = Vec3::new(turn.cos(), 0.0, turn.sin());
            let start = std::time::Instant::now();
            w.go(&touch, &near, Wish { way, run, jump }, DT);
            let ms = start.elapsed().as_secs_f64() * 1e3;
            spent += ms;
            times.push(ms as f32);
            jump = false;
            let person = Body::capsule(0.3, physics::TALL);
            let out = touch
                .out_of(&near, &person, w.feet() + Vec3::Y * 0.9)
                .length();
            if out > 0.01 {
                overlaps += 1;
                deepest = deepest.max(out);
            }
            let leg = w.feet() - before;
            metres += leg.length() as f64;
            climbed += if w.stands_on().is_some() {
                leg.y.max(0.0) as f64
            } else {
                0.0
            };
            (since, tried) = (since + DT, tried + DT);
            if w.feet().distance(anchor) > 0.7 {
                (anchor, since, tried, told) = (w.feet(), 0.0, 0.0, false);
            } else if tried > 0.8 {
                (tried, next) = (0.0, 1.0);
                turn += 1.8 + rng.next() * 2.7;
                jump = jumps && rng.next() < 0.5;
            }
            if since > 3.0 && !told {
                told = true;
                let out = |jumps: bool| {
                    let far = |k: &u32| {
                        let a = *k as f32 * std::f32::consts::TAU / 16.0;
                        let way = Vec3::new(a.cos(), 0.0, a.sin());
                        let (mut w, from) = (w, w.feet());
                        (0..300).any(|i| {
                            let jump = jumps && i % 40 == 30;
                            w.go(
                                &touch,
                                &near,
                                Wish {
                                    way,
                                    run: false,
                                    jump,
                                },
                                DT,
                            );
                            w.feet().distance(from) > 1.8
                        })
                    };
                    (0..16).filter(far).count()
                };
                let ways = [out(false), out(true)];
                if ways[0] == 0 {
                    held += 1;
                    lost += u32::from(ways[1] == 0);
                    if held <= 12 {
                        let f = w.feet();
                        println!(
                            "    trap {:.3} {:.3} {:.3}, ways out with jumps {}",
                            f.x, f.y, f.z, ways[1]
                        );
                    }
                }
            }
            for i in [0, 2] {
                let by = (w.feet()[i] / CELL).round() * CELL;
                if by != 0.0 {
                    let mut v = Vec3::ZERO;
                    v[i] = by;
                    w.shift(v);
                    anchor -= v;
                }
            }
        }
        fell += w.counts.rescued;
        waited += w.counts.held;
        freed += w.counts.freed;
        if touch.inside(&near, w.feet() + Vec3::Y * 0.9) {
            sank += 1;
            println!("    ended inside something at {}", w.feet());
        }
    }
    times.sort_by(f32::total_cmp);
    let at = |p: f64| times[((times.len() - 1) as f64 * p) as usize];
    println!(
        "  {walks} walks of 15 s, {:.1} km, {:.0} m climbed: fell out of the world {fell}, ended \
         inside {sank}, traps {held}, of them for good \
         {lost}, put back out of a hole {freed}, \
         over 1 cm in something in {overlaps} pictures, {deepest:.3} m at most, waited for ground {waited} steps; ms a picture: \
         mean {:.3}, median {:.3}, 99% {:.3}, 99.9% {:.3}",
        metres / 1000.0,
        climbed,
        spent / times.len().max(1) as f64,
        at(0.5),
        at(0.99),
        at(0.999),
    );
}
