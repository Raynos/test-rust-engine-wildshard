//! Everybody in sight, as a page draws them: a little in the past, between two moments that the server has
//! told. News comes 20 times a second at most, not always in order, sometimes twice and sometimes not at all.
//!
//! Whoever stands on a deck moves by its own axes here, so they stand still however fast it goes. Whoever draws them
//! puts them where they have that deck at that moment.

use crate::MOST_SEEN;
use crate::fleet::Berth;
use crate::say::News;
use crate::state::{Deck, Id, Stance, State, turn};

/// Milliseconds that others are behind at the least: two ticks. How much it is for each follows from how long
/// one had to wait for news of them lately, at most this much.
pub const LATE_MS: f64 = 100.0;
const LATEST_MS: f64 = 350.0;
/// Of whom nothing is known yet: they may be far, and told of only now and then.
const LATE_AT_FIRST_MS: f64 = 250.0;
/// A wait counts by this part at once, and is forgotten in about so many milliseconds.
const WAITS_COUNT: f64 = 0.6;
const FORGETS_MS: f64 = 4000.0;
/// By this part of the time that passes somebody's own time may run faster or slower to get there.
const BENDS: f64 = 0.08;
/// Without news somebody goes on as they went for so long, and slows down to a stand in so long.
const GOES_ON_MS: f64 = 250.0;
const SLOWS_MS: f64 = 500.0;
/// Others were told of for so long, but this one wasn't: they are gone, and the word of it got lost.
const FORGOTTEN_MS: f64 = 1500.0;
/// Nothing at all came for so long: nobody is there any more.
const SILENCE_MS: f64 = 5000.0;
/// When better news shows that the picture was wrong, most of the mistake is gone in three times this. But
/// nobody is drawn towards their place faster than so many metres a second, on top of how they move.
const MENDS_MS: f64 = 70.0;
const MENDS_AT: f32 = 20.0;
/// Two moments further apart than this have nothing between them.
const APART_MS: f64 = 700.0;
/// Nobody goes faster than this, in metres a second, so there is no way between two such moments.
const FASTEST: f32 = 75.0;
/// More metres than that at once are another place: there the body fades out and in, in so long each.
const LEAPS: f32 = 20.0;
const FADES_MS: f64 = 120.0;
/// How fast one falls, and the most radians a second in which a way goes on turning without news.
const GRAVITY: f32 = 22.0;
const TURNS: f32 = 1.5;
/// The server's clock seems to run up to so many milliseconds a second fast against ours before we believe
/// that the line has become slower. And so fast the picture's own time follows, or by this part of what is
/// missing if that is more. Beyond the last number it doesn't follow but jumps.
const CREEPS: f64 = 1.0;
const FOLLOWS: f64 = 20.0;
const FOLLOWS_PART: f64 = 0.3;
const CLOCK_JUMPS_MS: f64 = 1000.0;
/// Moments that are kept of each: enough for the latest at 20 a second.
const KEPT: usize = 12;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Person {
    pub id: Id,
    /// On a deck, `deck.feet` is as smooth as `feet` is elsewhere, and `yaw` and `velocity` fit its `turn`.
    pub state: State,
    /// By the newest word, and not as late as the rest: a wave is an answer. `state.stance` never says it.
    pub waves: bool,
    /// 0 to 1: how much of them is to be seen, while they come, go, or are suddenly somewhere else.
    pub shows: f32,
    /// Their flying ship, as smooth as they are.
    pub ship: Option<Berth>,
}

#[derive(Clone, Copy, Default)]
struct Track {
    id: Id,
    /// Oldest first, on the server's clock. All states in here are `inside`, and of the same deck.
    moments: [(f64, State); KEPT],
    many: usize,
    /// The last news in which they were.
    heard: f64,
    /// Milliseconds that they are behind, and how much it should be.
    late: f64,
    wants: f64,
    /// How they were drawn last, at which time of their own.
    drawn: Option<(f64, State)>,
    /// Metres and radians that the picture is off, since better news came. It shrinks in every picture.
    off: [f32; 3],
    off_yaw: f32,
    /// How much of them shows. While it is less than all: what they fade out as, before they fade in.
    shows: f32,
    ghost: Option<State>,
    goes: bool,
}

#[derive(Default)]
struct Clock {
    /// Ours less the server's, with the shortest way that a message had lately.
    ahead: Option<f64>,
    /// The same, as the picture uses it, and when it was last moved.
    shown: Option<(f64, f64)>,
    last: f64,
}
impl Clock {
    fn hear(&mut self, server: f64, here: f64) {
        let new = here - server;
        let crept = CREEPS * ((here - self.last) / 1000.0).clamp(0.0, 1.0);
        self.last = here;
        self.ahead = Some(self.ahead.map_or(new, |a| new.min(a + crept)));
    }
    fn at(&mut self, here: f64) -> Option<f64> {
        let ahead = self.ahead?;
        let shown = match self.shown {
            Some((shown, when)) if (ahead - shown).abs() < CLOCK_JUMPS_MS => {
                let most = FOLLOWS.max((ahead - shown).abs() * FOLLOWS_PART);
                let most = most * ((here - when) / 1000.0).clamp(0.0, 1.0);
                shown + (ahead - shown).clamp(-most, most)
            }
            _ => ahead,
        };
        self.shown = Some((shown, here));
        Some(here - shown)
    }
}

/// No memory is taken after it is made.
pub struct Company {
    tracks: Vec<Track>,
    clock: Clock,
    /// The news with the latest time: that time, and when it came here.
    newest: Option<(f64, f64)>,
    /// When the last picture was.
    last: f64,
    out: Vec<Person>,
}

impl Default for Company {
    fn default() -> Self {
        Self::new()
    }
}

impl Company {
    pub fn new() -> Self {
        Self {
            tracks: Vec::with_capacity(MOST_SEEN),
            clock: Clock::default(),
            newest: None,
            last: 0.0,
            out: Vec::with_capacity(MOST_SEEN),
        }
    }

    /// Another visit to the server has begun, or it is gone: nobody that was known counts any more.
    pub fn clear(&mut self) {
        self.tracks.clear();
        (self.clock, self.newest) = (Clock::default(), None);
    }

    /// The last bits of the time of the latest news, for `Mine::heard`.
    pub fn heard(&self) -> u16 {
        self.newest.map_or(0, |n| n.0 as u64 as u16)
    }

    /// `here`: milliseconds on our own clock when it came. `near`: the cell that one is in oneself.
    pub fn hear(&mut self, news: &News, here: f64, near: [i32; 2]) {
        let time = f64::from(news.time);
        self.clock.hear(time, here);
        let is_new = self.newest.is_none_or(|n| time > n.0);
        if is_new {
            self.newest = Some((time, here));
        }
        let server = self.clock.shown.map(|s| here - s.0);
        // First, so that there is room for who comes in their place.
        for id in news.gone() {
            // An old message may tell of somebody who is back by now.
            let known = self.tracks.iter_mut().find(|t| t.id == id);
            if let Some(t) = known.filter(|t| t.heard <= time) {
                t.goes = true;
            }
        }
        for packed in news.states() {
            let (id, age, state) = State::unpack(&packed, near);
            let state = inside(state);
            let at = time - f64::from(age);
            match self.tracks.iter_mut().find(|t| t.id == id) {
                Some(t) if t.goes && time <= t.heard => {}
                Some(t) => t.hear(time, at, state, server),
                None if is_new => {
                    // Whoever fades out makes room.
                    if self.tracks.len() == MOST_SEEN
                        && let Some(k) = self.tracks.iter().position(|t| t.goes)
                    {
                        self.tracks.swap_remove(k);
                    }
                    if self.tracks.len() < MOST_SEEN {
                        self.tracks.push(Track::new(id, time, at, state));
                    }
                }
                None => {}
            }
        }
    }

    /// Everybody at this moment of our own clock. Call it once for each picture.
    pub fn people(&mut self, here: f64) -> &[Person] {
        self.out.clear();
        let dt = (here - self.last).clamp(0.0, 1000.0);
        self.last = here;
        let (Some(server), Some((newest, came))) = (self.clock.at(here), self.newest) else {
            return &self.out;
        };
        if here - came > SILENCE_MS {
            self.tracks.clear();
        }
        self.tracks.retain_mut(|t| {
            t.goes |= newest - t.heard > FORGOTTEN_MS;
            let person = t.draw(server, dt);
            self.out.extend(person);
            person.is_some()
        });
        &self.out
    }
}

pub(crate) fn mix(a: f32, b: f32, part: f32) -> f32 {
    a + (b - a) * part
}
pub(crate) fn turned(a: f32, b: f32, part: f32) -> f32 {
    use std::f32::consts::{PI, TAU};
    a + ((b - a + PI).rem_euclid(TAU) - PI) * part
}
fn length(v: [f32; 3]) -> f32 {
    v.iter().map(|x| x * x).sum::<f32>().sqrt()
}

/// By the axes of the deck that carries them, if one does: `feet` and `deck.feet` change places, so the deck then
/// has their place in the world.
fn inside(s: State) -> State {
    change(s, -1.0)
}
fn outside(s: State) -> State {
    change(s, 1.0)
}
fn change(mut s: State, way: f32) -> State {
    if let Some(d) = &mut s.deck {
        std::mem::swap(&mut s.feet, &mut d.feet);
        s.velocity = turn(s.velocity, way * d.turn);
        s.yaw += way * d.turn;
    }
    s
}
fn same_deck(a: &State, b: &State) -> bool {
    match (a.deck, b.deck) {
        (None, None) => true,
        (Some(p), Some(q)) => p.number == q.number && a.cell == b.cell,
        _ => false,
    }
}
/// Somebody known by the axes of `last`, at that moment, by those of `new`. All of them are `inside`.
fn over(mut s: State, last: &State, new: &State) -> State {
    let add = |a: [f32; 3], b: [f32; 3]| [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    if let Some(d) = last.deck {
        s.feet = add(d.feet, turn(s.from(last), d.turn));
        s.velocity = turn(s.velocity, d.turn);
        s.yaw += d.turn;
        s.deck = None;
    }
    if let Some(d) = new.deck {
        let world = State {
            feet: d.feet,
            ..*new
        };
        let way = s.from(&world);
        s.cell = new.cell;
        s.feet = add(new.feet, turn(way, -d.turn));
        s.velocity = turn(s.velocity, -d.turn);
        s.yaw -= d.turn;
        s.deck = Some(Deck {
            feet: add(d.feet, way),
            ..d
        });
    }
    s
}

impl Track {
    fn new(id: Id, time: f64, at: f64, state: State) -> Track {
        let mut t = Track {
            id,
            heard: time,
            late: LATE_AT_FIRST_MS,
            wants: LATE_AT_FIRST_MS,
            ..Track::default()
        };
        t.begin(at, state);
        t
    }

    fn begin(&mut self, at: f64, state: State) {
        (self.moments[0], self.many) = ((at, state), 1);
    }

    /// `server`: the server's time in the picture before this, as far as we know it.
    fn hear(&mut self, time: f64, at: f64, state: State, server: Option<f64>) {
        self.heard = self.heard.max(time);
        self.goes = false;
        let (last_at, last) = self.moments[self.many - 1];
        if !same_deck(&last, &state) {
            // Late news of the deck before.
            if at < last_at {
                return;
            }
            for m in &mut self.moments[..self.many] {
                m.1 = over(m.1, &last, &state);
            }
            if let Some(d) = &mut self.drawn {
                d.1 = over(d.1, &last, &state);
            }
        }
        let last = self.moments[self.many - 1].1;
        // Came before, or is the same word told once more, for want of a new one: old ages are only told
        // roughly, and up to `OLDEST`. Whoever moves isn't in the same place at two moments.
        let moves = state.velocity != [0.0; 3];
        if self.moments[..self.many].iter().any(|m| {
            let is_same = moves && m.1.velocity == state.velocity;
            (m.0 - at).abs() < 3.0 || is_same && length(state.from(&m.1)) < 0.02
        }) {
            return;
        }
        // So late they would have had to be for a way without a guess. Who stands is told of rarely.
        if let Some(server) = server.filter(|_| at > last_at && last.velocity != [0.0; 3]) {
            let waited = (server - last_at).min(LATEST_MS);
            self.wants += (waited - self.wants).max(0.0) * WAITS_COUNT;
        }
        let far = length(state.from(&last));
        let most = FASTEST * ((at - last_at).abs() / 1000.0) as f32;
        if far > most + 2.0 {
            // Late news of the place before must not bring them back.
            if at < last_at {
                return;
            }
            self.begin(at, state);
            if far > most + LEAPS {
                (self.off, self.off_yaw) = ([0.0; 3], 0.0);
                self.ghost = self.ghost.or(self.drawn.map(|d| d.1));
                self.drawn = None;
            }
        } else {
            let place = self.moments[..self.many].partition_point(|m| m.0 < at);
            if self.many < KEPT {
                self.moments.copy_within(place..self.many, place + 1);
                self.moments[place] = (at, state);
                self.many += 1;
            } else if place > 0 {
                self.moments.copy_within(1..place, 0);
                self.moments[place - 1] = (at, state);
            }
        }
        // They stay where they were drawn, and go from there to where they should have been.
        if let Some((t, was)) = self.drawn {
            let is = self.plain(t);
            self.off = was.from(&is);
            self.off_yaw = turned(0.0, was.yaw - is.yaw, 1.0);
        }
    }

    /// The next picture, `dt` milliseconds after the last. None: nothing of them is left.
    fn draw(&mut self, server: f64, dt: f64) -> Option<Person> {
        self.wants = LATE_MS + (self.wants - LATE_MS).max(0.0) * (-dt / FORGETS_MS).exp();
        self.late += (self.wants - self.late).clamp(-BENDS * dt, BENDS * dt);
        let t = server - self.late;

        let far = length(self.off);
        if far > 0.0 {
            let part = 1.0 - (-dt / MENDS_MS).exp() as f32;
            let left = 1.0 - part.min(MENDS_AT * (dt / 1000.0) as f32 / far);
            self.off = self.off.map(|v| v * left);
        }
        self.off_yaw *= (-dt / MENDS_MS).exp() as f32;
        let mut s = self.plain(t);
        for (f, off) in s.feet.iter_mut().zip(self.off) {
            *f += off;
        }
        s.yaw += self.off_yaw;
        let s = s.settled();
        self.drawn = Some((t, s));

        let step = (dt / FADES_MS) as f32;
        let hides = self.goes || self.ghost.is_some();
        self.shows = (self.shows + if hides { -step } else { step }).clamp(0.0, 1.0);
        if self.shows == 0.0 {
            self.ghost = None;
            if self.goes {
                return None;
            }
        }
        let mut state = outside(self.ghost.unwrap_or(s));
        if state.stance == Stance::Waves {
            state.stance = Stance::Plain;
        }
        Some(Person {
            id: self.id,
            state,
            waves: self.moments[self.many - 1].1.stance == Stance::Waves,
            shows: self.shows,
            ship: self.ship(t).or(state.berth()),
        })
    }

    /// Their ship, between two moments of which in one at least nobody is at its helm. Else it is where they are.
    fn ship(&self, t: f64) -> Option<Berth> {
        let known = &self.moments[..self.many];
        let after = known.partition_point(|m| m.0 <= t);
        let (at, a) = known.get(after.checked_sub(1)?)?;
        let (until, b) = known.get(after)?;
        let (a, b) = (a.berth()?, b.berth()?);
        let part = ((t - at) / (until - at)) as f32;
        (a.empty || b.empty).then(|| a.toward(&b, part))
    }

    /// As the moments say, without what is still being mended.
    fn plain(&self, t: f64) -> State {
        let known = &self.moments[..self.many];
        let after = known.partition_point(|m| m.0 <= t);
        if after == 0 {
            // Before the first word they came the way they went, so that they don't start from a stand.
            let (at, mut s) = known[0];
            let back = ((at - t).min(LATEST_MS) / 1000.0) as f32;
            for (f, v) in s.feet.iter_mut().zip(s.velocity) {
                *f -= v * back;
            }
            return s;
        }
        let (at, a) = known[after - 1];
        let Some(&(until, b)) = known.get(after) else {
            return self.guess(a, t - at);
        };
        let part = ((t - at) / (until - at)) as f32;
        let mut s = if part < 0.5 { a } else { b };
        let way = b.from(&a);
        s.cell = a.cell;
        // A curve that leaves with the first speed and arrives with the second.
        let seconds = if until - at < APART_MS {
            ((until - at) / 1000.0) as f32
        } else {
            0.0
        };
        let (p, q) = (part, 1.0 - part);
        for k in 0..3 {
            let straight = way[k]
                * if seconds > 0.0 {
                    p * p * (3.0 - 2.0 * p)
                } else {
                    p
                };
            s.feet[k] =
                a.feet[k] + straight + seconds * p * q * (q * a.velocity[k] - p * b.velocity[k]);
            s.velocity[k] = mix(a.velocity[k], b.velocity[k], p);
        }
        s.yaw = turned(a.yaw, b.yaw, p);
        (s.bank, s.low) = (mix(a.bank, b.bank, p), mix(a.low, b.low, p));
        if let (Some(d), Some(a), Some(b)) = (&mut s.deck, a.deck, b.deck) {
            for k in 0..3 {
                d.feet[k] = mix(a.feet[k], b.feet[k], p);
            }
        }
        s
    }

    /// So many milliseconds after the last word: on along the same curve, then slower, then they stand.
    fn guess(&self, mut s: State, gone: f64) -> State {
        let slows = (gone - GOES_ON_MS).clamp(0.0, SLOWS_MS);
        let on = gone.min(GOES_ON_MS) + slows - slows * slows / (2.0 * SLOWS_MS);
        let (on, pace) = ((on / 1000.0) as f32, (1.0 - slows / SLOWS_MS) as f32);
        let [vx, vy, vz] = s.velocity;
        let turn = self.turning();
        // Along an arc: half the turn is the middle way.
        let (sin, cos) = (turn * on * 0.5).sin_cos();
        s.feet[0] += (vx * cos + vz * sin) * on;
        s.feet[2] += (vz * cos - vx * sin) * on;
        // Whoever glides or climbs goes on as they went.
        let falls = !s.on_ground && s.stance.falls();
        if falls {
            let known = &self.moments[..self.many];
            let low = known.iter().map(|m| m.1.feet[1] - s.feet[1]);
            let low = low.fold(0.0, f32::min);
            s.feet[1] += (vy * on - GRAVITY * 0.5 * on * on).max(low);
        } else {
            s.feet[1] += vy * on;
        }
        s.yaw += turn * on;
        let (sin, cos) = (turn * on).sin_cos();
        s.velocity = [
            (vx * cos + vz * sin) * pace,
            vy * pace,
            (vz * cos - vx * sin) * pace,
        ];
        (s.bank, s.low) = (s.bank * pace, s.low * pace);
        s
    }

    /// Radians a second by which their way turns, as `yaw` counts. Only for who is fast: the speed of slow
    /// ones is known too roughly for it.
    fn turning(&self) -> f32 {
        let known = &self.moments[..self.many];
        let (at, last) = known[known.len() - 1];
        let before = known.iter().rev().find(|m| at - m.0 > 120.0);
        let Some(&(was_at, was)) = before.filter(|m| at - m.0 < APART_MS) else {
            return 0.0;
        };
        let [ax, _, az] = was.velocity;
        let [bx, _, bz] = last.velocity;
        if ax.hypot(az) < 4.0 || bx.hypot(bz) < 4.0 {
            return 0.0;
        }
        let turn = (az * bx - ax * bz).atan2(ax * bx + az * bz);
        (turn / ((at - was_at) / 1000.0) as f32).clamp(-TURNS, TURNS)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::say::Writer;

    /// Rides round a circle, over the edge of a cell, at 40 m/s.
    fn truth(ms: f64) -> State {
        let (r, w) = (60.0, 40.0 / 60.0);
        let a = (ms / 1000.0) as f32 * w;
        State {
            cell: [3, -2],
            feet: [250.0 + r * a.cos(), 5.0, 270.0 + r * a.sin()],
            velocity: [-r * w * a.sin(), 0.0, r * w * a.cos()],
            yaw: -a,
            on_ground: true,
            rides: 1,
            ..State::default()
        }
        .settled()
    }
    fn news(to: &mut [u8], time: u32, who: &[(Id, u32)], gone: &[Id]) -> usize {
        let mut w = Writer::new(to, time);
        who.iter()
            .for_each(|&(id, age)| w.state(&truth(f64::from(time - age)).pack(id, age)));
        gone.iter().for_each(|&g| w.gone(g));
        w.done()
    }

    struct Rng(u32);
    impl Rng {
        fn next(&mut self) -> f64 {
            self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            f64::from(self.0 >> 8) / f64::from(1 << 24)
        }
    }

    /// How somebody was drawn in 40 s, at 120 pictures a second.
    #[derive(Debug, Default)]
    struct Drawn {
        /// The most metres beside their way, and that a step was longer or shorter than the real one.
        beside: f32,
        step: f32,
        /// The longest time in ms for which they were more than a metre beside their way.
        astray: f64,
        /// The least and most milliseconds that they were behind, in the second half.
        behind: [f64; 2],
    }

    fn play(every: u32, lost: f64, twice: f64, late: f64) -> Drawn {
        let mut r = Rng(5);
        let (mut c, mut to) = (Company::new(), [0; News::MOST_BYTES]);
        let mut line: Vec<(f64, Vec<u8>)> = Vec::new();
        let (skew, id) = (12_345.0, Id::new(5, 1));
        let (mut d, mut last) = (Drawn::default(), None::<(f64, State)>);
        (d.behind, d.astray) = ([f64::MAX, 0.0], 0.0);
        let mut right = 0.0;
        for picture in 0..4800u32 {
            let now = 1000.0 + f64::from(picture) * 1000.0 / 120.0;
            if picture % 6 == 0 && (picture / 6) % every == 0 {
                let age = (r.next() * 49.0) as u32;
                let len = news(&mut to, now as u32, &[(id, age)], &[]);
                for _ in 0..1 + u32::from(r.next() < twice) {
                    if r.next() >= lost {
                        line.push((now + 20.0 + r.next() * late, to[..len].to_vec()));
                    }
                }
            }
            line.sort_by(|a, b| a.0.total_cmp(&b.0));
            while line.first().is_some_and(|m| m.0 <= now) {
                let (at, m) = line.remove(0);
                c.hear(&News::read(&m).unwrap(), at + skew, [3, -2]);
            }
            let Some(p) = c.people(now + skew).first().copied() else {
                continue;
            };
            // Where on their way they are drawn: a few steps along it find the nearest place.
            let mut ago = 150.0;
            for _ in 0..5 {
                let t = truth(now - ago);
                let ([x, _, z], [vx, _, vz]) = (t.from(&p.state), t.velocity);
                ago += f64::from((x * vx + z * vz) / (vx * vx + vz * vz)) * 1000.0;
            }
            let beside = length(p.state.from(&truth(now - ago)));
            if beside < 1.0 {
                right = now;
            }
            if let Some((was_at, was)) = last {
                let real = length(truth(now).from(&truth(was_at)));
                d.step = d.step.max((length(p.state.from(&was)) - real).abs());
                if picture > 60 {
                    d.beside = d.beside.max(beside);
                }
                d.astray = d.astray.max(now - right);
            }
            if picture > 2400 {
                d.behind = [d.behind[0].min(ago), d.behind[1].max(ago)];
            }
            last = Some((now, p.state));
        }
        d
    }

    #[test]
    fn somebody_on_a_board_is_where_they_were() {
        let d = play(1, 0.0, 0.0, 0.0);
        assert!(d.beside < 0.02 && d.step < 0.04, "{d:?}");
        assert!(d.behind[0] > 115.0 && d.behind[1] < 130.0, "{d:?}");
        // Far ones, told of five times a second, are further behind, and just as smooth.
        let d = play(4, 0.0, 0.0, 0.0);
        assert!(d.beside < 0.2 && d.step < 0.04, "{d:?}");
        assert!(d.behind[1] < 280.0, "{d:?}");
    }

    /// What the eye may not see: at 40 m/s they go 33 cm from picture to picture.
    #[test]
    fn lost_late_and_doubled_news_moves_nobody_far() {
        for every in [1, 4] {
            let d = play(every, 0.05, 0.05, 60.0);
            assert!(d.step < 0.3 && d.astray < 500.0, "{every} {d:?}");
            let d = play(every, 0.2, 0.2, 200.0);
            assert!(d.step < 1.0 && d.astray < 500.0, "{every} {d:?}");
        }
    }

    #[test]
    fn without_news_they_go_on_a_little_and_then_stand() {
        let (mut c, mut to) = (Company::new(), [0; News::MOST_BYTES]);
        for time in [1000, 1050, 1100] {
            let len = news(&mut to, time, &[(Id(1), 0)], &[]);
            c.hear(&News::read(&to[..len]).unwrap(), f64::from(time), [3, -2]);
        }
        let (mut last, mut way, mut step) = (None::<State>, 0.0, 0.33);
        for t in 0..300 {
            let p = c.people(1100.0 + f64::from(t) * 1000.0 / 120.0)[0].state;
            if let Some(last) = last {
                let went = length(p.from(&last));
                assert!((went - step).abs() < 0.04 || t < 5, "{t} {went} {step}");
                (way, step) = (way + went, went);
            }
            last = Some(p);
        }
        assert!((26.0..31.0).contains(&way), "{way}");
        assert_eq!((last.unwrap().velocity, step), ([0.0; 3], 0.0));
        assert!(
            c.people(6200.0).is_empty(),
            "after a long silence nobody is there"
        );
    }

    #[test]
    fn who_goes_is_gone_and_old_news_doesnt_bring_them_back_to_an_old_place() {
        let (mut c, mut to) = (Company::new(), [0; News::MOST_BYTES]);
        let mut say = |c: &mut Company, time: u32, who: &[(Id, u32)], gone: &[Id], came: f64| {
            let len = news(&mut to, time, who, gone);
            c.hear(&News::read(&to[..len]).unwrap(), came, [3, -2]);
        };
        say(&mut c, 1000, &[(Id(1), 0), (Id(2), 0)], &[], 1000.0);
        assert_eq!(c.people(1010.0).len(), 2);
        say(&mut c, 1050, &[(Id(1), 0)], &[Id(2)], 1050.0);
        let shows = |c: &mut Company, now: f64| c.people(now).iter().map(|p| p.shows).sum::<f32>();
        assert!((1.0..2.0).contains(&shows(&mut c, 1060.0)), "one fades out");
        // The first message once more, and late.
        say(&mut c, 1000, &[(Id(1), 0), (Id(2), 0)], &[], 1070.0);
        (108..130).for_each(|t| {
            c.people(f64::from(t) * 10.0);
        });
        assert_eq!((c.people(1300.0).len(), shows(&mut c, 1300.0)), (1, 1.0));
        // The word that somebody went got lost.
        for t in 0..40 {
            say(
                &mut c,
                1300 + t * 50,
                &[(Id(3), 0)],
                &[],
                f64::from(1300 + t * 50),
            );
        }
        c.people(3200.0);
        let left: Vec<Id> = c.people(3300.0).iter().map(|p| p.id).collect();
        assert_eq!(left, [Id(3)]);
        c.clear();
        assert!(c.people(3400.0).is_empty());
    }

    #[test]
    fn a_leap_isnt_a_flight() {
        let (mut c, mut to) = (Company::new(), [0; News::MOST_BYTES]);
        let mut say = |c: &mut Company, time: u32, x: f32| {
            let mut w = Writer::new(&mut to, time);
            w.state(
                &State {
                    feet: [x, 0.0, 0.0],
                    ..State::default()
                }
                .pack(Id(1), 0),
            );
            let len = w.done();
            c.hear(&News::read(&to[..len]).unwrap(), f64::from(time), [0, 0]);
        };
        (0..5).for_each(|i| say(&mut c, 1000 + i * 50, 0.0));
        (0..30).for_each(|t| {
            c.people(1000.0 + f64::from(t) * 8.0);
        });
        say(&mut c, 1250, 200.0);
        let (mut least, mut was) = (1.0, 0.0);
        for t in 0..60 {
            let p = c.people(1250.0 + f64::from(t) * 8.0)[0];
            let x = p.state.feet[0];
            assert!(x.abs() < 0.01 || (x - 200.0).abs() < 0.01, "{x}");
            assert!(x == was || p.shows < 0.1, "seen while they leap: {p:?}");
            (least, was) = (p.shows.min(least), x);
        }
        assert!(least < 0.1 && was > 199.0 && c.people(1800.0)[0].shows == 1.0);

        // Eight metres are none: they slide there, and nobody loses sight of them.
        say(&mut c, 1800, 200.0);
        c.people(1850.0);
        say(&mut c, 1850, 208.0);
        let mut was = 200.0;
        for t in 1..100 {
            let p = c.people(1850.0 + f64::from(t) * 1000.0 / 120.0)[0];
            let x = p.state.feet[0];
            assert!(
                (-0.01..0.18).contains(&(x - was)) && p.shows == 1.0,
                "{was} {x}"
            );
            was = x;
        }
        assert!(was > 207.9, "{was}");
    }

    /// A lift that goes up and down 20 m at up to 6 m/s, and turns.
    fn lift(ms: f64) -> ([f32; 3], f32) {
        let t = (ms / 1000.0) as f32;
        ([30.0, 10.0 - 10.0 * (t * 0.6).cos(), -40.0], t * 0.2)
    }
    /// Walks to it along x at 2 m/s, is on it from 5 s to 15 s, and stands there after 6 s.
    fn passenger(ms: f64) -> State {
        let x = |s: f64| (s as f32 - 6.0) * 2.0;
        let s = ms / 1000.0;
        let world = |on: [f32; 3], ms: f64| {
            let (at, by) = lift(ms);
            let w = turn(on, by);
            [at[0] + w[0], at[1] + w[1], at[2] + w[2]]
        };
        let (steps_on, on) = (5000.0, [x(s.min(6.0)), 0.5, 0.0]);
        let goes = |ms| turn([2.0, 0.0, 0.0], lift(ms).1);
        if ms < steps_on {
            let (from, v) = (world([-2.0, 0.5, 0.0], steps_on), goes(steps_on));
            let left = (s - 5.0) as f32;
            return State {
                feet: [from[0] + v[0] * left, from[1], from[2] + v[2] * left],
                velocity: v,
                on_ground: true,
                ..State::default()
            };
        }
        let feet = world(on, ms.min(15_000.0));
        State {
            feet,
            velocity: if s < 6.0 { goes(ms) } else { [0.0; 3] },
            yaw: lift(ms.min(15_000.0)).1,
            on_ground: true,
            deck: (ms < 15_000.0).then(|| Deck {
                number: 3,
                feet: on,
                turn: lift(ms).1,
            }),
            ..State::default()
        }
    }

    #[test]
    fn whoever_stands_on_a_lift_doesnt_slide() {
        let (mut c, mut to) = (Company::new(), [0; News::MOST_BYTES]);
        let mut was = None::<([f32; 3], bool)>;
        let (mut rides, mut most) = (0, 0.0f32);
        for picture in 0..20 * 120u32 {
            let now = f64::from(picture) * 1000.0 / 120.0;
            if picture % 6 == 0 {
                let mut w = Writer::new(&mut to, now as u32);
                w.state(&passenger(f64::from(now as u32)).pack(Id(1), 0));
                let len = w.done();
                c.hear(&News::read(&to[..len]).unwrap(), now, [0, 0]);
            }
            let Some(p) = c.people(now).first().copied() else {
                continue;
            };
            assert!(p.shows == 1.0 || now < 1000.0, "they never fade: {now}");
            // As the page draws them: on the lift where it has it now.
            let (at, by) = lift(now);
            let (feet, on) = match p.state.deck {
                Some(d) => {
                    let w = turn(d.feet, by);
                    ([at[0] + w[0], at[1] + w[1], at[2] + w[2]], true)
                }
                None => (p.state.feet, false),
            };
            if let Some(d) = p.state.deck.filter(|_| now > 7000.0) {
                rides += 1;
                let off = [d.feet[0], d.feet[1] - 0.5, d.feet[2]];
                assert!(length(off) < 0.03, "{now}: {off:?} from where they stand");
                assert!(turned(0.0, p.state.yaw - d.turn, 1.0).abs() < 0.02);
            }
            if let Some((before, true)) = was.filter(|w| w.1 == on) {
                let step = [0, 1, 2].map(|k| feet[k] - before[k]);
                most = most.max(length(step));
            }
            was = Some((feet, on));
        }
        assert!(rides > 900, "{rides}");
        assert!(most < 0.1, "a step of {most} m");
        let last = c.people(20_000.0)[0].state;
        assert!(last.deck.is_none() && length(last.from(&passenger(19_000.0))) < 0.05);
    }
}
