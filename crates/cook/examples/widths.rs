//! `widths <file.wshard> <metres>..`: the triangles a zone's own shape shows from so far, by how many pixels wide the pieces are
//! that they belong to (1,964 rows at 60 degrees). A piece is what hangs together in what is drawn; its width is the second
//! of its three sizes. Also what would be left if pieces under half a pixel went, and those under one were a box at most.
use glam::{DVec3, Vec3};
use std::collections::HashMap;
fn root(up: &mut [usize], mut a: usize) -> usize {
    while up[a] != a {
        up[a] = up[up[a]];
        a = up[a];
    }
    a
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (levels, copies) = cook::levels::read(&std::fs::read(&args[0])?)?;
    const STEPS: [f64; 7] = [0.1, 0.25, 0.5, 1.0, 2.0, 4.0, f64::MAX];
    for d in args[1..].iter().filter_map(|d| d.parse::<f32>().ok()) {
        let pixel = d as f64 / 1700.9;
        let mut by: HashMap<u32, Vec<[Vec3; 3]>> = HashMap::new();
        for l in levels.iter().filter(|l| l.from <= d && d < l.to && l.model == 0) {
            by.entry(l.model).or_default().extend(&l.tris);
        }
        let (mut tris, mut pieces, mut left, mut all) = ([0usize; 7], [0usize; 7], [0usize; 2], 0usize);
        for (m, t) in &by {
            let n = if *m == 0 { 1 } else { copies.get(m).copied().unwrap_or(0) as usize };
            let mut ids: HashMap<[u32; 3], usize> = HashMap::new();
            let (mut up, mut at): (Vec<usize>, Vec<DVec3>) = (vec![], vec![]);
            let corners: Vec<[usize; 3]> = t
                .iter()
                .map(|t| {
                    t.map(|p| {
                        *ids.entry(p.to_array().map(f32::to_bits)).or_insert_with(|| {
                            up.push(up.len());
                            at.push(p.as_dvec3());
                            up.len() - 1
                        })
                    })
                })
                .collect();
            for c in &corners {
                let a = root(&mut up, c[0]);
                for &v in &c[1..] {
                    let b = root(&mut up, v);
                    up[b] = a;
                }
            }
            let mut parts: HashMap<usize, (usize, Vec<DVec3>)> = HashMap::new();
            for c in &corners {
                parts.entry(root(&mut up, c[0])).or_default().0 += 1;
            }
            for (p, v) in at.iter().enumerate() {
                let r = root(&mut up, p);
                parts.entry(r).or_default().1.push(*v);
            }
            for (k, points) in parts.values() {
                let w = cook::levels::sizes(points).1 / pixel;
                let i = STEPS.iter().position(|s| w < *s).unwrap_or(6);
                tris[i] += k * n;
                pieces[i] += n;
                all += k * n;
                left[0] += if w < 0.5 { 0 } else if w < 1.0 { (*k).min(12) * n } else { k * n };
                left[1] += if w < 0.5 { 0 } else { k * n };
            }
        }
        // The least height of each triangle: what is welded to something large counts by itself then.
        let mut low = [0usize; 7];
        for t in by.values().flatten().map(|t| t.map(|p| p.as_dvec3())) {
            let long = (t[1] - t[0]).length().max((t[2] - t[1]).length()).max((t[0] - t[2]).length());
            let high = (t[1] - t[0]).cross(t[2] - t[0]).length() / long.max(1e-9) / pixel;
            low[STEPS.iter().position(|s| high < *s).unwrap_or(6)] += 1;
        }
        println!("{d} m, by the least height of each triangle: {low:?}");
        println!("{d} m: {all} triangles; by width under 0.1, 0.25, 0.5, 1, 2, 4 pixels and over: {tris:?} in {pieces:?} pieces; without those under half a pixel {}, and with boxes under one {}", left[1], left[0]);
    }
    Ok(())
}
