//! `whose <thin.txt> <in.wspack>`: which of the author's things the broken slim parts of the zone's own shape are, by the
//! triangle nearest to each. `whose <file.wshard>@2000 <in.wspack>`: the same for the triangles it draws from so far away.
use glam::Vec3;
use std::collections::HashMap;
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (mut from, mut list) = (0.0f32, Vec::new());
    if let Some((file, d)) = args[0].split_once('@') {
        let d: f32 = d.parse()?;
        for l in cook::levels::read(&std::fs::read(file)?)?.0.iter().filter(|l| l.model == 0 && l.from <= d && d < l.to) {
            list.extend(l.tris.iter().map(|t| (d, [(t[0] + t[1] + t[2]) / 3.0; 3])));
        }
    }
    let lines = if args[0].contains('@') { String::new() } else { std::fs::read_to_string(&args[0])? };
    for l in lines.lines() {
        if l.starts_with("from ") && l.contains("slim") {
            from = l.split_whitespace().nth(1).ok_or("a distance")?.parse()?;
        }
        if l.contains("m wide") && l.contains(", model 0 x") {
            let n: Vec<f32> = l.split(['[', ']']).enumerate().filter(|x| x.0 % 2 == 1).flat_map(|x| x.1.split(',')).filter_map(|v| v.trim().parse().ok()).collect();
            let (a, b) = (Vec3::from_slice(&n), Vec3::from_slice(&n[3..]));
            // The middle of a long one's box may be in the air.
            list.push((from, [a, b, (a + b) / 2.0]));
        }
    }
    let file = std::fs::read(&args[1])?;
    let pack = cook::wspack::Pack::read(&file)?;
    const CELL: f32 = 2.0;
    let cell = |p: Vec3| (p / CELL).floor().as_ivec3();
    let mut near: HashMap<_, Vec<(usize, usize)>> = HashMap::new();
    for (i, x) in list.iter().enumerate() {
        for (k, p) in x.1.iter().enumerate() {
            for d in 0..27 {
                near.entry(cell(*p) + glam::ivec3(d % 3 - 1, d / 3 % 3 - 1, d / 9 - 1)).or_default().push((i, k));
            }
        }
    }
    let mut best = vec![[(f32::MAX, usize::MAX); 3]; list.len()];
    for (n, o) in pack.json.instances.iter().enumerate() {
        let mesh = &pack.json.meshes[o.mesh];
        let (pos, ids) = (pack.vectors::<3>(mesh.pos, "pos")?, pack.indices(mesh.idx, "index")?);
        for m in pack.vectors::<12>(o.xf, "xf")? {
            let at = |v: u32| {
                let p = pos[v as usize];
                Vec3::from_array(std::array::from_fn(|r| m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3]))
            };
            for t in ids.as_chunks::<3>().0 {
                let t = t.map(at);
                for &(i, k) in near.get(&cell((t[0] + t[1] + t[2]) / 3.0)).into_iter().flatten() {
                    let p = list[i].1[k];
                    let to = |a: Vec3, b: Vec3| {
                        let d = b - a;
                        p.distance(a + d * ((p - a).dot(d) / d.length_squared().max(1e-9)).clamp(0.0, 1.0))
                    };
                    let d = to(t[0], t[1]).min(to(t[1], t[2])).min(to(t[2], t[0]));
                    if d < best[i][k].0 {
                        best[i][k] = (d, n);
                    }
                }
            }
        }
    }
    let mut by: HashMap<String, [usize; 2]> = HashMap::new();
    for (x, b) in list.iter().zip(&best) {
        let b = b.iter().min_by(|a, b| a.0.total_cmp(&b.0)).ok_or("three")?;
        let name = pack.json.instances.get(b.1).map_or("?".into(), |o| format!("{:?} {}", o.kind, pack.json.meshes[o.mesh].name));
        let e = by.entry(name).or_default();
        e[0] += 1;
        e[1] += (x.0 < 60.0) as usize;
    }
    let mut by: Vec<_> = by.into_iter().collect();
    by.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    println!("{} in the zone's own shape", list.len());
    by.iter().take(60).for_each(|(n, c)| println!("{} {} {n}", c[0], c[1]));
    Ok(())
}
