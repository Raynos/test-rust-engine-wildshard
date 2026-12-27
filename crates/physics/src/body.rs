//! A ball or a capsule against one triangle.

use glam::Vec3;

/// A ball of `radius`, or a capsule: all balls with their middle from `-half` to `half`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Body {
    pub radius: f32,
    pub half: Vec3,
    /// Somebody on foot: `format::solid::ON_FOOT` holds them.
    pub on_foot: bool,
}

impl Body {
    pub const fn ball(radius: f32) -> Self {
        Self {
            radius,
            half: Vec3::ZERO,
            on_foot: false,
        }
    }
    /// Standing upright, `tall` metres in all.
    pub const fn capsule(radius: f32, tall: f32) -> Self {
        Self {
            radius,
            half: Vec3::new(0.0, (tall * 0.5 - radius).max(0.0), 0.0),
            on_foot: false,
        }
    }
    pub const fn on_foot(self) -> Self {
        Self {
            on_foot: true,
            ..self
        }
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
    /// The mover that it belongs to.
    pub on: Option<On>,
}

use crate::carry::On;
use format::solid::ON_FOOT;
use crate::{
    Near, Pages,
    walk::{Line, Tri},
};
use rapier3d::math::{Pose, Vector};
use rapier3d::parry::{
    query::{Ray, RayCast, ShapeCastHit, ShapeCastOptions, ShapeCastStatus, contact, details},
    shape::{Ball, Capsule, HalfSpace, SupportMap, Triangle},
};
use std::cell::Cell;

pub(crate) fn v(p: Vec3) -> Vector {
    Vector::from_array(p.to_array())
}
pub(crate) fn g(p: Vector) -> Vec3 {
    Vec3::from_array(p.to_array())
}

impl Body {
    pub(crate) fn shape(&self) -> Capsule {
        Capsule::new(-v(self.half), v(self.half), self.radius)
    }

    /// Whether it is in a triangle by more than `deep` metres, whichever side of that shows.
    pub(crate) fn is_in(&self, at: Vec3, tri: [Vec3; 3], deep: f32) -> bool {
        let [a, b, c] = tri.map(|p| v(p - at));
        let (here, t) = (Pose::IDENTITY, Triangle::new(a, b, c));
        let hit = contact(&here, &t, &here, &self.shape(), 0.0);
        hit.is_ok_and(|h| h.is_some_and(|h| h.dist < -deep))
    }
    /// The same, and `rounds` counts what it takes.
    pub(crate) fn is_in_after(&self, at: Vec3, tri: [Vec3; 3], deep: f32, rounds: &Cell<u32>) -> bool {
        let [a, b, c] = tri.map(|p| v(p - at));
        let t = Counted { t: Triangle::new(a, b, c), rounds };
        details::contact_support_map_support_map(&Pose::IDENTITY, &t, &self.shape(), 0.0).is_some_and(|h| h.dist < -deep)
    }

    /// Where it meets a triangle on its way, if that is before the part `most` of it, which then gets less.
    pub(crate) fn meets(&self, from: Vec3, way: Vec3, tri: Tri, most: &mut f32) -> Option<Hit> {
        let mut hit = self.meets_in(from, way, tri, most, &Cell::new(0))?;
        if hit.part == 0. {
            let [a, b, c] = tri.0.map(|p| v(p - from));
            let t = Triangle::new(a, b, c);
            hit.depth = details::contact_support_map_support_map(&Pose::IDENTITY, &t, &self.shape(), 0.)
                .map_or(0., |c| (-c.dist).max(0.));
        }
        Some(hit)
    }
    /// The same without the depth, and `rounds` counts what it takes: at an edge that it grazes a hundred times as
    /// much as on a face.
    pub(crate) fn meets_in(
        &self,
        from: Vec3,
        way: Vec3,
        tri: Tri,
        most: &mut f32,
        rounds: &Cell<u32>,
    ) -> Option<Hit> {
        let ([a, b, c], double, kind) = tri;
        let wide = self.half.abs() + Vec3::splat(self.radius + 0.001);
        let to = from + way * *most;
        if a.min(b).min(c).cmpgt(from.max(to) + wide).any()
            || a.max(b).max(c).cmplt(from.min(to) - wide).any()
        {
            return None;
        }
        let t = Triangle::new(v(a - from), v(b - from), v(c - from));
        if !double && t.scaled_normal().dot(t.a) > 0. {
            return None;
        }
        let options = ShapeCastOptions {
            max_time_of_impact: *most,
            stop_at_penetration: false,
            ..Default::default()
        };
        let shape = self.shape();
        let t = Counted { t, rounds };
        let h = cast_in(&t, &shape, &Pose::IDENTITY, v(way), options)?;
        *most = h.time_of_impact;
        Some(Hit {
            part: *most,
            point: from + g(h.witness1),
            normal: g(h.normal1),
            kind: kind & !ON_FOOT,
            depth: 0.,
            on: None,
        })
    }
}

pub fn ray(from: Vec3, way: Vec3, tri: [Vec3; 3]) -> Option<(f32, bool)> {
    let [a, b, c] = tri.map(v);
    let t = Triangle::new(a, b, c);
    let hit = t.cast_local_ray_and_get_normal(&Ray::new(v(from), v(way)), 1., false)?;
    Some((hit.time_of_impact, t.scaled_normal().dot(v(way)) > 0.))
}

/// Whether a place in the triangle's plane lies within its edges. Parry's `contains_point` also
/// asks how far off the plane it is, and allows a small triangle less than an `f32` can tell a
/// metre away: then rounding decides, and with it where the scene was last built.
fn holds(t: &Triangle, p: Vector) -> bool {
    let n = t.scaled_normal();
    let inside = |a: Vector, b: Vector| n.dot((b - a).cross(p - a)) >= 0.;
    inside(t.a, t.b) && inside(t.b, t.c) && inside(t.c, t.a)
}

// The supporting plane gives an exact first hit when its witness is
// on the triangle. Only edges and vertices need the general GJK cast.
pub(crate) fn cast(
    t: &Triangle,
    shape: &Capsule,
    pos: &Pose,
    way: Vector,
    options: ShapeCastOptions,
) -> Option<ShapeCastHit> {
    let rounds = &Cell::new(0);
    cast_in(&Counted { t: *t, rounds }, shape, pos, way, options)
}
/// A triangle that counts how often it is asked for its farthest corner. That is once in each round of a search for an edge.
struct Counted<'a> {
    t: Triangle,
    rounds: &'a Cell<u32>,
}
impl SupportMap for Counted<'_> {
    fn local_support_point(&self, dir: Vector) -> Vector {
        self.rounds.set(self.rounds.get() + 1);
        self.t.local_support_point(dir)
    }
}
fn cast_in(
    counted: &Counted,
    shape: &Capsule,
    pos: &Pose,
    way: Vector,
    options: ShapeCastOptions,
) -> Option<ShapeCastHit> {
    let t = &counted.t;
    let mut normal = t.normal()?;
    let relative = Pose::from_translation(pos.translation - t.a);
    if normal.dot(relative.translation) < 0. {
        normal = -normal;
    }
    let (low, high) = (shape.segment.a, shape.segment.b);
    // One that lies has no lower cap. If it is on both sides of the face's plane, that says nothing.
    let lies = low.x != high.x || low.z != high.z;
    let spans = lies && normal.dot(relative.translation) < normal.dot(low).abs();
    let mut plane = if spans {
        None
    } else {
        details::cast_shapes_halfspace_support_map(
            &relative,
            way,
            &HalfSpace { normal },
            shape,
            options,
        )
    };
    if let Some(h) = &mut plane {
        h.witness1 += t.a;
        if way.dot(normal) < 0. && normal.dot(shape.segment.a) == 0. && !holds(t, h.witness1) {
            // Parallel to the face, either end can be the support point.
            let other = h.witness1 - 2. * (h.witness2 + normal * shape.radius);
            if holds(t, other) {
                h.witness1 = other;
                h.witness2 = -h.witness2 - 2. * normal * shape.radius;
            }
        }
        if way.dot(normal) < 0. && holds(t, h.witness1) {
            return plane;
        }
    } else if normal.dot(relative.translation)
        > shape.radius + options.target_distance + normal.dot(shape.segment.a).abs()
    {
        return None;
    }
    // Where only one cap can reach, Parry can cast its centre against
    // the rounded edges. This avoids GJK noise along flat tessellations.
    let end = pos.translation + way * options.max_time_of_impact;
    // A vertical sweep adds only the volume swept by the leading cap.
    // In particular the side already resting against a riser cannot
    // block an upward cast because of a noisy grazing GJK normal.
    let vertical = way.x == 0. && way.z == 0.;
    let cap = if !lies && vertical && way.y > 0. {
        high
    } else if !lies
        && (vertical
            || low == high
            || t.a.y.max(t.b.y).max(t.c.y) <= pos.translation.y.min(end.y) + low.y)
    {
        low
    } else if !lies && t.a.y.min(t.b.y).min(t.c.y) >= pos.translation.y.max(end.y) + high.y {
        high
    } else {
        let mut hit = details::cast_shapes_support_map_support_map(pos, way, counted, shape, options)?;
        // When sliding parallel to a face, casting a rounded support map
        // can report a slight inward tilt even on a straight wall.
        if way.dot(normal) >= 0. && hit.normal1.dot(normal) > 0.95 {
            return None;
        }
        if hit.normal1.dot(normal) > 0.999 {
            hit.normal1 = normal;
            hit.normal2 = -normal;
        }
        return (hit.normal1.dot(way) < -1e-5 * way.length()).then_some(hit);
    };
    let ray = Ray::new(pos.translation + cap, way);
    let radius = shape.radius + options.target_distance;
    let time = t
        .edges()
        .iter()
        .filter_map(|e| {
            Capsule::new(e.a, e.b, radius).cast_local_ray(&ray, options.max_time_of_impact, true)
        })
        .min_by(f32::total_cmp)?;
    let contact = details::contact_convex_polyhedron_ball(
        &Pose::from_translation(ray.point_at(time)),
        t,
        &Ball::new(shape.radius),
        f32::MAX,
    )?;
    (contact.normal1.dot(way) < -1e-5 * way.length()).then_some(ShapeCastHit {
        normal1: contact.normal1,
        normal2: contact.normal2,
        witness1: contact.point1,
        witness2: contact.point2 + cap,
        time_of_impact: time,
        status: if time == 0. {
            ShapeCastStatus::PenetratingOrWithinTargetDist
        } else {
            ShapeCastStatus::Converged
        },
        subshape1: 0,
        subshape2: 0,
    })
}

impl Pages {
    pub fn sweep(&self, near: &[Near], body: &Body, from: Vec3, way: Vec3) -> Option<Hit> {
        let wide = body.half.abs() + Vec3::splat(body.radius + 0.001);
        let line = Line { from, way, wide };
        let close = self.close(near, &line);
        let mut best = None;
        let mut each = |tri: Tri, most: &mut f32| {
            if let Some(h) = body.meets(from, way, tri, most) {
                best = Some(h);
            }
        };
        if body.on_foot {
            self.triangles_on_foot(near, &close, &line, &mut each);
        } else {
            self.triangles(near, &close, &line, &mut each);
        }
        best
    }
}
