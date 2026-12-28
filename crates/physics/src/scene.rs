//! A small, reusable Rapier scene around the player. All vertices are
//! relative to the cache origin to preserve precision across cell shifts.
use crate::{
    Body, Near, Pages, Touch,
    body::{g, v},
    carry::{Moves, On},
    dispatch::Dispatch,
    pool::{Here, Sees},
    walk::{Line, Tri},
};
use format::solid::ON_FOOT;
use glam::Vec3;
use rapier3d::{
    control::{CharacterLength, KinematicCharacterController},
    parry::{partitioning::Bvh, query, shape::Triangle},
    prelude::*,
};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Moved {
    pub to: Vec3,
    pub touched: Option<(u8, Vec3)>,
}

#[derive(Default)]
pub(crate) struct Scene {
    colliders: ColliderSet,
    bodies: RigidBodySet,
    bvh: Bvh,
    /// Only what stands still, as `bvh` was before what moves came to it.
    still: Bvh,
    /// Of what stands still, and after those of what moves, at the time of `moves`.
    count: u32,
    moving: u32,
    moves: Option<Moves>,
    /// The movers of those.
    carriers: Vec<On>,
    origin: Vec3,
    wide: Vec3,
    near: Vec<Near>,
    revision: u32,
    /// For many bodies: see `gather`.
    gathered: bool,
    /// The search for a way out, see `free.rs`.
    pub finder: crate::free::Finder,
}
/// Metres from the middle of a scene's cell to its sides.
const CELL: f32 = 0.45;
/// How far a scene reaches at least from its cell: for somebody on foot at up to 20 m/s.
const LEAST: Vec3 = Vec3::new(1.0, 2.5, 1.0);
/// The middle of the cell that a place is in.
fn cell(at: Vec3, half: f32) -> Vec3 {
    (at / (2.0 * half)).round() * (2.0 * half)
}
/// One of a few sizes, so that those who ask in turns for a little more and a little less share one scene.
fn size(wide: Vec3) -> Vec3 {
    ((wide * 2.0).ceil() * 0.5).max(LEAST)
}
impl Scene {
    /// What is in it, where its numbers count from and in which order it is searched depend only on the place and the
    /// size, never on who asked before or on which pages came late. Else two walkers who do the same come apart by a
    /// rounding step, and in a narrow place one of them gets through and the other doesn't.
    fn prepare(&mut self, here: Here, near: &[Near], from: Vec3, wide: Vec3) {
        if !(here.gathered && self.gathered && self.has(here.pages, near, from, wide)) {
            let (origin, wide) = (cell(from, CELL), size(wide) + Vec3::splat(CELL));
            self.prepare_still(here.pages, near, origin, wide, false);
        }
        self.prepare_all(here, near);
    }
    fn prepare_all(&mut self, here: Here, near: &[Near]) {
        if self.moves != here.moves {
            self.prepare_moving(here, near);
        }
    }
    /// All that stands still in a box is here already.
    fn has(&self, pool: &Pages, near: &[Near], from: Vec3, wide: Vec3) -> bool {
        self.revision == pool.changes()
            && self.near == near
            && ((from - self.origin).abs() + wide).cmple(self.wide).all()
    }
    fn prepare_still(
        &mut self,
        pool: &Pages,
        near: &[Near],
        origin: Vec3,
        wide: Vec3,
        gathered: bool,
    ) {
        let is = (self.origin, self.wide, self.gathered) == (origin, wide, gathered);
        if is && self.revision == pool.changes() && self.near == near {
            return;
        }
        self.bvh = Bvh::new();
        (self.count, self.moving, self.moves) = (0, 0, None);
        (self.origin, self.wide, self.gathered) = (origin, wide, gathered);
        self.near.clear();
        self.near.extend_from_slice(near);
        self.revision = pool.changes();
        let line = Line {
            from: origin,
            way: Vec3::ZERO,
            wide: self.wide,
        };
        let close = pool.close(near, &line);
        pool.triangles_on_foot(near, &close, &line, &mut |t, _| {
            self.count += self.put(self.count, t, 0) as u32;
        });
        self.still.clone_from(&self.bvh);
    }
    fn prepare_moving(&mut self, here: Here, near: &[Near]) {
        if self.moving > 0 {
            self.bvh.clone_from(&self.still);
        }
        (self.moving, self.moves) = (0, here.moves);
        self.carriers.clear();
        let Some(moves) = here.moves else { return };
        let line = Line {
            from: self.origin,
            way: Vec3::ZERO,
            wide: self.wide,
        };
        here.pages.moving(moves, near, &line, &mut |on, t| {
            if self.carriers.last() != Some(&on) {
                self.carriers.push(on);
            }
            let of = self.carriers.len() as u32;
            self.moving += self.put(self.count + self.moving, t, of) as u32;
        });
    }
    /// Makes a triangle the collider `i`, unless it is too thin or too far off.
    fn put(&mut self, i: u32, ([a, b, c], double, kind): Tri, of: u32) -> bool {
        let from = self.origin;
        if a.min(b).min(c).cmpgt(from + self.wide).any()
            || a.max(b).max(c).cmplt(from - self.wide).any()
        {
            return false;
        }
        let tri = Triangle::new(v(a - from), v(b - from), v(c - from));
        if tri.normal().is_none() {
            return false;
        }
        if i as usize == self.colliders.len() {
            self.colliders
                .insert(ColliderBuilder::triangle(tri.a, tri.b, tri.c));
        }
        let (co, _) = self.colliders.get_unknown_gen_mut(i).unwrap();
        *co.shape_mut().as_triangle_mut().unwrap() = tri;
        let on_foot = kind & ON_FOOT != 0;
        co.user_data = (kind & !ON_FOOT) as u128
            | ((double as u128) << 8)
            | ((on_foot as u128) << 9)
            | ((of as u128) << 16);
        self.bvh.insert(co.compute_aabb(), i);
        true
    }

    fn carrier(&self, of: ColliderHandle) -> Option<On> {
        let of = (self.colliders[of].user_data >> 16) as usize;
        self.carriers.get(of.checked_sub(1)?).copied()
    }

    fn queries(&self) -> QueryPipeline<'_> {
        QueryPipeline {
            bodies: &self.bodies,
            colliders: &self.colliders,
            bvh: &self.bvh,
            dispatcher: &Dispatch,
            filter: QueryFilter::default(),
        }
    }
}

/// Whether a triangle doesn't count.
fn hides(co: &Collider, sees: Sees, on_foot: bool) -> bool {
    if co.user_data & 512 != 0 && !on_foot {
        return true;
    }
    let moves = co.user_data >> 16 != 0;
    sees == Sees::Still && moves || sees == Sees::Movers && !moves
}

/// The half line of a body that lies, or 0.
fn lying(body: &Body) -> Vec3 {
    if body.half.y == 0.0 {
        body.half
    } else {
        Vec3::ZERO
    }
}

/// Whether a triangle counts for a body with its middle at `p`. One that lies is stopped from both sides.
fn front(co: &Collider, p: Vector, lies: Vec3, sees: Sees, on_foot: bool) -> bool {
    if hides(co, sees, on_foot) {
        return false;
    }
    if co.user_data & 256 != 0 || lies != Vec3::ZERO {
        return true;
    }
    let tri = co.shape().as_triangle().unwrap();
    tri.scaled_normal().dot(p - tri.a) >= 0.
}

/// How deep a body that lies is in a triangle, below 0, and the way out. Its middle is at 0 and its line goes to
/// `half` and back from there. It comes out where its middle is, on either side: land has no underside of its own, and
/// a sail from below would stand out of the grass.
fn lies_in([a, b, c]: [Vec3; 3], half: Vec3, radius: f32) -> Option<(f32, Vec3)> {
    let normal = (b - a).cross(c - a).normalize();
    let normal = if normal.dot(a) > 0.0 { -normal } else { normal };
    let ends = [half, -half];
    let [s, t] = ends.map(|p| normal.dot(p - a));
    if s.min(t) > radius {
        return None;
    }
    let edges = [(a, b), (b, c), (c, a)];
    let holds = |p: Vec3| {
        let side = |(a, b): (Vec3, Vec3)| (b - a).cross(p - a).dot(normal);
        let sides = edges.map(side);
        sides.iter().all(|s| *s >= 0.0) || sides.iter().all(|s| *s <= 0.0)
    };
    if s * t < 0.0 && holds(half * ((s + t) / (t - s))) {
        // It goes through: all of it has to come out.
        return Some((s.min(t) - radius, normal));
    }
    // From the triangle to the line, where they are nearest.
    let mut near = Vec3::splat(f32::MAX);
    let mut take = |by: Vec3| {
        if by.length_squared() < near.length_squared() {
            near = by;
        }
    };
    for (end, high) in ends.into_iter().zip([s, t]) {
        if holds(end - normal * high) {
            take(normal * high);
        }
    }
    for (from, to) in edges {
        take(between([-half, half], [from, to]));
    }
    let far = near.length();
    if far >= radius {
        return None;
    }
    let way = if far > 1e-5 { near / far } else { normal };
    Some((far - radius, way))
}

/// The shortest way from the second line to the first.
fn between([p, p1]: [Vec3; 2], [q, q1]: [Vec3; 2]) -> Vec3 {
    let (d, e, r) = (p1 - p, q1 - q, p - q);
    let (dd, ee) = (d.length_squared().max(1e-12), e.length_squared().max(1e-12));
    let (de, dr, er) = (d.dot(e), d.dot(r), e.dot(r));
    let flat = dd * ee - de * de;
    let s = if flat > 1e-9 * dd * ee {
        ((de * er - dr * ee) / flat).clamp(0.0, 1.0)
    } else {
        0.0
    };
    let t = ((de * s + er) / ee).clamp(0.0, 1.0);
    let s = ((de * t - dr) / dd).clamp(0.0, 1.0);
    r + d * s - e * t
}

pub(crate) const SKIN: f32 = 0.002;
/// See `gather`.
const MORE: f32 = 1.2;
impl Touch {
    pub fn out_of(&self, near: &[Near], body: &Body, at: Vec3) -> Vec3 {
        self.here().out_of(near, body, at)
    }
    pub fn slide(&self, near: &[Near], body: &Body, from: Vec3, way: Vec3) -> Moved {
        self.slide_by(near, body, from, way, &mut |_| {})
    }
    pub fn slide_by(
        &self,
        near: &[Near],
        body: &Body,
        from: Vec3,
        way: Vec3,
        corner: &mut dyn FnMut(Vec3),
    ) -> Moved {
        self.here().slide_by(near, body, from, way, corner)
    }
}

impl Here<'_> {
    pub(crate) fn slide_by(
        self,
        near: &[Near],
        body: &Body,
        from: Vec3,
        way: Vec3,
        corner: &mut dyn FnMut(Vec3),
    ) -> Moved {
        // Noclip can end with the eye just inside a wall. Resolve the
        // overlap even when the next input points along it or is zero.
        let free = if body.half == Vec3::ZERO && self.has_pages() {
            from + self.out_of(near, body, from)
        } else {
            from
        };
        if free != from {
            corner(free);
        }
        let from = free;
        // Most long flights are in open air. Test the narrow swept
        // corridor before expanding a scene to include possible slides.
        if way.length_squared() > 1. {
            let padded = Body {
                radius: body.radius + SKIN,
                ..*body
            };
            if self.sweep(near, &padded, from, way).is_none() {
                let to = from + way;
                corner(to);
                return Moved { to, touched: None };
            }
        }
        let kcc = KinematicCharacterController {
            max_slope_climb_angle: std::f32::consts::PI,
            // Below 0: at 0 level ground still counts as one that nothing slips on, and where its normal is rounded
            // to a little less than 1, whoever goes down onto it at all stops dead.
            min_slope_slide_angle: -1.,
            offset: CharacterLength::Absolute(SKIN),
            snap_to_ground: None,
            normal_nudge_factor: 0.00002,
            ..Default::default()
        };
        self.control(near, body, from, way, &kcc, corner)
    }

    pub(crate) fn control(
        self,
        near: &[Near],
        body: &Body,
        from: Vec3,
        way: Vec3,
        kcc: &KinematicCharacterController,
        corner: &mut dyn FnMut(Vec3),
    ) -> Moved {
        let mut scene = self.scene.borrow_mut();
        let mut wide = body.half.abs() + Vec3::splat(body.radius + way.length() + 0.06);
        if kcc.autostep.is_some() {
            wide += Vec3::new(0.35, 0.55, 0.35);
        }
        if kcc.snap_to_ground.is_some() {
            wide.y += 0.5;
        }
        scene.prepare(self, near, from, wide);
        let p = v(from - scene.origin);
        let mut queries = scene.queries();
        let lies = lying(body);
        let keep = |_: ColliderHandle, c: &Collider| front(c, p, lies, self.sees, body.on_foot);
        queries.filter = QueryFilter::default().predicate(&keep);
        // Ground and surface kind are sampled by the walker below. If
        // Parry sees a clear path, KCC would only repeat that cast and
        // generate two sets of unused ground manifolds.
        let shape = body.shape();
        let pose = Pose::from_translation(p);
        if way != Vec3::ZERO
            && queries
                .cast_shape(
                    &pose,
                    v(way),
                    &shape,
                    query::ShapeCastOptions {
                        target_distance: SKIN,
                        max_time_of_impact: 1.,
                        stop_at_penetration: false,
                        ..Default::default()
                    },
                )
                .is_none()
        {
            let to = from + way;
            corner(to);
            return Moved { to, touched: None };
        }
        let mut touched = None;
        let movement = kcc.move_shape(1. / 120., &queries, &shape, &pose, v(way), |hit| {
            touched = Some((
                scene.colliders[hit.handle].user_data as u8,
                g(hit.hit.normal1),
            ));
            corner(from + g(hit.translation_applied));
        });
        let to = from + g(movement.translation);
        corner(to);
        Moved { to, touched }
    }

    /// Holds all that is solid in a box ready, and some metres more: for who asks about many bodies in it, by
    /// what this returns.
    pub(crate) fn gather(self, near: &[Near], at: Vec3, wide: Vec3) -> Self {
        let mut scene = self.scene.borrow_mut();
        let wide = size(wide) + Vec3::splat(MORE);
        scene.prepare_still(self.pages, near, cell(at, MORE), wide, true);
        scene.prepare_all(self, near);
        drop(scene);
        Self {
            gathered: true,
            ..self
        }
    }

    pub(crate) fn out_of(self, near: &[Near], body: &Body, at: Vec3) -> Vec3 {
        // Beside the seam of two triangles the shortest way out of each may lead into the other, to and fro and never
        // out of both. Then whoever is stuck through a face comes out straight, if that leads out.
        self.comes_out(near, body, at, false)
            .or_else(|to_and_fro| self.comes_out(near, body, at, true).map_err(|_| to_and_fro))
            .unwrap_or_else(|to_and_fro| to_and_fro)
    }
    /// The way out, or as an error where the pushes led that didn't get it out.
    fn comes_out(self, near: &[Near], body: &Body, at: Vec3, straight: bool) -> Result<Vec3, Vec3> {
        let mut out = Vec3::ZERO;
        for _ in 0..8 {
            let (deepest, correction) = self.deepest_by(near, body, at + out, straight);
            if deepest >= -0.00001 {
                return Ok(out);
            }
            out += correction;
        }
        Err(out)
    }

    /// How far the body is in what it is deepest in, below 0, and the way out of that.
    pub(crate) fn deepest(self, near: &[Near], body: &Body, at: Vec3) -> (f32, Vec3) {
        self.deepest_by(near, body, at, false)
    }
    /// What holds only whoever is on foot never pushes: who comes in from its back would be put out again halfway.
    /// `straight`: out of a face that the body's line goes through the way is along its normal, never past its edge.
    fn deepest_by(self, near: &[Near], body: &Body, at: Vec3, straight: bool) -> (f32, Vec3) {
        let mut scene = self.scene.borrow_mut();
        let capsule = body.shape();
        let ball = Ball::new(body.radius);
        let shape: &dyn Shape = if body.half == Vec3::ZERO {
            &ball
        } else {
            &capsule
        };
        scene.prepare(self, near, at, body.half.abs() + Vec3::splat(body.radius));
        let pose = Pose::from_translation(v(at - scene.origin));
        let mut deepest = 0.;
        let mut correction = Vec3::ZERO;
        let lies = lying(body);
        for (_, co) in scene
            .queries()
            .intersect_aabb_conservative(shape.compute_aabb(&pose))
        {
            let t = co.shape().as_triangle().unwrap();
            if lies != Vec3::ZERO {
                let corners = [t.a, t.b, t.c].map(|p| g(p - pose.translation));
                if !hides(co, self.sees, false)
                    && let Some((dist, way)) = lies_in(corners, lies, body.radius)
                    && dist < deepest
                {
                    (deepest, correction) = (dist, way * (SKIN - dist));
                }
                continue;
            }
            let normal = t.normal().unwrap();
            let rel = pose.translation - t.a;
            let side = normal.dot(rel);
            if side < 0. && co.user_data & 256 == 0 || hides(co, self.sees, false) {
                continue;
            }
            let plane = rapier3d::parry::shape::HalfSpace {
                normal: if side < 0. { -normal } else { normal },
            };
            let of_plane = query::details::contact_halfspace_support_map(
                &Pose::from_translation(rel),
                &plane,
                &capsule,
                0.,
            );
            if let Some(of_plane) = of_plane
                && let Ok(Some(hit)) = query::contact(co.position(), co.shape(), &pose, shape, 0.)
                && hit.dist < deepest
            {
                deepest = hit.dist;
                correction = if straight && of_plane.dist < -body.radius {
                    g(plane.normal) * (SKIN - of_plane.dist)
                } else {
                    g(hit.normal1) * (SKIN - hit.dist)
                };
            }
        }
        (deepest, correction)
    }
}

impl Here<'_> {
    // The controller prepared this region, including the full snap distance.
    pub(crate) fn ground(self, at: Vec3, down: f32) -> Option<crate::Hit> {
        let scene = self.scene.borrow();
        let p = v(at - scene.origin);
        let mut queries = scene.queries();
        let keep = |_: ColliderHandle, c: &Collider| front(c, p, Vec3::ZERO, self.sees, false);
        queries.filter = QueryFilter::default().predicate(&keep);
        let (handle, h) = queries.cast_shape(
            &Pose::from_translation(p),
            -Vector::Y,
            &crate::walker::body().shape(),
            query::ShapeCastOptions {
                max_time_of_impact: down,
                stop_at_penetration: false,
                ..Default::default()
            },
        )?;
        Some(crate::Hit {
            part: h.time_of_impact / down,
            point: g(h.witness1) + scene.origin,
            normal: g(h.normal1),
            kind: scene.colliders[handle].user_data as u8,
            depth: 0.,
            on: scene.carrier(handle),
        })
    }
    /// Somebody on foot goes from `at` along `way`, and gives the part of it that is free with a
    /// skin's width to spare, and what they meet. `seen` is where the controller looked from: what
    /// was behind a surface there is left out here as well.
    pub(crate) fn feel(
        self,
        body: &Body,
        seen: Vec3,
        at: Vec3,
        way: Vec3,
    ) -> (f32, Option<Vec3>) {
        let scene = self.scene.borrow();
        let mut queries = scene.queries();
        let p = v(seen - scene.origin);
        let keep = |_: ColliderHandle, c: &Collider| front(c, p, Vec3::ZERO, self.sees, body.on_foot);
        queries.filter = QueryFilter::default().predicate(&keep);
        let hit = queries.cast_shape(
            &Pose::from_translation(v(at - scene.origin)),
            v(way),
            &body.shape(),
            query::ShapeCastOptions {
                target_distance: SKIN,
                max_time_of_impact: 1.,
                stop_at_penetration: false,
                ..Default::default()
            },
        );
        hit.map_or((1., None), |(_, h)| (h.time_of_impact, Some(g(h.normal1))))
    }
    // At the lip of a step the capsule normal points out diagonally.
    // Ask Parry for the touching tread before deciding it is too steep.
    pub(crate) fn support(self, at: Vec3, normal: Vec3) -> Vec3 {
        use rapier3d::parry::query::PointQuery;
        let scene = self.scene.borrow();
        let local = v(at - scene.origin);
        let bounds = Aabb::from_half_extents(local, Vector::splat(0.015));
        let mut face = normal;
        for (_, co) in scene.queries().intersect_aabb_conservative(bounds) {
            if hides(co, self.sees, false) {
                continue;
            }
            let t = co.shape().as_triangle().unwrap();
            if let Some(n) = t.normal()
                && n.y > face.y
                && t.distance_to_local_point(local, false) < 0.015
            {
                face = g(n);
            }
        }
        face
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HALF: Vec3 = Vec3::new(2.0, 0.0, 0.0);
    fn at(x: f32) -> [Vec3; 3] {
        // A wall across the line, solid from +x.
        [
            Vec3::new(x, -5.0, 5.0),
            Vec3::new(x, -5.0, -5.0),
            Vec3::new(x, 5.0, 0.0),
        ]
    }

    #[test]
    fn a_tip_in_a_wall_is_as_deep_as_it_is() {
        for (wall, deep) in [
            (-2.4, 0.1),
            (-2.0, 0.5),
            (-1.0, 1.5),
            (0.5, 3.0),
            (1.9, 4.4),
        ] {
            let (d, way) = lies_in(at(wall), HALF, 0.5).expect("in it");
            // It comes out to the side where its middle is.
            let (deep, to) = if wall < 0.0 {
                (deep, Vec3::X)
            } else {
                (5.0 - deep, -Vec3::X)
            };
            assert!(
                (d + deep).abs() < 1e-4 && way.distance(to) < 1e-4,
                "{wall}: {d} {way}"
            );
        }
        assert_eq!(lies_in(at(-2.6), HALF, 0.5), None);
        assert_eq!(lies_in(at(2.6), HALF, 0.5), None);
    }

    #[test]
    fn beside_an_edge_the_way_out_is_away_from_it() {
        // The line goes by 0.3 m over the top corner.
        let tri = at(0.0).map(|p| p - Vec3::Y * 5.3);
        let (d, way) = lies_in(tri, HALF, 0.5).expect("near it");
        assert!(
            (d + 0.2).abs() < 1e-4 && way.distance(Vec3::Y) < 1e-4,
            "{d} {way}"
        );
        assert_eq!(lies_in(tri.map(|p| p - Vec3::Y * 0.3), HALF, 0.5), None);
    }
}
