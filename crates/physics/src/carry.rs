//! What moves along a path and carries people: lifts, ferries, a whale.
//!
//! `name.carries` beside a zone holds a solid shape for each of them. Where they are follows from the clock alone, as
//! for the picture, so everybody meets them at the same place. Whoever stands on one is moved along with it before
//! each step, and walks, jumps and turns on it as on the ground. The world's own shapes always win: a mover pushes
//! nobody through them, and goes through whoever it squeezes.

use crate::aboard::meets;
use crate::body::{Body, Hit};
use crate::mover::{Pose, TRACK, pose};
use crate::pool::{Here, Near, Pages, Sees, Touch};
use crate::walk::{Line, Tri};
use crate::walker::STEP;
use format::solid::KINDS;
use format::{ClipKey, Mover};
use glam::{Quat, Vec3};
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
/// Whoever a lift carries up under a beam or down onto a ledge beside it gives way to that: so many seconds before, as
/// far to a side as this, and at least and at most at so many metres a second.
const SEES_AHEAD: f32 = 0.8;
const ASIDE: [f32; 5] = [0.15, 0.3, 0.45, 0.6, 0.8];
const GIVES_WAY: [f32; 2] = [0.5, 14.0];
/// It is a lift that goes down if it sinks so many metres in that time, and more than twice as far as it goes along.
const SINKS: f32 = 0.05;
/// A ledge is one that it goes past if it sinks so many metres below it, in so many times that time. Else it is the
/// ground that it ends on.
const PASSES: f32 = 0.6;
const DEEPER: u8 = 6;
/// Metres that they keep from a beam or a ledge as they give way to it. Whoever only just gets clear of an edge still
/// hangs on it by the last millimetres.
const ROOM: f32 = 0.02;
/// So many seconds before a beam or a ledge meets them, their own will leads them into it no more.
const HOLDS: f32 = 0.25;
/// And only on a lift that goes at least so many metres a second: whoever leaves it while it rests is free to.
const MOVES: f32 = 0.1;
/// Metres above their feet at which somebody still steps onto such a ledge.
const STEPS_UP: f32 = 0.5;

/// A lift rests at a stop for so many seconds or longer. What waits for less can't be waited for.
const RESTS: f32 = 2.0;
/// It hasn't moved while it is within so many metres, and stops that lie this far apart are two.
const STILL: f32 = 0.02;
const APART: f32 = 1.0;
/// Somebody waits at a stop who is so near the deck to the side, and so far under its underside or over that.
const WAITS: f32 = 3.0;
const HIGH: [f32; 2] = [-1.0, 2.5];

/// A place where a lift rests, for somebody who waits there or stands on it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stop {
    /// Where the deck's own middle is as long as it rests, counted as `Near::at`.
    pub at: Vec3,
    /// It is there now, and goes on in so many seconds. If not, it comes in so many.
    pub here: bool,
    pub seconds: f32,
}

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
    /// What the camera meets, instead of what bodies do.
    pub sight: bool,
    /// Which places of the ships that people steer: see `Ships::version`. 0: they don't matter here.
    pub ships: u32,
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
    /// What the camera meets, if that is something else: triangles, the box round each, and round all.
    sight: Option<Sight>,
    /// Its mover, then whatever carries that, and their keys. None before `tie`.
    chain: Vec<Mover>,
    keys: Vec<ClipKey>,
    /// All that it ever reaches.
    reach: [Vec3; 2],
    /// Where it rests, and from when to when, in parts of its round. One that goes on over the round's end begins
    /// below 0.
    rests: Vec<([f32; 2], Pose)>,
}

type Sight = (Vec<Tri>, Vec<[Vec3; 2]>, [Vec3; 2]);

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
    /// - `sight-points` and `sight-faces`, the same: what the camera meets of it, if that is something else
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
                "points" | "sight-points" => {
                    let n = numbers(rest.split_ascii_whitespace()).ok_or_else(odd)?;
                    let (three, []) = n.as_chunks::<3>() else {
                        return Err(odd());
                    };
                    points = three.iter().map(|p| Vec3::from_array(*p) * 0.01).collect();
                }
                "faces" | "sight-faces" => {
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
                        let round = [a.min(b).min(z), a.max(b).max(z)];
                        if what == "faces" {
                            c.tris.push((t, both, kind));
                            c.boxes.push(round);
                        } else {
                            let (tris, boxes, ends) =
                                c.sight.get_or_insert((vec![], vec![], round));
                            tris.push((t, both, kind));
                            boxes.push(round);
                            *ends = [ends[0].min(round[0]), ends[1].max(round[1])];
                        }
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
            c.rests = c.stops();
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

    /// Where a lift rests on its round. Nothing for what never rests, never leaves, turns or is carried itself, and nothing
    /// for what goes further aside than up: a train, a ferry or a cart isn't a lift, though it rests at stops, too.
    fn stops(&self) -> Vec<([f32; 2], Pose)> {
        let [m] = &self.chain[..] else {
            return Vec::new();
        };
        if m.kind != TRACK || m.period <= 0.0 || m.wave_metres != 0.0 || m.spin_turns != 0.0 {
            return Vec::new();
        }
        let at = || self.keys.iter().map(|k| Vec3::from(k.pos));
        let low = at().reduce(Vec3::min).unwrap_or_default();
        let goes = at().reduce(Vec3::max).unwrap_or_default() - low;
        if goes.with_y(0.0).length() > goes.y {
            return Vec::new();
        }
        let mut all: Vec<([f32; 2], Pose)> = Vec::new();
        for k in &self.keys {
            let p = Pose {
                turn: Quat::from_array(k.rot),
                pos: k.pos.into(),
            };
            match all.last_mut() {
                Some((when, at)) if at.pos.distance(p.pos) < STILL => when[1] = k.time,
                _ => all.push(([k.time; 2], p)),
            }
        }
        // The rest at the end of a round goes on at its beginning.
        if let [first, .., last] = &mut all[..]
            && first.1.pos.distance(last.1.pos) < STILL
        {
            first.0[0] = last.0[0] - 1.0;
            all.pop();
        }
        all.retain(|(when, _)| (when[1] - when[0]) * m.period >= RESTS);
        let leaves = |a: &([f32; 2], Pose)| a.1.pos.distance(all[0].1.pos) > APART;
        if all.iter().any(leaves) {
            all
        } else {
            Vec::new()
        }
    }

    /// Between two keys it goes straight, so the keys say how far it gets.
    fn reaches(&self) -> [Vec3; 2] {
        let mut round = self.min.abs().max(self.max.abs()).length();
        if let Some((.., [min, max])) = &self.sight {
            round = round.max(min.abs().max(max.abs()).length());
        }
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
        self.moves = Some(Moves {
            seconds,
            sight: false,
            ships: 0,
        });
        self.travel();
    }

    /// Where one of a zone is at the time last set, by its `On::number`, in the zone's own metres.
    pub fn deck(&self, zone: u32, number: usize) -> Option<Pose> {
        self.deck_then(zone, number as u16, self.moves?.seconds)
    }
    pub(crate) fn deck_then(&self, zone: u32, number: u16, seconds: f64) -> Option<Pose> {
        Some(self.carries(zone)?.all.get(number as usize)?.pose(seconds))
    }
    /// The time last set.
    pub(crate) fn time(&self) -> Option<f64> {
        self.moves.map(|m| m.seconds)
    }
    /// The stop of a lift at which somebody waits whose feet are there, or on whose deck they stand while it rests:
    /// the nearest, and of several lifts that share it the one that is there or comes next. It follows from the
    /// clock, so everybody sees the same.
    pub fn stop_at(&self, near: &[Near], feet: Vec3) -> Option<Stop> {
        let seconds = self.moves?.seconds;
        let mut best: Option<([i32; 2], Stop)> = None;
        for n in near {
            for c in self.carries(n.zone).map_or(&[][..], |c| &c.all) {
                for ([from, to], p) in &c.rests {
                    let at = p.pos + n.at;
                    let own = p.turn.inverse() * (feet - at);
                    let off = (own - own.clamp(c.min, c.max)).with_y(0.0).length();
                    let high = own.y - c.min.y;
                    if off > WAITS || high < HIGH[0] || high > HIGH[1] {
                        continue;
                    }
                    let m = &c.chain[0];
                    let period = m.period as f64;
                    let now = (seconds / period + m.phase as f64).rem_euclid(1.0) as f32;
                    let now = if now - 1.0 >= *from { now - 1.0 } else { now };
                    let here = (*from..*to).contains(&now);
                    let part = if here {
                        to - now
                    } else {
                        (from - now).rem_euclid(1.0)
                    };
                    let stop = Stop {
                        at,
                        here,
                        seconds: part * m.period,
                    };
                    // Within a quarter of a metre they are equally near.
                    let rank = [(off * 4.0).round() as i32, i32::from(!here)];
                    let is_better =
                        best.is_none_or(|(r, b)| rank < r || rank == r && stop.seconds < b.seconds);
                    if is_better {
                        best = Some((rank, stop));
                    }
                }
            }
        }
        best.map(|b| b.1)
    }

    /// How many a zone has, the box round one of them, and its triangles, both in its own metres.
    pub(crate) fn decks(&self, zone: u32) -> usize {
        self.carries(zone).map_or(0, |c| c.all.len())
    }
    pub(crate) fn deck_box(&self, zone: u32, number: u16) -> Option<[Vec3; 2]> {
        let c = self.carries(zone)?.all.get(number as usize)?;
        Some([c.min, c.max])
    }
    pub(crate) fn deck_shape(&self, zone: u32, number: u16) -> &[Tri] {
        let c = self.carries(zone).and_then(|c| c.all.get(number as usize));
        c.map_or(&[], |c| &c.tris)
    }

    fn carrier(&self, on: On) -> Option<&Carrier> {
        self.carries(on.zone)?.all.get(on.number())
    }
    /// Where one is at a time, counted as `Near::at`, and the box round its shape.
    fn place(&self, on: On, seconds: f64) -> Option<(Pose, [Vec3; 2])> {
        if on.is_ship() {
            let pose = self.ships.pose(on.index, seconds)?;
            return Some((pose, [self.ships.min, self.ships.max]));
        }
        let c = self.carrier(on)?;
        let p = c.pose(seconds);
        let pos = p.pos + on.at;
        Some((Pose { pos, ..p }, [c.min, c.max]))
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
            let (shape, round) = match c.sight.as_ref().filter(|_| moves.sight) {
                Some((tris, boxes, round)) => ((&tris[..], &boxes[..]), *round),
                None => ((&c.tris[..], &c.boxes[..]), [c.min, c.max]),
            };
            meets(shape, round, (p.turn, p.pos + on.at), line, &mut |t| {
                f(on, t)
            });
        });
        self.on_decks(moves.seconds, near, line, f);
        if moves.ships == 0 {
            return;
        }
        let all = &self.ships;
        for (on, p) in all.each(moves.seconds) {
            let (shape, round) = ((&all.tris[..], &all.boxes[..]), [all.min, all.max]);
            meets(shape, round, (p.turn, p.pos), line, &mut |t| f(on, t));
        }
    }
}

impl Touch {
    /// What a body meets first on its way, of what stands still and of what moves.
    pub fn sweep(&self, near: &[Near], body: &Body, from: Vec3, way: Vec3) -> Option<Hit> {
        self.here().sweep(near, body, from, way)
    }
    /// The same for the camera. It looks between bars that hold a body, and doesn't go up through a roof that is
    /// solid for nobody.
    pub fn looks(&self, near: &[Near], body: &Body, from: Vec3, way: Vec3) -> Option<Hit> {
        let here = self.here();
        let moves = here.moves.map(|m| Moves { sight: true, ..m });
        Here { moves, ..here }.sweep(near, body, from, way)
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
    /// Without the ships that people steer: those go through each other.
    pub fn without_ships(self) -> Self {
        let moves = self.moves.map(|m| Moves { ships: 0, ..m });
        Self { moves, ..self }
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
            ..m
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
    pub(crate) fn is_in_mover(self, near: &[Near], body: &Body, at: Vec3) -> bool {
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
        if let Some(moves) = self.moves {
            self.pages.awake(near, &line, &mut |_, _| has = true);
            has |= moves.ships != 0 && self.pages.ships.is_near(at);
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
    /// Where the carrier was then. What a ship's place at that time is changes when more is known of it.
    place: Option<Pose>,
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
    squeezed: u8,
    /// The way on which it gives way to something that is about to meet it, along x and along z.
    aside: Vec3,
    /// Where its own will leads, and how far it may get by itself in this step.
    pub wants: Vec3,
    pub leads: Vec3,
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
            if !on.is_ship() {
                on.at -= by;
            }
        }
        if let Some(p) = &mut self.place {
            p.pos -= by;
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
        let is_there = |n: &Near| n.zone == on.zone && n.at.distance_squared(on.at) < 1.0;
        if !on.is_ship() && !near.iter().any(is_there) {
            return None;
        }
        let at = |s: f64| Some(touch.pages.place(on, s)?.0);
        Some(By(at(from)?, at(to)?))
    }

    /// Nothing carries it any more, and it keeps nothing of that speed.
    pub fn lets_go(&mut self) {
        (self.on, self.under) = (None, None);
        (self.speed, self.drift) = (Vec3::ZERO, Vec3::ZERO);
    }

    /// It holds on to something, or a wall is in the way, and it can't be pushed on: movers go through it until it is
    /// free.
    pub fn is_held_back(&mut self) {
        (self.through, self.squeezed) = (true, SQUEEZES);
    }

    /// Whether what moves pushed it into what doesn't, if only by a little: step by step that would be through a floor.
    /// Then movers go through it.
    pub fn is_pressed(&mut self, touch: Here, near: &[Near], body: &Body, at: Vec3) -> bool {
        let is_pressed = self.awake
            && !self.through
            && !self.low
            && touch.still().out_of(near, body, at).length() > TOUCHES;
        if is_pressed {
            self.is_held_back();
        }
        is_pressed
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
        self.aside = Vec3::ZERO;
        let Some(moves) = touch.moves else {
            self.on = None;
            return None;
        };
        let (was, now) = (self.seconds, moves.seconds);
        self.seconds = now;
        let mut by = None;
        let (mut rose, mut sinks) = (self.low, false);
        if let Some(on) = self.on {
            // Backwards too: the clock may be put right.
            let passed = (now - was) as f32;
            let long = passed.abs();
            let found = self.by(touch, near, on, was, now);
            let found = match (found, self.place) {
                (Some(By(_, is)), Some(p)) if on.is_ship() => Some(By(p, is)),
                _ => found,
            };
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
                    *feet = if long > PAUSE {
                        *feet + way
                    } else {
                        past(touch.still(), near, body, *feet + middle, way) - middle
                    };
                    if let Some(rises) = rises.filter(|_| long <= PAUSE) {
                        let goes = rises.of(*feet) - *feet;
                        let falls = goes.y < -SINKS.max(2.0 * goes.with_y(0.0).length());
                        // How deep it takes them at last, or at least a good way below where they are.
                        let (this, from) = (*self, *feet);
                        let deepest = || {
                            let later = (0..DEEPER).map(|i| ahead + (i as f32 * SEES_AHEAD) as f64);
                            later
                                .filter_map(|to| this.by(touch, near, on, now, to))
                                .map(|b| b.of(from).y - from.y)
                                .fold(0.0, f32::min)
                        };
                        // A post beside its way would brush off whoever is at its edge.
                        let passes = !on.is_ship() && goes.with_y(0.0).length() > 2.0 * goes.y.abs();
                        if rose || passes || falls && !on.is_ship() {
                            let at = *feet + middle;
                            let (way, soon) = gives_way(touch, near, body, at, goes, passes, &deepest, on);
                            let moves = if passes { self.speed.length() } else { self.speed.y.abs() } > MOVES;
                            if moves || self.wants.dot(way) >= 0.0 {
                                *feet += way * long;
                            }
                            if moves && soon {
                                self.aside = way.normalize_or_zero();
                            }
                            if moves && !rose && falls {
                                // Clear of the ledge isn't enough if the next step leads back over it.
                                let at = *feet + middle;
                                let meets = |to| {
                                    meets_ledge(touch.still(), near, body, at + to, goes, &deepest)
                                };
                                let [x, z] = [Vec3::X * self.leads.x, Vec3::Z * self.leads.z];
                                let mut held = [x, z].map(|to| to != Vec3::ZERO && meets(to));
                                if held == [false; 2] && x != Vec3::ZERO && z != Vec3::ZERO {
                                    held = [meets(x + z); 2];
                                }
                                for (to, _) in [x, z].iter().zip(held).filter(|h| h.1) {
                                    self.aside -= to.normalize_or_zero();
                                }
                            }
                        }
                    }
                    by = Some(b);
                    self.place = Some(b.1);
                }
                // It has jumped back to the beginning of its way, or its zone is gone.
                _ => (self.on, self.speed) = (None, Vec3::ZERO),
            }
        }
        self.low = rose && self.on.is_some() && {
            let (still, at) = (touch.still(), *feet + middle);
            let out = still.out_of(near, body, at);
            // On the way down again the head is free first, and the landing may still be in the way: it would lift them
            // off.
            let lands = self.low && sinks;
            is_ceiling(out)
                || out.length() > TOUCHES && (lands || is_overhead(still, near, body, at))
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

    /// The own will or speed of whoever gives way, without what leads back into it.
    pub fn keeps_out(&self, way: Vec3) -> Vec3 {
        let keeps = |way: f32, aside: f32| if way * aside < 0.0 { 0.0 } else { way };
        Vec3::new(
            keeps(way.x, self.aside.x),
            way.y,
            keeps(way.z, self.aside.z),
        )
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
            let (p, [min, max]) = touch.pages.place(on, self.seconds)?;
            Some((p.turn.inverse() * (feet - p.pos), min, max))
        };
        if stands {
            let under = self.under.filter(|_| touch.moves.is_some());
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
                    self.place = Some(b.1);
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
    let up = Vec3::Y * (body.half.y + body.radius - head.radius);
    touch.sweep(near, &head, at, up).is_some()
}

/// Metres a second to the side, and whether it is urgent: out from under a beam that the head would go into on the next
/// `up` metres, or off a ledge that the feet would stay on if that leads down, and at last to `deepest`. If it `passes`
/// things on its way to a side, then out of the way of a post there. Only as far as the floor of the lift goes.
#[allow(clippy::too_many_arguments, reason = "one place calls it")]
fn gives_way(
    touch: Here,
    near: &[Near],
    body: &Body,
    at: Vec3,
    up: Vec3,
    passes: bool,
    deepest: &dyn Fn() -> f32,
    on: On,
) -> (Vec3, bool) {
    let still = touch.still();
    // As tall as they are, and a little wider.
    let roomy = Body {
        half: body.half - body.half.normalize_or_zero() * ROOM,
        radius: body.radius + ROOM,
        ..*body
    };
    let meets = |h: &Hit| {
        if passes {
            return h.normal.dot(up.normalize_or_zero()) < -0.2;
        }
        h.normal.y * up.y.signum() < -0.2 && (up.y > 0.0 || deepest() < up.y * h.part - PASSES)
    };
    let Some(hit) = (passes || up.y.abs() > 0.001)
        .then(|| still.sweep(near, &roomy, at, up))
        .flatten()
        .filter(meets)
        // What a lift takes them close past is no reason to go: only what they themselves would meet.
        .filter(|_| !passes || still.sweep(near, body, at, up).is_some_and(|h| meets(&h)))
    else {
        return (Vec3::ZERO, false);
    };
    // The head may be in it already.
    let half = body.half.y + body.radius;
    let chest = Body::capsule(body.radius, half);
    let low = at - Vec3::Y * half * 0.5;
    let foot = Body::ball(0.05);
    let goes = |body: &Body, to: &Vec3| {
        let down = Vec3::Y * -(half + 0.6);
        let floor = touch.movers().sweep(near, &foot, at + *to, down);
        floor.is_some_and(|h| h.on == Some(on))
            && still.sweep(near, body, at + *to, up).is_none()
            && touch.sweep(near, &chest, low, *to).is_none()
    };
    let ways = [Vec3::X, Vec3::NEG_X, Vec3::Z, Vec3::NEG_Z];
    let all = || ASIDE.iter().flat_map(|&far| ways.map(|w| w * far));
    let to = (all().find(|to| goes(&roomy, to)))
        .or_else(|| all().find(|to| goes(body, to)))
        .unwrap_or(Vec3::ZERO);
    let left = hit.part * SEES_AHEAD;
    let fast = to.length() / left.max(STEP);
    let way = to.normalize_or_zero() * fast.clamp(GIVES_WAY[0], GIVES_WAY[1]);
    (way, left < HOLDS)
}

/// Whether a lift that goes `down` in the time that is looked ahead, and at last to `deepest`, takes somebody who is
/// there onto a ledge that it goes past, very soon or just now: as long as they could step up onto it.
fn meets_ledge(
    still: Here,
    near: &[Near],
    body: &Body,
    at: Vec3,
    down: Vec3,
    deepest: &dyn Fn() -> f32,
) -> bool {
    let way = Vec3::Y * (down.y * HOLDS / SEES_AHEAD - STEPS_UP);
    still
        .sweep(near, body, at + Vec3::Y * STEPS_UP, way)
        .filter(|h| h.normal.y > 0.2)
        .is_some_and(|h| deepest() < STEPS_UP + way.y * h.part - PASSES)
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
