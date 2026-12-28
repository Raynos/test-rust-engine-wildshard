//! `ray <pack> x y z dx dy dz [more rays]`: what a ray meets in a pack, nearest first: mesh, material, distance.
use cook::scene::{sets, sources};
use glam::Vec3;
fn main() {
    let args: Vec<String> = std::env::args().collect();
    let pack = cook::wspack::Pack::read(&std::fs::read(&args[1]).unwrap()).unwrap();
    let (src, all) = (sources(&pack).unwrap(), sets(&pack).unwrap());
    let v: Vec<f32> = args[2..].iter().map(|a| a.parse().unwrap()).collect();
    for r in v.as_chunks::<6>().0 {
        let (o, d) = (Vec3::from_slice(r), Vec3::from_slice(&r[3..]).normalize());
        let mut hits: Vec<(f32, String)> = vec![];
        for s in &all {
            let m = &src[s.mesh];
            let (mid, half) = ((m.min + m.max) / 2.0, (m.max - m.min).length() / 2.0);
            for p in &s.list {
                let big = p.to.matrix3.x_axis.length().max(p.to.matrix3.y_axis.length()).max(p.to.matrix3.z_axis.length());
                let c = p.to.transform_point3(mid) - o;
                if (c - d * c.dot(d)).length() > half * big { continue; }
                let back = p.to.inverse();
                let (a, b) = (back.transform_point3(o), back.transform_vector3(d));
                for t in &m.tris {
                    let q = t.map(|i| m.pos[i as usize]);
                    let (e, f) = (q[1] - q[0], q[2] - q[0]);
                    let h = b.cross(f);
                    let k = e.dot(h);
                    if k.abs() < 1e-12 { continue; }
                    let w = a - q[0];
                    let u = w.dot(h) / k;
                    let x = w.cross(e);
                    let g = b.dot(x) / k;
                    let at = f.dot(x) / k;
                    if u >= 0.0 && g >= 0.0 && u + g <= 1.0 && at > 0.02 {
                        hits.push((at, format!("{} ({}) {:?} leave {:?} casts {}", pack.json.meshes[s.mesh].name, pack.json.materials[s.material].name, s.far, s.leave, s.casts)));
                    }
                }
            }
        }
        hits.sort_by(|a, b| a.0.total_cmp(&b.0));
        println!("from {o} along {d}: {} hits", hits.len());
        for (t, n) in hits.iter().take(8) { println!("  {t:8.2} m  {n}"); }
    }
}
