//! `crowded <file.large.wshard> [group]`: where more than eight lamps reach a cluster, so that the renderer leaves some
//! out. How many such clusters there are by their size, and for one group what stands where and which lamps reach it.
use format::types::page_kind;
use format::zone::half;
use format::{PAGE_SIZE, Page, Shard};
use glam::{Quat, Vec3};
use std::collections::BTreeMap;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&args[0])?;
    let only: Option<u32> = args.get(1).map(|v| v.parse()).transpose()?;
    let s = Shard::parse(&file)?;
    let bytes = s.decode_all_pages()?;
    let t = &s.tables;
    let groups: Vec<format::Group> = t.groups.iter().copied().collect();
    let page = |i: usize| &bytes[i * PAGE_SIZE..][..PAGE_SIZE];
    // By model: where its copies stand.
    let mut copies: BTreeMap<u32, Vec<(Vec3, Quat, Vec3)>> = BTreeMap::from([(0, vec![(Vec3::ZERO, Quat::IDENTITY, Vec3::ONE)])]);
    for (i, e) in t.pages.iter().enumerate().filter(|p| p.1.kind == page_kind::INSTANCES) {
        let _ = e;
        let (runs, list) = Page::parse_instances(page(i))?;
        for r in runs {
            for i in &list[r.first as usize..][..r.count as usize] {
                let [x, y, z] = i.rot.map(|v| v as f32 / 32767.0);
                let turn = Quat::from_xyzw(x, y, z, (1.0 - x * x - y * y - z * z).max(0.0).sqrt());
                copies.entry(r.model as u32).or_default().push((i.pos.into(), turn, Vec3::from(i.scale.map(half::decode))));
            }
        }
    }
    let mut by_size: BTreeMap<u32, [usize; 2]> = BTreeMap::new();
    for (i, _) in t.pages.iter().enumerate().filter(|p| p.1.kind == page_kind::GEOMETRY) {
        for (k, c) in Page::parse(page(i))?.clusters.iter().enumerate() {
            let g = &groups[c.group as usize];
            for (at, turn, scale) in copies.get(&(g.model as u32)).into_iter().flatten() {
                let (ball, r) = (*at + *turn * (Vec3::from(c.center) * *scale), c.radius * scale.abs().max_element());
                let near: Vec<usize> = (0..s.lights.len()).filter(|&l| Vec3::from(s.lights[l].pos).distance(ball) < s.lights[l].range + r).collect();
                if near.len() <= 8 {
                    continue;
                }
                let size = by_size.entry((r.log2().max(0.0).ceil()) as u32).or_default();
                size[0] += 1;
                size[1] = size[1].max(near.len());
                if only == Some(c.group) {
                    println!("group {} (model {}, error {}), cluster {k} of its page: {ball:.1}, radius {r:.1}, space {}, material {}, {} lamps", c.group, g.model, g.error, c.space, c.material, near.len());
                    for l in near {
                        let q = &s.lights[l];
                        println!("    lamp {l} at {:.1?}, {:.1} m off the ball, range {:.1}, colour {:.1?}, space {}", q.pos, Vec3::from(q.pos).distance(ball) - r, q.range, q.color, q.space);
                    }
                }
            }
        }
    }
    for (size, [n, most]) in by_size {
        println!("clusters of at most {} m with more than eight: {n}, at most {most} lamps", 1u32 << size);
    }
    Ok(())
}
