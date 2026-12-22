//! `tiles files..`: texture tiles and near pages that the groups in a picture ask for by today's rule, all round, in view and seen.
use probe::draw::*;
use probe::{View, Walker, kind, read};
use std::collections::HashSet;
use stream::pos::box_dist;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    let z: Vec<_> = a.iter().map(|p| read(p)).collect();
    let w = World::new(&a);
    let mut walk = Walker::new(&z);
    println!(
        "height | tiles by today's rule: all round, view | of seen groups | near pages within 240 m: all round, view, of seen groups"
    );
    for (x, zz, yaw) in [(40.0f32, 25.0f32, 0.3f32), (1700.0, -1100.0, 2.4)] {
        for h in [2.0f32, 30.0, 100.0, 400.0, 1667.0] {
            let ground = w.files[w.cells[((zz / 562.5).round() as i32 + 40) as usize * 81
                + ((x / 562.5).round() as i32 + 40) as usize]
                .2]
                .ground;
            let at = [x, ground + h, zz];
            let pitch = if h < 10.0 {
                0.0
            } else if h < 200.0 {
                -0.15
            } else {
                -0.4
            };
            w.draw(Cam { at, yaw, pitch }, 1.0);
            let see = w.groups();
            let view = View::new(yaw, pitch, 1.547, 0.0);
            let mut t: [HashSet<(u32, u32)>; 3] = Default::default();
            let mut near = [0u32; 3];
            walk.wanted(&z, at.map(f64::from), 40, 1.0, |cell, k, g, d, p| {
                let q = &z[k].g[g as usize];
                let inn = view.sees(p, &q.bx);
                let seen = see.contains_key(&(cell as usize, g));
                for (n, on) in [true, inn, seen].into_iter().enumerate() {
                    if !on {
                        continue;
                    }
                    for &(b, reach, c) in &q.tex {
                        if d < reach {
                            for i in 0..c {
                                t[n].insert((cell, (b & 0xFFFFFF) + i));
                            }
                        }
                    }
                    if d < 240.0 {
                        near[n] += q.near;
                    }
                }
            });
            println!(
                "{h:5.0} | {} {} | {} = {:.0} MB | {} {} {} = {:.0} MB",
                t[0].len(),
                t[1].len(),
                t[2].len(),
                t[2].len() as f64 * 0.016384,
                near[0],
                near[1],
                near[2],
                near[2] as f64 * 0.016384
            );
        }
    }
    let _ = (kind(0, 0, 1), box_dist([0.0; 3], &[0.0; 6]));
}
