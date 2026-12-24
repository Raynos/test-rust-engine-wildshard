//! How well each hero holds on: `hands <hero.wshero>...` prints a row for each. On rungs, how much a hand slips while
//! it should hold still, and how far off the rungs the wrists and the ankles are; on edges, how far off the edge the
//! wrists are.

use glam::Vec3;
use hero::{Climb, Hero, Holds, Joint, Motion, Player};

const DT: f32 = 1.0 / 60.0;

fn places(hero: &Hero, p: &Player, joints: [Joint; 2]) -> Option<[Vec3; 2]> {
    let all = p.pose().places(hero);
    let [a, b] = joints.map(|j| hero.joint(j));
    Some([a?, b?].map(|j| Vec3::from(all[j].translation)))
}

fn main() {
    println!("| hero | m | slip, cm | hands off, cm | feet off, cm | edge, cm |");
    println!("|---|---|---|---|---|---|");
    for name in std::env::args().skip(1) {
        let hero = Hero::read(&std::fs::read(&name).expect("a file")).expect("a hero");
        let short = name.rsplit('/').next().unwrap_or(&name);
        let hands = [Joint::HandLeft, Joint::HandRight];
        let feet = [Joint::FootLeft, Joint::FootRight];
        let mut p = Player::new(&hero, 0.0);
        let go = |p: &mut Player, ahead: f32, holds: Holds| {
            let climb = Some(Climb {
                yaw: 0.0,
                ahead,
                holds,
            });
            let motion = Motion {
                climb,
                ..Default::default()
            };
            p.go(&hero, motion, DT);
        };
        for _ in 0..60 {
            go(&mut p, 0.31, Holds::Rungs(1.0));
        }
        let Some(mut last) = places(&hero, &p, hands) else {
            println!("| {short} | {:.2} | has no hands | | | |", hero.tall);
            continue;
        };
        // Up by two metres, as fast as they climb.
        let step = 3.2 * DT;
        let (mut slip, mut hands_off, mut feet_off) = (0.0f32, 0.0f32, 0.0f32);
        for i in 1..=38 {
            go(&mut p, 0.31, Holds::Rungs(1.0 + step * i as f32));
            let now = places(&hero, &p, hands).unwrap();
            for k in 0..2 {
                let moved = now[k] + Vec3::Y * step - last[k];
                // Half of the time each is on its way.
                if moved.length() < 0.02 {
                    slip = slip.max(moved.length());
                    hands_off = hands_off.max(0.31 - now[k].z);
                }
            }
            for foot in places(&hero, &p, feet).into_iter().flatten() {
                feet_off = feet_off.max(0.31 - foot.z);
            }
            last = now;
        }
        let mut edge = (0.0f32, 0.0);
        for i in 0..=12 {
            let up = 1.9 - 0.075 * i as f32;
            for _ in 0..30 {
                go(&mut p, 0.33, Holds::Edge(up));
            }
            for hand in places(&hero, &p, hands).unwrap() {
                let far = Vec3::new(0.0, hand.y - up, hand.z - 0.33).length();
                if far > edge.0 {
                    edge = (far, up);
                }
            }
        }
        println!(
            "| {short} | {:.2} | {:.1} | {:.1} | {:.1} | {:.1} at {:.2} m |",
            hero.tall,
            slip * 100.0,
            hands_off * 100.0,
            feet_off * 100.0,
            edge.0 * 100.0,
            edge.1,
        );
    }
}
