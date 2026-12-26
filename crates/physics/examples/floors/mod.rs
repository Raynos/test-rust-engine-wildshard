//! The floors of a zone's caves, a metre apart, and from each of them the easiest way on foot to some places.

use crate::zone::Zone;
use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, Near, Touch};
use std::cmp::Reverse;
use std::collections::BinaryHeap;

const HERE: [Near; 1] = [Near {
    zone: 0,
    at: Vec3::ZERO,
}];
/// Places along a side of the zone, and blocks of 10 m, so that few pages come and go.
const N: usize = 499;
const BLOCKS: usize = 50;
const SIDE: f32 = 249.0;
/// Metres that somebody steps at once here, and how far up: on foot for each metre across, and with a jump.
const WIDE: i32 = 2;
const RISE: f32 = 1.0;
const JUMP: f32 = 2.0;
/// As steep as somebody still stands on, by the height of the ground's normal.
const STANDS: f32 = 0.6428;

pub struct Floor {
    pub at: Vec3,
    stands: bool,
    /// One bit for each step that something is in the way of.
    walls: u32,
    /// Ground that somebody is put back from. Nobody who knows the way goes there.
    pub lost: bool,
    /// The floor that comes next on the way, and what the whole way costs, about a metre each.
    pub next: Option<usize>,
    pub cost: f32,
}

pub struct Floors {
    /// The first floor of each place.
    first: Vec<usize>,
    pub all: Vec<Floor>,
}

fn steps() -> Vec<(i32, i32)> {
    let side = || -WIDE..=WIDE;
    side()
        .flat_map(|a| side().map(move |c| (a, c)))
        .filter(|s| *s != (0, 0))
        .collect()
}

fn place(i: usize, y: f32) -> Vec3 {
    Vec3::new((i % N) as f32 - SIDE, y, (i / N) as f32 - SIDE)
}

fn fetch(touch: &mut Touch, file: &Zone, at: Vec3) {
    let solid = file.solid();
    let mut page = Box::new([0u32; SLOT]);
    let (mut asks, mut quiet) = ([Ask::Tables { zone: 0 }; 8], 0);
    while quiet < 2 {
        let n = touch.plan(&HERE, at, Vec3::ZERO, &mut asks);
        quiet = if n == 0 { quiet + 1 } else { 0 };
        for a in &asks[..n] {
            match *a {
                Ask::Tables { zone } => touch.put_tables(zone, file.tables()),
                Ask::Page { zone, page: p } => {
                    solid
                        .unpack(p as usize, &file.pages[p as usize], &mut page)
                        .expect("a page");
                    touch.put_page(zone, p, Some(&page[..]));
                }
            }
        }
    }
}

/// The places of one block, and its middle.
fn block(b: usize) -> (Vec<usize>, Vec3) {
    let (x, z) = (b % BLOCKS * 10, b / BLOCKS * 10);
    let rows = z..(z + 10).min(N);
    let all = rows.flat_map(|z| (x..(x + 10).min(N)).map(move |x| z * N + x));
    (
        all.collect(),
        Vec3::new(x as f32 - 244.0, 0.0, z as f32 - 244.0),
    )
}

impl Floors {
    /// All floors between two heights. Takes a minute or two.
    pub fn of(file: &Zone, top: f32, bottom: f32) -> Floors {
        const SLICE: f32 = 6.0;
        let mut touch = Touch::new();
        let ball = Body::ball(0.25);
        let mut found: Vec<Vec<Floor>> = (0..N * N).map(|_| Vec::new()).collect();
        for b in 0..BLOCKS * BLOCKS {
            let (places, mid) = block(b);
            let mut at: Vec<(usize, f32)> = places.into_iter().map(|i| (i, top)).collect();
            let mut y = top;
            while y > bottom {
                fetch(&mut touch, file, mid.with_y(y));
                fetch(&mut touch, file, mid.with_y(y - SLICE));
                for (i, from) in &mut at {
                    // Each is at least 1.8 m under what is over it.
                    while *from > y - SLICE {
                        let down = Vec3::Y * (y - SLICE - *from);
                        let Some(hit) = touch.sweep(&HERE, &ball, place(*i, *from), down) else {
                            *from = y - SLICE;
                            break;
                        };
                        if hit.normal.y > 0.3 {
                            found[*i].push(Floor {
                                at: place(*i, hit.point.y),
                                stands: hit.normal.y > STANDS,
                                walls: 0,
                                lost: false,
                                next: None,
                                cost: f32::INFINITY,
                            });
                        }
                        *from = hit.point.y - 2.0;
                    }
                }
                y -= SLICE;
            }
        }
        let mut first = vec![0];
        let mut all = Vec::new();
        for f in found {
            all.extend(f);
            first.push(all.len());
        }
        let mut floors = Floors { first, all };
        floors.look_for_walls(file, &mut touch, &ball);
        floors
    }

    fn look_for_walls(&mut self, file: &Zone, touch: &mut Touch, ball: &Body) {
        let steps = steps();
        for b in 0..BLOCKS * BLOCKS {
            let (places, mid) = block(b);
            let mut here: Vec<usize> = places
                .iter()
                .flat_map(|i| self.first[*i]..self.first[i + 1])
                .collect();
            here.sort_by(|a, b| self.all[*a].at.y.total_cmp(&self.all[*b].at.y));
            let mut last = f32::MIN;
            for f in here {
                let at = self.all[f].at;
                if at.y - last > 3.0 {
                    fetch(touch, file, mid.with_y(at.y));
                    last = at.y;
                }
                let from = at + Vec3::Y;
                let free = |p: Vec3, by: Vec3| touch.sweep(&HERE, ball, p, by).is_none();
                let mut walls = 0;
                for (bit, (a, c)) in steps.iter().enumerate() {
                    let there = self.at(at, *a, *c).map(|g| self.all[g].at.y - at.y);
                    let up = there.filter(|up| *up < 2.5).fold(0.0, f32::max);
                    let over = Vec3::new(*a as f32, 0.0, *c as f32);
                    // Straight there, or up first and then over, or over what somebody pulls themselves up on.
                    let by_way_of =
                        |up: f32| free(from, Vec3::Y * up) && free(from + Vec3::Y * up, over);
                    if !(free(from, over + Vec3::Y * up)
                        || up > 0.3 && by_way_of(up)
                        || by_way_of(1.5))
                    {
                        walls |= 1 << bit;
                    }
                }
                self.all[f].walls = walls;
            }
        }
    }

    /// The floors a step away from a place.
    fn at(&self, p: Vec3, a: i32, c: i32) -> std::ops::Range<usize> {
        let one = |v: f32, by: i32| {
            usize::try_from((v + SIDE).round() as i32 + by)
                .ok()
                .filter(|v| *v < N)
        };
        match (one(p.x, a), one(p.z, c)) {
            (Some(x), Some(z)) => self.first[z * N + x]..self.first[z * N + x + 1],
            _ => 0..0,
        }
    }

    /// Whether somebody gets from one floor to another with one step: down always, up by walking or with a jump onto
    /// ground that holds, and off steep ground only down.
    fn goes(&self, from: &Floor, to: &Floor, bit: usize, far: f32) -> bool {
        let up = to.at.y - from.at.y;
        if up < -60.0 || from.walls >> bit & 1 != 0 || to.lost && !from.lost {
            return false;
        }
        match (from.stands, to.stands) {
            (false, _) => up <= RISE * far && far < 1.5,
            (true, true) => up <= JUMP,
            (true, false) => up <= RISE * far && up <= 1.2,
        }
    }

    /// Finds the easiest way from every floor to the nearest of some places. Steep ground and jumps cost more.
    pub fn lead_to(&mut self, places: &[Vec3]) {
        let steps = steps();
        let mut heap = BinaryHeap::new();
        let key = |cost: f32| Reverse((cost * 1000.0) as u64);
        for p in places {
            let round = (-1..=1).flat_map(|a| (-1..=1).map(move |c| (a, c)));
            let near: Vec<usize> = round.flat_map(|(a, c)| self.at(*p, a, c)).collect();
            for f in near {
                if (self.all[f].at.y - p.y).abs() < 3.0 {
                    self.all[f].cost = 0.0;
                    heap.push((key(0.0), f));
                }
            }
        }
        while let Some((cost, g)) = heap.pop() {
            if cost < key(self.all[g].cost) {
                continue;
            }
            for (k, (a, c)) in steps.iter().enumerate() {
                let far = Vec3::new(*a as f32, 0.0, *c as f32).length();
                for f in self.at(self.all[g].at, *a, *c) {
                    let (from, to) = (&self.all[f], &self.all[g]);
                    // (the step back from there)
                    if !self.goes(from, to, steps.len() - 1 - k, far) {
                        continue;
                    }
                    let up = (to.at.y - from.at.y) / far;
                    let mut costs = 1.0 + (up - 0.6).max(0.0) * 6.0;
                    if !to.stands {
                        costs += 1.0;
                    }
                    let jumps =
                        if up > 1.19 { 8.0 } else { 0.0 } + if far > 1.5 { 1.0 } else { 0.0 };
                    let cost = to.cost + far * costs + jumps;
                    if cost < from.cost {
                        (self.all[f].cost, self.all[f].next) = (cost, Some(g));
                        heap.push((key(cost), f));
                    }
                }
            }
        }
    }

    /// The floor under somebody's feet, if a way leads on from it.
    pub fn under(&self, feet: Vec3) -> Option<usize> {
        let near = (-1..=1).flat_map(|a| (-1..=1).map(move |c| (a, c)));
        near.flat_map(|(a, c)| self.at(feet, a, c))
            .filter(|f| self.all[*f].cost < f32::INFINITY && self.all[*f].at.distance(feet) < 3.0)
            .min_by(|a, b| {
                self.all[*a]
                    .at
                    .distance(feet)
                    .total_cmp(&self.all[*b].at.distance(feet))
            })
    }
}
