//! `need files.. [--q x]`: pages, tiles and bytes that a straight flight touches, all round and in view.
use probe::*;
use std::collections::HashSet;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let q: f32 = a.iter().position(|x| x == "--q").map_or(1.0, |i| a[i + 1].parse().unwrap());
    let zones: Vec<Z> = a.iter().filter(|x| x.ends_with(".wshard")).map(|p| read(p)).collect();
    println!(
        "{} files, {} pages, {} groups; q {q}",
        zones.len(),
        zones.iter().map(|z| z.pages).sum::<u32>(),
        zones.iter().map(|z| z.g.len()).sum::<usize>()
    );
    let mut w = Walker::new(&zones);
    let mb = |n: f64| n * 16384.0 / 1e6;
    let extras = [0.0f32, 15.0, 30.0];
    println!(
        "height speed |  all round: pages MB  wireMB tiles |  in view: pages MB wireMB tiles | +15deg pages | +30deg pages || new a second, all: pages wireMB tiles | in view: pages wireMB tiles | +15: pages wireMB"
    );
    for (h, v, pitch) in [
        (30.0, 100.0, -0.1f32),
        (60.0, 500.0, -0.15),
        (150.0, 500.0, -0.25),
        (400.0, 500.0, -0.3),
        (1667.0, 500.0, -0.45),
        (4000.0, 1200.0, -0.6),
        (12000.0, 2000.0, -0.8),
    ] {
        let step = 0.25;
        let n = 25;
        // sets by view: all, view, +15, +30
        let mut had: [HashSet<(u32, u32)>; 4] = Default::default();
        let mut had_t: [HashSet<(u32, u32)>; 4] = Default::default();
        let mut most = [[0.0f64; 3]; 4];
        let mut new = [[0.0f64; 3]; 4];
        for s in 0..n {
            let along = s as f64 * step * v;
            let yaw = -std::f32::consts::FRAC_PI_4; // north-east
            let eye = [along * 0.7071 - 1500.0, h, 1500.0 - along * 0.7071];
            let views = extras.map(|e| View::new(yaw, pitch, 3456.0 / 2234.0, e));
            let mut now: [HashSet<(u32, u32)>; 4] = Default::default();
            let mut now_t: [HashSet<(u32, u32)>; 4] = Default::default();
            let mut sum = [[0.0f64; 3]; 4];
            let mut fresh = [[0.0f64; 3]; 4];
            w.wanted(&zones, eye, 40, q, |cell, k, i, d, p| {
                let z = &zones[k];
                let g = &z.g[i as usize];
                let inn = [true, views[0].sees(p, &g.bx), views[1].sees(p, &g.bx), views[2].sees(p, &g.bx)];
                for m in 0..4 {
                    if !inn[m] {
                        continue;
                    }
                    let per = f64::from(g.wire) / f64::from(g.pages.max(1));
                    for pg in 0..g.pages {
                        if now[m].insert((cell, g.first + pg)) {
                            sum[m][0] += 1.0;
                            sum[m][1] += per;
                            if !had[m].contains(&(cell, g.first + pg)) {
                                fresh[m][0] += 1.0;
                                fresh[m][1] += per;
                            }
                        }
                    }
                    if g.near > 0 && d < 240.0 {
                        let key = (cell, 1 << 31 | i);
                        if now[m].insert(key) {
                            let nn = f64::from(g.near);
                            sum[m][0] += nn;
                            sum[m][1] += nn * 5000.0;
                            if !had[m].contains(&key) {
                                fresh[m][0] += nn;
                                fresh[m][1] += nn * 5000.0;
                            }
                        }
                    }
                    for &(b, reach, c) in &g.tex {
                        if d < reach * q && now_t[m].insert((cell, b)) {
                            sum[m][2] += f64::from(c);
                            if !had_t[m].contains(&(cell, b)) {
                                fresh[m][2] += f64::from(c);
                            }
                        }
                    }
                }
            });
            for m in 0..4 {
                for j in 0..3 {
                    most[m][j] = most[m][j].max(sum[m][j]);
                    if s > 0 {
                        new[m][j] += fresh[m][j];
                    }
                }
            }
            had = now;
            had_t = now_t;
        }
        let secs = (n - 1) as f64 * step;
        println!(
            "{h:6.0} {v:5.0} | {:6.0} {:5.0} {:5.0} {:6.0} | {:6.0} {:5.0} {:5.0} {:6.0} | {:6.0} | {:6.0} || {:6.0} {:5.1} {:6.0} | {:6.0} {:5.1} {:6.0} | {:6.0} {:5.1}",
            most[0][0],
            mb(most[0][0]),
            most[0][1] / 1e6,
            most[0][2],
            most[1][0],
            mb(most[1][0]),
            most[1][1] / 1e6,
            most[1][2],
            most[2][0],
            most[3][0],
            new[0][0] / secs,
            new[0][1] / secs / 1e6,
            new[0][2] / secs,
            new[1][0] / secs,
            new[1][1] / secs / 1e6,
            new[1][2] / secs,
            new[2][0] / secs,
            new[2][1] / secs / 1e6
        );
    }
}
