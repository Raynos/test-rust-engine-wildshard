//! `coarse files..`: what a flight's ladder is made of. New MB a second on the line (whole pages),
//! all directions, by the error without the group, and which part is near pages, copies or models.
use probe::*;
use std::collections::{HashMap, HashSet};
fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    let zones: Vec<Z> = a.iter().map(|p| read(p)).collect();
    let mut w = Walker::new(&zones);
    const BANDS: [f32; 9] = [1.0, 2.0, 4.0, 8.0, 16.0, 32.0, 64.0, 1000.0, f32::INFINITY];
    for (h, v) in [(60.0, 500.0), (400.0, 500.0)] {
        for px in [109.0f32, 27.0] {
            let q = 1.7 / px;
            let (step, n) = (0.25, 25);
            let mut had: HashSet<(u32, u32)> = HashSet::new();
            let mut had_near = had.clone();
            let mut by = [[0.0f64; 4]; 9];
            let mut near = 0.0;
            let mut zone = HashMap::<usize, f64>::new();
            let mut top = 0.0;
            let mut big = [0.0f64; 4];
            for s in 0..n {
                let along = s as f64 * step * v;
                let eye = [along * 0.7071 - 1500.0, h, 1500.0 - along * 0.7071];
                let (mut now, mut now_near) = (HashSet::new(), HashSet::new());
                w.wanted(&zones, eye, 40, q, |cell, k, i, d, _| {
                    let g = &zones[k].g[i as usize];
                    let per = f64::from(g.wire) / f64::from(g.pages.max(1));
                    let band = BANDS.iter().position(|&b| g.error <= b).unwrap_or(8);
                    for pg in 0..g.pages {
                        if now.insert((cell, g.first + pg)) && s > 0 && !had.contains(&(cell, g.first + pg)) {
                            by[band][usize::from(g.model)] += per;
                            *zone.entry(k).or_default() += per;
                            if i == zones[k].top {
                                top += per;
                            }
                            let r = (g.bx[3] - g.bx[0]).max(g.bx[5] - g.bx[2]);
                            big[[50.0, 150.0, 400.0].iter().position(|&x| r < x).unwrap_or(3)] += per;
                        }
                    }
                    if g.near > 0
                        && d < 240.0
                        && now_near.insert((cell, i))
                        && s > 0
                        && !had_near.contains(&(cell, i))
                    {
                        near += f64::from(g.near) * 5000.0;
                    }
                });
                had = now;
                had_near = now_near;
            }
            let secs = (n - 1) as f64 * step * 1e6;
            println!("{h} m, {v} m/s, {px} px: near pages {:.1} MB/s; roots {:.1}", near / secs, top / secs);
            println!(
                "   error without it up to: {}",
                BANDS
                    .iter()
                    .zip(&by)
                    .map(|(b, m)| format!("{b}: {:.2}+{:.2}", m[0] / secs, m[1] / secs))
                    .collect::<Vec<_>>()
                    .join("  ")
            );
            println!(
                "   width of box <50, <150, <400, more: {:?}",
                big.map(|b| (b / secs * 100.0).round() / 100.0)
            );
            println!(
                "   by file: {}",
                (0..zones.len())
                    .map(|k| format!(
                        "{} {:.2}",
                        a[k].rsplit('/').next().unwrap().trim_end_matches(".wshard"),
                        zone.get(&k).unwrap_or(&0.0) / secs
                    ))
                    .collect::<Vec<_>>()
                    .join(", ")
            );
        }
    }
}
