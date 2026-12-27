//! What holds only whoever is on foot stands unseen over a drop. Whoever is taken somewhere isn't taken past it either.

use crate::free::{HIGH, SPARE};
use crate::pool::{Here, Near};
use crate::walk::{Line, Tri};
use format::solid::ON_FOOT;
use glam::Vec3;

/// Metres past its end that still count as past it: their own width.
const BESIDE: f32 = 0.3;

/// Whether somebody whose feet go from each of these places to the next comes past something that holds only whoever is on
/// foot, from its front: through it, or over it as high as anybody climbs, or onto its top. It stands over a drop that
/// nobody may be led down, and it need not be higher than they jump. From its back they may come in.
pub(crate) fn leads_past(touch: Here, near: &[Near], feet: &[Vec3]) -> bool {
    let (min, max) = feet
        .iter()
        .fold((feet[0], feet[0]), |(a, b), p| (a.min(*p), b.max(*p)));
    let min = min - Vec3::new(BESIDE, HIGH, BESIDE);
    let max = max + Vec3::new(BESIDE, crate::walker::TALL, BESIDE);
    let line = Line {
        from: (min + max) * 0.5,
        way: Vec3::ZERO,
        wide: (max - min) * 0.5,
    };
    let mut past = false;
    touch.pages.with_on_foot(near, &line, &mut |tri, _| {
        past |= tri.2 & ON_FOOT != 0 && feet.windows(2).any(|w| is_past(&tri, w[0], w[1]));
    });
    past
}
/// The same for one step and one triangle.
pub(crate) fn is_past(tri: &Tri, from: Vec3, to: Vec3) -> bool {
    crosses(tri, from, to - from) || is_on(tri, to)
}
/// Whether somebody there is in the line of it: whoever stands before it isn't.
fn is_on(tri: &Tri, feet: Vec3) -> bool {
    let [a, b, c] = tri.0;
    let low = a.y.min(b.y).min(c.y);
    [[a, b], [b, c], [c, a]].iter().any(|[p, q]| {
        let edge = (*q - *p).with_y(0.0);
        let on = ((feet - *p).dot(edge) / edge.length_squared().max(1e-6)).clamp(0.0, 1.0);
        let at = p.lerp(*q, on);
        let off = (feet - at).with_y(0.0).length();
        off < BESIDE - 2.0 * SPARE && (low - crate::walker::TALL..at.y + HIGH).contains(&feet.y)
    })
}
fn crosses(tri: &Tri, from: Vec3, by: Vec3) -> bool {
    let [a, b, c] = tri.0;
    let front = (b - a).cross(c - a).with_y(0.0).normalize_or_zero();
    if front == Vec3::ZERO || by.dot(front) >= 0.0 && !tri.1 {
        return false;
    }
    let turn = |a: Vec3, b: Vec3| a.x * b.z - a.z * b.x;
    let low = a.y.min(b.y).min(c.y);
    // Seen from above each of its edges is a line that they cross or don't.
    [[a, b], [b, c], [c, a]].iter().any(|[p, q]| {
        let (edge, off) = (*q - *p, *p - from);
        let (long, over) = (edge.with_y(0.0).length(), turn(by, edge));
        if long < 0.001 || over.abs() < 1e-7 {
            return false;
        }
        let (part, on) = (turn(off, edge) / over, turn(off, by) / over);
        let feet = from.y + by.y * part;
        let top = p.y + edge.y * on.clamp(0.0, 1.0);
        (-0.001..=1.001).contains(&part)
            && (-BESIDE / long..=1.0 + BESIDE / long).contains(&on)
            && (low - crate::walker::TALL..top + HIGH).contains(&feet)
    })
}
