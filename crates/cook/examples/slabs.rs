//! slabs <METRES> <small zone file>...: groups with triangles longer than so many metres as they stand in the zone.
use format::{NEVER, NONE, group::Group, group_flags::BATCH, zone::{NO_NEAR, Unpacker, ZoneFile, half}};
use std::collections::BTreeMap;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let long: f64 = a[0].parse().unwrap();
    for path in &a[1..] {
        let file = std::fs::read(path).unwrap();
        let mut room = vec![0u128; file.len().div_ceil(16)];
        bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..file.len()].copy_from_slice(&file);
        let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&room)[..file.len()]).unwrap();
        let t = z.things().unwrap();
        let n = z.groups.records.len();
        let mut below = vec![0usize; n];
        for g in 0..n as u32 { for &p in z.groups.parents(g) { below[p as usize] += 1 } }
        let (mut u, mut g0) = (Unpacker::default(), Group::default());
        let name = |m: u16| { if m == format::BAKED { "BAKED".to_string() } else {
            let m = &t.materials[m as usize];
            let s = if m.kind == 1 && m.shader != NONE { t.shader_functions.get(m.shader as usize).map(|f| String::from_utf8_lossy(&f.name).trim_end_matches('\0').to_string()) } else { None };
            s.unwrap_or_else(|| "plain".into()) } };
        println!("== {path}: {n} groups");
        let mut sum: BTreeMap<(String, bool, u8), (usize, usize, f64, f32, f32)> = BTreeMap::new();
        let mut rows = vec![];
        for g in 0..n as u32 {
            let r = &z.groups.records[g as usize];
            if r.flags & BATCH != 0 { continue }
            z.read_group(g, None, &mut u, &mut g0).unwrap();
            let big = if r.model == 0 { 1.0 } else { z.reaches().unwrap()[r.model as usize].big as f64 };
            let mut by: BTreeMap<String, (usize, f64, f64)> = BTreeMap::new();
            for c in &g0.clusters {
                let p = g0.points_of(c);
                for t in g0.corners_of(c).chunks_exact(3) {
                    let q = [0, 1, 2].map(|k| p[t[k] as usize].at(c.unit));
                    let edge = |i: usize, j: usize| (0..3).map(|k| (q[i][k] - q[j][k]).powi(2)).sum::<f64>().sqrt();
                    let l = edge(0, 1).max(edge(1, 2)).max(edge(2, 0)) * big;
                    let tall = (q.iter().map(|q| q[1]).fold(f64::MIN, f64::max) - q.iter().map(|q| q[1]).fold(f64::MAX, f64::min)) * big;
                    if l > long { let e = by.entry(name(c.material)).or_default(); e.0 += 1; e.1 = e.1.max(l); e.2 = e.2.max(tall) }
                }
            }
            let own = half::decode(r.own_error);
            for (m, (k, l, tall)) in by {
                let e = sum.entry((m.clone(), r.model == 0, r.step)).or_insert((0, 0, 0.0, f32::MAX, 0.0));
                e.0 += 1; e.1 += k; e.2 = e.2.max(l); e.3 = e.3.min(own * big as f32); e.4 = e.4.max(own * big as f32);
                rows.push((tall, l, k, g, m, r.model, r.step, own * big as f32, r.error, below[g as usize], r.triangles, r.near != NO_NEAR));
            }
        }
        for ((m, land, step), (g, k, l, lo, hi)) in &sum { println!("  {m:14} {} step {step:2}: {g:4} groups, {k:5} long triangles, longest {l:6.0} m, own error {lo:.2} to {hi:.2} m, so from {:.0} m on at one pixel", if *land { "land " } else { "model" }, lo * 1701.0) }
        rows.sort_by(|a, b| b.0.total_cmp(&a.0));
        for (tall, l, k, g, m, model, step, own, error, below, tris, _) in rows.iter().take(14) {
            println!("    group {g} model {model} {m} step {step}: {k} long of {tris} triangles, {tall:.0} m tall, {l:.0} m long; own error {own:.2} m; error if coarser {}; {below} finer below", if *error == NEVER { "never".into() } else { format!("{error:.2}") });
        }
    }
}
