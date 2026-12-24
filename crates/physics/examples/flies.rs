//! Flies about in a cooked zone, each time from a random place at its ground or in its air:
//! `cargo run --release -p physics --example flies -- zone.wshard [flights] [zone.winds] [islands.txt]`
//! With a list of islands, a line `name x y z radius` for each, it also flies from one to the next and lands there.
//!
//! Calls the ship, flies up, down and into things, lets go of the helm, and counts how often it doesn't come, is inside something,
//! sticks, and whoever stands on its deck then is in something.

#[allow(dead_code)]
mod zone;

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, Rider, SHIP, TALL, Touch, Winds, Wish};
use zone::Zone;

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

/// How deep the ship is in something, in metres: balls along its hull, its fans and its sail, a little smaller.
fn is_in(touch: &Touch, near: &[Near], r: &Rider) -> f32 {
    let hull = SHIP.hull.expect("a hull");
    let yaw = r.riding().yaw;
    let along = Vec3::new(yaw.sin(), 0.0, yaw.cos());
    let left = Vec3::new(yaw.cos(), 0.0, -yaw.sin());
    let row = |middle: Vec3, half: Vec3, wide: f32| {
        let deep = |k: i32| {
            let at = r.ground() + middle + half * (k as f32 / 3.0);
            touch.out_of(near, &Body::ball(wide - 0.02), at).length()
        };
        (-3..=3).map(deep).fold(0.0, f32::max)
    };
    let spars = hull.spars.iter().map(|s| {
        let middle = along * s.ahead + Vec3::Y * s.above;
        row(middle, left * s.across + along * s.along, s.radius)
    });
    spars.fold(
        row(Vec3::Y * hull.above, along * hull.long, hull.radius),
        f32::max,
    )
}

/// Where a ship can land on an island: level ground under open air, up to three places that are far from each other.
fn places(touch: &Touch, near: &[Near], middle: Vec3, wide: f32) -> Vec<Vec3> {
    let mut all: Vec<Vec3> = Vec::new();
    for ring in 0..6 {
        for i in 0..if ring == 0 { 1 } else { 12 } {
            let a = i as f32 * std::f32::consts::TAU / 12.0;
            let by = Vec3::new(a.sin(), 0.0, a.cos()) * wide * ring as f32 * 0.15;
            let from = middle + by + Vec3::Y * 34.0;
            let ground = |off: Vec3| {
                let hit = touch.sweep(near, &Body::ball(0.3), from + off, Vec3::Y * -60.0);
                hit.filter(|h| h.normal.y > 0.9).map(|h| h.point.y)
            };
            let round = [Vec3::ZERO, Vec3::X, -Vec3::X, Vec3::Z, -Vec3::Z];
            let heights: Vec<f32> = round.iter().filter_map(|o| ground(*o * 3.0)).collect();
            let low = heights.iter().copied().fold(f32::MAX, f32::min);
            let high = heights.iter().copied().fold(f32::MIN, f32::max);
            if heights.len() < 5 || high - low > 0.8 {
                continue;
            }
            let at = from.with_y(high);
            // From above, as wide as its wings.
            let open = touch.sweep(near, &Body::ball(3.6), at + Vec3::Y * 24.0, Vec3::Y * -19.0);
            if open.is_none() && all.iter().all(|p| p.distance(at) > wide * 0.4) {
                all.push(at);
            }
            if all.len() == 3 {
                return all;
            }
        }
    }
    all
}

/// The way to go for a goal: straight on, or the one next to that on which nothing is in the way for a while.
fn way_round(touch: &Touch, near: &[Near], at: Vec3, to: Vec3, was: Vec3) -> Vec3 {
    let (to, far) = (
        (to - at).normalize_or(Vec3::Y),
        (to - at).length().min(45.0),
    );
    let ball = Body::ball(3.9);
    let mut best = (f32::MIN, to);
    for up in [0.0, 0.5, -0.5, 1.0, -1.0] {
        for round in [0.0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 2.0, -2.0, 3.0] {
            let turned = glam::Quat::from_rotation_y(round) * to;
            let way = (turned + Vec3::Y * up).normalize();
            let free = touch
                .sweep(near, &ball, at, way * far)
                .map_or(1.0, |h| h.part);
            // Rather on as before than back and forth.
            let worth = free * 2.0 + way.dot(to) + 0.5 * way.dot(was);
            if worth > best.0 {
                best = (worth, way);
            }
        }
    }
    best.1
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let count: u32 = args
        .next()
        .map_or(200, |n| n.parse().expect("a number of flights"));
    let file = Zone::open(&path);
    let solid = file.solid();
    // The zone with itself all round, so nobody comes to an end of the world.
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    if let Some(path) = args.next() {
        let text = std::fs::read_to_string(path).expect("its winds");
        touch.put_winds(0, Winds::read(&text).expect("winds"));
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
                    Ask::Tables { zone } => touch.put_tables(zone, file.tables()),
                    Ask::Page { zone, page: p } => {
                        let stored = &file.pages[p as usize];
                        solid.unpack(p as usize, stored, &mut page).expect("a page");
                        touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
        }
    };
    let mut rng = Rng(11);
    let (mut done, mut none, mut overlaps, mut sticks) = (0, 0, 0, 0);
    let mut stay = 0;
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
            inside += u32::from(is_in(&touch, &near, &r) > 0.02);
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
        let Some((eyes, _)) = r.gets_off(&touch, &near) else {
            stay += 1;
            continue;
        };
        let off = eyes - Vec3::Y * EYES;
        let body = Body::capsule(0.3, TALL);
        let middle = off + Vec3::Y * (TALL * 0.5);
        wedged += u32::from(touch.out_of(&near, &body, middle).length() > 0.01);
    }
    println!(
        "{path}: {done} flights of {LONGEST} s, {:.0} km; {none} without a ship, {overlaps} steps inside something, {freed} put back, {sticks} stuck",
        far / 1e3
    );
    println!(
        "  {wedged} got off into something, {stay} stayed on board; {:.3} ms a step, {slow} of {steps} over 2 ms, {slowest:.2} the slowest, {calls:.1} ms the slowest call",
        all / steps as f64
    );

    let Some(list) = args.next() else { return };
    let list = std::fs::read_to_string(list).expect("islands");
    let islands: Vec<(String, Vec3, f32)> = (list.lines())
        .map(|l| {
            let mut w = l.split_whitespace();
            let name = w.next().expect("a name").to_owned();
            let [x, y, z, r] = [0; 4].map(|_| w.next().unwrap().parse::<f32>().expect("a number"));
            (name, Vec3::new(x, y, z), r)
        })
        .collect();
    let mut stops: Vec<(String, Vec3)> = Vec::new();
    for (name, at, wide) in &islands {
        for ring in [-1.0, 0.0, 1.0] {
            fetch(&mut touch, *at + Vec3::X * wide * ring, Vec3::ZERO, true);
        }
        fetch(&mut touch, *at, Vec3::ZERO, true);
        let found = places(&touch, &near, *at, *wide);
        println!("  {name}: {} places to land", found.len());
        stops.extend(found.into_iter().map(|p| (name.clone(), p)));
    }
    // Each place after one far down the list, so most ways go right through the zone.
    let count = stops.len();
    let step = (count * 5 / 13..)
        .find(|s| (2..=count).all(|d| !count.is_multiple_of(d) || !s.is_multiple_of(d)));
    let (mut landed, mut missed, mut inside, mut off) = (0, 0, 0, 0);
    let mut from = stops[0].1;
    for i in 1..=count {
        let (name, to) = &stops[i * step.unwrap_or(1) % count];
        fetch(&mut touch, from, Vec3::ZERO, true);
        let Some(mut r) = Rider::called(&SHIP, &touch, &near, (from, Vec3::ZERO), 0.0) else {
            println!("  no ship comes to {from:.1}");
            missed += 1;
            from = *to;
            continue;
        };
        let (mut deep, mut steps, mut is_down, mut way) = (0.0f32, 0, false, Vec3::Y);
        let mut where_deep = Vec3::ZERO;
        let above = *to + Vec3::Y * 12.0;
        let (mut seconds, mut rests) = (0.0, 0.0);
        while seconds < 150.0 && !is_down {
            let at = r.ground();
            fetch(&mut touch, r.feet(), r.velocity(), false);
            let aside = (*to - at).with_y(0.0);
            let lands = aside.length() < 2.5 && at.y < above.y + 6.0;
            // Up first, off the ground that it stands on.
            let rises = seconds < 6.0 && at.y < from.y + 9.0;
            if ((seconds / DT) as u32).is_multiple_of(12) {
                way = way_round(&touch, &near, at + Vec3::Y * 1.5, above, way);
            }
            let wish = if rises && !lands {
                Wish {
                    look: Vec3::new(0.0, -0.199, 0.98),
                    up: 1.0,
                    ..Default::default()
                }
            } else if lands {
                // Close to the ground they let go of the keys: one that turns as it goes would circle round the place.
                let steers = if at.y > to.y + 2.6 { 0.2 } else { 0.0 };
                Wish {
                    way: aside * steers,
                    look: Vec3::new(0.0, -0.199, 0.98),
                    up: -1.0,
                    ..Default::default()
                }
            } else {
                let slow = ((above - at).length() / 25.0).min(1.0);
                Wish {
                    way: way.with_y(0.0) * slow,
                    run: slow == 1.0,
                    look: Vec3::new(0.0, -0.199, 0.98),
                    up: (way.y * 2.5).clamp(-1.0, 1.0),
                    ..Default::default()
                }
            };
            r.go(&touch, &near, wish, None, DT);
            let end = Vec3::splat(CELL * 0.5 - 4.0);
            r.keep_in(-end, end);
            seconds += DT;
            let d = is_in(&touch, &near, &r);
            steps += u32::from(d > 0.02);
            if d > deep {
                (deep, where_deep) = (d, r.ground());
            }
            let is_still = r.ground().distance(at) < 0.3 * DT;
            let near_it = lands && r.ground().y - to.y < 2.6;
            rests = if near_it && is_still { rests + DT } else { 0.0 };
            is_down = rests > 0.5;
        }
        // They let go of the helm, and it stays there.
        let there = r.ground();
        for _ in 0..180 {
            r.go(&touch, &near, physics::ADRIFT, None, DT);
            steps += u32::from(is_in(&touch, &near, &r) > 0.02);
        }
        let stays = r.ground().distance(there) < 0.5;
        if is_down && stays {
            landed += 1;
        } else {
            missed += 1;
        }
        let Some((eyes, _)) = r.gets_off(&touch, &near) else {
            println!("  to {name} {to:.1}: no room to get off at {there:.1}");
            continue;
        };
        let feet = eyes - Vec3::Y * EYES;
        let body = Body::capsule(0.3, TALL);
        off += u32::from(
            touch
                .out_of(&near, &body, feet + Vec3::Y * (TALL * 0.5))
                .length()
                > 0.01,
        );
        if !is_down || !stays || steps > 0 {
            println!(
                "  to {name} {to:.1}: down {is_down}, stays {stays}, {seconds:.0} s, {steps} steps inside something, {deep:.2} m at {where_deep:.1}, now at {there:.1}, put back {}",
                r.counts.freed
            );
        }
        inside += steps;
        from = *to;
    }
    println!(
        "{path}: {count} places on {} islands: landed at {landed}, not at {missed}; {inside} steps inside something, {off} got off into something",
        islands.len()
    );
}
