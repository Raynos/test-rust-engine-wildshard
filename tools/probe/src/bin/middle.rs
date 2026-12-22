//! `middle files..`: a middle version of each zone, loaded whole in all directions: how wrong is it for how many bytes?
use probe::draw::*;
use probe::{K, read};
fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    let mut w = World::new(&a);
    println!(
        "A WHOLE ZONE with everything more wrong than E metres: KB on the line, KB on the card, by E = 16 11 8 5.7 4 2.8 2 1.4 1 0.7 0.5"
    );
    let steps: Vec<f32> = (0..11).map(|k| 16.0 * 0.5f32.powf(k as f32 * 0.5)).collect();
    let (mut line_all, mut card_all) = (vec![0.0f64; steps.len()], vec![0.0f64; steps.len()]);
    for (i, p) in a.iter().enumerate() {
        let z = read(p);
        let cell = w.cells.iter().position(|c| c.2 == i).unwrap();
        let mut row = String::new();
        let mut fit = [0.0f32; 3];
        for (k, &e) in steps.iter().enumerate() {
            let (mut card, mut line) = (0.0, 0.0);
            for (n, g) in z.g.iter().enumerate() {
                if g.error > e || n as u32 == z.top {
                    let s = w.size((cell, n as u32));
                    card += s.0 / 1e3;
                    line += s.1 / 1e3;
                }
            }
            line_all[k] += line / a.len() as f64;
            card_all[k] += card / a.len() as f64;
            for (f, most) in fit.iter_mut().zip([64.0, 256.0, 1024.0]) {
                if line <= most {
                    *f = e;
                }
            }
            row += &format!(" {line:.0}/{card:.0}");
        }
        println!("{} |{row} | fits 64, 256, 1024 KB: {fit:?} m", p.rsplit('/').next().unwrap());
    }
    println!(
        "mean | {} ",
        (0..steps.len())
            .map(|k| format!("{:.0}/{:.0}", line_all[k], card_all[k]))
            .collect::<Vec<_>>()
            .join(" ")
    );
    // How wrong that looks: the depth of each pixel, in views standing in a zone of the kind asked for.
    println!(
        "\nPIXELS WRONG with only the middle version there: metres E -> px at the median pixel, at the worst tenth, share of the picture over 14 px"
    );
    let mut s = 99u32;
    let mut r = || {
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        (s >> 8) as f32 / 16_777_216.0
    };
    for name in ["village", "cratefall", "brasscap"] {
        let Some(kind) = a.iter().position(|p| p.contains(name)) else { continue };
        for h in [2.0f32, 30.0, 100.0] {
            let mut depth: Vec<f32> = vec![];
            for _ in 0..4 {
                let c = *w
                    .cells
                    .iter()
                    .filter(|c| c.2 == kind && c.0.abs() < 20 && c.1.abs() < 20)
                    .nth((r() * 40.0) as usize)
                    .unwrap();
                let at = [
                    c.0 as f32 * 562.5 + (r() - 0.5) * 300.0,
                    w.files[kind].ground + h,
                    c.1 as f32 * 562.5 + (r() - 0.5) * 300.0,
                ];
                w.draw(Cam { at, yaw: r() * 6.283, pitch: if h > 20.0 { -0.15 } else { 0.0 } }, 1.0);
                for v in w.buf.iter().step_by(37) {
                    let v = v.load(std::sync::atomic::Ordering::Relaxed);
                    if v != 0 {
                        depth.push(1.0 / f32::from_bits((v >> 35 << 2) as u32));
                    }
                }
            }
            depth.sort_by(f32::total_cmp);
            let n = depth.len();
            let wrong = |e: f32, d: f32| 1.7 * e * K / d.max(0.5);
            let mut row = String::new();
            for e in [5.7f32, 2.8, 1.4, 0.7, 0.35] {
                let over = depth.iter().filter(|&&d| wrong(e, d) > 14.0).count();
                row += &format!(
                    " | {e}: {:.0} {:.0} {:.0}%",
                    wrong(e, depth[n / 2]),
                    wrong(e, depth[n / 10]),
                    over as f32 / n as f32 * 100.0
                );
            }
            println!(
                "{name} {h:3.0} m, depth of the median pixel {:.0} m, nearest tenth {:.0} m{row}",
                depth[n / 2],
                depth[n / 10]
            );
        }
    }
    // The step's own cost in a turn: what is seen beyond it.
    println!(
        "\nTURN AND WALL with the middle version of all zones within 2 cells there: MB on the card for it; what the new view still lacks, MB, to 1.7 px"
    );
    let near = |at: V, n: i32, c: &(i32, i32, usize)| {
        ((at[0] / 562.5).round() as i32 - c.0).abs() <= n && ((at[2] / 562.5).round() as i32 - c.1).abs() <= n
    };
    for e in [5.7f32, 2.8, 1.4] {
        for (x, z, h) in [(40.0f32, 25.0f32, 2.0f32), (1700.0, -1100.0, 30.0)] {
            let at = [
                x,
                w.files[w.cells[((z / 562.5).round() as i32 + 40) as usize * 81
                    + ((x / 562.5).round() as i32 + 40) as usize]
                    .2]
                    .ground
                    + h,
                z,
            ];
            let (mut card, mut line) = (0.0, 0.0);
            for (i, c) in w.cells.iter().enumerate() {
                if near(at, 2, c) {
                    for (n, g) in w.files[c.2].g.iter().enumerate() {
                        if g.e > e {
                            let s = w.size((i, n as u32));
                            card += s.0;
                            line += s.1;
                        }
                    }
                }
            }
            w.mid = 0.0;
            w.draw(Cam { at, yaw: 0.3, pitch: 0.0 }, 1.0);
            let old = w.groups();
            w.draw(Cam { at, yaw: 3.44, pitch: 0.0 }, 1.0);
            let new = w.groups();
            let lacks: f64 = new
                .keys()
                .filter(|g| !old.contains_key(g) && w.files[w.cells[g.0].2].g[g.1 as usize].e <= e)
                .map(|&g| w.size(g).0)
                .sum();
            println!(
                "E {e} m, {h} m up: 5 x 5 zones {:.1} MB on the card, {:.1} MB on the line | still lacking {:.1} MB",
                card / 1e6,
                line / 1e6,
                lacks / 1e6
            );
        }
    }
}
type V = [f32; 3];
