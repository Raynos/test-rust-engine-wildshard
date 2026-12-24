//! Writes how heroes hold on while they climb, for a program that draws them: `holds <hero.wshero>...` prints a line
//! for each hero and moment: name, moment, metres to the edge ahead and up, and the matrices of the bones.

use glam::Vec2;
use hero::{Climb, Hero, Holds, MOST_BONES, Matrix, Motion, Player};

fn main() {
    for name in std::env::args().skip(1) {
        let hero = Hero::read(&std::fs::read(&name).expect("a file")).expect("a hero");
        let edge = |ahead: f32, up: f32| (ahead, Holds::Edge(up));
        for (case, (ahead, holds)) in [
            ("edge 2.1", edge(0.33, 2.1)),
            ("edge 1.7", edge(0.33, 1.7)),
            ("edge 1.3", edge(0.33, 1.3)),
            ("edge 1.0", edge(0.33, 1.0)),
            ("edge 0.7", edge(0.33, 0.7)),
            ("edge 0.45", edge(0.33, 0.45)),
            ("edge 0.2", edge(0.29, 0.2)),
            ("edge 0.05", edge(0.15, 0.05)),
            ("rungs 0", (0.31, Holds::Rungs(3.0))),
            ("rungs 1", (0.31, Holds::Rungs(3.15))),
            ("rungs 2", (0.31, Holds::Rungs(3.3))),
            ("rungs 3", (0.31, Holds::Rungs(3.45))),
            ("wall up", (0.31, Holds::Wall(Vec2::new(0.0, 2.5)))),
            ("wall aside", (0.31, Holds::Wall(Vec2::new(2.2, 0.0)))),
        ] {
            let mut p = Player::new(&hero, 0.0);
            let climb = Some(Climb {
                yaw: 0.0,
                ahead,
                holds,
            });
            for _ in 0..50 {
                let motion = Motion {
                    climb,
                    ..Default::default()
                };
                p.go(&hero, motion, 1.0 / 60.0);
            }
            let mut out = [Matrix::default(); MOST_BONES];
            p.matrices(&hero, &mut out);
            let all = out[..hero.bones.len()].iter().flatten().flatten();
            let all: Vec<String> = all.map(|v| format!("{v:.5}")).collect();
            let up = if let Holds::Edge(up) = holds {
                up
            } else {
                -1.0
            };
            println!("{name}\t{case}\t{ahead}\t{up}\t{}", all.join(" "));
        }
    }
}
