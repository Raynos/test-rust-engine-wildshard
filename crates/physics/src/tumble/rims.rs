//! Where two floors meet that belong to different bodies, as a landing and the lift before it, a crate would run into
//! the side of the second one: it is sunk into the first by a millimetre, and Rapier smooths the edges only within one
//! mesh. So whatever reaches no higher than a rim over a thing's underside is a floor to it, and never a wall.

use rapier3d::parry::bounding_volume::Aabb;
use rapier3d::prelude::*;

/// Metres over its underside up to which a thing slides over an edge.
const RIM: f32 = 0.02;
/// How steep a side has to be before it may be such an edge: the most that its direction points up.
const STEEP: f32 = 0.9;
/// Something that goes on so far above the rim is a wall.
const HIGH: f32 = 0.1;

pub(super) struct Rims;

impl PhysicsHooks for Rims {
    fn modify_solver_contacts(&self, context: &mut ContactModificationContext) {
        let [a, b] = [context.collider1, context.collider2].map(|c| context.colliders.get(c));
        let (Some(a), Some(b)) = (a, b) else { return };
        let (thing, floor, is_first) = match (a.shape().as_trimesh(), b.shape().as_trimesh()) {
            (None, Some(_)) => (a, b, true),
            (Some(_), None) => (b, a, false),
            _ => return,
        };
        let Some(m) = context.rigid_mut().filter(|m| m.normal.y.abs() < STEEP) else { return };
        let Some(mesh) = floor.shape().as_trimesh() else { return };
        let rim = thing.compute_aabb().mins.y + RIM;
        let back = floor.position().inverse();
        m.solver_contacts.retain(|c| {
            let p = if is_first { c.anchor2 } else { c.anchor1 };
            if p.y > rim {
                return true;
            }
            let above = Aabb::new(
                Vector::new(p.x - RIM, rim, p.z - RIM),
                Vector::new(p.x + RIM, rim + HIGH, p.z + RIM),
            );
            mesh.bvh().intersect_aabb(&above.transform_by(&back)).next().is_some()
        });
    }
}
