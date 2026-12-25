//! Loose things: crates and barrels that somebody pushes over.
//!
//! They stand in the zone's solid shapes like everything else. Who comes close makes them bodies of a small Rapier
//! world, and from then on [`Pages`] leaves out the triangles at their old place and gives those at the new one. So
//! the walker, the hoverboard and the camera meet them as they meet all else, and need to know nothing of them.
//!
//! All places are the zone's own. Every cell with the same kind of zone shows the same things, moved or not.
//!
//! With others in the world a server decides. It runs this same code, for each cell alone ([`Strewn`]), and a page
//! follows what it says ([`Tumble::follow`]).
//!
//! What is pushed onto a lift or a ferry goes along with it: see `decks`.

mod decks;
mod follow;
mod rims;
pub use decks::Lie;
pub use follow::Told;

use crate::body::{Body, g, v};
use crate::pool::{Near, Pages};
use crate::walk::{Line, Tri};
use glam::{Mat3, Quat, Vec3};
use rapier3d::parry::query;
use rapier3d::prelude::*;

/// Bodies at once. Each has a bit of its own, so that it only meets the ground that was gathered for it.
const MOST: usize = 30;
/// Things away from home at once. Those that lie still longest go home first.
const AWAY: usize = 64;
/// Metres from somebody within which a thing becomes a body.
const WAKES: f32 = 0.3;
/// Things so close to each other lie on or against each other, and wake together.
const TOUCHES: f32 = 0.05;
/// Metres that a body is smaller than what is drawn, to each side: many are sunk into the ground a little.
const SHY: f32 = 0.01;
/// The ground is gathered so many metres round a body, and anew when it has moved by a part of that.
const ROUND: f32 = 0.6;
/// For so many bodies in one frame: a whole stack that wakes takes a few frames, and none of them is long.
const GATHERS: u32 = 3;
const STEP: f32 = 1.0 / 60.0;
/// Of more people in one cell, the first so many push.
const PUSHERS: usize = 32;
/// Steps in one frame. A slower frame sees them move slower.
const STEPS: u32 = 4;
/// Newtons that somebody pushes with on foot and on the board, and how close they have to be.
const PUSHES: [f32; 2] = [420.0, 4_000.0];
const REACHES: f32 = 0.06;
/// Somebody pushes a thing at this part of the pace they mean to go.
const PACE: f32 = 0.6;
/// And never faster than somebody who goes at so many metres a second.
const PACE_AT_MOST: f32 = 12.0;
/// What is inside somebody leaves them at so many metres a second for each metre, and at most so fast.
const LEAVES: f32 = 10.0;
const LEAVES_AT_MOST: f32 = 1.5;
/// A thing that hardly moves any more is slowed down, or a barrel would sway on its rim for ever.
const SWAYS: [f32; 2] = [0.6, 2.5];
const SLOWS: f32 = 0.1;
const DAMPS: [f32; 2] = [1.0, 5.0];
/// What stays within so many metres, and within this cosine of half a turn, for so many seconds, is held still: it
/// leans on something and trembles.
const TREMBLES: [f32; 3] = [0.05, 0.99, 2.0];
const HOLDS: f32 = 40.0;
/// The height of the hands, as a part of a thing's own: a crate slides, and a barrel tips.
const HANDS: [f32; 2] = [0.45, 0.8];
/// Nobody within so many metres of where it is and where it was: it goes home unseen.
const FORGETS: f32 = 120.0;
/// A thing that fell so far is gone, and stands at its place again when nobody looks there.
const FALLS: f32 = 60.0;
/// Slower than this, in metres and in half turns a second, for so many seconds, and it lies still.
const RESTS: [f32; 3] = [0.1, 0.1, 1.0];
/// Wood lies so deep in water, and is slowed by it so much in a second.
const SINKS: f32 = 0.6;
const DRAGS: f32 = 2.5;
const ROUGH: f32 = 0.6;
/// The number in `format::solid::KINDS` for wood.
const WOOD: u8 = 1;
/// Of a mesh that things slide on: they don't catch at the edges between its triangles.
const MESH: TriMeshFlags =
    TriMeshFlags::FIX_INTERNAL_EDGES.union(TriMeshFlags::DELETE_BAD_TOPOLOGY_TRIANGLES);
/// Falling faster than this, in metres a second, below all that is there, it is gone.
const PLUNGES: f32 = 5.0;
/// Corners round a barrel.
const CORNERS: usize = 10;

/// What a kind of thing is, in its own metres.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Kind {
    /// Half its size. A barrel's `x` is its radius, and its `y` half its height.
    half: Vec3,
    round: bool,
    /// Its middle, seen from where its copy is placed.
    middle: Vec3,
    kg: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Thing {
    kind: usize,
    at: Vec3,
    turn: Quat,
    size: f32,
}

/// The loose things of one kind of zone.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Loose {
    kinds: Vec<Kind>,
    things: Vec<Thing>,
    drawn: Vec<Vec<[u32; 3]>>,
}

impl Loose {
    /// From the text that `wshard loose` writes: a first line `loose 1`, and then
    ///
    /// - `box name half-x half-y half-z middle-x middle-y middle-z kg`
    /// - `drum name radius half-height middle-x middle-y middle-z kg`
    /// - `at x y z qx qy qz qw size [page record rank]…`: one thing of the last kind that was named, and which
    ///   placements in the zone's file draw it, if somebody has looked them up
    ///
    /// A line with another word is left out.
    pub fn read(text: &str) -> Result<Loose, String> {
        let mut lines = text.lines();
        if lines.next().map(str::trim) != Some("loose 1") {
            return Err("this isn't a list of loose things".into());
        }
        let mut all = Loose::default();
        for line in lines {
            let mut words = line.split_ascii_whitespace();
            let Some(what) = words.next().filter(|w| ["box", "drum", "at"].contains(w)) else {
                continue;
            };
            if what != "at" {
                words.next();
            }
            let odd = || format!("'{line}': its numbers are wrong");
            let n: Vec<f32> = words
                .map(|w| w.parse().ok().filter(|n: &f32| n.is_finite()))
                .collect::<Option<_>>()
                .ok_or_else(odd)?;
            let at = |i: usize| Vec3::from_slice(&n[i..i + 3]);
            match (what, n.len()) {
                ("box", 7) if at(0).min_element() > 2.0 * SHY && n[6] > 0.0 => all.kinds.push(Kind {
                    half: at(0),
                    round: false,
                    middle: at(3),
                    kg: n[6],
                }),
                ("drum", 6) if n[0].min(n[1]) > 2.0 * SHY && n[5] > 0.0 => all.kinds.push(Kind {
                    half: Vec3::new(n[0], n[1], n[0]),
                    round: true,
                    middle: at(2),
                    kg: n[5],
                }),
                ("at", 8 | 11 | 14 | 17 | 20) if !all.kinds.is_empty() && n[7] > 0.0 => {
                    let turn = Quat::from_slice(&n[3..7]);
                    if (turn.length() - 1.0).abs() > 0.01 {
                        return Err(odd());
                    }
                    let drawn = n[8..].as_chunks::<3>().0.iter();
                    all.drawn.push(drawn.map(|d| d.map(|n| n as u32)).collect());
                    all.things.push(Thing {
                        kind: all.kinds.len() - 1,
                        at: at(0),
                        turn: turn.normalize(),
                        size: n[7],
                    });
                }
                _ => return Err(odd()),
            }
        }
        Ok(all)
    }
    /// Those of many zones with their names, from the text that has their winds too: a line `zone name` stands before
    /// each one's.
    pub fn read_all(text: &str) -> Result<Vec<(String, Loose)>, String> {
        let (mut all, mut name) = (Vec::new(), "");
        let mut lines = text.lines().peekable();
        while let Some(line) = lines.next() {
            if let Some(n) = line.strip_prefix("zone ") {
                name = n.trim();
            }
            if line.trim() != "loose 1" {
                continue;
            }
            let mut own = String::from("loose 1\n");
            while let Some(l) = lines.next_if(|l| !l.starts_with("zone ")) {
                own.push_str(l);
                own.push('\n');
            }
            all.push((name.to_string(), Loose::read(&own).map_err(|e| format!("{name}: {e}"))?));
        }
        Ok(all)
    }
    pub fn len(&self) -> usize {
        self.things.len()
    }
    pub fn is_empty(&self) -> bool {
        self.things.is_empty()
    }
    /// Where a copy is placed, for whoever looks for it among those that are drawn.
    pub fn place(&self, thing: usize) -> Vec3 {
        self.things[thing].at
    }
    /// Its turn and size there.
    pub fn turn(&self, thing: usize) -> (Quat, f32) {
        (self.things[thing].turn, self.things[thing].size)
    }
    /// Page, record and rank of each placement that draws it.
    pub fn drawn(&self, thing: usize) -> &[[u32; 3]] {
        &self.drawn[thing]
    }
    fn block(&self, thing: usize) -> Block {
        let t = &self.things[thing];
        let k = &self.kinds[t.kind];
        Block {
            at: t.at + t.turn * (k.middle * t.size),
            turn: t.turn,
            half: k.half * t.size,
            round: k.round,
        }
    }
}

/// A box or a barrel somewhere.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Block {
    at: Vec3,
    turn: Quat,
    half: Vec3,
    round: bool,
}

impl Block {
    /// Half of the box round it that lies straight.
    fn wide(&self) -> Vec3 {
        Mat3::from_quat(self.turn).abs() * self.half
    }
    fn has(&self, p: Vec3, more: f32) -> bool {
        let p = self.turn.inverse() * (p - self.at);
        p.abs().cmple(self.half + more).all()
    }
    fn shape(&self) -> SharedShape {
        let h = self.half - SHY;
        if self.round {
            SharedShape::cylinder(h.y, h.x)
        } else {
            SharedShape::cuboid(h.x, h.y, h.z)
        }
    }
    fn pose(&self) -> Pose {
        Pose::from_parts(v(self.at), Rotation::from_array(self.turn.to_array()))
    }
    fn triangles(&self, f: &mut dyn FnMut([Vec3; 3])) {
        let h = self.half;
        let p = |q: Vec3| self.at + self.turn * (q * h);
        if self.round {
            let on = |i: usize, y: f32| {
                let (s, c) = (i as f32 / CORNERS as f32 * std::f32::consts::TAU).sin_cos();
                p(Vec3::new(c, y, -s))
            };
            for i in 0..CORNERS {
                let [a, b, c, d] = [on(i, -1.0), on(i + 1, -1.0), on(i, 1.0), on(i + 1, 1.0)];
                f([a, b, d]);
                f([a, d, c]);
                f([p(Vec3::Y), c, d]);
                f([p(-Vec3::Y), b, a]);
            }
            return;
        }
        for (x, y, z) in [(Vec3::X, Vec3::Y, Vec3::Z), (Vec3::Y, Vec3::Z, Vec3::X), (Vec3::Z, Vec3::X, Vec3::Y)] {
            for s in [1.0, -1.0] {
                // `y` and `z` turn the way that points out along `s * x`.
                let (y, z, x) = (y * s, z, x * s);
                f([p(x - y - z), p(x + y - z), p(x + y + z)]);
                f([p(x - y - z), p(x + y + z), p(x - y + z)]);
            }
        }
    }
}

/// Who decides when a thing goes home.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
enum Homes {
    /// It does as soon as nobody is near.
    #[default]
    Alone,
    /// Only what fell off the world goes by itself. The rest is up to whoever calls `Tumble::home`.
    Fallen,
    /// Somebody else says so.
    Told,
}

/// The things of one cell that aren't at home, for whoever has many cells and only one [`Pages`].
#[derive(Default)]
pub struct Strewn(Vec<Away>);

impl Strewn {
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
    /// Forgets what somebody came close to and nobody moved.
    pub fn forget_homes(&mut self) {
        self.0.retain(|a| !a.is_home());
    }
    /// Changes places with those that `pages` knows.
    pub fn swap(&mut self, pages: &mut Pages) {
        std::mem::swap(&mut self.0, &mut pages.things.away);
        pages.changed();
    }
    /// Each with its number, where it lies unless it stands at home, and the `Tumble::clock` at which it last moved.
    pub fn each(&self) -> impl Iterator<Item = (usize, Option<Lie>, u32)> + Clone + '_ {
        self.0.iter().map(|a| (a.thing, (!a.is_home()).then_some(a.lie), a.moved))
    }
}

/// A thing that is away from home, or may be soon.
#[derive(Clone, Copy, Debug)]
struct Away {
    zone: u32,
    thing: usize,
    home: Block,
    /// Where it is, in the zone's own metres. On a deck that follows from `lie` and the clock.
    now: Block,
    lie: Lie,
    /// `Tumble::clock` when it last moved, on a deck by that one's own metres.
    moved: u32,
    /// On a deck: where it was last drawn.
    drawn: (Vec3, Quat),
}
impl Away {
    fn new(zone: u32, thing: usize, home: Block, moved: u32) -> Self {
        let drawn = (Vec3::INFINITY, Quat::IDENTITY);
        Self { zone, thing, home, now: home, lie: Lie::of(&home), moved, drawn }
    }
    fn is_home(&self) -> bool {
        self.lie.on.is_none() && self.now == self.home
    }
}

/// What [`Pages`] knows of them.
#[derive(Default)]
pub(crate) struct Things {
    zones: Vec<(u32, Loose)>,
    away: Vec<Away>,
}

impl Things {
    pub fn put(&mut self, zone: u32, loose: Loose) {
        self.zones.retain(|z| z.0 != zone);
        self.away.retain(|a| a.zone != zone);
        self.zones.push((zone, loose));
    }
    pub fn lose(&mut self, zone: u32) {
        self.zones.retain(|z| z.0 != zone);
        self.away.retain(|a| a.zone != zone);
    }
    pub fn any_away(&self, zone: u32) -> bool {
        self.away.iter().any(|a| a.zone == zone)
    }
    pub fn is_quiet(&self) -> bool {
        self.away.is_empty()
    }
    /// Whether a triangle of the zone's own shapes belongs to a thing that isn't there any more.
    pub fn is_gone(&self, zone: u32, tri: &[Vec3; 3]) -> bool {
        let of = self.away.iter().filter(|a| a.zone == zone);
        of.into_iter().any(|a| tri.iter().all(|p| a.home.has(*p, 0.03)))
    }
    /// The triangles of those that `line` may meet, in the zone's own metres.
    pub fn each(&self, zone: u32, line: &Line, most: &mut f32, f: &mut dyn FnMut(Tri, &mut f32)) {
        // What is on a deck moves as that does: see `Pages::on_decks`.
        for a in self.away.iter().filter(|a| a.zone == zone && a.lie.on.is_none()) {
            let wide = a.now.wide();
            if line.meets(a.now.at - wide, a.now.at + wide, *most) {
                a.now.triangles(&mut |t| f((t, false, WOOD), most));
            }
        }
    }
}

/// Where a copy is drawn now.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shown {
    pub zone: u32,
    /// Its number in [`Loose`].
    pub thing: usize,
    pub at: Vec3,
    pub turn: Quat,
}

/// Who may push something.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Pusher {
    /// Seen from where [`Near`] counts.
    pub feet: Vec3,
    /// Metres a second, the way they mean to go.
    pub going: Vec3,
    pub radius: f32,
    pub tall: f32,
    /// Newtons.
    pub force: f32,
    /// `On::number` of the deck that carries them, if `feet` is where they are at the end of the frame.
    pub on: Option<u16>,
}

struct Live {
    thing: usize,
    body: RigidBodyHandle,
    /// The ground that was gathered for it, and round which place and at which [`Pages::changes`].
    ground: Option<ColliderHandle>,
    round: Vec3,
    seen: u32,
    /// Where it was when it last got somewhere else, and the steps since then. On a deck by that one's metres.
    stood: (Vec3, Quat, u32),
    /// The deck that it is on, and its place on it after the last step.
    on: Option<u16>,
    rel: (Vec3, Quat),
    /// It has come to rest on that deck, and goes just where that goes.
    rides: bool,
}

/// The loose things that somebody has come close to.
pub struct Tumble {
    world: PhysicsWorld,
    /// The kind of zone whose things are bodies now.
    zone: u32,
    live: Vec<Option<Live>>,
    left: f32,
    clock: u32,
    /// Bodies whose ground was gathered in this frame.
    gathered: u32,
    shown: Vec<Shown>,
    corners: Vec<Vector>,
    homes: Homes,
    follows: follow::Follows,
    hands: follow::HandOver,
    decks: decks::Decks,
    /// Something fell off the world, and stands at home again.
    fell: bool,
    /// The last step had to wait for ground.
    waits: bool,
}

impl Default for Tumble {
    fn default() -> Self {
        Self::new()
    }
}

impl Tumble {
    /// Seconds that one step takes.
    pub const STEP: f32 = STEP;

    /// The kind of zone whose things are bodies now.
    pub fn zone(&self) -> u32 {
        self.zone
    }

    pub fn new() -> Self {
        let mut world = PhysicsWorld::new();
        world.integration_parameters.dt = STEP;
        // What was sunk into something comes out of it softly.
        world.integration_parameters.normalized_max_corrective_velocity = 1.5;
        Self {
            world,
            zone: 0,
            live: (0..MOST).map(|_| None).collect(),
            left: 0.0,
            clock: 0,
            gathered: 0,
            shown: Vec::new(),
            corners: Vec::new(),
            homes: Homes::default(),
            follows: Default::default(),
            hands: Default::default(),
            decks: Default::default(),
            fell: false,
            waits: false,
        }
    }

    /// For a server: things stay where they lie until it calls `home`.
    pub fn for_all() -> Self {
        Self { homes: Homes::Fallen, ..Self::new() }
    }

    /// Goes up with each `step`.
    pub fn clock(&self) -> u32 {
        self.clock
    }
    /// So that what moves from now on counts as later than all that moved before in another one.
    pub fn go_on_from(&mut self, clock: u32) {
        self.clock = clock;
    }

    /// Whether something fell off the world since the last call, and is back at home.
    pub fn fell(&mut self) -> bool {
        std::mem::take(&mut self.fell)
    }
    /// Whether all stands still since the ground below something isn't here.
    pub fn waits(&self) -> bool {
        self.waits
    }
    /// Where the bodies are that move.
    pub fn moving(&self) -> impl Iterator<Item = Vec3> + '_ {
        let bodies = self.live.iter().flatten().map(|l| &self.world.bodies[l.body]);
        bodies.filter(|b| b.is_dynamic() && !b.is_sleeping()).map(|b| g(b.translation()))
    }

    /// Puts a thing back where the zone has it.
    pub fn home(&mut self, pages: &mut Pages, zone: u32, thing: usize) {
        if zone == self.zone {
            self.forget(thing);
        }
        let is_it = |a: &Away| a.zone == zone && a.thing == thing;
        if let Some(i) = pages.things.away.iter().position(is_it) {
            let a = pages.things.away.swap_remove(i);
            self.shown.extend(pages.things.show(&Away { now: a.home, ..a }));
            pages.changed();
        }
    }

    /// Bodies, and those of them that move. What rests on a deck doesn't.
    pub fn counts(&self) -> [usize; 2] {
        let all = self.live.iter().flatten();
        let moves = all.clone().map(|l| &self.world.bodies[l.body]).filter(|b| b.is_dynamic() && !b.is_sleeping());
        [all.count(), moves.count()]
    }

    /// For how many bodies the last step gathered the ground.
    pub fn gathered(&self) -> u32 {
        self.gathered
    }

    /// Copies that are drawn elsewhere since the last call.
    pub fn shown(&mut self) -> std::vec::Drain<'_, Shown> {
        self.shown.drain(..)
    }
    /// All that are away from home, for a page of copies that has just come to the card again.
    pub fn all_shown<'a>(&self, pages: &'a Pages) -> impl Iterator<Item = Shown> + 'a {
        let things = &pages.things;
        things.away.iter().filter_map(|a| things.show(a))
    }

    /// Moves everything on by `dt` seconds. `near` as for the walker. `who`: everybody who may push something; the
    /// things of the zone that the first of them is in become bodies. `water` is the height of the water that
    /// somebody is in or over, counted as they are, for a zone whose own water isn't known.
    pub fn step(
        &mut self,
        pages: &mut Pages,
        near: &[Near],
        who: &[Pusher],
        water: Option<f32>,
        dt: f32,
    ) {
        self.go(pages, near, who, water, dt);
        self.show_travels(pages);
    }

    fn go(&mut self, pages: &mut Pages, near: &[Near], who: &[Pusher], water: Option<f32>, dt: f32) {
        self.clock += 1;
        self.hands.age += dt.max(0.0);
        self.gathered = 0;
        self.waits = false;
        if pages.things.zones.is_empty() {
            return;
        }
        self.send_home(pages, near, who);
        let half = format::GROUND_CELL * 0.5;
        let here = who.first().and_then(|w| {
            let mut near = near.iter();
            near.find(|n| (w.feet - n.at).with_y(0.0).abs().max_element() <= half)
        });
        let busy = self.counts()[1] > 0;
        if let Some(n) = here.filter(|n| n.zone != self.zone && !busy) {
            self.leave(n.zone);
        }
        // Who only looks on touches nothing.
        let here = here.filter(|n| n.zone == self.zone);
        let mut own = [Pusher::default(); PUSHERS];
        let mut count = 0;
        if let Some(n) = here {
            let half = half + 1.0;
            let push = who.iter().filter(|w| w.force > 0.0 && (w.feet - n.at).with_y(0.0).abs().max_element() <= half);
            for (to, w) in own.iter_mut().zip(push) {
                *to = Pusher { feet: w.feet - n.at, ..*w };
                count += 1;
            }
        }
        let who = &own[..count];
        for w in who {
            self.wake(pages, w);
        }
        self.left = (self.left + dt.max(0.0)).min(STEP * STEPS as f32);
        while self.left >= STEP {
            self.left -= STEP;
            if self.live.iter().any(Option::is_some) {
                let at = near.iter().find(|n| n.zone == self.zone);
                let Some(at) = at else { return self.leave(u32::MAX) };
                // Decks and whoever is on them are where they are at the end of this step, and not of the frame.
                let then = pages.time().map(|t| t - f64::from(self.left));
                let mut who = own;
                for w in &mut who[..count] {
                    let place = |t: f64| pages.deck_then(self.zone, w.on?, t);
                    if let Some((now, then)) = pages.time().and_then(place).zip(then.and_then(place)) {
                        w.feet = then.pos + then.turn * decks::into(now, w.feet, Quat::IDENTITY).0;
                    }
                }
                if !self.once(pages, at, &who[..count], water.map(|w| w - at.at.y), then) {
                    self.waits = true;
                    return;
                }
            }
        }
    }

    /// Those that nobody is near go back. A copy of the same kind of zone may be near in more than one cell.
    fn send_home(&mut self, pages: &mut Pages, near: &[Near], who: &[Pusher]) {
        let (things, zone, homes) = (&mut pages.things, self.zone, self.homes);
        let far = |zone: u32, p: Vec3| {
            let near = near.iter().filter(|n| n.zone == zone);
            let mut all = near.flat_map(|n| who.iter().map(move |w| (n.at + p).distance(w.feet)));
            !who.is_empty() && all.all(|d| d > FORGETS)
        };
        let full = homes == Homes::Alone && things.away.len() > AWAY - MOST;
        let oldest = things.away.iter().map(|a| a.moved).min().unwrap_or(0);
        let mut changed = false;
        for i in (0..things.away.len()).rev() {
            let a = things.away[i];
            let body = self.live.iter().flatten().find(|l| a.zone == zone && l.thing == a.thing);
            // A lift may take it as far down, and as fast.
            let falls = || body.is_some_and(|l| l.on.is_none() && self.world.bodies[l.body].linvel().y < -PLUNGES);
            let sinks = homes != Homes::Told && a.now.at.y < a.home.at.y - FALLS && falls();
            let alone = homes == Homes::Alone && far(a.zone, a.now.at);
            let gone = alone || sinks || full && a.moved == oldest;
            let is_live = body.is_some();
            if gone && (far(a.zone, a.home.at) || sinks || full) && (!is_live || sinks) {
                if is_live {
                    self.forget(a.thing);
                }
                self.fell |= sinks;
                things.away.swap_remove(i);
                let home = Away { now: a.home, ..a };
                self.shown.extend(things.show(&home));
                changed = true;
            }
        }
        if changed {
            pages.changed();
        }
        // A body far from everybody that lies still needn't be one.
        let things = &pages.things;
        for i in 0..self.live.len() {
            let Some(l) = &self.live[i] else { continue };
            let sleeps = l.rides || self.world.bodies[l.body].is_sleeping();
            let a = things.away.iter().find(|a| a.zone == zone && a.thing == l.thing);
            if sleeps && a.is_none_or(|a| far(zone, a.now.at)) {
                let thing = l.thing;
                self.forget(thing);
            }
        }
    }

    fn leave(&mut self, zone: u32) {
        for i in 0..self.live.len() {
            if let Some(l) = &self.live[i] {
                let thing = l.thing;
                self.forget(thing);
            }
        }
        self.leave_decks();
        self.zone = zone;
    }

    /// It is no body any more, and stays where it lies.
    fn forget(&mut self, thing: usize) {
        let of = |l: &Option<Live>| l.as_ref().is_some_and(|l| l.thing == thing);
        self.follows.let_go(thing);
        let Some(i) = self.live.iter().position(of) else { return };
        if let Some(l) = self.live[i].take() {
            self.world.remove_body(l.body);
            if let Some(g) = l.ground {
                self.world.remove_collider(g);
            }
        }
    }

    /// Makes bodies of what is close, and of what lies on or against that.
    fn wake(&mut self, pages: &mut Pages, who: &Pusher) {
        let things = &mut pages.things;
        let Some(z) = things.zones.iter().position(|z| z.0 == self.zone) else { return };
        let (mut changed, first) = (false, things.away.len());
        let reach = who.radius + WAKES;
        let (low, high) = (who.feet - reach, who.feet + Vec3::new(reach, who.tall + WAKES, reach));
        let mut new = [0usize; MOST];
        let mut count = 0;
        let loose = &things.zones[z].1;
        for i in 0..loose.len() {
            // Most are far away: that is told without a look at anything else.
            let p = loose.things[i].at;
            let is_away = things.away.iter().position(|a| a.zone == self.zone && a.thing == i);
            let b = match is_away {
                Some(k) => things.away[k].now,
                None if p.distance_squared(who.feet) > 100.0 => continue,
                None => loose.block(i),
            };
            let (wide, is_live) = (b.wide(), self.live.iter().flatten().any(|l| l.thing == i));
            let close = (b.at - wide).cmple(high).all() && (b.at + wide).cmpge(low).all();
            if close && !is_live && count < MOST {
                new[count] = i;
                count += 1;
            }
        }
        // `new` grows on the way.
        let mut at = 0;
        while at < count {
            let i = new[at];
            at += 1;
            let known = things.away.iter().position(|a| a.zone == self.zone && a.thing == i);
            let b = known.map_or_else(|| loose.block(i), |k| things.away[k].now);
            if self.live.iter().all(Option::is_some) {
                self.make_room(&things.away, who);
            }
            let Some(free) = self.live.iter().position(Option::is_none) else { break };
            if known.is_none() {
                if things.away.len() == AWAY {
                    break;
                }
                things.away.push(Away::new(self.zone, i, b, self.clock));
                changed = true;
            }
            let lie = known.map_or(Lie::of(&b), |k| things.away[k].lie);
            let bit = Group::from_bits_retain(1 << free);
            let kind = match lie.on {
                Some(_) => RigidBodyType::KinematicPositionBased,
                None => RigidBodyType::Dynamic,
            };
            let body = RigidBodyBuilder::new(kind)
                .pose(b.pose())
                .linear_damping(SLOWS)
                .angular_damping(DAMPS[0])
                .sleeping(true);
            let body = self.world.insert_body(body);
            let rests = self.world.bodies[body].activation_mut();
            rests.normalized_linear_threshold = RESTS[0];
            rests.angular_threshold = RESTS[1];
            rests.time_until_sleep = RESTS[2];
            let t = &loose.things[i];
            let k = &loose.kinds[t.kind];
            let co = ColliderBuilder::new(b.shape())
                .mass(k.kg * t.size.powi(3))
                .friction(ROUGH)
                .restitution(0.1)
                .active_hooks(ActiveHooks::MODIFY_SOLVER_CONTACTS)
                .collision_groups(InteractionGroups::new(bit, Group::ALL, InteractionTestMode::And));
            self.world.insert_collider(co, Some(body));
            self.live[free] = Some(Live {
                thing: i,
                body,
                ground: None,
                round: Vec3::INFINITY,
                seen: 0,
                stood: (lie.at, lie.turn, 0),
                on: lie.on,
                rel: (lie.at, lie.turn),
                rides: lie.on.is_some(),
            });
            for j in 0..loose.len() {
                let q = loose.things[j].at;
                let has = new[..count].contains(&j);
                if has || count == MOST || q.distance_squared(b.at) > 25.0 {
                    continue;
                }
                let other = |a: &&Away| a.zone == self.zone && a.thing == j;
                if things.away.iter().any(|a| other(&a)) {
                    continue;
                }
                let o = loose.block(j);
                let grown = Block { half: o.half + TOUCHES, ..o };
                let touch = query::intersection_test(&b.pose(), &*b.shape().0, &grown.pose(), &*grown.shape().0);
                if touch.is_ok_and(|t| t.intersecting) {
                    new[count] = j;
                    count += 1;
                }
            }
        }
        if changed || things.away.len() != first {
            pages.changed();
        }
    }

    /// The one that sleeps furthest from `who` is no body any more.
    fn make_room(&mut self, away: &[Away], who: &Pusher) {
        let far = |l: &Live| {
            let a = away.iter().find(|a| a.zone == self.zone && a.thing == l.thing);
            a.map_or(f32::MAX, |a| a.now.at.distance(who.feet))
        };
        let sleeps = |l: &&Live| l.rides || self.world.bodies[l.body].is_sleeping();
        let last = self.live.iter().flatten().filter(sleeps);
        let last = last.max_by(|a, b| far(a).total_cmp(&far(b)));
        if let Some(thing) = last.filter(|l| far(l) > 3.0).map(|l| l.thing) {
            self.forget(thing);
        }
    }

    /// One step. False if the ground below something isn't here yet: all wait for it then.
    fn once(
        &mut self,
        pages: &mut Pages,
        near: &Near,
        who: &[Pusher],
        water: Option<f32>,
        seconds: Option<f64>,
    ) -> bool {
        self.carry(pages, seconds);
        for w in who {
            self.give_way(w);
            self.push(w);
        }
        self.mend(pages);
        for i in 0..self.live.len() {
            if !self.ground(pages, near, i) {
                return false;
            }
        }
        for l in self.live.iter_mut().flatten() {
            let b = &self.world.bodies[l.body];
            let (at, turn) = match l.on {
                Some(_) => l.rel,
                None => (g(b.translation()), Quat::from_array(b.rotation().to_array())),
            };
            let far = at.distance(l.stood.0) > TREMBLES[0] || turn.dot(l.stood.1).abs() < TREMBLES[1];
            l.stood = if far { (at, turn, 0) } else { (l.stood.0, l.stood.1, l.stood.2 + 1) };
            let trembles = l.stood.2 as f32 * STEP > TREMBLES[2] && l.on.is_none();
            let sways = b.linvel().length() < SWAYS[0] && b.angvel().length() < SWAYS[1];
            let damps = if trembles { HOLDS } else { DAMPS[sways as usize] };
            // Whoever takes a body to change it wakes it.
            if b.is_dynamic() && !b.is_sleeping() && b.angular_damping() != damps {
                let b = &mut self.world.bodies[l.body];
                b.set_angular_damping(damps);
                b.set_linear_damping(if trembles { HOLDS } else { SLOWS });
            }
        }
        self.float(pages, near, water);
        self.world.step_with_events(&rims::Rims, &());
        self.settle(pages, seconds);
        self.find_mine();
        let mut changed = false;
        for l in self.live.iter().flatten() {
            // Where the others are is said elsewhere.
            if !self.decides(l.thing) {
                continue;
            }
            let b = &self.world.bodies[l.body];
            let find = |a: &Away| a.zone == self.zone && a.thing == l.thing;
            let Some(i) = pages.things.away.iter().position(find) else { continue };
            let p = b.position();
            let (at, turn) = match l.on {
                Some(_) => l.rel,
                None => (g(p.translation), Quat::from_array(p.rotation.to_array())),
            };
            let was = pages.things.away[i].lie;
            let stays = at.distance(was.at) < 1e-4 && turn.dot(was.turn).abs() > 1.0 - 1e-7;
            if !at.is_finite() || stays && was.on == l.on {
                continue;
            }
            let lie = Lie { on: l.on, at, turn: turn.normalize() };
            let Some(now) = pages.lies(self.zone, &lie) else { continue };
            let a = &mut pages.things.away[i];
            (a.lie, a.moved, (a.now.at, a.now.turn)) = (lie, self.clock, now);
            let a = *a;
            self.shown.retain(|s| s.thing != a.thing || s.zone != a.zone);
            self.shown.extend(pages.things.show(&a));
            changed = true;
        }
        if changed {
            pages.changed();
        }
        true
    }

    /// Things in somebody's way give way softly. Somebody is no body of Rapier's: what is caught between that and the
    /// ground would be shot away.
    fn give_way(&mut self, w: &Pusher) {
        let capsule = Capsule::new_y((w.tall * 0.5 - w.radius).max(0.01), w.radius);
        let me = Pose::from_translation(v(w.feet + Vec3::Y * (w.tall * 0.5)));
        for i in 0..self.live.len() {
            let Some(l) = &self.live[i] else { continue };
            let b = &self.world.bodies[l.body];
            let rests = l.rides || b.is_sleeping();
            let Some(co) = b.colliders().first().filter(|_| !rests) else { continue };
            let co = &self.world.colliders[*co];
            let hit = query::contact(&me, &capsule, co.position(), co.shape(), 0.0);
            // What only leans on somebody may rest there.
            let Some(hit) = hit.ok().flatten().filter(|h| h.dist < -SHY * 0.5) else { continue };
            let (to, at) = (g(hit.normal1), hit.point2);
            // Nobody is lifted by what they stand on, and nothing is pressed into the ground.
            let to = if to.y < 0.0 { to.with_y(0.0) } else { to };
            let Some(to) = to.try_normalize() else { continue };
            self.loosen(i);
            let Some(l) = &self.live[i] else { continue };
            let along = self.taken_along(l, g(at));
            let b = &mut self.world.bodies[l.body];
            let slow = (-hit.dist * LEAVES).min(LEAVES_AT_MOST) - (g(b.velocity_at_point(at)) - along).dot(to);
            if slow > 0.02 {
                let most = (b.mass() * slow * 0.5).min(w.force * STEP);
                b.apply_impulse_at_point(v(to * most), at, true);
            }
        }
    }

    fn float(&mut self, pages: &Pages, near: &Near, water: Option<f32>) {
        let own = pages.waters.has(near.zone);
        for l in self.live.iter().flatten() {
            let b = &mut self.world.bodies[l.body];
            let free = b.is_dynamic() && !b.is_sleeping();
            let Some(co) = b.colliders().first().filter(|_| free) else { continue };
            let aabb = self.world.colliders[*co].compute_aabb();
            let water = if own {
                let low = g(b.translation()).with_y(aabb.mins.y) + near.at;
                pages.waters.over(&[*near], low).map(|y| y - near.at.y)
            } else {
                water
            };
            let Some(water) = water else { continue };
            let part = ((water - aabb.mins.y) / (aabb.maxs.y - aabb.mins.y)).clamp(0.0, 1.0);
            if part > 0.0 {
                let up = Vec3::Y * (9.81 * STEP * part / SINKS);
                let by = up - g(b.linvel()) * (DRAGS * STEP * part);
                b.apply_impulse(v(by * b.mass()), true);
                b.set_angular_damping(DAMPS[0].max(DRAGS * part));
            }
        }
    }

    fn push(&mut self, w: &Pusher) {
        let going = w.going.with_y(0.0);
        let Some(way) = going.try_normalize() else { return };
        let capsule = Capsule::new_y((w.tall * 0.5 - w.radius).max(0.01), w.radius);
        let me = Pose::from_translation(v(w.feet + Vec3::Y * (w.tall * 0.5)));
        for i in 0..self.live.len() {
            let Some(l) = &self.live[i] else { continue };
            let Some(co) = self.world.bodies[l.body].colliders().first().copied() else { continue };
            let co = &self.world.colliders[co];
            let hit = query::contact(&me, &capsule, co.position(), co.shape(), REACHES + SHY);
            let Ok(Some(hit)) = hit else { continue };
            let to = g(hit.normal1);
            if to.with_y(0.0).dot(way) < 0.35 {
                continue;
            }
            let aabb = co.compute_aabb();
            let (low, high) = (aabb.mins.y, aabb.maxs.y);
            let round = co.shape().as_cylinder().is_some();
            let hands = low + (high - low) * HANDS[round as usize];
            let mut at = g(hit.point2);
            at.y = hands.clamp(w.feet.y + 0.1, w.feet.y + 1.4);
            self.loosen(i);
            let Some(l) = &self.live[i] else { continue };
            let along = self.taken_along(l, at);
            let b = &mut self.world.bodies[l.body];
            let slow = going.length().min(PACE_AT_MOST) * PACE - (g(b.velocity_at_point(v(at))) - along).dot(way);
            if slow > 0.0 {
                let most = (b.mass() * slow * 0.5).min(w.force * STEP);
                b.apply_impulse_at_point(v(way * most), v(at), true);
            }
        }
    }

    /// Gathers the solid things round a body anew if it has left where they were gathered. False if it has to wait.
    fn ground(&mut self, pages: &Pages, near: &Near, i: usize) -> bool {
        let Some(l) = &mut self.live[i] else { return true };
        let b = &self.world.bodies[l.body];
        // What only follows meets no ground.
        if b.is_sleeping() || b.is_kinematic() {
            return true;
        }
        let at = g(b.translation());
        // Those that lie still count as ground for nobody: they are bodies, or `Things::each` gives them.
        let old = l.seen != pages.pages_came();
        let gone = at.distance(l.round);
        if gone < ROUND * 0.5 && !old {
            return true;
        }
        if self.gathered == GATHERS {
            // What was gathered reaches a little further still, and pages that came may be anywhere.
            return gone < ROUND * 0.9;
        }
        let co = &self.world.colliders[b.colliders()[0]];
        let wide = g(co.shape().compute_local_aabb().half_extents()).length() + ROUND;
        let line = Line {
            from: at + near.at,
            way: Vec3::ZERO,
            wide: Vec3::splat(wide),
        };
        let one = [*near];
        if !pages.has(&one, line.from, Vec3::ZERO, line.wide) {
            return false;
        }
        self.gathered += 1;
        let close = pages.close(&one, &line);
        self.corners.clear();
        let (live, zone, corners) = (&self.live, self.zone, &mut self.corners);
        // Things that stand at home are simple here too: what is drawn of one has a thousand triangles.
        let mut homes = [None; MOST];
        let loose = pages.things.zones.iter().find(|z| z.0 == zone).map(|z| &z.1);
        let all = loose.iter().flat_map(|l| (0..l.len()).map(move |i| (i, l)));
        let is_close = |b: &Block| (b.at - at).abs().cmplt(b.wide() + wide).all();
        let is_away = |i: usize| pages.things.away.iter().any(|a| a.zone == zone && a.thing == i);
        let close_by = all.filter(|(i, l)| l.things[*i].at.distance_squared(at) < 36.0 && !is_away(*i));
        let close_by = close_by.map(|(i, l)| l.block(i)).filter(is_close);
        for (to, b) in homes.iter_mut().zip(close_by) {
            b.triangles(&mut |t| corners.extend(t.map(v)));
            *to = Some(b);
        }
        let is_home = |t: &[Vec3; 3]| {
            homes.iter().map_while(|b| b.as_ref()).any(|b| t.iter().all(|p| b.has(*p, 0.03)))
        };
        pages.still(&one, &close, &line, &mut |([a, b, c], double, _), _| {
            let own = [a, b, c].map(|p| p - near.at);
            if is_home(&own) {
                return;
            }
            let [a, b, c] = own.map(v);
            if a.min(b).min(c).cmpgt(v(at + wide)).any() || a.max(b).max(c).cmplt(v(at - wide)).any() {
                return;
            }
            corners.extend([a, b, c]);
            if double {
                corners.extend([a, c, b]);
            }
        });
        // Things that lie about but are no bodies now.
        for a in pages.things.away.iter().filter(|a| a.zone == zone && a.lie.on.is_none()) {
            let is_live = live.iter().flatten().any(|l| l.thing == a.thing);
            if !is_live && (a.now.at - at).abs().cmplt(a.now.wide() + wide).all() {
                a.now.triangles(&mut |t| corners.extend(t.map(v)));
            }
        }
        let Some(l) = &mut self.live[i] else { return true };
        if let Some(old) = l.ground.take() {
            self.world.remove_collider(old);
        }
        (l.round, l.seen) = (at, pages.pages_came());
        if self.corners.is_empty() {
            return true;
        }
        let index = faces(self.corners.len());
        let mesh = ColliderBuilder::trimesh_with_flags(self.corners.clone(), index, MESH);
        if let Ok(mesh) = mesh {
            let bit = Group::from_bits_retain(1 << i);
            let groups = InteractionGroups::new(Group::ALL, bit, InteractionTestMode::And);
            let mesh = mesh.friction(ROUGH).collision_groups(groups);
            l.ground = Some(self.world.insert_collider(mesh, None));
        }
        true
    }
}

/// Each three corners are a triangle.
fn faces(corners: usize) -> Vec<[u32; 3]> {
    (0..corners as u32 / 3).map(|i| [i * 3, i * 3 + 1, i * 3 + 2]).collect()
}

impl Things {
    fn show(&self, a: &Away) -> Option<Shown> {
        let loose = &self.zones.iter().find(|z| z.0 == a.zone)?.1;
        let t = loose.things.get(a.thing)?;
        let middle = loose.kinds[t.kind].middle * t.size;
        Some(Shown {
            zone: a.zone,
            thing: a.thing,
            at: a.now.at - a.now.turn * middle,
            turn: a.now.turn,
        })
    }
}

impl Pages {
    /// Metres that all loose things together are from home, so that two pages can be compared.
    pub fn pushed(&self) -> f32 {
        self.things.away.iter().map(|a| a.now.at.distance(a.home.at)).sum()
    }
    pub fn loose(&self, zone: u32) -> Option<&Loose> {
        self.things.zones.iter().find(|z| z.0 == zone).map(|z| &z.1)
    }
    /// Whether `at` is on or in a loose thing, where that is now.
    pub(crate) fn is_loose(&self, near: &[Near], at: Vec3) -> bool {
        let things = &self.things;
        near.iter().any(|n| {
            let p = at - n.at;
            let away = || things.away.iter().filter(|a| a.zone == n.zone);
            let Some(loose) = self.loose(n.zone) else { return false };
            let close = |i: &usize| loose.things[*i].at.distance_squared(p) < 36.0;
            let mut homes = (0..loose.len()).filter(close);
            away().any(|a| a.now.has(p, 0.05))
                || homes.any(|i| away().all(|a| a.thing != i) && loose.block(i).has(p, 0.05))
        })
    }
    /// The loose things of a kind of zone, which stay from then on.
    pub fn put_loose(&mut self, zone: u32, loose: Loose) {
        self.things.put(zone, loose);
        self.changed();
    }
}

/// So that nobody has to know the walker's measures.
impl Pusher {
    pub fn new(feet: Vec3, going: Vec3, body: &Body) -> Self {
        Self {
            feet,
            going,
            radius: body.radius,
            tall: (body.half.y + body.radius) * 2.0,
            force: PUSHES[0],
            on: None,
        }
    }
    /// Somebody on foot, or on the board.
    pub fn of(feet: Vec3, going: Vec3, rides: bool) -> Self {
        let body = Body::capsule(0.3, crate::TALL);
        Self {
            force: PUSHES[rides as usize],
            ..Self::new(feet, going, &body)
        }
    }
    /// Somebody who flies by: things stay out as long as they are near.
    pub fn looks_on(at: Vec3) -> Self {
        Self { feet: at, ..Self::default() }
    }
}
