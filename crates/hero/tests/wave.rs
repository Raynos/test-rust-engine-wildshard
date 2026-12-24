//! A wave: the hand goes up and down again, near and far off alike, and never when the arm is needed.

use glam::{Quat, Vec3, Vec3A};
use hero::{
    Climb, Hero, Joint, Library, Matrix, Motion, Player, Pose, Saddle, Steps, WAVES, Walker,
};

const DT: f32 = 1.0 / 60.0;

fn read(name: &str) -> Option<Hero> {
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/../../out/heroes");
    let file = std::fs::read(format!("{folder}/{name}.wshero")).ok();
    if file.is_none() {
        println!("no {name} here");
    }
    file.map(|f| Hero::read(&f).unwrap())
}
fn heroes() -> impl Iterator<Item = Hero> {
    ["rook", "spirit", "castaway"].into_iter().filter_map(read)
}

fn stands() -> Motion {
    Motion {
        on_ground: true,
        ..Default::default()
    }
}
fn walks(speed: f32) -> Motion {
    Motion {
        velocity: Vec3::Z * speed,
        ..stands()
    }
}
/// How far the right hand is above its shoulder.
fn high(hero: &Hero, player: &Player) -> f32 {
    let places = player.pose().places(hero);
    let at = |j| places[hero.joint(j).unwrap()].translation.y;
    at(Joint::HandRight) - at(Joint::UpperArmRight)
}

#[test]
fn a_hand_goes_up_and_comes_down_by_itself() {
    for hero in heroes() {
        let (mut waves, mut stays) = (Player::new(&hero, 0.0), Player::new(&hero, 0.0));
        let (mut last, mut fastest) = (high(&hero, &waves), 0.0_f32);
        // How far to its right the hand was, from the elbow.
        let mut sides = [f32::MAX, f32::MIN];
        for i in 0..240 {
            let t = i as f32 * DT;
            let motion = Motion {
                waves: Some(t),
                ..stands()
            };
            waves.go(&hero, motion, DT);
            stays.go(&hero, stands(), DT);
            let now = high(&hero, &waves);
            if i > 0 {
                fastest = fastest.max((now - last).abs() / DT);
            }
            last = now;
            if (0.4..WAVES).contains(&t) {
                assert!(now > 0.15, "{}: {now} at {t}", hero.name);
                let places = waves.pose().places(&hero);
                let at = |j| places[hero.joint(j).unwrap()].translation.x;
                let side = at(Joint::ForearmRight) - at(Joint::HandRight);
                sides = [sides[0].min(side), sides[1].max(side)];
            }
            if t > WAVES + 0.35 {
                assert_eq!(waves.pose().turns, stays.pose().turns);
            }
        }
        println!("{}: the hand rises by {fastest:.1} m/s", hero.name);
        assert!(
            fastest < 9.0 && sides[1] - sides[0] > 0.12,
            "{fastest} {sides:?}"
        );
    }
}

#[test]
fn whoever_needs_the_arm_doesnt_wave() {
    let run = walks(8.0);
    let climb = Motion {
        climb: Some(Climb::reaches(0.0)),
        ..Default::default()
    };
    let swim = Motion {
        swims: Some(false),
        ..Default::default()
    };
    let glide = Motion {
        glides: true,
        velocity: Vec3::new(0.0, -2.0, 6.0),
        ..Default::default()
    };
    for hero in heroes() {
        for motion in [run, climb, swim, glide] {
            let (mut waves, mut plain) = (Player::new(&hero, 0.0), Player::new(&hero, 0.0));
            for i in 0..90 {
                let wave = Some(i as f32 * DT);
                // It begins while they still stand.
                let now = if i < 30 { stands() } else { motion };
                waves.go(&hero, Motion { waves: wave, ..now }, DT);
                plain.go(&hero, now, DT);
            }
            // What they slid out of had the hand up, and that is over too.
            assert_eq!(waves.pose().turns, plain.pose().turns, "{motion:?}");
        }
    }
}

/// Where the bones of one in a crowd are, as the card adds them up.
fn joint_of(hero: &Hero, all: &[Matrix], w: &Walker, joint: Joint) -> Vec3A {
    let (n, b) = (hero.bones.len(), hero.joint(joint).unwrap());
    let rest = hero.bones[b].inverse.inverse().translation;
    let mut at = Vec3A::ZERO;
    for m in w.mix().list() {
        let bone = &all[m.which as usize * n + b];
        let placed = bone.map(|r| Vec3A::new(r[0], r[1], r[2]).dot(rest) + r[3]);
        at += Vec3A::from_array(placed) * m.weight;
    }
    w.turn() * at + Vec3A::from(w.moves())
}

#[test]
fn a_wave_far_off_is_the_wave_nearby() {
    let mount = read("horse");
    let saddle = mount
        .as_ref()
        .and_then(|m| Saddle::of(m, &Pose::idle(m), Quat::IDENTITY, 0.0, 0.0));
    for hero in heroes() {
        let mut library = Library::new(&hero);
        let mut all = Vec::new();
        library.fill(&hero, 0..library.len(), &mut all);
        if let Some(saddle) = &saddle {
            let mut some = Vec::new();
            let first = library.seat(&hero, 0, saddle, &mut some) * hero.bones.len();
            all[first..first + some.len()].copy_from_slice(&some);
        }
        let sits = |fast: f32| {
            saddle.map(|s| Motion {
                sits: Some(Saddle { fast, ..s }),
                ..stands()
            })
        };
        let kinds = [
            ("stands", Some(stands())),
            ("walks", Some(walks(1.4))),
            ("sits", sits(0.0)),
            ("gallops", sits(0.9)),
        ];
        for (name, motion) in kinds.into_iter().filter_map(|(n, m)| Some((n, m?))) {
            let mut far = Walker::new(Steps::new(&hero, 0.0));
            far.on = Some(0);
            let mut near = Player::new(&hero, 0.0);
            let (mut worst, mut sum, mut many) = (0.0_f32, 0.0, 0);
            for i in 0..300 {
                let waves = (i >= 90).then_some((i - 90) as f32 * DT);
                let motion = Motion { waves, ..motion };
                far.go(&hero, &library, motion, DT);
                near.go(&hero, motion, DT);
                let weight: f32 = far.mix().list().iter().map(|m| m.weight).sum();
                assert!((weight - 1.0).abs() < 1e-3, "{weight}");
                if i < 90 {
                    continue;
                }
                let places = near.pose().places(&hero);
                for joint in [Joint::ForearmRight, Joint::HandRight, Joint::HandLeft] {
                    let there = places[hero.joint(joint).unwrap()].translation;
                    let off = joint_of(&hero, &all, &far, joint).distance(there);
                    (worst, sum, many) = (worst.max(off), sum + off, many + 1);
                }
            }
            let mean = sum / many as f32;
            println!(
                "{} {name}: {:.1} cm off, at most {:.1}",
                hero.name,
                mean * 100.0,
                worst * 100.0
            );
            // While an arm goes up it is added up along a straight way and not round its shoulder, and it still
            // swings with the steps.
            assert!(mean < 0.08 && worst < 0.5, "{} {name}", hero.name);
        }
    }
}

/// Who doesn't wave costs nothing and looks as before.
#[test]
fn nobody_waves_without_being_asked() {
    for hero in heroes() {
        let library = Library::new(&hero);
        let mut walker = Walker::new(Steps::new(&hero, 0.0));
        for _ in 0..60 {
            let r = walker.go(&hero, &library, stands(), DT);
            assert_eq!(r.wave.up, 0.0);
            assert!(walker.mix().list().len() <= 2);
        }
    }
}
