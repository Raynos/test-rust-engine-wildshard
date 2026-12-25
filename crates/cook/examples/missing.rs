//! `missing <file.wshard>`: every model from 35 m to 3 km, each step against the finest shape, from five sides: how long the longest
//! stretch is, in pixels, that the source draws and the step lacks, with nothing of the step within two pixels: an outline may lie 1.7 beside its place. Model 0 isn't looked at, nor
//! is a model from nearer than twice its size. One line for each model: where its steps begin, and the stretch at each distance.
use cook::levels::{Level, read_ends};
use glam::Vec3;
use rayon::prelude::*;

const AT: [f32; 14] = [35.0, 49.0, 70.0, 99.0, 140.0, 198.0, 218.0, 280.0, 340.0, 396.0, 560.0, 792.0, 1120.0, 1584.0];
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

/// The longest stretch of `a` with nothing of `b` round it, in samples, and how many samples it has.
fn lacks(a: &Picture, b: &Picture) -> (usize, usize) {
    let mut gone = vec![false; a.w * a.h];
    for y in 0..a.h {
        for x in 0..a.w {
            let near = || (y.saturating_sub(ROUND)..(y + ROUND + 1).min(a.h)).any(|v| (x.saturating_sub(ROUND)..(x + ROUND + 1).min(a.w)).any(|u| b.deep[v * b.w + u] != f32::MIN));
            gone[y * a.w + x] = a.deep[y * a.w + x] != f32::MIN && !near();
        }
    }
    let mut most = (0, 0);
    for i in 0..gone.len() {
        if !std::mem::take(&mut gone[i]) {
            continue;
        }
        let (mut todo, mut lo, mut hi, mut n) = (vec![i], [usize::MAX; 2], [0; 2], 0);
        while let Some(k) = todo.pop() {
            let (x, y) = (k % a.w, k / a.w);
            n += 1;
            (lo, hi) = ([lo[0].min(x), lo[1].min(y)], [hi[0].max(x), hi[1].max(y)]);
            for v in y.saturating_sub(1)..(y + 2).min(a.h) {
                for u in x.saturating_sub(1)..(x + 2).min(a.w) {
                    if std::mem::take(&mut gone[v * a.w + u]) {
                        todo.push(v * a.w + u);
                    }
                }
            }
        }
        most = most.max(((hi[0] - lo[0]).max(hi[1] - lo[1]) + 1, n));
    }
    most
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
            let mut starts: Vec<f32> = v.iter().map(|c| c.from).filter(|f| *f > 0.0 && *f < end).collect();
            starts.sort_by(f32::total_cmp);
            starts.dedup_by(|a, b| (*a - *b).abs() < 1.0);
            let mut out = vec![];
            for d in AT.into_iter().filter(|&d| d < end && size * 2.0 <= d) {
                if v.iter().all(|c| c.from <= 0.0 || c.from > d) && v.iter().all(|c| c.from > 0.0 || c.to > d) {
                    continue;
                }
                let now = take(&|c| c.from <= d && d < c.to);
                let sample = d / 1700.9 / SUB;
                let mut worst = (0, 0);
                for (right, up) in sides {
                    let of = |p: Vec3| [p.dot(right), p.dot(up)];
                    let (a, b) = whole.iter().chain(&now).flat_map(|t| t.0).map(of).fold(([f32::MAX; 2], [f32::MIN; 2]), |r, p| ([r.0[0].min(p[0]), r.0[1].min(p[1])], [r.1[0].max(p[0]), r.1[1].max(p[1])]));
                    let [w, h] = [0, 1].map(|k| ((b[k] - a[k]) / sample).ceil() as usize + 2 * ROUND + 1);
                    worst = worst.max(lacks(&draw(&whole, right, up, a, w, h, sample), &draw(&now, right, up, a, w, h, sample)));
                }
                out.push(format!("{d:.0}:{:.1}:{:.1}:{}", worst.0 as f32 / SUB, worst.1 as f32 / SUB / worst.0.max(1) as f32, now.len()));
            }
            let list = |l: &[f32]| l.iter().map(|v| format!("{v:.0}")).collect::<Vec<_>>().join(",");
            vec![format!("{m} {} x{} size {size:.2} end {end:.0} of {} starts [{}] {}", names[*m as usize], copies.get(m).copied().unwrap_or(0), whole.len(), list(&starts), out.join(" "))]
        })
        .collect();
    lines.into_iter().flatten().for_each(|l| println!("{l}"));
    Ok(())
}
