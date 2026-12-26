//! Trial: `hitwho <in.wspack> x,y,z x,y,z;...`: what each ray (eye, then directions) meets first, by name. Everything counts, also what throws no shadow.
use glam::Vec3;
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let v = |s: &str| {
        let n: Vec<f32> = s.split(',').map(|x| x.parse().unwrap_or(0.0)).collect();
        Vec3::new(n[0], n[1], n[2])
    };
    let file = std::fs::read(&a[0])?;
    let pack = cook::wspack::Pack::read(&file)?;
    let (src, sets, eye) = (
        cook::scene::sources(&pack)?,
        cook::scene::sets(&pack)?,
        v(&a[1]),
    );
    for r in a[2].split(';') {
        let d = v(r).normalize();
        let mut hits: Vec<(f32, String)> = vec![];
        for s in &sets {
            let m = &src[s.mesh];
            for l in &s.list {
                let (o, w) = (
                    l.to.inverse().transform_point3(eye),
                    l.to.inverse().transform_vector3(d),
                );
                let (x, y) = ((m.min - o) / w, (m.max - o) / w);
                if x.min(y).max_element().max(0.0) > x.max(y).min_element() {
                    continue;
                }
                let mut best = f32::MAX;
                for t in &m.tris {
                    let [p, q, r] = t.map(|v| m.pos[v as usize]);
                    let (e, f) = (q - p, r - p);
                    let h = w.cross(f);
                    let det = e.dot(h);
                    if det.abs() < 1e-12 {
                        continue;
                    }
                    let g = o - p;
                    let u = g.dot(h) / det;
                    let c = g.cross(e);
                    let k = w.dot(c) / det;
                    let t = f.dot(c) / det;
                    if u >= 0.0 && k >= 0.0 && u + k <= 1.0 && t > 0.01 {
                        best = best.min(t);
                    }
                }
                if best < f32::MAX {
                    hits.push((
                        best,
                        format!(
                            "{} / {} (space {}, mover {})",
                            pack.json.meshes[s.mesh].name,
                            pack.json.materials[s.material].name,
                            s.space,
                            s.mover.is_some()
                        ),
                    ));
                }
            }
        }
        hits.sort_by(|a, b| a.0.total_cmp(&b.0));
        println!("ray {r}");
        for (t, n) in hits.iter().take(5) {
            let p = eye + d * *t;
            println!("   {t:7.1} m at {:.0} {:.0} {:.0}: {n}", p.x, p.y, p.z);
        }
    }
    Ok(())
}
