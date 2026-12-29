//! Real places at ladders and walls where somebody hung for good with one key held. Each file has the ladder first, then the middle
//! that it is counted from, both in metres, and below that what is solid there, one triangle a line, in millimetres.

mod made;

use glam::Vec3;
use made::{HERE, land};
use physics::{EYES, How, Touch, Walker, Winds, Wish};

const DT: f32 = 1.0 / 60.0;

struct Place {
    touch: Touch,
    foot: Vec3,
    head: Vec3,
    out: Vec3,
    half: f32,
}

fn place(file: &str) -> Place {
    let mut lines = file.lines();
    let mut head = || lines.next().expect("its first lines").split(' ');
    let mut mark = head();
    let what = mark.next().expect("ladder or wall");
    let mut n: Vec<f32> = mark.map(|n| n.parse().unwrap()).collect();
    let middle: Vec<f32> = head().map(|n| n.parse().unwrap()).collect();
    (0..6).for_each(|i| n[i] -= middle[i % 3]);
    // The tenth number of a line says that it is solid from both sides.
    let tris = |l: &str| {
        let n = l.split(' ').map(|n| n.parse::<f32>().unwrap() / 1000.0);
        let n: Vec<f32> = n.collect();
        let [a, b, c] = [0, 3, 6].map(|i| Vec3::from_slice(&n[i..]));
        [Some([a, b, c]), (n[9] > 0.0).then_some([a, c, b])]
    };
    let solid: Vec<_> = lines.flat_map(tris).flatten().collect();
    let mut touch = land(&solid, false);
    let words: Vec<String> = n.iter().map(f32::to_string).collect();
    let winds = Winds::read(&format!("winds 1\n{what} a {}\n", words.join(" "))).unwrap();
    touch.put_winds(HERE[0].zone, winds);
    Place {
        touch,
        foot: Vec3::from_slice(&n),
        head: Vec3::from_slice(&n[3..]),
        out: Vec3::new(n[6], 0.0, n[7]).normalize(),
        half: n[8],
    }
}

impl Place {
    /// They take hold so far out of it and so high over its foot, at that part of its width, in the air if it is farther
    /// than an arm, and keep pressing down, so many degrees aside.
    /// Seconds until they have let go of it or got off it, if they ever do, and how fast they fell.
    fn off_after(&self, [gap, high]: [f32; 2], part: f32, degrees: f32) -> (Option<f32>, f32) {
        let side = Vec3::new(-self.out.z, 0.0, self.out.x);
        let at = self
            .foot
            .lerp(self.head, high / (self.head.y - self.foot.y));
        let feet = at + self.out * gap + side * self.half * part;
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
        let mut go = |way: Vec3| {
            let wish = Wish {
                way,
                ..Default::default()
            };
            w.go(&self.touch, &HERE, wish, DT);
            let holds = w.climbing().is_some_and(|c| c.how != How::Ledge);
            (holds, w.climbing().is_none(), -w.velocity().y)
        };
        let first = if gap > 0.35 { 40 } else { 12 };
        let held = (0..first).map(|_| go(-self.out)).last().unwrap().0;
        assert!(held, "{high} m, {part}: they never held on");
        let (s, c) = degrees.to_radians().sin_cos();
        let way = self.out * c + side * s;
        let (mut free, mut falls) = (0, 0.0f32);
        for i in 0..60 * 25 {
            let (_, off, speed) = go(way);
            free = if off { free + 1 } else { 0 };
            falls = falls.max(speed);
            if free > 30 {
                return (Some(i as f32 * DT), falls);
            }
        }
        (None, falls)
    }
}

/// Every one of them comes off, and nobody by a deep fall.
fn all_come_off(file: &str, from: [f32; 2], parts: &[f32], degrees: &[f32]) {
    let p = place(file);
    let mut hangs = Vec::new();
    for &part in parts {
        for &turn in degrees {
            let (secs, falls) = p.off_after(from, part, turn);
            assert!(falls < 9.0, "{part}, {turn}: fell, {falls:.1} m/s");
            if secs.is_none() {
                hangs.push(format!("{part}, {turn} degrees"));
            }
        }
    }
    assert!(hangs.is_empty(), "they hang for good: {hangs:?}");
}

/// A boulder juts out beside the middle of the wall, and further down there is no rock behind it. With the key held to that
/// side the climb looked for room only inside the boulder, and not where they hung.
#[test]
fn beside_a_boulder_they_climb_on_down_with_the_side_key_held() {
    let parts = [-1.0, -0.5, 0.0, 0.5, 1.0];
    all_come_off(
        include_str!("notch.txt"),
        [0.35, 7.5],
        &parts,
        &[0.0, 45.0, 75.0, -75.0],
    );
}

/// The rail of a stair crosses the ladder at a slant, and they touch it with one shoulder: every way off it was free, but no
/// way back to it.
#[test]
fn beside_a_rail_across_the_ladder_they_come_past_it() {
    all_come_off(
        include_str!("rail.txt"),
        [0.82, 9.0],
        &[-1.7],
        &[-45.0, 45.0],
    );
}
