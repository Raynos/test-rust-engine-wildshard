//! The simplifier alone, on the finest shapes of a finished large file, by the old rules and the new ones.
//!
//! `lab <large.wshard> <model> <x> <y> <z> <half> [<model> <x> ...]`: whatever has a corner in a box around each place goes
//! through steps of twice the error each, every step made of the one before, as the cook does. It has no groups, so
//! nothing is held at their borders: this says what the rules do to a shape and not what a file will hold.
use cook::mesh::{Mesh, Surface, Vert};
use cook::simplify::{Goal, plain, simplify};
use cook::thin::{Source, Step, looked_at};
use glam::Vec3;

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let (levels, _) = cook::levels::read(&std::fs::read(&a[0]).unwrap()).unwrap();
    for at in a[1..].chunks(5) {
        let n: Vec<f32> = at.iter().map(|v| v.parse().unwrap()).collect();
        let (model, mid, half) = (n[0] as u32, Vec3::new(n[1], n[2], n[3]), n[4]);
        let (lo, hi) = (mid - half, mid + half);
        let near = |t: &[Vec3; 3]| t.iter().any(|p| p.cmpge(lo).all() && p.cmple(hi).all());
        let parts = levels.iter().filter(|l| l.model == model && l.from <= 0.0 && looked_at(l));
        let tris: Vec<([Vec3; 3], [[u8; 4]; 3])> = parts.flat_map(|l| l.tris.iter().copied().zip(l.colors.iter().copied())).filter(|t| near(&t.0)).collect();
        let fine: Vec<[Vec3; 3]> = tris.iter().map(|t| t.0).collect();
        // Steps of the cook's own grid, a 512th of a metre here.
        const STEP: f32 = 1.0 / 512.0;
        let zero = fine.iter().flatten().fold(Vec3::MAX, |a, b| a.min(*b)) - 1.0;
        let corner = |p: Vec3, c: [u8; 4]| Vert { color: c, ..plain(((p - zero) / STEP).round().as_uvec3().to_array()) };
        let source = Source::new(&fine);
        println!("model {model} at {mid}, {} triangles", fine.len());
        for parts in [false, true] {
            let mut now: Vec<[Vert; 3]> = tris.iter().map(|t| std::array::from_fn(|k| corner(t.0[k], t.1[k]))).collect();
            let mut line = String::new();
            for k in 0..7 {
                let error = 0.0625 * 2f32.powi(k);
                let mesh = Mesh::build(now.iter().copied());
                let goal = Goal { budget: (error / STEP) as f64, color_tolerance: 0.12, target: None, enough: 0, reach: 0.0, aim: 0, fair: 0, stretch: 1.0, squares: [None; 2], whole: false, carry: true, rough: false, parts, faint: if error > 0.6 { 0.1 } else { 0.05 }, stays: error > 0.6, near: error < 0.6, tells: false, strip: 0.0, own: 0.0, least: 0.0, seen: 0.0, beads: 0.0, together: false, carries: false, ring: false, piece: 1.0 };
                let surfaces = [Surface { material: 0, space: 0, flags: 0 }];
                if let Some(s) = simplify(&mesh, &surfaces, &|_| false, &|_| false, &|_| false, goal) {
                    now = s.tris.iter().map(|t| t.map(|v| Vert { pos: s.pos[v as usize], ..mesh.verts[v as usize] })).collect();
                }
                let drawn: Vec<[Vec3; 3]> = now.iter().map(|t| t.map(|v| Vec3::from(v.pos.map(|c| c as f32)) * STEP + zero)).collect();
                let mut step = Step::default();
                source.look(&drawn, error, model, 1, &mut step);
                let lost = lost(&fine, &drawn, error / 1.7);
                let r = step.ridges.first().map_or(Default::default(), |r| r.1.clone());
                line += &format!("  {error:5.2} m: {:5} tris, {:3}/{:3} broken, ridges {:.1} worst {:3}>1 {:3}>2; lost to the eye {:.1} % from {}\n", now.len(), step.broken, step.parts, r.worst.0, r.over[0], r.over[1], lost.0, lost.1);
                if parts {
                    for b in &step.worst {
                        line += &format!("      {:.3} m wide, {:.3} left, in {} places, {:.2} to {:.2}\n", b.width[0], b.width[1], b.places, b.at, b.to);
                    }
                }
            }
            print!("{}\n{line}", if parts { " new rules" } else { " old rules" });
        }
    }
}

/// How much of what the source covers has nothing drawn within a pixel of it, in hundredths, and from which side that is most.
fn lost(source: &[[Vec3; 3]], drawn: &[[Vec3; 3]], pixel: f32) -> (f32, Vec3) {
    let sides = [Vec3::X, Vec3::Y, Vec3::Z, Vec3::new(1.0, 1.0, 0.0), Vec3::new(1.0, 0.2, 0.0), Vec3::new(0.0, 0.2, 1.0), Vec3::new(1.0, 0.3, 1.0), Vec3::new(1.0, 0.3, -1.0)];
    let mut worst = (0.0, Vec3::ZERO);
    for side in sides {
        let (u, v) = side.normalize().any_orthonormal_pair();
        let cover = |tris: &[[Vec3; 3]]| {
            let mut m = std::collections::HashSet::new();
            for t in tris {
                let p = t.map(|p| glam::Vec2::new(p.dot(u), p.dot(v)) / pixel);
                let (lo, hi) = (p[0].min(p[1]).min(p[2]).floor(), p[0].max(p[1]).max(p[2]).ceil());
                let area = (p[1] - p[0]).perp_dot(p[2] - p[0]);
                for y in lo.y as i32..hi.y as i32 {
                    for x in lo.x as i32..hi.x as i32 {
                        let c = glam::Vec2::new(x as f32 + 0.5, y as f32 + 0.5);
                        if area.abs() > 1e-6 && (0..3).all(|k| (p[(k + 1) % 3] - p[k]).perp_dot(c - p[k]) * area.signum() >= 0.0) {
                            m.insert((x, y));
                        }
                    }
                }
            }
            m
        };
        let (a, b) = (cover(source), cover(drawn));
        let gone = a.iter().filter(|c| !(-1..=1).any(|x| (-1..=1).any(|y| b.contains(&(c.0 + x, c.1 + y))))).count();
        let share = 100.0 * gone as f32 / a.len().max(1) as f32;
        if share > worst.0 {
            worst = (share, side);
        }
    }
    worst
}
