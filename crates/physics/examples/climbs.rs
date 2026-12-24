//! Finds stairs and steep paths in a cooked zone by itself, and walks up and down each:
//! `cargo run --release -p physics --example climbs -- zone.wshard [seconds of looking]`
//!
//! A way is 4 m long and as wide as a person. Stairs have at least three risers of 8 to 50 cm
//! with level treads between; a steep path climbs 35 to 48 degrees without any riser. It counts
//! ways that didn't get to the end, steps in the air on the way down, and the hardest jerk of
//! the eyes: how far one picture's rise is from the one before, in millimetres.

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

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let secs: u64 = args.next().map_or(60, |n| n.parse().expect("seconds"));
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
    const PARTS: usize = 80;
    const LONG: f32 = 4.0;
    #[derive(Default)]
    struct Kind {
        ways: u32,
        up: u32,
        down: u32,
        air: u32,
        pictures: u32,
        jerks: Vec<f32>,
        told: u32,
    }
    let mut kinds = [Kind::default(), Kind::default()];
    let mut rng = Rng(9);
    let (top, low) = (solid.pages.iter()).fold((f32::MIN, f32::MAX), |(t, l), p| {
        (t.max(p.max[1]), l.min(p.min[1]))
    });
    let until = Instant::now() + Duration::from_secs(secs);
    let mut looks = 0u32;
    let say = std::env::var_os("SAY").is_some();
    while Instant::now() < until {
        let half = CELL * 0.5 - 20.0;
        let mut r = || rng.next() * 2.0 - 1.0;
        let place = Vec3::new(r() * half, 0.0, r() * half);
        fetch(&mut touch, place, Vec3::ZERO, true);
        for _ in 0..2000 {
            looks += 1;
            let start = place + Vec3::new(r() * 12.0, 0.0, r() * 12.0);
            let from =
                start + Vec3::Y * (low + (top + 2.0 - low) * (1.0 - (r() * 0.5 + 0.5).powi(3)));
            // The height and the slope of what is below a place.
            let ground = |at: Vec3, far: f32| {
                let hit = touch.sweep(&near, &Body::ball(0.02), at, Vec3::Y * -far)?;
                Some((at.y - far * hit.part - 0.02, hit.normal.y))
            };
            let Some((y, _)) = ground(from, from.y - low + 1.0) else {
                continue;
            };
            let base = from.with_y(y);
            let turn = r() * std::f32::consts::PI;
            let way = Vec3::new(turn.cos(), 0.0, turn.sin());
            let side = Vec3::new(-way.z, 0.0, way.x);
            let near_end = ground(base + way * 1.2 + Vec3::Y * 2.0, 3.0);
            if !near_end.is_some_and(|(h, _)| (0.2..1.4).contains(&(h - y))) {
                continue;
            }
            // Heights along the way, in the middle and at both of the person's sides.
            let mut lines = [[(0.0f32, 0.0f32); PARTS + 1]; 3];
            let whole = [0.0f32, -0.35, 0.35]
                .iter()
                .zip(&mut lines)
                .all(|(aside, line)| {
                    let mut h = y;
                    line.iter_mut().enumerate().all(|(i, l)| {
                        let at = base + way * (i as f32 * LONG / PARTS as f32) + side * *aside;
                        let Some(g) = ground(at.with_y(h + 0.6), 1.2) else {
                            return false;
                        };
                        (*l, h) = (g, g.0);
                        true
                    })
                });
            let flat = (0..=PARTS).all(|i| {
                lines[1..]
                    .iter()
                    .all(|l| (l[i].0 - lines[0][i].0).abs() < 0.3)
            });
            // Room to walk there upright.
            let person = Body::capsule(0.3, physics::TALL);
            let line = lines[0];
            let clear = (0..=PARTS).step_by(8).all(|i| {
                let at = base + way * (i as f32 * LONG / PARTS as f32);
                !touch
                    .sweep(
                        &near,
                        &person,
                        at.with_y(line[i].0 + 0.5 + 0.9),
                        Vec3::Y * 0.1,
                    )
                    .is_some()
            });
            if !whole || !flat || !clear {
                continue;
            }
            let rises: Vec<f32> = line.windows(2).map(|w| w[1].0 - w[0].0).collect();
            // From one level tread, 15 cm or longer, to the next in at most 15 cm.
            let (mut risers, mut level, mut before) = (0, 0, None::<(usize, f32)>);
            for (i, rise) in rises.iter().enumerate() {
                level = if rise.abs() < 0.015 && line[i].1 > 0.95 {
                    level + 1
                } else {
                    0
                };
                if level >= 3 {
                    if let Some((at, h)) = before
                        && (3..=6).contains(&(i - at))
                        && (0.08..0.5).contains(&(line[i].0 - h))
                    {
                        risers += 1;
                    }
                    before = Some((i, line[i].0));
                }
            }
            let climb = line[PARTS].0 - line[0].0;
            let worst = rises.iter().fold(0.0f32, |m, r| m.max(r.abs()));
            let degrees = (climb / LONG).atan().to_degrees();
            let steepest = line.iter().fold(1.0f32, |m, l| m.min(l.1));
            let kind = if risers >= 3 && worst < 0.48 {
                0
            } else if (35.0..48.0).contains(&degrees) && worst < 0.075 && steepest > 0.66 {
                1
            } else {
                continue;
            };
            let k = &mut kinds[kind];
            if k.ways >= 300 {
                continue;
            }
            k.ways += 1;
            let run = k.ways % 2 == 0;
            let end = (base + way * LONG).with_y(line[PARTS].0);
            // Keeps to the line as somebody does who looks where they go.
            let mut go = |from: Vec3, to: Vec3, down: bool| {
                let mut w = Walker::new(from + Vec3::Y * (EYES + 0.01), Vec3::ZERO);
                w.unstick(&touch, &near);
                for _ in 0..12 {
                    w.go(&touch, &near, Wish::default(), DT);
                }
                let (mut eyes, mut rise) = (w.eyes(), None::<f32>);
                for i in 0..240 {
                    let left = (to - w.feet()).with_y(0.0);
                    if left.length() < 0.25 {
                        return (w.feet().y - to.y).abs() < 0.6;
                    }
                    w.go(
                        &touch,
                        &near,
                        Wish {
                            way: left.normalize(),
                            run,
                            jump: false,
                            ..Default::default()
                        },
                        DT,
                    );
                    let now = w.eyes().y - eyes.y;
                    eyes = w.eyes();
                    // Not while it sets off.
                    if let Some(before) = rise.filter(|_| i > 20) {
                        if (now - before).abs() > 0.06 && say {
                            println!(
                                "    jerk {before:.3} {now:.3} at {} going to {to}, {:?}",
                                w.feet(),
                                w.stands_on()
                            );
                        }
                        k.jerks.push((now - before).abs() * 1000.0);
                    }
                    rise = Some(now);
                    k.pictures += u32::from(down);
                    k.air += u32::from(down && w.stands_on().is_none());
                }
                if say {
                    println!(
                        "    ended at {} going to {to}, {:?}",
                        w.feet(),
                        w.stands_on()
                    );
                }
                false
            };
            let up = go(base, end, false);
            let down = go(end, base, true);
            k.up += u32::from(up);
            k.down += u32::from(down);
            if !(up && down) && k.told < 6 {
                k.told += 1;
                println!(
                    "    {} not walked at {:.2} {:.2} {:.2}, way {:.2} {:.2}, climbs {climb:.2}, \
                     riser {worst:.2}, run {run}, up {up}, down {down}",
                    ["stairs", "steep path"][kind],
                    base.x,
                    base.y,
                    base.z,
                    way.x,
                    way.z,
                );
                if say {
                    for l in lines {
                        let v: Vec<_> = l
                            .iter()
                            .map(|l| format!("{:.0}", (l.0 - y) * 100.0))
                            .collect();
                        println!("      {}", v.join(" "));
                    }
                    let mut w = Walker::new(base + Vec3::Y * (EYES + 0.01), Vec3::ZERO);
                    for _ in 0..90 {
                        w.go(
                            &touch,
                            &near,
                            Wish {
                                way,
                                run,
                                jump: false,
                                ..Default::default()
                            },
                            DT,
                        );
                    }
                    let f = w.feet() - base;
                    println!(
                        "      stops {:.2} along, {:.2} up, on {:?}",
                        f.dot(way),
                        f.y,
                        w.stands_on()
                    );
                    let ahead = touch.sweep(&near, &person, w.feet() + Vec3::Y * 0.95, way * 0.3);
                    println!("      {ahead:?}");
                }
            }
        }
    }
    println!("  looked at {looks} places");
    for (k, name) in kinds.iter_mut().zip(["stairs", "steep paths"]) {
        k.jerks.sort_by(f32::total_cmp);
        let at = |p: f32| {
            k.jerks
                .get((k.jerks.len() as f32 * p) as usize)
                .copied()
                .unwrap_or(0.0)
        };
        println!(
            "  {name}: {} ways, up {}, down {}; in the air {:.1}% of the way down; jerk of the \
             eyes median {:.1} mm, 99% {:.1}, most {:.1}",
            k.ways,
            k.up,
            k.down,
            100.0 * k.air as f32 / k.pictures.max(1) as f32,
            at(0.5),
            at(0.99),
            k.jerks.last().copied().unwrap_or(0.0),
        );
    }
}
