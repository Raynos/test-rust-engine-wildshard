//! Between real rocks: a piece of the ground beside a way, where stones lean over it from both sides.
//! `rocks.txt` has its triangles, one a line, in millimetres from the middle.

mod made;

use glam::Vec3;
use made::{HERE, Rng, Tri, land};
use physics::{EYES, Walker, Wish};

const DT: f32 = 1.0 / 60.0;
const MOST: usize = 3;

fn stones() -> Vec<Tri> {
    let line = |l: &str| {
        let n = l.split(' ').map(|n| n.parse::<f32>().unwrap() / 1000.0);
        let n: Vec<f32> = n.collect();
        [0, 3, 6].map(|i| Vec3::from_slice(&n[i..]))
    };
    include_str!("rocks.txt").lines().map(line).collect()
}

/// Two hundred walk through between the stones, and go to one side and the other when they get no further. The snap down
/// to the ground ended a centimetre inside the next stone there, so they were held back in every step, whichever way
/// they pressed: 16 stayed for good. MOST still do, in the crack under a leaning stone.
#[test]
fn whoever_pushes_in_between_gets_round() {
    let t = land(&stones(), false);
    let (mut rng, mut stay) = (Rng(7), vec![]);
    for _ in 0..200 {
        let mut near = |at: Vec3| at + Vec3::new(rng.next() - 0.5, 0.0, rng.next() - 0.5) * 0.6;
        let (from, to) = (
            near(Vec3::new(2.1, 0.0, 1.4)),
            near(Vec3::new(-4.7, 0.0, -3.4)),
        );
        let mut w = Walker::new(from + Vec3::Y * EYES, Vec3::ZERO);
        // Straight on for a second, then in turns aside and straight on, as somebody goes who tries round it.
        for i in 0..12 * 60 {
            let ahead = (to - w.feet()).with_y(0.0).normalize();
            let (secs, side) = (i as f32 * DT, Vec3::new(ahead.z, 0.0, -ahead.x));
            let turn = ((secs - 1.0) / 1.5).max(0.0);
            let sign = if (turn as u32).is_multiple_of(2) {
                1.0
            } else {
                -1.0
            };
            let aside = secs > 1.0 && turn.fract() < 0.53;
            let way = if aside {
                (side * sign + ahead * 0.3).normalize()
            } else {
                ahead
            };
            w.go(
                &t,
                &HERE,
                Wish {
                    way,
                    ..Default::default()
                },
                DT,
            );
            if w.feet().x < -1.0 {
                break;
            }
        }
        if w.feet().x >= -1.0 {
            stay.push(w.feet());
        }
    }
    println!("{} of 200 stay, first {:?}", stay.len(), stay.first());
    assert!(
        stay.len() <= MOST,
        "{} of 200 stay, one at {}",
        stay.len(),
        stay[0]
    );
}
