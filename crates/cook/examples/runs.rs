//! How much of a small zone file's finest shape is whole parts of repeated shapes, and what each column would have to hold.
//!   runs <new-form.wshard> <its pack>
use cook::runs::Shapes;
use cook::scene::{sets, sources};
use format::group::{Group, NO_SOURCE, parts};
use format::zone::{NO_NEAR, Unpacker, ZoneFile, packing};
use glam::{Mat3, Vec2, Vec3};
use std::collections::HashMap;

/// Bits that numbers take with a table of their own.
fn bits(list: &HashMap<i32, usize>) -> f64 {
    let n = list.values().sum::<usize>() as f64;
    list.values().map(|&c| c as f64 * (n / c as f64).log2()).sum()
}
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let (file, bytes) = (std::fs::read(&a[0]).unwrap(), std::fs::read(&a[1]).unwrap());
    let pack = cook::wspack::Pack::read(&bytes).unwrap();
    let (src, all) = (sources(&pack).unwrap(), sets(&pack).unwrap());
    let body: Vec<_> = all.iter().filter(|s| pack.json.meshes[s.mesh].leaves.is_none() && cook::cook::belongs_to_body(s, &src[s.mesh])).collect();
    let shapes = Shapes::new(&src, &body);
    let mut words = vec![0u128; file.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..file.len()].copy_from_slice(&file);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&words)[..file.len()]).unwrap();
    let mut u = Unpacker::default();
    let names = ["place", "normal", "uv", "colour", "light", "light by the copy before", "author", "extra"];
    let mut off: Vec<HashMap<i32, usize>> = vec![HashMap::new(); names.len()];
    let (mut clusters, mut with, mut runs, mut points, mut tris, mut all_tris) = (0, 0, 0, 0, 0, 0);
    let mut last: HashMap<(u32, u32), Vec<([u8; 2], [f32; 3])>> = HashMap::new();
    let mut used: HashMap<(u32, u32), usize> = HashMap::new();
    let mut per_group = vec![];
    for (g, r) in z.groups.records.iter().enumerate().filter(|(_, r)| r.model == 0) {
        let p = z.front.find(format::zone::part::GRUP, r.step).unwrap();
        if z.entries(r.step).unwrap().get(g - p.first as usize).unwrap().packing != packing::TABLES { continue }
        let (mut base, mut near) = (Group::default(), Group::default());
        z.read_group(g as u32, None, &mut u, &mut base).unwrap();
        if r.near != NO_NEAR { z.read_group(g as u32, Some(&base), &mut u, &mut near).unwrap() }
        let mut shapes_here = std::collections::HashSet::new();
        for (ci, c) in base.clusters.iter().enumerate().filter(|(_, c)| c.source == NO_SOURCE && c.triangles > 0) {
            clusters += 1;
            all_tris += c.triangles as usize;
            let list = &base.points[c.first_point as usize..][..c.points as usize];
            let live = near.clusters.get(ci).filter(|n| n.points > 0);
            let at: Vec<Vec3> = list.iter().map(|p| Vec3::from(p.at(c.unit).map(|v| v as f32))).collect();
            let has = c.parts & parts::UV != 0 || live.is_some_and(|n| n.parts & parts::UV != 0);
            let uv: Vec<Vec2> = (0..list.len()).map(|i| {
                let (p, unit) = if c.parts & parts::UV != 0 { (&list[i], c.uv_unit) } else if let Some(n) = live { (&near.points[n.first_point as usize + i], n.uv_unit) } else { (&list[i], 0) };
                Vec2::from(p.uv.map(|v| v as f32 * 2f32.powi(unit as i32)))
            }).collect();
            let t: Vec<[u8; 3]> = base.corners[c.first_corner as usize..][..c.triangles as usize * 3].chunks(3).map(|t| [t[0], t[1], t[2]]).collect();
            let found = shapes.find(&at, has.then_some(&uv), &t);
            with += !found.is_empty() as usize;
            for f in found {
                runs += 1;
                points += f.points.len();
                tris += f.tris.len();
                let (shape, part) = shapes.part(&f);
                let copy = &shapes.copies[f.copy as usize];
                shapes_here.insert(copy.shape);
                *used.entry((copy.shape, f.part)).or_default() += 1;
                let (m, turn) = (&src[shape.mesh], Mat3::from(copy.to.matrix3).inverse().transpose());
                let mut now = vec![];
                for (k, &v) in f.points.iter().enumerate() {
                    let (q, s) = (&list[v as usize], part.points[k] as usize);
                    let want = copy.to.transform_point3(m.pos[s]).as_dvec3() / 2f64.powi(c.unit as i32);
                    for i in 0..3 { *off[0].entry(q.place[i] - want[i].round() as i32).or_default() += 1 }
                    if c.parts & parts::NORMAL != 0 && !m.flat {
                        let n = format::point::encode_normal((turn * m.nrm[s]).normalize_or(Vec3::Y).to_array()).map(|v| (v as f32 * 63.0 / 127.0).round() as i32);
                        for i in 0..2 { *off[1].entry(q.normal[i] as i32 - n[i]).or_default() += 1 }
                    }
                    let n = live.map(|n| (&near.points[n.first_point as usize + v as usize], n));
                    if let Some((p, unit)) = if c.parts & parts::UV != 0 { Some((q, c.uv_unit)) } else { n.map(|n| (n.0, n.1.uv_unit)) }.filter(|_| has) {
                        let w = m.uv[s].as_dvec2() / 2f64.powi(unit as i32);
                        *off[2].entry(p.uv[0] - w.x.round() as i32).or_default() += 1;
                        *off[2].entry(p.uv[1] - w.y.round() as i32).or_default() += 1;
                    }
                    // The colour without the tint, against the copy before it.
                    let bare = std::array::from_fn(|i| q.color[i] as f32 / copy.tint[i].max(0.02).sqrt());
                    if let Some(l) = last.get(&(copy.shape, f.part)) {
                        for i in 0..3 { *off[3].entry(q.color[i] as i32 - (l[k].1[i] * copy.tint[i].max(0.02).sqrt()).round() as i32).or_default() += 1 }
                        for i in 0..2 { *off[5].entry(q.light[i] as i32 - l[k].0[i] as i32).or_default() += 1 }
                    }
                    let before = if k > 0 { list[f.points[k - 1] as usize].light } else { [16; 2] };
                    for i in 0..2 { *off[4].entry(q.light[i] as i32 - before[i] as i32).or_default() += 1 }
                    now.push((q.light, bare));
                }
                last.entry((copy.shape, f.part)).or_insert(now);
            }
        }
        if !shapes_here.is_empty() { per_group.push(shapes_here.len()) }
    }
    per_group.sort_unstable();
    println!("{}\n  {clusters} finest clusters with {all_tris} triangles; {with} clusters hold {runs} runs with {points} points and {tris} triangles", a[0]);
    let once: usize = used.keys().map(|&(s, p)| shapes.shapes[s as usize].parts[p as usize].points.len()).sum();
    println!("  {} parts used, {once} points; {} of them once only", used.len(), used.values().filter(|&&n| n == 1).count());
    if let (Some(most), mid) = (per_group.last(), per_group.get(per_group.len() / 2)) { println!("  {} groups with runs; shapes in one: middle {mid:?}, most {most}", per_group.len()) }
    for (n, o) in names.iter().zip(&off).filter(|(_, o)| !o.is_empty()) {
        let all = o.values().sum::<usize>();
        println!("  {n:26} {all:8} numbers, {:5.1} % right, {:.3} MB", *o.get(&0).unwrap_or(&0) as f64 * 100.0 / all as f64, bits(o) / 8e6);
    }
}
