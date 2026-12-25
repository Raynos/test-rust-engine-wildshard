//! Plays the small post that packages/sdk/test/hero.test.ts writes, and Rook himself.

mod files;

use glam::{Quat, Vec3};
use hero::{
    Climb, Drive, Error, Hero, Holds, Joint, MOST_BONES, Matrix, Motion, Player, Pose, Ride,
};
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

struct Counting;
thread_local!(static COUNT: Cell<u64> = const { Cell::new(0) });
// SAFETY: every call goes straight to the system allocator with the same arguments.
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        COUNT.with(|c| c.set(c.get() + 1));
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, at: *mut u8, layout: Layout) {
        unsafe { System.dealloc(at, layout) }
    }
}
#[global_allocator]
static ALLOCATOR: Counting = Counting;

const POST: &[u8] = include_bytes!("post.wshero");
const POSES: &[u8] = include_bytes!("post.poses");
const DT: f32 = 1.0 / 120.0;
const NOTHING: [Matrix; MOST_BONES] = [[[0.0; 4]; 3]; MOST_BONES];

fn post() -> Hero {
    Hero::read(POST).unwrap()
}
fn ahead(speed: f32) -> Motion {
    Motion {
        velocity: Vec3::Z * speed,
        on_ground: true,
        ..Default::default()
    }
}
fn aloft(up: f32) -> Motion {
    Motion {
        velocity: Vec3::new(0.0, up, 3.0),
        on_ground: false,
        ..Default::default()
    }
}
/// The largest turn of any bone between two poses, in radians.
fn turned(hero: &Hero, a: &Pose, b: &Pose) -> f32 {
    (0..hero.bones.len())
        .map(|i| a.turns[i].angle_between(b.turns[i]))
        .fold(0.0, f32::max)
}

#[test]
fn bones_go_where_the_writer_says() {
    let hero = post();
    let f = |i: usize| f32::from_le_bytes(POSES[i * 4..i * 4 + 4].try_into().unwrap());
    let one = 2 + 12 * hero.bones.len();
    assert_eq!(POSES.len() / 4 / one, hero.clips.len() * 4);
    for k in (0..POSES.len() / 4).step_by(one) {
        let (clip, sample, mut out) = (f(k) as usize, f(k + 1), NOTHING);
        let mut pose = Pose::new(&hero);
        if hero.clips[clip].added {
            pose.add(&hero, clip, sample, 1.0);
        } else {
            pose = Pose::at(&hero, clip, sample);
        }
        pose.matrices(&hero, &mut out);
        for (i, v) in out[..hero.bones.len()]
            .as_flattened()
            .as_flattened()
            .iter()
            .enumerate()
        {
            let want = f(k + 2 + i);
            let name = &hero.clips[clip].name;
            assert!(
                (v - want).abs() < 1e-3,
                "{name} at {sample}, number {i}: {v} and {want}"
            );
        }
    }
}

#[test]
fn no_damage_gets_through() {
    assert_eq!(Hero::read(&POST[1..]).unwrap_err(), Error::NotAHero);
    assert_eq!(
        Hero::read(&POST[..POST.len() - 16]).unwrap_err(),
        Error::CutShort
    );
    let mut other = POST.to_vec();
    other[4] = 9;
    assert_eq!(Hero::read(&other).unwrap_err(), Error::Version(9));
    // Any one byte may be anything: it is refused, or it plays without going wrong.
    for at in 0..POST.len() {
        for to in [0, 1, 0x7f, 0xff] {
            let mut file = POST.to_vec();
            file[at] = to;
            let Ok(hero) = Hero::read(&file) else {
                continue;
            };
            let mut p = Player::new(&hero, 0.0);
            for m in [
                ahead(0.0),
                ahead(4.0),
                aloft(5.0),
                aloft(-20.0),
                ahead(20.0),
            ] {
                for _ in 0..3 {
                    p.go(&hero, m, 0.07);
                }
            }
            p.matrices(&hero, &mut NOTHING.clone());
        }
    }
}

/// Through all it can do, from one frame to the next no bone may jump.
fn never_jumps(hero: &Hero, most: f32) {
    let mut p = Player::new(hero, 0.0);
    let mut before = *p.pose();
    let mut worst = (0.0, 0.0);
    let mut now = 0.0;
    let (mut up, mut speed) = (0.0_f32, 0.0_f32);
    while now < 12.0 {
        let to = [0.0, 2.0, 5.0, 10.0, 6.0, 0.0][(now / 2.0) as usize];
        speed += (to - speed) * 0.13;
        // A jump every two seconds, and another in the air every four.
        let t = now % 2.0;
        if t < DT || (now % 4.0 >= 2.3 && now % 4.0 < 2.3 + DT) {
            up = 7.6;
        }
        let flies = t < 0.7 || (now % 4.0 >= 2.0 && t < 1.0);
        up = if flies { up - 22.0 * DT } else { 0.0 };
        let m = Motion {
            velocity: Vec3::new(0.0, up, speed),
            on_ground: !flies,
            ..Default::default()
        };
        p.go(hero, m, DT);
        let far = turned(hero, &before, p.pose());
        if far > worst.0 {
            worst = (far, now);
        }
        before = *p.pose();
        now += DT;
    }
    let (far, when) = worst;
    println!(
        "{}: at most {:.1} degrees in a frame, at {when:.2} s",
        hero.name,
        far.to_degrees()
    );
    assert!(far < most, "{far} radians at {when} s");
}
#[test]
fn nothing_jumps_from_one_frame_to_the_next() {
    never_jumps(&post(), 0.2);
}

#[test]
fn it_faces_where_it_goes_by_the_short_way() {
    let hero = post();
    let mut p = Player::new(&hero, 3.0);
    let to = |yaw: f32| Motion {
        velocity: Quat::from_rotation_y(yaw) * Vec3::Z * 5.0,
        on_ground: true,
        ..Default::default()
    };
    let mut before = p.yaw();
    for _ in 0..120 {
        p.go(&hero, to(-3.0), DT);
        assert!(
            p.yaw().abs() >= 2.99,
            "it goes round by the back, not by the front: {}",
            p.yaw()
        );
        before = p.yaw();
    }
    assert!((before + 3.0).abs() < 0.01, "{before}");
    // Standing still it keeps its face.
    for _ in 0..60 {
        p.go(&hero, ahead(0.0), DT);
    }
    assert_eq!(p.yaw(), before);
}

#[test]
fn a_lower_jump_goes_through_the_whole_clip_too() {
    let hero = post();
    let high = hero.clip("jump").map(|c| Pose::at(&hero, c, 7.0)).unwrap();
    for began in [3.0, 7.6, 12.0] {
        let mut p = Player::new(&hero, 0.0);
        let mut up: f32 = began;
        while up > 0.05 {
            p.go(&hero, aloft(up), DT);
            up -= 22.0 * DT;
        }
        // The top of the jump is the end of its clip, however high that is.
        assert!(
            turned(&hero, p.pose(), &high) < 0.05,
            "a jump at {began} m/s"
        );
    }
}

#[test]
fn a_small_step_down_is_no_fall_and_a_long_one_bends_the_knees() {
    let hero = post();
    let mut p = Player::new(&hero, 0.0);
    let step = |p: &mut Player, m: Motion, n: usize| (0..n).for_each(|_| p.go(&hero, m, DT));
    let mut twin = p.clone();
    step(&mut p, ahead(0.0), 60);
    step(&mut twin, ahead(0.0), 60);
    let short = Motion {
        velocity: Vec3::Y * -1.0,
        on_ground: false,
        ..Default::default()
    };
    step(&mut p, short, 6);
    step(&mut twin, ahead(0.0), 6);
    assert!(turned(&hero, p.pose(), twin.pose()) < 1e-3);
    step(
        &mut p,
        Motion {
            velocity: Vec3::Y * -9.0,
            on_ground: false,
            ..Default::default()
        },
        60,
    );
    step(&mut p, ahead(0.0), 60);
    step(&mut twin, ahead(0.0), 120);
    assert!(
        turned(&hero, p.pose(), twin.pose()) > 0.03,
        "the knees give half a second after"
    );
    step(&mut p, ahead(0.0), 120);
    step(&mut twin, ahead(0.0), 120);
    assert!(
        turned(&hero, p.pose(), twin.pose()) < 1e-3,
        "and are straight again later"
    );
}

#[test]
fn a_frame_allocates_nothing() {
    let hero = post();
    let (mut p, mut out) = (Player::new(&hero, 0.0), NOTHING);
    let before = COUNT.with(Cell::get);
    for i in 0..2000 {
        let m = match i / 250 % 4 {
            0 => ahead(0.0),
            1 => ahead(i as f32 % 11.0),
            2 => aloft(7.6 - (i % 250) as f32 * 0.1),
            _ => aloft(-12.0),
        };
        p.go(&hero, m, DT);
        p.matrices(&hero, &mut out);
    }
    assert_eq!(COUNT.with(Cell::get), before);
}

fn rook() -> Hero {
    files::read("rook")
}

#[test]
fn rook_never_jumps_from_one_frame_to_the_next() {
    // At the start of a jump his arm goes from his side to above his head in a tenth of a second.
    never_jumps(&rook(), 0.8);
}

/// A corner's place at rest, and its bones with their weights.
type Corner = (Vec3, [(usize, f32); 4]);

/// What each foot stands on: the corners of the shoe that are lowest at rest, with their bones and weights.
fn soles(hero: &Hero, file: &[u8]) -> [Vec<Corner>; 2] {
    [Joint::FootLeft, Joint::FootRight].map(|joint| {
        let foot = hero.joint(joint).unwrap();
        let is_foot = |mut b: usize| loop {
            if b == foot {
                return true;
            }
            match hero.bones[b].parent {
                Some(up) => b = up as usize,
                None => return false,
            }
        };
        let mut all: Vec<_> = (file[hero.corners.clone()].chunks(hero::VERTEX))
            .map(|c| {
                let part = |i: usize| u16::from_le_bytes([c[i * 2], c[i * 2 + 1]]) as f32 / 65535.0;
                let at = hero.low + Vec3::from_array(std::array::from_fn(part)) * hero.size;
                (
                    at,
                    std::array::from_fn(|i| (c[16 + i] as usize, c[20 + i] as f32 / 255.0)),
                )
            })
            .filter(|(_, on): &Corner| on.iter().all(|&(b, w)| w == 0.0 || is_foot(b)))
            .collect();
        let low = all.iter().fold(f32::MAX, |low, c| low.min(c.0.y));
        all.retain(|c| c.0.y < low + 0.02);
        all
    })
}

/// While a shoe is on the ground, what touches it goes back as fast as the ground does. The ankle doesn't say
/// that: a foot rolls over its toes.
#[test]
fn feet_stand_while_they_are_down() {
    let mut wrong = String::new();
    for (name, hero) in files::all() {
        let file = files::bytes(&name);
        if hero.joint(Joint::FootLeft).is_none() {
            continue;
        }
        let soles = soles(&hero, &file);
        for speed in [1.5, 2.0, 3.0, 4.2, 5.0, 6.6, 8.0, 10.0] {
            let mut p = Player::new(&hero, 0.0);
            for _ in 0..240 {
                p.go(&hero, ahead(speed), DT);
            }
            let place = |p: &Player| {
                let mut m = NOTHING;
                p.matrices(&hero, &mut m);
                let row = |b: usize, r: usize, at: Vec3| at.extend(1.0).dot(m[b][r].into());
                soles.each_ref().map(|sole| {
                    let of = |&(at, on): &Corner| {
                        Vec3::from_array(std::array::from_fn(|r| {
                            on.iter().map(|&(b, w)| row(b, r, at) * w).sum()
                        }))
                    };
                    sole.iter().map(of).collect::<Vec<_>>()
                })
            };
            let (mut slides, mut before) = (Vec::new(), place(&p));
            for _ in 0..480 {
                p.go(&hero, ahead(speed), DT);
                let now = place(&p);
                // One foot stands while the other passes it, just above the ground.
                let slide = (before.iter().zip(&now)).filter_map(|(a, b)| {
                    let low = b.iter().fold(f32::MAX, |low, c| low.min(c.y));
                    let on = a.iter().zip(b).filter(|(_, b)| b.y < low + 0.004);
                    let (sum, n) = on.fold((0.0, 0), |(s, n), (a, b)| {
                        (s + (b.z - a.z) / DT + speed, n + 1)
                    });
                    (low < 0.02).then(|| (sum / n as f32).abs())
                });
                if let Some(least) = slide.min_by(f32::total_cmp) {
                    slides.push(least);
                }
                before = now;
            }
            // Half of the time it is at least this still. When it comes down and leaves it may be faster.
            slides.sort_by(f32::total_cmp);
            let down = slides.len();
            let half = slides.get(down / 2).copied().unwrap_or(f32::MAX);
            println!(
                "{} at {speed} m/s: a sole down in {down} of 480, it slides at {half:.2} m/s",
                hero.name
            );
            if down < 100 || half > speed * 0.12 {
                wrong += &format!("{} at {speed} m/s: {down}, {half:.2}\n", hero.name);
            }
        }
    }
    assert!(wrong.is_empty(), "they slide:\n{wrong}");
}

fn riding(yaw: f32, bank: f32, speed: f32, on_ground: bool) -> Motion {
    let ride = Ride {
        yaw,
        bank,
        speed,
        low: 0.0,
        face: Vec3::new(0.2, 1.0, 0.1),
    };
    Motion {
        velocity: Vec3::new(yaw.sin(), 0.0, yaw.cos()) * speed * 40.0,
        on_ground,
        ride: Some(ride),
        ..Default::default()
    }
}

#[test]
fn rook_stands_on_the_board_and_steps_on_and_off_without_a_jump() {
    let hero = rook();
    assert!(hero.level(true, false).is_some() && hero.level(false, true).is_some());
    let board = hero.bones.iter().position(|b| b.name == "board").unwrap();
    let feet = [Joint::FootLeft, Joint::FootRight].map(|j| hero.joint(j).unwrap());
    let on_it = |p: &Player| {
        let places = p.pose().places(&hero);
        feet.map(|f| (places[board].inverse() * places[f]).translation)
    };
    let mut p = Player::new(&hero, 0.0);
    (0..60).for_each(|_| p.go(&hero, ahead(5.0), DT));
    let (mut before, mut worst, mut pads) = (*p.pose(), 0.0_f32, None);
    for i in 0..1200 {
        let now = i as f32 * DT;
        let m = if now < 8.0 {
            let rate = (now * 1.7).sin();
            riding(1.0 + now * 0.5, rate, (now / 5.0).min(1.0), now % 3.0 < 2.4)
        } else {
            ahead(6.0)
        };
        p.go(&hero, m, DT);
        assert_eq!(p.rides(), now < 8.0);
        worst = worst.max(turned(&hero, &before, p.pose()));
        before = *p.pose();
        if (0.5..8.0).contains(&now) {
            // However it leans, the feet stay on their pads.
            let feet = on_it(&p);
            for (now, first) in feet.iter().zip(pads.get_or_insert(feet)) {
                let off = now.distance(*first);
                assert!(off < 0.03, "{:.0} mm off the pad", off * 1000.0);
            }
        }
    }
    // The wheel turns 0.23 in a step at full speed.
    assert!(worst < 0.8, "a bone turns {worst} in one step");
}

/// Who comes to a place on a board was never seen without it: no board swings in from behind them, out of the ground.
#[test]
fn who_is_first_seen_on_the_board_is_on_it_at_once() {
    let hero = rook();
    let board = hero.bones.iter().position(|b| b.name == "board").unwrap();
    let mut p = Player::new(&hero, 0.0);
    p.go(&hero, riding(0.0, 0.0, 0.0, true), DT);
    let first = *p.pose();
    (0..60).for_each(|_| p.go(&hero, riding(0.0, 0.0, 0.0, true), DT));
    let off = first.steps[board].distance(p.pose().steps[board]);
    assert!(off < 0.05, "the board is {off} m from where it goes");
}

/// Whoever takes over in the middle of a movement goes on in it, as if they had been there all the time.
#[test]
fn another_body_goes_on_in_the_same_step() {
    let same = post();
    let [spirit, rook] = ["spirit", "rook"].map(files::read);
    let pairs = [
        (same.clone(), same),
        (spirit.clone(), rook.clone()),
        (rook, spirit),
    ];
    let moves = |i: usize| match i {
        0..100 => ahead(i as f32 * 0.09),
        100..130 => aloft(6.0 - (i - 100) as f32 * 0.4),
        130..200 => ahead(9.0),
        200..330 => riding(0.6, 0.7, 0.8, i < 300),
        _ => ahead(4.0),
    };
    for (one, other) in &pairs {
        // At a run, just off the ground, falling, just landed, on the board and just off it.
        for when in [90, 103, 125, 133, 203, 260, 310, 333] {
            let (mut p, mut all) = (Player::new(one, 0.4), Player::new(other, 0.4));
            for i in 0..when {
                p.go(one, moves(i), DT);
                all.go(other, moves(i), DT);
            }
            let mut next = p.becomes(one, other);
            assert_eq!((next.yaw(), next.rides()), (p.yaw(), p.rides()));
            for i in when..when + 80 {
                next.go(other, moves(i), DT);
                all.go(other, moves(i), DT);
                // Fingers and a scarf that the other doesn't have begin at rest.
                let known = (0..other.bones.len())
                    .filter(|&b| one.bones.iter().any(|o| o.name == other.bones[b].name));
                let off = known
                    .map(|b| next.pose().turns[b].angle_between(all.pose().turns[b]))
                    .fold(0.0, f32::max);
                // What slides into a new movement begins from the other's pose, whose arms it holds
                // differently.
                let most = if i < when + 40 { 0.8 } else { 0.01 };
                assert!(off < most, "{} at {when}, {i}: {off}", other.name);
            }
        }
    }
}

/// Matrices of a small film, for a picture of it: HERO_FILM=<file> cargo test -p hero film
#[test]
fn film() {
    let Ok(to) = std::env::var("HERO_FILM") else {
        return;
    };
    let hero = rook();
    let (mut p, mut out, mut film) = (Player::new(&hero, 0.0), NOTHING, Vec::new());
    let mut speed = 0.0_f32;
    for i in 0..12 * 60 {
        let now = i as f32 / 60.0;
        let want = [0.0, 5.0, 5.0, 10.0, 10.0, 5.0, 0.0, 0.0, 5.0, 5.0, 0.0, 0.0][now as usize];
        speed += (want - speed) * 0.2;
        let t = [3.0, 6.5, 8.5]
            .iter()
            .map(|b| now - b)
            .find(|&t| (0.0..0.69).contains(&t));
        let up = t.map_or(0.0, |t| 7.6 - 22.0 * t);
        p.go(
            &hero,
            Motion {
                velocity: Vec3::new(0.0, up, speed),
                on_ground: t.is_none(),
                ..Default::default()
            },
            1.0 / 60.0,
        );
        p.matrices(&hero, &mut out);
        for v in out[..hero.bones.len()].as_flattened().as_flattened() {
            film.extend_from_slice(&v.to_le_bytes());
        }
    }
    // Then on the board: straight on, to the left, to the right, up a slope, and a jump.
    for i in 0..10 * 60 {
        let now = i as f32 / 60.0;
        let bank = [0.0, 0.0, -1.0, -1.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0][now as usize];
        let mut m = riding(0.0, bank, (now / 4.0).min(1.0), now < 9.0);
        let ride = m.ride.as_mut().unwrap();
        ride.face = if (6.0..8.0).contains(&now) {
            Vec3::new(0.0, 0.9, -0.45)
        } else {
            Vec3::Y
        };
        if now >= 9.0 {
            m.velocity.y = 8.8 - 22.0 * (now - 9.0);
        }
        p.go(&hero, m, 1.0 / 60.0);
        p.matrices(&hero, &mut out);
        for v in out[..hero.bones.len()].as_flattened().as_flattened() {
            film.extend_from_slice(&v.to_le_bytes());
        }
    }
    std::fs::write(to, film).unwrap();
}

/// A second jump, a glide out of it, and the ground.
fn glides(i: usize) -> Motion {
    let t = i as f32 * DT;
    let (up, glides) = match t {
        _ if t < 0.25 => (7.6 - 22.0 * t, false),
        _ if t < 0.6 => (7.6 - 22.0 * (t - 0.25), false),
        _ => (-2.0, true),
    };
    Motion {
        velocity: Vec3::new(0.0, up, 10.0),
        on_ground: t > 2.0,
        again: (0.25..2.0).contains(&t),
        glides: glides && t <= 2.0,
        ..Default::default()
    }
}

#[test]
fn who_has_no_glide_falls_and_jumps_the_same_way_twice() {
    let hero = post();
    let (mut p, mut plain) = (Player::new(&hero, 0.0), Player::new(&hero, 0.0));
    for i in 0..360 {
        let m = glides(i);
        p.go(&hero, m, DT);
        plain.go(
            &hero,
            Motion {
                again: false,
                glides: false,
                ..m
            },
            DT,
        );
        assert!(turned(&hero, p.pose(), plain.pose()) < 2e-3);
    }
}

#[test]
fn the_castaway_turns_over_and_spreads_out() {
    let hero = files::read("castaway");
    let clip = |name: &str, at: f32| Pose::at(&hero, hero.clip(name).unwrap(), at);
    let mut p = Player::new(&hero, 0.0);
    let (mut before, mut most) = (*p.pose(), 0.0f32);
    for i in 0..360 {
        p.go(&hero, glides(i), DT);
        // The first picture comes from the resting body.
        if i > 0 {
            most = most.max(turned(&hero, &before, p.pose()));
        }
        before = *p.pose();
        let hips = hero.joint(Joint::Hips).unwrap();
        let up = p.pose().places(&hero)[hips].transform_vector3(Vec3::Y).y;
        let t = i as f32 * DT;
        if (0.42..0.44).contains(&t) {
            assert!(up < 0.0, "head down in the middle of the second jump: {up}");
        }
        if (1.0..2.0).contains(&t) {
            let near = (0..60).map(|s| turned(&hero, p.pose(), &clip("glide", s as f32)));
            let near = near.fold(f32::MAX, f32::min);
            assert!(near < 0.1, "it glides at {t}: {near}");
        }
    }
    println!(
        "the most that a bone turns in a frame: {:.1} degrees",
        most.to_degrees()
    );
    assert!(most < 0.8);
}

#[test]
fn a_pull_over_an_edge_faces_the_wall_and_ends_on_the_ground() {
    let hero = post();
    let mut p = Player::new(&hero, 0.0);
    let climb = Motion {
        velocity: Vec3::Y * 2.0,
        climb: Some(Climb::reaches(1.5)),
        ..Default::default()
    };
    for _ in 0..60 {
        p.go(&hero, climb, DT);
    }
    assert!((p.yaw() - 1.5).abs() < 0.02, "{}", p.yaw());
    // It holds still on the way up.
    let before = *p.pose();
    p.go(&hero, climb, DT);
    assert!(turned(&hero, &before, p.pose()) < 1e-3);
    // And walks on from the top, the way it goes.
    for _ in 0..240 {
        p.go(&hero, ahead(5.0), DT);
    }
    assert!(p.yaw().abs() < 0.05, "{}", p.yaw());
}

/// Walks into the water, swims, dives, comes up, treads water, and walks out.
fn swims(i: usize) -> Motion {
    let t = i as f32 * DT;
    let (ahead, up, swims) = match t {
        _ if t < 1.0 => (3.0, 0.0, None),
        _ if t < 3.0 => (4.2, 0.0, Some(false)),
        _ if t < 4.0 => (2.0, -4.6, Some(true)),
        _ if t < 5.0 => (0.0, 5.0, Some(true)),
        _ if t < 7.0 => (0.0, 0.0, Some(false)),
        _ if t < 8.0 => (4.2, 0.0, Some(false)),
        _ => (3.0, 0.0, None),
    };
    Motion {
        velocity: Vec3::new(0.0, up, ahead),
        on_ground: swims.is_none(),
        swims,
        ..Default::default()
    }
}

/// How far the head is over the hips and ahead of them, at so many seconds of `swims`, and the most that a bone
/// turns in one picture until 9 s.
fn swum(hero: &Hero, at: &[f32]) -> (Vec<Vec3>, f32) {
    let mut p = Player::new(hero, 0.0);
    let (mut before, mut most, mut out) = (*p.pose(), 0.0f32, Vec::new());
    for i in 0..(9.0 / DT) as usize {
        p.go(hero, swims(i), DT);
        if i > 0 {
            let by = turned(hero, &before, p.pose());
            if by > 0.4 {
                let one = |b: &usize| before.turns[*b].angle_between(p.pose().turns[*b]) > 0.4;
                let which = (0..hero.bones.len()).filter(one);
                let which: Vec<_> = which.map(|b| &hero.bones[b].name).collect();
                println!("{by:.2} at {:.2} s: {which:?}", i as f32 * DT);
            }
            most = most.max(by);
        }
        before = *p.pose();
        let t = i as f32 * DT;
        if at.iter().any(|a| (t - a).abs() < DT * 0.5) {
            let places = p.pose().places(hero);
            let of = |j: Joint| places[hero.joint(j).unwrap()].translation;
            out.push(Vec3::from(of(Joint::Head) - of(Joint::Hips)));
        }
    }
    (out, most)
}

#[test]
fn whoever_swims_lies_in_the_water_and_stands_up_in_it_and_dives_head_down() {
    // Rook has no clips for it.
    for hero in ["castaway", "rook"].map(files::read) {
        let (at, most) = swum(&hero, &[0.9, 2.9, 3.9, 4.9, 6.9, 8.9]);
        let name = &hero.name;
        println!(
            "{name}: the most in a picture {:.1} degrees; {at:.2?}",
            most.to_degrees()
        );
        let [walks, swims, dives, rises, treads, out] = at[..] else {
            panic!("{at:?}")
        };
        assert!(walks.y > 0.3 && out.y > 0.3, "{name}");
        assert!(swims.z > swims.y.abs(), "{name} lies on the water: {swims}");
        assert!(dives.y < -0.2, "{name} dives head down: {dives}");
        assert!(rises.y > 0.3, "{name} comes up head first: {rises}");
        assert!(treads.y > 0.3, "{name} is upright at rest: {treads}");
        assert!(most < 0.8, "{name} jumps: {most}");
    }
}

/// The clips that heroes teach each other.
fn moves() -> Vec<Hero> {
    Hero::read_all(&files::bytes("moves")).unwrap()
}

#[test]
fn a_hero_learns_from_themselves_what_they_do_already() {
    let file = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/post.wshero")).unwrap();
    let twice = [&file[..], &file[..]].concat();
    let both = Hero::read_all(&twice).unwrap();
    assert_eq!(both.len(), 2);
    assert!(Hero::read_all(&twice[..twice.len() - 1]).is_err());
    let mut pupil = both[0].clone();
    assert_eq!(pupil.learn(&both[1]), 0, "they know all of it");
}

#[test]
fn whoever_learns_to_swim_lies_in_the_water_as_the_teacher_does() {
    let (moves, mut rook) = (moves(), rook());
    let teacher = &moves[0];
    let mut late = Player::new(&rook, 0.0);
    assert_eq!(rook.learn(teacher), teacher.clips.len());
    late.looks_again(&rook);
    for (i, clip) in teacher.clips.iter().enumerate() {
        let own = rook.clip(&clip.name).unwrap();
        for s in 0..clip.samples {
            let there = Pose::at(teacher, i, s as f32).places(teacher);
            let here = Pose::at(&rook, own, s as f32).places(&rook);
            // Each limb goes the way that the teacher's goes, at whatever length.
            for (a, b) in [
                (Joint::UpperArmLeft, Joint::ForearmLeft),
                (Joint::ForearmRight, Joint::HandRight),
                (Joint::ThighRight, Joint::ShinRight),
                (Joint::ShinLeft, Joint::FootLeft),
            ] {
                let way = |h: &Hero, p: &[glam::Affine3A]| {
                    let [a, b] = [a, b].map(|j| p[h.joint(j).unwrap()].translation);
                    Vec3::from(b - a).normalize()
                };
                let off = way(&rook, &here).angle_between(way(teacher, &there));
                assert!(off < 0.02, "{} at {s}: {off}", clip.name);
            }
        }
    }
    let (at, most) = swum(&rook, &[2.9, 3.9, 6.9]);
    assert!(
        at[0].z > at[0].y.abs() && at[1].y < -0.2 && at[2].y > 0.3,
        "{at:?}"
    );
    assert!(most < 0.8, "{most}");
}

fn hands(hero: &Hero, p: &Player) -> [Vec3; 2] {
    let places = p.pose().places(hero);
    let turn = Quat::from_rotation_y(p.yaw());
    [Joint::HandLeft, Joint::HandRight]
        .map(|j| turn * Vec3::from(places[hero.joint(j).unwrap()].translation))
}
fn climbs(yaw: f32, ahead: f32, holds: Holds) -> Motion {
    Motion {
        climb: Some(Climb { yaw, ahead, holds }),
        ..Default::default()
    }
}

#[test]
fn hands_stay_on_the_edge_in_a_pull() {
    let hero = rook();
    let mut p = Player::new(&hero, 1.0);
    for _ in 0..60 {
        p.go(&hero, climbs(1.5, 0.34, Holds::Edge(1.5)), DT);
    }
    assert!((p.yaw() - 1.5).abs() < 0.02, "{}", p.yaw());
    let held = hands(&hero, &p);
    // Up by 0.4 m: the hands are as much lower beside the body.
    for i in 1..=20 {
        let up = 1.5 - 0.02 * i as f32;
        p.go(&hero, climbs(1.5, 0.34, Holds::Edge(up)), DT);
    }
    for (a, b) in held.into_iter().zip(hands(&hero, &p)) {
        assert!((a - b).distance(Vec3::Y * 0.4) < 0.03, "{a} {b}");
    }
    // And on the top they stand as somebody who never climbed.
    let mut other = Player::new(&hero, 1.5);
    p.go(&hero, climbs(1.5, 0.0, Holds::Edge(0.0)), DT);
    for _ in 0..240 {
        p.go(&hero, ahead(0.0), DT);
        other.go(&hero, ahead(0.0), DT);
    }
    assert!(turned(&hero, p.pose(), other.pose()) < 0.2);
}

#[test]
fn a_hand_on_a_rung_stays_there_until_it_moves_on() {
    let hero = rook();
    let mut p = Player::new(&hero, 0.0);
    for _ in 0..60 {
        p.go(&hero, climbs(0.0, 0.31, Holds::Rungs(1.0)), DT);
    }
    // In the world, over one round of 0.6 m: each hand is still for more than half of it.
    let mut last = hands(&hero, &p);
    let mut still = [0; 2];
    for i in 1..=60 {
        p.go(
            &hero,
            climbs(0.0, 0.31, Holds::Rungs(1.0 + 0.01 * i as f32)),
            DT,
        );
        let now = hands(&hero, &p);
        for k in 0..2 {
            still[k] += u32::from((now[k] + Vec3::Y * 0.01).distance(last[k]) < 0.004);
        }
        last = now;
    }
    assert!(still.iter().all(|&n| n >= 33), "{still:?}");
}

/// Rook's scarf stood straight up over his head from the top of every jump to the ground, like a board.
#[test]
fn nothing_loose_stands_up_over_the_head_in_the_air() {
    let mut seen = 0;
    for (name, hero) in files::all() {
        let Some(head) = hero.joint(Joint::Head) else {
            continue;
        };
        // Of the body: what hangs on it with no joint of its own further out. The board lies on the ground until it is ridden.
        let own = |i: usize| hero.joints.contains(&Some(i as u16));
        let up = |i: usize| hero.bones[i].parent.map(usize::from);
        let on_the_trunk = |i: usize| {
            let first = std::iter::successors(Some(i), |&i| up(i))
                .take_while(|&i| !own(i))
                .last();
            let from = first.and_then(up);
            from.is_some_and(|p| {
                [Joint::Hips, Joint::Spine, Joint::Chest]
                    .iter()
                    .any(|&j| hero.joint(j) == Some(p))
            })
        };
        let loose: Vec<_> = (0..hero.bones.len())
            .filter(|&i| !own(i) && on_the_trunk(i))
            .collect();
        for (n, clip) in hero.clips.iter().enumerate() {
            if clip.added || !matches!(clip.drive, Drive::Rise | Drive::Fall) {
                continue;
            }
            for sample in 0..clip.samples {
                let places = Pose::at(&hero, n, sample as f32).places(&hero);
                for &i in &loose {
                    let over = places[i].translation.y - places[head].translation.y;
                    assert!(
                        over < 0.35,
                        "{name}, {} {sample}: {} is {over:.2} m over the head",
                        clip.name,
                        hero.bones[i].name
                    );
                    seen += 1;
                }
            }
        }
    }
    assert!(seen > 1000, "only {seen} places looked at");
}
