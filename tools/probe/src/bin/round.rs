//! `round files..`: what is seen all round (not hidden behind anything), and how alike that is for places close together.
use probe::draw::*;
use std::collections::HashSet;
type Set = HashSet<(usize, u32)>;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    let w = World::new(&a);
    // How full pages are.
    let (mut geo, mut used, mut copies, mut other) = (0u32, 0f64, 0u32, 0u32);
    for f in &w.files {
        for (k, s) in f.kinds.iter().zip(&f.sizes) {
            let b: f64 = s.iter().map(|&b| f64::from(b)).sum();
            if *k == format::page_kind::GEOMETRY as u8 {
                geo += 1;
                used += b + 64.0;
            } else if *k == format::page_kind::INSTANCES as u8 {
                copies += 1;
            } else {
                other += 1;
            }
        }
    }
    println!(
        "pages: {geo} of shapes, {:.0}% full; {copies} of copies; {other} near pages",
        used / f64::from(geo) / 163.84
    );
    let ground = |x: f32, z: f32| {
        w.files[w.cells
            [((z / 562.5).round() as i32 + 40) as usize * 81 + ((x / 562.5).round() as i32 + 40) as usize]
            .2]
            .ground
    };
    let round = |at: [f32; 3], q: f32| -> Set {
        let mut s = Set::new();
        for k in 0..5 {
            w.draw(Cam { at, yaw: k as f32 * 1.2566, pitch: if at[1] > 200.0 { -0.35 } else { 0.0 } }, q);
            s.extend(w.groups().into_keys());
        }
        s
    };
    let mb = |s: &Set| s.iter().map(|&g| w.size(g).0).sum::<f64>() / 1e6;
    let spots = [(40.0f32, 25.0f32), (1700.0, -1100.0), (-2240.0, 2820.0)];
    println!("SEEN ALL ROUND, MB on the card, groups | height, px wrong");
    for h in [2.0f32, 30.0, 400.0] {
        for q in [1.0f32 / 16.0, 0.125, 0.25, 0.5, 1.0] {
            let mut row = String::new();
            for &(x, z) in &spots {
                let s = round([x, ground(x, z) + h, z], q);
                row += &format!(" {:.1} ({})", mb(&s), s.len());
            }
            println!("{h:4.0} m {:4.1} px |{row}", 1.7 / q);
        }
    }
    // A table made by the cook: the groups seen from anywhere in a block, against one place in it.
    println!(
        "A BLOCK'S LIST: from its middle and 8 corners, all round; groups of its own zone, and of others | in the middle alone | groups wanted in the own zone | bits if packed ideally"
    );
    for (side, h) in [(16.0f32, 3.0f32), (32.0, 3.0), (32.0, 20.0)] {
        for &(x, z) in &spots[..2] {
            let base = ground(x, z) + h;
            let mid = round([x, base, z], 1.0);
            let mut all = mid.clone();
            for k in 0..8 {
                let s = |b: i32| if k >> b & 1 == 1 { 0.5f32 } else { -0.5 };
                all.extend(round(
                    [
                        x + s(0) * side,
                        (base + s(1) * side.min(2.0 * h)).max(ground(x, z) + 1.0),
                        z + s(2) * side,
                    ],
                    1.0,
                ));
            }
            let cell =
                ((z / 562.5).round() as i32 + 40) as usize * 81 + ((x / 562.5).round() as i32 + 40) as usize;
            let own = all.iter().filter(|g| g.0 == cell).count();
            let n = w.files[w.cells[cell].2].g.len() as f64;
            let p = own as f64 / n;
            println!(
                "{side:3.0} m, {h:3.0} m up, zone {}: {own} own + {} others, {:.1} MB | {} own + {} others, {:.1} MB | {n:.0} groups in the file | {:.0} bytes",
                w.cells[cell].2,
                all.len() - own,
                mb(&all),
                mid.iter().filter(|g| g.0 == cell).count(),
                mid.iter().filter(|g| g.0 != cell).count(),
                mb(&mid),
                -(p * p.log2() + (1.0 - p) * (1.0 - p).log2()) * n / 8.0
            );
        }
    }
}
