//! Layout, positions, the wheel, the slots and the shader list.

use stream::layout::{Grid, GridSpec, Rng, overlap};
use stream::meta::{ChildRef, Placement, ZoneInfo};
use stream::pool::{Chunks, Slots, Table};
use stream::pos::{PITCH, WorldPos, box_dist, top_speed, travel};
use stream::shaders::{KEPT, ShaderInput, Shaders};
use stream::wheel::{Due, NONE, Wheel};

const MIDDLE: [(i32, i32, u8); 9] = [
    (-1, -1, 1),
    (0, -1, 0),
    (1, -1, 7),
    (-1, 0, 2),
    (0, 0, 9),
    (1, 0, 6),
    (-1, 1, 3),
    (0, 1, 4),
    (1, 1, 5),
];

#[test]
fn shuffled_grid_keeps_its_promises() {
    let spec = GridSpec {
        half: 40,
        kinds: 9,
        fixed: &MIDDLE,
    };
    let grid = (0..20)
        .find_map(|s| Grid::shuffle(&spec, s))
        .expect("a seed works");
    assert_eq!(grid.cells().count(), 6561);
    for (x, z, k) in MIDDLE {
        assert_eq!(grid.at(x, z), Some(k));
    }
    assert_eq!(grid.touching(), 0);
    let mut count = [0; 10];
    grid.cells()
        .for_each(|(_, _, k)| count[usize::from(k)] += 1);
    assert_eq!(count[9], 1);
    let (low, high) = (
        count[..9].iter().min().unwrap(),
        count[..9].iter().max().unwrap(),
    );
    assert!(high - low <= 4, "{count:?}");
    // The same seed gives the same world.
    let again = (0..20).find_map(|s| Grid::shuffle(&spec, s)).unwrap();
    assert_eq!(grid.kind, again.kind);
}

#[test]
fn overlapping_zones_are_refused() {
    let square = [-250.0, 0.0, -250.0, 250.0, 200.0, 250.0];
    let wide = [-310.0, 0.0, -310.0, 310.0, 500.0, 310.0];
    let at = |x| WorldPos::new(x, 0, [0.0; 3]);
    assert_eq!(
        overlap(&[(at(0), wide), (at(1), square)]),
        None,
        "2.5 m apart is fine"
    );
    let hit =
        overlap(&[(at(5), square), (at(1), wide), (at(0), wide)]).expect("two wide ones collide");
    assert_eq!((hit.a, hit.b), (1, 2));
    assert!((hit.metres - 57.5).abs() < 0.01);
    // One above the other is fine.
    assert_eq!(
        overlap(&[
            (at(0), wide),
            (WorldPos::new(0, 0, [0.0, 600.0, 0.0]), wide)
        ]),
        None
    );
}

#[test]
fn positions_stay_exact_far_from_the_centre() {
    let origin = WorldPos::new(-40, 40, [0.0; 3]);
    let p = WorldPos::new(-40, 40, [1.001, 2.0, -3.003]);
    assert_eq!(p.rel(&origin), [1.001, 2.0, -3.003]);
    let q = p.moved([PITCH * 3.0, 0.0, -PITCH]);
    assert_eq!(q.cell, [-37, 39]);
    let mut rng = Rng(1);
    for _ in 0..1000 {
        let m = [0, 1, 2].map(|_| f64::from(rng.unit() - 0.5) * 44_000.0);
        let back = WorldPos::from_metres(m).metres();
        assert!(
            (0..3).all(|k| (back[k] - m[k]).abs() < 0.002),
            "{m:?} {back:?}"
        );
    }
}

#[test]
fn speed_law_and_look_ahead() {
    assert_eq!(
        (top_speed(10.0), top_speed(1000.0), top_speed(20_000.0)),
        (100.0, 300.0, 2000.0)
    );
    assert!((travel(50.0, 1.0, 0.0, 5.0) - 500.0).abs() < 1.0);
    // A dive never looks past the ground, and slows as it nears it.
    let far = travel(1250.0, 1.0, 1.0, 5.35);
    assert!((900.0..1250.0).contains(&far), "{far}");
}

#[test]
fn the_wheel_never_wakes_anyone_late() {
    const N: usize = 500;
    let mut wheel = Wheel::new(N);
    let mut due = Due::new(N);
    let mut rng = Rng(3);
    let mut wake = [f64::MAX; N];
    let (mut at, mut early, mut woken) = (0.0f64, 0.0, 0);
    let sleep = |rng: &mut Rng| 10f32.powf(rng.unit() * 6.5 - 2.0);
    for n in 0..N as u32 {
        let s = sleep(&mut rng);
        wheel.sleep(n, s);
        wake[n as usize] = f64::from(s);
    }
    for _ in 0..200_000 {
        let step = f64::from(10f32.powf(rng.unit() * 4.0 - 2.0));
        wheel.advance(step, &mut due);
        at += step;
        while let Some(n) = due.pop() {
            early += ((wake[n as usize] - at) / 1.0).max(0.0);
            woken += 1;
            let s = sleep(&mut rng);
            wheel.sleep(n, s);
            wake[n as usize] = at + f64::from(s);
        }
        let late = wake.iter().filter(|&&w| w < at - 1.0 / 32.0).count();
        assert_eq!(late, 0, "asleep past their time at {at}");
    }
    assert!(woken > 10_000 && early > 0.0);
}

#[test]
fn slots_wait_for_the_gpu() {
    let mut s = Slots::new(4);
    let all: Vec<u16> = (0..4).filter_map(|_| s.take()).collect();
    assert_eq!(s.take(), None);
    s.give(all[0], 10);
    s.reclaim(9);
    assert_eq!(s.take(), None);
    s.reclaim(10);
    assert_eq!(s.take(), Some(all[0]));
}

#[test]
fn table_and_lists_match_simple_ones() {
    let mut rng = Rng(9);
    let mut table = Table::new(300);
    let mut truth = std::collections::HashMap::new();
    for i in 0..100_000 {
        let k = u64::from(rng.below(600));
        if truth.remove(&k).is_some() {
            table.remove(k);
        } else if truth.len() < 300 {
            truth.insert(k, i);
            table.insert(k, i);
        }
        let probe = u64::from(rng.below(600));
        assert_eq!(table.get(probe), truth.get(&probe).copied());
    }
    let mut lists = Chunks::<u32>::new(50);
    let mut kept: Vec<(u32, Vec<u32>)> = Vec::new();
    for _ in 0..20_000 {
        let v: Vec<u32> = (0..rng.below(20)).map(|_| rng.below(1000)).collect();
        match lists.store(&v) {
            Some(first) => kept.push((first, v)),
            None => assert!(lists.left() < v.len().div_ceil(4)),
        }
        if rng.below(2) == 0 && !kept.is_empty() {
            let (first, v) = kept.swap_remove(rng.below(kept.len() as u32) as usize);
            let mut at = first;
            assert!(
                v.iter()
                    .enumerate()
                    .all(|(i, &x)| lists.step(&mut at, i) == x)
            );
            lists.drop_list(first);
        }
    }
    kept.iter().for_each(|(first, _)| lists.drop_list(*first));
    assert_eq!(lists.left(), 50);
}

// ---- Shaders ----

fn row_of_zones(n: i32, step: f32, groups: u8) -> (Vec<Placement>, Vec<ZoneInfo>) {
    let info = ZoneInfo {
        bounds: [-10.0, 0.0, -10.0, 10.0, 10.0, 10.0],
        top: ChildRef::default(),
        far_pages: 0,
        shader_groups: groups,
    };
    let places = (0..n).map(|i| Placement {
        origin: WorldPos::from_metres([f64::from(step) * f64::from(i), 0.0, 0.0]),
        content: i as u32,
    });
    (places.collect(), vec![info; n as usize])
}

struct Test {
    s: Shaders,
    frame: u32,
    places: Vec<Placement>,
    zones: Vec<ZoneInfo>,
}

impl Test {
    fn new(n: i32, step: f32, groups: u8) -> Self {
        let (places, zones) = row_of_zones(n, step, groups);
        Self {
            s: Shaders::new(places.len()),
            frame: 0,
            places,
            zones,
        }
    }
    fn at(&mut self, x: f64) {
        self.frame += 1;
        self.s.update(&ShaderInput {
            frame: self.frame,
            now: f64::from(self.frame) / 120.0,
            cam: WorldPos::from_metres([x, 5.0, 0.0]),
            path: [0.0; 3],
            speed: 100.0,
            top_speed: 100.0,
            places: &self.places,
            zones: &self.zones,
        });
    }
    fn compile_all(&mut self) {
        for w in self.s.wishes().to_vec() {
            self.s.started(w.id, w.turn);
            self.s.ready(w.id, w.turn);
        }
    }
}

#[test]
fn a_late_shader_stays_baked_until_you_come_back() {
    let mut t = Test::new(1, 1.0, 2);
    t.at(900.0);
    assert_eq!(t.s.wishes().len(), 2);
    assert!(
        (t.s.wishes()[0].due_in - 6.5).abs() < 0.1,
        "{:?}",
        t.s.wishes()[0]
    );
    let w = t.s.wishes()[0];
    t.s.started(w.id, w.turn);
    t.s.ready(w.id, w.turn);
    t.at(240.0); // 230 m from its edge: one of the two is ready
    let live = |t: &Test| {
        t.s.live
            .iter()
            .find(|l| l.cell == 0)
            .map(|l| l.ready.count_ones())
    };
    assert_eq!((live(&t), t.s.stats.late), (Some(1), 1));
    t.compile_all();
    t.at(100.0);
    assert_eq!(live(&t), Some(1), "the late one must not pop in");
    t.at(400.0);
    assert_eq!(live(&t), None);
    t.at(200.0);
    assert_eq!((live(&t), t.s.stats.late), (Some(2), 1));
}

#[test]
fn only_four_zones_draw_their_own_shaders() {
    let mut t = Test::new(6, 60.0, 8);
    t.at(700.0);
    t.compile_all();
    t.at(150.0);
    assert_eq!(t.s.live.iter().filter(|l| l.cell != NONE).count(), 4);
    assert!(t.s.stats.refused > 0 && t.s.stats.peak_live <= 32);
}

#[test]
fn kept_shaders_never_pass_the_limit_and_stale_answers_are_ignored() {
    let mut t = Test::new(400, 300.0, 8);
    let mut old = Vec::new();
    for i in 0..3000 {
        t.at(f64::from(i) * 30.0);
        if i % 50 == 7 {
            old.extend(t.s.wishes().to_vec()); // never started: dropped or reused later
        } else {
            t.compile_all();
        }
        assert!(t.s.groups.iter().filter(|g| g.content != NONE).count() <= KEPT);
    }
    assert!(t.s.stats.evicted > 500, "{:?}", t.s.stats);
    let before = t.s.groups.map(|g| g.stage);
    let current: Vec<_> = old
        .iter()
        .filter(|w| t.s.groups[w.id as usize].turn != w.turn)
        .copied()
        .collect();
    assert!(!current.is_empty());
    current.iter().for_each(|w| t.s.ready(w.id, w.turn));
    assert_eq!(before, t.s.groups.map(|g| g.stage));
}

#[test]
fn a_box_inside_a_box_is_never_nearer() {
    let mut rng = Rng(4);
    for _ in 0..100_000 {
        let mut r = |a: f32| (rng.unit() - 0.5) * a;
        let c = [r(500.0), r(500.0), r(500.0)];
        let small = [c[0], c[1], c[2], c[0] + 9.0, c[1] + 5.0, c[2] + 7.0];
        let big = [
            small[0] - 3.0,
            small[1],
            small[2] - 1.0,
            small[3],
            small[4] + 8.0,
            small[5],
        ];
        let p = [r(9000.0), r(9000.0), r(9000.0)];
        assert!(box_dist(p, &small) >= box_dist(p, &big));
        let unpack = ChildRef {
            bounds: ChildRef::pack_bounds(&small),
            ..Default::default()
        }
        .bounds();
        assert!((0..3).all(|k| unpack[k] <= small[k] && unpack[k + 3] >= small[k + 3]));
    }
}
