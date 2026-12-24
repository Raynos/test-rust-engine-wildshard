//! What heroes learn from others: `cargo run --release -p hero --example learns -- moves.wshero hero.wshero ...`
//!
//! Prints for each hero and clip how far hands and feet are from the teacher's, and how high the body lies over its
//! feet. With POSES=<file> it also writes the matrices of some moments, for whoever draws them.

use glam::Vec3;
use hero::{Hero, Joint, MOST_BONES, Matrix, Pose};
use std::fmt::Write;

const ENDS: [Joint; 6] = [
    Joint::Hips,
    Joint::Head,
    Joint::HandLeft,
    Joint::HandRight,
    Joint::FootLeft,
    Joint::FootRight,
];

fn main() {
    let mut args = std::env::args().skip(1);
    let read = |name: &str| std::fs::read(name).unwrap_or_else(|e| panic!("{name}: {e}"));
    let moves = args.next().expect("moves.wshero");
    let moves = Hero::read_all(&read(&moves)).expect("the moves");
    let mut poses = String::new();
    for name in args {
        let mut hero = Hero::read(&read(&name)).expect("a hero");
        let began = std::time::Instant::now();
        let learnt: usize = moves.iter().map(|m| hero.learn(m)).sum();
        let ms = began.elapsed().as_secs_f64() * 1e3;
        println!("{}: {learnt} clips learnt in {ms:.2} ms", hero.name);
        for of in &moves {
            for (i, clip) in of.clips.iter().enumerate() {
                let own = hero.clip(&clip.name).expect("learnt");
                let mut off = [0.0f32; ENDS.len()];
                let (mut low, mut high) = (f32::MAX, f32::MIN);
                for s in 0..clip.samples {
                    let there = Pose::at(of, i, s as f32).places(of);
                    let pose = Pose::at(&hero, own, s as f32);
                    let here = pose.places(&hero);
                    for (far, joint) in off.iter_mut().zip(ENDS) {
                        let (Some(a), Some(b)) = (hero.joint(joint), of.joint(joint)) else {
                            continue;
                        };
                        let (a, b) = (here[a].translation, there[b].translation);
                        *far = far.max(Vec3::from(a - b).length());
                        (low, high) = (low.min(a.y), high.max(a.y));
                    }
                    if s % (clip.samples / 4).max(1) == 0 {
                        let mut out = [Matrix::default(); MOST_BONES];
                        pose.matrices(&hero, &mut out);
                        write!(poses, "{name}\t{}\t{s}\t", clip.name).unwrap();
                        for v in out[..hero.bones.len()].iter().flatten().flatten() {
                            write!(poses, "{v:.5} ").unwrap();
                        }
                        poses.push('\n');
                    }
                }
                println!(
                    "  {:8} hips, head, hands and feet off by {off:.2?} m, between {low:.2} and {high:.2} m",
                    clip.name
                );
            }
        }
    }
    if let Ok(to) = std::env::var("POSES") {
        std::fs::write(to, poses).expect("the poses");
    }
}
