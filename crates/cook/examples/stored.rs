//! `stored <zone file> <out.bin> <least error> <most error> [models]`: what the points of the zone's own shape keep (or of its models, each once), for the steps
//! that are drawn between these errors in metres. For each triangle: from, to (metres), material and flags as u32, and for
//! each corner its place (3 x f32), then a byte each: r, g, b, a, sun, sky and the two numbers of its normal.
use format::{Shard, lod::K_OVER_LIMIT};

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&a[0]).unwrap();
    let file = if Shard::parse(&file).and_then(|s| s.decode_all_pages()).is_ok() { file } else { cook::back::back(&file).unwrap() };
    let s = Shard::parse(&file).unwrap();
    let pages = s.decode_all_pages().unwrap();
    let mut words = vec![0u128; pages.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(&pages);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    let until = |g: u32| s.tables.groups.get(g).map_or(0.0, |g| g.error);
    let [least, most] = [2, 3].map(|i: usize| a[i].parse::<f32>().unwrap());
    let models = a.get(4).is_some_and(|a| a == "models");
    let (mut out, mut n, mut painted) = (Vec::new(), 0, 0);
    for (i, _) in s.tables.pages.iter().enumerate().filter(|(_, e)| e.kind == format::page_kind::GEOMETRY) {
        let p = format::Page::parse(&bytes[i * format::PAGE_SIZE..][..format::PAGE_SIZE]).unwrap();
        for c in p.clusters {
            if s.tables.groups.get(c.group).is_none_or(|g| (g.model != 0) != models) || until(c.group) < least || until(c.source) > most {
                continue;
            }
            painted += if c.material == u16::MAX { c.point_count as usize } else { 0 };
            let scale = 2f32.powi(-(c.grid_log2 as i32));
            for t in &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                n += 1;
                for v in [until(c.source), until(c.group)] {
                    out.extend((v * K_OVER_LIMIT).to_le_bytes());
                }
                out.extend((c.material as u32).to_le_bytes());
                out.extend(c.flags.to_le_bytes());
                for &k in &t[..3] {
                    let q = &p.points[c.first_point as usize + k as usize];
                    let at = q.pos();
                    for x in 0..3 {
                        out.extend((c.origin[x] + at[x] as f32 * scale).to_le_bytes());
                    }
                    out.extend(q.color());
                    out.extend(q.light());
                    out.extend(q.normal().map(|n| n as u8));
                }
            }
        }
    }
    std::fs::write(&a[1], out).unwrap();
    println!("{n} triangles, {painted} points that keep their look themselves");
}
