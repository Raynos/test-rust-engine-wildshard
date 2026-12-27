//! Water that goes on past the zone's square, at 250 m, onto a beach that lies between that and the road. The zone ends
//! at 281.25 m, and the next one has no water.

mod made;

use glam::Vec3;
use format::solid::write_tables;
use made::{Tri, land, words};
use physics::{Ask, BOAT, EYES, MANTA, Near, Rider, Touch, Walker, Water, Wish};

const DT: f32 = 1.0 / 60.0;
const HERE: [Near; 2] = [
    Near {
        zone: 3,
        at: Vec3::ZERO,
    },
    Near {
        zone: 4,
        at: Vec3::new(562.5, 0.0, 0.0),
    },
];

/// Ground through these places from west to east, and water that stands at 0 up to cell `to`, 2 m each, down to `low` at
/// a place.
fn sea(ground: &[[f32; 2]], to: i32, low: impl Fn(f32) -> f32) -> Touch {
    let p = |[x, y]: [f32; 2], z: f32| Vec3::new(x, y, z);
    let all = ground.array_windows().flat_map(|[a, b]| {
        [
            [p(*a, -60.), p(*a, 60.), p(*b, 60.)],
            [p(*a, -60.), p(*b, 60.), p(*b, -60.)],
        ]
    });
    let mut t = land(&all.collect::<Vec<Tri>>(), false);
    // The neighbour is there and has nothing solid: before that, whoever comes near its border waits.
    let nothing = words(&write_tables(0.05, &[], &[], &[]));
    let mut asks = [Ask::Tables { zone: 0 }; 4];
    for _ in 0..4 {
        let n = t.plan(&HERE, Vec3::X * 225., Vec3::ZERO, &mut asks);
        for a in &asks[..n] {
            if let Ask::Tables { zone: 4 } = *a {
                t.put_tables(4, bytemuck::cast_slice(&nothing));
            }
        }
    }
    let mut text = String::from("water 1\ncell 2\n");
    for z in -30..=30 {
        for x in 95..=to {
            text += &format!("row {x} {z} {} 0\n", low(x as f32 * 2.0));
        }
    }
    t.put_water(3, Water::read(&text).expect("water"));
    t.put_water(4, Water::default());
    t
}
/// (The made-up ground ends at 311 m: its points can't lie further out. So everybody stops where the test has seen enough.)
/// (Water reaches down to the lowest ground in its cell, so the cell over the step is as deep as the sea beside it.)
/// 20 m deep, a ledge at 250 m that is 2 m down, and a beach from there on that is out of the water at 262 m.
fn beach() -> Touch {
    let ground = [[190., -20.], [249.9, -20.], [250., -2.], [262., 0.], [274., 1.2], [311., 1.2]];
    sea(&ground, 131, |x| if x < 251. { -20. } else { -2. })
}
/// As deep all the way to the last cell of the zone. The kit writes no water out there; this is what the reader makes of it.
fn cut_off() -> Touch {
    sea(&[[190., -20.], [311., -20.]], 140, |_| -20.)
}
/// Goes on until they stand past `x`, for 30 s at most.
fn walks_to(w: &mut Walker, t: &Touch, x: f32, wish: Wish) {
    for _ in 0..60 * 30 {
        if w.stands_on().is_some() && w.feet().x > x {
            return;
        }
        w.go(t, &HERE, wish, DT);
    }
    panic!("they are at {}", w.feet());
}
fn east(run: bool) -> Wish {
    Wish {
        way: Vec3::X,
        look: Vec3::X,
        run,
        ..Default::default()
    }
}

#[test]
fn it_is_read_up_to_the_last_cell_and_the_neighbour_has_none() {
    let t = cut_off();
    let over = |x: f32| t.under_water(&HERE, Vec3::new(x, -5., 0.));
    for x in [230., 249.9, 251.5, 270., 280.9] {
        assert_eq!(over(x), Some(5.), "{x}");
    }
    assert_eq!([over(281.1), over(281.3), over(290.)], [None; 3]);
}

#[test]
fn one_swims_over_the_square_s_edge_and_walks_out_on_the_beach() {
    let t = beach();
    for from in [-1.35, -12.] {
        let mut w = Walker::new(Vec3::new(225., from + EYES, 0.), Vec3::ZERO);
        let (mut swam_at, mut out_at) = (0f32, None);
        for _ in 0..60 * 40 {
            if w.stands_on().is_some() && w.feet().x > 275. {
                break;
            }
            // Who comes from below comes up on the way, as one does who wants to go on.
            let up = if from < -2. { 0.6 } else { 0. };
            w.go(&t, &HERE, Wish { up, ..east(false) }, DT);
            match w.swims() {
                Some(_) => swam_at = swam_at.max(w.feet().x),
                None => out_at = out_at.or(Some(w.feet().x)),
            }
        }
        assert!(swam_at > 250.5, "it swims on past the square: {swam_at}");
        assert!(out_at.is_some_and(|x| x > 250.5 && x < 262.), "{out_at:?}");
        assert!(w.stands_on().is_some() && w.feet().x > 275., "{}", w.feet());
        assert_eq!(w.counts.rescued + w.counts.freed, 0);
    }
}

#[test]
fn a_boat_sails_over_the_square_s_edge_and_runs_aground_without_a_jolt() {
    let t = beach();
    let start = Vec3::new(215., -1.35, 0.);
    let mut r = Rider::afloat(&BOAT, &t, &HERE, start, std::f32::consts::FRAC_PI_2).expect("a boat");
    let mut furthest = 0f32;
    for _ in 0..60 * 20 {
        let was = r.ground();
        r.go(&t, &HERE, east(true), None, DT);
        assert!((r.ground() - was).length() < 0.6, "no jump: {was} {}", r.ground());
        furthest = furthest.max(r.ground().x);
    }
    assert!(furthest > 250. && furthest < 262., "{furthest}");
    let (eyes, v) = r.gets_off(&t, &HERE).expect("a way off");
    let mut w = Walker::new(eyes, v);
    walks_to(&mut w, &t, 268., east(false));
}

#[test]
fn the_manta_lets_go_before_the_beach_and_her_rider_walks_out() {
    let t = beach();
    let start = (Vec3::new(215., -6., 0.), Vec3::ZERO);
    let mut r = Rider::called(&MANTA, &t, &HERE, start, std::f32::consts::FRAC_PI_2).expect("a manta");
    let mut waits = 0.;
    for _ in 0..60 * 20 {
        r.go(&t, &HERE, east(true), None, DT);
        waits = if r.is_beached(&t, &HERE, &east(true)) { waits + DT } else { 0. };
        if waits > 0.5 {
            break;
        }
    }
    assert!(waits > 0.5, "she is at {}", r.feet());
    let (eyes, v) = r.gets_off(&t, &HERE).expect("a way off");
    let mut w = Walker::new(eyes, v);
    walks_to(&mut w, &t, 268., Wish { up: 0.5, ..east(false) });
}

/// Where water is cut off at the end of the zone and the neighbour has none, whoever swims out of it falls, as out of any
/// water that ends in the open. So the zone has to have its shore before that.
#[test]
fn past_the_last_cell_one_falls_and_a_boat_stays_in() {
    let t = cut_off();
    let mut w = Walker::new(Vec3::new(265., -1.35 + EYES, 0.), Vec3::ZERO);
    let mut out_at = 0f32;
    for _ in 0..60 * 8 {
        w.go(&t, &HERE, east(false), DT);
        if w.swims().is_some() {
            out_at = w.feet().x;
        }
    }
    assert!((280.5..281.5).contains(&out_at), "{out_at}");
    assert!((w.feet().y + 20.).abs() < 0.3 && w.stands_on().is_some(), "{}", w.feet());
    let start = Vec3::new(240., -1.35, 0.);
    let mut r = Rider::afloat(&BOAT, &t, &HERE, start, std::f32::consts::FRAC_PI_2).expect("a boat");
    (0..60 * 20).for_each(|_| r.go(&t, &HERE, east(true), None, DT));
    assert!(r.ground().x < 281. && r.ground().y.abs() < 0.1, "{}", r.ground());
}
