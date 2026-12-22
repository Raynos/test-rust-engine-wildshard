//! Isolate Rapier's kinematic friction before wiring platform IDs into zone pages.
use rapier3d::{
    control::{CharacterLength::Absolute, KinematicCharacterController},
    parry::{partitioning::Bvh, query::DefaultQueryDispatcher},
    prelude::*,
};
use std::time::Instant;

fn main() {
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut bvh = Bvh::new();
    let velocity = Vector::X * 3.;
    let floor = bodies.insert(RigidBodyBuilder::kinematic_velocity_based().linvel(velocity));
    let id = colliders.insert_with_parent(ColliderBuilder::cuboid(2., 0.1, 2.), floor, &mut bodies);
    let kcc = KinematicCharacterController {
        offset: Absolute(0.002),
        snap_to_ground: None,
        ..Default::default()
    };
    let shape = Capsule::new_y(0.6, 0.3);
    let dt = 1. / 120.;
    let mut samples = Vec::new();
    for _ in 0..21 {
        let mut centre = Vector::Y * 1.002;
        let mut deck = Vector::ZERO;
        let start = Instant::now();
        for _ in 0..1200 {
            bodies[floor].set_translation(deck, false);
            bodies.propagate_modified_body_positions_to_colliders(&mut colliders);
            bvh.insert_or_update_partially(colliders[id].compute_aabb(), id.into_raw_parts().0, 0.);
            let queries = QueryPipeline {
                bodies: &bodies,
                colliders: &colliders,
                bvh: &bvh,
                dispatcher: &DefaultQueryDispatcher,
                filter: QueryFilter::default(),
            };
            let m = kcc.move_shape(
                dt,
                &queries,
                &shape,
                &Pose::from_translation(centre),
                -Vector::Y * 0.005,
                |_| {},
            );
            centre += m.translation;
            deck += velocity * dt;
            assert!(
                m.grounded && (centre - deck - Vector::Y * 1.002).length() < 0.002,
                "{centre} {deck}"
            );
        }
        samples.push(start.elapsed().as_secs_f64() * 1e6 / 1200.);
    }
    samples.sort_by(f64::total_cmp);
    println!(
        "30 m ride, median {:.2} us/tick including pose and BVH update",
        samples[10]
    );
}
