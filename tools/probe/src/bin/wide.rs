//! `wide files..`: how wide the boxes of the middle steps are, against the room their own points take.
use format::Page;
use probe::*;
fn main() {
    println!(
        "zone | error without it | groups | MB on the line | of it: box over 400 m | own points over 400 m | mean box, own points, cluster (m) | share with one parent group"
    );
    for path in std::env::args().skip(1).filter(|x| x.ends_with(".wshard")) {
        let z = read(&path);
        let f = draw::read(&path);
        let bytes = bytemuck::cast_slice::<u32, u8>(&f.words).as_chunks::<{ format::PAGE_SIZE }>().0;
        let mut parents = vec![0u32; z.g.len()];
        for g in &z.g {
            for &k in &g.kids {
                parents[k as usize] += 1;
            }
        }
        for (lo, hi) in [(0.25f32, 0.5f32), (0.5, 1.0), (1.0, 2.0), (2.0, 4.0), (4.0, 8.0)] {
            let (mut n, mut mb, mut wide, mut own_wide, mut w, mut o, mut c, mut cn, mut one) =
                (0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0, 0);
            for (i, g) in z.g.iter().enumerate() {
                if !(g.error > lo && g.error <= hi) || g.model {
                    continue;
                }
                let bw = (g.bx[3] - g.bx[0]).max(g.bx[5] - g.bx[2]);
                let (mut a, mut b) = ([f32::MAX; 2], [f32::MIN; 2]);
                for p in g.first..g.first + g.pages {
                    if f.kinds[p as usize] != format::page_kind::GEOMETRY {
                        continue;
                    }
                    let page = Page::parse(&bytes[p as usize]).unwrap();
                    for k in page.clusters.iter().filter(|k| k.group == i as u32) {
                        let grid = 2f32.powi(-i32::from(k.grid_log2));
                        let (mut ka, mut kb) = ([f32::MAX; 2], [f32::MIN; 2]);
                        for q in &page.points[usize::from(k.first_point)..][..usize::from(k.point_count)] {
                            let q = q.pos();
                            for (j, m) in [0, 2].into_iter().enumerate() {
                                let v = k.origin[m] + q[m] as f32 * grid;
                                ka[j] = ka[j].min(v);
                                kb[j] = kb[j].max(v);
                            }
                        }
                        for j in 0..2 {
                            a[j] = a[j].min(ka[j]);
                            b[j] = b[j].max(kb[j]);
                        }
                        c += (kb[0] - ka[0]).max(kb[1] - ka[1]);
                        cn += 1;
                    }
                }
                let ow = (b[0] - a[0]).max(b[1] - a[1]).max(0.0);
                n += 1;
                mb += f64::from(g.wire);
                w += bw;
                o += ow;
                one += u32::from(parents[i] <= 1);
                if bw > 400.0 {
                    wide += f64::from(g.wire);
                }
                if ow > 400.0 {
                    own_wide += f64::from(g.wire);
                }
            }
            if n > 0 {
                println!(
                    "{:12} | {lo:4} to {hi:4} | {n:4} | {:5.2} | {:3.0}% | {:3.0}% | {:4.0} {:4.0} {:4.0} | {:3.0}%",
                    path.rsplit('/').next().unwrap().trim_end_matches(".wshard"),
                    mb / 1e6,
                    100.0 * wide / mb.max(1.0),
                    100.0 * own_wide / mb.max(1.0),
                    w / n as f32,
                    o / n as f32,
                    c / cn.max(1) as f32,
                    100.0 * f64::from(one) / n as f64
                );
            }
        }
    }
}
