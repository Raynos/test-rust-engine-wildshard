//! A way out for whoever is held: in a hollow that no step and no jump leads out of, or in a cleft where they press to
//! all sides and get nowhere.
//!
//! First it is asked where they can get to by themselves. If that is all of the world, nothing happens: whoever only
//! stands against a wall is left alone. Else the shortest way is looked for that a whole body fits through, to ground from
//! where they can go on. The way must be free in both directions, as most surfaces stop only what comes from one side: so
//! it never leads through anything, nor through a door that is shut.
//!
//! All that is done a little at a time, as a search takes far longer than a picture. What it has found so far lies beside
//! the shapes, since a walker is copied all the time. It depends only on where they were when it began.

use crate::body::{Body, Hit};
use crate::climb;
use crate::pool::{Here, Lines, Near};
use crate::rails::is_past;
use crate::walk::{Line, Tri};
use crate::walker::{CLIMB, GRAVITY, JUMP, body, middle};
use format::solid::ON_FOOT;
use glam::Vec3;
use std::cell::Cell;
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap};
use std::hash::{BuildHasherDefault, Hasher};

/// Metres between two places that are looked at.
const GRID: f32 = 0.5;
/// Whoever gets so far away over the ground isn't held, nor who can stand in so many places.
const OFF: f32 = 10.0;
const MANY: usize = 700;
/// Metres up: a jump, and a second one in the air. And metres that those lead ahead.
const LEAPS: f32 = JUMP * JUMP / (2.0 * GRAVITY);
const JUMPS: [f32; 2] = [LEAPS, 2.0 * LEAPS];
const FLIES: f32 = 6.0;
/// They may come down so many metres ahead.
const LANDS: [f32; 8] = [0.5, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 6.0];
/// Metres that somebody in the air pulls themselves up over an edge.
const PULLS: f32 = climb::HIGH;
/// Metres below at which ground still counts as something to fall on.
const FALLS: f32 = 40.0;
/// And that many at a time.
const DROPS: f32 = 2.0;
/// Down what is too steep to stand on somebody slides so many half metres at most.
const SLIDES: u32 = 16;
/// Kept free round the body on the way: it is so much less wide while the way is looked for and gone.
pub(crate) const SPARE: f32 = 0.01;
pub(crate) const PASSES: Body =
    Body::capsule(0.3 - SPARE, crate::walker::TALL - 2.0 * SPARE).on_foot();
/// What a metre of the way costs up and down, if one on the level costs 1. The dearest way, and the most places on it.
const UP: f32 = 1.6;
const DOWN: f32 = 0.8;
const DEAREST: f32 = 18.0;
/// Where that stands is asked for once, so many metres to each side, down and up: no way leads further down for what it may
/// cost, and none so high up.
const RAILS: Vec3 = Vec3::new(
    READY as f32 + OFF,
    DEAREST / DOWN + HIGH,
    READY as f32 + OFF,
);
const MOST: usize = 2500;
/// Where it must be sure that they get on they count as so wide, and go no other way than by steps and by low jumps.
const ROOMY: Body = Body::capsule(0.34, crate::walker::TALL).on_foot();
const JUMPS_FOR_SURE: f32 = 1.0;
/// Whoever is held should get at least so many metres on, and more each time that they are held again. And who is pinned
/// in one place.
const ON: f32 = 2.5;
const PINNED: f32 = 1.0;
/// So many places nearer than that are kept in mind.
const NEARER: usize = 12;
const MORE: usize = 250;
/// Who swims gets so many metres on.
const SWUM: f32 = 3.5;
/// So much is done in one step, by 100 instructions, and a look through the pages counts for so much. It is counted
/// and not timed, so that everybody finds the same at the same step. A search that somebody else began is waited for so
/// many steps, then it is given up.
const AT_ONCE: u32 = 12_000;
const FAR: u32 = 2_000;
/// A line of 150 m.
const RAY: u32 = 270;
/// A triangle in the page that a cell lies in, and one near a body.
pub(crate) const PASSED: u32 = 14;
pub(crate) const NEXT_TO: u32 = 2;
const WAITS: u32 = 240;

/// What somebody asks for.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Quest {
    /// Their feet as it began.
    pub from: Vec3,
    pub sure: Sure,
    /// Times they were led out near here already, and were held again. Each time the way must lead further.
    pub again: u8,
    /// They haven't moved at all, whichever way they pressed. Something has them, whatever seems to lead away.
    pub pinned: bool,
    /// They hang in the air, on what nobody can stand on.
    pub hangs: bool,
    /// They swim. Then a place in the water is as good as ground.
    pub swims: bool,
}

/// How sure it is that they are held.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Sure {
    /// They got nowhere on one side. Any way on that somebody might just take counts.
    No,
    /// They were stopped on many sides, or are in a pit. Only a way on that is easy counts.
    Nearly,
    /// They got nowhere in all they tried. Only what can be walked away counts.
    Yes,
}

/// The places on a way out, the first and the last at their feet.
pub(crate) const LEGS: usize = 20;
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Way {
    pub feet: [Vec3; LEGS],
    pub count: u8,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
#[allow(
    clippy::large_enum_variant,
    reason = "a walker is copied, so nothing in it can lie elsewhere"
)]
pub(crate) enum Found {
    #[default]
    Looks,
    /// They can leave by themselves.
    Leaves,
    /// Nothing leads out that a body fits through. Whether it is a room, with a floor to walk about on.
    Nothing(bool),
    Way(Way),
}

/// What is known of a cell of the grid.
const STOOD: u32 = 1;
/// The same from a place that a way led to, and wasn't out.
const BEYOND: u32 = 2;
const AIR: u32 = 3;
/// Added to the first two: somebody came down from there.
const FELL: u32 = 3;
/// Added to them as well: somebody slid down from there.
const SLID: u32 = 5;

/// Cells that something is known of, by their place from where it began.
#[derive(Default)]
struct Cells(Vec<u32>, usize);
const CELLS: usize = 16384;
impl Cells {
    fn clear(&mut self) {
        self.0.clear();
        self.0.resize(CELLS, 0);
        self.1 = 0;
    }
    fn key(at: Vec3, what: u32) -> u32 {
        let c = (at / GRID)
            .round()
            .as_ivec3()
            .clamp(glam::IVec3::splat(-127), glam::IVec3::splat(127))
            + 128;
        (c.x as u32) << 24 | (c.y as u32) << 16 | (c.z as u32) << 8 | what
    }
    fn find(&self, key: u32) -> usize {
        let mut i = (key.wrapping_mul(2_654_435_761) >> 18) as usize;
        while self.0[i] != 0 && self.0[i] != key {
            i = (i + 1) % CELLS;
        }
        i
    }
    fn has(&self, at: Vec3, what: u32) -> bool {
        self.0[self.find(Self::key(at, what))] != 0
    }
    /// False if it was there already, or if no more go in.
    fn put(&mut self, at: Vec3, what: u32) -> bool {
        let key = Self::key(at, what);
        let i = self.find(key);
        if self.0[i] != 0 || self.1 > CELLS * 3 / 4 {
            return false;
        }
        (self.0[i], self.1) = (key, self.1 + 1);
        true
    }
}

/// Places by steps from each other on a level floor that make a room: a hut two metres wide and long has as many. However
/// well a room is shut, it isn't opened. And metres by which a floor may be uneven.
const ROOM: usize = 9;
const LEVEL: f32 = 0.08;
/// Metres up that a way out may lead: over no wall that they couldn't jump and pull themselves up on alone.
pub(crate) const HIGH: f32 = JUMPS[1] + PULLS;

/// Where somebody can stand, how many of eight sides were tried from there with a step and then with a jump, and to which
/// a step leads, as bits.
struct Stand {
    /// By steps from where they began, with room for all of them.
    walked: bool,
    feet: Vec3,
    tried: u8,
    stepped: u8,
}

/// A place on a way, of the body's middle. It was reached by way of `bend` from the place `from`.
struct Place {
    at: Vec3,
    bend: Vec3,
    from: u32,
    cost: f32,
}

#[derive(Clone, Copy, Default, PartialEq)]
#[allow(clippy::large_enum_variant, reason = "there is one of them")]
enum Stage {
    #[default]
    Idle,
    /// Whether they are inside something.
    Begins,
    /// Where they can get to by themselves.
    Walks,
    /// Ways through the air.
    Seeks,
    /// Whether somebody gets on from where a way came down, by its number.
    Goes(u32, Vec3),
    /// Makes it as straight as it goes, from so many places on.
    Straightens,
    Done(Found),
}

#[derive(Default)]
pub(crate) struct Finder {
    quest: Option<Quest>,
    stage: Stage,
    waits: u32,
    /// What the dearest of the last looks took.
    dear: u32,
    /// What is being looked at for that.
    lines: Option<Lines>,
    /// The same for a place that a way leads to: of which place, and the feet there.
    out: Option<(Reverse<u32>, Reverse<u32>, Vec3, Lines)>,
    /// They are inside something. Then a way out may lead through its surface from behind.
    inside: bool,
    /// Nothing has a side of them in it.
    fits: bool,
    /// They walk about on a level floor.
    room: bool,
    /// Metres up that the way may lead.
    high: f32,
    shapes: Shapes,
    cells: Cells,
    stands: Vec<Stand>,
    places: Vec<Place>,
    /// Places that a way leads to, less far off than they should get.
    nearer: Vec<(u32, Vec3)>,
    /// How many places were known when the first of those was found.
    known: usize,
    next: BinaryHeap<(Reverse<u32>, Reverse<u32>, u8)>,
    line: Vec<Vec3>,
    straight: Vec<Vec3>,
    /// What is left to be done of a side: a step, a jump, and somebody who comes down.
    tread: Option<Tread>,
    hop: Option<Hop>,
    fall: Option<Fall>,
    /// The place whose sides are being tried, and how many were.
    turns: Option<(u32, usize)>,
    /// How many places further on have been looked at for a straight way.
    skips: usize,
}

/// Metres to each side of where it began in which the shapes are held ready, in cells of a metre. A cell is fetched when the
/// first look goes there: two thousand looks at the pages would take too long, and all of it at once too.
const READY: i32 = 12;
const SIDE: usize = 2 * READY as usize;
/// In a cell that wasn't fetched yet.
const UNSEEN: u32 = u32::MAX;
/// Triangles of a cell that are fetched at a time.
const PORTION: u32 = 200;
/// What a look costs, by 100 instructions, as they were measured: the look itself, a cast at a triangle, a cell that is
/// fetched, and a triangle in it.
pub(crate) const LOOK: u32 = 40;
pub(crate) const CAST: u32 = 16;
const ASK: u32 = 225;
const FETCH: u32 = 5;
/// So many rounds of looking for the edge that a body comes on. Each one goes over what those before it left.
pub(crate) fn rounds_cost(rounds: u32) -> u32 {
    2 * rounds + rounds * rounds / 2
}
/// One place taken up.
const TAKES: u32 = 18;
/// A triangle near a line of 150 m.
const NEAR_A_LINE: u32 = 17;
/// Metres that somebody may be in something without a push that counts.
const PUSHED: f32 = 0.008;
/// Triangles that there is room for. The most that a search had was 7,840.
const KEPT: usize = 14_000;
/// Tells triangles apart by their corners, quickly.
#[derive(Default)]
struct Mixes(u64);
impl Hasher for Mixes {
    fn write(&mut self, bytes: &[u8]) {
        for part in bytes.chunks(4) {
            let n = part.iter().fold(0, |n, b| n << 8 | u32::from(*b));
            self.write_u32(n);
        }
    }
    fn write_u32(&mut self, n: u32) {
        self.0 = (self.0.rotate_left(5) ^ u64::from(n)).wrapping_mul(0x517c_c1b7_2722_0a95);
    }
    fn write_u8(&mut self, n: u8) {
        self.write_u32(n.into());
    }
    fn write_usize(&mut self, _: usize) {}
    fn finish(&self) -> u64 {
        self.0 ^ self.0 >> 32
    }
}
/// The box round a triangle, and the look that it was last looked at in. Most are refused by that alone, so it lies by
/// itself.
struct Room {
    min: Vec3,
    max: Vec3,
    looked: u32,
}
/// A triangle, and the way that its face looks.
#[derive(Clone, Copy)]
pub(crate) struct Shape {
    tri: Tri,
    face: Vec3,
    /// Level, and square to each of its edges.
    sides: [Vec3; 3],
}
impl Shape {
    pub fn new(tri: Tri) -> Shape {
        let [a, b, c] = tri.0;
        let side = |edge: Vec3| Vec3::new(-edge.z, 0.0, edge.x).normalize_or_zero();
        Shape {
            tri,
            face: (b - a).cross(c - a).normalize_or_zero(),
            sides: [side(b - a), side(c - b), side(a - c)],
        }
    }
    /// Whether a body never meets it on that way: it stays on one side of its plane, or beside it, or comes from behind.
    pub fn is_passed(&self, body: &Body, from: Vec3, way: Vec3, aside: Vec3) -> bool {
        let reach = self.face.dot(body.half).abs() + body.radius + 0.001;
        let off = self.face.dot(from - self.tri.0[0]);
        let ends = off + self.face.dot(way);
        off.min(ends) > reach
            || off.max(ends) < -reach
            || !self.tri.1 && off < 0.0
            || self.is_beside(body, from, way, aside)
    }
    /// Whether an upright body never comes near it, as something level lies between them all the way. `aside` is square
    /// to the way. A cast costs a hundred times more.
    fn is_beside(&self, body: &Body, from: Vec3, way: Vec3, aside: Vec3) -> bool {
        let reach = body.radius + 0.001;
        [aside, self.sides[0], self.sides[1], self.sides[2]]
            .into_iter()
            .any(|n| {
                let [a, b, c] = self.tri.0.map(|p| n.dot(p - from));
                let on = n.dot(way);
                a.min(b).min(c) > on.max(0.0) + reach || a.max(b).max(c) < on.min(0.0) - reach
            })
    }
}
type Known = ([[u32; 3]; 3], bool, u8);
/// All that stands still round somebody, each triangle in the cells that it touches.
#[derive(Default)]
struct Shapes {
    from: Vec3,
    tris: Vec<Shape>,
    rooms: Vec<Room>,
    /// The number of a triangle, by its corners, whether it has two sides, and its kind.
    known: HashMap<Known, u32, BuildHasherDefault<Mixes>>,
    /// For each cell the last of its links, counted from 1. A link is a triangle and the link before it.
    cells: Vec<u32>,
    links: Vec<[u32; 2]>,
    /// A cell of which so many triangles are there, and the last of its links so far.
    part: Option<(glam::IVec3, u32, u32)>,
    sweep: u32,
    /// What holds only whoever is on foot, as far as anybody is looked after.
    rails: Vec<Tri>,
}
impl Shapes {
    fn clear(&mut self, from: Vec3) {
        self.from = from;
        self.tris.clear();
        self.links.clear();
        self.rooms.clear();
        self.known.clear();
        // Room for all of them at once: if it grew in the middle, one step would pay for moving.
        self.known.reserve(KEPT);
        self.tris.reserve(KEPT);
        self.rooms.reserve(KEPT);
        self.links.reserve(2 * KEPT);
        self.cells.clear();
        self.cells.resize(SIDE * SIDE * SIDE, UNSEEN);
        self.sweep = 0;
        self.part = None;
        self.rails.clear();
    }
    fn range(&self, min: Vec3, max: Vec3) -> [glam::IVec3; 2] {
        let cell = |p: Vec3| {
            ((p - self.from).floor().as_ivec3() + READY)
                .clamp(glam::IVec3::ZERO, glam::IVec3::splat(SIDE as i32 - 1))
        };
        [cell(min), cell(max)]
    }
    fn cell(&mut self, x: i32, y: i32, z: i32) -> &mut u32 {
        &mut self.cells[(x as usize * SIDE + y as usize) * SIDE + z as usize]
    }
    /// Fetches these cells if they aren't there yet, or only the first of those. Whether there was one.
    fn fetch(
        &mut self,
        touch: Here,
        near: &[Near],
        [low, high]: [glam::IVec3; 2],
        only: bool,
        work: &mut u32,
    ) -> bool {
        let mut any = false;
        for x in low.x..=high.x {
            for y in low.y..=high.y {
                for z in low.z..=high.z {
                    while *self.cell(x, y, z) == UNSEEN {
                        self.gather(touch, near, glam::IVec3::new(x, y, z), work);
                        any = true;
                        if only {
                            return true;
                        }
                    }
                }
            }
        }
        any
    }
    /// Whether that holds for all triangles that reach into a box in these cells.
    fn all_near(
        &mut self,
        [low, high]: [glam::IVec3; 2],
        min: Vec3,
        max: Vec3,
        f: &mut dyn FnMut(&Shape) -> bool,
    ) -> bool {
        self.sweep += 1;
        for x in low.x..=high.x {
            for y in low.y..=high.y {
                for z in low.z..=high.z {
                    let mut link = *self.cell(x, y, z);
                    while link > 0 {
                        let [tri, before] = self.links[link as usize - 1];
                        link = before;
                        let room = &mut self.rooms[tri as usize];
                        let seen = std::mem::replace(&mut room.looked, self.sweep) == self.sweep;
                        let away = room.min.cmpgt(max).any() || room.max.cmplt(min).any();
                        if !seen && !away && !f(&self.tris[tri as usize]) {
                            return false;
                        }
                    }
                }
            }
        }
        true
    }
    /// What is in a cell, or the next portion of it.
    fn gather(&mut self, touch: Here, near: &[Near], cell: glam::IVec3, work: &mut u32) {
        let middle = self.from + (cell - READY).as_vec3() + 0.5;
        let line = Line {
            from: middle,
            way: Vec3::ZERO,
            wide: Vec3::splat(0.5),
        };
        let close = touch.pages.close(near, &line);
        let (_, done, mut last) = self
            .part
            .take()
            .filter(|p| p.0 == cell)
            .unwrap_or((cell, 0, 0));
        let mut seen = 0;
        *work += ASK;
        touch
            .pages
            .triangles_on_foot(near, &close, &line, &mut |tri, _| {
                *work += PASSED;
                let [a, b, c] = tri.0;
                let (min, max) = (a.min(b).min(c), a.max(b).max(c));
                if (min - middle).max_element() > 0.5 || (middle - max).max_element() > 0.5 {
                    return;
                }
                seen += 1;
                if seen <= done || seen > done + PORTION {
                    return;
                }
                *work += FETCH;
                // A big one lies in many cells, and is looked at once.
                let corners = tri.0.map(|p| p.to_array().map(f32::to_bits));
                let number = *self
                    .known
                    .entry((corners, tri.1, tri.2))
                    .or_insert_with(|| {
                        self.tris.push(Shape::new(tri));
                        self.rooms.push(Room {
                            min,
                            max,
                            looked: 0,
                        });
                        self.tris.len() as u32 - 1
                    });
                self.links.push([number, last]);
                last = self.links.len() as u32;
            });
        if seen > done + PORTION {
            self.part = Some((cell, done + PORTION, last));
        } else {
            *self.cell(cell.x, cell.y, cell.z) = last;
        }
    }
    /// As `Here::sweep`, among those that stand still. None: that way leads further than what is held ready.
    fn sweep(
        &mut self,
        touch: Here,
        near: &[Near],
        body: &Body,
        from: Vec3,
        way: Vec3,
        work: &mut u32,
    ) -> Option<Option<Hit>> {
        let wide = body.half.abs() + Vec3::splat(body.radius + 0.001);
        let ready = READY as f32;
        let (min, max) = (from.min(from + way) - wide, from.max(from + way) + wide);
        if (max - self.from).max_element() > ready || (self.from - min).max_element() > ready {
            return None;
        }
        self.sweep += 1;
        *work += LOOK;
        let (mut most, mut best) = (1.0, None);
        let aside = Vec3::new(-way.z, 0.0, way.x).normalize_or_zero();
        // A metre at a time, as the box round a long way has far more in it than the way.
        let parts = way.length().ceil().max(1.0);
        for k in 0..parts as u32 {
            let (a, b) = (k as f32 / parts, (k + 1) as f32 / parts);
            if a > most {
                break;
            }
            let (a, b) = (from + way * a, from + way * b);
            let range = self.range(a.min(b) - wide, a.max(b) + wide);
            self.fetch(touch, near, range, false, work);
            let [low, high] = range;
            for x in low.x..=high.x {
                for y in low.y..=high.y {
                    for z in low.z..=high.z {
                        let mut link = *self.cell(x, y, z);
                        while link > 0 {
                            let [tri, before] = self.links[link as usize - 1];
                            link = before;
                            let room = &mut self.rooms[tri as usize];
                            if std::mem::replace(&mut room.looked, self.sweep) == self.sweep {
                                continue;
                            }
                            *work += NEXT_TO;
                            let to = from + way * most;
                            if room.min.cmpgt(from.max(to) + wide).any()
                                || room.max.cmplt(from.min(to) - wide).any()
                            {
                                continue;
                            }
                            let shape = self.tris[tri as usize];
                            let tri = shape.tri;
                            if tri.2 & ON_FOOT != 0 && !body.on_foot
                                || shape.is_passed(body, from, way * most, aside)
                            {
                                continue;
                            }
                            *work += CAST;
                            let rounds = Cell::new(0);
                            if let Some(h) = body.meets_in(from, way, tri, &mut most, &rounds) {
                                best = Some(h);
                            }
                            *work += rounds_cost(rounds.get());
                            // Nothing comes before that.
                            if most == 0.0 {
                                return Some(best);
                            }
                        }
                    }
                }
            }
        }
        Some(best)
    }
}

/// Looks through a zone and counts what that costs.
struct Looks<'a> {
    touch: Here<'a>,
    near: &'a [Near],
    shapes: &'a mut Shapes,
    work: u32,
    /// The last look, and what it met.
    last: Option<(Body, Vec3, Vec3, Option<Hit>)>,
}
impl Looks<'_> {
    /// Fetches one cell of what a body needs that is moved about there by so much, down and up. False: all of it is here.
    /// So the cells come one by one, and not all in one look.
    fn fetches(&mut self, at: Vec3, aside: f32, [down, up]: [f32; 2]) -> bool {
        let wide = Vec3::new(aside, 0.0, aside);
        let range = self
            .shapes
            .range(at - wide - Vec3::Y * down, at + wide + Vec3::Y * up);
        self.shapes
            .fetch(self.touch, self.near, range, true, &mut self.work)
    }
    /// As the function of that name, for places of its middle.
    fn leads_past(&mut self, middles: &[Vec3]) -> bool {
        let feet = |p: Vec3| p - middle(Vec3::ZERO);
        self.work += self.shapes.rails.len() as u32 * CAST;
        let past = |t: &Tri| {
            middles
                .windows(2)
                .any(|w| is_past(t, feet(w[0]), feet(w[1])))
        };
        self.shapes.rails.iter().any(past)
    }
    fn hit(&mut self, body: &Body, from: Vec3, way: Vec3) -> Option<Hit> {
        // Whether they can stand there, and else what they come down on, is one look.
        if let Some((.., hit)) = self.last.filter(|l| (l.0, l.1, l.2) == (*body, from, way)) {
            return hit;
        }
        let hit = self.looks(body, from, way);
        self.last = Some((*body, from, way, hit));
        hit
    }
    fn looks(&mut self, body: &Body, from: Vec3, way: Vec3) -> Option<Hit> {
        self.shapes
            .sweep(self.touch, self.near, body, from, way, &mut self.work)
            .unwrap_or_else(|| {
                self.work += FAR;
                self.touch.sweep(self.near, body, from, way)
            })
    }
    /// Where a body gets that goes this way, and along what stands in it. And the bend on that way.
    fn slides(&mut self, body: &Body, at: Vec3, way: Vec3) -> [Vec3; 2] {
        let Some(hit) = self.hit(body, at, way) else {
            return [at + way; 2];
        };
        let bend = at + way * hit.part - way.normalize() * SPARE.min(way.length() * hit.part);
        let rest = way * (1.0 - hit.part);
        let along = rest - hit.normal * rest.dot(hit.normal) + hit.normal * 0.002;
        if along.length() < 0.1 {
            return [bend; 2];
        }
        let part = self.hit(body, bend, along).map_or(1.0, |h| h.part);
        [bend, bend + along * (part - 0.02).max(0.0)]
    }
    /// The same if it may be too steep there. Some: where they can stand, or that they can't. Else they slid on by half a
    /// metre and are looked after again.
    fn comes_down(&mut self, body: &Body, fall: &mut Fall) -> Option<Option<Vec3>> {
        if let Some(down) = fall.steep {
            let on = fall.at;
            let mut slide = fall.on.unwrap_or(Follow::new(on, down * GRID));
            let there = self.follows(body, &mut slide);
            fall.on = if there.is_none() { Some(slide) } else { None };
            (fall.at, fall.steep) = (there?, None);
            return if fall.at.distance(on) < 0.3 * GRID {
                Some(None)
            } else {
                None
            };
        }
        let deep = fall.far.min(DROPS);
        if let Some(feet) = self.lands(body, fall.at, deep) {
            return Some(Some(feet));
        }
        let Some(hit) = self.hit(body, fall.at, Vec3::Y * -deep) else {
            // A little deeper, if they fall that far.
            (fall.at, fall.far) = (fall.at - Vec3::Y * deep, fall.far - deep);
            return if fall.far > 0.0 { None } else { Some(None) };
        };
        if fall.slides == 0 {
            return Some(None);
        }
        let steep = (hit.normal * hit.normal.y - Vec3::Y).try_normalize();
        let at = fall.at - Vec3::Y * (deep * hit.part - SPARE).max(0.0);
        *fall = Fall {
            at,
            far: FALLS,
            slides: fall.slides - 1,
            steep,
            on: None,
            cell: fall.cell,
        };
        if steep.is_some() { None } else { Some(None) }
    }
    /// One look more at where a body gets that goes this way as somebody walks: along what stands in it, and along a crease of
    /// two. Some: there.
    fn follows(&mut self, body: &Body, f: &mut Follow) -> Option<Vec3> {
        let long = f.rest.length();
        if long < 0.02 || f.left == 0 {
            return Some(f.at);
        }
        let Some(hit) = self.hit(body, f.at, f.rest) else {
            return Some(f.at + f.rest);
        };
        f.at += f.rest * (hit.part - SPARE / long).max(0.0) + hit.normal * 0.002;
        let left = f.rest * (1.0 - hit.part);
        f.rest = left - hit.normal * left.dot(hit.normal);
        if let Some(other) = f.last.filter(|n| f.rest.dot(*n) < 0.0) {
            let crease = other.cross(hit.normal).normalize_or_zero();
            f.rest = crease * left.dot(crease);
        }
        (f.last, f.left) = (Some(hit.normal), f.left - 1);
        None
    }
    /// Whether nothing pushes a body with its feet there. As `climb::has_room`, which gathers all that is near anew for each
    /// place, and what the walker had with it.
    fn has_room(&mut self, body: &Body, feet: Vec3) -> bool {
        let at = feet + Vec3::Y * (body.half.y + body.radius);
        let wide = body.half.abs() + Vec3::splat(body.radius);
        let rounds = Cell::new(0);
        let pushes = |shape: &Shape| {
            let (corners, double, kind) = shape.tri;
            let off = shape.face.dot(at - corners[0]);
            let reach = shape.face.dot(body.half).abs() + body.radius - PUSHED;
            // It is in there no deeper than it reaches past the plane.
            let may = kind & ON_FOOT == 0 && (off >= 0.0 || double) && off.abs() < reach;
            may && body.is_in_after(at, corners, PUSHED, &rounds)
        };
        let (mut free, mut looked) = (true, 0);
        if (at - self.shapes.from).abs().max_element() + wide.max_element() < READY as f32 {
            let range = self.shapes.range(at - wide, at + wide);
            self.shapes
                .fetch(self.touch, self.near, range, false, &mut self.work);
            free = self
                .shapes
                .all_near(range, at - wide, at + wide, &mut |shape| {
                    looked += 1;
                    !pushes(shape)
                });
        } else {
            let line = Line {
                from: at,
                way: Vec3::ZERO,
                wide,
            };
            let close = self.touch.pages.close(self.near, &line);
            self.touch
                .pages
                .triangles_on_foot(self.near, &close, &line, &mut |tri, _| {
                    looked += 1;
                    free = free && !pushes(&Shape::new(tri));
                });
            self.work += FAR;
        }
        self.work += LOOK + NEXT_TO * looked + 14 * rounds.get();
        free && !self.touch.is_in_mover(self.near, body, at)
    }
    /// One line more of those that tell whether a place is inside something.
    fn is_inside(&mut self, lines: &mut Lines) -> Option<bool> {
        let (known, many) = lines.next(self.touch.pages, self.near);
        self.work += RAY + many * NEAR_A_LINE;
        known
    }
    fn is_free(&mut self, from: Vec3, to: Vec3) -> bool {
        self.hit(&PASSES, from, to - from).is_none()
    }
    /// The feet of who comes down from there, by `far` metres at most, if they can stand where that is. The middle of
    /// the body is given.
    fn lands(&mut self, body: &Body, from: Vec3, far: f32) -> Option<Vec3> {
        let down = Vec3::Y * -far;
        let hit = self.hit(body, from, down)?;
        let stands = self.touch.stands(self.near, from);
        let feet = from + down * hit.part - middle(Vec3::ZERO);
        if hit.normal.y >= stands {
            return Some(feet);
        }
        // Its side is on an edge. What is under its middle counts.
        let foot = Body::ball(0.1).on_foot();
        let under = self.hit(&foot, feet + Vec3::Y * 0.4, Vec3::Y * -0.55);
        under
            .filter(|h| h.part > 0.0 && h.normal.y >= stands)
            .map(|_| feet)
    }
    /// Something here takes people along: what moves, what is climbed hand over hand, or the air.
    fn is_on_a_way(&self, feet: Vec3) -> bool {
        self.touch.has_movers(self.near, feet) || self.touch.air.leads_on(self.near, feet)
    }
}

/// Metres ahead that a jump leads.
fn flies(sure: Sure) -> f32 {
    if sure == Sure::No {
        FLIES
    } else {
        0.25 * FLIES
    }
}
/// Somebody comes down from there, by so many metres at most, and may slide on so many times.
#[derive(Clone, Copy)]
struct Fall {
    at: Vec3,
    far: f32,
    slides: u32,
    /// Down along the steep ground that they came down on, if they did, and how far they got on it.
    steep: Option<Vec3>,
    on: Option<Follow>,
    /// The last cell that they slid down from.
    cell: u32,
}
impl Fall {
    fn new(at: Vec3, far: f32) -> Fall {
        Fall {
            at,
            far,
            slides: SLIDES,
            steep: None,
            on: None,
            cell: 0,
        }
    }
}
/// Somebody goes on from `at` by `rest`, after they met so many things but `left`, the last of which faces that way.
#[derive(Clone, Copy)]
struct Follow {
    at: Vec3,
    rest: Vec3,
    last: Option<Vec3>,
    left: u8,
}
impl Follow {
    fn new(at: Vec3, rest: Vec3) -> Follow {
        Follow {
            at,
            rest,
            last: None,
            left: 3,
        }
    }
}
/// Up from `at` as far as `top`, and out from under what leans over them.
fn risen(at: Vec3, top: Vec3) -> Vec3 {
    if top.y > at.y {
        top - Vec3::Y * SPARE.min(top.y - at.y)
    } else {
        at
    }
}
/// A jump from `at`, of which so many landings have been looked at.
#[derive(Clone, Copy)]
struct Hop {
    at: Vec3,
    ahead: Vec3,
    /// Which of the two jumps it is.
    second: bool,
    /// Its top, how high that must be, and what is looked at yet for where it is or for where they get along something.
    top: Vec3,
    least: f32,
    on: Option<Follow>,
    /// Metres ahead that are free, and whether that is all of them.
    free: f32,
    ends: bool,
    landings: usize,
}
impl Hop {
    fn new(at: Vec3, ahead: Vec3, second: bool, sure: Sure, least: f32) -> Hop {
        let high = if sure == Sure::No {
            JUMPS[usize::from(second)]
        } else {
            JUMPS_FOR_SURE
        };
        let on = Some(Follow::new(at, Vec3::Y * high));
        Hop {
            at,
            ahead,
            second,
            top: at,
            least,
            on,
            free: 0.0,
            ends: false,
            landings: 0,
        }
    }
}
/// A step from `at` to one side.
#[derive(Clone, Copy)]
struct Tread {
    /// The stand it begins at.
    of: usize,
    at: Vec3,
    ahead: Vec3,
    /// Of that side.
    bit: u8,
    /// Up on that height, and how far they get from there.
    step: Vec3,
    to: Vec3,
    looks: u8,
    on: Option<Follow>,
}
/// One of eight sides.
fn side(k: u32) -> Vec3 {
    let (s, c) = (k as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
    Vec3::new(c, 0.0, s)
}
/// The side that a way leads to.
fn side_of(way: Vec3) -> u32 {
    let turn = way.z.atan2(way.x) / std::f32::consts::FRAC_PI_4;
    turn.round().rem_euclid(8.0) as u32
}

impl Finder {
    /// Whether it still looks where that one gets to alone.
    pub fn walks_for(&self, quest: Quest) -> bool {
        self.quest == Some(quest) && matches!(self.stage, Stage::Begins | Stage::Walks)
    }
    /// Goes on with a search, or begins it.
    pub fn go(&mut self, touch: Here, near: &[Near], quest: Quest) -> Found {
        if self.quest != Some(quest) {
            let busy = !matches!(self.stage, Stage::Idle | Stage::Done(_));
            if busy && self.waits < WAITS {
                self.waits += 1;
                return Found::Looks;
            }
            // All that it may touch must be here.
            let wide = Vec3::new(OFF, 6.0, OFF);
            if !touch.has(near, quest.from, Vec3::ZERO, wide) {
                return Found::Looks;
            }
            // That is enough for one step.
            self.begin(touch, near, quest);
            return Found::Looks;
        }
        self.waits = 0;
        let mut shapes = std::mem::take(&mut self.shapes);
        let found = self.goes_on(&mut Looks {
            touch,
            near,
            shapes: &mut shapes,
            work: 0,
            last: None,
        });
        self.shapes = shapes;
        found
    }
    fn goes_on(&mut self, looks: &mut Looks) -> Found {
        // Where much stands close together a single look takes most of a step. The next one is taken for as dear.
        while looks.work == 0 || looks.work + self.dear < AT_ONCE {
            let before = looks.work;
            self.stage = match self.stage {
                Stage::Idle => Stage::Done(Found::Nothing(false)),
                Stage::Done(found) => return found,
                Stage::Begins => self.begins(looks),
                Stage::Walks => self.walks(looks),
                Stage::Seeks => self.seeks(looks),
                Stage::Goes(of, feet) => self.goes(looks, of, feet),
                Stage::Straightens => self.straightens(looks),
            };
            self.dear = (looks.work - before).max(self.dear - self.dear / 8);
        }
        Found::Looks
    }

    fn begin(&mut self, touch: Here, near: &[Near], quest: Quest) {
        self.quest = Some(quest);
        self.cells.clear();
        self.stands.clear();
        self.places.clear();
        self.nearer.clear();
        self.next.clear();
        self.tread = None;
        (self.hop, self.fall, self.turns, self.skips) = (None, None, None, 0);
        self.lines = Some(Lines::new(middle(quest.from)));
        (self.out, self.dear) = (None, 0);
        self.stands.push(Stand {
            feet: quest.from,
            tried: 0,
            stepped: 0,
            walked: true,
        });
        self.cells.put(Vec3::ZERO, STOOD);
        // Who swims gets up as far as the water goes, and from there over a low edge.
        let top = touch
            .waters
            .over(near, middle(quest.from))
            .or(touch.waters.over(near, quest.from));
        self.high = top
            .filter(|_| quest.swims)
            .map_or(HIGH, |top| top - quest.from.y + PULLS);
        self.shapes.clear(quest.from);
        let line = Line {
            from: quest.from,
            way: Vec3::ZERO,
            wide: RAILS,
        };
        touch.pages.with_on_foot(near, &line, &mut |tri, _| {
            if tri.2 & ON_FOOT != 0 {
                self.shapes.rails.push(tri);
            }
        });
        self.stage = Stage::Begins;
    }
    fn begins(&mut self, looks: &mut Looks) -> Stage {
        let (Some(mut lines), Some(quest)) = (self.lines, self.quest) else {
            return Stage::Idle;
        };
        if looks.fetches(middle(quest.from), 0.4, [1.1, 1.1]) {
            return Stage::Begins;
        }
        let known = looks.is_inside(&mut lines);
        self.lines = Some(lines);
        if let Some(inside) = known {
            self.inside = inside;
            self.fits = looks.has_room(&crate::walker::body(), quest.from + Vec3::Y * SPARE);
            self.starts(quest);
        }
        self.stage
    }
    fn starts(&mut self, quest: Quest) {
        self.stage = Stage::Walks;
        // Where they stand something has a side of them in it already, and holds them. What a step leads to is no help.
        let stuck = quest.pinned
            || quest.again > 0
            || quest.sure != Sure::No && (!self.fits || self.inside || quest.hangs);
        self.room = false;
        if quest.swims || stuck {
            self.seek();
        }
    }
    fn sure(&self) -> Sure {
        self.quest
            .map_or(Sure::No, |q| if q.again > 0 { Sure::Yes } else { q.sure })
    }
    fn origin(&self) -> Vec3 {
        self.quest.map_or(Vec3::ZERO, |q| q.from)
    }

    /// One side more of the places where somebody can stand, the farthest first. Some: whether they get away.
    /// `sure`: how sure it must be that they can.
    fn floods(&mut self, looks: &mut Looks, from: Vec3, what: u32, sure: Sure) -> Option<bool> {
        let own = if sure == Sure::Yes { &ROOMY } else { &PASSES };
        if let Some(mut fall) = self.fall {
            if looks.fetches(
                fall.at,
                if fall.steep.is_some() { 0.9 } else { 0.4 },
                [3.0, 1.0],
            ) {
                return None;
            }
            let before = fall.at;
            let ends = looks.comes_down(own, &mut fall);
            if fall.on.is_some() {
                self.fall = Some(fall);
                return None;
            }
            if what == BEYOND
                && fall.at.with_y(0.0) != before.with_y(0.0)
                && looks.leads_past(&[before, fall.at])
            {
                self.fall = None;
                return None;
            }
            // Whoever slid down from there before came to where this one would.
            let slid = fall.steep.is_some() && {
                let (at, last) = (fall.at - self.origin(), fall.cell);
                fall.cell = Cells::key(at, what + SLID);
                !self.cells.put(at, what + SLID) && fall.cell != last
            };
            self.fall = if ends.is_none() && !slid {
                Some(fall)
            } else {
                None
            };
            if let Some(Some(feet)) = ends {
                self.stands_at(feet, what, false);
            }
            return None;
        }
        if let Some(tread) = self.tread {
            self.tread = self.treads(looks, own, tread, what);
            return None;
        }
        if let Some(hop) = self.hop {
            self.hop = self.jumps(looks, own, hop, what, sure);
            return None;
        }
        let far = |s: &Stand| (s.feet - from).with_y(0.0).length_squared();
        looks.work += TAKES + self.stands.len() as u32 / 64;
        if self.stands.len() > MANY {
            return Some(true);
        }
        let origin = self.origin();
        // Steps before jumps: that is quicker wherever somebody can just walk away. Where a way ends, steps alone must
        // lead on.
        let sides = if sure == Sure::Yes || what == BEYOND {
            8
        } else {
            16
        };
        let next = (self.stands.iter_mut().enumerate()).filter(|s| s.1.tried < sides);
        let first = |s: &Stand| (s.tried < 8, far(s));
        let Some((of, stand)) =
            next.max_by(|a, b| first(a.1).partial_cmp(&first(b.1)).expect("a number"))
        else {
            return Some(false);
        };
        let feet = stand.feet;
        let high = if stand.tried < 8 { 1.5 } else { 2.3 };
        if looks.fetches(middle(feet), 0.9, [1.6, high]) {
            return None;
        }
        if stand.tried == 0 && (far(stand) > OFF * OFF || looks.is_on_a_way(feet)) {
            return Some(true);
        }
        // Most surfaces let through who comes from behind, but nobody walks on with a side of them in it.
        if stand.tried == 0 && feet != from && !looks.has_room(&PASSES, feet + Vec3::Y * SPARE) {
            (stand.tried, stand.walked) = (16, false);
            return None;
        }
        // Away from where they began first, and then more and more to either side.
        let k = u32::from(stand.tried % 8);
        let turn = if k % 2 == 1 { k.div_ceil(2) } else { 8 - k / 2 };
        let ahead = side((side_of(feet - from) + turn) % 8);
        stand.tried += 1;
        let (jumps, stepped) = (stand.tried > 8, stand.stepped & 1 << k != 0);
        let at = middle(feet) + Vec3::Y * SPARE;
        // Somebody stood there already, or a step higher or lower.
        let known = |up: f32| {
            self.cells
                .has(feet + ahead * GRID + Vec3::Y * up - origin, what)
        };
        if !jumps && [0.0, GRID, -GRID].into_iter().any(known) {
            stand.stepped |= 1 << k;
            return None;
        }
        if jumps {
            self.hop = if stepped {
                None
            } else {
                Some(Hop::new(at, ahead, false, sure, at.y + 0.3))
            };
            return None;
        }
        self.tread = Some(Tread {
            of,
            at,
            ahead,
            bit: 1 << k,
            step: at,
            to: at,
            looks: 0,
            on: None,
        });
        None
    }
    /// One look more of a step to one side.
    fn treads(&mut self, looks: &mut Looks, own: &Body, tread: Tread, what: u32) -> Option<Tread> {
        let Tread {
            of,
            at,
            ahead,
            bit,
            step,
            to,
            looks: done,
            ..
        } = tread;
        let on = |p: Vec3| (p - at).dot(ahead);
        if done < 3 {
            // Straight on, as under a low lintel there is no room for more, or a step up, and on from there.
            let from = [at, at, step][usize::from(done)];
            let way = if done == 1 {
                Vec3::Y * CLIMB
            } else {
                ahead * GRID
            };
            let mut f = tread.on.unwrap_or(Follow::new(from, way));
            let Some(there) = looks.follows(own, &mut f) else {
                return Some(Tread {
                    on: Some(f),
                    ..tread
                });
            };
            let next = Tread {
                on: None,
                looks: done + 1,
                ..tread
            };
            return Some(match done {
                0 => Tread {
                    to: there,
                    looks: if on(there) < 0.9 * GRID { 1 } else { 3 },
                    ..next
                },
                1 => Tread {
                    step: risen(at, there),
                    ..next
                },
                _ if on(there) > on(to) + 0.05 => Tread { to: there, ..next },
                _ => Tread { step: at, ..next },
            });
        }
        if on(to) <= 0.4 * GRID {
            return None;
        }
        // Where a way ends they aren't to be sent on over the edge.
        if what == BEYOND && looks.leads_past(&[at, to]) {
            return None;
        }
        let deep = step.y - at.y + CLIMB + 0.1;
        let lands = looks.lands(own, to, deep);
        // Onto what is too steep to stand on, or over an edge.
        let steep = lands.is_none() && looks.hit(own, to, Vec3::Y * -deep).is_some();
        let stand = &mut self.stands[of];
        stand.stepped |= if lands.is_some() || steep { bit } else { 0 };
        let walked = stand.walked;
        match lands {
            Some(feet) => self.stands_at(feet, what, walked),
            None => self.fall = Some(Fall::new(to, if steep { deep } else { FALLS })),
        }
        None
    }

    fn stands_at(&mut self, feet: Vec3, what: u32, walked: bool) {
        if self.cells.put(feet - self.origin(), what) {
            self.stands.push(Stand {
                feet,
                tried: 0,
                stepped: 0,
                walked,
            });
        }
    }
    /// One landing more of a jump, and what comes after that one.
    fn jumps(
        &mut self,
        looks: &mut Looks,
        own: &Body,
        hop: Hop,
        what: u32,
        sure: Sure,
    ) -> Option<Hop> {
        let Hop {
            at,
            ahead,
            second,
            top,
            least,
            on,
            free,
            ends,
            landings,
        } = hop;
        let far = flies(sure);
        // First how high it leads.
        if let Some(mut rise) = on.filter(|_| landings == 0) {
            let there = looks.follows(own, &mut rise);
            let top = there.map_or(top, |t| risen(at, t));
            let on = if there.is_none() { Some(rise) } else { None };
            return Some(Hop { top, on, ..hop }).filter(|h| h.on.is_some() || h.top.y >= least);
        }
        if !ends {
            // As far as it is free, a little at a time.
            let more = DROPS.min(far - free);
            if looks.fetches(
                top + ahead * (free + 0.5 * more),
                0.5 * more + 0.3,
                [1.0, 1.0],
            ) {
                return Some(hop);
            }
            let hit = looks.hit(own, top + ahead * free, ahead * more);
            let free = free + more * hit.map_or(1.0, |h| h.part);
            let ends = hit.is_some() || free > far - 0.01;
            return Some(Hop {
                free: if ends { free - SPARE } else { free },
                ends,
                ..hop
            });
        }
        if let Some(by) = LANDS.get(landings).filter(|by| **by <= free) {
            // From near there somebody came down already, to the same place.
            let from = top + ahead * by;
            if self.cells.put(from - middle(self.origin()), what + FELL) {
                self.fall = Some(Fall::new(from, FALLS));
            }
            return Some(Hop {
                landings: landings + 1,
                ..hop
            });
        }
        match landings.max(LANDS.len()) - LANDS.len() {
            // Up over an edge that somebody in the air holds on to.
            0 if free < far - 0.1 && sure == Sure::No => {
                let edge = top + ahead * free.max(0.0);
                if looks.fetches(edge, 0.9, [1.0, PULLS + 1.0]) {
                    return Some(hop);
                }
                let up = PULLS
                    * looks
                        .hit(own, edge, Vec3::Y * PULLS)
                        .map_or(1.0, |h| h.part)
                    - SPARE;
                let over = edge + Vec3::Y * up;
                if looks.hit(own, over, ahead * GRID).is_none()
                    && let Some(feet) = looks.lands(own, over + ahead * GRID, PULLS)
                {
                    self.stands_at(feet, what, false);
                }
            }
            // Along what stands in the way.
            1 if free < far - GRID => {
                let mut along = on.unwrap_or(Follow::new(
                    top + ahead * free.max(0.0),
                    ahead * (far - free.max(0.0)),
                ));
                let Some(to) = looks.follows(own, &mut along) else {
                    return Some(Hop {
                        on: Some(along),
                        ..hop
                    });
                };
                self.fall = Some(Fall::new(to, FALLS));
            }
            // And with a second one in the air.
            2 if !second && sure == Sure::No => {
                return Some(Hop::new(at, ahead, true, sure, top.y + 0.3));
            }
            3.. => return None,
            _ => {}
        }
        Some(Hop {
            landings: landings.max(LANDS.len()) + 1,
            on: None,
            ..hop
        })
    }

    fn walks(&mut self, looks: &mut Looks) -> Stage {
        match self.floods(looks, self.origin(), STOOD, self.sure()) {
            Some(true) => Stage::Done(Found::Leaves),
            Some(false) => {
                let level = |s: &&Stand| s.walked && (s.feet.y - self.origin().y).abs() < LEVEL;
                self.room = self.stands.iter().filter(level).count() >= ROOM;
                self.seek();
                self.stage
            }
            None => Stage::Walks,
        }
    }

    fn seek(&mut self) {
        let from = self.origin();
        self.places.push(Place {
            at: middle(from),
            bend: middle(from),
            from: 0,
            cost: 0.0,
        });
        self.cells.put(Vec3::ZERO, AIR);
        self.next.push((Reverse(0), Reverse(0), 0));
        self.stage = Stage::Seeks;
    }

    /// One place more on the ways through the air, the cheapest first.
    fn seeks(&mut self, looks: &mut Looks) -> Stage {
        if let Some((cost, of, feet, mut lines)) = self.out {
            let known = looks.is_inside(&mut lines);
            self.out = if known.is_none() {
                Some((cost, of, feet, lines))
            } else {
                None
            };
            if known == Some(true) {
                self.turns = Some((of.0, 0));
            }
            return if known == Some(false) {
                self.comes_out(cost, of, feet)
            } else {
                Stage::Seeks
            };
        }
        if let Some((of, k)) = self.turns {
            if looks.fetches(self.places[of as usize].at, 0.9, [1.5, 1.5]) {
                return Stage::Seeks;
            }
            self.turns = if k < 9 { Some((of, k + 1)) } else { None };
            self.tries(looks, of, k);
            return Stage::Seeks;
        }
        // They wait. If something near is known already, what is further off is looked for only so long.
        let ends = self.places.len()
            > if self.nearer.is_empty() {
                MOST
            } else {
                self.known + MORE * (1 + self.again())
            };
        let next = if ends { None } else { self.next.pop() };
        let Some((cost, of, way)) = next else {
            // Nothing far off. A nearer place is better than none.
            let Some((of, feet)) = self.nearer.pop() else {
                return Stage::Done(Found::Nothing(self.room));
            };
            return self.asks_there(of, feet);
        };
        let place = &self.places[of.0 as usize];
        let (at, bend) = (place.at, place.bend);
        looks.work += TAKES;
        if way == 0 && of.0 > 0 {
            if looks.fetches(at, 0.9, [1.5, 1.5]) {
                self.next.push((cost, of, way));
                return Stage::Seeks;
            }
            // The way back. Whoever is inside something comes out of it all the same.
            let from = self.places[place.from as usize].at;
            if !self.inside && !(looks.is_free(at, bend) && looks.is_free(bend, from)) {
                return Stage::Seeks;
            }
            if looks.leads_past(&[from, bend, at]) {
                return Stage::Seeks;
            }
            let by = at - middle(self.origin());
            if self.quest.is_some_and(|q| q.swims) && by.with_y(0.0).length() > SWUM {
                return self.found(of.0, at);
            }
            if let Some(feet) = looks
                .lands(&PASSES, at, GRID + 0.1)
                .filter(|f| self.is_out(looks, *f))
            {
                self.out = Some((cost, of, feet, Lines::new(middle(feet))));
                return Stage::Seeks;
            }
        }
        self.turns = Some((of.0, 0));
        Stage::Seeks
    }
    /// The way to a place comes out, and somebody may be put down there.
    fn comes_out(&mut self, cost: Reverse<u32>, of: Reverse<u32>, feet: Vec3) -> Stage {
        self.next.push((cost, of, 1));
        if (feet - self.origin()).with_y(0.0).length() >= self.far() {
            return self.asks_there(of.0, feet);
        }
        if self.nearer.is_empty() {
            self.known = self.places.len();
        }
        if self.nearer.len() < NEARER {
            self.nearer.push((of.0, feet));
        }
        Stage::Seeks
    }
    /// From the place `of` up, down or to one of eight sides.
    fn tries(&mut self, looks: &mut Looks, of: u32, k: usize) {
        let origin = middle(self.origin());
        let way = match k {
            0 => Vec3::Y,
            1 => Vec3::NEG_Y,
            k => side(k as u32 - 2),
        };
        let Place { at, cost, .. } = self.places[of as usize];
        if self.cells.has(at + way * GRID - origin, AIR) {
            return;
        }
        let [bend, to] = looks.slides(&PASSES, at, way * GRID);
        let by = to - at;
        if by.length() < 0.4 * GRID
            || to.y - origin.y > self.high
            || self.cells.has(to - origin, AIR)
        {
            return;
        }
        let cost =
            cost + by.with_y(0.0).length() + if by.y > 0.0 { by.y * UP } else { -by.y * DOWN };
        if cost > DEAREST {
            return;
        }
        self.cells.put(to - origin, AIR);
        let number = self.places.len() as u32;
        self.places.push(Place {
            at: to,
            bend,
            from: of,
            cost,
        });
        self.next
            .push((Reverse((cost * 1000.0) as u32), Reverse(number), 0));
    }

    /// Whether somebody may be put down there, if that is outside of everything: not where they were held.
    fn is_out(&self, looks: &mut Looks, feet: Vec3) -> bool {
        let by = feet - self.origin();
        if by.with_y(0.0).length() < GRID || self.cells.has(by, STOOD) || self.cells.has(by, BEYOND)
        {
            return false;
        }
        looks.has_room(&body(), feet + Vec3::Y * SPARE)
            && !looks.touch.air.is_lost(looks.near, feet)
    }

    /// Begins to look whether they can go on from there.
    fn asks_there(&mut self, of: u32, feet: Vec3) -> Stage {
        self.stands.clear();
        self.stands.push(Stand {
            feet,
            tried: 0,
            stepped: 0,
            walked: true,
        });
        self.cells.put(feet - self.origin(), BEYOND);
        Stage::Goes(of, feet)
    }
    /// How often they were led already from near here.
    fn again(&self) -> usize {
        self.quest.map_or(0, |q| usize::from(q.again))
    }
    /// Metres that they should get on.
    fn far(&self) -> f32 {
        self.quest.map_or(0.0, |q| {
            (if q.pinned { PINNED } else { ON }) * f32::from(q.again + 1)
        })
    }

    /// Whether they can go on from where a way comes down.
    fn goes(&mut self, looks: &mut Looks, of: u32, feet: Vec3) -> Stage {
        match self.floods(looks, feet, BEYOND, self.sure().max(Sure::Nearly)) {
            Some(false) => Stage::Seeks,
            None => Stage::Goes(of, feet),
            Some(true) => self.found(of, middle(feet) + Vec3::Y * SPARE),
        }
    }
    /// The way by the place `of` to `end` it is.
    fn found(&mut self, of: u32, end: Vec3) -> Stage {
        self.line.clear();
        self.straight.clear();
        self.line.push(end);
        let mut k = of;
        while k > 0 {
            let p = &self.places[k as usize];
            if p.at != end {
                self.line.push(p.at);
            }
            if p.bend.distance(p.at) > 0.02 {
                self.line.push(p.bend);
            }
            k = p.from;
        }
        self.line.push(middle(self.origin()));
        self.line.reverse();
        self.straight.push(self.line[0]);
        Stage::Straightens
    }

    /// From the last place on, straight to the farthest one that can be seen from there and back.
    fn straightens(&mut self, looks: &mut Looks) -> Stage {
        let from = *self.straight.last().expect("the first place");
        let here = self
            .line
            .iter()
            .position(|p| *p == from)
            .expect("a place on the way");
        // The farthest first, one at a time.
        let to = (here + 9).min(self.line.len() - 1) - self.skips;
        let p = self.line[to];
        let is_shut = !(looks.is_free(from, p) && (self.inside || looks.is_free(p, from)));
        if to > here + 1 && (is_shut || looks.leads_past(&[from, p])) {
            self.skips += 1;
            return Stage::Straightens;
        }
        self.skips = 0;
        self.straight.push(self.line[to]);
        if to + 1 < self.line.len() {
            return Stage::Straightens;
        }
        if self.straight.len() > LEGS {
            return Stage::Done(Found::Nothing(false));
        }
        let mut way = Way {
            feet: [Vec3::ZERO; LEGS],
            count: self.straight.len() as u8,
        };
        for (to, p) in way.feet.iter_mut().zip(&self.straight) {
            *to = *p - middle(Vec3::ZERO);
        }
        Stage::Done(Found::Way(way))
    }
}
