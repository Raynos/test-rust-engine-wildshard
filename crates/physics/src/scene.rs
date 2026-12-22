//! A small, reusable Rapier scene around the player. All vertices are
//! relative to the cache origin to preserve precision across cell shifts.
use crate::{
    Body, Near, Touch,
    body::{g, v},
    dispatch::Dispatch,
    walk::Line,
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
    count: u32,
    origin: Vec3,
    wide: Vec3,
    near: Vec<Near>,
    revision: u32,
}
impl Scene {
    fn prepare(&mut self, pool: &Touch, near: &[Near], from: Vec3, wide: Vec3) {
        if self.revision == pool.changes()
            && self.near == near
            && ((from - self.origin).abs() + wide).cmple(self.wide).all()
        {
            return;
        }
        for i in 0..self.count {
            self.bvh.remove(i);
        }
        self.count = 0;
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
        pool.triangles(near, &close, &line, &mut |([a, b, c], double, kind), _| {
            if a.min(b).min(c).cmpgt(from + self.wide).any()
                || a.max(b).max(c).cmplt(from - self.wide).any()
            {
                return;
            }
            let tri = Triangle::new(v(a - from), v(b - from), v(c - from));
            if tri.normal().is_none() {
                return;
            }
            let i = self.count;
            self.count += 1;
            if i as usize == self.colliders.len() {
                self.colliders
                    .insert(ColliderBuilder::triangle(tri.a, tri.b, tri.c));
            }
            let (co, _) = self.colliders.get_unknown_gen_mut(i).unwrap();
            *co.shape_mut().as_triangle_mut().unwrap() = tri;
            co.user_data = kind as u128 | ((double as u128) << 8);
            self.bvh.insert(co.compute_aabb(), i);
        });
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

fn front(co: &Collider, p: Vector) -> bool {
    if co.user_data & 256 != 0 {
        return true;
    }
    let tri = co.shape().as_triangle().unwrap();
    tri.scaled_normal().dot(p - tri.a) >= 0.
}

pub(crate) const SKIN: f32 = 0.002;
impl Touch {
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
        &self,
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
        let keep = |_: ColliderHandle, c: &Collider| front(c, p);
        queries.filter = QueryFilter::default().predicate(&keep);
        let mut touched = None;
        let movement = kcc.move_shape(
            1. / 120.,
            &queries,
            &body.shape(),
            &Pose::from_translation(p),
            v(way),
            |hit| {
                touched = Some((
                    scene.colliders[hit.handle].user_data as u8,
                    g(hit.hit.normal1),
                ));
                corner(from + g(hit.translation_applied));
            },
        );
        let to = from + g(movement.translation);
        corner(to);
        Moved { to, touched }
    }

    pub fn out_of(&self, near: &[Near], body: &Body, at: Vec3) -> Vec3 {
        let mut scene = self.scene.borrow_mut();
        let mut out = Vec3::ZERO;
        let shape = body.shape();
        for _ in 0..8 {
            scene.prepare(
                self,
                near,
                at + out,
                body.half.abs() + Vec3::splat(body.radius),
            );
            let pose = Pose::from_translation(v(at + out - scene.origin));
            let mut deepest = 0.;
            let mut correction = Vec3::ZERO;
            for (_, co) in scene
                .queries()
                .intersect_aabb_conservative(shape.compute_aabb(&pose))
            {
                if front(co, pose.translation)
                    && let Ok(Some(hit)) =
                        query::contact(co.position(), co.shape(), &pose, &shape, 0.)
                    && hit.dist < deepest
                {
                    deepest = hit.dist;
                    correction = g(hit.normal1) * (SKIN - hit.dist);
                }
            }
            if deepest >= -0.00001 {
                break;
            }
            out += correction;
        }
        out
    }
}

impl Touch {
    // At the lip of a step the capsule normal points out diagonally.
    // Ask Parry for the touching tread before deciding it is too steep.
    pub(crate) fn support(&self, at: Vec3, normal: Vec3) -> Vec3 {
        use rapier3d::parry::query::PointQuery;
        let scene = self.scene.borrow();
        let local = v(at - scene.origin);
        let bounds = Aabb::from_half_extents(local, Vector::splat(0.015));
        let mut face = normal;
        for (_, co) in scene.queries().intersect_aabb_conservative(bounds) {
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
