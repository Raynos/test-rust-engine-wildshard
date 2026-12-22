//! Use the same Parry face fast path for Rapier's controller and public sweeps.
use crate::body::cast;
use rapier3d::{
    math::{Pose, Vector},
    parry::{query::*, shape::Shape},
};

pub(crate) struct Dispatch;

impl QueryDispatcher for Dispatch {
    fn cast_shapes(
        &self,
        p: &Pose,
        d: Vector,
        a: &dyn Shape,
        b: &dyn Shape,
        o: ShapeCastOptions,
    ) -> Result<Option<ShapeCastHit>, Unsupported> {
        if let (Some(t), Some(c)) = (a.as_triangle(), b.as_capsule()) {
            return Ok(cast(t, c, p, d, o));
        }
        DefaultQueryDispatcher.cast_shapes(p, d, a, b, o)
    }
    fn intersection_test(
        &self,
        p: &Pose,
        a: &dyn Shape,
        b: &dyn Shape,
    ) -> Result<ShapeIntersection, Unsupported> {
        DefaultQueryDispatcher.intersection_test(p, a, b)
    }
    fn distance(
        &self,
        p: &Pose,
        a: &dyn Shape,
        b: &dyn Shape,
    ) -> Result<ShapeDistance, Unsupported> {
        DefaultQueryDispatcher.distance(p, a, b)
    }
    fn contact(
        &self,
        p: &Pose,
        a: &dyn Shape,
        b: &dyn Shape,
        d: f32,
    ) -> Result<Option<Contact>, Unsupported> {
        DefaultQueryDispatcher.contact(p, a, b, d)
    }
    fn closest_points(
        &self,
        p: &Pose,
        a: &dyn Shape,
        b: &dyn Shape,
        d: f32,
    ) -> Result<ClosestPoints, Unsupported> {
        DefaultQueryDispatcher.closest_points(p, a, b, d)
    }
    fn cast_shapes_nonlinear(
        &self,
        p: &NonlinearRigidMotion,
        a: &dyn Shape,
        q: &NonlinearRigidMotion,
        b: &dyn Shape,
        start: f32,
        end: f32,
        stop: bool,
    ) -> Result<Option<ShapeCastHit>, Unsupported> {
        DefaultQueryDispatcher.cast_shapes_nonlinear(p, a, q, b, start, end, stop)
    }
}
