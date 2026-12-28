//! `few <pack>`: into how many blocks the things that leave and stand few times fall, by the size of a block.
use cook::{scene::{sets, sources}, wspack::{Alpha, Far, Kind, Pack}};
use std::collections::{BTreeMap, BTreeSet};
fn main() {
    let pack = Pack::read(&std::fs::read(std::env::args().nth(1).unwrap()).unwrap()).unwrap();
    let (src, all) = (sources(&pack).unwrap(), sets(&pack).unwrap());
    let mut things = vec![];
    for s in &all {
        let half = (src[s.mesh].max - src[s.mesh].min).length() / 2.0;
        let (n, tris) = (s.list.len(), src[s.mesh].tris.len());
        if s.mover.is_some() || s.kind != Kind::Static || s.far != Far::None || s.leave.is_none() || half > 30.0 || (n - 1) * tris > 96
            || matches!(pack.json.materials[s.material].alpha, Alpha::Blend | Alpha::Add) { continue; }
        for p in &s.list { things.push((s.material, s.leave.unwrap(), p.to.transform_point3((src[s.mesh].min + src[s.mesh].max) / 2.0), half, tris,
            (s.space, s.shade, s.casts, s.soft, s.own_light, src[s.mesh].flat))); }
    }
    let mut by: BTreeMap<(String, i32), (usize, usize, f32)> = BTreeMap::new();
    for t in &things { let e = by.entry((pack.json.materials[t.0].name.clone(), (t.1[1] / 25.0) as i32 * 25)).or_default(); *e = (e.0 + 1, e.1 + t.4, e.2 + t.3); }
    for ((m, d), (n, t, h)) in &by { if *n > 60 { println!("{m:<10} gone from {d:>4} m: {n:>5} things of {:>4} triangles, {:.1} m half", t / n, h / *n as f32); } }
    println!("{} things, {} kinds of flags, {} materials", things.len(), things.iter().map(|t| format!("{:?}", t.5)).collect::<BTreeSet<_>>().len(), things.iter().map(|t| t.0).collect::<BTreeSet<_>>().len());
    for (share, most, step) in [(0.17f32, 30.0f32, 1.125f32), (0.3, 30.0, 1.125), (0.3, 30.0, 1.4), (0.5, 40.0, 1.25), (0.5, 40.0, 1.6), (0.7, 60.0, 1.6), (1.0, 60.0, 2.0)] {
        let mut blocks: BTreeMap<_, Vec<usize>> = BTreeMap::new();
        for (i, t) in things.iter().enumerate() {
            let k = (t.1[1].ln() / step.ln()).ceil();
            let wide = (step.powf(k) * share).clamp(8.0, most);
            blocks.entry((t.0, t.5.0, format!("{:?}", t.5), k as i32, (t.2 / wide).floor().as_ivec3().to_array())).or_default().push(i);
        }
        let (mut before, mut after) = (0f64, 0f64);
        for l in blocks.values() {
            let at = l.iter().map(|&i| things[i].2).sum::<glam::Vec3>() / l.len() as f32;
            let far = l.iter().map(|&i| things[i].1[1] + things[i].2.distance(at)).fold(0.0, f32::max);
            for &i in l { before += things[i].4 as f64 * (things[i].1[1] as f64).powi(2); after += things[i].4 as f64 * (far as f64).powi(2); }
        }
        println!("block {share} of the distance, {most} m at most, steps of {step}: {} blocks, triangles in reach x {:.2}", blocks.len(), after / before);
    }
}
