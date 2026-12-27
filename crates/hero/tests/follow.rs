//! The camera behind somebody who walks through small made-up zones, with the walker's own physics.

#[path = "../../physics/tests/made/mod.rs"]
mod made;

use glam::{Quat, Vec3};
use hero::{Follow, LENS, Look, Shot};
use made::{HERE, Rng, Tri, block, floor, land};
use physics::{Body, EYES, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

struct Scene {
    touch: Touch,
    walker: Walker,
    follow: Follow,
    yaw: f32,
    pitch: f32,
    aspect: f32,
    water: Option<f32>,
    within: Option<[f32; 2]>,
}
impl Scene {
    fn new(list: &[Tri], at: Vec3) -> Self {
        Scene {
            touch: land(list, false),
            walker: Walker::new(at + Vec3::Y * EYES, Vec3::ZERO),
            follow: Follow::new(),
            yaw: 0.0,
            pitch: -0.2,
            aspect: 16.0 / 9.0,
            water: None,
            within: None,
        }
    }
    fn feet(&self) -> Vec3 {
        self.walker.eyes() - Vec3::Y * EYES
    }
    fn go(&mut self, way: Vec3, run: bool) -> Shot {
        self.walker.go(
            &self.touch,
            &HERE,
            Wish {
                way,
                run,
                jump: false,
                ..Default::default()
            },
            DT,
        );
        let look = Look {
            feet: self.feet(),
            velocity: self.walker.velocity(),
            turn: Quat::from_rotation_y(self.yaw) * Quat::from_rotation_x(self.pitch),
            aspect: self.aspect,
            water: self.water,
            within: self.within,
            fast: 0.0,
        };
        let touch = &self.touch;
        self.follow.go(look, DT, |from, way| {
            touch
                .sweep(&HERE, &Body::ball(LENS), from, way)
                .map_or(1.0, |h| h.part)
        })
    }
    fn far(&self, shot: &Shot) -> f32 {
        shot.eye.distance(self.feet() + Vec3::Y * 1.5)
    }
}

#[test]
fn it_stands_behind_and_turns_round_them() {
    let mut s = Scene::new(&floor(0.0), Vec3::ZERO);
    let shot = (0..60).map(|_| s.go(Vec3::ZERO, false)).last().unwrap();
    assert!(
        (s.far(&shot) - 4.6).abs() < 0.01 && shot.eye.z > 4.3 && shot.eye.x > 0.4,
        "{shot:?}"
    );
    assert!((shot.fov.to_degrees() - 52.0).abs() < 0.1 && shot.shows == 1.0);
    for _ in 0..90 {
        s.yaw += std::f32::consts::FRAC_PI_2 / 90.0;
        let shot = s.go(Vec3::ZERO, false);
        assert!((s.far(&shot) - 4.6).abs() < 0.01, "{shot:?}");
    }
    let shot = s.go(Vec3::ZERO, false);
    assert!(shot.eye.x > 4.3 && shot.eye.z.abs() < 0.5, "{shot:?}");
    // On a phone held upright it sees less to the sides, so it stands further off.
    s.aspect = 0.5;
    let shot = (0..60).map(|_| s.go(Vec3::ZERO, false)).last().unwrap();
    assert!((s.far(&shot) - 5.4).abs() < 0.01 && (shot.fov.to_degrees() - 64.0).abs() < 0.1);
}

#[test]
fn it_stays_in_the_water_with_whoever_dives() {
    let mut s = Scene::new(&floor(0.0), Vec3::ZERO);
    // Steeply down, so the camera would be over the top of water 3.6 m deep, and steeply up, so it would be under its end.
    for (pitch, water) in [(-1.2, [-1.0, 3.6]), (1.2, [0.5, 9.0])] {
        s.pitch = pitch;
        s.within = None;
        let was = (0..90).map(|_| s.go(Vec3::ZERO, false)).last().unwrap();
        s.within = Some(water);
        let mut before = was.eye;
        for i in 0..90 {
            let shot = s.go(Vec3::ZERO, false);
            assert!(shot.eye.distance(before) < 0.12, "it jumps: {before} {shot:?}");
            before = shot.eye;
            let inside = shot.eye.y > water[0] + 0.39 && shot.eye.y < water[1] - 0.99;
            assert!(i < 60 || inside, "{shot:?}");
        }
        s.within = None;
        let shot = (0..120).map(|_| s.go(Vec3::ZERO, false)).last().unwrap();
        assert!(shot.eye.distance(was.eye) < 0.02, "and back: {shot:?}");
    }
}

#[test]
fn it_runs_along_without_falling_behind() {
    let mut s = Scene::new(&floor(0.0), Vec3::ZERO);
    for i in 0..180 {
        let shot = s.go(Vec3::NEG_Z, true);
        assert!(i < 30 || (s.far(&shot) - 4.6).abs() < 0.02, "{i}: {shot:?}");
    }
}

#[test]
fn a_wall_behind_brings_it_in_at_once_and_it_goes_out_slowly() {
    let mut list = floor(0.0);
    list.extend(block(Vec3::new(-20.0, 0.0, 3.0), Vec3::new(0.0, 6.0, 4.0)));
    let mut s = Scene::new(&list, Vec3::new(-3.0, 0.0, 0.0));
    s.pitch = 0.0;
    let mut out = 0.0;
    for i in 0..360 {
        let shot = s.go(if i > 60 { Vec3::X } else { Vec3::ZERO }, false);
        let now = s.far(&shot);
        if s.feet().x < -0.3 {
            assert!(shot.eye.z < 3.0 - LENS + 0.001, "in the wall: {shot:?}");
        }
        assert!(
            i == 0 || now - out < 3.0 * DT + 0.001,
            "it jumps out by {}",
            now - out
        );
        out = now;
    }
    assert!((out - 4.6).abs() < 0.01, "{out}");
}

#[test]
fn it_comes_in_before_the_corner_and_not_all_at_once() {
    let mut list = floor(0.0);
    // A wall that begins 6 m on: running past it, it gets between.
    list.extend(block(Vec3::new(6.0, 0.0, 2.0), Vec3::new(40.0, 6.0, 3.0)));
    let run = |s: &mut Scene| {
        let mut worst = 0.0_f32;
        let mut before = 4.6;
        for _ in 0..120 {
            let shot = s.go(Vec3::X, true);
            let now = s.far(&shot);
            worst = worst.max(before - now);
            before = now;
        }
        (worst, before)
    };
    let mut s = Scene::new(&list, Vec3::new(-6.0, 0.0, 0.0));
    s.pitch = 0.0;
    let (worst, end) = run(&mut s);
    println!("at most {worst:.2} m in one picture, down to {end:.2} m");
    assert!(
        end < 2.0 && worst < 0.6,
        "{worst} m in one picture, and at the end {end}"
    );
}

#[test]
fn stairs_dont_shake_it() {
    let mut list = floor(0.0);
    for i in 0..20 {
        let i = i as f32;
        list.extend(block(
            Vec3::new(-3.0, -1.0, -3.0 - i * 0.5),
            Vec3::new(3.0, 0.3 + i * 0.3, -2.5 - i * 0.5),
        ));
    }
    let mut s = Scene::new(&list, Vec3::ZERO);
    let (mut before, mut speed) = (None::<f32>, 0.0);
    let mut worst = 0.0_f32;
    for i in 0..120 {
        let shot = s.go(Vec3::NEG_Z, false);
        if let Some(b) = before.filter(|_| i > 5) {
            worst = worst.max(((shot.eye.y - b) / DT - speed).abs());
            speed = (shot.eye.y - b) / DT;
        }
        before = Some(shot.eye.y);
    }
    println!("its speed upwards changes by at most {worst:.2} m/s in a picture");
    assert!(s.feet().y > 3.0 && worst < 3.0, "{worst}");
}

#[test]
fn under_a_roof_it_is_closer() {
    let mut list = floor(0.0);
    list.extend(block(
        Vec3::new(-20.0, 5.0, -40.0),
        Vec3::new(20.0, 6.0, -8.0),
    ));
    let mut s = Scene::new(&list, Vec3::ZERO);
    let mut last = None;
    for _ in 0..300 {
        last = Some(s.go(Vec3::NEG_Z, false));
    }
    let shot = last.unwrap();
    assert!(
        (s.far(&shot) - 4.6 * 0.65).abs() < 0.3,
        "{} {shot:?}",
        s.far(&shot)
    );
    assert!((shot.fov.to_degrees() - 56.0).abs() < 0.2);
}

/// Down a slope into deep water and out again: the lens stays above it, and nothing jumps.
#[test]
fn it_stays_dry() {
    let mut list = floor(0.0);
    for i in 0..30 {
        // Steps up from the bed, which is the floor.
        let at = i as f32 * 0.25;
        list.extend(block(
            Vec3::new(-4.0, -1.0, 4.0 + at),
            Vec3::new(4.0, i as f32 * 0.07, 4.5 + at),
        ));
    }
    let mut s = Scene::new(&list, Vec3::new(0.0, 2.1, 11.0));
    s.pitch = 0.0;
    s.yaw = std::f32::consts::PI;
    let (mut before, mut most) = (None::<Vec3>, 0.0_f32);
    for i in 0..500 {
        let way = if i < 250 { Vec3::NEG_Z } else { Vec3::Z };
        let shot = s.go(way, false);
        let wet = s.feet().y < 1.6;
        s.water = wet.then_some(1.7);
        if wet && i > 5 {
            assert!(shot.eye.y > 1.7 + 0.2, "{i}: {shot:?}");
        }
        if let Some(b) = before.filter(|_| i > 5) {
            most = most.max(shot.eye.distance(b));
        }
        before = Some(shot.eye);
    }
    println!("at most {most:.2} m in a picture");
    assert!(s.feet().y > 1.0 && most < 0.2, "{most} {}", s.feet());
}

/// Trunks between the lens and the body: it stays where it is behind narrow ones, and is never inside one.
#[test]
fn it_looks_past_a_trunk_but_not_past_a_wall() {
    let go = |wide: f32| {
        let mut list = floor(0.0);
        for i in 0..10 {
            let at = Vec3::new(i as f32 * 4.0, 0.0, 2.0 + i as f32 * 0.25);
            let half = Vec3::new(wide / 2.0, 0.0, 0.2);
            list.extend(block(at - half, at + half + Vec3::Y * 8.0));
        }
        let mut s = Scene::new(&list, Vec3::new(-3.0, 0.0, 0.0));
        let mut nearest = f32::MAX;
        for i in 0..400 {
            let shot = s.go(Vec3::X, true);
            assert!(!s.touch.inside(&HERE, shot.eye), "{i}: {shot:?}");
            if s.feet().x < 24.0 {
                nearest = nearest.min(s.far(&shot));
            }
        }
        nearest
    };
    let (trunk, wall) = (go(0.4), go(1.5));
    println!("behind trunks {trunk:.2} m away, behind walls {wall:.2} m");
    assert!((trunk - 4.6).abs() < 0.02 && wall < 3.0, "{trunk} {wall}");
}

/// A town of blocks, walked through and over at random while the mouse turns: the lens is never in anything,
/// and sees the chest, but for a moment after a drop, as it comes down a little later.
#[test]
fn it_is_never_in_a_wall() {
    let mut rng = Rng(7);
    let mut list = floor(0.0);
    for _ in 0..40 {
        let at = Vec3::new(rng.next() * 60.0 - 30.0, 0.0, rng.next() * 60.0 - 30.0);
        if at.length() > 4.0 {
            let size = Vec3::new(
                rng.next() * 4.0 + 0.8,
                rng.next() * 6.0 + 0.5,
                rng.next() * 4.0 + 0.8,
            );
            let low = Vec3::Y * if rng.next() < 0.2 { 2.2 } else { -0.5 };
            list.extend(block(at + low, at + low + size));
        }
    }
    let (mut close, mut n, mut hidden) = (0, 0, 0);
    for walk in 0..12 {
        let (mut blind, mut dropped) = (0, 99);
        let mut s = Scene::new(&list, Vec3::ZERO);
        let (mut way, mut turn) = (Vec3::X, 0.0);
        for i in 0..900 {
            if i % 60 == 0 {
                way = rng.way().with_y(0.0).normalize_or_zero();
                turn = (rng.next() - 0.5) * 8.0;
                s.pitch = rng.next() * 1.6 - 1.2;
            }
            s.yaw += turn * DT;
            let shot = s.go(way, walk % 2 == 0);
            assert!(shot.eye.is_finite());
            assert!(
                !s.touch.inside(&HERE, shot.eye),
                "walk {walk}, {i}: {shot:?}"
            );
            let chest = s.feet() + Vec3::Y * 1.2;
            let sees = s
                .touch
                .sweep(&HERE, &Body::ball(0.05), shot.eye, chest - shot.eye);
            dropped = if s.walker.velocity().y < -3.0 {
                0
            } else {
                dropped + 1
            };
            blind = if sees.is_some() { blind + 1 } else { 0 };
            hidden += (blind > 0) as u32;
            assert!(
                blind == 0 || blind < 12 && dropped < 30,
                "walk {walk}, {i}: {shot:?} doesn't see {chest} for {blind} pictures, {dropped} after a drop, {sees:?}"
            );
            close += (s.far(&shot) < 1.5) as u32;
            n += 1;
        }
    }
    println!("nearer than 1.5 m in {close} of {n} pictures, chest hidden in {hidden}");
}

#[test]
fn it_gives_after_a_fall_but_not_after_a_jump() {
    let sinks = |high: f32| {
        let mut s = Scene::new(&floor(0.0), Vec3::Y * high);
        let mut eye = f32::NAN;
        let mut before = f32::INFINITY;
        while !s.walker.stands_on().is_some() {
            before = s.go(Vec3::ZERO, false).eye.y;
        }
        let mut low = before;
        for _ in 0..60 {
            eye = s.go(Vec3::ZERO, false).eye.y;
            low = low.min(eye);
        }
        eye - low
    };
    assert!(sinks(1.3) < 0.02, "{}", sinks(1.3));
    let [low, high] = [sinks(5.0), sinks(20.0)];
    assert!(low > 0.005 && high > 0.12 && high < 0.45, "{low} {high}");
}

/// With their back to something high they are still seen, from above, and nothing jumps on the way there.
#[test]
fn it_rises_at_a_wall_and_at_a_slope() {
    let bank = |steep: f32| {
        let mut list = floor(0.0);
        for i in 0..24 {
            let at = i as f32 * 0.2;
            list.extend(block(
                Vec3::new(-20.0, -1.0, 2.0 + at),
                Vec3::new(20.0, at * steep, 2.3 + at),
            ));
        }
        list
    };
    let mut wall = floor(0.0);
    wall.extend(block(Vec3::new(-20.0, 0.0, 2.0), Vec3::new(20.0, 9.0, 3.0)));
    // From the open back towards it, until so far away from its foot.
    let backs = |list: &[Tri], pitch: f32, gap: f32| {
        let mut s = Scene::new(list, Vec3::new(0.0, 0.0, -6.0));
        s.pitch = pitch;
        let (mut before, mut most) = (s.go(Vec3::ZERO, false), 0.0_f32);
        for _ in 0..400 {
            let back = s.feet().z < 2.0 - gap;
            let shot = s.go(if back { Vec3::Z } else { Vec3::ZERO }, false);
            assert!(!s.touch.inside(&HERE, shot.eye), "{shot:?}");
            most = most.max(shot.turn.angle_between(before.turn));
            before = shot;
        }
        let down = -(before.turn * Vec3::NEG_Z).y.asin();
        println!(
            "{gap} m before it: {:.2} m away, looks down {down:.2}, at most {most:.3} in a picture",
            s.far(&before)
        );
        (s.far(&before), down, before.shows, most)
    };
    for (list, gap, least) in [
        (bank(1.0), 0.5, 1.7),
        (bank(2.0), 0.8, 1.5),
        (wall, 1.0, 1.3),
    ] {
        let (far, down, shows, most) = backs(&list, -0.1, gap);
        assert!(far > least && shows == 1.0, "{far} m away, shows {shows}");
        assert!(down > 0.15 && down < 1.25 && most < 0.09, "{down} {most}");
    }
    // Who looks at the sky sees it, though the ground is behind them.
    let (_, down, ..) = backs(&floor(0.0), 0.5, 1.0);
    assert!((down + 0.5).abs() < 1e-3, "{down}");
    let (far, down, ..) = backs(&floor(0.0), -0.1, 1.0);
    assert!((down - 0.1).abs() < 1e-3 && far > 4.5, "{down} {far}");
}

/// With their back to a wall they always see themselves, whole and in the picture, from wherever they come: as in
/// Cratefall's town at 12, 200, where the wall is 0.8 m behind them.
#[test]
fn nobody_loses_sight_of_themselves_at_a_wall() {
    let mut list = floor(0.0);
    list.extend(block(Vec3::new(-20.0, 0.0, 2.0), Vec3::new(20.0, 9.0, 3.0)));
    for gap in [0.0, 0.05, 0.1, 0.2, 0.35, 0.5, 0.8, 1.2] {
        for (yaw, pitch) in [(0.0, -0.35), (0.0, 0.0), (0.4, -0.2), (-0.7, -0.35)] {
            for high in [0.0, 6.0] {
                // They are 0.3 m wide, and end that far from it.
                let mut s = Scene::new(&list, Vec3::new(0.0, high, 1.69 - gap));
                (s.yaw, s.pitch) = (yaw, pitch);
                let shot = (0..240).map(|_| s.go(Vec3::ZERO, false)).last().unwrap();
                let chest = shot.turn.inverse() * (s.feet() + Vec3::Y * 1.2 - shot.eye);
                let half = (shot.fov * 0.5).tan();
                let at = Vec3::new(chest.x / 1.78, chest.y, 0.0) / (-chest.z * half);
                assert!(
                    shot.shows > 0.9 && chest.z < -0.9 && at.x.abs() < 0.5 && at.y.abs() < 0.8,
                    "{gap} m before the wall, yaw {yaw}, pitch {pitch}: {chest}, in the picture at {at}, {shot:?}"
                );
            }
        }
    }
}

/// Whoever backs into a wall, at a walk or a run, sees themselves all the way, never fainter than half: it begins
/// to rise before they are there.
#[test]
fn nobody_loses_sight_of_themselves_on_the_way_to_a_wall() {
    let mut list = floor(0.0);
    list.extend(block(Vec3::new(-20.0, 0.0, 2.0), Vec3::new(20.0, 9.0, 3.0)));
    let mut worst = 1.0_f32;
    for (run, aside) in [(false, 0.0), (true, 0.0), (true, 0.7), (true, -0.7)] {
        for (yaw, pitch) in [(0.0, -0.35), (0.0, -0.1), (0.4, -0.2)] {
            let mut s = Scene::new(&list, Vec3::new(0.0, 0.0, -8.0));
            (s.yaw, s.pitch) = (yaw, pitch);
            let mut before = s.go(Vec3::ZERO, false);
            let (mut least, mut near, mut most) = (1.0_f32, f32::INFINITY, 0.0_f32);
            for _ in 0..300 {
                let shot = s.go(Vec3::new(aside, 0.0, 1.0).normalize(), run);
                assert!(!s.touch.inside(&HERE, shot.eye), "{shot:?}");
                least = least.min(shot.shows);
                near = near.min(shot.eye.distance(s.feet() + Vec3::Y * 1.2));
                most = most.max(shot.turn.angle_between(before.turn));
                before = shot;
            }
            println!(
                "run {run} aside {aside} yaw {yaw} pitch {pitch}: shows at least {least:.2}, {near:.2} m, turns {most:.3}"
            );
            worst = worst.min(least);
        }
    }
    assert!(worst > 0.55, "{worst}");
}
