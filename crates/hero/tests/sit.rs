//! Heroes on the horse. Their files are not in git: `HEROES=<folder>` says where they are, and without it this does
//! nothing.

use glam::{Quat, Vec3};
use hero::Joint::{FootLeft, FootRight, HandLeft, HandRight};
use hero::{Hero, Motion, Player};
use std::path::Path;

#[test]
fn every_hero_reaches_the_reins_and_the_stirrups() {
    let Ok(folder) = std::env::var("HEROES") else {
        return;
    };
    let read = |p: &Path| Hero::read(&std::fs::read(p).unwrap()).unwrap();
    let folder = Path::new(&folder);
    let mount = read(&folder.join("horse.wshero"));
    let mut seen = 0;
    for entry in std::fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        let name = path.file_name().unwrap().to_string_lossy().into_owned();
        if !name.ends_with(".wshero") || name == "horse.wshero" {
            continue;
        }
        let hero = read(&path);
        seen += 1;
        for speed in [0.0, 1.9, 4.4, 8.6, 14.8] {
            let mut under = Player::new(&mount, 0.0);
            let mut over = Player::new(&hero, 0.0);
            for i in 0..240 {
                let motion = Motion {
                    velocity: Vec3::Z * speed,
                    on_ground: true,
                    ..Default::default()
                };
                under.go(&mount, motion, 1.0 / 60.0);
                let on = under.saddle(&mount, Quat::IDENTITY, speed / 14.8);
                let on = on.unwrap();
                let sits = Some(on);
                over.go(&hero, Motion { sits, ..motion }, 1.0 / 60.0);
                assert!(over.pose().turns.iter().all(|q| q.is_finite()), "{name}");
                // Until then they swing into the saddle.
                if i < 60 {
                    continue;
                }
                let places = over.pose().places(&hero);
                let at = |j| Vec3::from(places[hero.joint(j).unwrap()].translation);
                // Short arms hold the reins nearer to the saddle, anywhere on the strap.
                let knot = on.seat.transform_point3(Vec3::new(0.0, 0.1, 0.14));
                for (hand, rein) in [HandLeft, HandRight].into_iter().zip(on.reins) {
                    let (hand, strap) = (at(hand), knot - rein);
                    let part = (hand - rein).dot(strap) / strap.length_squared();
                    let off = hand.distance(rein + strap * part.clamp(0.0, 1.0));
                    assert!(off < 0.1, "{name} at {speed}: hand {off} m from its rein");
                }
                // The lamplighter's legs are too short.
                let leg = if name.starts_with("lamp") { 0.45 } else { 0.2 };
                for (foot, tread) in [FootLeft, FootRight].into_iter().zip(on.stirrups) {
                    let off = at(foot).distance(tread);
                    assert!(
                        off < leg,
                        "{name} at {speed}: foot {off} m from its stirrup"
                    );
                }
            }
        }
    }
    assert!(seen > 0);
}
