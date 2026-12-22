//! Moves a body as far as it can go, and on along what it meets.

use crate::body::Body;
use crate::pool::{Near, Touch};
use crate::walk::Line;
use glam::Vec3;

/// Metres kept between the body and what it met, so that rounding never puts it inside.
const SKIN: f32 = 0.002;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Moved {
    pub to: Vec3,
    /// The last surface met: its kind and which way it faces.
    pub touched: Option<(u8, Vec3)>,
}

impl Touch {
    /// Moves `body` by `way` in one go, however long that is. It never passes through
    /// anything and never turns back, so it can't shake in a corner.
    pub fn slide(&self, near: &[Near], body: &Body, from: Vec3, way: Vec3) -> Moved {
        self.slide_by(near, body, from, way, &mut |_| {})
    }

    /// The same, and calls `corner` with each place where it changes direction and the last.
    pub fn slide_by(
        &self,
        near: &[Near],
        body: &Body,
        from: Vec3,
        way: Vec3,
        corner: &mut dyn FnMut(Vec3),
    ) -> Moved {
        let mut out = Moved { to: from, touched: None };
        let reach = way.length();
        if reach < 1e-6 {
            return out;
        }
        // Wherever it slides, it stays this close.
        let wide = body.half.abs() + Vec3::splat(body.radius + reach + 0.1);
        let close = self.close(near, &Line { from, way: Vec3::ZERO, wide });
        let mut left = way;
        let mut walls = [Vec3::ZERO; 6];
        for n in 0..walls.len() {
            let Some(hit) = self.sweep_close(near, &close, body, out.to, left, 0.0) else {
                out.to += left;
                corner(out.to);
                break;
            };
            out.touched = Some((hit.kind, hit.normal));
            // Stop a little before the surface, never behind where this step began.
            let into = -left.dot(hit.normal);
            let part = (hit.part - SKIN / into.max(1e-6)).max(0.0);
            out.to += left * part;
            corner(out.to);
            left *= 1.0 - part;
            walls[n] = hit.normal;
            left = along(left, &walls[..=n]);
            if left.dot(way) <= 1e-6 * reach || left.length_squared() < 1e-10 {
                break;
            }
        }
        out
    }
}

/// What is left of a way that may go into none of the walls.
pub(crate) fn along(way: Vec3, walls: &[Vec3]) -> Vec3 {
    let free = |v: Vec3| walls.iter().all(|w| v.dot(*w) >= -1e-4 * v.length());
    if free(way) {
        return way;
    }
    let mut best = Vec3::ZERO;
    let mut take = |v: Vec3| {
        if free(v) && v.dot(way) > best.dot(way) {
            best = v;
        }
    };
    for (i, a) in walls.iter().enumerate() {
        // A hair away from the wall, so that it isn't met again at once.
        let v = way - *a * (way.dot(*a) * 1.0005);
        take(v);
        for b in &walls[..i] {
            let line = a.cross(*b).normalize_or_zero();
            take(line * way.dot(line));
        }
    }
    best
}
