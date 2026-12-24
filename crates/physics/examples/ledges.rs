//! Finds ledges and low walls in a cooked zone by itself, and pushes against each:
//! `cargo run --release -p physics --example ledges -- zone.wshard [seconds of looking]`
//!
//! A ledge is a wall that somebody can walk up to, with a level top 0.55 to 2.15 m above their feet,
//! 0.5 m wide and deep, and room to stand on it and beside the wall; up to 3.2 m it takes a jump. It
//! counts those that they don't get up on, and pictures in which they went through something or stand
//! in it. Then they walk along the same wall 45 degrees aside, which may never lead up it.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, Touch, Walker, Wish};
use std::time::{Duration, Instant};

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;

struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.0 >> 8) as f32 / (1 << 24) as f32
    }
}

#[derive(Default)]
struct Kind {
    ledges: u32,
    up: u32,
    through: u32,
    inside: u32,
    past: u32,
    secs: Vec<f32>,
    jerks: Vec<f32>,
    told: u32,
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let secs: u64 = args.next().map_or(40, |n| n.parse().expect("seconds"));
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
    let mut fetch = |touch: &mut Touch, at: Vec3| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < near.len() {
            let n = touch.plan(&near, at, Vec3::ZERO, &mut asks);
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
    let (top, low) = (solid.pages.iter()).fold((f32::MIN, f32::MAX), |(t, l), p| {
        (t.max(p.max[1]), l.min(p.min[1]))
    });
    let person = Body::capsule(0.3, physics::TALL);
    let dot = Body::ball(0.02);
    let middle = Vec3::Y * 0.9;
    let mut kinds = [Kind::default(), Kind::default()];
    let mut rng = Rng(9);
    let until = Instant::now() + Duration::from_secs(secs);
    let mut looks = 0u32;
    while Instant::now() < until {
        let half = CELL * 0.5 - 20.0;
        let mut r = || rng.next() * 2.0 - 1.0;
        let place = Vec3::new(r() * half, 0.0, r() * half);
        fetch(&mut touch, place);
        for _ in 0..2000 {
            looks += 1;
            let start = place + Vec3::new(r() * 12.0, 0.0, r() * 12.0);
            let from =
                start + Vec3::Y * (low + (top + 2.0 - low) * (1.0 - (r() * 0.5 + 0.5).powi(3)));
            let ground = |at: Vec3, far: f32| {
                let hit = touch.sweep(&near, &dot, at, Vec3::Y * -far)?;
                Some((at.y - far * hit.part - 0.02, hit.normal.y))
            };
            let stands = |at: Vec3| touch.out_of(&near, &person, at + middle) == Vec3::ZERO;
            let Some((y, flat)) = ground(from, from.y - low + 1.0) else {
                continue;
            };
            let base = from.with_y(y + 0.01);
            if flat < 0.9 || !stands(base) {
                continue;
            }
            // The wall, at the height of the knees.
            let turn = r() * std::f32::consts::PI;
            let ahead = Vec3::new(turn.cos(), 0.0, turn.sin());
            let Some(hit) = touch.sweep(&near, &person, base + middle, ahead * 3.0) else {
                continue;
            };
            let into = -hit.normal;
            if into.y.abs() > 0.1 || into.dot(ahead) < 0.9 {
                continue;
            }
            let into = into.with_y(0.0).normalize();
            let side = Vec3::new(-into.z, 0.0, into.x);
            let feet = base + ahead * hit.part * 3.0;
            // They come straight at it, over level ground.
            let base = feet - into * 0.8;
            let level =
                |at: Vec3| ground(at + Vec3::Y * 0.3, 0.6).is_some_and(|g| (g.0 - y).abs() < 0.05);
            let leg = into * 0.78;
            if ![0.0, 0.4, 0.8].iter().all(|&d| level(feet - into * d))
                || !stands(base)
                || touch.sweep(&near, &person, base + middle, leg).is_some()
            {
                continue;
            }
            // Its top, from above and lowest first.
            let mut tops = [0.0f32; 9];
            let all = tops.iter_mut().enumerate().all(|(i, t)| {
                let (a, b) = (i % 3, i / 3);
                let at = feet + into * (0.38 + a as f32 * 0.22) + side * (b as f32 * 0.25 - 0.25);
                // Up to what is over it.
                let up = (touch.sweep(&near, &dot, at + Vec3::Y * 0.02, Vec3::Y * 0.01)).is_none();
                let g = up.then(|| ground(at + Vec3::Y * 3.3, 3.3)).flatten();
                *t = g.map_or(-1.0, |g| if g.1 > 0.95 { g.0 - feet.y } else { -1.0 });
                *t > 0.0
            });
            let (least, most) =
                (tops.iter()).fold((9.0f32, 0.0f32), |(l, m), &t| (l.min(t), m.max(t)));
            if !all || most - least > 0.04 {
                continue;
            }
            let k = match most {
                0.55..=2.15 => 0,
                2.3..=3.2 => 1,
                _ => continue,
            };
            // Room for all of it, straight up, over, and there.
            let goal = (feet + into * 0.62).with_y(feet.y + most + 0.02);
            let back = feet - into * 0.06;
            let free = |a: Vec3, b: Vec3| {
                stands(a)
                    && stands(b)
                    && touch.sweep(&near, &person, a + middle, b - a).is_none()
                    && touch.sweep(&near, &person, b + middle, a - b).is_none()
            };
            let over = back.with_y(goal.y + 0.05);
            if !free(back, over) || !free(over, goal + Vec3::Y * 0.03) {
                continue;
            }
            let kind = &mut kinds[k];
            if kind.ledges >= 3000 {
                continue;
            }
            kind.ledges += 1;
            let mut w = Walker::new(base + Vec3::Y * EYES, Vec3::ZERO);
            for _ in 0..6 {
                w.go(&touch, &near, Wish::default(), DT);
            }
            let (mut began, mut last, mut rise) = (None, 0.0, None::<f32>);
            let (mut through, mut inside, mut up) = (false, false, false);
            let mut waits = 0;
            for i in 0..240 {
                let was = w;
                waits += u32::from((w.feet() - feet).with_y(0.0).length() < 0.15);
                let wish = Wish {
                    way: into,
                    run: false,
                    jump: k == 1 && waits == 2,
                    ..Default::default()
                };
                w.go(&touch, &near, wish, DT);
                let (a, b) = (was.feet(), w.feet());
                // A small ball at three heights, both ways.
                let ball = Body::ball(0.08);
                if w.climbing().is_some() || was.climbing().is_some() {
                    through |= [0.2, 0.9, 1.6].iter().any(|&h| {
                        let (a, b) = (a + Vec3::Y * h, b + Vec3::Y * h);
                        touch.sweep(&near, &ball, a, b - a).is_some()
                            || touch.sweep(&near, &ball, b, a - b).is_some()
                    });
                    inside |= touch.out_of(&near, &person, b + middle).length() > 0.02;
                    let now = w.eyes().y - was.eyes().y;
                    if let Some(before) = rise
                        && was.climbing().is_some()
                    {
                        kind.jerks.push((now - before).abs() * 1000.0);
                    }
                    rise = Some(now);
                    last = i as f32 * DT;
                    began.get_or_insert(last);
                }
                if w.climbing().is_none() && b.y - feet.y > most - 0.1 && w.stands_on().is_some() {
                    up = true;
                    break;
                }
            }
            kind.up += u32::from(up);
            kind.through += u32::from(through);
            kind.inside += u32::from(inside);
            if let Some(b) = began {
                kind.secs.push(last - b);
            }
            if (!up || through || inside) && kind.told < 12 {
                kind.told += 1;
                println!(
                    "    ledge {most:.2} m at {feet:.2}, into {into:.2}: up {up}, through {through}, \
                     inside {inside}, began {began:?}, ends at {:.2}",
                    w.feet()
                );
            }
            // Along it, slantwise.
            for s in [1.0, -1.0] {
                let mut w = Walker::new(base + Vec3::Y * EYES, Vec3::ZERO);
                let way = (into + side * s).normalize();
                for _ in 0..150 {
                    w.go(
                        &touch,
                        &near,
                        Wish {
                            way,
                            ..Default::default()
                        },
                        DT,
                    );
                    if w.climbing().is_some_and(|c| c.into.dot(into) > 0.98) {
                        kind.past += 1;
                        break;
                    }
                }
            }
        }
    }
    println!("{path}: looked at {looks} places");
    for (k, name) in kinds.iter_mut().zip(["walking against it", "with a jump"]) {
        k.secs.sort_by(f32::total_cmp);
        k.jerks.sort_by(f32::total_cmp);
        let at = |v: &[f32], p: f32| v.get((v.len() as f32 * p) as usize).copied().unwrap_or(0.0);
        println!(
            "  {name}: {} ledges, up {}, through something {}, inside {}, up while walking past {}; \
             takes {:.2} s, most {:.2}; jerk of the eyes median {:.1} mm, 99% {:.1}, most {:.1}",
            k.ledges,
            k.up,
            k.through,
            k.inside,
            k.past,
            at(&k.secs, 0.5),
            k.secs.last().copied().unwrap_or(0.0),
            at(&k.jerks, 0.5),
            at(&k.jerks, 0.99),
            k.jerks.last().copied().unwrap_or(0.0),
        );
    }
}
