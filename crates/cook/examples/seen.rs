//! `seen <in.wspack> <eye x,y,z> <look x,y,z> <up and down in degrees> <width x height> <sun x,y,z> <pixel x,y>..`: which of the
//! author's things a camera sees at a pixel of its picture, and all that stands between that place and the sun.
use glam::{Affine3A, Mat3A, Vec3, Vec3A};
fn numbers(s: &str) -> Vec<f32> {
    s.split([',', 'x']).filter_map(|v| v.parse().ok()).collect()
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&args[0])?;
    let pack = cook::wspack::Pack::read(&file)?;
    let [eye, look, sun] = [1, 2, 5].map(|i| Vec3::from_slice(&numbers(&args[i])));
    let (half, size) = ((args[3].parse::<f32>()?.to_radians() / 2.0).tan(), numbers(&args[4]));
    let (look, sun) = (look.normalize(), sun.normalize());
    let right = look.cross(Vec3::Y).normalize();
    let up = right.cross(look);
    let mut shapes = Vec::new();
    for m in &pack.json.meshes {
        let pos = pack.vectors::<3>(m.pos, "pos")?;
        let tris: Vec<[Vec3; 3]> = pack.indices(m.idx, "index")?.as_chunks::<3>().0.iter().map(|t| t.map(|v| Vec3::from_array(pos[v as usize]))).collect();
        shapes.push(cook::bvh::Bvh::new(&tris));
    }
    let mut copies = Vec::new();
    for (n, o) in pack.json.instances.iter().enumerate().filter(|o| o.1.space == 0) {
        for m in pack.vectors::<12>(o.xf, "xf")? {
            let c = |k: usize| Vec3A::new(m[k], m[k + 4], m[k + 8]);
            let to = Affine3A { matrix3: Mat3A::from_cols(c(0), c(1), c(2)), translation: c(3) };
            if to.matrix3.determinant().abs() > 1e-12 {
                copies.push((n, to.inverse()));
            }
        }
    }
    let hits = |from: Vec3, dir: Vec3, far: f32| {
        let mut all: Vec<(f32, usize)> = copies.iter().filter_map(|(n, to)| {
            let mesh = pack.json.instances[*n].mesh;
            shapes[mesh].first(to.transform_point3(from), to.transform_vector3(dir), far).map(|t| (t, *n))
        }).collect();
        all.sort_by(|a, b| a.0.total_cmp(&b.0));
        all
    };
    let name = |n: usize| {
        let o = &pack.json.instances[n];
        let m = &pack.json.materials[o.material];
        format!("{} [{} {:?}] gone {:?}{}", pack.json.meshes[o.mesh].name, m.name, m.alpha, o.gone, if o.casts == Some(false) { " casts none" } else { "" })
    };
    for at in &args[6..] {
        let p = numbers(at);
        let (x, y) = ((p[0] + 0.5) / size[0] * 2.0 - 1.0, 1.0 - (p[1] + 0.5) / size[1] * 2.0);
        let dir = (look + right * (x * half * size[0] / size[1]) + up * (y * half)).normalize();
        println!("== {at}");
        let there = hits(eye, dir, 2000.0);
        there.iter().take(4).for_each(|h| println!("  sees {:.2} m at {:.2}: {}", h.0, eye + dir * h.0, name(h.1)));
        let Some(first) = there.first() else { continue };
        let from = eye + dir * (first.0 - 0.03);
        let mut last = String::new();
        for h in hits(from, sun, 2000.0) {
            let n = name(h.1);
            if n != last {
                println!("    sun {:.1} m: {n}", h.0);
            }
            last = n;
        }
    }
    Ok(())
}
