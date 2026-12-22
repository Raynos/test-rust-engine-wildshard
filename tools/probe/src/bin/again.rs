//! `again files..`: in a calm flight, how long is a group out of sight before it is seen again?
//! Counted with every pixel, and with 1 pixel in 256 that moves from frame to frame.
use probe::draw::*;
use std::collections::HashMap;
use std::sync::atomic::Ordering::Relaxed;

fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    let mut w = World::new(&a);
    const STEP: f32 = 1.0 / 15.0;
    const LONG: [f32; 6] = [0.1, 0.25, 0.5, 1.0, 2.0, 9.0];
    println!(
        "height speed | asked | MB seen in all | MB seen again after more than one step, by the time out of sight: up to 0.1, 0.25, 0.5, 1, 2 s, more | MB held if kept for 0, 0.25, 0.5, 1, 2 s"
    );
    for (h, v, start) in
        [(2.0f32, 10.0f32, [40.0f32, 25.0f32]), (2.0, 100.0, [40.0, 25.0]), (30.0, 100.0, [1700.0, -1100.0])]
    {
        for sampled in [false, true] {
            let ground = {
                let cell = ((start[1] / 562.5).round() as i32 + 40) as usize * 81
                    + ((start[0] / 562.5).round() as i32 + 40) as usize;
                w.files[w.cells[cell].2].ground
            };
            let (mut last, mut gaps) = (HashMap::<(usize, u32), f32>::new(), [0.0f64; 6]);
            let keep = [0.0f32, 0.25, 0.5, 1.0, 2.0];
            let mut held = [0.0f64; 5];
            const N: usize = 45;
            for n in 0..N {
                let t = n as f32 * STEP;
                // A flight that weaves a little, and looks where it goes.
                let yaw = 0.35 * (t * 1.3).sin();
                let at = [start[0] + 0.15 * v * (t * 1.3).sin(), ground + h, start[1] - v * t];
                let dot = ((n * 7 + 3) % 16, (n * 11 + 5) % 16);
                w.only = if sampled { vec![dot] } else { vec![] };
                w.draw(Cam { at, yaw, pitch: if h > 10.0 { -0.1 } else { 0.0 } }, 1.0);
                let mut now = std::collections::HashSet::new();
                for (i, p) in w.buf.iter().enumerate() {
                    if sampled && (i % W % 16, i / W % 16) != dot {
                        continue;
                    }
                    let id = p.load(Relaxed) & ((1 << 35) - 1);
                    if id != 0 {
                        now.insert(id);
                    }
                }
                for (p, m) in w.soft.iter().enumerate() {
                    let mut m = m.load(Relaxed);
                    while m != 0 {
                        let k = m.trailing_zeros();
                        m &= m - 1;
                        now.insert((p as u64) << 8 | u64::from(k));
                    }
                }
                let groups: std::collections::HashSet<_> = now.into_iter().map(|id| w.group(id)).collect();
                for g in groups {
                    if let Some(before) = last.insert(g, t) {
                        let gap = t - before;
                        if gap > 1.5 * STEP {
                            let k = LONG.iter().position(|&l| gap <= l + 1e-3).unwrap_or(5);
                            gaps[k] += w.size(g).0 / 1e6;
                        }
                    }
                }
                if t >= 2.0 {
                    for (k, s) in keep.iter().enumerate() {
                        held[k] += last
                            .iter()
                            .filter(|(_, l)| t - **l <= s + 1e-3)
                            .map(|(g, _)| w.size(*g).0)
                            .sum::<f64>()
                            / 1e6
                            / (N - 30) as f64;
                    }
                }
            }
            let all: f64 = last.keys().map(|&g| w.size(g).0).sum::<f64>() / 1e6;
            println!(
                "{h:3.0} m {v:4.0} | {} | {all:6.1} | {} | {}",
                if sampled { "1 in 256" } else { "all     " },
                gaps.map(|g| format!("{g:.1}")).join(" "),
                held.map(|g| format!("{g:.1}")).join(" ")
            );
        }
    }
}
