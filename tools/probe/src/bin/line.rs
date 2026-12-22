//! `line files..`: megabytes a second that a flight sees for the first time, by how wrong things may be.
//! Every group counts with its own bytes only. Nothing was on disk before.
use probe::draw::*;
use std::collections::HashMap;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    let w = World::new(&a);
    println!(
        "height speed | px wrong | opening view: groups, MB line, MB card | first seen a second: groups, MB line, MB card | seen now, MB card | seen within 1 s, MB card"
    );
    for (h, v, p) in
        [(5.0f32, 100.0f32, 0.0f32), (60.0, 500.0, -0.15), (400.0, 500.0, -0.3), (1667.0, 500.0, -0.45)]
    {
        for q in [1.0f32, 0.5, 0.25, 0.125, 0.0625] {
            let mut first = HashMap::<(usize, u32), f32>::new();
            let (mut open, mut new) = ((0, 0.0, 0.0), (0, 0.0, 0.0));
            let mut last = HashMap::<(usize, u32), f32>::new();
            let mut now_card = 0.0;
            const N: usize = 9;
            for n in 0..N {
                let t = n as f32 * 0.25;
                let d = 0.7071 * v * t;
                let at = [-1085.0 + d, 5.0 + h, 1150.0 - d];
                w.draw(Cam { at, yaw: -std::f32::consts::FRAC_PI_4, pitch: p }, q);
                let see = w.groups();
                now_card = 0.0;
                for &g in see.keys() {
                    let s = w.size(g);
                    now_card += s.0;
                    last.insert(g, t);
                    if first.insert(g, t).is_none() {
                        let to = if n == 0 { &mut open } else { &mut new };
                        *to = (to.0 + 1, to.1 + s.1, to.2 + s.0);
                    }
                }
            }
            let secs = (N - 1) as f64 * 0.25;
            let end = (N - 1) as f32 * 0.25;
            let recent: f64 = last.iter().filter(|(_, t)| end - **t <= 1.0).map(|(g, _)| w.size(*g).0).sum();
            println!(
                "{h:5.0} {v:4.0} | {:5.1} | {:5} {:6.2} {:6.1} | {:5.0} {:6.2} {:6.1} | {:6.1} | {:6.1}",
                1.7 / q,
                open.0,
                open.1 / 1e6,
                open.2 / 1e6,
                f64::from(new.0) / secs,
                new.1 / 1e6 / secs,
                new.2 / 1e6 / secs,
                now_card / 1e6,
                recent / 1e6
            );
        }
    }
}
