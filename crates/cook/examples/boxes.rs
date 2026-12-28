//! The boxes that a pack gives as solid whatever is drawn there, one a line: middle, then its three half edges.
//! `boxes zone.wspack out.txt`
use cook::{scene, wspack::Pack};
use glam::Vec3;
use std::io::Write as _;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let bytes = std::fs::read(&args[0]).expect("a pack");
    let pack = Pack::read(&bytes).expect("a good pack");
    let src = scene::sources(&pack).expect("shapes");
    let mut out = std::io::BufWriter::new(std::fs::File::create(&args[1]).expect("a file"));
    let (mut boxes, mut others) = (0, 0);
    for c in pack.json.colliders.iter().filter(|c| c.always) {
        let m = &src[c.mesh];
        let mut at = 0;
        while at < m.tris.len() {
            // A box is 12 triangles on 8 corners in a row, `boxed` of the city's solids.ts.
            let is_box = m.tris.get(at..at + 12).and_then(|t| {
                let low = t.iter().flatten().min()?;
                let all = t.iter().flatten().all(|v| v - low < 8);
                (all && *low as usize + 8 <= m.pos.len()).then_some(*low as usize)
            });
            let Some(low) = is_box else {
                others += 1;
                at += 1;
                continue;
            };
            let p: Vec<Vec3> = m.pos[low..low + 8].to_vec();
            let mid = p.iter().sum::<Vec3>() / 8.0;
            let half = [p[1] - p[0], p[2] - p[0], p[4] - p[0]].map(|v| v * 0.5);
            let n = [mid, half[0], half[1], half[2]]
                .map(|v| format!("{:.4} {:.4} {:.4}", v.x, v.y, v.z));
            writeln!(out, "{}", n.join(" ")).expect("written");
            boxes += 1;
            at += 12;
        }
    }
    println!("{boxes} boxes, {others} other triangles");
}
