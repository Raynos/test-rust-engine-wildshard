//! Where the joints of somebody are who sits on a mount: `joints <mount.wshero> <hero.wshero> [part of full speed]`.

use glam::{Quat, Vec3};
use hero::{Hero, Joint, Motion, Player};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let read = |name: &str| Hero::read(&std::fs::read(name).expect(name)).expect(name);
    let (mount, hero) = (read(&args[0]), read(&args[1]));
    let fast = args.get(2).map_or(0.0, |a| a.parse().expect("a number"));
    let (mut under, mut over) = (Player::new(&mount, 0.0), Player::new(&hero, 0.0));
    let most = mount.clips.iter().map(|c| c.speed).fold(0.0, f32::max);
    let motion = Motion {
        velocity: Vec3::Z * most * fast,
        on_ground: true,
        ..Default::default()
    };
    // How far its saddle bends whoever sits on it, at the most.
    let mut bends = 0f32;
    for _ in 0..240 {
        under.go(&mount, motion, 1.0 / 60.0);
        let sits = under.saddle(&mount, Quat::IDENTITY, fast);
        let up = sits.expect("a saddle").seat.transform_vector3(Vec3::Y);
        bends = bends.max(up.z.atan2(up.y));
        over.go(&hero, Motion { sits, ..motion }, 1.0 / 60.0);
    }
    let soles = under.saddle(&mount, Quat::IDENTITY, fast).unwrap().soles;
    println!(
        "bends {bends:.2}, soles {:.2?}",
        soles.map(|s| s.to_scaled_axis())
    );
    let places = over.pose().places(&hero);
    println!("tall {:.2}", hero.tall);
    for joint in [
        Joint::Hips,
        Joint::Spine,
        Joint::Chest,
        Joint::Neck,
        Joint::Head,
        Joint::UpperArmLeft,
        Joint::ForearmLeft,
        Joint::HandLeft,
        Joint::ThighLeft,
        Joint::ShinLeft,
        Joint::FootLeft,
        Joint::ThighRight,
        Joint::ShinRight,
        Joint::FootRight,
    ] {
        if let Some(b) = hero.joint(joint) {
            println!("{joint:?} {:.2}", Vec3::from(places[b].translation));
        }
    }
}
