//! What a cooked zone's weight is made of, by the names its author gave:
//!   cargo run --release -p cook --example parts -- <file.wshard> <the .wspack it was cooked from> [metres | worst]...
//! For each distance (400 m and the zone's worst, if none is given) it lists the heaviest named parts of what is
//! drawn, and sums them by the first word of their name.
//!
//! Copies keep their name. What was merged into the zone's own shape has none left, so each cluster votes, with up
//! to 8 of its triangles, for the part of the pack nearest to them. The totals are the budget's own; the shares are
//! rough where parts touch.
use cook::scene::{sets, sources};
use cook::wspack::Pack;
use format::{Page, Shard, page_kind};
use glam::Vec3;
use rayon::prelude::*;
use std::collections::HashMap;
use stream::sim::page::{PageFile, against_limits};

const CELL: f32 = 4.0;
type Key = (i32, i32, i32);
fn cell(p: Vec3) -> Key { let q = (p / CELL).floor(); (q.x as i32, q.y as i32, q.z as i32) }

fn off(p: Vec3, [a, b, c]: [Vec3; 3]) -> f32 {
    let (ab, ac, ap) = (b - a, c - a, p - a);
    let (d1, d2) = (ab.dot(ap), ac.dot(ap));
    if d1 <= 0.0 && d2 <= 0.0 { return p.distance_squared(a); }
    let bp = p - b; let (d3, d4) = (ab.dot(bp), ac.dot(bp));
    if d3 >= 0.0 && d4 <= d3 { return p.distance_squared(b); }
    let vc = d1 * d4 - d3 * d2;
    if vc <= 0.0 && d1 >= 0.0 && d3 <= 0.0 { return p.distance_squared(a + ab * (d1 / (d1 - d3))); }
    let cp = p - c; let (d5, d6) = (ab.dot(cp), ac.dot(cp));
    if d6 >= 0.0 && d5 <= d6 { return p.distance_squared(c); }
    let vb = d5 * d2 - d1 * d6;
    if vb <= 0.0 && d2 >= 0.0 && d6 <= 0.0 { return p.distance_squared(a + ac * (d2 / (d2 - d6))); }
    let va = d3 * d6 - d5 * d4;
    if va <= 0.0 && d4 - d3 >= 0.0 && d5 - d6 >= 0.0 { return p.distance_squared(b + (c - b) * ((d4 - d3) / ((d4 - d3) + (d5 - d6)))); }
    let k = 1.0 / (va + vb + vc);
    p.distance_squared(a + ab * (vb * k) + ac * (vc * k))
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&a[0]).expect("shard");
    let zone = PageFile::read(&file).expect("zone");
    let (lines, _) = against_limits(&file).expect("limits");
    let worst: f32 = lines[0].split(" at ").nth(1).and_then(|s| s.split(' ').next()).and_then(|s| s.parse().ok()).expect("worst");
    lines.iter().for_each(|l| println!("  {l}"));

    let pack = Pack::read(&std::fs::read(&a[1]).expect("pack")).expect("pack");
    let (src, all) = (sources(&pack).expect("sources"), sets(&pack).expect("sets"));
    let mut tris: Vec<([Vec3; 3], u32)> = Vec::new();
    for s in &all { for p in &s.list { for t in &src[s.mesh].tris {
        tris.push((t.map(|i| p.to.transform_point3(src[s.mesh].pos[i as usize])), s.mesh as u32));
    } } }
    let mut cells: Vec<(Key, u32)> = tris.par_iter().enumerate().flat_map_iter(|(i, (t, _))| {
        let (lo, hi) = (cell(t[0].min(t[1]).min(t[2])), cell(t[0].max(t[1]).max(t[2])));
        let mut v = Vec::new();
        for x in lo.0..=hi.0 { for y in lo.1..=hi.1 { for z in lo.2..=hi.2 {
            let mid = (Vec3::new(x as f32, y as f32, z as f32) + 0.5) * CELL;
            if off(mid, *t) <= CELL * CELL * 0.76 { v.push(((x, y, z), i as u32)); }
        } } }
        v
    }).collect();
    cells.par_sort_unstable();
    let mut start: HashMap<Key, (u32, u32)> = HashMap::new();
    for (i, (k, _)) in cells.iter().enumerate() { let e = start.entry(*k).or_insert((i as u32, i as u32)); e.1 = i as u32 + 1; }
    let nearest = |p: Vec3, reach: i32| -> Option<u32> {
        let (c, mut best) = (cell(p), (f32::MAX, None));
        for ring in 0..=reach {
            let safe = (ring - 1).max(0) as f32 * CELL;
            if best.1.is_some() && best.0 <= safe * safe { break; }
            for x in -ring..=ring { for y in -ring..=ring { for z in -ring..=ring {
                if x.abs().max(y.abs()).max(z.abs()) != ring { continue; }
                if let Some(&(s, e)) = start.get(&(c.0 + x, c.1 + y, c.2 + z)) {
                    for (_, i) in &cells[s as usize..e as usize] {
                        let d = off(p, tris[*i as usize].0);
                        if d < best.0 { best = (d, Some(tris[*i as usize].1)); }
                    }
                }
            } } }
        }
        best.1
    };

    let mut words = vec![0u32; file.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(&file);
    let shard = Shard::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..file.len()]).expect("shard");
    let raw = shard.decode_all_pages().expect("pages");
    let mut words = vec![0u32; raw.len() / 4];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words).copy_from_slice(&raw);
    // The zone's own clusters: group, source, triangles, points to ask about.
    let mut own: Vec<(u32, u32, u32, Vec<Vec3>)> = Vec::new();
    for (page, e) in bytemuck::cast_slice::<u32, u8>(&words).as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(shard.tables.pages.iter()) {
        if e.kind != page_kind::GEOMETRY { continue; }
        let p = Page::parse(page).expect("page");
        for c in p.clusters {
            if shard.tables.groups.get(c.group).expect("group").model != 0 { continue; }
            let pts = &p.points[usize::from(c.first_point)..][..usize::from(c.point_count)];
            let grid = 2f32.powi(-i32::from(c.grid_log2));
            let at = |k: u8| { let q = pts[usize::from(k)].pos(); Vec3::from_array(std::array::from_fn(|a| c.origin[a] + q[a] as f32 * grid)) };
            let t = &p.triangles[usize::from(c.first_triangle)..][..usize::from(c.triangle_count)];
            let n = t.len().min(8);
            own.push((c.group, c.source, t.len() as u32, (0..n).map(|i| { let t = t[i * t.len() / n]; (at(t[0]) + at(t[1]) + at(t[2])) / 3.0 }).collect()));
        }
    }
    let model_names: Vec<String> = shard.tables.models.iter().map(|m| pack.json.meshes.iter().find(|n| format::name_hash(&n.name) == m.name).map_or_else(|| "?".into(), |n| n.name.clone())).collect();

    let asked: Vec<f32> = if a.len() > 2 { a[2..].iter().map(|m| if m == "worst" { worst } else { m.parse().expect("metres") }).collect() } else { vec![400.0, worst] };
    for metres in asked {
        let (on, copies) = zone.drawn_from(metres);
        let list: Vec<_> = own.iter().filter(|c| on[c.0 as usize] && !(c.1 != format::NONE && on[c.1 as usize])).collect();
        let votes: Vec<(u32, f32, f32)> = list.par_iter().flat_map_iter(|c| {
            let n = c.3.len().max(1) as f32;
            c.3.iter().map(|p| (nearest(*p, 12).unwrap_or(u32::MAX), 1.0 / n, c.2 as f32 / n)).collect::<Vec<_>>()
        }).collect();
        let mut sum: HashMap<&str, [f32; 3]> = HashMap::new();
        for (m, c, t) in votes { let s = sum.entry(if m == u32::MAX { "(nothing within 48 m)" } else { &pack.json.meshes[m as usize].name }).or_default(); s[0] += c; s[1] += t; }
        for (m, (c, t)) in &copies { let s = sum.entry(&model_names[*m as usize]).or_default(); s[0] += *c as f32; s[1] += *t as f32; s[2] += *c as f32; }
        let (all_c, all_t) = sum.values().fold((0.0, 0.0), |a, s| (a.0 + s[0], a.1 + s[1]));
        let whole = zone.cost(metres);
        println!("  from {metres:.0} m: {all_c:.0} clusters, {all_t:.0} triangles (the budget counts {:.0} and {:.0})", whole.clusters(), whole.triangles);
        let mut by: HashMap<&str, [f32; 2]> = HashMap::new();
        for (name, s) in &sum { let e = by.entry(name.split(['/', ':', '·']).next().unwrap_or("").trim()).or_default(); e[0] += s[0]; e[1] += s[1]; }
        let mut by: Vec<_> = by.into_iter().collect();
        by.sort_by(|a, b| b.1[0].total_cmp(&a.1[0]));
        println!("    by first word: {}", by.iter().take(9).map(|(n, [c, t])| format!("{n} {:.0}%/{:.0}%", 100.0 * c / all_c, 100.0 * t / all_t)).collect::<Vec<_>>().join(", "));
        let mut rows: Vec<_> = sum.into_iter().collect();
        rows.sort_by(|a, b| (b.1[0] / all_c).max(b.1[1] / all_t).total_cmp(&(a.1[0] / all_c).max(a.1[1] / all_t)));
        for (name, [c, t, k]) in rows.iter().take(12) {
            println!("    {name:<44} {c:7.0} clusters {:3.0}%  {t:8.0} triangles {:3.0}%  {:3.0}% of it copies", 100.0 * c / all_c, 100.0 * t / all_t, 100.0 * k / c.max(1e-6));
        }
    }
}
