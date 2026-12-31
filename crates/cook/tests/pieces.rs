//! `pieces`: a zone of many islands in the open air keeps each of them of 8 m and more up to its last ordinary step. Cooked
//! whole, so the check that every cook ends with has looked at it too.

use ::cook::wspack::{Alpha, IDENTITY, Kind, Material, PackBuilder};
use ::cook::{Options, cook, levels};

const HALF: f32 = 281.25;
const INNER: f32 = 273.5;

/// How far an island rises above its middle and hangs down below it, in parts of its half width. Of 110 real ones the middle
/// one is 0.77 times as high as wide, and the flattest tenth 0.37 to 0.59.
const USUAL: [f32; 2] = [0.5, 1.03];
const FLAT: [f32; 2] = [0.4, 0.66];

/// Middle and half width of each island, and how it rises and hangs. They are 8 to 72 m wide, the large ones lie all over,
/// and every tenth is flat. So many that the last ordinary step has to stray to reach its number of triangles.
fn all() -> Vec<([f32; 3], f32, [f32; 2])> {
    (0..972u32)
        .map(|i| {
            let (x, z, y) = (i % 9, i / 9 % 9, i / 81);
            let at = [x as f32 * 58.0 - 232.0, y as f32 * 32.0 - 222.0, z as f32 * 58.0 - 232.0];
            let part = ((i * 53) % 972) as f32 / 971.0;
            (at, 4.0 + part * 32.0, if i % 10 == 0 { FLAT } else { USUAL })
        })
        .collect()
}
/// A road round the cell with a wall below it, the islands, and long ribbons of light between them.
fn zone(all: &[([f32; 3], f32, [f32; 2])]) -> Vec<u8> {
    let mut b = PackBuilder::new("pieces", [-HALF, -260.0, -HALF, HALF, 160.0, HALF]);
    let light = Material { name: "light".into(), alpha: Alpha::Add, ..b.json.materials[0].clone() };
    b.json.materials.push(light);
    let glow = b.json.materials.len() - 1;
    let n = 75;
    let mut lines: Vec<f32> = (0..=n).map(|i| -HALF + 2.0 * HALF * i as f32 / n as f32).filter(|v| v.abs() > INNER || v.abs() < INNER - 0.5).chain([-INNER, INNER]).collect();
    lines.sort_by(f32::total_cmp);
    let (mut points, mut faces) = (vec![], vec![]);
    let mut quad = |p: [[f32; 3]; 4]| {
        let from = points.len() as u32;
        points.extend(p);
        faces.extend([[from, from + 1, from + 2], [from, from + 2, from + 3]]);
    };
    for i in 0..lines.len() - 1 {
        for k in 0..lines.len() - 1 {
            let (x, z) = ([lines[i], lines[i + 1]], [lines[k], lines[k + 1]]);
            if ![x, z].iter().all(|v| v[0] >= -INNER && v[1] <= INNER) {
                quad([[x[0], 0.0, z[0]], [x[0], 0.0, z[1]], [x[1], 0.0, z[1]], [x[1], 0.0, z[0]]]);
            }
        }
    }
    // The wall below it, as rough as rock: it leans in by 10 m on its way down, and no place of it lies on a straight line.
    let along: Vec<f32> = lines.iter().copied().filter(|v| v.abs() <= INNER).collect();
    let end = along.len() - 1;
    let place = |side: usize, i: usize, row: usize| {
        let rough = if i == 0 || i == end || row == 0 { 0.0 } else { ((i * 37 + row * 53 + side * 11) % 17) as f32 * 0.5 - 4.0 };
        let (r, down) = (1.0 - 0.0125 * row as f32, -80.0 * row as f32 + if row == 0 { 0.0 } else { rough });
        let (a, out) = (along[i] * r, INNER * r + rough);
        match side {
            0 => [a, down, -out],
            1 => [out, down, a],
            2 => [-a, down, out],
            _ => [-out, down, -a],
        }
    };
    for side in 0..4 {
        for i in 0..end {
            for row in 0..3 {
                quad([place(side, i, row), place(side, i + 1, row), place(side, i + 1, row + 1), place(side, i, row + 1)]);
            }
        }
    }
    let road = b.mesh("road", &points, &faces, &[]);
    b.place(road, 0, Kind::Static, &[IDENTITY]);
    let (mut points, mut faces) = (vec![], vec![]);
    for &([x, y, z], s, [up, down]) in all {
        // Eight corners round about on one level, a grassy top and a point far below.
        let from = points.len() as u32;
        for k in 0..8 {
            let (sin, cos) = (k as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
            points.push([x + cos * s, y + 0.1 * s, z + sin * s]);
        }
        points.extend([[x, y + up * s, z], [x, y - down * s, z]]);
        for k in 0..8 {
            let next = from + (k + 1) % 8;
            faces.extend([[from + 8, next, from + k], [from + 9, from + k, next]]);
        }
    }
    let land = b.mesh("land", &points, &faces, &[]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let (mut points, mut faces) = (vec![], vec![]);
    for i in 0..6 {
        let (from, z) = (points.len() as u32, i as f32 * 60.0 - 150.0);
        for k in 0..12 {
            let x = k as f32 * 36.0 - 200.0;
            points.extend([[x, 95.0 + (k % 3) as f32 * 6.0, z], [x, 125.0 + (k % 2) as f32 * 9.0, z + 8.0]]);
        }
        faces.extend((0..11).flat_map(|k| [[from + 2 * k, from + 2 * k + 1, from + 2 * k + 2], [from + 2 * k + 2, from + 2 * k + 1, from + 2 * k + 3]]));
    }
    let wind = b.mesh("wind", &points, &faces, &[]);
    b.place(wind, glow, Kind::Static, &[IDENTITY]);
    b.finish()
}

/// (m) The error of the last ordinary step. So far a corner may move, also onto a neighbour's, and what is shorter goes.
const ERROR: f32 = 8.0;

/// Half widths of the islands that have no triangle left in the last ordinary step, and how many triangles that step has.
/// And which of those stood alone in the step before.
fn gone(file: &[u8]) -> (Vec<f32>, usize, Vec<f32>, usize) {
    let steps: Vec<_> = levels::read(file).unwrap().0.into_iter().filter(|l| l.model == 0).collect();
    // The last shape of all isn't among them.
    let at = steps.iter().map(|l| l.from).fold(0.0, f32::max) * 1.01;
    let last: Vec<_> = steps.iter().filter(|l| l.from <= at && at < l.to).flat_map(|l| &l.tris).collect();
    let there = |([x, y, z], s, _): &([f32; 3], f32, [f32; 2])| {
        last.iter().any(|t| t.iter().all(|p| [*x, *y, *z].iter().zip(p.to_array()).all(|(a, b)| (a - b).abs() <= s + ERROR)))
    };
    println!("LOOK the last ordinary step begins at {} m", at / 1.01);
    // From 1 km on the cook may join separate pieces. An island that has grown together with its neighbour in the step before
    // the last is part of a larger piece: that stays, but a part of it may go with the error. So who stands alone there?
    let was = steps.iter().map(|l| l.from).filter(|f| *f < at / 1.02).fold(0.0, f32::max) * 1.01;
    let before: Vec<_> = steps.iter().filter(|l| l.from <= was && was < l.to).flat_map(|l| &l.tris).collect();
    let key = |p: glam::Vec3| p.to_array().map(f32::to_bits);
    let mut ids = std::collections::HashMap::new();
    let ix: Vec<[usize; 3]> = before.iter().map(|t| t.map(|p| { let n = ids.len(); *ids.entry(key(p)).or_insert(n) })).collect();
    let mut up: Vec<usize> = (0..ids.len()).collect();
    fn top(up: &mut [usize], mut k: usize) -> usize {
        while up[k] != k {
            up[k] = up[up[k]];
            k = up[k];
        }
        k
    }
    for [a, b, c] in &ix {
        let r = top(&mut up, *a);
        for k in [b, c] {
            let q = top(&mut up, *k);
            up[q] = r;
        }
    }
    let mut boxes = std::collections::HashMap::new();
    for (t, [a, ..]) in before.iter().zip(&ix) {
        let q = boxes.entry(top(&mut up, *a)).or_insert((glam::Vec3::INFINITY, glam::Vec3::NEG_INFINITY));
        for p in t.iter() {
            *q = (q.0.min(*p), q.1.max(*p));
        }
    }
    let alone = |([x, y, z], s, [rise, hang]): &([f32; 3], f32, [f32; 2])| {
        let middle = glam::vec3(*x, y + s * (rise - hang) / 2.0, *z);
        boxes.values().any(|(lo, hi)| ((*lo + *hi) / 2.0).distance(middle) < s / 2.0 && (*hi - *lo).max_element() < 2.5 * s && (*hi - *lo).max_element() >= ERROR)
    };
    let single: Vec<_> = all().into_iter().filter(alone).collect();
    let lost = single.iter().filter(|i| !there(i)).inspect(|i| println!("LOOK stood alone and is gone: {i:?}")).map(|i| i.1).collect();
    (all().iter().filter(|i| !there(i)).map(|i| i.1).collect(), last.len(), lost, single.iter().filter(|i| i.1 > 15.0 && i.1 < 16.5).count())
}

#[test]
fn islands_stay_up_to_the_last_ordinary_step_as_far_as_there_is_room() {
    let pack = zone(&all());
    if let Some(to) = std::env::var_os("COOK_PIECES_PACK") {
        std::fs::write(to, &pack).unwrap();
    }
    // Some of the smaller ones, for which there is no room by their length.
    let asked: Vec<[f32; 4]> = all().iter().filter(|i| i.1 > 15.0 && i.1 < 16.5).map(|&([x, y, z], s, [up, down])| [x, y + s * (up - down) / 2.0, z, 2.0 * s]).collect();
    assert!(asked.len() > 8);
    let lost = [None, Some(vec![]), Some(asked.clone())].map(|pieces| {
        let how = pieces.as_ref().map(Vec::len);
        let made = cook(&pack, &Options { ring: true, pieces, progress: true, ..Default::default() }).unwrap();
        let (lost, tris, alone, single) = gone(&made.file);
        println!("LOOK pieces {how:?}: {} of {} islands are gone, up to {} m wide, {tris} triangles", lost.len(), all().len(), 2.0 * lost.iter().copied().fold(0.0, f32::max));
        made.report.text.lines().filter(|l| l.contains("last group")).for_each(|l| println!("LOOK {l}"));
        assert!(!made.report.text.contains("TOO MUCH"));
        println!("LOOK of those that stood alone in the step before: {} gone, {single} of them named ones", alone.len());
        (lost, alone, single)
    });
    let of = |l: &[f32]| l.iter().filter(|s| **s > 15.0 && **s < 16.5).count();
    println!("LOOK of {} asked for are gone: {:?}", asked.len(), lost.each_ref().map(|l| (of(&l.0), of(&l.1), l.2)));
    assert!(lost[1].0.len() < lost[0].0.len() && lost[2].0.len() < lost[0].0.len());
    // Not all that are named: 28 of the 46 have grown together with a neighbour before, and the cook says that it doesn't find them.
    assert!(of(&lost[0].1) > 0 && lost[2].2 > 8 && of(&lost[2].1) == 0);
    // And there is room for all others that stand alone and are still 8 m long.
    assert!(lost[1].1.is_empty() && lost[2].1.is_empty());
}

/// Rocks of 2.5 to 6.5 m between the islands. The step before the last ordinary one loses many.
fn rocks() -> Vec<([f32; 3], f32, [f32; 2])> {
    (0..64u32).map(|i| ([(i % 8) as f32 * 58.0 - 203.0, (i % 5) as f32 * 64.0 - 110.0, (i / 8) as f32 * 58.0 - 203.0], 1.25 + (i % 9) as f32 * 0.25, USUAL)).collect()
}

/// `sooner` names what stays in the steps before the last ordinary one. Looked at in the last of them, where each piece may be wrong by 4 m.
#[test]
fn a_named_rock_stays_one_step_sooner_and_nothing_else_changes_without_it() {
    let islands: Vec<_> = all().into_iter().step_by(4).chain(rocks()).collect();
    let pack = zone(&islands);
    let cooked = |sooner: Vec<[f32; 4]>, pieces| cook(&pack, &Options { ring: true, sooner, pieces, progress: true, ..Default::default() }).unwrap().file;
    // Those of the rocks that have a triangle of their own in the step that a place so far away sees.
    let high = |file: &[u8], at: f32| -> Vec<f32> {
        let steps: Vec<_> = levels::read(file).unwrap().0.into_iter().filter(|l| l.model == 0).collect();
        let tris: Vec<_> = steps.iter().filter(|l| l.from <= at && at < l.to).flat_map(|l| &l.tris).collect();
        let own = |m: [f32; 3], s: f32| tris.iter().filter(move |t| t.iter().all(|p| m.iter().zip(p.to_array()).all(|(a, b)| (a - b).abs() <= s + 4.0)));
        let ends = |m, s| own(m, s).flat_map(|t| t.iter()).fold((f32::MAX, f32::MIN), |(lo, hi), p| (lo.min(p.y), hi.max(p.y)));
        rocks().iter().map(|&(m, s, _)| ends(m, s)).map(|(lo, hi)| (hi - lo).max(-1.0)).collect()
    };
    let stand = |file: &[u8], at: f32| -> Vec<bool> { high(file, at).iter().map(|h| *h >= 0.0).collect() };
    // A place that sees the step with an error of 2 m, and one that sees the step with 4 m.
    let places = [2_300.0, 4_600.0];
    let plain = cooked(vec![], None);
    let [before, without] = places.map(|at| stand(&plain, at));
    let asked: Vec<[f32; 4]> = (0..rocks().len())
        .filter(|&i| before[i] && !without[i])
        .map(|i| { let ([x, y, z], s, [up, down]) = rocks()[i]; [x, y + s * (up - down) / 2.0, z, 2.0 * s] })
        .collect();
    println!("LOOK {} of {} rocks go in that step", asked.len(), rocks().len());
    assert!(asked.len() > 8);
    // Every other one is named, so the rest shows that the rule holds for those alone.
    let named: Vec<[f32; 4]> = asked.iter().copied().step_by(2).collect();
    let made = cooked(named.clone(), Some(named.clone()));
    let with = stand(&made, places[1]);
    assert!(stand(&made, places[0]).iter().zip(&before).all(|(now, was)| *now || !was));
    let stays = |list: &[[f32; 4]]| rocks().iter().zip(&with).filter(|(r, w)| **w && list.iter().any(|a| a[0] == r.0[0] && a[2] == r.0[2])).count();
    println!("LOOK of {} named ones {} stay, of all {} that went {}", named.len(), stays(&named), asked.len(), stays(&asked));
    assert_eq!(stays(&named), named.len());
    // In every far step, and never as a flat rest: at least half as high as it was made.
    for at in [700.0, 1_400.0, places[0], places[1]] {
        let high = high(&made, at);
        let least = rocks().iter().zip(high).filter(|(r, _)| named.iter().any(|a| a[0] == r.0[0] && a[2] == r.0[2])).map(|((_, s, [up, down]), h)| h / (s * (up + down))).fold(f32::MAX, f32::min);
        println!("LOOK from {at} m the lowest named one has {least:.2} of its height");
        assert!(least > 0.5);
    }
    // What `pieces` doesn't name goes in the step with 4 m, as without a name, and stands in those before.
    let only = cooked(named.clone(), None);
    let [near, far] = places.map(|at| stand(&only, at));
    let of = |list: &[bool]| rocks().iter().zip(list).filter(|(r, w)| **w && named.iter().any(|a| a[0] == r.0[0] && a[2] == r.0[2])).count();
    println!("LOOK named for the near steps alone: {} stand there, {} in the step with 4 m", of(&near), of(&far));
    assert!(of(&near) == named.len() && of(&far) < named.len());
    assert!(stays(&asked) < asked.len());
}

/// How much each island shows of what it showed in the step before the last ordinary one, from its worst side. Only of those that stood alone there.
fn shown(file: &[u8], named: &[[f32; 4]]) -> Vec<([f32; 4], f64)> {
    use ::cook::bodies::{bounds, left, outline};
    let steps: Vec<_> = levels::read(file).unwrap().0.into_iter().filter(|l| l.model == 0).collect();
    let last = steps.iter().map(|l| l.from).fold(0.0, f32::max);
    let was = steps.iter().map(|l| l.from).filter(|f| *f < last / 1.01).fold(0.0, f32::max);
    let of = |at: f32, [x, y, z, long]: [f32; 4]| -> Vec<[glam::DVec3; 3]> {
        let inside = |p: &glam::Vec3| p.distance(glam::vec3(x, y, z)) <= long * 0.75;
        steps.iter().filter(|l| l.from <= at && at < l.to).flat_map(|l| &l.tris).filter(|t| t.iter().all(inside)).map(|t| t.map(|p| p.as_dvec3())).collect()
    };
    let one = |a: &[f32; 4]| {
        let (before, now) = (of(was * 1.01, *a), of(last * 1.01, *a));
        let (lo, hi) = bounds(&before);
        let alone = !before.is_empty() && (hi - lo).max_element() > 0.8 * f64::from(a[3]);
        alone.then(|| (*a, left(&outline(&before, (lo, hi)), &outline(&now, (lo, hi))).0))
    };
    named.iter().filter_map(one).collect()
}

/// A name alone holds a few triangles, which may be flakes. With `bodies` a named island is one from every side.
#[test]
fn a_named_island_keeps_its_outline_with_bodies() {
    let islands: Vec<_> = all().into_iter().step_by(5).collect();
    let pack = zone(&islands);
    let named: Vec<[f32; 4]> = islands.iter().filter(|i| i.1 > 14.0 && i.1 < 24.0).map(|&([x, y, z], s, [up, down])| [x, y + s * (up - down) / 2.0, z, 2.0 * s]).collect();
    let cooked = |pieces: &[[f32; 4]], bodies: bool| cook(&pack, &Options { ring: true, pieces: Some(pieces.to_vec()), bodies: if bodies { pieces.to_vec() } else { vec![] }, piece: 1.5, progress: true, ..Default::default() });
    // Some have grown together with a neighbour before: those can't be named.
    let named: Vec<[f32; 4]> = shown(&cooked(&named, false).unwrap().file, &named).into_iter().map(|s| s.0).collect();
    let [without, with] = [false, true].map(|bodies| {
        let made = cooked(&named, bodies).unwrap();
        assert!(!made.report.text.contains("TOO MUCH"));
        let shown: Vec<f64> = shown(&made.file, &named).into_iter().map(|s| s.1).collect();
        println!("LOOK bodies {bodies}: of {} named {} stood alone, {} show less than 0.6, the least {:.2}", named.len(), shown.len(), shown.iter().filter(|s| **s < 0.6).count(), shown.iter().copied().fold(1.0, f64::min));
        shown
    });
    assert!(with.len() > 8 && without.iter().any(|s| *s < 0.6));
    assert!(with.iter().all(|s| *s >= 0.55));
    // One that isn't there can't be judged, and then nothing is cooked.
    let nowhere = [named.clone(), vec![[0.0, 150.0, 0.0, 30.0]]].concat();
    assert!(cooked(&nowhere, true).err().unwrap().to_string().contains("1 of"));
}
