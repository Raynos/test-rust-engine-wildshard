//! `grown <file.wshard>`: small models from 6 to 60 m, each step against the finest shape, from five sides, in pixels: what is
//! drawn where the source draws nothing within two pixels, what is gone the same way, and what has another colour (over 40
//! of 255) than anything of the source within two pixels. Model 0, the zone's own shape, isn't looked at, nor is a model from nearer
//! than twice its size. One line for each model and distance where a coarser step is drawn.
use cook::levels::{Level, read_ends};
use glam::Vec3;
use rayon::prelude::*;

const AT: [f32; 8] = [6.0, 8.0, 11.0, 15.0, 21.0, 30.0, 42.0, 60.0];
/// Samples to a pixel's side, and how many of them two pixels are.
const SUB: f32 = 2.0;
const ROUND: usize = 4;

struct Picture {
    w: usize,
    h: usize,
    deep: Vec<f32>,
    color: Vec<[u8; 3]>,
}
type Tri = ([Vec3; 3], [[u8; 4]; 3]);

fn draw(tris: &[Tri], right: Vec3, up: Vec3, lo: [f32; 2], w: usize, h: usize, sample: f32) -> Picture {
    let to = right.cross(up);
    let mut p = Picture { w, h, deep: vec![f32::MIN; w * h], color: vec![[0; 3]; w * h] };
    for (at, col) in tris {
        let q = at.map(|v| [(v.dot(right) - lo[0]) / sample + ROUND as f32, (v.dot(up) - lo[1]) / sample + ROUND as f32, v.dot(to)]);
        let area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
        if area.abs() < 1e-6 {
            continue;
        }
        let span = |k: usize, n: usize| {
            let (a, b) = q.iter().fold((f32::MAX, f32::MIN), |r, v| (r.0.min(v[k]), r.1.max(v[k])));
            (a.floor().max(0.0) as usize, (b.ceil().max(0.0) as usize).min(n - 1))
        };
        let ((x0, x1), (y0, y1)) = (span(0, w), span(1, h));
        for y in y0..=y1 {
            for x in x0..=x1 {
                let c = [x as f32 + 0.5, y as f32 + 0.5];
                let part = |a: usize, b: usize| ((q[b][0] - q[a][0]) * (c[1] - q[a][1]) - (c[0] - q[a][0]) * (q[b][1] - q[a][1])) / area;
                let k = [part(1, 2), part(2, 0), part(0, 1)];
                if k.iter().any(|v| *v < 0.0) {
                    continue;
                }
                let z = k[0] * q[0][2] + k[1] * q[1][2] + k[2] * q[2][2];
                if z > p.deep[y * w + x] {
                    p.deep[y * w + x] = z;
                    p.color[y * w + x] = [0, 1, 2].map(|i| (0..3).map(|v| k[v] * f32::from(col[v][i])).sum::<f32>() as u8);
                }
            }
        }
    }
    p
}

/// Samples of `a` with nothing of `b` round them, and those whose colour nothing of `b` there has.
fn apart(a: &Picture, b: &Picture) -> [usize; 2] {
    let mut out = [0; 2];
    for y in 0..a.h {
        for x in 0..a.w {
            if a.deep[y * a.w + x] == f32::MIN {
                continue;
            }
            let mine = a.color[y * a.w + x];
            let (mut any, mut like) = (false, false);
            'round: for v in y.saturating_sub(ROUND)..(y + ROUND + 1).min(a.h) {
                for u in x.saturating_sub(ROUND)..(x + ROUND + 1).min(a.w) {
                    if b.deep[v * b.w + u] != f32::MIN {
                        any = true;
                        if b.color[v * b.w + u].iter().zip(mine).all(|(p, q)| p.abs_diff(q) <= 40) {
                            like = true;
                            break 'round;
                        }
                    }
                }
            }
            out[0] += usize::from(!any);
            out[1] += usize::from(any && !like);
        }
    }
    out
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = std::env::args().nth(1).ok_or("a file")?;
    let file = std::fs::read(path)?;
    let (all, copies, ends) = read_ends(&file)?;
    let names: Vec<u32> = format::Shard::parse(&file)?.tables.models.iter().map(|m| m.name).collect();
    let mut models: std::collections::BTreeMap<u32, Vec<Level>> = Default::default();
    for c in all.into_iter().filter(|c| c.model != 0) {
        models.entry(c.model).or_default().push(c);
    }
    let sides = [(Vec3::X, Vec3::Y), (Vec3::Z, Vec3::Y), (Vec3::new(1.0, 0.0, 1.0), Vec3::Y), (Vec3::X, Vec3::new(0.0, 1.0, -1.0)), (Vec3::Z, Vec3::new(0.0, 1.0, 1.0))].map(|(a, b)| (a.normalize(), b.normalize()));
    let list: Vec<(&u32, &Vec<Level>)> = models.iter().collect();
    let lines: Vec<Vec<String>> = list
        .par_iter()
        .map(|&(m, v)| {
            let take = |on: &dyn Fn(&Level) -> bool| -> Vec<Tri> { v.iter().filter(|c| on(c)).flat_map(|c| c.tris.iter().copied().zip(c.colors.iter().copied())).collect() };
            let whole = take(&|c| c.from <= 0.0);
            let (lo, hi) = whole.iter().flat_map(|t| t.0).fold((Vec3::MAX, Vec3::MIN), |r, p| (r.0.min(p), r.1.max(p)));
            let size = (hi - lo).length();
            let end = ends.get(m).copied().unwrap_or(0.0);
            let mut out = vec![];
            for d in AT.into_iter().filter(|&d| d < end && size * 2.0 <= d) {
                if v.iter().all(|c| c.from <= 0.0 || c.from > d) && v.iter().all(|c| c.from > 0.0 || c.to > d) {
                    continue;
                }
                let now = take(&|c| c.from <= d && d < c.to);
                let sample = d / 1700.9 / SUB;
                let mut worst = [0usize; 3];
                let mut seen = [0usize; 2];
                for (right, up) in sides {
                    let of = |p: Vec3| [p.dot(right), p.dot(up)];
                    let (a, b) = whole.iter().chain(&now).flat_map(|t| t.0).map(of).fold(([f32::MAX; 2], [f32::MIN; 2]), |r, p| ([r.0[0].min(p[0]), r.0[1].min(p[1])], [r.1[0].max(p[0]), r.1[1].max(p[1])]));
                    let [w, h] = [0, 1].map(|k| ((b[k] - a[k]) / sample).ceil() as usize + 2 * ROUND + 1);
                    let (first, then) = (draw(&whole, right, up, a, w, h, sample), draw(&now, right, up, a, w, h, sample));
                    let ([extra, other], [gone, _]) = (apart(&then, &first), apart(&first, &then));
                    let count = |p: &Picture| p.deep.iter().filter(|v| **v != f32::MIN).count();
                    if extra + other + gone > worst.iter().sum() {
                        (worst, seen) = ([extra, gone, other], [count(&first), count(&then)]);
                    }
                }
                let px = |n: usize| n as f32 / (SUB * SUB);
                out.push(format!("{m} {} x{} size {size:.2} at {d}: whole {:.0} now {:.0} extra {:.1} gone {:.1} other {:.1} tris {} {}", names[*m as usize], copies.get(m).copied().unwrap_or(0), px(seen[0]), px(seen[1]), px(worst[0]), px(worst[1]), px(worst[2]), whole.len(), now.len()));
            }
            out
        })
        .collect();
    lines.into_iter().flatten().for_each(|l| println!("{l}"));
    Ok(())
}
