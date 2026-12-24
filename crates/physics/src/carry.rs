//! What moves along a path and carries people: lifts, ferries, a whale.
//!
//! `name.carries` beside a zone holds a solid shape for each of them. Where they are follows from the clock alone, as
//! for the picture, so everybody meets them at the same place. Whoever stands on one is moved along with it before
//! each step, and walks, jumps and turns on it as on the ground. The world's own shapes always win: a mover pushes
//! nobody through them, and goes through whoever it squeezes.

use crate::body::{Body, Hit};
use crate::mover::{Pose, pose};
use crate::pool::{Here, Near, Pages, Sees, Touch};
use crate::walk::{Line, Tri};
use crate::walker::STEP;
use format::solid::KINDS;
use format::{ClipKey, Mover};
use glam::Vec3;
use rapier3d::control::{CharacterLength::Absolute, KinematicCharacterController};

/// A mover is the one that a shape belongs to if its round and its place at time 0 differ by no more than this, in
/// seconds and metres. Its number and its name change with every cook.
const SAME: [f32; 2] = [0.01, 0.1];
/// Whoever is in the air still moves with it, as far beside it, below the place where they left it and above that, and
/// for so many seconds.
const BESIDE: f32 = 0.3;
const BELOW: f32 = 2.0;
const ABOVE: f32 = 8.0;
const FLOATS: f32 = 3.0;
/// Metres a second at which the fastest goes, and more. Beyond that it has jumped to the other end of its way.
const FASTEST: f32 = 60.0;
/// A pause this long is made up for at once, without looking at what is on the way.
const PAUSE: f32 = 0.25;
/// The most speed upwards that somebody takes along into the air.
const THROWS: f32 = 6.0;
/// Metres that a body may be in something, and in a mover after that has pushed it. Then it is squeezed, and after so
/// many steps of that movers go through it until it is free.
const TOUCHES: f32 = 0.01;
const SQUEEZED: f32 = 0.015;
const SQUEEZES: u8 = 6;
/// Whoever a lift carries up under a beam gives way to it: so many seconds before, as far to a side as this, and at
/// least and at most at so many metres a second.
const SEES_AHEAD: f32 = 0.8;
const ASIDE: [f32; 5] = [0.15, 0.3, 0.45, 0.6, 0.8];
const GIVES_WAY: [f32; 2] = [0.5, 14.0];
const SILL: f32 = 0.12;
/// Whoever a lift is about to take down steps further onto its floor, away from what they would stay on: as far as
/// this, and at most at so many metres a second. If it goes down by less than `OVER` that isn't needed.
const STEPS_IN: [f32; 8] = [0.15, 0.3, 0.45, 0.6, 0.8, 1.0, 1.2, 1.4];
const MOST_IN: f32 = 4.0;
const OVER: f32 = 0.2;
/// Whoever a lift carries down goes with it past what it passes through itself, if it is at least so many metres
/// further down after one of these numbers of seconds. Else that is the floor where it comes to rest.
const GOES_ON: f32 = 0.6;
const HIGHER: f32 = 0.05;
const GOES_ON_IN: [f64; 4] = [0.5, 1.0, 1.5, 2.0];

/// Which one: its zone, where that is, and its place in the zone's list.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct On {
    pub(crate) zone: u32,
    pub(crate) at: Vec3,
    pub(crate) index: u16,
}

impl On {
    /// The kind of zone it belongs to, and where that one's middle is.
    pub fn zone(&self) -> (u32, Vec3) {
        (self.zone, self.at)
    }
    /// Its place in `Carries::list`: the same on every page that has the same files.
    pub fn number(&self) -> usize {
        self.index as usize
    }
}

/// The clock that movers go by.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Moves {
    pub seconds: f64,
}

/// One that moves, with its shape, which counts from the mover's own middle.
#[derive(Clone, Debug, Default)]
struct Carrier {
    name: String,
    period: f32,
    at: Vec3,
    tris: Vec<Tri>,
    boxes: Vec<[Vec3; 2]>,
    min: Vec3,
    max: Vec3,
    /// Its mover, then whatever carries that, and their keys. None before `tie`.
    chain: Vec<Mover>,
    keys: Vec<ClipKey>,
    /// All that it ever reaches.
    reach: [Vec3; 2],
}

/// All of one zone.
#[derive(Clone, Debug, Default)]
pub struct Carries {
    all: Vec<Carrier>,
}

impl Carries {
    /// From the text that `wshard carries` writes: a first line `carries 1`, and then for each mover
    ///
    /// - `mover name period x y z`: its round in seconds and its place at time 0, in zone metres
    /// - `points x y z x y z ...`, in centimetres from its middle
    /// - `faces kind sides a b c a b c ...`: a surface by name, 1 or 2 solid sides, and numbers of points
    ///
    /// Lines with other words are left out.
    pub fn read(text: &str) -> Result<Carries, String> {
        let mut lines = text.lines();
        if lines.next().map(str::trim) != Some("carries 1") {
            return Err("this isn't a list of what carries people".into());
        }
        let mut all: Vec<Carrier> = Vec::new();
        let mut points: Vec<Vec3> = Vec::new();
        for line in lines {
            let (what, rest) = line.split_once(' ').unwrap_or((line, ""));
            let name = all.last().map_or("", |c| c.name.as_str()).to_string();
            let odd = || format!("{what} of '{name}': its numbers are wrong");
            match what {
                "mover" => {
                    let mut words = rest.split_ascii_whitespace();
                    let name = words.next().ok_or_else(odd)?.to_string();
                    let n = numbers(words).ok_or_else(odd)?;
                    let [period, x, y, z] = n[..] else {
                        return Err(odd());
                    };
                    let at = Vec3::new(x, y, z);
                    all.push(Carrier {
                        name,
                        period,
                        at,
                        ..Default::default()
                    });
                    points.clear();
                }
                "points" => {
                    let n = numbers(rest.split_ascii_whitespace()).ok_or_else(odd)?;
                    let (three, []) = n.as_chunks::<3>() else {
                        return Err(odd());
                    };
                    points = three.iter().map(|p| Vec3::from_array(*p) * 0.01).collect();
                }
                "faces" => {
                    let mut words = rest.split_ascii_whitespace();
                    let kind = words.next().ok_or_else(odd)?;
                    let kind = KINDS.iter().position(|k| *k == kind).unwrap_or(0) as u8;
                    let both = words.next() == Some("2");
                    let n: Vec<usize> = words
                        .map(|w| w.parse().ok())
                        .collect::<Option<_>>()
                        .ok_or_else(odd)?;
                    let (three, []) = n.as_chunks::<3>() else {
                        return Err(odd());
                    };
                    let Some(c) = all.last_mut() else {
                        return Err(odd());
                    };
                    for f in three {
                        let mut t = [Vec3::ZERO; 3];
                        for (to, i) in t.iter_mut().zip(f) {
                            *to = *points.get(*i).ok_or_else(odd)?;
                        }
                        let [a, b, z] = t;
                        c.tris.push((t, both, kind));
                        c.boxes.push([a.min(b).min(z), a.max(b).max(z)]);
                    }
                }
                _ => {}
            }
        }
        for c in &mut all {
            let ends = |f: fn(Vec3, Vec3) -> Vec3, i: usize| c.boxes.iter().map(|b| b[i]).reduce(f);
            (c.min, c.max) = (
                ends(Vec3::min, 0).unwrap_or_default(),
                ends(Vec3::max, 1).unwrap_or_default(),
            );
        }
        Ok(Carries { all })
    }

    /// Those of many zones with their names, from one text: a line `zone name` stands before each one's.
    pub fn read_all(text: &str) -> Result<Vec<(String, Carries)>, String> {
        if text.is_empty() {
            return Ok(Vec::new());
        }
        let Some(first) = text.strip_prefix("zone ") else {
            return Ok(vec![(String::new(), Carries::read(text)?)]);
        };
        let one = |one: &str| {
            let (name, rest) = one.split_once('\n').unwrap_or((one, ""));
            let carries = Carries::read(rest).map_err(|e| format!("{name}: {e}"))?;
            Ok((name.trim().to_string(), carries))
        };
        first.split("\nzone ").map(one).collect()
    }

    /// Finds the mover of each in the zone's own table. Gives the names of those that have none: they stay away.
    pub fn tie(&mut self, movers: &[Mover], keys: &[ClipKey]) -> Vec<String> {
        for c in &mut self.all {
            let is_it = |&i: &usize| {
                let at = pose(movers, keys, i, 0.0).pos;
                (movers[i].period - c.period).abs() < SAME[0] && at.distance(c.at) < SAME[1]
            };
            let Some(first) = (0..movers.len()).find(is_it) else {
                continue;
            };
            let mut at = first as i32;
            while let Some(m) = usize::try_from(at)
                .ok()
                .and_then(|i| movers.get(i))
                .filter(|_| c.chain.len() < 8)
            {
                let own = keys
                    .get(m.first_key as usize..(m.first_key + m.key_count) as usize)
                    .unwrap_or(&[]);
                let parent = if m.parent < 0 {
                    -1
                } else {
                    c.chain.len() as i32 + 1
                };
                c.chain.push(Mover {
                    parent,
                    first_key: c.keys.len() as u32,
                    ..*m
                });
                c.keys.extend_from_slice(own);
                at = m.parent;
            }
            c.reach = c.reaches();
        }
        let lost = self
            .all
            .iter()
            .filter(|c| c.chain.is_empty())
            .map(|c| c.name.clone())
            .collect();
        self.all.retain(|c| !c.chain.is_empty());
        lost
    }

    /// The name of each, its round, and its place `seconds` after time 0 with the top of its box over that.
    pub fn list(&self, seconds: f64) -> Vec<(String, f32, Pose, [Vec3; 2])> {
        self.all
            .iter()
            .map(|c| (c.name.clone(), c.period, c.pose(seconds), [c.min, c.max]))
            .collect()
    }
}

fn numbers<'a>(words: impl Iterator<Item = &'a str>) -> Option<Vec<f32>> {
    words
        .map(|w| w.parse().ok().filter(|n: &f32| n.is_finite()))
        .collect()
}

impl Carrier {
    fn pose(&self, seconds: f64) -> Pose {
        pose(&self.chain, &self.keys, 0, seconds)
    }

    /// Between two keys it goes straight, so the keys say how far it gets.
    fn reaches(&self) -> [Vec3; 2] {
        let mut round = self.min.abs().max(self.max.abs()).length();
        let last = self.chain.len() - 1;
        for (i, m) in self.chain.iter().enumerate() {
            let keys = &self.keys[m.first_key as usize..][..m.key_count as usize];
            let wave = (Vec3::from(m.wave_axis) * m.wave_metres).abs();
            let at = || keys.iter().map(|k| Vec3::from(k.pos));
            if i < last {
                round += at().map(|p| p.length()).fold(0.0, f32::max) + wave.length();
            } else {
                let wide = wave + Vec3::splat(round + 0.1);
                let low = at().reduce(Vec3::min).unwrap_or_default();
                return [
                    low - wide,
                    at().reduce(Vec3::max).unwrap_or_default() + wide,
                ];
            }
        }
        [Vec3::ZERO; 2]
    }
}

impl Pages {
    /// What carries people in a zone, which stays from then on.
    pub fn put_carries(&mut self, zone: u32, carries: Carries) {
        self.carries.retain(|c| c.0 != zone);
        self.carries.push((zone, carries));
    }
    /// What carries people there, if that is known.
    pub fn carries(&self, zone: u32) -> Option<&Carries> {
        self.carries.iter().find(|c| c.0 == zone).map(|c| &c.1)
    }
    /// The clock that movers go by, as in the picture. Say it before each `go`: it is the time at that one's end.
    pub fn set_time(&mut self, seconds: f64) {
        self.moves = Some(Moves { seconds });
    }

    /// Where one of a zone is at the time last set, by its `On::number`, in the zone's own metres.
    pub fn deck(&self, zone: u32, number: usize) -> Option<Pose> {
        let c = self.carries(zone)?.all.get(number)?;
        Some(c.pose(self.moves?.seconds))
    }

    fn carrier(&self, on: On) -> Option<&Carrier> {
        self.carries(on.zone)?.all.get(on.number())
    }

    /// Each one that may be within `wide` of a line.
    fn awake(&self, near: &[Near], line: &Line, f: &mut dyn FnMut(On, &Carrier)) {
        if self.carries.is_empty() {
            return;
        }
        for n in near {
            let Some((_, all)) = self.carries.iter().find(|c| c.0 == n.zone) else {
                continue;
            };
            let own = Line {
                from: line.from - n.at,
                ..*line
            };
            for (i, c) in all.all.iter().enumerate() {
                if own.meets(c.reach[0], c.reach[1], 1.0) {
                    f(
                        On {
                            zone: n.zone,
                            at: n.at,
                            index: i as u16,
                        },
                        c,
                    );
                }
            }
        }
    }

    /// Every triangle of a mover that `line` may meet at that time.
    pub(crate) fn moving(
        &self,
        moves: Moves,
        near: &[Near],
        line: &Line,
        f: &mut dyn FnMut(On, Tri),
    ) {
        self.awake(near, line, &mut |on, c| {
            let p = c.pose(moves.seconds);
            let (back, at) = (p.turn.inverse(), p.pos + on.at);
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
            if !own.meets(c.min, c.max, 1.0) {
                return;
            }
            for ((t, both, kind), b) in c.tris.iter().zip(&c.boxes) {
                if own.meets(b[0], b[1], 1.0) {
                    f(on, (t.map(|q| p.turn * q + at), *both, *kind));
                }
            }
        });
    }
}

impl Touch {
    /// What a body meets first on its way, of what stands still and of what moves.
    pub fn sweep(&self, near: &[Near], body: &Body, from: Vec3, way: Vec3) -> Option<Hit> {
        self.here().sweep(near, body, from, way)
    }
}

impl Here<'_> {
    /// Without what moves.
    pub fn still(self) -> Self {
        Self {
            sees: Sees::Still,
            ..self
        }
    }
    pub fn movers(self) -> Self {
        Self {
            sees: Sees::Movers,
            ..self
        }
    }
    /// At the end of a step after which `rest` seconds are left over. What is shown lies as far before that as the
    /// last step is long, and so just where the picture has the movers.
    pub fn at_rest(self, rest: f32) -> Self {
        let moves = self.moves.map(|m| Moves {
            seconds: m.seconds + (STEP - rest) as f64,
        });
        Self { moves, ..self }
    }
    pub fn sweep(self, near: &[Near], body: &Body, from: Vec3, way: Vec3) -> Option<Hit> {
        let still = self.sees != Sees::Movers;
        let mut best = still
            .then(|| self.pages.sweep(near, body, from, way))
            .flatten();
        let Some(moves) = self.moves.filter(|_| self.sees != Sees::Still) else {
            return best;
        };
        let wide = body.half.abs() + Vec3::splat(body.radius + 0.001);
        let mut most = best.map_or(1.0, |h| h.part);
        self.pages
            .moving(moves, near, &Line { from, way, wide }, &mut |on, tri| {
                if let Some(h) = body.meets(from, way, tri, &mut most) {
                    best = Some(Hit { on: Some(on), ..h });
                }
            });
        best
    }
    /// Whether a surface of a mover goes through a body there, whichever side of it shows.
    fn is_in_mover(self, near: &[Near], body: &Body, at: Vec3) -> bool {
        let Some(moves) = self.moves else {
            return false;
        };
        let line = Line {
            from: at,
            way: Vec3::ZERO,
            wide: body.half.abs() + Vec3::splat(body.radius),
        };
        let mut is_in = false;
        self.pages.moving(moves, near, &line, &mut |_, (tri, ..)| {
            is_in = is_in || body.is_in(at, tri, TOUCHES);
        });
        is_in
    }
    /// Whether a mover may come here at any time.
    pub fn has_movers(self, near: &[Near], at: Vec3) -> bool {
        let mut has = false;
        let line = Line {
            from: at,
            way: Vec3::ZERO,
            wide: Vec3::splat(3.0),
        };
        if self.moves.is_some() {
            self.pages.awake(near, &line, &mut |_, _| has = true);
        }
        has
    }
}

/// What carries one body, on foot or on the board. Its speed counts from the carrier as long as there is one.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Carried {
    on: Option<On>,
    /// The mover that was last seen under it.
    pub under: Option<On>,
    /// The carrier's time when the body was last put in its place on it.
    seconds: f64,
    /// Metres a second of the carrier at that place.
    speed: Vec3,
    /// The height at which it last stood on it, in the carrier's own metres, and seconds in the air since.
    stood: f32,
    air: f32,
    /// In the air after it has left one: the speed that the air seems to have.
    pub drift: Vec3,
    /// Movers go through it in this step, and it has been squeezed for so many.
    through: bool,
    /// It rides under something so low that its head is in it. Then that gives way, or it would be pressed through
    /// what carries it.
    low: bool,
    /// It sinks past something that its carrier passes through too.
    past: bool,
    /// It has just stepped onto such a thing, and goes on with its carrier instead.
    onto: bool,
    squeezed: u8,
    /// Movers are near.
    pub awake: bool,
    /// Radians by which it was turned, and metres by which it was lifted, since somebody set them to 0.
    pub turned: f32,
    pub lifted: f32,
}

/// How something carries somebody, for whoever steps from their feet onto the board on it, or back.
/// With the part of a step that is still to be shown: the carrier goes on in a picture that has no step, too.
#[derive(Clone, Copy, Debug)]
pub struct Ride {
    pub(crate) carried: Carried,
    pub(crate) rest: f32,
    /// From the place that it tells of itself to where it was before its last step, and after that.
    pub(crate) last: [Vec3; 2],
}

/// A way from one place on a mover to where that is now.
#[derive(Clone, Copy, Debug)]
pub(crate) struct By(Pose, Pose);
impl By {
    pub fn of(&self, p: Vec3) -> Vec3 {
        self.1.pos + self.1.turn * (self.0.turn.inverse() * (p - self.0.pos))
    }
    pub fn turn(&self, v: Vec3) -> Vec3 {
        self.1.turn * (self.0.turn.inverse() * v)
    }
    pub fn yaw(&self) -> f32 {
        let f = self.turn(Vec3::Z);
        f.x.atan2(f.z)
    }
}

impl Carried {
    pub fn is_on(&self) -> bool {
        self.on.is_some()
    }
    pub fn on(&self) -> Option<On> {
        self.on
    }

    /// Counts its places from another point, `by` away from the old one.
    pub fn shift(&mut self, by: Vec3) {
        for on in [&mut self.on, &mut self.under].into_iter().flatten() {
            on.at -= by;
        }
    }

    /// Without the movers while they go through it.
    pub fn seen<'a>(&self, touch: Here<'a>) -> Here<'a> {
        match (self.through, self.low) {
            (true, _) => touch.still(),
            (_, true) => touch.movers(),
            _ => touch,
        }
    }

    fn by(&self, touch: Here, near: &[Near], on: On, from: f64, to: f64) -> Option<By> {
        near.iter()
            .find(|n| n.zone == on.zone && n.at.distance_squared(on.at) < 1.0)?;
        let c = touch.pages.carrier(on)?;
        let at = |s: f64| {
            let p = c.pose(s);
            Pose {
                pos: p.pos + on.at,
                ..p
            }
        };
        Some(By(at(from), at(to)))
    }

    /// Nothing carries it any more, and it keeps nothing of that speed.
    pub fn lets_go(&mut self) {
        (self.on, self.under) = (None, None);
        (self.speed, self.drift) = (Vec3::ZERO, Vec3::ZERO);
        (self.low, self.past, self.onto) = (false, false, false);
    }

    /// It holds on to something, or a wall is in the way, and it can't be pushed on: movers go through it until it is
    /// free.
    pub fn is_held_back(&mut self) {
        (self.through, self.squeezed) = (true, SQUEEZES);
    }

    /// Before a step: moves the body on with what carries it, and out of the way of what comes at it. `middle` is the
    /// height of its middle over `feet`. Gives how all that is fixed to the carrier has moved.
    pub fn along(
        &mut self,
        touch: Here,
        near: &[Near],
        body: &Body,
        middle: Vec3,
        feet: &mut Vec3,
    ) -> Option<By> {
        self.awake = touch.has_movers(near, *feet);
        let Some(moves) = touch.moves else {
            self.on = None;
            return None;
        };
        let (was, now) = (self.seconds, moves.seconds);
        self.seconds = now;
        let mut by = None;
        let (mut rose, mut sinks) = (self.low, false);
        let mut passes = false;
        if let Some(on) = self.on {
            // Backwards too: the clock may be put right.
            let passed = (now - was) as f32;
            let long = passed.abs();
            let found = self.by(touch, near, on, was, now);
            let goes = found.map(|b| b.of(*feet) - *feet);
            match (found, goes) {
                (Some(b), Some(way)) if way.length() < FASTEST * long + 0.5 => {
                    if long > 1e-4 {
                        self.speed = way / passed;
                    }
                    self.turned += b.yaw();
                    self.lifted += way.y;
                    rose |= way.y > 0.0;
                    sinks = way.y < 0.0;
                    let ahead = now + SEES_AHEAD as f64;
                    let rises = self.by(touch, near, on, now, ahead);
                    let is_in_it = || {
                        let out = touch.still().out_of(near, body, *feet + middle + way);
                        out.length() > TOUCHES
                    };
                    passes = sinks
                        && long <= PAUSE
                        && (self.past && is_in_it()
                            || self.onto
                            || self.is_in_its_way(touch, near, body, *feet + middle, way, on)
                                && self.goes_on(touch, near, body, *feet + middle, on));
                    *feet = if long > PAUSE || passes {
                        *feet + way
                    } else {
                        past(touch.still(), near, body, *feet + middle, way) - middle
                    };
                    if let Some(rises) = rises.filter(|_| rose && long <= PAUSE) {
                        let up = rises.of(*feet) - *feet;
                        *feet += gives_way(touch, near, body, *feet + middle, up, on) * long;
                    }
                    if long <= PAUSE && !passes {
                        *feet += self.steps_in(touch, near, body, *feet + middle, on) * long;
                    }
                    by = Some(b);
                }
                // It has jumped back to the beginning of its way, or its zone is gone.
                _ => (self.on, self.speed) = (None, Vec3::ZERO),
            }
        }
        (self.past, self.onto) = (passes, false);
        self.low = passes
            || rose && self.on.is_some() && {
                let (still, at) = (touch.still(), *feet + middle);
                let out = still.out_of(near, body, at);
                // On the way down again the head is free first, and the landing may still be in the way: it would
                // lift them off.
                let lands = self.low && sinks;
                // However little it is: a slow lift would press the head against it step by step, and be stopped.
                is_ceiling(out)
                    || out.length() > TOUCHES && lands
                    || out != Vec3::ZERO && is_overhead(still, near, body, at)
            };
        let out = if self.awake {
            touch.movers().out_of(near, body, *feet + middle)
        } else {
            Vec3::ZERO
        };
        // Halfway through a mover the ways out to its sides may cancel. It is still in them then, and would throw them
        // out through a wall, or take them along.
        self.through = out.length() > TOUCHES
            || self.squeezed >= SQUEEZES && touch.is_in_mover(near, body, *feet + middle);
        if self.through && self.squeezed < SQUEEZES {
            // So far in one step they may be behind a wall, where nothing is in the way any more.
            let jumps = out.length() > body.radius
                && (touch.still().sweep(near, body, *feet + middle, out)).is_some();
            if jumps {
                self.is_held_back();
            } else {
                *feet = past(touch.still(), near, body, *feet + middle, out) - middle;
                let left = touch.movers().out_of(near, body, *feet + middle);
                self.through = left.length() > SQUEEZED;
                self.squeezed += 1;
            }
        }
        if !self.through {
            self.squeezed = 0;
        }
        by
    }

    /// Whether the carrier soon goes down so far that a body on it is free of what stands still there.
    fn goes_on(&self, touch: Here, near: &[Near], body: &Body, at: Vec3, on: On) -> bool {
        let now = self.seconds;
        GOES_ON_IN.iter().any(|&s| {
            self.by(touch, near, on, now, now + s).is_some_and(|b| {
                let to = b.of(at);
                to.y - at.y < -GOES_ON && touch.still().out_of(near, body, to).length() <= TOUCHES
            })
        })
    }

    /// Whether the body, which is carried down, has stepped onto something that its carrier passes through.
    fn steps_onto(&self, touch: Here, near: &[Near], feet: Vec3) -> bool {
        let Some(on) = self
            .on
            .filter(|_| self.under.is_none() && touch.moves.is_some())
        else {
            return false;
        };
        let body = crate::walker::body();
        let at = feet + Vec3::Y * (body.half.y + body.radius);
        let now = self.seconds;
        let way = self.by(touch, near, on, now, now + STEP as f64);
        let way = way.map_or(Vec3::ZERO, |b| b.of(at) - at);
        way.y < 0.0
            && self.is_in_its_way(touch, near, &body, at, way, on)
            && self.goes_on(touch, near, &body, at, on)
    }

    /// Whether what stands still and stops the body on its way down is in the way of its carrier too.
    fn is_in_its_way(
        &self,
        touch: Here,
        near: &[Near],
        body: &Body,
        at: Vec3,
        way: Vec3,
        on: On,
    ) -> bool {
        if way.y > -0.7 * way.length() {
            return false;
        }
        // From a little higher, as it may touch that already, and a little further than it goes.
        let from = at + Vec3::Y * HIGHER;
        let down = way - Vec3::Y * (HIGHER + TOUCHES);
        let hit = touch.still().sweep(near, body, from, down);
        let Some(hit) = hit.filter(|h| h.normal.y > 0.0) else {
            return false;
        };
        touch.pages.carrier(on).is_some_and(|c| {
            let pose = c.pose(self.seconds);
            let p = pose.turn.inverse() * (hit.point - on.at - pose.pos);
            let edge = Vec3::splat(TOUCHES);
            let (min, max) = (c.min + edge, c.max - edge);
            (min.x..max.x).contains(&p.x) && (min.z..max.z).contains(&p.z)
        })
    }

    /// Metres a second to the side, further onto the floor of a lift that is about to go down, for whoever would stay
    /// on the edge of a landing, or on a rock that reaches into the lift where it comes to rest.
    fn steps_in(&self, touch: Here, near: &[Near], body: &Body, at: Vec3, on: On) -> Vec3 {
        let still = touch.still();
        let now = self.seconds;
        let after = |s: f32| {
            let b = self.by(touch, near, on, now, now + s as f64);
            b.map_or(Vec3::ZERO, |b| b.of(at) - at)
        };
        let down = after(SEES_AHEAD);
        if down.y > -OVER || down.y > -0.7 * down.length() {
            return Vec3::ZERO;
        }
        // Where it comes to rest its floor may lie a little under the one there.
        let down = down * (1.0 - SILL / down.length());
        let hit = still.sweep(near, body, at, down);
        let Some(hit) = hit.filter(|h| h.normal.y > 0.0) else {
            return Vec3::ZERO;
        };
        let Some(c) = touch.pages.carrier(on) else {
            return Vec3::ZERO;
        };
        let pose = c.pose(now);
        let own = |p: Vec3| pose.turn.inverse() * (p - on.at - pose.pos);
        let inside = |p: Vec3, edge: f32| {
            let p = own(p);
            (c.min.x + edge..c.max.x - edge).contains(&p.x)
                && (c.min.z + edge..c.max.z - edge).contains(&p.z)
        };
        // What it passes through itself they pass too, if they are free after that.
        let ends = still.out_of(near, body, at + down);
        if !inside(at, 0.0) || inside(hit.point, TOUCHES) && ends.length() <= TOUCHES {
            return Vec3::ZERO;
        }
        let foot = Body::ball(0.05);
        let low = Vec3::Y * -(body.half.y + body.radius + 0.6);
        let half = body.half.y + body.radius;
        let chest = Body::capsule(body.radius, half);
        let goes = |to: &Vec3| {
            let floor = touch.movers().sweep(near, &foot, at + *to, low);
            floor.is_some_and(|h| h.on == Some(on))
                && still.sweep(near, body, at + *to, down).is_none()
                && touch
                    .sweep(near, &chest, at - Vec3::Y * (half * 0.5 - SILL), *to)
                    .is_none()
        };
        let ways = [Vec3::X, Vec3::NEG_X, Vec3::Z, Vec3::NEG_Z];
        let mut all = STEPS_IN.iter().flat_map(|&far| ways.map(|w| w * far));
        let to = all.find(goes).unwrap_or(Vec3::ZERO);
        let far = hit.part * down.length();
        let mut soon = (1..=8).map(|i| SEES_AHEAD * i as f32 / 8.0);
        let left = soon.find(|&s| -after(s).y > far).unwrap_or(SEES_AHEAD);
        let fast = to.length() / left;
        to.normalize_or_zero() * fast.clamp(GIVES_WAY[0], MOST_IN)
    }

    /// After a step: what the body stands on now, or that it is in the air. `floats` says that nothing but gravity
    /// holds it there. Changes `velocity` to count from the new carrier, or from the world.
    pub fn after(
        &mut self,
        touch: Here,
        near: &[Near],
        feet: Vec3,
        stands: bool,
        floats: bool,
        velocity: &mut Vec3,
    ) {
        let own = |on: On| {
            let c = touch.pages.carrier(on)?;
            let p = c.pose(self.seconds);
            Some((p.turn.inverse() * (feet - on.at - p.pos), c.min, c.max))
        };
        if stands {
            // On its way past something it still rides.
            self.onto = !self.past && self.steps_onto(touch, near, feet);
            let under = if self.past || self.onto {
                self.on
            } else {
                self.under
            };
            let under = under.filter(|_| touch.moves.is_some());
            self.drift = Vec3::ZERO;
            if under != self.on {
                *velocity += self.speed.with_y(0.0);
                self.speed = Vec3::ZERO;
                if let Some(on) = under
                    && let Some(b) =
                        self.by(touch, near, on, self.seconds - STEP as f64, self.seconds)
                {
                    let speed = (feet - By(b.1, b.0).of(feet)) / STEP;
                    self.speed = if speed.length() < FASTEST {
                        speed
                    } else {
                        Vec3::ZERO
                    };
                    *velocity -= self.speed.with_y(0.0);
                }
                self.on = under;
            }
            if let Some((p, ..)) = self.on.and_then(own) {
                (self.stood, self.air) = (p.y, 0.0);
            }
            return;
        }
        let Some(on) = self.on else { return };
        self.air += STEP;
        let holds = own(on).is_some_and(|(p, min, max)| {
            let wide = Vec3::new(BESIDE, 0.0, BESIDE);
            let (low, high) = (
                (min - wide).with_y(self.stood - BELOW),
                (max + wide).with_y(self.stood + ABOVE),
            );
            p.cmpgt(low).all() && p.cmplt(high).all()
        });
        if !floats || !holds || self.air > FLOATS {
            *velocity += self.speed.with_y(self.speed.y.min(THROWS));
            self.drift = self.speed.with_y(0.0);
            (self.on, self.speed) = (None, Vec3::ZERO);
        }
    }
}

/// By how much at most a wall gives back in one step what was pressed into it, in metres.
const PRESSED: f32 = 0.1;

fn is_ceiling(out: Vec3) -> bool {
    out.length() > TOUCHES && out.y < -0.7 * out.length()
}

/// Whether something is over the middle of a body that stands there, and not only beside its head: at the edge of a
/// beam the way out leads to the side.
fn is_overhead(touch: Here, near: &[Near], body: &Body, at: Vec3) -> bool {
    let head = Body::ball(body.radius * 0.5);
    // What it only just touches counts too, or the way out would lead to the side for a step.
    let up = Vec3::Y * (body.half.y + body.radius - head.radius + 2.0 * TOUCHES);
    touch.sweep(near, &head, at, up).is_some()
}

/// Metres a second to the side, out from under a beam that the head would go into on the next `up` metres. Only as
/// far as the floor of the lift goes.
fn gives_way(touch: Here, near: &[Near], body: &Body, at: Vec3, up: Vec3, on: On) -> Vec3 {
    let still = touch.still();
    let Some(hit) = (up.y > 0.001)
        .then(|| still.sweep(near, body, at, up))
        .flatten()
        .filter(|h| h.normal.y < -0.2)
    else {
        return Vec3::ZERO;
    };
    // The head may be in it already.
    let half = body.half.y + body.radius;
    let chest = Body::capsule(body.radius, half);
    // Over a sill in the floor of the lift.
    let low = at - Vec3::Y * (half * 0.5 - SILL);
    let foot = Body::ball(0.05);
    let goes = |to: &Vec3| {
        let down = Vec3::Y * -(half + 0.6);
        let floor = touch.movers().sweep(near, &foot, at + *to, down);
        floor.is_some_and(|h| h.on == Some(on))
            && still.sweep(near, body, at + *to, up).is_none()
            && touch.sweep(near, &chest, low, *to).is_none()
    };
    let ways = [Vec3::X, Vec3::NEG_X, Vec3::Z, Vec3::NEG_Z];
    let mut all = ASIDE.iter().flat_map(|&far| ways.map(|w| w * far));
    let to = all.find(goes).unwrap_or(Vec3::ZERO);
    let fast = to.length() / (hit.part * SEES_AHEAD).max(STEP);
    to.normalize_or_zero() * fast.clamp(GIVES_WAY[0], GIVES_WAY[1])
}

/// How far a body gets that something moves, past what stands still. At a lip it gives way to the side.
fn past(touch: Here, near: &[Near], body: &Body, from: Vec3, way: Vec3) -> Vec3 {
    let to = from + way;
    let out = touch.out_of(near, body, to);
    let rises = way.y > 0.5 * way.length();
    if out.length() <= TOUCHES || is_ceiling(out) || rises && is_overhead(touch, near, body, to) {
        return to;
    }
    if out.length() < body.radius && out.with_y(0.0).length() > 0.3 * out.length() {
        let aside = to + out;
        if touch.out_of(near, body, aside).length() <= TOUCHES {
            return aside;
        }
    }
    let kcc = KinematicCharacterController {
        offset: Absolute(crate::scene::SKIN),
        autostep: None,
        snap_to_ground: None,
        max_slope_climb_angle: std::f32::consts::PI,
        min_slope_slide_angle: 0.0,
        normal_nudge_factor: 0.00002,
        ..Default::default()
    };
    // Out of a wall that it was pressed into by a little. A floor that it comes up through would throw it far.
    let free = |at: Vec3| {
        let out = touch.out_of(near, body, at);
        if out.length() < PRESSED { at + out } else { at }
    };
    free(
        touch
            .control(near, body, free(from), way, &kcc, &mut |_| {})
            .to,
    )
}
