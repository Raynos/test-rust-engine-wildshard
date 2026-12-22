//! `score files..`: is one number a group, "how often is it seen where it's wanted", good enough to order the line?
//! Learned from views anywhere in the world, tried on others.
use probe::draw::*;
use probe::{View, Walker, read};
use std::collections::HashMap;
fn main() {
    let arg: Vec<String> = std::env::args().skip(1).collect();
    let a: Vec<String> = arg.iter().filter(|x| x.ends_with(".wshard")).cloned().collect();
    let learn: usize = arg.iter().position(|x| x == "--learn").map_or(160, |i| arg[i + 1].parse().unwrap());
    let z: Vec<_> = a.iter().map(|p| read(p)).collect();
    let w = World::new(&a);
    let mut walk = Walker::new(&z);
    // Per file and group, near and far within its reach: wanted in view, seen.
    let mut n: Vec<Vec<[[u32; 2]; 2]>> = z.iter().map(|z| vec![[[0; 2]; 2]; z.g.len()]).collect();
    let mut s = 12345u32;
    let mut r = || {
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        (s >> 8) as f32 / 16_777_216.0
    };
    let bin = |z: &probe::Z, g: u32, d: f32| usize::from(d > z.g[g as usize].error * probe::K * 0.5);
    let mut place = |heights: &[f32]| {
        let (x, zz) = ((r() - 0.5) * 9000.0, (r() - 0.5) * 9000.0);
        let h = heights[(r() * heights.len() as f32) as usize];
        let ground = w.files[w.cells
            [((zz / 562.5).round() as i32 + 40) as usize * 81 + ((x / 562.5).round() as i32 + 40) as usize]
            .2]
            .ground;
        Cam { at: [x, ground + h, zz], yaw: r() * 6.283, pitch: if h < 10.0 { 0.0 } else { -0.15 } }
    };
    let from = std::time::Instant::now();
    for _ in 0..learn {
        let c = place(&[2.0, 5.0, 15.0, 30.0, 60.0, 100.0, 200.0]);
        w.draw(c, 1.0);
        let see = w.groups();
        let v = View::new(c.yaw, c.pitch, 1.547, 0.0);
        walk.wanted(&z, c.at.map(f64::from), 40, 1.0, |cell, k, g, d, p| {
            if v.sees(p, &z[k].g[g as usize].bx) {
                let e = &mut n[k][g as usize][bin(&z[k], g, d)];
                e[0] += 1;
                e[1] += u32::from(see.contains_key(&(cell as usize, g)));
            }
        });
    }
    println!("learned from {learn} views in {:.0} s", from.elapsed().as_secs_f32());
    println!(
        "height | wanted in view, MB on the line | share of the picture's pixels at full detail after 2, 5, 10, 20, 40, 80 MB, in today's order | with the score | if one knew"
    );
    let mut sum = [[0.0f64; 6]; 6];
    let tries = 14;
    for _ in 0..tries {
        let c = place(&[2.0, 15.0, 60.0, 60.0, 100.0]);
        // What the ladder alone hides: the furthest depth in each square of 16 pixels, at 14 and at 27 px.
        let mut wins = vec![];
        let far: Vec<Vec<f32>> = [0.125f32, 0.0625]
            .iter()
            .map(|&q| {
                w.draw(c, q);
                let mut t = vec![f32::MAX; TW * TH];
                for (i, v) in w.buf.iter().enumerate() {
                    let d = f32::from_bits((v.load(std::sync::atomic::Ordering::Relaxed) >> 35 << 2) as u32);
                    let k = i / W / 16 * TW + i % W / 16;
                    t[k] = t[k].min(d);
                }
                wins.push(w.groups());
                t
            })
            .collect();
        w.draw(c, 1.0);
        let see: HashMap<_, _> = w.groups();
        let v = View::new(c.yaw, c.pitch, 1.547, 0.0);
        let all: f64 = see.values().map(|&p| f64::from(p)).sum();
        let mut list = vec![];
        walk.wanted(&z, c.at.map(f64::from), 40, 1.0, |cell, k, g, d, p| {
            let q = &z[k].g[g as usize];
            if v.sees(p, &q.bx) {
                let e = n[k][g as usize][bin(&z[k], g, d)];
                let wrong = q.error * probe::K / d.max(1.0);
                let px = see.get(&(cell as usize, g)).copied().unwrap_or(0);
                let rate = (e[1] as f32 + 0.2) / (e[0] as f32 + 1.0);
                let free = |t: &[f32]| shows(&c, p, &q.bx, t);
                list.push((wrong, rate, f64::from(q.wire), f64::from(px), free(&far[0]), free(&far[1])));
            }
        });
        let mb: f64 = list.iter().map(|x| x.2).sum::<f64>() / 1e6;
        let mut row = String::new();
        for m in 0..6 {
            let hid = |b: bool| if b { 1.0f32 } else { 0.001 };
            let key = |x: &(f32, f32, f64, f64, bool, bool)| match m {
                0 => x.0,
                1 => x.0.min(8.0) * x.1,
                2 => (x.3 / x.2) as f32,
                3 => x.0 * hid(x.4),
                4 => x.0.min(8.0) * x.1 * hid(x.4),
                _ => x.0.min(8.0) * x.1 * hid(x.5),
            };
            list.sort_by(|a, b| key(b).total_cmp(&key(a)));
            let (mut b, mut p, mut at) = (0.0, 0.0, 0);
            let steps = [2.0, 5.0, 10.0, 20.0, 40.0, 80.0];
            let mut out = [1.0f64; 6];
            for x in &list {
                while at < 6 && b + x.2 > steps[at] * 1e6 {
                    out[at] = p / all;
                    at += 1;
                }
                b += x.2;
                p += x.3;
            }
            row += " |";
            for k in 0..6 {
                row += &format!(" {:3.0}%", out[k] * 100.0);
                sum[m][k] += out[k] / f64::from(tries);
            }
        }
        let open = |f: &dyn Fn(&(f32, f32, f64, f64, bool, bool)) -> bool| {
            (
                list.iter().filter(|x| f(x)).map(|x| x.2).sum::<f64>() / 1e6,
                list.iter().filter(|x| f(x)).map(|x| x.3).sum::<f64>() / all * 100.0,
            )
        };
        let (a14, a27) = (open(&|x| x.4), open(&|x| x.5));
        println!(
            "{:5.0} | {mb:5.0} MB; not hidden by the ladder at 14 px {:.0} MB with {:.1}% of the pixels, at 27 px {:.0} MB with {:.1}%{row}",
            c.at[1], a14.0, a14.1, a27.0, a27.1
        );
    }
    println!("mean");
    for m in sum {
        println!("{}", m.map(|x| format!("{:3.0}%", x * 100.0)).join(" "));
    }
}

const TW: usize = W / 16;
const TH: usize = H / 16 + 1;
/// Whether anything of the box may be in front of what is drawn.
fn shows(c: &Cam, p: [f32; 3], b: &[f32; 6], t: &[f32]) -> bool {
    let (sy, cy, sp, cp) = (c.yaw.sin(), c.yaw.cos(), c.pitch.sin(), c.pitch.cos());
    let f = [-sy * cp, sp, -cy * cp];
    let r = [cy, 0.0, -sy];
    let u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    let tan = [0.577_350_26 * W as f32 / H as f32, 0.577_350_26];
    let (mut lo, mut hi, mut near) = ([f32::MAX; 2], [f32::MIN; 2], f32::MAX);
    for k in 0..8 {
        let v = [0, 1, 2].map(|i| b[if k >> i & 1 == 1 { i + 3 } else { i }] - p[i]);
        let dot = |a: [f32; 3]| a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
        let z = dot(f);
        if z < 0.1 {
            return true;
        }
        near = near.min(z);
        let s = [(dot(r) / tan[0] / z * 0.5 + 0.5) * W as f32, (0.5 - dot(u) / tan[1] / z * 0.5) * H as f32];
        for i in 0..2 {
            lo[i] = lo[i].min(s[i]);
            hi[i] = hi[i].max(s[i]);
        }
    }
    if hi[0] < 0.0 || hi[1] < 0.0 || lo[0] >= W as f32 || lo[1] >= H as f32 {
        return false;
    }
    let (x0, x1) = ((lo[0].max(0.0) as usize) / 16, (hi[0].min(W as f32 - 1.0) as usize) / 16);
    let (y0, y1) = ((lo[1].max(0.0) as usize) / 16, (hi[1].min(H as f32 - 1.0) as usize) / 16);
    (y0..=y1).any(|y| (x0..=x1).any(|x| 1.0 / near >= t[y * TW + x]))
}
