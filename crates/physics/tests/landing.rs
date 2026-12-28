//! Onto the landing of a real stairwell. `landing.txt` has its triangles, one a line, in millimetres from `MIDDLE`:
//! as far out as there, since it hangs on how numbers are rounded.

mod made;

use glam::Vec3;
use made::{HERE, Rng, Tri, land};
use physics::{EYES, Walker, Wish};

const DT: f32 = 1.0 / 60.0;
const MIDDLE: Vec3 = Vec3::new(-139.74, -3.25, 132.26);

fn stairs() -> Vec<Tri> {
    let line = |l: &str| {
        let n: Vec<f32> = l.split(' ').map(|n| n.parse::<f32>().unwrap() / 1000.0).collect();
        [0, 3, 6].map(|i| Vec3::from_slice(&n[i..]) + MIDDLE)
    };
    include_str!("landing.txt").lines().map(line).collect()
}

/// Up the last steps and round the post at the end of the railing. Rapier met the floor as well there and ended the way, so
/// 400 of 1000 stood still beside the post with the key held.
#[test]
fn whoever_brushes_the_post_on_the_landing_walks_on() {
    let t = land(&stairs(), false);
    let (mut rng, mut stay) = (Rng(7), vec![]);
    for _ in 0..1000 {
        let mut near = |at: Vec3| at + Vec3::new(rng.next() - 0.5, 0.0, rng.next() - 0.5) * 0.2;
        let from = near(MIDDLE + Vec3::new(0.68, -0.27, -0.53));
        let to = near(MIDDLE + Vec3::new(-0.76, 0.0, 0.74));
        let mut w = Walker::new(from + Vec3::Y * EYES, Vec3::ZERO);
        for _ in 0..90 {
            let left = (to - w.feet()).with_y(0.0);
            if left.length() < 0.35 {
                break;
            }
            w.go(&t, &HERE, Wish { way: left.normalize(), ..Default::default() }, DT);
        }
        if (to - w.feet()).with_y(0.0).length() > 0.35 {
            stay.push(w.feet());
        }
    }
    println!("{} of 1000 stay, first {:?}", stay.len(), stay.first());
    assert!(stay.is_empty(), "{} of 1000 stay, one at {:?}", stay.len(), stay.first());
}
