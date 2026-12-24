//! A crowd's body is a sum of finished moments. It must look like the one that `Player` makes bone by bone.

use glam::{Affine3A, Mat3A, Quat, Vec3, Vec3A};
use hero::{
    COMES, Climb, Hero, Library, MOST_BONES, Matrix, Motion, Player, Pose, Ride, Saddle, Steps,
    Walker,
};

const DT: f32 = 1.0 / 60.0;
const POST: &[u8] = include_bytes!("post.wshero");

fn heroes() -> Vec<Hero> {
    let at = |n: &str| format!("{}/../../out/heroes/{n}.wshero", env!("CARGO_MANIFEST_DIR"));
    let found = ["rook", "spirit", "castaway"].map(|n| std::fs::read(at(n)).ok());
    if found.iter().any(Option::is_none) {
        println!("not all heroes are here, so only the post is tried with those that are");
    }
    let real = found.iter().flatten().map(|f| Hero::read(f).unwrap());
    real.chain([Hero::read(POST).unwrap()]).collect()
}

/// What the card does: `crowd_bones` in crowd.wgsl.
fn added_up(hero: &Hero, all: &[Matrix], w: &Walker) -> Vec<Affine3A> {
    let (n, turn) = (hero.bones.len(), Mat3A::from_quat(w.turn()));
    (0..n)
        .map(|b| {
            let mut m = [[0.0; 4]; 3];
            for t in w.mix().list() {
                let from = &all[t.which as usize * n + b];
                for (to, v) in m.as_flattened_mut().iter_mut().zip(from.as_flattened()) {
                    *to += v * t.weight;
                }
            }
            let column = |c: usize| Vec3A::new(m[0][c], m[1][c], m[2][c]);
            let mut out = Affine3A {
                matrix3: Mat3A::from_cols(column(0), column(1), column(2)),
                translation: column(3),
            };
            if hero.bones[b].name.starts_with("board") {
                out.translation += Vec3A::from(COMES * w.board().0);
            }
            out.matrix3 = turn * out.matrix3;
            out.translation = turn * out.translation + Vec3A::from(w.moves());
            out
        })
        .collect()
}

/// Everything one does in 40 seconds: all speeds, turns, three jumps, a glide, a pull over an edge, on and off a
/// board, and a swim with a dive.
fn day() -> impl Iterator<Item = Motion> {
    let (mut speed, mut yaw) = (0.0_f32, 0.0_f32);
    (0..40 * 60).map(move |i| {
        let now = i as f32 * DT;
        let want = [0.0, 2.0, 4.0, 6.6, 10.0, 10.0, 5.0, 0.0, 0.0, 5.0][now as usize / 2 % 10];
        speed += (want - speed) * 0.15;
        yaw += DT * [0.0, 0.0, 1.5, 0.0, -1.5][now as usize % 5];
        let t = [5.0, 11.5, 14.5]
            .iter()
            .map(|b| now - b)
            .find(|t| (0.0..0.69).contains(t));
        let (glides, climbs) = ((16.0..18.0).contains(&now), (18.5..19.2).contains(&now));
        let swims = (30.0..38.0).contains(&now).then_some(now > 34.0);
        let sinks = if glides || swims == Some(true) {
            -2.0
        } else {
            0.0
        };
        let up = t.map_or(sinks, |t| 7.6 - 22.0 * t);
        let bank = [0.0, -1.0, -1.0, 1.0, 0.0][(now * 1.3) as usize % 5];
        Motion {
            velocity: Vec3::new(yaw.sin() * speed, up, yaw.cos() * speed),
            on_ground: t.is_none() && !glides && !climbs && swims.is_none(),
            glides,
            swims,
            climb: climbs.then_some(Climb::reaches(yaw)),
            ride: (now > 20.0 && now < 28.0).then_some(Ride {
                yaw,
                bank,
                speed: (speed / 10.0).min(1.0),
                low: 0.2,
                face: Vec3::Y,
            }),
            ..Default::default()
        }
    })
}

/// The mounts aren't in the repository: without them this does nothing.
#[test]
fn whoever_rides_far_off_sits_as_the_near_one() {
    let mounts = ["horse", "camel", "boar", "elk", "boat", "ship"];
    for (kind, name) in mounts.into_iter().enumerate() {
        let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/../../out/heroes");
        let Ok(file) = std::fs::read(format!("{folder}/{name}.wshero")) else {
            println!("no {name} here");
            continue;
        };
        let mount = Hero::read(&file).unwrap();
        let own = Library::new(&mount);
        let mut all = Vec::new();
        own.fill(&mount, 0..own.len(), &mut all);
        let seats: Vec<_> = (all.chunks(mount.bones.len()))
            .map(|bones| hero::seat_in(&mount, bones).unwrap())
            .collect();
        let still = Saddle::of(&mount, &Pose::idle(&mount), Quat::IDENTITY, 0.0, 0.0).unwrap();
        for hero in heroes() {
            // A post has no legs, so it never sits.
            if hero.joint(hero::Joint::ThighLeft).is_none() {
                continue;
            }
            let mut library = Library::new(&hero);
            let mut all = Vec::new();
            library.fill(&hero, 0..library.len(), &mut all);
            let mut sits = Vec::new();
            let first = library.seat(&hero, kind, &still, &mut sits) * hero.bones.len();
            all[first..first + sits.len()].copy_from_slice(&sits);

            let mut far = Walker::new(Steps::new(&hero, 0.0));
            far.on = Some(kind);
            let mut near = Player::new(&hero, 0.0);
            let mut under = Walker::new(Steps::new(&mount, 0.0));
            let mut player = Player::new(&mount, 0.0);
            let joints = [
                hero::Joint::Hips,
                hero::Joint::Head,
                hero::Joint::FootLeft,
                hero::Joint::HandRight,
            ];
            let (mut sum, mut worst, mut many, mut seat_off) = (0.0, 0.0_f32, 0, 0.0_f32);
            for frame in 0..900 {
                let fast = (frame as f32 / 900.0 * 1.2).min(1.0);
                let motion = Motion {
                    velocity: Vec3::Z * fast * 14.0,
                    on_ground: true,
                    ..Default::default()
                };
                under.go(&mount, &own, motion, DT);
                player.go(&mount, motion, DT);
                let tilt = Quat::from_rotation_x(-0.2);
                let real = player.saddle(&mount, tilt, fast).unwrap();
                let seen = under.saddle(&seats, tilt, 0.0, fast).unwrap();
                near.go(
                    &hero,
                    Motion {
                        sits: Some(real),
                        ..motion
                    },
                    DT,
                );
                far.go(
                    &hero,
                    &library,
                    Motion {
                        sits: Some(seen),
                        ..motion
                    },
                    DT,
                );
                // Until both have swung themselves up.
                if frame < 60 {
                    continue;
                }
                seat_off = seat_off.max(real.seat.translation.distance(seen.seat.translation));
                let (places, bones) = (near.pose().places(&hero), added_up(&hero, &all, &far));
                for joint in joints {
                    let Some(b) = hero.joint(joint) else { continue };
                    let rest = hero.bones[b].inverse.inverse().translation;
                    let there = bones[b].transform_point3a(rest);
                    let off = there.distance(places[b].translation);
                    (sum, many, worst) = (sum + off, many + 1, worst.max(off));
                }
            }
            let mean = sum / many as f32;
            println!(
                "{} on a {name}: joints {:.1} cm off, at most {:.1}; the seat at most {:.1}",
                hero.name,
                mean * 100.0,
                worst * 100.0,
                seat_off * 100.0
            );
            assert!(seat_off < 0.08 && mean < 0.08 && worst < 0.35);
        }
    }
}

#[test]
fn a_body_in_a_crowd_stands_as_the_near_one() {
    for hero in heroes() {
        let library = Library::new(&hero);
        let mut all = Vec::new();
        library.fill(&hero, 0..library.len(), &mut all);
        assert_eq!(all.len(), library.len() * hero.bones.len());
        let mut walker = Walker::new(Steps::new(&hero, 0.0));
        let (mut player, mut out) = (Player::new(&hero, 0.0), [[[0.0; 4]; 3]; MOST_BONES]);
        let rest: Vec<Vec3A> = hero
            .bones
            .iter()
            .map(|b| b.inverse.inverse().translation)
            .collect();
        // By how much a joint is off, all of it and at the worst, and how much thinner a bone gets.
        let (mut sum, mut worst, mut many, mut thin, mut most) =
            (0.0, (0.0_f32, 0, 0), 0, 1.0_f32, 0);
        for (frame, motion) in day().enumerate() {
            walker.go(&hero, &library, motion, DT);
            player.go(&hero, motion, DT);
            player.matrices(&hero, &mut out);
            let weight: f32 = walker.mix().list().iter().map(|m| m.weight).sum();
            assert!((weight - 1.0).abs() < 1e-3, "{weight}");
            most = most.max(walker.mix().list().len());
            for (b, m) in added_up(&hero, &all, &walker).iter().enumerate() {
                // Off the board, nobody draws it.
                if hero.bones[b].name.starts_with("board") && !player.rides() {
                    continue;
                }
                let near = Vec3A::from_array(
                    out[b].map(|r| Vec3A::new(r[0], r[1], r[2]).dot(rest[b]) + r[3]),
                );
                let off = m.transform_point3a(rest[b]).distance(near);
                assert!(off.is_finite());
                (sum, many) = (sum + off, many + 1);
                if off > worst.0 {
                    worst = (off, frame, b);
                }
                thin = thin.min(m.matrix3.determinant().abs().cbrt());
            }
        }
        let mean = sum / many as f32;
        println!(
            "{}: {} moments, {most} at most at once; joints {:.1} mm off, at most {:.1} cm ({} at {:.2} s); thinnest {thin:.2}",
            hero.name,
            library.len(),
            mean * 1e3,
            worst.0 * 1e2,
            hero.bones[worst.2].name,
            worst.1 as f32 * DT,
        );
        assert!(mean < 0.012, "{}: {mean}", hero.name);
    }
}

#[test]
fn a_hero_without_light_levels_says_so() {
    let mut post = Hero::read(POST).unwrap();
    let level = post.nth_level(false, 0).unwrap().clone();
    post.levels = vec![level.clone(); 4];
    assert_eq!(post.lacks_levels(4), None);
    post.levels.push(hero::Level {
        board: true,
        ..level
    });
    let said = post.lacks_levels(4).unwrap();
    assert!(said.ends_with("board has 1 of 4 levels"), "{said}");
}

/// Every hero that is here has the light levels that a crowd draws from afar, and the last ones are light.
#[test]
fn everybody_is_light_from_afar() {
    let at = concat!(env!("CARGO_MANIFEST_DIR"), "/../../out/heroes");
    let Ok(all) = std::fs::read_dir(at) else {
        println!("no heroes are here");
        return;
    };
    let mut wrong = Vec::new();
    for file in all.map(|f| f.unwrap().path()) {
        // Moves and things aren't bodies that a crowd has.
        let named = |n: &str| file.file_stem().is_some_and(|s| s == n);
        if file.extension().is_none_or(|e| e != "wshero")
            || ["moves", "boar"].iter().any(|n| named(n))
        {
            continue;
        }
        let hero = Hero::read(&std::fs::read(&file).unwrap()).unwrap();
        wrong.extend(hero.lacks_levels(4));
        for (board, most) in [(false, 1000), (true, 100)] {
            if let Some(l) = hero.nth_level(board, 3)
                && l.indexes.len() > 3 * most
            {
                wrong.push(format!(
                    "{}: {} triangles at the end",
                    hero.name,
                    l.indexes.len() / 3
                ));
            }
        }
    }
    assert!(wrong.is_empty(), "{wrong:#?}");
}
