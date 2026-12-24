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
}
impl Scene {
    fn prepare(&mut self, here: Here, near: &[Near], from: Vec3, wide: Vec3) {
        self.prepare_still(here.pages, near, from, wide);
        if self.moves != here.moves {
            self.prepare_moving(here, near);
        }
    }
    fn prepare_still(&mut self, pool: &Pages, near: &[Near], from: Vec3, wide: Vec3) {
        if self.revision == pool.changes()
            && self.near == near
            && ((from - self.origin).abs() + wide).cmple(self.wide).all()
        {
            return;
        }
        for i in 0..self.count + self.moving {
            self.bvh.remove(i);
        }
        (self.count, self.moving, self.moves) = (0, 0, None);
        self.origin = from;
        self.wide = wide + Vec3::splat(0.45);
        self.near.clear();
        self.near.extend_from_slice(near);
        self.revision = pool.changes();
        let line = Line {
            from,
            way: Vec3::ZERO,
            wide: self.wide,
        };
        let close = pool.close(near, &line);
        pool.triangles(near, &close, &line, &mut |t, _| {
            self.count += self.put(self.count, t, 0) as u32;
        });
    }
    fn prepare_moving(&mut self, here: Here, near: &[Near]) {
        for i in self.count..self.count + self.moving {
            self.bvh.remove(i);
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
        co.user_data = kind as u128 | ((double as u128) << 8) | ((of as u128) << 16);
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
fn hides(co: &Collider, sees: Sees) -> bool {
    let moves = co.user_data >> 16 != 0;
    sees == Sees::Still && moves || sees == Sees::Movers && !moves
}

fn front(co: &Collider, p: Vector, sees: Sees) -> bool {
    if hides(co, sees) {
        return false;
    }
    if co.user_data & 256 != 0 {
        return true;
    }
    let tri = co.shape().as_triangle().unwrap();
    tri.scaled_normal().dot(p - tri.a) >= 0.
}

pub(crate) const SKIN: f32 = 0.002;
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
            min_slope_slide_angle: 0.,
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
        let keep = |_: ColliderHandle, c: &Collider| front(c, p, self.sees);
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

    pub(crate) fn out_of(self, near: &[Near], body: &Body, at: Vec3) -> Vec3 {
        let mut out = Vec3::ZERO;
        for _ in 0..8 {
            let (deepest, correction) = self.deepest(near, body, at + out);
            if deepest >= -0.00001 {
                break;
            }
            out += correction;
        }
        out
    }

    /// How far the body is in what it is deepest in, below 0, and the way out of that.
    pub(crate) fn deepest(self, near: &[Near], body: &Body, at: Vec3) -> (f32, Vec3) {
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
        for (_, co) in scene
            .queries()
            .intersect_aabb_conservative(shape.compute_aabb(&pose))
        {
            let t = co.shape().as_triangle().unwrap();
            let normal = t.normal().unwrap();
            let rel = pose.translation - t.a;
            let side = normal.dot(rel);
            if side < 0. && co.user_data & 256 == 0 || hides(co, self.sees) {
                continue;
            }
            let plane = rapier3d::parry::shape::HalfSpace {
                normal: if side < 0. { -normal } else { normal },
            };
            if query::details::contact_halfspace_support_map(
                &Pose::from_translation(rel),
                &plane,
                &capsule,
                0.,
            )
            .is_some()
                && let Ok(Some(hit)) = query::contact(co.position(), co.shape(), &pose, shape, 0.)
                && hit.dist < deepest
            {
                deepest = hit.dist;
                correction = g(hit.normal1) * (SKIN - hit.dist);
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
        let keep = |_: ColliderHandle, c: &Collider| front(c, p, self.sees);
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
    pub(crate) fn feel(self, seen: Vec3, at: Vec3, way: Vec3) -> (f32, Option<Vec3>) {
        let scene = self.scene.borrow();
        let mut queries = scene.queries();
        let p = v(seen - scene.origin);
        let keep = |_: ColliderHandle, c: &Collider| front(c, p, self.sees);
        queries.filter = QueryFilter::default().predicate(&keep);
        let hit = queries.cast_shape(
            &Pose::from_translation(v(at - scene.origin)),
            v(way),
            &crate::walker::body().shape(),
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
            if hides(co, self.sees) {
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
