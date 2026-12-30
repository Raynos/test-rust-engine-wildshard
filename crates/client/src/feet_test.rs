//! Pressing N or F before the solid shapes are here, or where some can't be had.

use std::cell::Cell;

use bytemuck::{cast_slice, cast_slice_mut};
use format::solid::{LAND, SLOT, Solid, SolidPage, write_tables, write_triangles};
use glam::Vec3;
use touch::{Ask, Wish};

use super::{DIPS, Feet, Leaves, Way, ask_of, no_ground, ticket, waits_for};
use crate::camera::WorldPos;
use crate::layout::Place;
use crate::steeds::Spot;

const ZONE: u32 = 3;
const HOME: [Place; 1] = [Place {
    cell: [0, 0],
    kind: ZONE,
}];
/// Pages of the zone after the first, which is ground up to x = 10: ground from there on, and a wall
/// from 20 to 21.
const FAR: u32 = 1;
const WALL: u32 = 2;

type Tri = [Vec3; 3];

/// `Winds::read` refuses a zone whose ships fly to where the others don't hear of them.
#[test]
fn wherever_somebody_can_be_the_others_hear_of() {
    let [low, high] = touch::SKY;
    assert!(net::state::LOWEST < low && high < net::state::HIGHEST);
}

fn ground(from: f32, to: f32) -> Vec<Tri> {
    let p = |x, z| Vec3::new(x, 0.0, z);
    let [a, b, c, d] = [p(from, -99.0), p(from, 99.0), p(to, 99.0), p(to, -99.0)];
    vec![[a, b, c], [a, c, d]]
}
fn wall() -> Vec<Tri> {
    wall_at(20.0, 30.0)
}
/// One metre thick.
fn wall_at(from: f32, high: f32) -> Vec<Tri> {
    let p = |x, y, z| Vec3::new(x, y, z);
    let side = |x: f32, s: f32| {
        let (a, b) = (p(x, 0.0, -50.0 * s), p(x, 0.0, 50.0 * s));
        let (c, d) = (b + Vec3::Y * high, a + Vec3::Y * high);
        [[a, b, c], [a, c, d]]
    };
    let top = |x: f32, z: f32| p(x, high, z);
    let [a, b, c, d] = [
        top(from, -50.0),
        top(from, 50.0),
        top(from + 1.0, 50.0),
        top(from + 1.0, -50.0),
    ];
    [
        side(from, 1.0),
        side(from + 1.0, -1.0),
        [[a, b, c], [a, c, d]],
    ]
    .concat()
}

/// How a page answers: after how many seconds, and whether it is there, each time it is asked.
type Answers = fn(Ask, usize) -> (f32, bool);

/// A page with a player in it, and a loader that answers when it is told to.
struct Game {
    feet: Feet,
    at: WorldPos,
    tables: Vec<u32>,
    pages: Vec<Vec<u32>>,
    answers: Answers,
    asked: Vec<Ask>,
    /// When it comes, its ticket, and whether it does.
    under_way: Vec<(f32, u32, bool)>,
    most: usize,
    now: f32,
    dt: f32,
    /// Milliseconds between two looks at the clock.
    ticks: f64,
}

impl Game {
    fn new(shapes: &[Vec<Tri>], eyes: Vec3, answers: Answers) -> Self {
        let step = 1.0 / 128.0;
        let mut list = vec![];
        let mut raw = vec![];
        for tris in shapes {
            let all = || tris.iter().flatten();
            let min = all().fold(Vec3::INFINITY, |a, b| a.min(*b));
            let max = all().fold(Vec3::NEG_INFINITY, |a, b| a.max(*b));
            list.push(SolidPage {
                min: min.into(),
                max: max.into(),
                kind: LAND,
                ..Default::default()
            });
            // Its points count from here, and 512 m further there are no more numbers.
            let low = min.floor().min(Vec3::splat(-200.0)).max(max.ceil() - 511.0);
            let word = |v: f32| (v / step).round() as u16;
            let points: Vec<[u16; 3]> = all().map(|p| (*p - low).to_array().map(word)).collect();
            let three = |i: usize| [0, 1, 2].map(|k| (3 * i + k) as u16);
            let mut index: Vec<[u16; 3]> = (0..tris.len()).map(three).collect();
            index.resize(tris.len().next_multiple_of(8), [0; 3]);
            let kinds = vec![2; index.len()];
            raw.push(write_triangles(
                LAND,
                low.into(),
                step,
                &points,
                &index,
                &kinds,
            ));
        }
        let bytes = write_tables(0.05, &list, &[], &[]);
        let mut tables = vec![0u32; bytes.len() / 4];
        cast_slice_mut(&mut tables).copy_from_slice(&bytes);
        let solid = Solid::parse(cast_slice(&tables), 0).unwrap();
        let page = |(i, bytes): (usize, &Vec<u8>)| {
            let mut out = [0u32; SLOT];
            cast_slice_mut(&mut out)[..bytes.len()].copy_from_slice(bytes);
            solid.finish(i, bytes.len(), &mut out).unwrap();
            out.to_vec()
        };
        Self {
            feet: Feet::default(),
            at: WorldPos::new([0, 0], eyes),
            pages: raw.iter().enumerate().map(page).collect(),
            tables,
            answers,
            asked: vec![],
            under_way: vec![],
            most: 0,
            now: 0.0,
            dt: 1.0 / 120.0,
            ticks: 0.0,
        }
    }

    fn press(&mut self, way: Way) {
        self.feet.set(way, self.at, Vec3::ZERO);
    }

    fn answer(&mut self, ticket: u32, there: bool) {
        let bytes: &[u8] = match ask_of(ticket) {
            Ask::Tables { .. } => cast_slice(&self.tables),
            Ask::Page { page, .. } => cast_slice(&self.pages[page as usize]),
        };
        let len = there.then_some(bytes.len());
        self.feet
            .arrived(ticket, len, |to| to.copy_from_slice(bytes));
    }

    /// One frame as the drawing worker has it. The camera wants to go at `velocity`.
    fn frame(&mut self, velocity: Vec3, jump: bool) {
        self.now += self.dt;
        if self.feet.idle() {
            self.at = self.at.moved(velocity * self.dt);
            return;
        }
        let now = self.now;
        let (come, stay): (Vec<_>, Vec<_>) = std::mem::take(&mut self.under_way)
            .into_iter()
            .partition(|a| a.0 <= now);
        self.under_way = stay;
        for (_, ticket, there) in come {
            self.answer(ticket, there);
        }
        let mut new = vec![];
        let mut send = |a: Ask, _: bool| new.push(a);
        // The picture isn't complete yet.
        self.feet
            .load(&HOME, self.at, velocity, false, self.dt, &mut send);
        for a in new {
            let times = self.asked.iter().filter(|b| **b == a).count();
            let (wait, there) = (self.answers)(a, times);
            self.asked.push(a);
            self.under_way.push((now + wait, ticket(a), there));
        }
        self.most = self.most.max(self.under_way.len());
        if self.feet.way == Way::Walking {
            let wish = Wish {
                way: velocity.clamp_length_max(1.0),
                run: false,
                jump,
                ..Default::default()
            };
            let clock = Cell::new(0.0);
            let now_ms = || clock.replace(clock.get() + self.ticks);
            self.at = (self.feet).walk(self.at, wish, 0.0, None, self.dt, now_ms);
        } else {
            let by = self.feet.fly(self.at, velocity * self.dt);
            self.at = self.at.moved(by);
        }
    }

    /// The lowest and the highest place of the eyes on the way.
    fn go(&mut self, velocity: Vec3, seconds: f32) -> [f32; 2] {
        let mut y = [f32::INFINITY, f32::NEG_INFINITY];
        for _ in 0..(seconds / self.dt).round() as u32 {
            self.frame(velocity, false);
            y = [y[0].min(self.at.pos.y), y[1].max(self.at.pos.y)];
        }
        y
    }
}

fn zone() -> [Vec<Tri>; 3] {
    [ground(-90.0, 10.0), ground(10.0, 90.0), wall()]
}
fn after_three_seconds(_: Ask, _: usize) -> (f32, bool) {
    (1.5, true)
}
/// The ground beyond x = 10 can't be had.
fn never_far(a: Ask, _: usize) -> (f32, bool) {
    (0.02, !matches!(a, Ask::Page { page: FAR, .. }))
}

#[test]
fn on_foot_nobody_falls_before_the_ground_is_here() {
    // Near the ground they stay where they are.
    let mut g = Game::new(&zone(), Vec3::Y * 3.0, after_three_seconds);
    g.press(Way::Walking);
    let y = g.go(Vec3::X, 2.9);
    assert!(y.iter().all(|y| (y - 3.0).abs() < 0.01), "{y:?}");
    assert!(g.feet.waits());
    g.go(Vec3::ZERO, 3.0);
    assert!(g.feet.stands() && (g.at.pos.y - 1.7).abs() < 0.02);
    assert!(!g.feet.waits());
    // Higher up they come down through air that is known to be empty, and stop well above
    // what is missing.
    let mut g = Game::new(&zone(), Vec3::Y * 20.0, after_three_seconds);
    g.press(Way::Walking);
    let [low, _] = g.go(Vec3::ZERO, 2.9);
    assert!(low > 4.0, "{low}");
    let [low, _] = g.go(Vec3::ZERO, 4.0);
    assert!(low > 1.6 && g.feet.stands(), "{low} {:?}", g.at);
}

/// A flight may begin before the zone's file has told anything of its solid shapes, and what else the picture needs
/// may keep them waiting for long.
#[test]
fn nobody_walks_until_all_ground_round_the_feet_is_here() {
    fn late(a: Ask, _: usize) -> (f32, bool) {
        match a {
            Ask::Tables { .. } => (6.0, true),
            Ask::Page { page: FAR, .. } => (5.0, true),
            Ask::Page { .. } => (2.0, true),
        }
    }
    // Right beside the border of two pages: one of them alone isn't enough.
    let mut g = Game::new(&zone(), Vec3::new(9.95, 3.0, 0.0), late);
    g.press(Way::Walking);
    let mut asked = 0;
    for _ in 0..(20.0 / g.dt) as u32 {
        let whole = g.now > 11.1;
        g.frame(Vec3::ZERO, false);
        asked = asked.max(g.asked.len());
        if g.now < 10.9 {
            assert!(g.at.pos.y > 2.99, "falls after {} s", g.now);
            assert!(g.now < 1.0 || g.feet.waits(), "nobody says why");
        }
        assert!(!whole || g.at.pos.y > 1.6, "{:?}", g.at);
    }
    assert!(asked >= 3 && g.feet.stands() && !g.feet.waits());
    assert!((g.at.pos.y - 1.7).abs() < 0.02, "{:?}", g.at);
}

/// After a jump into a building one may steer before its solid shapes are here. Its floor comes last, long after the land
/// far below it: whoever walks on, jumps or flies among solids at once stays on or over that floor all the same.
#[test]
fn nobody_falls_through_the_floor_of_a_building_that_they_jump_into() {
    const HIGH: f32 = 20.0;
    fn floor_last(a: Ask, _: usize) -> (f32, bool) {
        (if matches!(a, Ask::Page { page: 1, .. }) { 3.0 } else { 0.02 }, true)
    }
    let mut floor = ground(-9.0, 9.0);
    floor.iter_mut().flatten().for_each(|p| p.y = HIGH);
    let shapes = [ground(-90.0, 90.0), floor];
    let there = Vec3::Y * (HIGH + 1.7);
    // The way of walking or flying, and how low the eyes may come.
    for (way, least) in [(Way::Walking, HIGH + 1.65), (Way::Solid, HIGH + 0.4)] {
        let mut g = Game::new(&shapes, Vec3::new(-60.0, 1.7, 0.0), floor_last);
        g.press(way);
        g.go(Vec3::ZERO, 1.0);
        g.at = WorldPos::new([0, 0], there);
        assert_eq!(g.feet.put_at(g.at), way == Way::Walking);
        let (began, mut low) = (g.now, f32::INFINITY);
        let wants = if way == Way::Walking { Vec3::X } else { Vec3::new(0.3, -5.0, 0.0) };
        for i in 0..(5.0 / g.dt) as u32 {
            g.frame(wants, way == Way::Walking && i % 60 == 0);
            low = low.min(g.at.pos.y);
        }
        assert!(low > least, "{way:?}: down to {low}, {:?}", g.at);
        let came = g.asked.contains(&Ask::Page { zone: ZONE, page: 1 }) && g.now - began > 3.5;
        assert!(came && !g.feet.waits(), "{way:?}: the floor must have come in the meantime");
    }
}

#[test]
fn noclip_goes_off_only_once_the_shapes_are_here() {
    let mut g = Game::new(&zone(), Vec3::Y * 0.9, after_three_seconds);
    g.press(Way::Solid);
    g.go(Vec3::X * 5.0, 2.9);
    // It flies on meanwhile, and is told why.
    assert!(g.feet.way == Way::Noclip && g.feet.waits());
    assert!((g.at.pos.x - 14.5).abs() < 0.1);
    g.go(Vec3::X * 5.0, 5.0);
    assert!(g.feet.way == Way::Solid && !g.feet.waits());
    assert!((19.0..=19.51).contains(&g.at.pos.x), "{:?}", g.at);
}

#[test]
fn a_second_press_calls_it_off() {
    let mut g = Game::new(&zone(), Vec3::Y * 5.0, after_three_seconds);
    g.press(Way::Solid);
    g.go(Vec3::ZERO, 0.4);
    assert!(g.feet.waits());
    g.press(Way::Noclip);
    for _ in 0..360 {
        g.frame(Vec3::ZERO, false);
        assert!(g.feet.way == Way::Noclip && !g.feet.waits());
    }
    g.press(Way::Solid);
    g.go(Vec3::ZERO, 2.0);
    for _ in 0..360 {
        g.frame(Vec3::ZERO, false);
        assert!(g.feet.way == Way::Solid && !g.feet.waits());
    }
}

#[test]
fn nobody_flies_through_a_wall_that_comes_late() {
    let late = |a: Ask, _: usize| match a {
        Ask::Page { page: WALL, .. } => (8.0, true),
        _ => (0.02, true),
    };
    for rate in [60.0, 120.0] {
        let mut g = Game::new(&zone(), Vec3::Y * 5.0, late);
        g.dt = 1.0 / rate;
        g.press(Way::Solid);
        g.go(Vec3::X * 20.0, 7.0);
        assert!(g.at.pos.x < 19.51, "{rate}: {:?}", g.at);
        assert!(g.feet.waits());
        // Nothing keeps it there with noclip on.
        g.press(Way::Noclip);
        g.go(Vec3::X * 20.0, 1.0);
        assert!(g.at.pos.x > 25.0 && !g.feet.waits(), "{rate}: {:?}", g.at);
    }
}

#[test]
fn what_was_given_up_is_asked_for_again() {
    let second = |a: Ask, times: usize| match a {
        Ask::Page { page: FAR, .. } => (0.02, times > 0),
        _ => (0.02, true),
    };
    let mut g = Game::new(&zone(), Vec3::Y * 1.7, second);
    g.press(Way::Walking);
    let [low, _] = g.go(Vec3::X, 12.0);
    assert!(low > 1.6 && g.at.pos.x > 18.0, "{low} {:?}", g.at);
    assert_eq!(g.feet.counts()[1], 0);
    // The tables too.
    let second = |a: Ask, times: usize| (0.02, a != Ask::Tables { zone: ZONE } || times > 0);
    let mut g = Game::new(&zone(), Vec3::Y * 1.7, second);
    g.press(Way::Walking);
    g.go(Vec3::ZERO, 12.0);
    assert!(g.feet.stands());
}

#[test]
fn stops_at_ground_that_cannot_be_had_and_may_turn_back() {
    let mut g = Game::new(&zone(), Vec3::Y * 1.7, never_far);
    g.press(Way::Walking);
    let [low, _] = g.go(Vec3::X, 20.0);
    assert!(low > 1.6 && g.at.pos.x < 10.0, "{low} {:?}", g.at);
    assert!(g.feet.waits() && g.feet.lacks());
    g.go(-Vec3::X, 2.0);
    assert!(g.at.pos.x < 2.0 && !g.feet.waits() && !g.feet.lacks(), "{:?}", g.at);
}

#[test]
fn a_jump_over_ground_that_cannot_be_had_ends_where_it_began() {
    let mut g = Game::new(&zone(), Vec3::new(5.0, 1.7, 0.0), never_far);
    g.press(Way::Walking);
    g.go(Vec3::ZERO, 1.0);
    let mut low = f32::INFINITY;
    for i in 0..1200 {
        g.frame(Vec3::X, i % 60 == 0);
        low = low.min(g.at.pos.y);
    }
    assert!(low > 1.6 && g.at.pos.x < 12.0, "{low} {:?}", g.at);
    assert!(g.feet.waits());
}

#[test]
fn without_any_ground_nobody_falls_again_and_again() {
    let far_off = vec![ground(80.0, 90.0)];
    let mut g = Game::new(&far_off, Vec3::Y * 1.7, |_, _| (0.02, true));
    g.press(Way::Walking);
    while !g.feet.waits() {
        g.frame(Vec3::ZERO, false);
    }
    g.go(Vec3::ZERO, 0.6);
    assert!(!g.feet.hangs(), "too soon");
    g.go(Vec3::ZERO, 20.0);
    assert_eq!(g.feet.counts()[1], 1);
    assert!(g.feet.waits() && (g.at.pos.y - 1.7).abs() < 0.01);
    // Nothing is on its way, and they read that.
    assert!(!g.feet.lacks() && g.feet.hangs());
    assert_eq!(no_ground(false), "There is no ground here. F flies on.");
    assert_eq!(no_ground(true), "There is no ground here. FLY flies on.");
}

#[test]
fn only_who_waits_for_ground_that_is_on_its_way_reads_so() {
    // Off the end of an island, again and again: all of it is here.
    let mut g = Game::new(&[ground(-90.0, 10.0)], Vec3::new(8.0, 1.7, 0.0), |_, _| (0.02, true));
    g.press(Way::Walking);
    let mut lost = false;
    for _ in 0..3600 {
        g.frame(Vec3::X, false);
        lost |= g.feet.waits();
        assert!(!g.feet.lacks() && !g.feet.hangs(), "{} {:?}", g.now, g.at);
    }
    assert!(lost && g.feet.counts()[1] > 1, "{:?}", g.feet.counts());
    // Ground that comes after 1.5 s, twice: they are held at once, and read of it after a second.
    let mut g = Game::new(&zone(), Vec3::Y * 3.0, after_three_seconds);
    g.press(Way::Walking);
    let y = g.go(Vec3::ZERO, 0.9);
    assert!(g.feet.waits() && !g.feet.lacks() && y == [3.0; 2], "{y:?}");
    g.go(Vec3::ZERO, 0.3);
    assert!(g.feet.lacks() && !g.feet.hangs());
    g.go(Vec3::ZERO, 4.0);
    assert!(g.feet.stands() && !g.feet.lacks());
}

#[test]
fn what_somebody_waits_for_comes_first_and_not_one_by_one() {
    // The ground is in many small pieces.
    let strips: Vec<_> = (-20..20)
        .map(|i| ground(i as f32, i as f32 + 1.0))
        .collect();
    let mut g = Game::new(&strips, Vec3::Y * 1.7, |_, _| (0.5, true));
    g.press(Way::Walking);
    let mut stood = 0.0;
    while !g.feet.stands() && stood < 20.0 {
        g.frame(Vec3::ZERO, false);
        stood += g.dt;
    }
    // The tables, and then what is under it all at once.
    assert!(g.most == 16 && stood < 1.5, "{} {stood}", g.most);
}

#[test]
fn the_board_stops_where_the_world_ends() {
    // This zone has no other beside it, and its ground goes right up to the border.
    let mut g = Game::new(
        &[ground(200.0, 290.0)],
        Vec3::new(230.0, 1.7, 0.0),
        |_, _| (0.02, true),
    );
    g.press(Way::Walking);
    g.feet.mount(Some(&touch::BOARD));
    g.go(Vec3::ZERO, 1.0);
    assert!(g.feet.riding().is_some());
    let mut far = 0.0_f32;
    for _ in 0..600 {
        g.frame(Vec3::X, false);
        far = far.max(g.at.pos.x);
        assert!(g.at.cell == [0, 0] && g.feet.riding().is_some());
    }
    assert!((280.0..281.0).contains(&far), "{far}");
    // And it rides away again.
    g.go(-Vec3::X, 4.0);
    assert!(g.at.pos.x < 260.0, "{:?}", g.at);
}

#[test]
fn whoever_calls_a_horse_that_waits_beside_them_is_on_that_one() {
    let answers: Answers = |_, _| (0.02, true);
    // On open ground, far from it by now, with a wall between, and with its legs in a rock that one sees over.
    let (open, low) = (zone(), [ground(-90.0, 90.0), wall_at(7.9, 1.0)]);
    let ways = [
        (&open[..], 0.0, 8.0, true),
        (&open[..], 0.0, 30.0, false),
        (&open[..], 16.0, 24.0, false),
        (&low[..], 0.0, 8.0, false),
    ];
    for (shapes, from, to, takes) in ways {
        let mut g = Game::new(shapes, Vec3::new(from, 1.7, 0.0), answers);
        g.press(Way::Walking);
        g.go(Vec3::ZERO, 0.5);
        let stands = WorldPos::new([0, 0], Vec3::new(to, 0.0, 3.0));
        g.feet.gets_on_at(Some((stands, 2.0)));
        g.feet.mount(Some(&touch::HORSE));
        g.frame(Vec3::ZERO, false);
        assert_eq!(g.feet.took(), takes, "{from} to {to}");
        g.go(Vec3::ZERO, 0.5);
        let x = if takes { to } else { from };
        assert!((g.at.pos.x - x).abs() < 0.3, "{:?} for {x}", g.at);
        assert!(g.feet.is_on_horse() && !g.feet.took());
        if takes {
            let yaw = g.feet.riding().unwrap().yaw;
            assert!((yaw - 2.0).abs() < 0.05, "{yaw}");
        }
        // It waits there for nobody who calls one the next time.
        g.feet.mount(None);
        g.go(Vec3::ZERO, 0.5);
        g.feet.mount(Some(&touch::HORSE));
        g.frame(Vec3::ZERO, false);
        assert!(!g.feet.took());
    }
}

#[test]
fn whoever_comes_on_the_board_is_on_it_while_the_ground_is_still_on_its_way() {
    let mut g = Game::new(&[ground(-20.0, 40.0)], Vec3::Y * 1.7, |_, _| (0.4, true));
    g.press(Way::Walking);
    g.feet.mount(Some(&touch::BOARD));
    for i in 0..256 {
        g.frame(Vec3::ZERO, false);
        assert!(g.feet.riding().is_some(), "on foot in frame {i}");
    }
    assert!(g.feet.mounted().is_some() && g.feet.stands());
    // And off it they are on foot.
    g.feet.mount(None);
    g.go(Vec3::ZERO, 0.5);
    assert!(g.feet.riding().is_none() && g.feet.stands());
}

#[test]
fn whoever_presses_f_in_the_air_falls_at_once_and_as_fast_as_things_fall() {
    // The ground comes late, piece by piece, or is here; and they stood, flew up or flew on.
    let strips: Vec<_> = (-40..40)
        .map(|i| ground(i as f32, i as f32 + 1.0))
        .collect();
    let answers: [Answers; 2] = [|_, _| (0.0, true), |_, _| (0.15, true)];
    for (answers, late) in answers.into_iter().zip([0.05, 0.45]) {
        for speed in [Vec3::ZERO, Vec3::Y * 60.0, Vec3::X * 10.0] {
            let mut g = Game::new(&strips, Vec3::Y * 21.7, answers);
            g.feet.set(Way::Walking, g.at, speed);
            let mut fell = 0.0;
            while !g.feet.stands() && fell < 9.0 {
                g.frame(Vec3::ZERO, false);
                assert!(g.at.pos.y < 21.71, "{speed}: rises to {}", g.at.pos.y);
                fell += g.dt;
            }
            // 20 m at 22 m/s2 take 1.35 s.
            assert!(
                fell > 1.3 && fell < 1.37 + late,
                "{speed}, {late}: {fell} s"
            );
        }
    }
}

#[test]
fn a_fall_that_waited_for_the_ground_goes_on_as_fast_as_it_was() {
    let late = |a: Ask, _: usize| match a {
        Ask::Page { .. } => (3.0, true),
        _ => (0.0, true),
    };
    let mut g = Game::new(&zone(), Vec3::Y * 41.7, late);
    g.press(Way::Walking);
    let [low, _] = g.go(Vec3::ZERO, 2.9);
    assert!(low > 4.0 && g.feet.waits(), "{low}");
    let mut fell = 0.0;
    while !g.feet.stands() && fell < 9.0 {
        g.frame(Vec3::ZERO, false);
        fell += g.dt;
    }
    assert!(fell < 0.4, "{fell} s for the last {low} m");
}

#[test]
fn who_flies_low_falls_at_once_and_who_flies_high_fetches_nothing() {
    let late: Answers = |_, _| (0.3, true);
    let fly = |g: &mut Game, height: f32, speed: Vec3| {
        for _ in 0..600 {
            g.now += g.dt;
            let now = g.now;
            let (come, stay): (Vec<_>, Vec<_>) = std::mem::take(&mut g.under_way)
                .into_iter()
                .partition(|a| a.0 <= now);
            g.under_way = stay;
            for (_, ticket, _) in come {
                g.answer(ticket, true);
            }
            let mut new = vec![];
            g.feet
                .look_below(&HOME, g.at, speed, height, true, &mut |a, _| new.push(a));
            for a in new {
                g.asked.push(a);
                g.under_way.push((now + 0.3, ticket(a), true));
            }
            g.most = g.most.max(g.under_way.len());
        }
    };
    let mut g = Game::new(&zone(), Vec3::Y * 21.7, late);
    fly(&mut g, 400.0, Vec3::ZERO);
    fly(&mut g, 20.0, Vec3::X * 100.0);
    assert!(g.asked.is_empty() && g.feet.stats().pages == 0);
    fly(&mut g, 20.0, Vec3::X * 20.0);
    // No more than two at a time.
    assert!(g.most <= 2 && g.feet.stats().pages > 0, "{}", g.most);
    g.press(Way::Walking);
    let mut fell = 0.0;
    while !g.feet.stands() && fell < 9.0 {
        g.frame(Vec3::ZERO, false);
        fell += g.dt;
    }
    assert!(fell < 1.4 && g.feet.counts()[0] == 0, "{fell}");
}

#[test]
fn who_runs_isnt_faster_than_the_ground_while_the_picture_still_loads() {
    // Stripes of 1.5 m, and each answer takes as long as one from a server far away, on a line with much else on it.
    let stripes: Vec<_> = (0..40).map(|i| i as f32 * 1.5 - 10.0).collect();
    let stripes: Vec<_> = stripes.iter().map(|x| ground(*x, x + 1.5)).collect();
    let mut g = Game::new(&stripes, Vec3::Y * 1.7, |_, _| (0.7, true));
    g.press(Way::Walking);
    g.go(Vec3::ZERO, 2.2);
    let held = g.feet.counts()[0];
    g.go(Vec3::X * 10.0, 5.0);
    assert!(g.at.pos.x > 20.0, "{}", g.at.pos.x);
    assert_eq!(g.feet.counts()[0], held);
}

/// Goes on as `Game::go` does, with a clock, by which decks go.
fn sail(g: &mut Game, way: Vec3, jump: bool, seconds: f32) {
    for i in 0..(seconds / g.dt).round() as u32 {
        g.feet.set_time(f64::from(g.now));
        g.frame(way, jump && i == 0);
    }
}

#[test]
fn a_ship_stays_where_one_leaves_it_until_one_is_back_at_its_helm_or_calls_another() {
    let mut g = Game::new(&zone(), Vec3::Y * 1.7, |_, _| (0.0, true));
    g.press(Way::Walking);
    sail(&mut g, Vec3::ZERO, false, 0.5);
    let ship = Some(&touch::SHIP);
    g.feet.mount(ship);
    sail(&mut g, -Vec3::X, false, 1.0);
    assert!(g.feet.is_on_horse() && g.feet.left_ship().is_none());
    // They let go of the helm on the way, and stand on the deck.
    g.feet.mount(None);
    sail(&mut g, Vec3::ZERO, false, 4.0);
    let (_, there, _, velocity) = g.feet.left_ship().expect("a ship");
    assert!(!g.feet.is_on_horse() && velocity.length() < 0.01);
    let (on, ..) = g.feet.deck().expect("a deck");
    assert!(on.is_ship() && on.number() == usize::from(super::OWN_SHIP));
    assert!(g.feet.stands() && g.at.pos.distance(there.pos) < 2.5);
    // Back at the helm it is the same ship.
    g.feet.mount(ship);
    sail(&mut g, Vec3::ZERO, false, 0.2);
    assert!(g.feet.is_on_horse() && g.feet.left_ship().is_none());
    let deck = g.feet.own_deck([0, 0]).expect("a ship");
    assert!(deck.pos.distance(there.pos) < 0.1, "{}", deck.pos);
    // Off it, over the side, and away.
    g.feet.mount(None);
    sail(&mut g, Vec3::ZERO, false, 0.5);
    for _ in 0..3 {
        sail(&mut g, Vec3::Z, true, 0.4);
    }
    sail(&mut g, Vec3::Z, false, 3.0);
    assert!(g.feet.deck().is_none() && g.feet.stands());
    assert!(g.at.pos.y < 1.75 && g.at.pos.z > 8.0, "{}", g.at.pos);
    let (_, stays, ..) = g.feet.left_ship().expect("a ship");
    assert!(stays.pos.distance(there.pos) < 0.1);
    // From there one calls it, and there is only one.
    g.feet.mount(ship);
    sail(&mut g, Vec3::ZERO, false, 0.3);
    assert!(g.feet.is_on_horse() && g.feet.left_ship().is_none());
    let deck = g.feet.own_deck([0, 0]).expect("a ship");
    assert!(deck.pos.distance(g.at.pos) < 6.0 && deck.pos.distance(there.pos) > 6.0);
}

#[test]
fn on_foot_nobody_leaves_the_world() {
    // This zone has no other beside it, and its ground goes on beyond the border: only the border can stop them.
    let ways = [
        Vec3::X,
        Vec3::NEG_X,
        Vec3::Z,
        Vec3::NEG_Z,
        Vec3::new(1.0, 0.0, 1.0),
    ];
    for (way, jump) in ways.into_iter().flat_map(|w| [(w, false), (w, true)]) {
        let (from, to) = (
            way * 220.0 - Vec3::ONE * 70.0,
            way * 220.0 + Vec3::ONE * 70.0,
        );
        let p = |x, z| Vec3::new(x, 0.0, z);
        let [a, b, c, d] = [
            p(from.x, from.z),
            p(from.x, to.z),
            p(to.x, to.z),
            p(to.x, from.z),
        ];
        let shapes = [vec![[a, b, c], [a, c, d]]];
        let mut g = Game::new(&shapes, way * 260.0 + Vec3::Y * 1.7, |_, _| (0.02, true));
        g.press(Way::Walking);
        g.go(Vec3::ZERO, 1.0);
        assert!(g.feet.stands() && !g.feet.at_end());
        let mut far = 0.0_f32;
        for i in 0..1800 {
            g.frame(way, jump && i % 60 == 0);
            far = far.max(g.at.pos.x.abs()).max(g.at.pos.z.abs());
            assert_eq!(g.at.cell, [0, 0], "{way} {jump}");
        }
        assert!((280.0..281.0).contains(&far), "{way} {jump}: {far}");
        assert!(g.feet.at_end());
        // And back.
        g.go(-way, 3.0);
        let far = g.at.pos.x.abs().max(g.at.pos.z.abs());
        assert!(!g.feet.at_end() && far < 276.0, "{way} {jump}: {far}");
    }
}

#[test]
fn whoever_has_no_room_to_get_off_stays_up_until_there_is_some() {
    // Walls on all four sides, 70 and 80 cm apart.
    let p = |x, y, z| Vec3::new(x, y, z);
    let slab = |a: Vec3, b: Vec3| {
        let (c, d) = (b + Vec3::Y * 9.0, a + Vec3::Y * 9.0);
        [[a, b, c], [a, c, d]]
    };
    let walls = [
        slab(p(-0.35, 0.0, 9.0), p(-0.35, 0.0, -9.0)),
        slab(p(0.35, 0.0, -9.0), p(0.35, 0.0, 9.0)),
        slab(p(-9.0, 0.0, -0.4), p(9.0, 0.0, -0.4)),
        slab(p(9.0, 0.0, 0.4), p(-9.0, 0.0, 0.4)),
    ]
    .concat();
    let shut = [ground(-99.0, 99.0), walls].concat();
    let mut g = Game::new(&[shut], Vec3::Y * 1.7, |_, _| (0.0, true));
    g.press(Way::Walking);
    sail(&mut g, Vec3::ZERO, false, 0.5);
    let elk = Some(&touch::ELK);
    g.feet.mount(elk);
    sail(&mut g, Vec3::ZERO, false, 0.5);
    assert!(g.feet.is_on_horse() && g.feet.leaves().is_none());
    g.feet.mount(None);
    sail(&mut g, Vec3::ZERO, false, 1.0 / 120.0);
    assert!(g.feet.is_on_horse());
    assert_eq!(g.feet.leaves(), Some((Leaves::NoRoom, &touch::ELK)));
    // It is said once.
    sail(&mut g, Vec3::ZERO, false, 1.0 / 120.0);
    assert!(g.feet.is_on_horse() && g.feet.leaves().is_none());

    let mut g = Game::new(&zone(), Vec3::Y * 1.7, |_, _| (0.0, true));
    g.press(Way::Walking);
    g.feet.mount(elk);
    sail(&mut g, Vec3::ZERO, false, 0.5);
    let up = g.at.pos;
    g.feet.mount(None);
    sail(&mut g, Vec3::ZERO, false, 0.3);
    assert!(!g.feet.is_on_horse() && g.feet.leaves().is_none());
    assert!((0.6..1.5).contains(&(g.at.pos - up).with_y(0.0).length()));
}

/// On an elk with posts to the left and right of it and behind, so that only the place before it is left.
fn hemmed_in() -> Game {
    let post = |x: f32, z: f32| {
        let p = move |a: f32, b: f32, y: f32| Vec3::new(x + a * 0.25, y, z + b * 0.25);
        let corners = [(-1.0, -1.0), (-1.0, 1.0), (1.0, 1.0), (1.0, -1.0)];
        (0..4).flat_map(move |i| {
            let ((a, b), (c, d)) = (corners[i], corners[(i + 1) % 4]);
            let [e, f] = [p(a, b, 0.0), p(c, d, 0.0)];
            let [g, h] = [p(c, d, 4.0), p(a, b, 4.0)];
            [[e, f, g], [e, g, h]]
        })
    };
    let posts = [(1.15, 0.0), (-1.15, 0.0), (0.0, -1.6)];
    let posts = posts.into_iter().flat_map(|(x, z)| post(x, z)).collect();
    let shapes = [ground(-99.0, 99.0), posts].concat();
    let mut g = Game::new(&[shapes], Vec3::Y * 1.7, |_, _| (0.0, true));
    g.press(Way::Walking);
    sail(&mut g, Vec3::ZERO, false, 0.5);
    g.feet.mount(Some(&touch::ELK));
    sail(&mut g, Vec3::ZERO, false, 0.5);
    assert!(g.feet.is_on_horse());
    g
}

#[test]
fn a_long_search_for_room_takes_many_pictures_and_ends_at_the_same_place() {
    let step = |g: &mut Game| sail(g, Vec3::ZERO, false, 1.0 / 120.0);
    let mut at_once = hemmed_in();
    at_once.feet.mount(None);
    step(&mut at_once);
    assert_eq!(at_once.feet.leaves(), Some((Leaves::Off, &touch::ELK)));

    // Only one step of the search in each picture.
    let mut g = hemmed_in();
    g.ticks = 9.0;
    let up = g.at.pos;
    g.feet.mount(None);
    step(&mut g);
    let mut pictures = 1;
    while g.feet.leaves() == Some((Leaves::Looks, &touch::ELK)) {
        assert!(g.feet.is_on_horse());
        assert!(g.at.pos.distance(up) < 1e-3, "{} {up}", g.at.pos);
        // Whether the page still says that they want to get off, or already that they ride, or something else.
        g.feet
            .mount([None, Some(&touch::ELK), Some(&touch::BOARD)][pictures % 3]);
        step(&mut g);
        pictures += 1;
    }
    assert!(pictures > 5, "{pictures}");
    assert_eq!(g.feet.leaves(), Some((Leaves::Off, &touch::ELK)));
    g.feet.mount(None);
    step(&mut g);
    step(&mut at_once);
    assert!(!g.feet.is_on_horse() && g.feet.leaves().is_none());
    assert!(
        g.at.pos.distance(at_once.at.pos) < 2e-2,
        "{} {}",
        g.at.pos,
        at_once.at.pos
    );
    assert!(g.at.pos.distance(up) > 0.5);
}

#[test]
fn whoever_rides_on_while_they_look_for_room_stays_up() {
    let mut g = hemmed_in();
    (g.ticks, g.dt) = (9.0, 1.0 / 20.0);
    g.feet.mount(None);
    let (up, elk) = (g.at.pos, Some(&touch::ELK));
    let mut last = None;
    // Between the posts, and then on.
    for _ in 0..60 {
        sail(
            &mut g,
            Vec3::new(1.0, 0.0, 1.0).normalize(),
            false,
            1.0 / 20.0,
        );
        assert!(g.feet.is_on_horse());
        last = g.feet.leaves();
        g.feet.mount(elk);
        if last != Some((Leaves::Looks, &touch::ELK)) {
            break;
        }
    }
    assert_eq!(last, Some((Leaves::RodeOn, &touch::ELK)));
    assert!((1.0..2.0).contains(&(g.at.pos - up).with_y(0.0).length()));
    // And that was that.
    sail(&mut g, Vec3::ZERO, false, 0.5);
    assert!(g.feet.is_on_horse() && g.feet.leaves().is_none());
}

#[test]
fn who_waits_for_the_ground_reads_why_while_the_server_refuses() {
    for way in [Way::Noclip, Way::Solid, Way::Walking] {
        for glass in [false, true] {
            let [loads, refused] = [false, true].map(|r| waits_for(way as u32, r, glass));
            assert!(!loads.contains("slow down"), "{loads}");
            assert!(refused.starts_with("The server has asked us to slow down"));
            // The way out of it stays the same, and on a phone it's a button and no key.
            let end = |s: &str| s.rsplit(". ").next().unwrap().to_string();
            assert_eq!(end(loads), end(refused));
            let named = ["N flies", "F flies", "Noclip in the menu flies", "FLY flies"].map(|w| end(loads).starts_with(w));
            assert_eq!(named, [1, 2, 3, 4].map(|n| way as u32 != 0 && n == way as u32 + 2 * u32::from(glass)));
        }
    }
}

/// 24 m of water over the ground of `zone`, from x = -40 to 4.
fn sea() -> touch::Water {
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -20..=20 {
        text += &format!("row -20 {z} 0 24*23\n");
    }
    touch::Water::read(&text).expect("water")
}
fn at_sea(eyes: Vec3) -> Game {
    let mut g = Game::new(&zone(), eyes, |_, _| (0.0, true));
    g.feet.look(&HOME, g.at);
    g.feet.put_water(ZONE, sea());
    g
}

#[test]
fn nobody_falls_before_it_is_known_where_water_is() {
    let from = Vec3::new(-10.0, 12.0, 0.0);
    let mut g = Game::new(&zone(), from, |_, _| (0.0, true));
    g.feet.knows_water(false);
    g.press(Way::Walking);
    for _ in 0..200 {
        g.feet.knows_water(false);
        g.frame(Vec3::ZERO, false);
        assert_eq!(g.at.pos, from);
    }
    g.feet.put_water(ZONE, sea());
    g.feet.knows_water(true);
    let [low, high] = g.go(Vec3::ZERO, 10.0);
    assert!(low > 11.7 && high < 12.3, "{low} {high}");
    assert!(g.feet.dives());
    // If it never comes they go on without it.
    let mut g = Game::new(&zone(), from, |_, _| (0.0, true));
    g.press(Way::Walking);
    for _ in 0..1200 {
        g.feet.knows_water(false);
        g.frame(Vec3::ZERO, false);
    }
    assert!(g.feet.stands(), "{:?}", g.at);
}

#[test]
fn it_knows_where_somebody_is_for_what_they_may_ride() {
    for (at, spot) in [
        (Vec3::new(-10.0, 12.0, 0.0), Spot::Under),
        (Vec3::new(-10.0, 24.3, 0.0), Spot::Water),
        (Vec3::new(-10.0, 27.0, 0.0), Spot::Water),
        (Vec3::new(-10.0, 60.0, 0.0), Spot::Air),
        (Vec3::new(9.0, 5.0, 60.0), Spot::Land),
        (Vec3::new(9.0, 40.0, 60.0), Spot::Air),
    ] {
        let mut g = at_sea(at);
        // Nobody knows yet what is under them, but where water is they are in it.
        assert_eq!(g.feet.spot(g.at).is_none(), !(20.0..30.0).contains(&at.y) && spot != Spot::Under);
        g.press(Way::Walking);
        while g.feet.waits() || g.now < 0.05 {
            g.frame(Vec3::ZERO, false);
        }
        assert_eq!(g.feet.spot(WorldPos::new([0, 0], at)), Some(spot), "{at}");
    }
    // On a hill one is on land, however high that is.
    let mut g = at_sea(Vec3::new(9.0, 1.7, 60.0));
    g.press(Way::Walking);
    g.go(Vec3::ZERO, 1.0);
    assert!(g.feet.stands() && g.feet.spot(g.at) == Some(Spot::Land));
}

#[test]
fn under_water_the_board_does_not_come_and_the_manta_does() {
    let mut g = at_sea(Vec3::new(-10.0, 12.0, 0.0));
    g.press(Way::Walking);
    g.go(Vec3::ZERO, 1.0);
    g.feet.mount(Some(&touch::BOARD));
    let [low, high] = g.go(Vec3::ZERO, 2.0);
    assert!(g.feet.strands() && g.feet.mounted().is_none());
    assert!(low > 11.7 && high < 12.3, "{low} {high}");
    g.feet.mount(Some(&touch::MANTA));
    let [low, high] = g.go(Vec3::ZERO, 10.0);
    assert!(!g.feet.strands() && g.feet.mounted() == Some(&touch::MANTA));
    assert!(g.feet.dives() && low > 11.0 && high < 14.0, "{low} {high}");
    // She leaves nothing behind, and who gets off swims where they are.
    g.feet.mount(None);
    let [low, high] = g.go(Vec3::ZERO, 10.0);
    assert!(g.feet.left_ship().is_none() && g.feet.mounted().is_none() && g.feet.dives());
    assert!(high - low < 0.6, "{low} {high}");
}

#[test]
fn a_wind_that_carries_a_board_up_into_a_sea_leaves_a_swimmer_there() {
    // Dry below, and water from 10 to 24 m, with a wind up into it.
    let eyes = Vec3::new(-10.0, 1.7, 0.0);
    let mut g = Game::new(&zone(), eyes, |_, _| (0.0, true));
    g.feet.look(&HOME, g.at);
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -20..=20 {
        text += &format!("row -20 {z} 10 24*23\n");
    }
    g.feet.put_water(ZONE, touch::Water::read(&text).expect("water"));
    let wind = "winds 1\nlift riser -10 0 0 20 2.5 22\n";
    g.feet.put_winds(ZONE, touch::Winds::read(wind).expect("a wind"));
    g.press(Way::Walking);
    let mut on = Some(&touch::BOARD);
    let mut rode = false;
    for _ in 0..(6.0 / g.dt) as u32 {
        // As the page does it.
        on = on.filter(|_| !g.feet.strands());
        g.feet.mount(on);
        g.frame(Vec3::ZERO, false);
        rode |= g.feet.mounted() == Some(&touch::BOARD) && g.at.pos.y > 5.0;
    }
    assert!(rode && on.is_none() && g.feet.mounted().is_none());
    assert!(g.at.pos.y > 11.0 && !g.feet.stands(), "{:?}", g.at);
}

#[test]
fn a_wind_that_carries_a_board_right_through_a_sea_keeps_its_rider_on() {
    // Dry below, water from 10 to 24 m, and a wind through it that ends high over it.
    let mut g = Game::new(&zone(), Vec3::new(-10.0, 1.7, 0.0), |_, _| (0.0, true));
    g.feet.look(&HOME, g.at);
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -20..=20 {
        text += &format!("row -20 {z} 10 24*23\n");
    }
    g.feet.put_water(ZONE, touch::Water::read(&text).expect("water"));
    let wind = "winds 1\nlift riser -10 0 0 50 2.5 22\n";
    g.feet.put_winds(ZONE, touch::Winds::read(wind).expect("a wind"));
    g.press(Way::Walking);
    let mut wet = 0.0;
    for _ in 0..(8.0 / g.dt) as u32 {
        assert!(!g.feet.strands(), "it lets its rider off at {:?}", g.at);
        g.feet.mount(Some(&touch::BOARD));
        g.frame(Vec3::ZERO, false);
        wet += if (11.5..21.0).contains(&g.at.pos.y) { g.dt } else { 0.0 };
        if g.at.pos.y > 40.0 {
            break;
        }
    }
    assert!(g.at.pos.y > 40.0 && g.feet.mounted() == Some(&touch::BOARD), "{:?}", g.at);
    assert!(wet > DIPS, "only {wet} s under water");
}

#[test]
fn a_board_under_water_without_a_wind_lets_its_rider_off_after_a_quarter_of_a_second() {
    let mut g = Game::new(&zone(), Vec3::new(-10.0, 1.7, 0.0), |_, _| (0.0, true));
    g.feet.look(&HOME, g.at);
    g.press(Way::Walking);
    g.feet.mount(Some(&touch::BOARD));
    g.go(Vec3::ZERO, 2.0);
    assert!(g.feet.mounted() == Some(&touch::BOARD) && !g.feet.strands());
    // The sea comes over them.
    g.feet.put_water(ZONE, sea());
    let mut secs = 0.0;
    while !g.feet.strands() && secs < 2.0 {
        g.feet.mount(Some(&touch::BOARD));
        g.frame(Vec3::ZERO, false);
        secs += g.dt;
    }
    assert!((DIPS..DIPS + 0.1).contains(&secs), "after {secs} s");
}

#[test]
fn the_manta_leaves_her_rider_in_the_shallows() {
    // 24 m deep, and from x = -4 on only 3 m.
    let mut g = at_sea(Vec3::new(-10.0, 12.0, 0.0));
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -20..=20 {
        text += &format!("row -20 {z} 0 24*18\nrow -2 {z} 21 24*5\n");
    }
    g.feet.put_water(ZONE, touch::Water::read(&text).expect("water"));
    g.press(Way::Walking);
    let mut on = Some(&touch::MANTA);
    let mut rode = false;
    for _ in 0..(8.0 / g.dt) as u32 {
        on = on.filter(|_| !g.feet.strands());
        g.feet.mount(on);
        g.frame(if rode { Vec3::X } else { Vec3::ZERO }, false);
        rode |= g.feet.mounted() == Some(&touch::MANTA);
    }
    assert!(rode && on.is_none() && g.feet.mounted().is_none(), "{:?}", g.at);
}
