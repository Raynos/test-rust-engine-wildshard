//! Writes how heroes sit on a mount, for a program that draws them: `sits <mount.wshero> <hero.wshero>...` prints a
//! line for each hero and moment, with the matrices of the mount's bones and then the hero's.

use glam::{Quat, Vec3};
use hero::{Drive, Hero, MOST_BONES, Matrix, Motion, Player};

fn main() {
    let mut files = std::env::args().skip(1);
    let read = |name: &str| Hero::read(&std::fs::read(name).expect(name)).expect(name);
    let mount = read(&files.next().expect("the mount's file"));
    let mut paces: Vec<f32> = (mount.clips.iter())
        .filter(|c| c.drive == Drive::Stride)
        .map(|c| c.speed)
        .collect();
    paces.sort_by(f32::total_cmp);
    // Boats and ships have fewer than legs do.
    let [walk, trot, canter, gallop] = [0, 1, 2, 3].map(|i| paces[i.min(paces.len() - 1)]);
    for name in files {
        let hero = read(&name);
        for (case, speed, up, secs) in [
            ("stand", 0.0, 0.0, 2.0),
            ("walk", walk, 0.0, 2.2),
            ("trot", trot, 0.0, 2.1),
            ("canter", canter, 0.0, 2.0),
            ("gallop", gallop, 0.0, 2.05),
            ("gallop2", gallop, 0.0, 2.25),
            ("jump", canter, 5.0, 2.0),
        ] {
            let (mut under, mut over) = (Player::new(&mount, 0.0), Player::new(&hero, 0.0));
            let dt = 1.0 / 120.0;
            for i in 0..(secs / dt) as u32 {
                let left = secs - i as f32 * dt;
                let rises = up > 0.0 && left < 0.15;
                let motion = Motion {
                    velocity: Vec3::new(0.0, if rises { up } else { 0.0 }, speed),
                    on_ground: !rises,
                    ..Default::default()
                };
                under.go(&mount, motion, dt);
                let sits = under.saddle(&mount, Quat::IDENTITY, speed / gallop);
                over.go(&hero, Motion { sits, ..motion }, dt);
            }
            let print = |p: &Player, h: &Hero| {
                let mut out = [Matrix::default(); MOST_BONES];
                p.matrices(h, &mut out);
                let all = out[..h.bones.len()].iter().flatten().flatten();
                all.map(|v| format!("{v:.5}")).collect::<Vec<_>>().join(" ")
            };
            println!(
                "{name}\t{case}\t{}\t{}",
                print(&under, &mount),
                print(&over, &hero)
            );
        }
    }
}
