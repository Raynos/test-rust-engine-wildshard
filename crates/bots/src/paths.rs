//! Ways over the ground of one kind of zone. The ground is felt out a step at a time, with a body like the player's
//! on the same solid shapes, and what was felt once is remembered: all cells of a kind have the same.

use crate::data::{PITCH, World};
use glam::{Vec2, Vec3};
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap};
use touch::{Body, Near, TALL, Touch};

/// Metres between two places next to each other.
const STEP: f32 = 1.0;
/// A little wider than people, so that whoever goes there doesn't scrape along everything.
const BODY: Body = Body::capsule(0.33, TALL).on_foot();
/// Metres that a step may go up, as the walker's own, and down.
pub const UP: f32 = 0.47;
pub const DOWN: f32 = 0.6;
/// Metres above the ground at which it starts to feel.
const OFF: f32 = 0.03;
/// Cosine of the steepest ground that people stand on, and a little less.
const STANDS: f32 = 0.67;
/// A step that is longer, seen from above, is a flight with a wind. And metres that one falls at its end at most.
const FLIES: f32 = 3.0;
const DROPS: f32 = 8.0;
/// Metres of a step that are felt at once.
const PART: f32 = 0.5;
/// Swimmers' feet are so far below the water.
pub const FLOATS: f32 = 1.35;
/// Nobody goes nearer to a cell's end but through a gate.
const END: f32 = PITCH * 0.5 - 1.0;

/// Metres to either side of a gate's middle where one may go through.
const GATE: f32 = 6.0;

const UNKNOWN: u32 = u32::MAX;
const SHUT: u32 = u32::MAX - 1;

const WAYS: [[i32; 2]; 8] = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
];

fn level(v: Vec3) -> f32 {
    v.x.hypot(v.z)
}

/// The body that feels its way, in the metres of one zone.
pub struct Feeler<'a> {
    pub touch: &'a mut Touch,
    pub near: [Near; 1],
    pub world: &'a World,
    /// Metres down that a step may go.
    pub down: f32,
    /// Called now and then, so that whoever looks for ways can let others work.
    pub rest: &'a mut dyn FnMut(),
}

/// Ground, and what moves if it isn't still.
#[derive(Clone, Copy, Debug)]
pub struct Ground {
    pub at: Vec3,
    pub moves: bool,
}

/// Somebody who rides, and how deep their mount wades. None: it goes over water.
#[derive(Clone, Copy)]
struct Rider {
    wades: Option<f32>,
}

impl Feeler<'_> {
    pub fn fetch(&mut self, at: Vec3) {
        let wide = Vec3::new(2.5, 3.0, 2.5);
        self.world
            .fetch(self.touch, &self.near, at + Vec3::Y, Vec3::ZERO, wide);
    }

    fn sweep(&self, body: &Body, from: Vec3, way: Vec3) -> Option<touch::Hit> {
        self.touch.sweep(&self.near, body, from, way)
    }

    /// Where somebody stands or swims who comes down from `at`, at most `down` metres further.
    pub fn ground(&self, at: Vec3, down: f32) -> Option<Ground> {
        let middle = Vec3::Y * (TALL * 0.5);
        let way = Vec3::Y * -(down + OFF);
        let from = at + middle + Vec3::Y * OFF;
        let hit = self.sweep(&BODY, from, way);
        let to = hit.map(|h| from + way * h.part - middle);
        // Of the water over the lower of both places.
        let low = to.unwrap_or(at - Vec3::Y * down);
        if let Some(deep) = self.touch.under_water(&self.near, low + Vec3::Y * 0.1) {
            let floats = low.y + 0.1 + deep - FLOATS;
            if floats > low.y {
                return (floats < at.y + OFF).then_some(Ground {
                    at: low.with_y(floats),
                    moves: false,
                });
            }
        }
        let (hit, to) = hit.zip(to)?;
        if hit.part <= 0.0 && hit.depth > 0.01 {
            return None;
        }
        if hit.normal.y < STANDS {
            // It rests on an edge: then there is something flat right below it.
            let ball = Body::ball(0.08);
            let from = to + Vec3::Y * 0.4;
            let below = self.sweep(&ball, from, Vec3::Y * -0.85)?;
            if below.normal.y < STANDS {
                return None;
            }
        }
        Some(Ground {
            at: to,
            moves: hit.on.is_some(),
        })
    }

    /// Whether nobody rides there: in water deeper than the mount wades, or in a wind.
    fn is_shut(&self, at: Vec3, rider: Option<Rider>) -> bool {
        const OVER: f32 = 0.1;
        let deep = |w| {
            let deep = self.touch.under_water(&self.near, at + Vec3::Y * OVER);
            deep.is_some_and(|d| d + OVER > w)
        };
        rider.is_some_and(|r| r.wades.is_some_and(deep) || self.is_blown(at))
    }

    /// Whether a wind takes who isn't on the ground there.
    fn is_blown(&self, at: Vec3) -> bool {
        let spots = &self.world.kinds[self.near[0].zone as usize].spots;
        spots.streams.iter().any(|s| s.takes(at))
    }
    fn swims(&self, at: Vec3) -> bool {
        let deep = self.touch.under_water(&self.near, at + Vec3::Y * 0.1);
        deep.is_some_and(|d| d > 1.0)
    }

    /// Where a wind puts somebody down who takes this step and stands in its mouth then. It is a way like others, but
    /// there is none back.
    fn flies(&mut self, from: Vec3, to: Vec2) -> Option<Ground> {
        if !self.world.kinds[self.near[0].zone as usize]
            .spots
            .is_by_mouth(from)
        {
            return None;
        }
        let way = Vec3::new(to.x - from.x, 0.0, to.y - from.z).normalize_or_zero();
        let mut here = from;
        let mut lands = None;
        for _ in 0..2 {
            here = self.part(here, way * PART)?.at;
            let spots = &self.world.kinds[self.near[0].zone as usize].spots;
            lands = lands.or(spots.blows(here, way));
        }
        let lands = lands.filter(|_| !self.swims(here))?;
        self.fetch(lands);
        self.fetch(lands - Vec3::Y * 4.0);
        let ground = self.ground(lands + Vec3::Y * 0.3, DROPS);
        self.fetch(from);
        ground.filter(|g| !g.moves && !self.is_shunned(g.at))
    }

    /// One part of a step, half a metre at most: up, on, and down again.
    fn part(&self, from: Vec3, by: Vec3) -> Option<Ground> {
        let middle = from + Vec3::Y * (TALL * 0.5 + OFF);
        let up = self
            .sweep(&BODY, middle, Vec3::Y * UP)
            .map_or(UP, |h| h.part * UP - 0.005);
        if up < 0.0 {
            return None;
        }
        let high = middle + Vec3::Y * up;
        if self.sweep(&BODY, high, by).is_some() {
            return None;
        }
        self.ground(from + by + Vec3::Y * up, up + self.down)
    }

    /// Straight on to a place, whatever its height. Where one comes to, if one does.
    pub fn go(&self, from: Vec3, to: Vec2) -> Option<Ground> {
        self.goes(from, to, None)
    }

    /// The same for somebody who may ride.
    fn goes(&self, from: Vec3, to: Vec2, rider: Option<Rider>) -> Option<Ground> {
        let by = to - Vec2::new(from.x, from.z);
        let count = (by.length() / PART).ceil().max(1.0);
        let by = Vec3::new(by.x, 0.0, by.y) / count;
        let mut here = Ground {
            at: from,
            moves: false,
        };
        for _ in 0..count as u32 {
            here = self.part(here.at, by)?;
            if self.is_shunned(here.at) || self.is_shut(here.at, rider) {
                return None;
            }
            // There it wouldn't get on on foot.
            let spots = &self.world.kinds[self.near[0].zone as usize].spots;
            let blown = !spots.streams.is_empty()
                && (spots.blows(here.at, by.normalize_or_zero()).is_some()
                    || self.is_blown(here.at) && self.swims(here.at));
            if blown {
                return None;
            }
        }
        Some(here)
    }

    fn is_shunned(&self, at: Vec3) -> bool {
        let spots = &self.world.kinds[self.near[0].zone as usize].spots;
        let (out, aside) = (at.x.abs().max(at.z.abs()), at.x.abs().min(at.z.abs()));
        out > END + if aside < GATE { 0.8 } else { 0.0 }
            || spots.shun.iter().any(|(p, round, high)| {
                let by = at - *p;
                (0.0..*high).contains(&by.y) && by.x.hypot(by.z) < *round
            })
    }
}

#[derive(Clone, Copy)]
struct Node {
    at: Vec3,
    to: [u32; 8],
}

/// All that is known of the ground of one kind of zone.
#[derive(Default)]
pub struct Net {
    nodes: Vec<Node>,
    find: HashMap<[i16; 3], u32>,
}

/// Where somebody wants to go.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Goal {
    pub at: Vec3,
    /// So near is there, in metres.
    pub near: f32,
    /// Its height matters.
    pub level: bool,
}
impl Goal {
    pub fn is_met(&self, by: Vec3) -> bool {
        let off = by - self.at;
        off.x.hypot(off.z) <= self.near && (!self.level || off.y.abs() < 1.2)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Found {
    Way(Vec<Vec3>),
    /// It would have to look at too much ground. So near it came.
    Near(Vec<Vec3>),
    /// There is no way, and no more ground than so many places that one gets to.
    Shut(usize),
    /// There is no such place here.
    Nothing,
}

/// How a way should be.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Need {
    /// Room for somebody who rides: a way beside walls costs so much more that it's only taken if there is no other. And
    /// it leads through no water that is too deep for the zone's own mount, and through no wind.
    pub rides: bool,
    /// So many places are looked at.
    pub most: usize,
}

#[derive(Clone, Copy, PartialEq)]
struct Open {
    cost: f32,
    node: u32,
}
impl Eq for Open {}
impl PartialOrd for Open {
    fn partial_cmp(&self, o: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(o))
    }
}
impl Ord for Open {
    fn cmp(&self, o: &Self) -> std::cmp::Ordering {
        self.cost.total_cmp(&o.cost).then(self.node.cmp(&o.node))
    }
}

fn key(at: Vec3) -> [i16; 3] {
    [
        (at.x / STEP).round() as i16,
        (at.y / 0.6).round() as i16,
        (at.z / STEP).round() as i16,
    ]
}

impl Net {
    pub fn len(&self) -> usize {
        self.nodes.len()
    }
    pub fn is_empty(&self) -> bool {
        self.nodes.is_empty()
    }
    /// Any place that somebody can get to.
    pub fn nth(&self, n: usize) -> Option<Vec3> {
        self.nodes.get(n).map(|n| n.at)
    }

    /// How many places it knows. Each takes 60 to 110 bytes.
    pub fn places(&self) -> usize {
        self.nodes.len()
    }

    fn put(&mut self, at: Vec3) -> u32 {
        let k = key(at);
        for y in [0, -1, 1] {
            if let Some(&n) = self.find.get(&[k[0], k[1] + y, k[2]])
                && (self.nodes[n as usize].at.y - at.y).abs() < 0.25
            {
                return n;
            }
        }
        let n = self.nodes.len() as u32;
        self.nodes.push(Node {
            at,
            to: [UNKNOWN; 8],
        });
        self.find.insert(k, n);
        n
    }

    fn next(&mut self, f: &mut Feeler, n: u32, way: usize) -> Option<u32> {
        let node = self.nodes[n as usize];
        if node.to[way] == UNKNOWN {
            let [x, z] = WAYS[way];
            let to = Vec2::new(node.at.x, node.at.z) / STEP;
            let to = (to.round() + Vec2::new(x as f32, z as f32)) * STEP;
            let there = f.go(node.at, to).or_else(|| f.flies(node.at, to));
            let there = there.filter(|g| !g.moves);
            let next = there.map_or(SHUT, |g| self.put(g.at));
            self.nodes[n as usize].to[way] = next;
        }
        let next = self.nodes[n as usize].to[way];
        (next != SHUT).then_some(next)
    }

    /// Somebody couldn't get from one place on to another, whatever it had felt like. Nobody is sent there again.
    pub fn shut(&mut self, from: Vec3, to: Vec3) {
        let long = from.distance(to).min(3.0);
        let ahead = (to - from).with_y(0.0).normalize_or_zero();
        for k in 0..=(long / STEP) as i32 {
            let at = key(from + ahead * k as f32 * STEP);
            for y in -1..=1 {
                let Some(&n) = self.find.get(&[at[0], at[1] + y, at[2]]) else {
                    continue;
                };
                for (i, [x, z]) in WAYS.iter().enumerate() {
                    let way = Vec3::new(*x as f32, 0.0, *z as f32).normalize();
                    if way.dot(ahead) > 0.7 {
                        self.nodes[n as usize].to[i] = SHUT;
                    }
                }
            }
        }
    }

    /// The places of the net round somebody who stands anywhere.
    fn round(&mut self, f: &mut Feeler, from: Vec3) -> Vec<u32> {
        f.fetch(from);
        let mid = Vec2::new(from.x, from.z) / STEP;
        let mut all: Vec<Vec2> = (-1..=2)
            .flat_map(|x| (-1..=2).map(move |z| Vec2::new(x as f32, z as f32)))
            .map(|by| (mid.floor() + by) * STEP)
            .collect();
        let far = |p: &Vec2| p.distance(mid * STEP);
        all.sort_by(|a, b| far(a).total_cmp(&far(b)));
        let start = f.ground(from + Vec3::Y * 0.3, 0.9).map_or(from, |g| g.at);
        let mut nodes = Vec::new();
        for p in all {
            if let Some(g) = f.go(start, p) {
                nodes.push(self.put(g.at));
            }
            if nodes.len() == 4 {
                break;
            }
        }
        nodes
    }

    pub fn way(&mut self, f: &mut Feeler, from: Vec3, goal: Goal, need: Need) -> Found {
        if goal.is_met(from) {
            return Found::Way(vec![from]);
        }
        let own = &f.world.kinds[f.near[0].zone as usize];
        let rider = need.rides.then(|| Rider { wades: own.wades() });
        f.fetch(goal.at);
        let end = f.ground(goal.at + Vec3::Y * 0.3, 0.9);
        let shut = |at| f.is_shut(at, rider);
        // From there and to there nobody rides. That is known at once, without a look at all the ground around.
        if goal.level && end.is_some_and(|g| shut(g.at)) || shut(from) {
            return Found::Nothing;
        }
        /// More than 1: it goes for the goal rather than to look at everything.
        const HASTE: f32 = 1.4;
        let far = |at: Vec3| {
            let by = goal.at - at;
            let level = by.x.hypot(by.z);
            level + if goal.level { by.y.abs() * 0.5 } else { 0.0 }
        };
        let mut open = BinaryHeap::new();
        // The cost so far, and from where.
        let mut seen: HashMap<u32, (f32, u32, bool)> = HashMap::new();
        for n in self.round(f, from) {
            let at = self.nodes[n as usize].at;
            let cost = at.distance(from);
            seen.insert(n, (cost, UNKNOWN, false));
            open.push(Reverse(Open {
                cost: cost + far(at) * HASTE,
                node: n,
            }));
        }
        let (mut best, mut done, mut met) = ((f32::MAX, UNKNOWN), 0, false);
        while let Some(Reverse(Open { node: n, .. })) = open.pop() {
            let Some(s) = seen.get_mut(&n).filter(|s| !s.2) else {
                continue;
            };
            s.2 = true;
            let (cost, at) = (s.0, self.nodes[n as usize].at);
            if far(at) < best.0 {
                best = (far(at), n);
            }
            if goal.is_met(at) {
                (best, met) = ((0.0, n), true);
                break;
            }
            done += 1;
            if done > need.most {
                break;
            }
            if self.nodes[n as usize].to.contains(&UNKNOWN) {
                f.fetch(at);
            }
            let next: [Option<u32>; 8] = std::array::from_fn(|w| self.next(f, n, w));
            (f.rest)();
            let tight = next.iter().filter(|n| n.is_none()).count() as f32;
            let dear = 1.0 + tight * if need.rides { 1.5 } else { 0.12 };
            for to in next.into_iter().flatten() {
                let there = self.nodes[to as usize].at;
                // Nobody flies with a mount.
                let flies = level(there - at) > FLIES;
                if f.is_shut(there, rider) || flies && need.rides {
                    continue;
                }
                // Swimming is slow.
                let swims = f
                    .touch
                    .under_water(&f.near, there + Vec3::Y * 0.1)
                    .is_some_and(|d| d > 1.0);
                let dear = dear * if swims { 2.0 } else { 1.0 };
                let cost = cost + at.distance(there) * dear;
                let old = seen.get(&to);
                if old.is_none_or(|o| cost < o.0 - 1e-4 && !o.2) {
                    seen.insert(to, (cost, n, false));
                    open.push(Reverse(Open {
                        cost: cost + far(there) * HASTE,
                        node: to,
                    }));
                }
            }
        }
        if best.1 == UNKNOWN {
            return Found::Shut(0);
        }
        let ended = open.is_empty() && !met;
        let mut points = Vec::new();
        let mut n = best.1;
        while n != UNKNOWN {
            points.push(self.nodes[n as usize].at);
            n = seen[&n].1;
        }
        points.push(from);
        points.reverse();
        // Only to get a little nearer isn't worth the walk.
        if !met && (far(from) - best.0 < 8.0 || ended && done < 60) {
            return Found::Shut(done);
        }
        let points = straight(f, &points, need.rides);
        if met {
            Found::Way(points)
        } else {
            Found::Near(points)
        }
    }
}

/// Leaves out all places between which one can go straight on.
pub fn straight(f: &mut Feeler, points: &[Vec3], rides: bool) -> Vec<Vec3> {
    /// So many places are left out at once, at most.
    const MOST: usize = 24;
    let mut out = vec![points[0]];
    let mut i = 0;
    while i + 1 < points.len() {
        let (mut to, mut by) = (i + 1, 2);
        while by <= MOST && i + by < points.len() {
            if !is_free(f, points[i], points[i + by], rides) {
                break;
            }
            (to, by) = (i + by, by + by / 2);
        }
        out.push(points[to]);
        i = to;
    }
    out
}

fn is_free(f: &mut Feeler, from: Vec3, to: Vec3, rides: bool) -> bool {
    let by = to - from;
    let count = (by.length() / 2.0).ceil().max(1.0) as u32;
    for k in 0..=count {
        f.fetch(from + by * (k as f32 / count as f32));
    }
    (f.rest)();
    let flat = |v: Vec3| Vec2::new(v.x, v.z);
    let aside = Vec3::new(by.z, 0.0, -by.x).normalize_or_zero();
    let lines: &[f32] = if rides { &[0.0, 0.8, -0.8] } else { &[0.0] };
    let own = &f.world.kinds[f.near[0].zone as usize];
    let rider = rides.then(|| Rider { wades: own.wades() });
    lines.iter().all(|s| {
        let (a, b) = (from + aside * *s, to + aside * *s);
        let a = if *s == 0.0 {
            Some(a)
        } else {
            f.go(from, flat(a)).map(|g| g.at)
        };
        let end = a.and_then(|a| f.goes(a, flat(b), rider));
        end.is_some_and(|g| (g.at.y - to.y).abs() < 0.5 && !g.moves)
    })
}

/// From a lift that stands still to ground that does, which is told as a way back onto it. `still`: the same zone
/// without what moves. `ends`: the lift's box, where it is now.
pub fn aboard(
    f: &mut Feeler,
    still: &mut Touch,
    middle: Vec3,
    ends: [Vec3; 2],
) -> Option<Vec<Vec3>> {
    const MOST: usize = 700;
    let mut net: Vec<(Vec3, usize)> = Vec::new();
    let mut seen: HashMap<[i16; 3], ()> = HashMap::new();
    f.fetch(middle);
    // It may have a roof, or more than one floor: the lowest first.
    let mut high = ends[0].y;
    let floors = std::iter::from_fn(|| {
        high += 0.5;
        (high < ends[1].y + 1.0).then_some(high)
    });
    let spots: Vec<Vec3> = floors
        .flat_map(|y| {
            [
                [0.0, 0.0],
                [0.25, 0.0],
                [-0.25, 0.0],
                [0.0, 0.25],
                [0.0, -0.25],
            ]
            .map(|p| (y, p))
        })
        .map(|(y, [x, z])| {
            let size = ends[1] - ends[0];
            Vec3::new(middle.x + x * size.x, y, middle.z + z * size.z)
        })
        .collect();
    for at in spots {
        let Some(g) = f.ground(at, 1.0).filter(|g| g.moves) else {
            continue;
        };
        if seen.insert(key(g.at), ()).is_some() {
            continue;
        }
        let first = net.len();
        net.push((g.at, usize::MAX));
        let mut i = first;
        while i < net.len() && net.len() - first < MOST {
            let from = net[i].0;
            f.fetch(from);
            (f.rest)();
            for [x, z] in WAYS {
                let to = Vec2::new(from.x + x as f32 * 0.7, from.z + z as f32 * 0.7);
                let Some(g) = f.go(from, to) else { continue };
                if (g.at - middle).with_y(0.0).length() > (ends[1] - ends[0]).length() + 6.0
                    || seen
                        .insert(key(g.at / Vec3::new(0.7, 1.0, 0.7)), ())
                        .is_some()
                {
                    continue;
                }
                net.push((g.at, i));
                // Two steps off it, on ground that is there without it too.
                let off = |v: f32, a: f32, b: f32| (a - v).max(v - b);
                let far = off(g.at.x, ends[0].x, ends[1].x).max(off(g.at.z, ends[0].z, ends[1].z));
                if !g.moves && far > 0.7 && stands_still(f, still, g.at) {
                    let mut points = Vec::new();
                    let mut n = net.len() - 1;
                    while n != usize::MAX {
                        points.push(net[n].0);
                        n = net[n].1;
                    }
                    return Some(points);
                }
            }
            i += 1;
        }
    }
    None
}

fn stands_still(f: &mut Feeler, still: &mut Touch, at: Vec3) -> bool {
    let mut other = Feeler {
        touch: still,
        near: f.near,
        world: f.world,
        down: f.down,
        rest: &mut || {},
    };
    other.fetch(at);
    let g = other.ground(at + Vec3::Y * 0.3, 0.6);
    g.is_some_and(|g| (g.at.y - at.y).abs() < 0.15)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::made;

    fn feel<R>(world: &World, f: impl FnOnce(&mut Feeler) -> R) -> R {
        let mut touch = world.touch(false);
        f(&mut Feeler {
            touch: &mut touch,
            near: [Near {
                zone: 0,
                at: Vec3::ZERO,
            }],
            world,
            down: DOWN,
            rest: &mut || {},
        })
    }
    fn to(x: f32, y: f32, z: f32) -> Goal {
        Goal {
            at: Vec3::new(x, y, z),
            near: 1.0,
            level: true,
        }
    }
    const NEED: Need = Need {
        rides: false,
        most: 20_000,
    };

    #[test]
    fn it_finds_the_door_and_the_steps() {
        let world = made::yard();
        let mut net = Net::default();
        let from = Vec3::new(-10.0, 0.0, 0.0);
        let found = feel(&world, |f| net.way(f, from, to(0.0, 2.0, 40.0), NEED));
        let Found::Way(points) = found else {
            panic!("{found:?}")
        };
        // Through the door, not through the wall.
        let through = points
            .windows(2)
            .find(|p| p[0].z < 10.0 && p[1].z >= 10.0)
            .unwrap();
        let part = (10.0 - through[0].z) / (through[1].z - through[0].z);
        assert!(
            (through[0].lerp(through[1], part).x - 20.0).abs() < 0.35,
            "{points:?}"
        );
        let end = points[points.len() - 1];
        assert!((end.y - 2.0).abs() < 0.05, "{end}");
        // It goes straight where it can.
        assert!(points.len() < 25, "{} places", points.len());
    }

    #[test]
    fn where_there_is_no_way_it_says_so() {
        let mut all = made::floor();
        for (a, b) in [
            ([-3.0, 3.0], [3.0, 3.4]),
            ([-3.0, -3.4], [3.0, -3.0]),
            ([-3.4, -3.4], [-3.0, 3.4]),
            ([3.0, -3.4], [3.4, 3.4]),
        ] {
            all.extend(made::block([a[0], -1.0, a[1]], [b[0], 3.0, b[1]]));
        }
        let world = made::world(&all);
        let found = feel(&world, |f| {
            Net::default().way(f, Vec3::ZERO, to(20.0, 0.0, 0.0), NEED)
        });
        assert!(
            matches!(found, Found::Shut(n) if n > 9 && n < 40),
            "{found:?}"
        );
    }

    #[test]
    fn who_rides_goes_round_water_that_is_too_deep() {
        const RIDES: Need = Need {
            rides: true,
            most: 40_000,
        };
        let ask = |own: &str, from: Vec3, goal: Goal, need: Need| {
            let world = made::ponds(own);
            feel(&world, |f| Net::default().way(f, from, goal, need))
        };
        // How long it is, and whether it leads through the pond.
        let way = |found: Found| {
            let Found::Way(p) = found else {
                panic!("{found:?}")
            };
            let long = p.windows(2).map(|p| p[0].distance(p[1])).sum::<f32>();
            let wet = |at: Vec3| (at.x - 10.0).abs() < 5.4 && at.z.abs() < 20.4;
            let crosses = |p: &[Vec3]| (0..=99).any(|k| wet(p[0].lerp(p[1], k as f32 / 99.0)));
            (long, p.windows(2).any(crosses))
        };
        let (from, over) = (Vec3::ZERO, to(20.0, 0.0, 0.0));
        let swims = way(ask("horse", from, over, NEED));
        assert!(swims.0 < 23.0 && swims.1, "{swims:?}");
        let rides = way(ask("horse", from, over, RIDES));
        assert!(rides.0 > 40.0 && !rides.1, "{rides:?}");
        // A board goes over it, where the zone has no mount.
        let board = way(ask("nobody", from, over, RIDES));
        assert!(board.0 < 23.0 && board.1, "{board:?}");
        // A ford is no matter.
        let ford = way(ask("horse", from, to(-40.0, 0.0, 0.0), RIDES));
        assert!(ford.0 < 41.0, "{ford:?}");
        // Over the ditch, into the pond and out of it there is a way on foot only.
        let pond = Vec3::new(10.0, 0.15, 0.0);
        for (from, goal) in [
            (from, to(80.0, 0.0, 0.0)),
            (from, to(10.0, 0.15, 0.0)),
            (pond, to(0.0, 0.0, 0.0)),
        ] {
            let found = ask("horse", from, goal, RIDES);
            assert!(!matches!(found, Found::Way(_)), "{found:?}");
            way(ask(
                "horse",
                from,
                goal,
                Need {
                    rides: false,
                    ..RIDES
                },
            ));
        }
    }

    #[test]
    fn a_wind_is_a_way_to_where_it_ends_for_who_walks_and_none_back() {
        let way = |from: Vec3, goal: Vec3, rides: bool| {
            let need = Need {
                rides,
                most: 40_000,
            };
            let goal = to(goal.x, goal.y, goal.z);
            let world = made::windy();
            let found = feel(&world, |f| Net::default().way(f, from, goal, need));
            let Found::Way(p) = found else {
                panic!("{found:?}")
            };
            let long = |p: &[Vec3]| p[0].distance(p[1]);
            let most = p.windows(2).map(long).fold(0.0, f32::max);
            (p.windows(2).map(long).sum::<f32>(), most)
        };
        let at = |x: f32, z: f32| Vec3::new(x, 0.0, z);
        // Along it the wind takes them, against it and across it they walk.
        let with = way(at(0.0, -25.0), at(0.0, 45.0), false);
        assert!(with.1 > 45.0, "{with:?}");
        let against = way(at(0.0, 45.0), at(0.0, -25.0), false);
        assert!(against.0 < 71.0 && against.1 < 40.0, "{against:?}");
        assert!(way(at(-20.0, -15.0), at(20.0, -15.0), false).0 < 41.0);
        assert!(way(at(-20.0, 10.0), at(20.0, 10.0), false).0 < 41.0);
        // Who rides goes round all of it.
        assert!(way(at(-20.0, 10.0), at(20.0, 10.0), true).0 > 55.0);
        let rides = way(at(0.0, -30.0), at(0.0, 50.0), true);
        assert!(rides.1 < 45.0, "{rides:?}");
    }

    #[test]
    fn nobody_is_sent_again_where_they_did_not_get_on() {
        let world = made::world(&made::floor());
        let mut net = Net::default();
        let (from, goal) = (Vec3::ZERO, to(20.0, 0.0, 0.0));
        let long = |f: Found| match f {
            Found::Way(p) => p.windows(2).map(|p| p[0].distance(p[1])).sum::<f32>(),
            f => panic!("{f:?}"),
        };
        let straight = feel(&world, |f| net.way(f, from, goal, NEED));
        assert!(long(straight) < 20.5);
        assert!(net.len() > 20);
        net.shut(Vec3::new(8.0, 0.0, 0.0), Vec3::new(20.0, 0.0, 0.0));
        let k = net.find[&key(Vec3::new(8.0, 0.0, 0.0))];
        assert_eq!(net.nodes[k as usize].to[0], SHUT);
        let round = feel(&world, |f| net.way(f, from, goal, NEED));
        assert!(long(round) < 23.0);
    }
}
