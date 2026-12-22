//! A ball or a capsule against one triangle.

use glam::Vec3;

/// A ball of `radius`, or a capsule: all balls with their middle from `-half` to `half`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Body {
    pub radius: f32,
    pub half: Vec3,
}

impl Body {
    pub const fn ball(radius: f32) -> Self {
        Self { radius, half: Vec3::ZERO }
    }
    /// Standing upright, `tall` metres in all.
    pub fn capsule(radius: f32, tall: f32) -> Self {
        Self { radius, half: Vec3::Y * (tall * 0.5 - radius).max(0.0) }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hit {
    /// Which part of the way it got, 0 to 1.
    pub part: f32,
    /// The place touched.
    pub point: Vec3,
    /// From there towards the body.
    pub normal: Vec3,
    /// How far the body was in the surface already, in metres.
    pub depth: f32,
    /// Number in `format::solid::KINDS`.
    pub kind: u8,
}

/// Metres at which two things touch.
pub const TOUCHING: f32 = 0.0005;

fn clamp01(v: f32) -> f32 {
    v.clamp(0.0, 1.0)
}

/// The point of the triangle that is nearest to `p`.
pub fn nearest(p: Vec3, [a, b, c]: [Vec3; 3]) -> Vec3 {
    let (ab, ac) = (b - a, c - a);
    let n = ab.cross(ac);
    let n2 = n.length_squared();
    let ap = p - a;
    if n2 > 0.0 {
        let v = ap.cross(ac).dot(n);
        let w = ab.cross(ap).dot(n);
        if v >= 0.0 && w >= 0.0 && v + w <= n2 {
            return p - n * (ap.dot(n) / n2);
        }
    }
    let edge = |a: Vec3, b: Vec3| {
        let d = b - a;
        let l = d.length_squared();
        a + d * if l > 0.0 { clamp01((p - a).dot(d) / l) } else { 0.0 }
    };
    let q = [edge(a, b), edge(b, c), edge(c, a)];
    let far = q.map(|q| q.distance_squared(p));
    if far[0] <= far[1] && far[0] <= far[2] {
        q[0]
    } else if far[1] <= far[2] {
        q[1]
    } else {
        q[2]
    }
}

/// The nearest points of two lines, each from its first end to its second.
fn between(p: Vec3, q: Vec3, a: Vec3, b: Vec3) -> (Vec3, Vec3) {
    let (d, e, r) = (q - p, b - a, p - a);
    let (dd, ee, f) = (d.length_squared(), e.length_squared(), e.dot(r));
    if ee <= 0.0 {
        let s = if dd > 0.0 { clamp01(-d.dot(r) / dd) } else { 0.0 };
        return (p + d * s, a);
    }
    let (c, de) = (d.dot(r), d.dot(e));
    let div = dd * ee - de * de;
    let mut s = if div > 1e-9 * dd * ee { clamp01((de * f - c * ee) / div) } else { 0.0 };
    let mut t = (de * s + f) / ee;
    if !(0.0..=1.0).contains(&t) {
        t = clamp01(t);
        s = if dd > 0.0 { clamp01((de * t - c) / dd) } else { 0.0 };
    }
    (p + d * s, a + e * t)
}

/// The nearest points of a body's inner line at `at` and of a triangle.
fn apart(at: Vec3, half: Vec3, tri: [Vec3; 3], n: Vec3) -> (Vec3, Vec3) {
    if half == Vec3::ZERO {
        return (at, nearest(at, tri));
    }
    let (p, q) = (at - half, at + half);
    let (dp, dq) = ((p - tri[0]).dot(n), (q - tri[0]).dot(n));
    if (dp < 0.0) != (dq < 0.0) {
        // It goes through the plane: perhaps through the triangle too.
        let x = p + (q - p) * (dp / (dp - dq));
        let y = nearest(x, tri);
        if x.distance_squared(y) < 1e-10 {
            return (x, y);
        }
    }
    let mut best = (p, nearest(p, tri));
    let ends = (q, nearest(q, tri));
    for pair in [
        ends,
        between(p, q, tri[0], tri[1]),
        between(p, q, tri[1], tri[2]),
        between(p, q, tri[2], tri[0]),
    ] {
        if pair.0.distance_squared(pair.1) < best.0.distance_squared(best.1) {
            best = pair;
        }
    }
    best
}

/// The first touch on the way from `from` along `way`, up to part `most` of it. Goes forward
/// by what can't possibly touch yet, so it never jumps over anything.
pub fn against(
    body: &Body,
    from: Vec3,
    way: Vec3,
    most: f32,
    tri: [Vec3; 3],
    double: bool,
    kind: u8,
) -> Option<Hit> {
    let n = (tri[1] - tri[0]).cross(tri[2] - tri[0]).normalize_or_zero();
    if n == Vec3::ZERO {
        return None;
    }
    // How far its inner line is from the surface's plane, at both ends of both, on the way.
    let (start, end) = ((from - tri[0]).dot(n), (from + way * most - tri[0]).dot(n));
    let lean = body.half.dot(n).abs();
    let (low, high) = (start.min(end) - lean, start.max(end) + lean);
    let reach = body.radius + 2.0 * TOUCHING;
    if low > reach || high < -reach || (!double && high < -2e-4) {
        // Never near the plane, or always behind what is solid from its front only.
        return None;
    }
    let mut part = 0.0f32;
    for step in 0..32 {
        let (p, q) = apart(from + way * part, body.half, tri, n);
        let far = p.distance(q);
        let side = (p - tri[0]).dot(n);
        // Right on the surface there is no way from it but its own.
        let normal = if far > 1e-5 { (p - q) / far } else { n };
        let gap = far - body.radius;
        let closing = -way.dot(normal);
        if closing <= 0.0 {
            return None;
        }
        if gap <= TOUCHING || step == 31 {
            let front = double || side >= -1e-4;
            let depth = (-gap).max(0.0);
            return front.then_some(Hit { part, point: q, normal, depth, kind });
        }
        // Both are convex, so along `normal` it has to come at least as near as this.
        part += gap / closing;
        if part > most {
            return None;
        }
    }
    None
}

/// How far a body is in a triangle, and the way out. A surface with one side isn't in the way
/// of what is behind it.
pub fn overlap(body: &Body, at: Vec3, tri: [Vec3; 3], double: bool) -> Option<(f32, Vec3)> {
    let n = (tri[1] - tri[0]).cross(tri[2] - tri[0]).normalize_or_zero();
    if n == Vec3::ZERO {
        return None;
    }
    let (p, q) = apart(at, body.half, tri, n);
    let far = p.distance(q);
    let front = double || (at - tri[0]).dot(n) >= 0.0;
    let normal = if far > 1e-5 { (p - q) / far } else { n };
    (front && far < body.radius).then_some((body.radius - far, normal))
}

/// Where a line meets a triangle, and whether at its back.
pub fn ray(from: Vec3, way: Vec3, tri: [Vec3; 3]) -> Option<(f32, bool)> {
    let (e1, e2) = (tri[1] - tri[0], tri[2] - tri[0]);
    let p = way.cross(e2);
    let det = e1.dot(p);
    if det.abs() < 1e-9 {
        return None;
    }
    let s = from - tri[0];
    let u = s.dot(p) / det;
    let q = s.cross(e1);
    let v = way.dot(q) / det;
    let t = e2.dot(q) / det;
    (u >= 0.0 && v >= 0.0 && u + v <= 1.0 && (0.0..=1.0).contains(&t)).then_some((t, det < 0.0))
}
