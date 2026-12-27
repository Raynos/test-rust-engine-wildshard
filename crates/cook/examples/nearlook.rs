// nearlook <pack>...: by material, how much its points differ from near in what the bake from 400 m doesn't show.
use cook::{look::{Looks, Spot}, scene, texture::Pictures, wspack::Pack};
use glam::{Mat3, Vec3, Vec4};
fn main() {
    for path in std::env::args().skip(1) {
        let bytes = std::fs::read(&path).unwrap();
        let pack = Pack::read(&bytes).unwrap();
        let src = scene::sources(&pack).unwrap();
        let sets = scene::sets(&pack).unwrap();
        let pictures = Pictures::new(&pack).unwrap();
        let looks = Looks::new(&pack, &pictures).unwrap();
        println!("== {} {}", pack.json.zone.slug, path.rsplit('/').next().unwrap());
        let mut asked = 0;
        for (m, material) in pack.json.materials.iter().enumerate() {
            if material.surface.is_none() || !looks.needs_near(m) { continue; }
            asked += 1;
            let (mut spots, mut points) = (vec![], 0usize);
            for s in sets.iter().filter(|s| s.material == m) {
                let g = &src[s.mesh];
                points += g.pos.len();
                let Some(p) = s.list.first() else { continue };
                let step = (g.pos.len() / 1500).max(1);
                for i in (0..g.pos.len()).step_by(step) {
                    let n = g.nrm.get(i).copied().unwrap_or(Vec3::Y);
                    spots.push((m as u32, Spot {
                        pos: p.to.transform_point3(g.pos[i]), normal: (Mat3::from(p.to.matrix3) * n).normalize_or(Vec3::Y),
                        uv: g.uv.get(i).copied().unwrap_or_default(), uv_size: 0.02,
                        color: g.col.get(i).copied().unwrap_or(Vec4::ONE) * p.tint, extra: g.extra.get(i).copied().unwrap_or_default(),
                        light: [1.0; 2], space: s.space, size: 0.5, origin: p.to.translation.into(),
                    }));
                }
            }
            if spots.is_empty() { continue; }
            let (_, more) = looks.with_near(&spots, &[], |_| true).unwrap();
            let n = more.len() as f32;
            let mean: [f32; 3] = std::array::from_fn(|k| more.iter().map(|m| m[k] as f32).sum::<f32>() / n);
            let off: Vec<f32> = more.iter().map(|m| (0..3).map(|k| (m[k] as f32 - mean[k]).abs()).fold(0.0, f32::max)).collect();
            let over = off.iter().filter(|o| **o > 8.0).count() as f32 / n;
            if over > 0.02 { println!("{:28} {points:8} points, {:3.0} % off by over 6 % of the range, most {:3.0} %; mean {:.0?}", material.name, over * 100.0, off.iter().fold(0f32, |a, b| a.max(*b)) / 1.27, mean); }
        }
        println!("   ({asked} materials whose shader reads the points' colour or extras)");
    }
}
