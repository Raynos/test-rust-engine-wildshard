//! Down a wall on real rock: a piece of Nalati's eagle crag, 74 m up, where a ledge juts out beside the wall.
//! `crag.txt` has the wall as the zone writes it and below that the rock, one triangle a line, in millimetres from
//! `MIDDLE`.

mod made;

use glam::Vec3;
use made::{HERE, Tri, land};
use physics::{EYES, Touch, Walker, Winds, Wish};

const DT: f32 = 1.0 / 60.0;
const MIDDLE: Vec3 = Vec3::new(-126.0, 74.0, -197.4);
/// As low as this, the ledge is behind them. Below that the piece ends.
const PAST: f32 = -1.6;

fn rock() -> Vec<Tri> {
    let line = |l: &str| {
        let n = l.split(' ').map(|n| n.parse::<f32>().unwrap() / 1000.0);
        let n: Vec<f32> = n.collect();
        [0, 3, 6].map(|i| Vec3::from_slice(&n[i..]))
    };
    include_str!("crag.txt").lines().skip(1).map(line).collect()
}

/// The middle of its foot and its head, the way out, and half its width.
struct Wall([f32; 9]);
impl Wall {
    fn new(half: f32) -> Wall {
        let line = include_str!("crag.txt").lines().next().unwrap();
        let n = line.split(' ').skip(2).map(|n| n.parse().unwrap());
        let n: Vec<f32> = n.collect();
        let mut n: [f32; 9] = n.try_into().unwrap();
        for i in 0..6 {
            n[i] -= MIDDLE[i % 3];
        }
        n[8] = half;
        Wall(n)
    }
    fn on(&self, rock: &[Tri]) -> Touch {
        let mut t = land(rock, false);
        let n = self.0.map(|n| n.to_string()).join(" ");
        let winds = Winds::read(&format!("winds 1\nwall a {n}\n")).unwrap();
        t.put_winds(HERE[0].zone, winds);
        t
    }
}

#[derive(Debug, PartialEq)]
enum End {
    Past,
    LetGo,
    Caught,
}

/// They hold on somewhere above the ledge and press back and to a side, always the same way.
fn down(t: &Touch, Wall(n): &Wall, high: f32, part: f32, degrees: f32) -> End {
    let (foot, head) = (Vec3::from_slice(n), Vec3::from_slice(&n[3..]));
    let out = Vec3::new(n[6], 0.0, n[7]).normalize();
    let side = Vec3::new(-out.z, 0.0, out.x);
    let at = foot.lerp(head, (high - foot.y) / (head.y - foot.y));
    let feet = at + out * 0.35 + side * n[8] * part;
    let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
    let mut go = |way: Vec3| {
        let wish = Wish {
            way,
            ..Default::default()
        };
        w.go(t, &HERE, wish, DT);
        (w.feet().y, w.climbing().is_some())
    };
    for _ in 0..12 {
        go(-out);
    }
    assert!(go(-out).1, "{high} {part}: they never held on");
    let (s, c) = degrees.to_radians().sin_cos();
    let mut free = 0;
    for _ in 0..60 * 12 {
        let (y, holds) = go(out * c + side * s);
        free = if holds { 0 } else { free + 1 };
        if y < PAST {
            return if free > 12 { End::LetGo } else { End::Past };
        }
    }
    End::Caught
}

fn all(wall: &Wall) -> Vec<(End, f32, f32)> {
    let t = &wall.on(&rock());
    let mut ends = vec![];
    for part in [-1.0, 0.0, 1.0] {
        for turn in -4..=4 {
            let degrees = turn as f32 * 18.0;
            ends.push((down(t, wall, 1.4, part, degrees), part, degrees));
        }
    }
    ends
}

/// Beside a ledge they are brought to the wall's middle, but they press on to the side. That led them back to the ledge
/// again and again: on the zone's wall they lost their hold there, and on a narrower one they went round and round.
#[test]
fn whoever_presses_back_and_to_a_side_gets_past_a_ledge() {
    for half in [0.6, 0.45] {
        let mut ends = all(&Wall::new(half));
        ends.retain(|e| e.0 != End::Past);
        assert!(ends.is_empty(), "{half}: {} of 27: {ends:?}", ends.len());
    }
}
