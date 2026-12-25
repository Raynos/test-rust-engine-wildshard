//! `openings <zone file> [<model> <x> <y> <z> <metres>]`: runs the check for gaps on the steps of a finished file, each group
//! from the distance where it hands over, and says where one opens. With a place, only the groups of that model near it.
//! The cook knows which triangles belong to something narrow. A file doesn't, so here every triangle that is no loose leaf counts.
use format::{Shard, types::cluster_flags};
use glam::Vec3;
use std::collections::BTreeMap;

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&a[0]).unwrap();
    let file = if Shard::parse(&file).and_then(|s| s.decode_all_pages()).is_ok() { file } else { cook::back::back(&file).unwrap() };
    let s = Shard::parse(&file).unwrap();
    let pages = s.decode_all_pages().unwrap();
    let mut words = vec![0u128; pages.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(&pages);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    let number = |k: usize| a.get(k).map(|n| n.parse::<f32>().unwrap());
    let place = number(5).map(|far| (number(1).unwrap() as u16, Vec3::new(number(2).unwrap(), number(3).unwrap(), number(4).unwrap()), far));
    // By group: each triangle as it is, and as it is where the next step takes over. In grid steps, as the cook has them.
    let mut groups: BTreeMap<u32, [Vec<[Vec3; 3]>; 2]> = BTreeMap::new();
    for (i, _) in s.tables.pages.iter().enumerate().filter(|(_, e)| e.kind == format::page_kind::GEOMETRY) {
        let p = format::Page::parse(&bytes[i * format::PAGE_SIZE..][..format::PAGE_SIZE]).unwrap();
        for c in p.clusters {
            let Some(g) = s.tables.groups.get(c.group).filter(|_| c.flags & cluster_flags::LOOSE == 0) else { continue };
            let model = &s.tables.models[g.model as usize];
            assert_eq!((c.grid_log2 as i32, c.origin), (model.grid_log2, model.origin));
            if place.is_some_and(|(m, at, far)| m != g.model || at.distance(Vec3::from(c.center)) > far + c.radius) {
                continue;
            }
            let [own, to] = groups.entry(c.group).or_default();
            for t in &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                let q = [t[0], t[1], t[2]].map(|k| &p.points[c.first_point as usize + k as usize]);
                let at = |v: &format::Point| Vec3::from(v.pos().map(|x| x as f32));
                own.push(q.map(at));
                to.push(q.map(|v| at(&p.points[v.target() as usize])));
            }
        }
    }
    let (mut found, mut near, count) = (0, 0, groups.len());
    for (g, [own, to]) in groups {
        let group = s.tables.groups.get(g).unwrap();
        let model = &s.tables.models[group.model as usize];
        let step = 2f32.powi(-model.grid_log2);
        if !(group.error > 0.0 && group.error < 1e6) {
            continue;
        }
        let looks = cook::gaps::Looks::default();
        let list = cook::gaps::gaps(&own, &to, &vec![true; own.len()], group.error / step / 1.7, 0.5, &looks);
        if list.is_empty() {
            continue;
        }
        found += 1;
        near += looks.too_near() as usize;
        let how = if looks.too_near() { ", found only by the look from too near for one picture" } else { "" };
        let corners = || list.iter().flat_map(|&t| own[t as usize]).map(|p| Vec3::from(model.origin) + p * step);
        let (lo, hi) = corners().fold((Vec3::MAX, Vec3::MIN), |r, p| (r.0.min(p), r.1.max(p)));
        let from = group.error * format::lod::K_OVER_LIMIT;
        println!("model {} group {g}: {} triangles at {:.2} .. {:.2}, error {} m, seen from {from:.1} m on{how}", group.model, list.len(), lo, hi, group.error);
    }
    println!("{found} of {count} groups open a gap, {near} of them such as the look from too near for one picture finds");
}
