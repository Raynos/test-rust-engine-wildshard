//! Where somebody gets off a mount, a board, a boat or a ship.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, floor, land};
use physics::{BOAR, BOARD, BOAT, Body, CAMEL, ELK, EYES, HORSE, Mount, Rider, SHIP, TALL};
use physics::{Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;
const LEGS: [&Mount; 4] = [&HORSE, &CAMEL, &BOAR, &ELK];

fn with(more: &[Vec<Tri>]) -> Touch {
    land(&[&[floor(0.0)], more].concat().concat(), false)
}
/// A wall 3 m high.
fn wall(x: [f32; 2], z: [f32; 2]) -> Vec<Tri> {
    let [low, high] = [0, 1].map(|i| Vec3::new(x[i], i as f32 * 4.0 - 1.0, z[i]));
    block(low, high)
}
/// Its feet have come down over `x`, `z`, and it looks along +z.
fn on(t: &Touch, mount: &'static Mount, x: f32, z: f32) -> Rider {
    let at = Vec3::new(x, mount.hovers, z);
    let mut r = Rider::on(mount, at, Vec3::ZERO, 0.0);
    for _ in 0..30 {
        r.go(t, &HERE, Wish::default(), None, DT);
    }
    r
}
fn off(t: &Touch, r: &Rider) -> Option<Vec3> {
    r.gets_off(t, &HERE).map(|(eyes, _)| eyes - Vec3::Y * EYES)
}
fn is_free(t: &Touch, feet: Vec3) -> bool {
    let middle = feet + Vec3::Y * (TALL * 0.5);
    t.out_of(&HERE, &Body::capsule(0.3, TALL), middle) == Vec3::ZERO && !t.inside(&HERE, middle)
}

#[test]
fn in_the_open_they_stand_at_its_left_and_a_board_is_left_where_it_is() {
    let t = with(&[]);
    for mount in LEGS {
        let feet = off(&t, &on(&t, mount, 0.0, 0.0)).expect("room");
        assert!((0.6..1.5).contains(&feet.x) && feet.z.abs() < 0.1, "{feet}");
        assert!((0.0..0.05).contains(&feet.y), "{feet}");
    }
    let r = on(&t, &BOARD, 0.0, 0.0);
    assert!(off(&t, &r).expect("room").distance(r.feet()) < 1e-4);
}

#[test]
fn nobody_gets_off_through_a_wall() {
    // At the left a thin one with open ground behind it, then one at each side, then one behind as well.
    let left = wall([0.45, 0.5], [-9.0, 9.0]);
    let right = wall([-0.5, -0.45], [-9.0, 9.0]);
    let behind = wall([-0.5, 0.5], [-1.0, -0.95]);
    for mount in LEGS {
        let t = with(std::slice::from_ref(&left));
        let feet = off(&t, &on(&t, mount, 0.0, 0.0)).expect("room");
        assert!(feet.x < -0.6 && is_free(&t, feet), "{feet}");
        let t = with(&[left.clone(), right.clone()]);
        let feet = off(&t, &on(&t, mount, 0.0, 0.0)).expect("room");
        assert!(
            feet.z < -0.6 && feet.x.abs() < 0.2 && is_free(&t, feet),
            "{feet}"
        );
        let t = with(&[left.clone(), right.clone(), behind.clone()]);
        let feet = off(&t, &on(&t, mount, 0.0, 0.0)).expect("room");
        assert!(
            feet.z > 0.6 && feet.x.abs() < 0.2 && is_free(&t, feet),
            "{feet}"
        );
    }
}

#[test]
fn from_a_shaft_that_nobody_can_walk_out_of_they_stay_up() {
    let t = with(&[
        wall([0.5, 1.5], [-2.0, 2.0]),
        wall([-1.5, -0.5], [-2.0, 2.0]),
        wall([-2.0, 2.0], [0.5, 1.5]),
        wall([-2.0, 2.0], [-1.5, -0.5]),
    ]);
    for mount in LEGS.into_iter().chain([&BOARD]) {
        assert_eq!(off(&t, &on(&t, mount, 0.0, 0.0)), None);
    }
}

#[test]
fn behind_open_faces_they_get_off_and_walk_out() {
    // A crag that is a shell, open to -x: nothing touches who is under it, though most of what they see is its back.
    let shell = block(Vec3::new(-2.0, -1.0, -2.0), Vec3::new(2.0, 3.5, 2.0))[2..].to_vec();
    let t = with(&[shell]);
    for mount in LEGS.into_iter().chain([&BOARD]) {
        let r = on(&t, mount, 0.0, 0.0);
        assert!(t.inside(&HERE, r.feet() + Vec3::Y * (TALL * 0.5)));
        let feet = off(&t, &r).expect("room");
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
        let wish = Wish {
            way: Vec3::NEG_X,
            ..Default::default()
        };
        for _ in 0..90 {
            w.go(&t, &HERE, wish, DT);
        }
        assert!(w.feet().x < -2.5 && is_free(&t, w.feet()), "{}", w.feet());
        // Near its mouth they take the side in the open, though the other one comes first.
        let feet = off(&t, &on(&t, mount, -0.6, 0.0)).expect("room");
        assert!(feet.x < -1.2 && is_free(&t, feet), "{feet}");
    }
}

#[test]
fn on_a_slope_too_steep_to_stand_on_they_slide_from_the_saddle() {
    let p = |x: f32, z: f32| Vec3::new(x, x * -1.5, z);
    let slope = [
        [p(-50.0, -50.0), p(-50.0, 50.0), p(50.0, 50.0)],
        [p(-50.0, -50.0), p(50.0, 50.0), p(50.0, -50.0)],
    ];
    let t = land(&slope, false);
    for mount in LEGS.into_iter().chain([&BOARD]) {
        let r = Rider::on(mount, Vec3::Y * 0.6, Vec3::ZERO, 0.0);
        let feet = off(&t, &r).expect("room");
        assert!(feet.distance(r.feet()) < 1e-4, "{feet}");
    }
}

#[test]
fn over_a_crack_they_get_off_beside_it() {
    // It is 56 cm wide and 5 m deep under who sits there: they would fall in, or hang in it.
    let t = land(
        &[
            block(Vec3::new(-0.27, -9.0, -20.0), Vec3::new(20.0, 0.0, 20.0)),
            block(Vec3::new(-20.0, -9.0, -20.0), Vec3::new(-0.83, 0.0, 20.0)),
        ]
        .concat(),
        false,
    );
    for mount in LEGS {
        let r = Rider::on(mount, Vec3::new(-0.55, 0.45, 0.0), Vec3::ZERO, 0.0);
        let feet = off(&t, &r).expect("room");
        assert!((feet.x + 0.55).abs() > 0.5 && feet.y > -0.05, "{feet}");
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
        for _ in 0..60 {
            w.go(&t, &HERE, Wish::default(), DT);
        }
        assert!(
            w.stands_on().is_some() && w.feet().y > -0.05,
            "{}",
            w.feet()
        );
    }
}

#[test]
fn in_the_air_they_go_on_from_the_saddle() {
    let t = with(&[]);
    let velocity = Vec3::new(3.0, -4.0, 0.0);
    for mount in LEGS.into_iter().chain([&BOARD]) {
        let r = Rider::on(mount, Vec3::Y * 9.0, velocity, 0.0);
        let (eyes, goes) = r.gets_off(&t, &HERE).expect("air");
        assert!((eyes - Vec3::Y * EYES).distance(r.feet()) < 1e-4 && goes == velocity);
    }
}

#[test]
fn a_boat_between_walls_and_a_ship_keep_who_has_no_room() {
    let up =
        |x: [f32; 2], z: [f32; 2]| block(Vec3::new(x[0], -9.0, z[0]), Vec3::new(x[1], 9.0, z[1]));
    let t = land(
        &[
            up([1.3, 9.0], [-9.0, 9.0]),
            up([-9.0, -1.3], [-9.0, 9.0]),
            up([-9.0, 9.0], [3.0, 9.0]),
            up([-9.0, 9.0], [-9.0, -3.0]),
        ]
        .concat(),
        false,
    );
    let boat = Rider::on(&BOAT, Vec3::Y * BOAT.hovers, Vec3::ZERO, 0.0);
    assert_eq!(off(&t, &boat), None);
    // In the open they stand on the deck of a ship.
    let ship = Rider::on(&SHIP, Vec3::Y * 50.0, Vec3::ZERO, 0.0);
    let feet = off(&with(&[]), &ship).expect("room");
    assert!(feet.distance(ship.feet()) < 1e-4, "{feet}");
}
