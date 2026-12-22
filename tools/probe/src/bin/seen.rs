//! `seen files.. [--q x] [--fly]`: draws full detail (or `x` of it) of 6,561 different zones in software, and counts
//! the pages and clusters that win a pixel. `--fly` flies for 3 s and counts what is seen for the first time.
use probe::draw::*;
use std::collections::{HashMap, HashSet};
use std::sync::atomic::Ordering::Relaxed;

/// Numbers of all clusters that win a pixel, leaves and glass included.
fn seen(w: &World) -> HashSet<u64> {
    let mut all: HashSet<u64> =
        w.buf.iter().map(|v| v.load(Relaxed) & ((1 << 35) - 1)).filter(|&id| id != 0).collect();
    for (page, bits) in w.soft.iter().enumerate() {
        let mut bits = bits.load(Relaxed);
        while bits != 0 {
            all.insert((page as u64) << 8 | u64::from(bits.trailing_zeros()));
            bits &= bits - 1;
        }
    }
    all
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let q: f32 = a.iter().position(|x| x == "--q").map_or(1.0, |i| a[i + 1].parse().unwrap());
    let mut w = World::new(&a.iter().filter(|x| x.ends_with(".wshard")).cloned().collect::<Vec<_>>());
    let bytes = |w: &World, id: u64| {
        let (cell, page) = w.place(id);
        f64::from(w.files[w.cells[cell].2].sizes[page][((id & 255) as usize).min(63)])
    };
    let ground = |w: &World, x: i32, z: i32| w.files[w.cells[((z + 40) * 81 + x + 40) as usize].2].ground;
    let mb = |pages: usize| pages as f64 * 0.016384;
    if a.iter().any(|x| x == "--fly") {
        for (h, v, pitch) in [
            (5.0, 100.0, 0.0f32),
            (30.0, 100.0, -0.1),
            (60.0, 500.0, -0.15),
            (400.0, 500.0, -0.3),
            (1667.0, 500.0, -0.45),
            (6000.0, 1800.0, -0.6),
        ] {
            let high = ground(&w, -2, 2).max(3.0) + h;
            let (mut met, mut last, mut first) =
                (HashMap::<(usize, u32), f64>::new(), HashMap::<u64, f32>::new(), (0.0, 0));
            for n in 0..13 {
                let (t, along) = (n as f32 * 0.25, std::f32::consts::FRAC_1_SQRT_2 * v * n as f32 * 0.25);
                w.draw(
                    Cam {
                        at: [-1125.0 + 40.0 + along, high, 1125.0 + 25.0 - along],
                        yaw: -std::f32::consts::FRAC_PI_4,
                        pitch,
                    },
                    q,
                );
                let now = seen(&w);
                for &id in &now {
                    last.insert(id, t);
                    let g = w.group(id);
                    met.entry(g).or_insert_with(|| w.size(g).1);
                }
                let line = met.values().sum::<f64>() / 1e6;
                if n == 0 {
                    first = (line, met.len());
                }
                if n < 12 {
                    continue;
                }
                last.retain(|_, l| t - *l <= 1.0);
                let sum = |ids: &mut dyn Iterator<Item = u64>| ids.map(|id| bytes(&w, id)).sum::<f64>() / 1e6;
                println!(
                    "{h:5.0} m {v:5.0} m/s | seen now {:6} clusters, {:5.1} MB | in the last second {:6}, {:5.1} MB | first seen a second: {:4.0} groups, {:5.1} MB on the line | first view {:5.1} MB on the line, {} groups",
                    now.len(),
                    sum(&mut now.iter().copied()),
                    last.len(),
                    sum(&mut last.keys().copied()),
                    (met.len() - first.1) as f64 / 3.0,
                    (line - first.0) / 3.0,
                    first.0,
                    first.1
                );
            }
        }
        return;
    }
    w.keep = true;
    println!(
        "height, yaw | pages in the cut and in view | pages seen | clusters in view | seen | MB of the clusters seen"
    );
    for (h, yaw, x, z, pitch) in [
        (2.0, 0.3, 0, 0, 0.0f32),
        (2.0, 2.4, 3, -2, 0.0),
        (2.0, 4.0, -4, 5, 0.0),
        (30.0, 0.8, 0, 0, -0.1),
        (30.0, 3.9, 6, 3, -0.1),
        (100.0, 0.8, 1, 1, -0.2),
        (100.0, 5.0, -7, 2, -0.2),
        (400.0, 0.8, 0, 0, -0.3),
        (1667.0, 0.8, 0, 0, -0.45),
        (6000.0, 0.8, 0, 0, -0.6),
    ] {
        w.draw(
            Cam { at: [x as f32 * 562.5 + 40.0, ground(&w, x, z) + h, z as f32 * 562.5 + 25.0], yaw, pitch },
            q,
        );
        let cut: HashSet<u64> = w.list.lock().unwrap().iter().map(|c| c.0).collect();
        let now = seen(&w);
        let pages = |s: &HashSet<u64>| s.iter().map(|id| id >> 8).collect::<HashSet<_>>().len();
        let (p, s) = (pages(&cut), pages(&now));
        println!(
            "{h:5.0} {yaw:.1} | {p:6} {:5.0} MB | {s:6} {:5.0} MB ({:.0}%) | {:7} | {:7} ({:.0}%) | {:5.1}",
            mb(p),
            mb(s),
            100.0 * s as f64 / p as f64,
            cut.len(),
            now.len(),
            100.0 * now.len() as f64 / cut.len() as f64,
            now.iter().map(|&id| bytes(&w, id)).sum::<f64>() / 1e6
        );
    }
}
