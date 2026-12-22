//! `close files.. [--least px]`: what is loaded all round, in a world of one file, by five rules for a group's box:
//! round all that is finer (today); its own points alone; its own points, and the parents of all that is wanted too;
//! and two boxes grown by the cook (for 27 px, and for `px` or 109), so that a plain walk from the top gives the same without passing anything up.
//!
//! A grown box: wherever a finer group is wanted, all above it must be wanted. That needs no box round the finer one,
//! since the coarser one is wanted from further away: by the difference of both errors x 1,000.5 m x quality. Only what
//! sticks out by more than that is added. A box made for the lowest quality is right for every higher one.
use format::Page;
use probe::*;
use std::collections::HashSet;

type Box3 = [f32; 6];

/// The boxes of the groups' own points.
fn own(z: &Z, f: &draw::F) -> Vec<Box3> {
    let bytes = bytemuck::cast_slice::<u32, u8>(&f.words).as_chunks::<{ format::PAGE_SIZE }>().0;
    let one = |(i, g): (usize, &G)| {
        let mut b = [f32::MAX, f32::MAX, f32::MAX, f32::MIN, f32::MIN, f32::MIN];
        if g.model {
            return g.bx;
        }
        for p in g.first..g.first + g.pages {
            if f.kinds[p as usize] != format::page_kind::GEOMETRY {
                return g.bx;
            }
            for k in Page::parse(&bytes[p as usize]).unwrap().clusters.iter().filter(|k| k.group == i as u32)
            {
                for j in 0..3 {
                    b[j] = b[j].min(k.center[j] - k.radius);
                    b[j + 3] = b[j + 3].max(k.center[j] + k.radius);
                }
            }
        }
        if b[0] > b[3] {
            return g.bx;
        }
        std::array::from_fn(|j| if j < 3 { b[j].max(g.bx[j]) } else { b[j].min(g.bx[j]) })
    };
    z.g.iter().enumerate().map(one).collect()
}

/// Finer groups before those above them.
fn from_below(z: &Z) -> Vec<usize> {
    let (mut out, mut met) = (vec![], vec![false; z.g.len()]);
    let mut stack = vec![(z.top as usize, false)];
    while let Some((i, done)) = stack.pop() {
        if done {
            out.push(i);
        } else if !std::mem::replace(&mut met[i], true) {
            stack.push((i, true));
            stack.extend(z.g[i].kids.iter().map(|&k| (k as usize, false)));
        }
    }
    out
}

/// The own boxes, grown so that nothing is ever wanted without all above it, at quality `least` and more.
fn grown(z: &Z, own: &[Box3], order: &[usize], error: &[f32], least: f32) -> Vec<Box3> {
    let mut out = own.to_vec();
    for &i in order {
        let mut b = out[i];
        for &k in &z.g[i].kids {
            let room = ((error[i] - error[k as usize]) * K * least * 0.999 - 0.01).max(0.0);
            let kid = out[k as usize];
            // How far the finer box sticks out on each axis; its furthest corner may be `room` away.
            let past: [f32; 6] = std::array::from_fn(|j| {
                (if j < 3 { own[i][j] - kid[j] } else { kid[j] - own[i][j] }).max(0.0)
            });
            let far = (0..3).map(|j| past[j].max(past[j + 3]).powi(2)).sum::<f32>().sqrt();
            let part = if far > room { 1.0 - room / far } else { 0.0 };
            for j in 0..6 {
                let to = own[i][j] + if j < 3 { -past[j] * part } else { past[j] * part };
                b[j] = if j < 3 { b[j].min(to) } else { b[j].max(to) };
            }
        }
        out[i] = b;
    }
    out
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let least: f32 = a.iter().position(|x| x == "--least").map_or(109.0, |i| a[i + 1].parse().unwrap());
    println!(
        "height, speed | px | on the card, MB: today, own, own + parents, grown for 27 px, for {least} px | new on the line, MB/s: the same | groups looked at a picture: all of them, walk with today's box, walk with boxes for {least} px | above something wanted, but not wanted: own, 27, {least}"
    );
    for path in a.iter().filter(|x| x.ends_with(".wshard")) {
        let z = read(path);
        let own = own(&z, &draw::read(path));
        let order = from_below(&z);
        // Nothing may be less wrong than what is finer.
        let mut error: Vec<f32> = z.g.iter().map(|g| g.error).collect();
        for &i in &order {
            error[i] = z.g[i].kids.iter().map(|&k| error[k as usize]).fold(error[i], f32::max);
        }
        let today: Vec<Box3> = z.g.iter().map(|g| g.bx).collect();
        let (g27, other) =
            (grown(&z, &own, &order, &error, 1.7 / 27.0), grown(&z, &own, &order, &error, 1.7 / least));
        println!("{}", path.rsplit('/').next().unwrap());
        for (h, v) in [(60.0, 500.0), (400.0, 500.0)] {
            for px in [109.0f32, 27.0, 6.8, 1.7] {
                let q = 1.7 / px;
                let (step, n) = (0.25, 5);
                let (mut out, mut looked, mut alone) = ([[0.0f64; 2]; 5], [0u64; 3], [0u64; 5]);
                for (m, boxes) in [&today, &own, &own, &g27, &other].into_iter().enumerate() {
                    let mut had: HashSet<(i32, i32, u32)> = HashSet::new();
                    for s in 0..n {
                        let along = s as f64 * step * v;
                        let eye = [along * 0.7071 - 1500.0, h, 1500.0 - along * 0.7071];
                        let mut now = HashSet::new();
                        for (cx, cz) in (-20..=20i32).flat_map(|z| (-20..=20i32).map(move |x| (x, z))) {
                            let p = [
                                (eye[0] - f64::from(cx) * 562.5) as f32,
                                eye[1] as f32,
                                (eye[2] - f64::from(cz) * 562.5) as f32,
                            ];
                            if stream::pos::box_dist(p, &today[z.top as usize]) >= z.far * q {
                                continue;
                            }
                            let mut want = vec![false; z.g.len()];
                            for &i in &order {
                                want[i] = i as u32 == z.top
                                    || stream::pos::box_dist(p, &boxes[i]) < error[i] * K * q
                                    || m == 2 && z.g[i].kids.iter().any(|&k| want[k as usize]);
                            }
                            looked[0] += if m == 2 { z.g.len() as u64 } else { 0 };
                            for (i, g) in z.g.iter().enumerate() {
                                // A walk from the top looks at what is wanted and at what hangs right below it.
                                if want[i] && (m == 0 || m == 4) {
                                    looked[if m == 0 { 1 } else { 2 }] +=
                                        1 + g.kids.iter().filter(|&&k| !want[k as usize]).count() as u64;
                                }
                                if !want[i] {
                                    alone[m] += u64::from(g.kids.iter().any(|&k| want[k as usize]));
                                    continue;
                                }
                                out[m][0] += f64::from(g.pages) * 0.016384 / n as f64;
                                now.insert((cx, cz, i as u32));
                                if s > 0 && !had.contains(&(cx, cz, i as u32)) {
                                    out[m][1] += f64::from(g.wire) / 1e6;
                                }
                            }
                        }
                        had = now;
                    }
                    out[m][1] /= (n - 1) as f64 * step;
                }
                let row = |k: usize| {
                    out.iter()
                        .map(|o| format!("{:5.*}", 1 - k.min(1) + k, o[k]))
                        .collect::<Vec<_>>()
                        .join(" ")
                };
                println!(
                    "{h:3.0} m {v:3.0} m/s | {px:5.1} | {} | {} | {} {} {} | {} {} {}",
                    row(0),
                    row(1),
                    looked[0] / n as u64,
                    looked[1] / n as u64,
                    looked[2] / n as u64,
                    alone[1],
                    alone[3],
                    alone[4]
                );
            }
        }
    }
}
