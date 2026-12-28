//! What holds only whoever is on foot stands unseen over a drop. Whoever is taken somewhere isn't taken past it either.

use crate::pool::{Here, Near};
use crate::walk::{Line, Tri};
use format::solid::ON_FOOT;
use glam::Vec3;

/// Somebody who comes over it by less than so many metres comes past it: they can't jump and climb higher.
const OVER: f32 = 5.0;

/// Whether the straight way between two places of somebody's feet leads past such a wall from its front, through it or over
/// it. From its back they may come in.
pub(crate) fn leads_past(touch: Here, near: &[Near], from: Vec3, to: Vec3) -> bool {
    let min = from.min(to) - Vec3::Y * OVER;
    let max = from.max(to) + Vec3::Y * crate::walker::TALL;
    let line = Line { from: (min + max) * 0.5, way: Vec3::ZERO, wide: (max - min) * 0.5 };
    let close = touch.pages.close(near, &line);
    let mut past = false;
    touch.pages.triangles_on_foot(near, &close, &line, &mut |tri, _| {
        past |= tri.2 & ON_FOOT != 0 && crosses(&tri, from, to - from);
    });
    past
}

fn crosses(&([a, b, c], double, _): &Tri, from: Vec3, by: Vec3) -> bool {
    let front = (b - a).cross(c - a).with_y(0.0);
    if by.dot(front) >= 0.0 && !double {
        return false;
    }
    let turn = |a: Vec3, b: Vec3| a.x * b.z - a.z * b.x;
    let low = a.y.min(b.y).min(c.y) - crate::walker::TALL;
    // Seen from above each of its edges is a line that they cross or don't.
    [[a, b], [b, c], [c, a]].iter().any(|[p, q]| {
        let (edge, off) = (*q - *p, *p - from);
        let over = turn(by, edge);
        let (part, on) = (turn(off, edge) / over, turn(off, by) / over);
        let (feet, top) = (from.y + by.y * part, p.y + edge.y * on);
        over != 0.0 && (0.0..=1.0).contains(&part) && (0.0..=1.0).contains(&on) && (low..top + OVER).contains(&feet)
    })
}
