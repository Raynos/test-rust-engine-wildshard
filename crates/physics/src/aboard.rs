//! What somebody steers and others stand on: the decks of flying ships. They are movers as in `carry.rs`, but no
//! clock says where they are. Whoever knows says so in every frame, and between two of those they go straight on.

use crate::carry::On;
use crate::mover::Pose;
use crate::pool::Pages;
use crate::walk::{Line, Tri};
use glam::Vec3;

/// `On::zone` of all of them. No kind of zone has this number.
pub(crate) const SHIPS: u32 = u32::MAX;
/// Seconds that one goes straight on after the last word of it.
const GOES_ON: f64 = 0.12;
/// Whoever is so near to one may be moved by it, in metres.
const NEAR: f32 = 7.0;
/// The places of "wood" and "metal" in `format::solid::KINDS`.
const WOOD: u8 = 4;
const METAL: u8 = 5;

/// One of them: where it was at two moments, in metres from the same point as `Near::at`.
#[derive(Clone, Copy, Debug)]
struct Ship {
    number: u16,
    was: (f64, Pose),
    is: (f64, Pose),
}
impl Ship {
    fn pose(&self, seconds: f64) -> Pose {
        let ((t0, a), (t1, b)) = (self.was, self.is);
        let long = t1 - t0;
        if long < 1e-4 {
            return b;
        }
        let part = ((seconds.clamp(t0, t1 + GOES_ON) - t0) / long) as f32;
        Pose {
            pos: a.pos + (b.pos - a.pos) * part,
            turn: a.turn.lerp(b.turn, part).normalize(),
        }
    }
}

/// All that are here, and the shape that they have in common.
#[derive(Debug)]
pub(crate) struct Ships {
    all: Vec<Ship>,
    /// Goes up whenever one of them is put elsewhere. Never 0.
    pub version: u32,
    pub tris: Vec<Tri>,
    pub boxes: Vec<[Vec3; 2]>,
    pub min: Vec3,
    pub max: Vec3,
}

impl Default for Ships {
    fn default() -> Self {
        let tris = ship_shape().to_vec();
        let boxes: Vec<_> = (tris.iter())
            .map(|([a, b, c], ..)| [a.min(*b).min(*c), a.max(*b).max(*c)])
            .collect();
        let min = boxes.iter().map(|b| b[0]).reduce(Vec3::min);
        let max = boxes.iter().map(|b| b[1]).reduce(Vec3::max);
        Self {
            all: Vec::new(),
            version: 1,
            tris,
            boxes,
            min: min.unwrap_or_default(),
            max: max.unwrap_or_default(),
        }
    }
}

impl Ships {
    pub fn is_empty(&self) -> bool {
        self.all.is_empty()
    }
    pub fn pose(&self, number: u16, seconds: f64) -> Option<Pose> {
        let ship = self.all.iter().find(|s| s.number == number)?;
        Some(ship.pose(seconds))
    }
    /// Each that is there at that time.
    pub fn each(&self, seconds: f64) -> impl Iterator<Item = (On, Pose)> {
        self.all.iter().map(move |s| {
            let on = On {
                zone: SHIPS,
                at: Vec3::ZERO,
                index: s.number,
            };
            (on, s.pose(seconds))
        })
    }
    /// One is near enough to a place to matter there.
    pub fn is_near(&self, at: Vec3) -> bool {
        let near = |s: &Ship| at.distance_squared(s.is.1.pos) < NEAR * NEAR;
        self.all.iter().any(near)
    }
    fn change(&mut self) {
        self.version = self.version.wrapping_add(1).max(1);
    }
}

impl Pages {
    /// Where a ship is at that time: call it in every frame. `number` is its own among all of them.
    pub fn put_ship(&mut self, number: u16, seconds: f64, pose: Pose) {
        let now = (seconds, pose);
        match self.ships.all.iter_mut().find(|s| s.number == number) {
            // The clock may be put right, and stand still for that.
            Some(s) if seconds <= s.is.0 => (s.was, s.is) = (now, now),
            Some(s) => (s.was, s.is) = (s.is, now),
            None => self.ships.all.push(Ship {
                number,
                was: now,
                is: now,
            }),
        }
        self.ships.change();
    }
    /// Only those that `stays` says are still there.
    pub fn keep_ships(&mut self, stays: impl Fn(u16) -> bool) {
        let count = self.ships.all.len();
        self.ships.all.retain(|s| stays(s.number));
        if self.ships.all.len() != count {
            self.ships.change();
        }
    }
    /// Counts their places from another point, `by` away from the old one.
    pub fn shift_ships(&mut self, by: Vec3) {
        for s in &mut self.ships.all {
            s.was.1.pos -= by;
            s.is.1.pos -= by;
        }
        self.ships.change();
    }
    /// Where one is at the time last set.
    pub fn ship(&self, number: u16) -> Option<Pose> {
        self.ships.pose(number, self.moves?.seconds)
    }
}

impl On {
    /// It is the deck of a ship that somebody steers, and not one of a zone.
    pub fn is_ship(&self) -> bool {
        self.zone == SHIPS
    }
}

/// Calls `f` with each triangle of a shape that `line` may meet, once it is placed.
pub(crate) fn meets(
    (tris, boxes): (&[Tri], &[[Vec3; 2]]),
    [min, max]: [Vec3; 2],
    (turn, at): (glam::Quat, Vec3),
    line: &Line,
    f: &mut dyn FnMut(Tri),
) {
    let back = turn.inverse();
    // A box round the line's width, in the mover's own metres.
    let turned = glam::Mat3::from_quat(back);
    let wide = turned.x_axis.abs() * line.wide.x
        + turned.y_axis.abs() * line.wide.y
        + turned.z_axis.abs() * line.wide.z;
    let own = Line {
        from: back * (line.from - at),
        way: back * line.way,
        wide,
    };
    if !own.meets(min, max, 1.0) {
        return;
    }
    for ((t, both, kind), b) in tris.iter().zip(boxes) {
        if own.meets(b[0], b[1], 1.0) {
            f((t.map(|q| turn * q + at), *both, *kind));
        }
    }
}

/// So high are its sides over the deck. One sees less of them: who walks doesn't fall over the edge, who jumps
/// gets off. Nobody climbs what is so low (`climb.rs`), as there is no room to stand on it.
const SIDES: f32 = 0.56;
/// Pieces from stern to bow, and round each of its two fans.
const PIECES: usize = 8;
const ROUND: usize = 8;
/// The fans: their middles to the side and along, how wide, and how high their upper and lower rims are.
const FANS: [f32; 5] = [1.91, -0.69, 0.83, 0.19, -0.43];

/// The shape that `put_ship` puts into the world: triangles, whether they count from both sides, and of what kind.
pub fn ship_shape() -> &'static [Tri] {
    static SHAPE: std::sync::OnceLock<Vec<Tri>> = std::sync::OnceLock::new();
    SHAPE.get_or_init(shape)
}

/// The Kestrel of Sky Reach, by the numbers of its game (`windskiff.ts`), without masts and sail: a hull with a deck,
/// and the two fans. It counts from the same point as its picture, +Z is the bow.
fn shape() -> Vec<Tri> {
    let mut all: Vec<Tri> = Vec::new();
    let mut quad = |[a, b, c, d]: [Vec3; 4], kind: u8| {
        all.push(([a, b, c], true, kind));
        all.push(([a, c, d], true, kind));
    };
    // From the stern, 0, to the bow, 1: the edge of the deck, and the keel below it.
    let edge = |i: usize| {
        let u = i as f32 / PIECES as f32;
        let wide = 0.98 * (1.0 - 0.24 * (1.0 - u).powi(4) - 0.98 * u.powi(3));
        let high = 0.3 + (u - 0.676).max(0.0).powi(2) * 4.5;
        let keel = if u > 0.7 {
            -0.75 + (u - 0.7) * 2.8
        } else {
            -0.9 + (0.25 - u).max(0.0) * 2.0
        };
        let z = -2.29 + 5.48 * u;
        (Vec3::new(0.06 + wide, high, z), Vec3::new(0.0, keel, z))
    };
    let sides: [fn(Vec3) -> Vec3; 2] = [|p| p, |p| p.with_x(-p.x)];
    let other = sides[1];
    let up = Vec3::Y * SIDES;
    for i in 0..PIECES {
        let ((a, k), (b, l)) = (edge(i), edge(i + 1));
        quad([a, b, other(b), other(a)], WOOD);
        for side in sides {
            quad([a, b, b + up, a + up].map(side), WOOD);
            quad([a, b, l, k].map(side), WOOD);
        }
    }
    let (stern, keel) = edge(0);
    quad([stern, other(stern), other(stern) + up, stern + up], WOOD);
    quad([stern, other(stern), keel, keel], WOOD);
    let [out, z, wide, top, low] = FANS;
    for side in [out, -out] {
        let rim = |i: usize, y: f32| {
            let (sin, cos) = (i as f32 / ROUND as f32 * std::f32::consts::TAU).sin_cos();
            Vec3::new(side + sin * wide, y, z + cos * wide)
        };
        for i in 0..ROUND {
            quad(
                [rim(i, top), rim(i + 1, top), rim(i + 1, low), rim(i, low)],
                METAL,
            );
            for y in [top, low] {
                let middle = Vec3::new(side, y, z);
                quad([rim(i, y), rim(i + 1, y), middle, middle], METAL);
            }
        }
    }
    // Those with two corners in one place have no front.
    all.retain(|([a, b, c], ..)| (b - a).cross(c - a).length_squared() > 1e-8);
    all
}
