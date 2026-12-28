//! `singles <pack>`: things that stand only a few times, and how far their place is from their middle.
use cook::scene::{sets, sources};
use std::collections::BTreeMap;
fn main() {
    let pack = cook::wspack::Pack::read(&std::fs::read(std::env::args().nth(1).unwrap()).unwrap()).unwrap();
    let (src, all) = (sources(&pack).unwrap(), sets(&pack).unwrap());
    let mut by: BTreeMap<String, [f32; 6]> = BTreeMap::new();
    let mut off: BTreeMap<String, (usize, f32)> = BTreeMap::new();
    for s in &all {
        let (r, n) = (&src[s.mesh], s.list.len());
        let half = (r.max - r.min).length() / 2.0;
        let middle = (r.max + r.min) / 2.0;
        let far = s.list.iter().map(|p| p.to.matrix3.mul_vec3(middle).length()).fold(0.0, f32::max);
        let m = &pack.json.materials[s.material];
        let what = format!("{:?} {:>8} x{} {}", s.far, format!("{:?}", s.leave.map(|l| l[1])), if n < 4 { "1-3" } else if n < 20 { "4-19" } else { "20+" }, if s.mover.is_some() { "moves" } else { "" });
        let e = by.entry(what).or_default();
        *e = [e[0] + 1.0, e[1] + r.tris.len() as f32, e[2] + (n * r.tris.len()) as f32, e[3].max(half), e[4] + half, e[5].max(far)];
        if far > half + 5.0 && s.far == cook::wspack::Far::None {
            let o = off.entry(format!("{} ({})", m.name, pack.json.meshes[s.mesh].name.split(' ').next().unwrap())).or_default();
            *o = (o.0 + 1, o.1.max(far));
        }
    }
    println!("{:<34} {:>7} {:>9} {:>10} {:>7} {:>6} {:>7}", "", "sets", "triangles", "as copies", "widest", "mean", "off");
    for (k, v) in by { println!("{k:<34} {:>7} {:>9} {:>10} {:>7.1} {:>6.1} {:>7.1}", v[0], v[1], v[2], v[3], v[4] / v[0], v[5]); }
    println!("sets that leave and whose place is outside of them:");
    for (k, v) in off.iter().take(60) { println!("{:>6} up to {:>6.1} m  {k}", v.0, v.1); }
}
