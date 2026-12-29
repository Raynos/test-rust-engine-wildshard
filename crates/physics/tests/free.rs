//! Who is let out of where they are held, and who is never moved.

mod made;

use format::{ClipKey, Mover};
use glam::Vec3;
use made::{HERE, Tri, block, floor, land, railed};
use physics::{BOAT, Carries, EYES, HORSE, Rider, Touch, Walker, Water, Winds, Wish};

const DT: f32 = 1.0 / 60.0;

/// Somebody who has come to stand there.
fn on(t: &Touch, at: Vec3) -> Walker {
    let mut w = Walker::new(at + Vec3::Y * (EYES + 0.05), Vec3::ZERO);
    (0..30).for_each(|_| w.go(t, &HERE, Wish::default(), DT));
    w
}
fn side(k: u32) -> Vec3 {
    let (s, c) = (k as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
    Vec3::new(c, 0.0, s)
}
fn v(x: f32, y: f32, z: f32) -> Vec3 {
    Vec3::new(x, y, z)
}

/// Presses for so many seconds, to the side that `way` says at each time, and jumps whenever it says so. Nobody helps
/// them on any of it, nor do they get on by more than a run.
fn left_alone(
    t: &Touch,
    from: Vec3,
    secs: f32,
    name: &str,
    way: &dyn Fn(f32) -> (Vec3, bool),
) -> Vec3 {
    let mut w = on(t, from);
    for i in 0..(secs / DT) as u32 {
        let (way, jump) = way(i as f32 * DT);
        let was = w.feet();
        w.go(
            t,
            &HERE,
            Wish {
                way,
                jump,
                run: i % 600 > 300,
                ..Default::default()
            },
            DT,
        );
        let on = (w.feet() - was).with_y(0.0).length();
        assert!(on < 10.5 * DT, "{name}: {on} m in one picture");
        let c = w.counts;
        assert_eq!(
            [c.led, c.freed, c.rescued],
            [0; 3],
            "{name}, {:.1} s: {:?}",
            i as f32 * DT,
            w.feet()
        );
        if w.feet().distance(from) > 40.0 {
            // They have walked away.
            break;
        }
    }
    w.feet()
}
/// All the ways in which somebody presses there: to each side for all of the time, to all sides in turn, and the same
/// with jumps.
fn never_moved(name: &str, list: &[Tri], from: Vec3, inside: &dyn Fn(Vec3) -> bool) {
    let t = land(list, false);
    let holds = |to: Vec3, how: &str| assert!(inside(to), "{name}, {how}: got to {to}");
    for k in 0..8 {
        holds(
            left_alone(&t, from, 30.0, name, &|_| (side(k), false)),
            "one side",
        );
    }
    for each in [0.4, 1.0, 3.0] {
        let turn = |s: f32| side((s / each) as u32);
        holds(
            left_alone(&t, from, 30.0, name, &|s| (turn(s), false)),
            "all sides",
        );
    }
}

/// Walls of a room whose inside is `wide` by `long` metres round the middle, with an opening in the one at +X, if it has
/// one.
fn walls(wide: f32, long: f32, high: f32, door: bool) -> Vec<Tri> {
    let (x, z, d) = (wide * 0.5, long * 0.5, 0.25);
    let mut list = floor(0.0);
    list.extend(block(v(-x - d, -0.5, -z - d), v(-x, high, z + d)));
    list.extend(block(v(-x, -0.5, -z - d), v(x + d, high, -z)));
    list.extend(block(v(-x, -0.5, z), v(x + d, high, z + d)));
    if door {
        list.extend(block(v(x, -0.5, -z), v(x + d, high, -0.5)));
        list.extend(block(v(x, -0.5, 0.5), v(x + d, high, z)));
        list.extend(block(v(x, 2.1, -0.5), v(x + d, high, 0.5)));
    } else {
        list.extend(block(v(x, -0.5, -z), v(x + d, high, z)));
    }
    list
}
fn anywhere(_: Vec3) -> bool {
    true
}

#[test]
fn nobody_is_moved_who_presses_against_a_house() {
    let house = [floor(0.0), block(v(1.0, -0.5, -6.0), v(9.0, 6.0, 6.0))].concat();
    never_moved("a house's wall", &house, v(0.5, 0.0, 0.0), &|p| {
        p.x < 0.75 || p.z.abs() > 6.0 || p.x > 9.0
    });
    // Two houses, and the corner between them.
    let corner = [house, block(v(-9.0, -0.5, 1.0), v(1.0, 6.0, 9.0))].concat();
    never_moved("a corner", &corner, v(0.5, 0.0, 0.5), &|p| p.y < 0.5);
    // A lane that ends, as wide as a body and a bit.
    let mut lane = floor(0.0);
    lane.extend(block(v(-20.0, -0.5, 0.45), v(1.0, 6.0, 5.0)));
    lane.extend(block(v(-20.0, -0.5, -5.0), v(1.0, 6.0, -0.45)));
    lane.extend(block(v(1.0, -0.5, -5.0), v(3.0, 6.0, 5.0)));
    never_moved("a blind lane", &lane, v(0.5, 0.0, 0.0), &|p| {
        p.y < 0.5 && (p.x < 0.75 || p.z.abs() > 5.0)
    });
}

#[test]
fn nobody_is_moved_who_presses_against_a_fence() {
    for high in [1.0, 1.6, 2.4] {
        let fence = [floor(0.0), block(v(1.0, -0.5, -60.0), v(1.08, high, 60.0))].concat();
        // They may climb it by themselves; nobody puts them over it.
        never_moved("a fence", &fence, v(0.5, 0.0, 0.0), &anywhere);
    }
    // One surface, solid from one side only, as fences often are.
    let (a, b) = (v(1.0, 0.0, -60.0), v(1.0, 0.0, 60.0));
    let up = Vec3::Y * 2.0;
    let thin = [floor(0.0), vec![[a, b, b + up], [a, b + up, a + up]]].concat();
    never_moved("a thin fence", &thin, v(0.5, 0.0, 0.0), &anywhere);
}

#[test]
fn nobody_is_moved_at_a_closed_door() {
    // In front of it, in a doorway 0.6 m deep.
    let mut list = floor(0.0);
    list.extend(block(v(1.0, -0.5, -90.0), v(1.6, 4.0, -0.5)));
    list.extend(block(v(1.0, -0.5, 0.5), v(1.6, 4.0, 90.0)));
    list.extend(block(v(1.0, 2.1, -0.5), v(1.6, 4.0, 0.5)));
    list.extend(block(v(1.5, -0.5, -0.5), v(1.6, 2.1, 0.5)));
    never_moved("a shut door", &list, v(0.5, 0.0, 0.0), &|p| p.x < 1.3);
}

#[test]
fn nobody_is_moved_at_a_cliffs_foot() {
    // A cliff 12 m high that leans back, straight up, and over.
    for lean in [3.0, 0.0, -2.0] {
        let (a, b) = (v(1.0, 0.0, -60.0), v(1.0, 0.0, 60.0));
        let up = v(lean, 12.0, 0.0);
        let cliff = [floor(0.0), vec![[a, b, b + up], [a, b + up, a + up]]].concat();
        never_moved("a cliff's foot", &cliff, v(0.4, 0.0, 0.0), &|p| p.y < 0.5);
    }
}

#[test]
fn nobody_is_let_out_of_a_room() {
    for (wide, long) in [(2.0, 2.0), (2.4, 3.0), (4.0, 4.0), (6.0, 2.2)] {
        let within = |p: Vec3| p.x.abs() < wide * 0.5 && p.z.abs() < long * 0.5 && p.y < 1.0;
        let roof = block(v(-9.0, 2.6, -9.0), v(9.0, 3.0, 9.0));
        let shut = [walls(wide, long, 3.0, false), roof.clone()].concat();
        never_moved("a shut room", &shut, v(0.1, 0.0, 0.1), &within);
        let open = [walls(wide, long, 3.0, true), roof].concat();
        never_moved("a room with a door", &open, v(0.1, 0.0, 0.1), &|p| {
            p.y < 1.0
        });
        // A yard without a roof: over its walls gets who climbs them.
        never_moved(
            "a yard",
            &walls(wide, long, 5.5, false),
            v(0.1, 0.0, 0.1),
            &within,
        );
    }
}

#[test]
fn a_door_that_shut_behind_them_stays_shut() {
    let open = land(&walls(2.4, 2.4, 6.0, true), false);
    let mut w = on(&open, v(6.0, 0.0, 0.0));
    for _ in 0..72 {
        w.go(
            &open,
            &HERE,
            Wish {
                way: -Vec3::X,
                ..Default::default()
            },
            DT,
        );
    }
    assert!(w.feet().x.abs() < 0.9, "{:?}", w.feet());
    let shut = land(&walls(2.4, 2.4, 6.0, false), false);
    for i in 0..1800 {
        w.go(
            &shut,
            &HERE,
            Wish {
                way: side(i / 40),
                ..Default::default()
            },
            DT,
        );
        assert!(
            w.feet().x.abs() < 0.95 && w.feet().z.abs() < 0.95,
            "{:?} {:?}",
            w.feet(),
            w.counts
        );
    }
}

/// Ground with a hole of that size in it, `deep` metres down.
fn hole(wide: f32, long: f32, deep: f32) -> Vec<Tri> {
    let mut list = floor(-deep);
    let (x, z) = (wide * 0.5, long * 0.5);
    for (min, max) in [
        ([-60., -60.], [-x, 60.]),
        ([x, -60.], [60., 60.]),
        ([-x, -60.], [x, -z]),
        ([-x, z], [x, 60.]),
    ] {
        list.extend(block(
            v(min[0], -deep - 1.0, min[1]),
            v(max[0], 0.0, max[1]),
        ));
    }
    list
}

#[test]
fn whoever_is_held_in_a_cleft_is_led_out() {
    for (wide, long, deep) in [(0.7, 0.7, 3.0), (0.7, 2.5, 3.5), (0.8, 1.2, 4.0)] {
        let t = land(&hole(wide, long, deep), false);
        let mut w = on(&t, v(0.0, -deep, 0.0));
        let mut out = None;
        for i in 0..1200u32 {
            let was = w.feet();
            w.go(
                &t,
                &HERE,
                Wish {
                    way: side(i / 40),
                    ..Default::default()
                },
                DT,
            );
            assert!(
                w.feet().distance(was) < 10.5 * DT,
                "no jump: {was} {:?}",
                w.feet()
            );
            if w.feet().y > -0.02 {
                out = Some(i as f32 * DT);
                break;
            }
        }
        assert!(
            out.is_some_and(|s| s < 8.0),
            "{deep} m deep: {out:?} {:?} {:?}",
            w.feet(),
            w.counts
        );
        assert_eq!(
            [w.counts.led, w.counts.freed, w.counts.rescued],
            [1, 0, 0],
            "{deep} m deep"
        );
    }
}

/// A way out may lead as high as somebody gets who jumps twice and pulls themselves up. So it is asked here how high that is.
#[test]
fn a_way_out_leads_no_higher_than_they_climb_alone() {
    let climbs = |high: f32| {
        let t = land(
            &[floor(0.0), block(v(2.0, -0.5, -20.0), v(12.0, high, 20.0))].concat(),
            false,
        );
        (20..60).step_by(4).any(|second| {
            let mut w = on(&t, v(0.0, 0.0, 0.0));
            (0..150).any(|i| {
                w.go(
                    &t,
                    &HERE,
                    Wish {
                        way: Vec3::X,
                        jump: i == 10 || i == second,
                        ..Default::default()
                    },
                    DT,
                );
                w.feet().y > high - 0.05
            })
        })
    };
    let most = (20..60)
        .map(|i| i as f32 * 0.1)
        .take_while(|h| climbs(*h))
        .last();
    assert!(most.is_some_and(|h| h >= 4.5), "{most:?}");
}

/// Two hollows as they were found in a world's rock, in millimetres from where somebody was held: the nine who are there,
/// or half a metre beside it, and press to all sides in turn, first without a jump, get 3 m off within ten seconds.
fn hollow(text: &str, from: Vec3) -> Vec<(usize, Vec3)> {
    let line = |l: &str| {
        let n: Vec<f32> = l
            .split(' ')
            .map(|n| n.parse::<f32>().unwrap() / 1000.0)
            .collect();
        [0, 3, 6].map(|i| Vec3::from_slice(&n[i..]))
    };
    let mut list: Vec<Tri> = text.lines().map(line).collect();
    // The piece ends there. Whoever gets over its edge has got away.
    list.extend(floor(-6.0));
    let t = land(&list, false);
    let mut held = vec![];
    for k in 0..9 {
        let mut w = on(
            &t,
            from + if k < 8 {
                side(k as u32) * 0.5
            } else {
                Vec3::ZERO
            },
        );
        let mut at = w.feet();
        let (mut far, mut got) = (false, vec![]);
        for i in 0..600 {
            let n = (i / 37).min(15);
            let (back, led, was) = (w.counts.freed + w.counts.rescued, w.counts.led, w.feet());
            w.go(
                &t,
                &HERE,
                Wish {
                    way: side(n % 8),
                    run: true,
                    jump: n >= 8 && i % 37 == 0,
                    ..Default::default()
                },
                DT,
            );
            // Nobody is taken by the hand who is getting on just then.
            got.push(w.feet().distance(was) / DT);
            if w.counts.led > led {
                let before = got[got.len().saturating_sub(4)..got.len() - 1]
                    .iter()
                    .sum::<f32>()
                    / 3.0;
                assert!(before < 3.0, "{k}, picture {i}: led out at {before} m/s");
            }
            if w.counts.freed + w.counts.rescued > back {
                at = w.feet();
            }
            far |= w.feet().distance(at) > 3.0;
        }
        if !far {
            held.push((k, w.feet()));
        }
    }
    held
}
#[test]
fn nobody_is_held_in_a_cleft_with_an_uneven_floor() {
    let held = hollow(include_str!("hollow-a.txt"), v(-1.598, -0.012, -0.469));
    assert!(held.is_empty(), "{held:?}");
}
#[test]
fn nobody_is_held_in_a_hollow_in_the_sand() {
    let held = hollow(include_str!("hollow-b.txt"), v(-0.309, 0.034, 0.325));
    assert!(held.is_empty(), "{held:?}");
}

/// Whatever takes somebody along, they are never led out of it, nor put back: they press to all sides for 40 s, a second
/// each, for as long as `on` says that it has them. It has to have them for at least so many pictures.
fn never_taken_from(
    name: &str,
    mut t: Touch,
    mut w: Walker,
    wish: Wish,
    least: u32,
    on: &dyn Fn(&Walker) -> bool,
) {
    let mut has = 0;
    for i in 0..2400u32 {
        let had = on(&w);
        t.set_time((i + 60) as f64 * DT as f64);
        w.go(
            &t,
            &HERE,
            Wish {
                way: side(i / 60 % 8),
                ..wish
            },
            DT,
        );
        if had {
            has += 1;
            let c = w.counts;
            assert_eq!(
                [c.led, c.freed, c.rescued],
                [0; 3],
                "{name}, {:.1} s: {:?}",
                i as f32 * DT,
                w.feet()
            );
        }
    }
    assert!(has > least, "{name}: only {has} pictures of 2400");
}
/// A shaft in the ground that nobody gets out of by themselves, `wide` metres inside.
fn shaft(wide: f32, high: f32) -> Vec<Tri> {
    walls(wide, wide, high, false)
}
#[test]
fn nobody_is_taken_from_a_ladder() {
    // Under a lid, so that it leads nowhere. They look for the way on and never press down.
    let mut list = shaft(0.9, 6.0);
    list.extend(block(v(-1.0, 4.0, -1.0), v(1.0, 4.3, 1.0)));
    let mut t = land(&list, false);
    t.put_winds(
        HERE[0].zone,
        Winds::read("winds 1\nladder a 0.42 0 0 0.42 6 0 -1 0 0.4\n").unwrap(),
    );
    let mut w = on(&t, v(0.0, 0.0, 0.0));
    for i in 0..2400u32 {
        let had = w.climbing().is_some();
        let way = if i % 240 < 200 {
            Vec3::X
        } else {
            side(i / 240 % 8)
        };
        w.go(
            &t,
            &HERE,
            Wish {
                way,
                ..Default::default()
            },
            DT,
        );
        assert!(
            !had || w.counts.led + w.counts.freed + w.counts.rescued == 0,
            "{i}: {:?}",
            w.feet()
        );
    }
}
#[test]
fn nobody_is_taken_from_a_lift() {
    // It goes up and down in a narrow shaft, and rests at both ends.
    let mut list = shaft(1.5, 12.0);
    list.retain(|t| t.iter().any(|p| p.y.abs() > 0.01));
    let mut t = land(&list, false);
    let deck = block(v(-0.7, -0.3, -0.7), v(0.7, 0.0, 0.7));
    let points: Vec<String> = deck
        .iter()
        .flatten()
        .map(|p| (*p * 100.0).to_array().map(|n| n.to_string()).join(" "))
        .collect();
    let faces: Vec<String> = (0..points.len()).map(|i| i.to_string()).collect();
    let text = format!(
        "carries 1\nmover deck 20 0 0.5 0\npoints {}\nfaces metal 1 {}\n",
        points.join(" "),
        faces.join(" ")
    );
    let key = |time: f32, y: f32| ClipKey {
        time,
        pos: [0.0, y, 0.0],
        rot: [0.0, 0.0, 0.0, 1.0],
    };
    let keys = [
        key(0.0, 0.5),
        key(0.3, 0.5),
        key(0.5, 6.0),
        key(0.8, 6.0),
        key(1.0, 0.5),
    ];
    let mut c = Carries::read(&text).expect("a list");
    assert!(
        c.tie(
            &[Mover {
                parent: -1,
                period: 20.0,
                key_count: 5,
                ..Default::default()
            }],
            &keys
        )
        .is_empty()
    );
    t.put_carries(HERE[0].zone, c);
    t.set_time(1.0);
    let w = on(&t, v(0.0, 0.55, 0.0));
    never_taken_from("lift", t, w, Wish::default(), 2000, &|w| w.rides_along());
}
#[test]
fn nobody_is_taken_from_a_wind() {
    // It holds them up under a lid.
    let mut list = shaft(1.5, 30.0);
    list.extend(block(v(-1.0, 9.0, -1.0), v(1.0, 9.3, 1.0)));
    let mut t = land(&list, false);
    t.put_winds(
        HERE[0].zone,
        Winds::read("winds 1\nlift column 0 0 0 20 2 12\n").unwrap(),
    );
    let w = on(&t, v(0.0, 0.0, 0.0));
    never_taken_from("wind", t, w, Wish::default(), 60, &|w| w.is_carried());
}
#[test]
fn nobody_is_taken_from_a_glide() {
    // Down a shaft 200 m deep, from wall to wall.
    let t = land(&shaft(6.0, 220.0), false);
    let from = Walker::new(v(0.0, 210.0, 0.0), Vec3::ZERO);
    let mut w = from;
    w.go(
        &t,
        &HERE,
        Wish {
            jump: true,
            holds: true,
            look: Vec3::X,
            ..Default::default()
        },
        DT,
    );
    (0..18).for_each(|_| {
        w.go(
            &t,
            &HERE,
            Wish {
                look: Vec3::X,
                ..Default::default()
            },
            DT,
        )
    });
    w.go(
        &t,
        &HERE,
        Wish {
            jump: true,
            holds: true,
            look: Vec3::X,
            ..Default::default()
        },
        DT,
    );
    never_taken_from(
        "glide",
        t,
        w,
        Wish {
            holds: true,
            look: Vec3::X,
            ..Default::default()
        },
        1200,
        &|w| w.glides(),
    );
}
/// A pool whose edge is so many metres over the water, and the bed 6 m under it.
fn pool(wide: f32, edge: f32) -> Touch {
    let (x, o) = (wide * 0.5, 40.0);
    let list = [
        block(v(-o, -7.0, -o), v(o, -6.0, o)),
        block(v(-o, -6.5, -o), v(-x, edge, o)),
        block(v(x, -6.5, -o), v(o, edge, o)),
        block(v(-x, -6.5, -o), v(x, edge, -x)),
        block(v(-x, -6.5, x), v(x, edge, o)),
    ];
    let mut t = land(&list.concat(), false);
    let half = (wide * 0.5).ceil() as i32;
    let rows: String = (-half..=half)
        .map(|z| format!("row {} {z} -6 0*{}\n", -half, 2 * half + 1))
        .collect();
    t.put_water(
        HERE[0].zone,
        Water::read(&format!("water 1\ncell 1\n{rows}")).expect("water"),
    );
    t
}
#[test]
fn whoever_swims_is_not_lifted_over_a_high_edge() {
    let t = pool(4.0, 4.0);
    let w = Walker::new(v(0.0, 0.3, 0.0), Vec3::ZERO);
    never_taken_from("water", t, w, Wish::default(), 2000, &|w| {
        w.swims().is_some()
    });
}
/// Water from `low` to `high` over all of a shaft.
fn sea(t: &mut Touch, low: f32, high: f32) {
    let rows: String = (-4..=4)
        .map(|z| format!("row -4 {z} {low} {high}*9\n"))
        .collect();
    t.put_water(
        HERE[0].zone,
        Water::read(&format!("water 1\ncell 1\n{rows}")).expect("water"),
    );
}
#[test]
fn nobody_is_taken_who_dropped_out_of_a_sea() {
    // It hangs in a shaft, 190 m over the ground. They sink there without a key, or press to all sides.
    let mut t = land(&shaft(3.0, 230.0), false);
    sea(&mut t, 190.0, 214.0);
    for presses in [false, true] {
        let mut w = Walker::new(v(0.0, 193.0, 0.0), Vec3::ZERO);
        let (mut has, mut sinks) = (0, 0f32);
        for i in 0..2400u32 {
            let swims = w.swims().is_some();
            let had = swims || w.glides();
            let way = if presses {
                side(i / 60 % 8)
            } else {
                Vec3::ZERO
            };
            w.go(
                &t,
                &HERE,
                Wish {
                    way,
                    up: if swims { -1.0 } else { 0.0 },
                    ..Default::default()
                },
                DT,
            );
            let c = w.counts;
            assert!(
                !had || c.led + c.freed + c.rescued == 0,
                "{i}: {:?}",
                w.feet()
            );
            has += u32::from(w.glides());
            sinks = if w.glides() {
                w.velocity().y.min(sinks)
            } else {
                sinks
            };
        }
        assert!(has > 600, "only {has} pictures below the sea");
        // Without a key straight down, and fast.
        assert_eq!(sinks < -8.5, !presses, "{sinks} m/s");
    }
}
#[test]
fn nobody_is_taken_from_a_wind_in_a_sea() {
    // It carries them up through the water, and holds them under a lid that lies in it.
    for presses in [false, true] {
        let mut list = shaft(1.5, 30.0);
        list.extend(block(v(-1.0, 9.0, -1.0), v(1.0, 9.3, 1.0)));
        let mut t = land(&list, false);
        sea(&mut t, 0.0, 24.0);
        t.put_winds(
            HERE[0].zone,
            Winds::read("winds 1\nlift column 0 0 0 20 2 12\n").unwrap(),
        );
        let mut w = Walker::new(v(0.0, 2.5, 0.0), Vec3::ZERO);
        let mut has = 0;
        for i in 0..2400u32 {
            let had = w.is_carried();
            let way = if presses {
                side(i / 60 % 8)
            } else {
                Vec3::ZERO
            };
            w.go(
                &t,
                &HERE,
                Wish {
                    way,
                    ..Default::default()
                },
                DT,
            );
            let c = w.counts;
            assert!(
                !had || c.led + c.freed + c.rescued == 0,
                "{i}: {:?}",
                w.feet()
            );
            has += u32::from(had);
        }
        assert!(has > 60, "only {has} pictures in the wind");
    }
}
#[test]
fn a_horse_and_a_boat_stay_where_they_are_ridden() {
    let t = land(&shaft(6.0, 5.0), false);
    let mut horse = Rider::on(&HORSE, v(0.0, 0.1, 0.0), Vec3::ZERO, 0.0);
    let sea = pool(12.0, 4.0);
    let mut boat = Rider::afloat(&BOAT, &sea, &HERE, v(0.0, -1.35, 0.0), 0.0).expect("a boat");
    for i in 0..2400u32 {
        let wish = Wish {
            way: side(i / 60 % 8),
            run: i / 600 % 2 == 1,
            ..Default::default()
        };
        horse.go(&t, &HERE, wish, None, DT);
        boat.go(&sea, &HERE, wish, None, DT);
        let (h, b) = (horse.ground(), boat.ground());
        assert!(
            h.with_y(0.0).abs().max_element() < 3.0 && h.y.abs() < 0.5,
            "{i}: the horse is at {h}"
        );
        assert!(
            b.with_y(0.0).abs().max_element() < 6.0 && b.y.abs() < 0.8,
            "{i}: the boat is at {b}"
        );
    }
}

/// A wall that nobody sees and that holds only whoever is on foot, from `a` to `b` seen from above. Its front looks to
/// the left of that way.
fn unseen(a: Vec3, b: Vec3, high: f32) -> Vec<Tri> {
    let up = Vec3::Y * high;
    vec![[a, b + up, b], [a, a + up, b + up]]
}
/// They press there for 30 s to each side, and to all sides in turn, and never get to where `past` says.
fn never_past(name: &str, t: &Touch, jumps: bool, past: &dyn Fn(Vec3) -> bool) {
    type Presses = Box<dyn Fn(f32) -> Vec3>;
    let mut ways: Vec<(String, Presses)> = vec![];
    for k in 0..8 {
        ways.push((format!("side {k}"), Box::new(move |_| side(k))));
    }
    for each in [0.3, 0.4, 0.5, 0.6, 0.7, 1.0, 1.5] {
        ways.push((
            format!("all sides, {each} s each"),
            Box::new(move |s| side((s / each) as u32)),
        ));
    }
    for (how, way) in ways {
        let mut w = on(t, Vec3::ZERO);
        for i in 0..1800u32 {
            let jump = jumps && i % 40 < 20 && i % 10 == 0;
            w.go(
                t,
                &HERE,
                Wish {
                    way: way(i as f32 * DT),
                    jump,
                    run: i / 300 % 2 == 1,
                    ..Default::default()
                },
                DT,
            );
            let at = w.feet();
            assert!(
                !past(at),
                "{name}, {how}, jumps {jumps}, {:.1} s: got to {at} {:?}",
                i as f32 * DT,
                w.counts
            );
        }
    }
}
/// A ledge 1.5 m wide, 12 m over the ground, with high walls behind it. Towards the drop at +X, and at +Z too if it is a
/// corner, stands a parapet of 1 m, and over that a wall that nobody sees.
fn ledge(corner: bool, high: f32) -> Touch {
    let (w, thick) = (0.75, 0.2);
    let mut list = [
        floor(-12.0),
        block(
            v(-3.0, -11.99, -3.0),
            v(w + thick, 0.0, w + if corner { thick } else { 3.0 }),
        ),
        block(
            v(-3.0, -0.5, -3.0),
            v(-w, 9.0, w + if corner { thick } else { 3.0 }),
        ),
        block(v(-w - 0.1, -0.5, -3.0), v(w + thick, 9.0, -w)),
        block(v(w, -0.5, -w - 0.1), v(w + thick, 1.0, w + thick)),
    ]
    .concat();
    let edge = w + 0.5 * thick;
    let mut rail = unseen(
        v(edge, 0.0, if corner { edge } else { w + 0.1 }),
        v(edge, 0.0, -w - 0.1),
        high,
    );
    if corner {
        list.extend(block(v(-w - 0.1, -0.5, w), v(w + thick, 1.0, w + thick)));
        rail.extend(unseen(v(-w - 0.1, 0.0, edge), v(edge, 0.0, edge), high));
    } else {
        list.extend(block(v(-w - 0.1, -0.5, w), v(w + thick, 9.0, 3.0)));
    }
    railed(&list, &rail)
}
#[test]
fn nobody_is_led_past_what_holds_only_whoever_is_on_foot() {
    for corner in [false, true] {
        let past = |p: Vec3| p.x > 0.85 || corner && p.z > 0.85;
        for jumps in [false, true] {
            never_past(
                if corner { "a corner" } else { "a ledge" },
                &ledge(corner, 12.0),
                jumps,
                &past,
            );
        }
        // They could jump over a low one by themselves. Nobody leads them over it, nor onto its top.
        // Two guards see to that, and each does it alone: no way ends on its top, and none counts that leads on over it
        // from beyond. This only goes wrong if both are gone.
        for high in [1.2, 1.5, 1.8, 2.2, 2.6, 3.0, 4.0] {
            never_past(
                &format!("a wall of {high} m"),
                &ledge(corner, high),
                false,
                &past,
            );
        }
    }
}
#[test]
fn nobody_is_led_out_of_a_hollow_through_a_wall_that_nobody_sees() {
    // The only gap in its walls is 0.62 m wide, and beyond it the ground is 12 m lower.
    let (w, gap) = (0.75, 0.31);
    let list = [
        floor(-12.0),
        block(v(-3.0, -11.99, -3.0), v(1.2, 0.0, 3.0)),
        block(v(-3.0, -0.5, -3.0), v(-w, 9.0, 3.0)),
        block(v(-w - 0.1, -0.5, -3.0), v(1.2, 9.0, -w)),
        block(v(-w - 0.1, -0.5, w), v(1.2, 9.0, 3.0)),
        block(v(w, -0.5, -w - 0.1), v(1.2, 9.0, -gap)),
        block(v(w, -0.5, gap), v(1.2, 9.0, w + 0.1)),
    ];
    let t = railed(
        &list.concat(),
        &unseen(v(1.0, 0.0, 0.5), v(1.0, 0.0, -0.5), 9.0),
    );
    for jumps in [false, true] {
        never_past("a hollow", &t, jumps, &|p| p.x > 1.1);
    }
}
#[test]
fn whoever_lands_beyond_such_a_wall_walks_in_and_is_not_led_down() {
    // On the ledge of a roof, 1.2 m wide, with the wall between them and the roof.
    let house = block(v(-20.0, 0.0, -90.0), v(1.2, 60.0, 90.0));
    let t = railed(
        &[floor(0.0), house].concat(),
        &unseen(v(0.0, 60.0, 90.0), v(0.0, 60.0, -90.0), 12.0),
    );
    let mut w = Walker::new(v(0.6, 60.0 + EYES, 0.0), Vec3::ZERO);
    for i in 0..1800u32 {
        // To all sides but the drop's.
        w.go(
            &t,
            &HERE,
            Wish {
                way: side(2 + i / 40 % 5),
                ..Default::default()
            },
            DT,
        );
        let c = w.counts;
        assert_eq!([c.led, c.freed, c.rescued], [0; 3], "{i}: {:?}", w.feet());
        if w.feet().x < -1.0 {
            break;
        }
    }
    assert!(w.feet().x < -1.0 && w.feet().y > 59.9, "{:?}", w.feet());
}
#[test]
fn whoever_is_held_behind_such_a_wall_is_led_out_another_way() {
    // The gap to the drop is wide enough to walk through, but for that wall. At their back it is 3.5 m up to a hill.
    let (w, gap) = (0.6, 0.5);
    let list = [
        floor(-12.0),
        block(v(-30.0, -11.99, -30.0), v(1.2, 0.0, 30.0)),
        block(v(-30.0, -0.5, -30.0), v(-w, 3.5, 30.0)),
        block(v(-w - 0.1, -0.5, -30.0), v(1.2, 9.0, -w)),
        block(v(-w - 0.1, -0.5, w), v(1.2, 9.0, 30.0)),
        block(v(w, -0.5, -w - 0.1), v(1.2, 9.0, -gap)),
        block(v(w, -0.5, gap), v(1.2, 9.0, w + 0.1)),
    ];
    let t = railed(
        &list.concat(),
        &unseen(v(1.0, 0.0, 0.6), v(1.0, 0.0, -0.6), 9.0),
    );
    let mut w = on(&t, Vec3::ZERO);
    let out = (0..1200u32).find(|i| {
        w.go(
            &t,
            &HERE,
            Wish {
                way: side(i / 40),
                ..Default::default()
            },
            DT,
        );
        assert!(w.feet().x < 1.0, "{i}: {:?} {:?}", w.feet(), w.counts);
        w.feet().y > 3.45
    });
    assert!(
        out.is_some() && w.counts.led == 1,
        "{out:?} {:?} {:?}",
        w.feet(),
        w.counts
    );
}
/// A cell between high walls. Such a wall of `high` metres stands across it at 0. Whoever is beyond it could be led up over
/// an edge 3.5 m high at their back.
fn across(high: f32) -> Touch {
    let (inner, outer, w) = (-0.8, 0.9, 0.6);
    let list = [
        floor(0.0),
        block(v(-30.0, -0.5, -30.0), v(inner, 9.0, 30.0)),
        block(v(outer, -0.5, -30.0), v(30.0, 3.5, 30.0)),
        block(v(inner - 0.1, -0.5, -30.0), v(outer + 0.1, 9.0, -w)),
        block(v(inner - 0.1, -0.5, w), v(outer + 0.1, 9.0, 30.0)),
    ];
    railed(
        &list.concat(),
        &unseen(v(0.0, 0.0, w), v(0.0, 0.0, -w), high),
    )
}
#[test]
fn nobody_gets_on_a_way_out_past_such_a_wall_by_their_last_steps() {
    // It is looked for while they are beyond it. Then they come in over it, or through its back, and go on trying. The way
    // they came is free for them, and leads back to where the way out begins.
    let mut led = 0;
    for high in [0.3, 0.6, 1.0, 9.0] {
        let t = across(high);
        for after in (50..200).step_by(6) {
            let mut w = on(&t, v(0.5, 0.0, 0.0));
            let mut is_in = false;
            for i in 0..900u32 {
                let comes = (after..after + 40).contains(&i);
                let turn = i / 24;
                let way = match i {
                    _ if comes => Vec3::NEG_X,
                    // To all sides but over it again by themselves.
                    _ if i > after => side([2, 3, 4, 5, 6][turn as usize % 5]),
                    _ => side([0, 2, 6][turn as usize % 3]),
                };
                w.go(
                    &t,
                    &HERE,
                    Wish {
                        way,
                        jump: i == after,
                        ..Default::default()
                    },
                    DT,
                );
                is_in |= w.feet().x < -0.35;
                assert!(
                    !is_in || w.feet().x < 0.0,
                    "{high} m, in after {after}, {i}: {:?} {:?}",
                    w.feet(),
                    w.counts
                );
            }
            led += u32::from(!is_in);
        }
    }
    // Whoever is led out from beyond it before they come in has not tried this. Most do.
    assert!(led < 30, "{led}");
}
#[test]
fn nobody_who_swims_dives_or_treads_water_is_led() {
    // A pool of 6 m with high edges, and a wide one. They do nothing, dive to the bed and up again and again, swim to and
    // fro, or rest at an edge for a second and swim off.
    for (wide, edge) in [(6.0, 4.0), (6.0, 0.3), (16.0, 4.0)] {
        let t = pool(wide, edge);
        for how in 0..5u32 {
            let mut w = Walker::new(v(0.0, 0.3, 0.0), Vec3::ZERO);
            for i in 0..3600u32 {
                let (second, down) = (i / 60, i / 180 % 2 == 0);
                let wish = match how {
                    0 => Wish::default(),
                    1 => Wish {
                        up: if down { -1.0 } else { 1.0 },
                        ..Default::default()
                    },
                    2 => Wish {
                        up: -1.0,
                        way: side(second / 2 % 8),
                        ..Default::default()
                    },
                    3 => Wish {
                        way: if second / 4 % 2 == 0 {
                            Vec3::X
                        } else {
                            Vec3::NEG_X
                        },
                        run: true,
                        ..Default::default()
                    },
                    _ => Wish {
                        way: side(if second % 5 < 3 {
                            second / 5
                        } else {
                            second / 5 + 4
                        }),
                        ..Default::default()
                    },
                };
                w.go(&t, &HERE, wish, DT);
                let c = w.counts;
                assert_eq!(
                    [c.led, c.freed, c.rescued],
                    [0; 3],
                    "{wide} m, edge {edge}, how {how}, {i}: {:?}",
                    w.feet()
                );
                if w.swims().is_none() && w.feet().y > edge - 0.1 {
                    break;
                }
            }
        }
    }
}

/// They run over the edge into a pit that wide and long and `deep` metres deep, and then press to all sides for 30 s. Whether
/// they were put back, after how many seconds, and where they are.
fn run_into(list: &[Tri], deep: f32) -> (u32, f32, Vec3) {
    let t = land(list, false);
    let mut w = on(&t, v(-5.0, 0.0, 0.0));
    let go = |way: Vec3, w: &mut Walker| w.go(&t, &HERE, Wish { way, ..Default::default() }, DT);
    // Over the edge they let go, or they would get hold of the other side.
    for _ in 0..240 {
        let over = w.stands_on().is_none();
        go(if over { Vec3::ZERO } else { Vec3::X * if w.feet().y > -0.5 { 1.0 } else { 0.0 } }, &mut w);
    }
    assert!((w.feet().y + deep).abs() < 0.1, "{deep} m deep: {:?}", w.feet());
    for i in 0..1800u32 {
        go(side(i / 40), &mut w);
        if w.counts.rescued > 0 {
            return (w.counts.rescued, i as f32 * DT, w.feet());
        }
    }
    (0, 30.0, w.feet())
}

#[test]
fn whoever_fell_into_a_closed_pit_goes_back_to_its_edge() {
    // Too wide to be led up between its walls, and too high for any jump. In a larger one they walk about, and count as free.
    for (wide, long) in [(2.0, 3.0), (2.4, 3.0), (3.0, 3.5)] {
        let (back, secs, feet) = run_into(&hole(wide, long, 9.0), 9.0);
        assert!(back == 1 && secs > 1.0, "{wide} by {long}: {back} after {secs} s");
        assert!(feet.y > -0.05 && feet.x < -wide * 0.5 && feet.x > -wide * 0.5 - 2.5, "{wide} by {long}: {feet:?}");
    }
}

#[test]
fn whoever_fell_where_a_way_leads_on_is_let_alone() {
    // The same pit with a passage out of it, 20 m long.
    let mut list = floor(-9.0);
    for (min, max) in [([-60., -60.], [-1.2, 60.]), ([1.2, -60.], [60., -0.8]), ([1.2, 0.8], [60., 60.]), ([-1.2, -60.], [1.2, -1.5]), ([-1.2, 1.5], [1.2, 60.])] {
        list.extend(block(v(min[0], -10.0, min[1]), v(max[0], 0.0, max[1])));
    }
    let (back, _, feet) = run_into(&list, 9.0);
    assert!(back == 0 && feet.y < -8.0, "{back} {feet:?}");
}
