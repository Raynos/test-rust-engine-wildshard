//! Every hero on every mount. Their files are not in git: `HEROES=<folder>` says where they are, and without it this does
//! nothing.

use glam::{Quat, Vec3};
use hero::Joint::{FootLeft, FootRight, HandLeft, HandRight};
use hero::{Drive, Hero, Motion, Player};
use std::path::Path;

#[test]
fn every_hero_reaches_the_reins_and_the_stirrups() {
    let Ok(folder) = std::env::var("HEROES") else {
        return;
    };
    let folder = Path::new(&folder);
    let mut seen = 0;
    for mount in ["horse", "camel", "boar", "elk", "boat", "ship"] {
        let file = folder.join(format!("{mount}.wshero"));
        if !file.exists() {
            println!("no {mount} here");
            continue;
        }
        seen += all_sit_on(&read(&file), folder);
    }
    assert!(seen > 0);
}

/// In a boat one sits with the tiller or the sheet in hand, and on a ship one stands at the helm: no reins hang there.
#[test]
fn every_hero_holds_the_boats_and_the_ships_helm() {
    let Ok(folder) = std::env::var("HEROES") else {
        return;
    };
    let folder = Path::new(&folder);
    let mut seen = 0;
    for name in ["boat.wshero", "ship.wshero"] {
        let mount = read(&folder.join(name));
        for entry in std::fs::read_dir(folder).unwrap() {
            let path = entry.unwrap().path();
            let who = path.file_name().unwrap().to_string_lossy().into_owned();
            if !who.ends_with(".wshero") {
                continue;
            }
            let hero = read(&path);
            // Neither another mount nor a post.
            let is_mount = hero.bones.iter().any(|b| b.name == "seat");
            if is_mount || hero.joint(hero::Joint::ThighLeft).is_none() {
                continue;
            }
            seen += 1;
            let mut under = Player::new(&mount, 0.0);
            let mut over = Player::new(&hero, 0.0);
            let mut on = None;
            for _ in 0..120 {
                let motion = Motion {
                    on_ground: true,
                    ..Default::default()
                };
                under.go(&mount, motion, 1.0 / 60.0);
                on = under.saddle(&mount, Quat::IDENTITY, 0.0);
                over.go(&hero, Motion { sits: on, ..motion }, 1.0 / 60.0);
            }
            let on = on.unwrap();
            let places = over.pose().places(&hero);
            let at = |j| Vec3::from(places[hero.joint(j).unwrap()].translation);
            let hands = [HandLeft, HandRight].into_iter().zip(on.reins);
            let hands = hands.map(|(j, to)| at(j).distance(to));
            let feet = [FootLeft, FootRight].into_iter().zip(on.stirrups);
            let feet = feet.map(|(j, to)| at(j).distance(to));
            let (hands, feet) = (hands.fold(0.0, f32::max), feet.fold(0.0, f32::max));
            println!("{who} on {name}: hands {hands:.3} m off, feet {feet:.3} m");
            // The fist is 0.08 m before the wrist.
            assert!(
                hands < 0.12 && feet < 0.5,
                "{who} on {name}: {hands} {feet}"
            );
        }
    }
    assert!(seen > 0);
}

fn read(p: &Path) -> Hero {
    Hero::read(&std::fs::read(p).unwrap()).unwrap()
}

/// How many heroes there are.
fn all_sit_on(mount: &Hero, folder: &Path) -> u32 {
    let mut paces = vec![0.0];
    let strides = mount.clips.iter().filter(|c| c.drive == Drive::Stride);
    paces.extend(strides.map(|c| c.speed));
    let fastest = paces.iter().copied().fold(0.0, f32::max);
    let mut seen = 0;
    for entry in std::fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        let name = path.file_name().unwrap().to_string_lossy().into_owned();
        if !name.ends_with(".wshero") {
            continue;
        }
        let hero = read(&path);
        if hero.bones.iter().any(|b| b.name == "seat") {
            continue;
        }
        seen += 1;
        for speed in paces.iter().copied() {
            let mut under = Player::new(mount, 0.0);
            let mut over = Player::new(&hero, 0.0);
            for i in 0..240 {
                let motion = Motion {
                    velocity: Vec3::Z * speed,
                    on_ground: true,
                    ..Default::default()
                };
                under.go(mount, motion, 1.0 / 60.0);
                let on = under.saddle(mount, Quat::IDENTITY, speed / fastest);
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
                let leg = if name.starts_with("lamp") { 0.5 } else { 0.2 };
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
    seen
}
