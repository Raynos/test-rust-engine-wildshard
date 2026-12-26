//! sunless <in.wspack>...: what the painted look of each material is in full sun and without any, for materials whose shader
//! hands back finished light and that copies wear. Real points of their own meshes, area for area. Nothing is cooked.
//! ratio = without sun / with sun, by channel. One that is near 1 shines by itself or never asks for the sun.
use cook::{look::{Looks, Spot}, scene, texture::Pictures, wspack::Pack};
use glam::{Vec3, Vec4};
use std::collections::BTreeMap;
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    // <in.wspack> <the shard's materials, from matlist> <out.txt>
    for [path, names, to] in a.as_chunks::<3>().0 {
        let there: Vec<u32> = std::fs::read_to_string(names)?.lines().map(|l| u32::from_str_radix(l.split('\t').nth(1).unwrap(), 16).unwrap()).collect();
        let pack = Pack::read(&std::fs::read(&path)?)?;
        let (src, all) = (scene::sources(&pack)?, scene::sets(&pack)?);
        let mut all = all;
        let pictures = Pictures::new(&pack)?;
        let looks = Looks::new(&pack, &pictures)?;
        println!("== {path}");
        // What grows in a field is worn by its plants and by nothing else.
        for f in &pack.json.fields { for &mesh in &f.meshes {
            if !looks.is_unlit(f.material) { println!("   field {}: {} is lit by the engine", f.name, pack.json.materials[f.material].name); continue }
            let one = |x: f32| scene::Placement { to: glam::Affine3A::from_translation(Vec3::new(x, 0.0, 0.0)), tint: Vec4::ONE };
            all.push(scene::Set { mesh, material: f.material, space: f.space, kind: cook::wspack::Kind::Plant, far: cook::wspack::Far::Auto, leave: None, diameter: 0., mover: None, shade: false, casts: true, full_sun: false, hidden: false, small: false, hangs: false, cards: false, list: vec![one(0.0), one(1.0)] });
        } }
        let of_field: std::collections::BTreeSet<usize> = pack.json.fields.iter().map(|f| f.material).collect();
        let other: Vec<_> = pack.json.materials.iter().enumerate().filter(|(i, m)| there.get(*i) != Some(&format::name_hash(&m.name))).map(|(i, m)| (i, m.name.clone())).collect();
        println!("   {} materials here, {} in the shard; another name there: {other:?}", pack.json.materials.len(), there.len());
        let z = &pack.json.spaces[0];
        println!("   sun {:?} up {:?} down {:?}", z.sun.as_ref().map(|s| s.color), z.ambient.up, z.ambient.down);
        let mut spots: Vec<(u32, Spot)> = vec![];
        let mut of: Vec<(usize, f32)> = vec![];
        let mut whose: Vec<(usize, usize, usize)> = vec![];
        let mut sums: BTreeMap<usize, (usize, f64, BTreeMap<String, f64>)> = BTreeMap::new();
        for s in all.iter().filter(|s| looks.is_unlit(s.material) && (s.list.len() > 1 || s.mover.is_some())) {
            let m = &src[s.mesh];
            let size = |p: &scene::Placement| p.to.matrix3.determinant().abs().powf(2.0 / 3.0);
            let copies: f32 = s.list.iter().map(size).sum();
            let areas: Vec<f32> = m.tris.iter().map(|t| { let p = t.map(|v| m.pos[v as usize]); (p[1] - p[0]).cross(p[2] - p[0]).length() / 2.0 }).collect();
            let whole: f32 = areas.iter().sum();
            if whole <= 0.0 { continue }
            let e = sums.entry(s.material).or_default();
            e.0 += s.list.len(); e.1 += (whole * copies) as f64;
            *e.2.entry(pack.json.meshes[s.mesh].name.clone()).or_default() += (whole * copies) as f64;
            // Sixty triangles of each mesh, spread evenly over its area.
            let (mut done, mut next) = (0.0, whole / 120.0);
            let p = &s.list[s.list.len() / 2];
            let turn = glam::Mat3::from(p.to.matrix3).inverse().transpose();
            for (t, a) in m.tris.iter().zip(&areas) {
                done += a;
                while next < done {
                    next += whole / 60.0;
                    let at = t.map(|v| m.pos[v as usize]);
                    let f = (at[1] - at[0]).cross(at[2] - at[0]).normalize_or(Vec3::Y);
                    let mid = (at[0] + at[1] + at[2]) / 3.0;
                    let v = t[0] as usize;
                    let uv = m.uv.get(v).copied().unwrap_or_default();
                    let uvs = t.map(|v| m.uv.get(v as usize).copied().unwrap_or_default());
                    spots.push((s.material as u32, Spot {
                        pos: p.to.transform_point3(at[0]), normal: (turn * m.nrm.get(v).copied().unwrap_or(f)).normalize_or(Vec3::Y), uv,
                        uv_size: ((uvs[0] + uvs[1] + uvs[2]) / 3.0).distance(uv), color: m.col.get(v).copied().unwrap_or(Vec4::ONE) * p.tint,
                        extra: m.extra.get(v).copied().unwrap_or_default(), light: [1.0, 1.0], space: s.space, size: at[0].distance(mid), origin: p.to.translation.into(),
                    }));
                    of.push((s.material, whole * copies / 60.0));
                    whose.push((s.material, s.mesh, s.space));
                }
            }
        }
        let ask = |light: [f32; 2]| looks.many(&spots.iter().map(|(m, s)| (*m, Spot { light, ..*s })).collect::<Vec<_>>());
        let seen = [ask([1.0, 1.0])?, ask([0.0, 1.0])?, ask([0.5, 1.0])?, ask([0.0, 0.3])?];
        if std::env::var("FACES").is_ok() {
            // Does the loss go with the way a face looks? For each model: one share for all faces, against p + q g(c), c = normal . sun.
            let lum = |k: usize, i: usize| (0..3).map(|c| (seen[k][i].color[c] * seen[k][i].glow) as f64 * [0.3, 0.6, 0.1][c]).sum::<f64>();
            let g: [(&str, fn(f64) -> f64); 5] = [("one share", |_| 0.0), ("cos", |c| c.max(0.0)), ("root", |c| c.max(0.0).sqrt()), ("2 cos", |c| (2.0 * c).clamp(0.0, 1.0)), ("half", |c| 0.5 + 0.5 * c)];
            let mut models: BTreeMap<(usize, usize, usize), Vec<usize>> = BTreeMap::new();
            for (i, k) in whose.iter().enumerate() { models.entry(*k).or_default().push(i) }
            let mut by: BTreeMap<usize, [[f64; 4]; 6]> = BTreeMap::new();
            for (k, list) in &models {
                let Some(sun) = pack.json.spaces[k.2].sun.as_ref().map(|s| Vec3::from(s.dir).normalize()) else { continue };
                let area: f64 = list.iter().map(|&i| of[i].1 as f64).sum();
                for (n, (_, g)) in g.iter().enumerate() {
                    // e1 = e0 (1 - p - q g), least squares
                    let (mut a, mut b, mut d, mut x, mut y) = (1e-12, 0.0, 1e-9, 0.0, 0.0);
                    for &i in list { let (e0, e1, v) = (lum(0, i), lum(1, i), g(spots[i].1.normal.dot(sun) as f64)); let l = e0 - e1;
                        a += e0 * e0; b += e0 * e0 * v; d += e0 * e0 * v * v; x += e0 * l; y += e0 * v * l }
                    let det = a * d - b * b; let (p, q) = if n == 0 { (x / a, 0.0) } else { ((x * d - y * b) / det, (y * a - x * b) / det) };
                    for &i in list { let (e0, e1, c) = (lum(0, i), lum(1, i), spots[i].1.normal.dot(sun) as f64);
                        let off = (e0 * (1.0 - p - q * g(c)) - e1) * of[i].1 as f64 / area * area; let w = of[i].1 as f64;
                        for m in [k.0, usize::MAX] { let e = &mut by.entry(m).or_default()[n]; e[0] += off * off / w.max(1e-9); if c <= 0.0 { e[1] += off } else if c > 0.5 { e[2] += off } e[3] += e1 * w; } }
                }
                for &i in list { let w = of[i].1 as f64; for m in [k.0, usize::MAX] { let e = &mut by.entry(m).or_default()[5]; let c = spots[i].1.normal.dot(sun); e[0] += w; if c <= 0.0 { e[1] += lum(1, i) * w } else if c > 0.5 { e[2] += lum(1, i) * w } } }
            }
            for (m, e) in &by { let name = if *m == usize::MAX { "ALL" } else { &pack.json.materials[*m].name };
                if e[5][0] < by[&usize::MAX][5][0] * 0.02 { continue }
                let mean = e[0][3] / e[5][0];
                println!("   FACES {name:14} {:4.0}% of the area:  {}", e[5][0] / by[&usize::MAX][5][0] * 100.0, g.iter().enumerate().map(|(n, g)| format!("{} rms {:.2} away {:+.2} to {:+.2}", g.0, (e[n][0] / e[5][0]).sqrt() / mean, e[n][1] / e[5][1].max(1e-9), e[n][2] / e[5][2].max(1e-9))).collect::<Vec<_>>().join(" | ")) }
            continue;
        }
        let mut mean: BTreeMap<usize, [[f64; 3]; 4]> = BTreeMap::new();
        for (i, (m, w)) in of.iter().enumerate() {
            let e = mean.entry(*m).or_default();
            for k in 0..4 { for c in 0..3 { e[k][c] += (seen[k][i].color[c] * seen[k][i].glow * w) as f64 } }
        }
        // Models of one material that differ from its mean by more than a tenth.
        let mut each: BTreeMap<(usize, usize, usize), [f64; 3]> = BTreeMap::new();
        for (i, ((m, w), k)) in of.iter().zip(&whose).enumerate() {
            let _ = m;
            let e = each.entry(*k).or_default();
            for (n, k) in [0, 1].into_iter().enumerate() { e[n] += (seen[k][i].color.iter().sum::<f32>() * seen[k][i].glow * w) as f64 }
            e[2] += *w as f64;
        }
        for (m, e) in &mean {
            let k = e[1].iter().sum::<f64>() / e[0].iter().sum::<f64>().max(1e-9);
            let mut odd: Vec<_> = each.iter().filter(|(w, _)| w.0 == *m).map(|(w, v)| (v[1] / v[0].max(1e-9), v[2], w.2, &pack.json.meshes[w.1].name)).filter(|v| (v.0 - k).abs() > 0.1).collect();
            odd.sort_by(|a, b| b.1.total_cmp(&a.1));
            let (part, whole): (f64, f64) = (odd.iter().map(|o| o.1).sum(), each.iter().filter(|(w, _)| w.0 == *m).map(|(_, v)| v[2]).sum());
            if !odd.is_empty() { println!("   ODD {m} {} mean {k:.2}: {} models, {:.0}% of its area: {}", pack.json.materials[*m].name, odd.len(), part / whole * 100.0, odd.iter().take(5).map(|o| format!("{:.2} {:.0} m2 space {} {}", o.0, o.1, o.2, o.3)).collect::<Vec<_>>().join("; ")) }
        }
        // One line for each set of copies, with the place of its first copy; a second line with another copy where two sets start alike.
        let mut rgb: BTreeMap<(usize, usize, usize), [[f64; 3]; 2]> = BTreeMap::new();
        for (i, k) in whose.iter().enumerate() { for (n, w) in of[i..=i].iter().map(|o| o.1).enumerate() { let _ = n; for q in 0..2 { for c in 0..3 { rgb.entry(*k).or_default()[q][c] += (seen[q][i].color[c] * seen[q][i].glow * w) as f64 } } } }
        let place = |p: &scene::Placement| { let t = p.to.translation; format!("{:.3} {:.3} {:.3}", t.x, t.y, t.z) };
        let worn: Vec<_> = all.iter().filter(|s| looks.is_unlit(s.material) && (s.list.len() > 1 || s.mover.is_some()) && !of_field.contains(&s.material)).collect();
        let mut starts: BTreeMap<(usize, String), usize> = BTreeMap::new();
        for s in &worn { *starts.entry((s.material, place(&s.list[0]))).or_default() += 1 }
        // How much each model or material loses without sun on a face that looks at it, by channel, and which part of that a face
        // turned away from it still loses: e1 = e0 (1 - p - q root(normal . sun)), least squares.
        let faces = |list: &[usize], space: usize| -> ([f64; 3], f64) {
            let sun = pack.json.spaces[space].sun.as_ref().map(|s| Vec3::from(s.dir).normalize());
            let (mut full, mut away) = ([0.0f64; 3], 0.0);
            for c in 0..3 {
                let (mut a, mut b, mut d, mut x, mut y) = (1e-12f64, 0.0f64, 0.0f64, 0.0f64, 0.0f64);
                for &i in list {
                    let e = |k: usize| (seen[k][i].color[c] * seen[k][i].glow) as f64;
                    let (e0, l, g) = (e(0), e(0) - e(1), sun.map_or(1.0, |s| spots[i].1.normal.dot(s).max(0.0).sqrt() as f64));
                    let w = of[i].1 as f64 * e0; a += w * e0; b += w * e0 * g; d += w * e0 * g * g; x += w * l; y += w * g * l;
                }
                let det = a * d - b * b;
                // Faces that all look one way can't tell the two apart.
                let (p, q) = if det < 1e-4 * a * a { (x / a, 0.0) } else { ((x * d - y * b) / det, (y * a - x * b) / det) };
                full[c] = (p + q).clamp(0.0, 1.0); away += p.clamp(0.0, 1.0);
            }
            let sum: f64 = full.iter().sum();
            (full, if sum > 1e-3 { (away / sum).min(1.0) } else { 0.0 })
        };
        let mut lists: BTreeMap<(usize, usize, usize), Vec<usize>> = BTreeMap::new();
        for (i, k) in whose.iter().enumerate() { lists.entry(*k).or_default().push(i) }
        let mut models = String::new();
        let mut twice = 0;
        for s in &worn {
            let Some(e) = rgb.get(&(s.material, s.mesh, s.space)) else { continue };
            let r = [0, 1, 2].map(|c| if e[0][c] > 1e-9 { e[1][c] / e[0][c] } else { 1.0 });
            let same = starts[&(s.material, place(&s.list[0]))] > 1;
            twice += same as usize;
            let mut at = vec![place(&s.list[0])];
            if same { at.extend(s.list.iter().map(place).find(|p| *p != at[0])) }
            let _ = r; let (full, away) = faces(&lists[&(s.material, s.mesh, s.space)], s.space);
            for p in at { models += &format!("{:.3} {:.3} {:.3} {away:.3} {} {} {p} {}\n", 1.0 - full[0], 1.0 - full[1], 1.0 - full[2], s.material, s.list.len(), pack.json.meshes[s.mesh].name) }
        }
        std::fs::write(to.replace(".txt", ".models.txt"), &models)?;
        println!("   {} sets of copies, {twice} start where another of the same material does", worn.len());
        let mut text = String::new();
        for (m, e) in &mean {
            let r = [0, 1, 2].map(|c| if e[0][c] > 1e-9 { e[1][c] / e[0][c] } else { 1.0 });
            let _ = r; let all: Vec<usize> = lists.iter().filter(|l| l.0.0 == *m).flat_map(|l| l.1.iter().copied()).collect();
            let (full, away) = faces(&all, 0);
            text += &format!("{m} {:.3} {:.3} {:.3} {away:.3} {}{}\n", 1.0 - full[0], 1.0 - full[1], 1.0 - full[2], pack.json.materials[*m].name, if of_field.contains(m) { " (field)" } else { "" });
        }
        std::fs::write(to, text)?;
        let mut list: Vec<_> = sums.into_iter().collect();
        list.sort_by(|a, b| b.1.1.total_cmp(&a.1.1));
        for (m, (n, area, names)) in list {
            let Some(e) = mean.get(&m) else { continue };
            let r = |k: usize| [0, 1, 2].map(|c| (e[k][c] / e[0][c].max(1e-9) * 1000.0).round() / 1000.0);
            let mut names: Vec<_> = names.into_iter().collect();
            names.sort_by(|a, b| b.1.total_cmp(&a.1));
            let bright = |v: [f64; 3]| v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722;
            let k = bright(e[1]) / bright(e[0]).max(1e-9);
            println!("{m}\t{}\t{n} copies\t{area:.0} m2\tsunless/sunny {:?}\tall {k:.2}\thalf sun {:?}\tlittle sky {:?}\t{}\t{}", pack.json.materials[m].name, r(1), r(2), r(3), if k > 0.9 { "SHINES" } else { "" },
                names.iter().take(4).map(|n| n.0.as_str()).collect::<Vec<_>>().join(", "));
        }
    }
    Ok(())
}
