//! Identical independent moves, with page lookup in both timed loops.
#![allow(clippy::needless_update, reason = "only one of the two has more fields")]
use format::solid::{SLOT, Solid};
use glam::Vec3;
use std::{hint::black_box, time::Instant};

fn median(mut f: impl FnMut()) -> f64 {
    f();
    let mut samples = [0.; 21];
    for time in &mut samples {
        let start = Instant::now();
        f();
        *time = start.elapsed().as_secs_f64() * 1000.;
    }
    samples.sort_by(f64::total_cmp);
    samples[10]
}
fn main() {
    // Which zones' files: `cargo run --example compare -- one.wshard two.wshard`.
    for name in std::env::args().skip(1) {
        let bytes = std::fs::read(&name).unwrap();
        let shard = format::Shard::parse(&bytes).unwrap();
        let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).unwrap();
        macro_rules! load {
            ($p:ident) => {{
                use $p::{Ask, Body, Near, Touch};
                let mut pool = Touch::new();
                let near = [Near::default()];
                let mut asks = [Ask::Tables { zone: 0 }; 6];
                let mut page = [0; SLOT];
                loop {
                    let n = pool.plan(&near, Vec3::ZERO, Vec3::ZERO, &mut asks);
                    if n == 0 {
                        break;
                    }
                    for ask in &asks[..n] {
                        match *ask {
                            Ask::Tables { zone } => pool.put_tables(zone, shard.solid),
                            Ask::Page { zone, page: p } => {
                                let e = &solid.pages[p as usize];
                                solid
                                    .unpack(
                                        p as usize,
                                        &shard.solid_pages[e.offset as usize..]
                                            [..e.stored as usize],
                                        &mut page,
                                    )
                                    .unwrap();
                                pool.put_page(zone, p, Some(&page));
                            }
                        }
                    }
                    assert_eq!(pool.stats().short, 0);
                }
                (pool, near, Body::capsule(0.3, 1.8))
            }};
        }
        let (old, a, cap) = load!(touch);
        let (new, b, body) = load!(physics);
        assert_eq!(old.stats().pages, new.stats().pages);
        let mut seed = 5u32;
        let mut random = || {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            (seed >> 8) as f32 / 16777216.
        };
        let mut moves = vec![];
        for _ in 0..10000 {
            let top = Vec3::new(random() * 200. - 100., 300., random() * 200. - 100.);
            let down = -Vec3::Y * 600.;
            let Some(h) = old.sweep(&a, &cap, top, down) else {
                continue;
            };
            let from = top + down * h.part + Vec3::Y * 0.035;
            let angle = random() * std::f32::consts::TAU;
            let speed = if moves.len() % 2 == 0 { 6. } else { 40. };
            let way = Vec3::new(angle.cos() * speed, -3., angle.sin() * speed) / 60.;
            if !new.ready(&b, from, 2., 1.) {
                continue;
            }
            moves.push((from, way));
            if moves.len() == 1000 {
                break;
            }
        }
        assert_eq!(moves.len(), 1000);
        let left = |&(p, d): &(Vec3, Vec3)| old.sweep(&a, &cap, p, d).map(|h| h.part);
        let right = |&(p, d): &(Vec3, Vec3)| new.sweep(&b, &body, p, d).map(|h| h.part);
        let run = |f: &dyn Fn(&(Vec3, Vec3)) -> Option<f32>| {
            median(|| {
                for m in &moves {
                    black_box(f(m));
                }
            })
        };
        let mut errors = vec![];
        let mut hits = 0;
        let mut discord = 0;
        for m in &moves {
            let (x, y) = (left(m), right(m));
            hits += x.is_some() as u32;
            discord += (x.is_some() != y.is_some()) as u32;
            errors.push((x.unwrap_or(1.) - y.unwrap_or(1.)).abs() * m.1.length());
        }
        errors.sort_by(f32::total_cmp);
        println!(
            "{name} {} pages, {hits} hits, {discord} different hit flags, travel error p99 {:.5} max {:.5} m, >1cm {}, touch {:.3} parry {:.3} ms",
            old.stats().pages,
            errors[989],
            errors[999],
            errors.iter().filter(|e| **e > 0.01).count(),
            run(&left),
            run(&right)
        );
        // From the same stance, with the same input for two 120 Hz ticks.
        // First acquire the ground, then exercise the walking controller.
        macro_rules! step {
            ($backend:ident,$pool:ident,$zone:ident) => {
                |&(p, d): &(Vec3, Vec3)| {
                    let run = d.length() > 0.2;
                    let way = d.with_y(0.).normalize();
                    let eyes = p + Vec3::Y * ($backend::EYES - 0.9 - 0.033);
                    let mut w = $backend::Walker::new(eyes, way * if run { 10. } else { 5. });
                    w.go(
                        &$pool,
                        &$zone,
                        $backend::Wish {
                            way,
                            run,
                            jump: false,
                            ..Default::default()
                        },
                        1. / 60.,
                    );
                    assert_eq!(w.counts.held, 0);
                    (w.feet(), w.stands_on().is_some())
                }
            };
        }
        let left = step!(touch, old, a);
        let right = step!(physics, new, b);
        let mut error = Vec::new();
        let mut ground = 0;
        for m in &moves {
            let (x, y) = (left(m), right(m));
            error.push(x.0.distance(y.0));
            ground += usize::from(x.1 != y.1);
        }
        error.sort_by(f32::total_cmp);
        let old_ms = median(|| {
            for m in &moves {
                black_box(left(m));
            }
        });
        let new_ms = median(|| {
            for m in &moves {
                black_box(right(m));
            }
        });
        println!(
            "walk touch {old_ms:.3} rapier {new_ms:.3} ms, p99 {:.5} max {:.5} m, >2cm {}, ground disagreements {ground}",
            error[989],
            error[999],
            error.iter().filter(|d| **d > 0.02).count()
        );
    }
}
