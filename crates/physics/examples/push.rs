//! Pushes a camera about in a zone, noclip off, and proves it never goes through anything:
//! each leg of its path is held against every drawn triangle, not against the cooked shapes.
//! `cargo run --release -p physics --features flight-test --example push -- zone.wspack [minutes] [free|walk]`
//! With `free` nothing stops the camera, and the test must notice. With `walk` somebody goes
//! about on foot instead, from many places that can be stood on.

use cook::{bvh::Bvh, scene, solid, wspack::Pack};
use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, Touch, Walker, Wish};

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        (self.0 >> 40) as f32 / (1 << 24) as f32
    }
    fn way(&mut self) -> Vec3 {
        loop {
            let v = Vec3::new(self.next(), self.next(), self.next()) * 2.0 - 1.0;
            if (0.01..1.0).contains(&v.length_squared()) {
                return v.normalize();
            }
        }
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a pack");
    let minutes: f32 = args.next().map_or(10.0, |v| v.parse().expect("minutes"));
    let how = args.next().unwrap_or_default();
    let free = how == "free";
    let bytes = std::fs::read(&path).expect("a pack");
    let pack = Pack::read(&bytes).expect("a good pack");
    let src = scene::sources(&pack).expect("shapes");
    let sets = scene::sets(&pack).expect("placements");
    let made = solid::solid(&pack, &src, &sets).expect("solid shapes");
    println!("{path}\n  {}", made.notes[0]);
    let words: Vec<u32> = made
        .tables
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| u32::from_le_bytes(*b))
        .collect();
    let tables: &[u8] = bytemuck::cast_slice(&words);
    let tables_of = Solid::parse(tables, made.pages.len() as u64).expect("good tables");

    let drawn = solid::drawn(&pack, &src, &sets);
    let tris: Vec<[Vec3; 3]> = drawn.iter().map(|t| t.0).collect();
    let truth = Bvh::new(&tris);
    let face = |i: u32| {
        let t = &tris[i as usize];
        (t[1] - t[0]).cross(t[2] - t[0]).normalize_or_zero()
    };
    // The zone stands in the middle of eight more of itself, and whoever leaves it comes in
    // again on the other side: there is no edge of the world to fly round.
    const CELL: f32 = format::GROUND_CELL;
    let near: Vec<Near> = (0..9)
        .map(|i| Vec3::new((i % 3 - 1) as f32, 0.0, (i / 3 - 1) as f32) * CELL)
        .map(|at| Near { zone: 0, at })
        .collect();
    let near = &near[..];
    if how == "walk" {
        std::process::exit(walk(
            near,
            &tables_of,
            tables,
            &made.pages,
            &drawn,
            &truth,
            minutes,
        ));
    }
    let mut failed = false;
    for speed in [5.0f32, 50.0, 500.0] {
        let mut touch = Touch::new();
        let mut rng = Rng(speed as u64 + 11);
        let body = Body::ball(0.5);
        let mut at = Vec3::new(0.0, 150.0, 0.0);
        let mut velocity = Vec3::ZERO;
        let mut wanted = Vec3::ZERO;
        let dt = 1.0 / 60.0;
        let (mut left, mut touched, mut through, mut thin, mut inside) = (0.0, 0, 0, 0, 0);
        let (mut spent, mut worst, mut shakes, mut still) = (0.0f64, 0.0f64, 0, 0);
        let mut before = Vec3::ZERO;
        let steps = (minutes * 3600.0) as u32;
        for step in 0..steps {
            // Each half minute from another place, a metre off some surface.
            if step % 1800 == 0 {
                loop {
                    let i = (rng.next() * tris.len() as f32) as usize % tris.len();
                    let to = (tris[i][0] + tris[i][1] + tris[i][2]) / 3.0 + face(i as u32);
                    fetch(
                        &mut touch,
                        near,
                        to,
                        Vec3::ZERO,
                        &tables_of,
                        tables,
                        &made.pages,
                    );
                    let room = truth.nearest(to, 0.7).is_none() && !touch.inside(near, to);
                    if room && to.x.abs().max(to.z.abs()) < CELL / 2.0 {
                        (at, velocity, left) = (to, Vec3::ZERO, 0.0);
                        break;
                    }
                }
            }
            fetch(
                &mut touch,
                near,
                at,
                velocity,
                &tables_of,
                tables,
                &made.pages,
            );
            left -= dt;
            let outside = at.y > 200.0;
            if left <= 0.0 || outside {
                left = 0.2 + rng.next() * 2.0;
                let some = tris[(rng.next() * tris.len() as f32) as usize % tris.len()][0];
                let there = (some - at).normalize_or(Vec3::Y);
                let way = if outside || rng.next() < 0.7 {
                    there
                } else {
                    rng.way()
                };
                wanted = way * speed;
            }
            // The camera's own ease.
            velocity += (wanted - velocity) * (1.0 - (-dt / 0.08f32).exp());
            let start = std::time::Instant::now();
            let mut legs = [at; 23];
            let mut n = 0;
            let mut m = touch.slide_by(near, &body, at, velocity * dt, &mut |p| {
                n += 1;
                legs[n] = p;
            });
            if free {
                m = physics::Moved {
                    to: at + velocity * dt,
                    touched: None,
                };
                (n, legs[1]) = (1, m.to);
            }
            let ms = start.elapsed().as_secs_f64() * 1e3;
            (spent, worst) = (spent + ms, worst.max(ms));
            touched += u32::from(m.touched.is_some());
            for l in legs[..=n].windows(2) {
                // Seen from the zone that this leg is in: its things may stand over the border.
                let way = l[1] - l[0];
                let home = |v: f32| -(v / CELL).round() * CELL;
                let middle = (l[0] + l[1]) * 0.5;
                let l = [0, 1].map(|i| l[i] + Vec3::new(home(middle.x), 0.0, home(middle.z)));
                // A hair short: the next leg starts there.
                let front = |i: u32| drawn[i as usize].1 || way.dot(face(i)) < 0.0;
                if way.length_squared() < 1e-12 || !truth.blocked(l[0], way, 1.0, front) {
                    continue;
                }
                // Something thin, such as a cable, may have gone from the solid shapes.
                let long = way.length();
                let d = way / long;
                let mut lo = (0.0, long);
                for _ in 0..30 {
                    let half = (lo.0 + lo.1) * 0.5;
                    if truth.blocked(l[0], d, half, front) {
                        lo.1 = half
                    } else {
                        lo.0 = half
                    }
                }
                let hit = l[0] + d * lo.1;
                let away = |v: Vec3| truth.nearest(hit + v, 0.5).map_or(0.5, |n| n.0);
                let small = away(d * 0.12) > 0.0
                    && truth.blocked(hit + d * 0.001, d, 0.16, |i| {
                        drawn[i as usize].1 || d.dot(face(i)) > 0.0
                    });
                if small {
                    thin += 1;
                } else {
                    through += 1;
                    if through <= 5 && !free {
                        println!("    through something at {hit}, going {d}, step {step}");
                    }
                }
            }
            if step % 30 == 0 && touch.inside(near, m.to) {
                inside += 1;
                if inside <= 3 && !free {
                    println!("    inside at {}, step {step}, from {at}", m.to);
                    for d in [Vec3::Y, Vec3::X, Vec3::Z, -Vec3::X, -Vec3::Z, -Vec3::Y] {
                        let mut hit: Option<(f32, usize)> = None;
                        for (i, t) in tris.iter().enumerate() {
                            if let Some((f, _)) = physics::ray(m.to, d * 100.0, *t)
                                && hit.is_none_or(|h| f < h.0)
                            {
                                hit = Some((f, i));
                            }
                        }
                        if let Some((f, i)) = hit {
                            let back = d.dot(face(i as u32)) > 0.0;
                            let name = &pack.json.meshes[drawn[i].2].name;
                            let met = touch.sweep(near, &Body::ball(0.01), m.to, d * 100.0);
                            let solid = met.map(|h| h.part * 100.0);
                            println!(
                                "      {d}: {:.2} m, {name}, back {back}, solid {solid:?}",
                                f * 100.0
                            );
                        }
                    }
                }
            }
            // To and fro from one step to the next, while pushed the same way, is a shake.
            let moved = m.to - at;
            if m.touched.is_some()
                && moved.dot(before) < -1e-6
                && velocity.dot(wanted) > 0.99 * speed * speed
            {
                shakes += 1;
            }
            still += u32::from(moved.length() < 0.001 * speed * dt);
            before = moved;
            velocity = if m.touched.is_some() {
                moved / dt
            } else {
                velocity
            };
            at = m.to;
            for v in [&mut at.x, &mut at.z] {
                *v -= (*v / CELL).round() * CELL;
            }
        }
        let s = touch.stats();
        println!(
            "  {speed:>3} m/s, {minutes} min: touching in {:.0}% of steps, through {through}, \
             through thin things {thin}, inside {inside}, shakes {shakes}, at rest {:.0}%, \
             missing {}, pages {}, {:.3} ms a step, {worst:.2} at most",
            touched as f32 * 100.0 / steps as f32,
            still as f32 * 100.0 / steps as f32,
            s.missed,
            s.pages,
            spent / steps as f64,
        );
        failed |= through > 0 || inside > 0;
    }
    std::process::exit(i32::from(failed));
}

/// Brings everything the camera wants.
fn fetch(
    touch: &mut Touch,
    near: &[Near],
    at: Vec3,
    velocity: Vec3,
    solid: &Solid,
    tables: &[u8],
    pages: &[u8],
) {
    let mut page = [0u32; SLOT];
    let mut asks = [Ask::Tables { zone: 0 }; 8];
    // One zone a call: all are complete once none asks for anything.
    let mut quiet = 0;
    while quiet < near.len() {
        let n = touch.plan(near, at, velocity, &mut asks);
        quiet = if n == 0 { quiet + 1 } else { 0 };
        for a in &asks[..n] {
            match *a {
                Ask::Tables { zone } => touch.put_tables(zone, tables),
                Ask::Page { zone, page: p } => {
                    let e = &solid.pages[p as usize];
                    let stored = &pages[e.offset as usize..][..e.stored as usize];
                    solid.unpack(p as usize, stored, &mut page).expect("a page");
                    touch.put_page(zone, p, Some(&page));
                }
            }
        }
    }
}

/// Random walks of 15 s each. Whoever gets nowhere turns round and sometimes jumps, as
/// people do, or only turns round in every other walk; it is stuck if that doesn't help within 2 s.
fn walk(
    near: &[Near],
    solid: &Solid,
    tables: &[u8],
    pages: &[u8],
    drawn: &[([Vec3; 3], bool, usize)],
    truth: &Bvh,
    minutes: f32,
) -> i32 {
    const CELL: f32 = format::GROUND_CELL;
    const LONG: f32 = 15.0;
    let mut touch = Touch::new();
    let mut rng = Rng(77);
    let dt = 1.0 / 60.0;
    let body = Body::capsule(0.3, 1.8);
    let normal = |i: u32| {
        let t = &drawn[i as usize].0;
        (t[1] - t[0]).cross(t[2] - t[0]).normalize_or_zero()
    };
    let (mut walks, mut through, mut fell, mut stuck, mut worst) = (0, 0, 0, 0, 0.0f32);
    let (mut metres, mut spent, mut slowest, mut sank) = (0.0f64, 0.0f64, 0.0f64, 0);
    let mut held = 0;
    while (walks as f32) < minutes * 60.0 / LONG {
        // Somewhere to stand, with room for a person.
        let i = (rng.next() * drawn.len() as f32) as usize % drawn.len();
        let (t, n) = (drawn[i].0, normal(i as u32));
        let feet = (t[0] + t[1] + t[2]) / 3.0 + Vec3::Y * 0.05;
        if n.y < 0.8 || feet.x.abs().max(feet.z.abs()) > CELL / 2.0 {
            continue;
        }
        fetch(&mut touch, near, feet, Vec3::ZERO, solid, tables, pages);
        let middle = feet + Vec3::Y * 0.9;
        let ways = [Vec3::X, -Vec3::X, Vec3::Z, -Vec3::Z];
        let open = |w: &&Vec3| touch.sweep(near, &body, middle, **w * 1.5).is_none();
        if touch.inside(near, middle) || ways.iter().filter(open).count() < 2 {
            continue;
        }
        // Every other one never jumps, so a jump can't hide what holds it.
        let jumps = walks % 2 == 0;
        walks += 1;
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
        let mut turn = rng.next() * std::f32::consts::TAU;
        let (mut run, mut next, mut jump) = (false, 0.0f32, false);
        // Where it was when it last got on, and how long ago.
        let (mut anchor, mut since, mut tried) = (feet, 0.0f32, 0.0f32);
        let mut reported = false;
        for _ in 0..(LONG / dt) as u32 {
            fetch(
                &mut touch,
                near,
                w.feet(),
                w.velocity(),
                solid,
                tables,
                pages,
            );
            next -= dt;
            if next <= 0.0 {
                next = 1.0 + rng.next() * 4.0;
                turn = rng.next() * std::f32::consts::TAU;
                run = rng.next() < 0.5;
                jump = jumps && rng.next() < 0.4;
            }
            let before = w.feet() + Vec3::Y * 0.9;
            let way = Vec3::new(turn.cos(), 0.0, turn.sin());
            let start = std::time::Instant::now();
            w.go(&touch, near, Wish { way, run, jump, ..Default::default() }, dt);
            let ms = start.elapsed().as_secs_f64() * 1e3;
            (spent, slowest) = (spent + ms, slowest.max(ms));
            jump = false;
            let after = w.feet() + Vec3::Y * 0.9;
            metres += after.distance(before) as f64;
            // Its middle never goes through a drawn surface from the front.
            let leg = after - before;
            let front = |i: u32| drawn[i as usize].1 || leg.dot(normal(i)) < 0.0;
            if leg.length() > 1e-5 && leg.length() < 5.0 && truth.blocked(before, leg, 1.0, front) {
                // Over a step it goes up and on: that is no straight line.
                let up = before + Vec3::Y * 0.5;
                let bent = truth.blocked(up, after - up, 1.0, |i| {
                    drawn[i as usize].1 || (after - up).dot(normal(i)) < 0.0
                });
                if bent {
                    through += 1;
                    let met = (0..drawn.len())
                        .filter(|&i| front(i as u32))
                        .filter_map(|i| physics::ray(before, leg, drawn[i].0).map(|h| (h.0, i)));
                    if through <= 5
                        && let Some((_, i)) = met.min_by(|a, b| a.0.total_cmp(&b.0))
                    {
                        let (t, double, part) = drawn[i];
                        println!(
                            "    walked through {t:?}, double {double}, part {part}, at {before}, by {leg}"
                        );
                    }
                }
            }
            since += dt;
            tried += dt;
            if after.distance(anchor) > 0.7 {
                worst = worst.max(since);
                (anchor, since, tried, reported) = (after, 0.0, 0.0, false);
            } else if tried > 0.4 {
                tried = 0.0;
                turn += 1.8 + rng.next() * 2.7;
                jump = jumps && rng.next() < 0.5;
                next = 1.0;
            }
            if since > 2.0 && !reported {
                (reported, stuck) = (true, stuck + 1);
                if stuck <= 8 {
                    println!("    stuck at {}, stands {:?}", w.feet(), w.stands_on());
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
        worst = worst.max(since);
        fell += w.counts.rescued;
        held += w.counts.held;
        sank += u32::from(touch.inside(near, w.feet() + Vec3::Y * 0.9));
    }
    println!(
        "  walking, {minutes} min in {walks} walks, {:.1} km: through {through}, fell out of \
         the world {fell}, ended inside something {sank}, stuck over 2 s {stuck}, longest \
         {worst:.1} s, held {held}, {:.3} ms a picture, {slowest:.2} at most",
        metres / 1000.0,
        spent / (minutes as f64 * 3600.0),
    );
    i32::from(through > 0 || fell > 0 || sank > 0 || stuck > 0)
}
