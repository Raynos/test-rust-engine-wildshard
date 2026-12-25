//! `atray <file.wshard> x,y,z,yaw,pitch px,py..`: what lies at the same depth on the lines of sight round a pixel of 1280x720 at 60 degrees.
use glam::{Quat, Vec3};
use std::collections::BTreeMap;
struct T { p: [Vec3; 3], c: usize, t: usize, copy: u32 }
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&args[0])?;
    let v: Vec<f32> = args[1].split(',').map(|n| n.parse()).collect::<Result<_, _>>()?;
    let eye = Vec3::new(v[0], v[1], v[2]);
    let f = Vec3::new(-v[3].sin() * v[4].cos(), v[4].sin(), -v[3].cos() * v[4].cos());
    let r = f.cross(Vec3::Y).normalize();
    let u = r.cross(f);
    let (levels, _) = cook::levels::read(&file)?;
    let blended = levels.iter().filter(|l| l.flags & 48 != 0 && l.from <= 0.0).count();
    println!("{} clusters, {} of the finest that are blended or added", levels.len(), blended);
    let mut all: Vec<T> = vec![];
    let near = |l: &cook::levels::Level, d: f32| l.from <= d && d < l.to;
    for (c, l) in levels.iter().enumerate().filter(|l| l.1.model == 0) {
        let d = (Vec3::new(l.sphere[0], l.sphere[1], l.sphere[2]).distance(eye) - l.sphere[3]).max(0.0);
        if d < 80.0 && near(l, d) { all.extend(l.tris.iter().enumerate().map(|(t, &p)| T { p, c, t, copy: 0 })); }
    }
    let shard = format::Shard::parse(&file)?;
    let pages = shard.decode_all_pages()?;
    let mut words = vec![0u128; pages.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(&pages);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    let mut by: BTreeMap<u32, Vec<usize>> = BTreeMap::new();
    for (i, l) in levels.iter().enumerate() { by.entry(l.model).or_default().push(i); }
    let mut n = 0;
    for (i, _) in shard.tables.pages.iter().enumerate().filter(|p| p.1.kind == format::page_kind::INSTANCES) {
        let (runs, list) = format::Page::parse_instances(&bytes[i * format::PAGE_SIZE..][..format::PAGE_SIZE])?;
        for run in runs {
            for k in &list[run.first as usize..][..run.count as usize] {
                n += 1;
                let (at, size) = (Vec3::from(k.pos), Vec3::from(k.scale.map(cook::half::decode)));
                if at.distance(eye) > 80.0 { continue; }
                let q = Vec3::from(k.rot.map(|v| f32::from(v) / 32767.0)); let turn = Quat::from_xyzw(q.x, q.y, q.z, (1.0 - q.length_squared()).max(0.0).sqrt());
                for &c in by.get(&(run.model as u32)).into_iter().flatten() {
                    let l = &levels[c];
                    let s = size.max_element();
                    let mid = at + turn * (Vec3::new(l.sphere[0], l.sphere[1], l.sphere[2]) * size);
                    let d = (mid.distance(eye) - l.sphere[3] * s).max(0.0) / s;
                    if near(l, d) { all.extend(l.tris.iter().enumerate().map(|(t, p)| T { p: p.map(|p| at + turn * (p * size)), c, t, copy: n })); }
                }
            }
        }
    }
    println!("{} triangles near by", all.len());
    let k = (std::f32::consts::PI / 6.0).tan();
    for spot in &args[2..] {
        let (x, y) = spot.split_once(',').ok_or("px,py")?;
        let (x, y): (f32, f32) = (x.parse()?, y.parse()?);
        let to = |x: f32, y: f32| (f + r * ((x / 640.0 - 1.0) * k * 1280.0 / 720.0) + u * ((1.0 - y / 360.0) * k)).normalize();
        let axis = to(x, y);
        let some: Vec<&T> = all.iter().filter(|t| { let m = (t.p[0] + t.p[1] + t.p[2]) / 3.0 - eye; let z = m.dot(axis); let size = t.p[0].distance(t.p[1]).max(t.p[0].distance(t.p[2])); z > 0.0 && (m - axis * z).length() < z * 0.055 + size }).collect();
        let mut front = BTreeMap::<String, u32>::new(); let (mut rays, mut hit, mut close, mut exact, mut seen) = (0, 0, 0, 0, BTreeMap::<String, u32>::new());
        for iy in 0..80 { for ix in 0..80 {
            rays += 1;
            let d = to(x - 20.0 + ix as f32 / 2.0 + 0.25, y - 20.0 + iy as f32 / 2.0 + 0.25);
            let mut h: Vec<(f64, &T)> = some.iter().filter_map(|t| {
                let [a, b, c] = t.p.map(|p| (p - eye).as_dvec3()); let d = d.as_dvec3();
                let (e1, e2) = (b - a, c - a); let q = d.cross(e2); let det = e1.dot(q);
                if det.abs() < 1e-14 { return None; }
                let s = -a; let uu = s.dot(q) / det; let w = s.cross(e1); let vv = d.dot(w) / det; let z = e2.dot(w) / det;
                (uu >= 0.0 && vv >= 0.0 && uu + vv <= 1.0 && z > 0.5).then_some((z, *t))
            }).collect();
            h.sort_by(|a, b| a.0.total_cmp(&b.0));
            if h.is_empty() { continue; }
            hit += 1; { let l = &levels[h[0].1.c]; *front.entry(format!("model {} flags {:#x} at {:.0} m", l.model, l.flags, h[0].0)).or_default() += 1; }
            for w in h.windows(2).take(16) { let (a, b) = (&w[0], &w[1]);
                let gap = (b.0 - a.0) / a.0;
                if gap < 3.1e-5 {
                    close += 1;
                    if gap < 1.2e-7 { exact += 1; }
                    let (la, lb) = (&levels[a.1.c], &levels[b.1.c]);
                    let far = |c: &T, o: &T| c.p.iter().map(|p| o.p.iter().map(|q| p.distance(*q)).fold(f32::MAX, f32::min)).fold(0.0, f32::max);
                    let how = match far(a.1, b.1) { m if m < 1e-4 => "the same three points", m if m < 0.01 => "within 1 cm", _ => "different triangles" };
                    let same = if a.1.c == b.1.c && a.1.copy == b.1.copy { "one cluster" } else if a.1.copy == b.1.copy { "two clusters of one thing" } else { "two copies" };
                    *seen.entry(format!("{same}, {how}, models {}/{}, flags {:#x}/{:#x}, at {:.0} m, colours {:?}/{:?}", la.model, lb.model, la.flags, lb.flags, a.0, la.colors[a.1.t][0], lb.colors[b.1.t][0])).or_default() += 1;
                }
            }
        } }
        println!("SPOT {spot}: {rays} rays, {hit} hit something; {close} pairs behind each other lie within what the tie moves (3e-5), {exact} at the same depth");
        let mut l: Vec<_> = front.into_iter().collect(); l.sort_by_key(|s| std::cmp::Reverse(s.1)); println!("   in front: {:?}", &l[..l.len().min(5)]); let mut l: Vec<_> = seen.into_iter().collect(); l.sort_by_key(|s| std::cmp::Reverse(s.1));
        for (s, n) in l.iter().take(14) { println!("   {n} x {s}"); }
    }
    Ok(())
}
