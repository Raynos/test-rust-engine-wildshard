//! `tight files..`: what the ladder would cost if a group's box held only its own points, against today's box round
//! all that is finer. The floor for a cook that groups by squares. Whole pages, all directions, first flight.
use format::Page;
use probe::*;
use std::collections::HashSet;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    let zones: Vec<Z> = a.iter().map(|p| read(p)).collect();
    let mut balls: Vec<Vec<[f32; 4]>> = vec![];
    let own: Vec<Vec<[f32; 6]>> = a
        .iter()
        .zip(&zones)
        .map(|(p, z)| {
            let f = draw::read(p);
            balls.push(f.g.iter().map(|g| g.s).collect());
            let bytes = bytemuck::cast_slice::<u32, u8>(&f.words).as_chunks::<{ format::PAGE_SIZE }>().0;
            z.g.iter()
                .enumerate()
                .map(|(i, g)| {
                    let mut b = [f32::MAX, f32::MAX, f32::MAX, f32::MIN, f32::MIN, f32::MIN];
                    if g.model {
                        return g.bx;
                    }
                    for p in g.first..g.first + g.pages {
                        if f.kinds[p as usize] != format::page_kind::GEOMETRY {
                            return g.bx;
                        }
                        for k in Page::parse(&bytes[p as usize])
                            .unwrap()
                            .clusters
                            .iter()
                            .filter(|k| k.group == i as u32)
                        {
                            for j in 0..3 {
                                b[j] = b[j].min(k.center[j] - k.radius);
                                b[j + 3] = b[j + 3].max(k.center[j] + k.radius);
                            }
                        }
                    }
                    if b[0] > b[3] {
                        g.bx
                    } else {
                        std::array::from_fn(|j| if j < 3 { b[j].max(g.bx[j]) } else { b[j].min(g.bx[j]) })
                    }
                })
                .collect()
        })
        .collect();
    println!(
        "height, speed | px | on the card, MB: today, tight | new on the line, MB/s: today, tight | the same without near pages"
    );
    for (h, v) in [(60.0, 500.0), (400.0, 500.0), (30.0, 100.0)] {
        for px in [109.0f32, 27.0, 14.0, 6.8] {
            let q = 1.7 / px;
            let (step, n) = (0.25, 13);
            let mut out = [[0.0f64; 3]; 3];
            for m in 0..3 {
                let mut had: HashSet<(i32, i32, u32)> = HashSet::new();
                for s in 0..n {
                    let along = s as f64 * step * v;
                    let eye = [along * 0.7071 - 1500.0, h, 1500.0 - along * 0.7071];
                    let mut now = HashSet::new();
                    for cz in -20..=20i32 {
                        for cx in -20..=20i32 {
                            let k = kind(cx, cz, zones.len());
                            let z = &zones[k];
                            let p = [
                                (eye[0] - f64::from(cx) * 562.5) as f32,
                                eye[1] as f32,
                                (eye[2] - f64::from(cz) * 562.5) as f32,
                            ];
                            if stream::pos::box_dist(p, &z.g[z.top as usize].bx) >= z.far * q {
                                continue;
                            }
                            for (i, g) in z.g.iter().enumerate() {
                                let d = if m == 2 && !g.model {
                                    let b = balls[k][i];
                                    ((p[0] - b[0]).powi(2) + (p[1] - b[1]).powi(2) + (p[2] - b[2]).powi(2))
                                        .sqrt()
                                        - b[3]
                                } else {
                                    stream::pos::box_dist(p, if m != 1 { &g.bx } else { &own[k][i] })
                                };
                                if d >= g.error * K * q && i as u32 != z.top {
                                    continue;
                                }
                                let per = f64::from(g.wire) / f64::from(g.pages.max(1));
                                for pg in 0..g.pages {
                                    if now.insert((cx, cz, g.first + pg)) {
                                        out[m][0] += 0.016384 / n as f64;
                                        if s > 0 && !had.contains(&(cx, cz, g.first + pg)) {
                                            out[m][1] += per / 1e6;
                                        }
                                    }
                                }
                                if g.near > 0 && d < 240.0 && now.insert((cx, cz, 1 << 31 | i as u32)) {
                                    if s > 0 && !had.contains(&(cx, cz, 1 << 31 | i as u32)) {
                                        out[m][2] += f64::from(g.near) * 0.005;
                                    }
                                }
                            }
                        }
                    }
                    had = now;
                }
                let secs = (n - 1) as f64 * step;
                out[m][1] /= secs;
                out[m][2] /= secs;
            }
            println!(
                "{h:3.0} m {v:3.0} m/s | {px:5.1} | {:5.0} {:5.0} | {:5.1} {:5.1} | {:5.1} {:5.1} | with the file's balls {:.0} MB, {:.1} MB/s",
                out[0][0],
                out[1][0],
                out[0][1] + out[0][2],
                out[1][1] + out[1][2],
                out[0][1],
                out[1][1],
                out[2][0],
                out[2][1] + out[2][2]
            );
        }
    }
}
