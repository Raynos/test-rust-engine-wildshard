//! Everybody in sight, as a page draws them: a little in the past, between two moments that the server has
//! told. News comes 20 times a second at most, not always in order, sometimes twice and sometimes not at all.

use crate::MOST_SEEN;
use crate::say::News;
use crate::state::{Id, State};

/// Milliseconds that others are behind. Two ticks: one may get lost, or come late.
pub const LATE_MS: f64 = 100.0;
/// Without news somebody goes on as they went for so long, and then stands.
const GOES_ON_MS: f64 = 250.0;
/// Others were told of for so long, but this one wasn't: they are gone, and the word of it got lost.
const FORGOTTEN_MS: f64 = 1500.0;
/// Nothing at all came for so long: nobody is there any more.
const SILENCE_MS: f64 = 5000.0;
/// In so many milliseconds most of a mistake is gone, once better news of it has come.
const MENDS_MS: f64 = 80.0;
/// Two moments further apart than this have nothing between them.
const APART_MS: f64 = 700.0;
/// Faster than this, in metres a second, or so many metres at once, isn't moving but another place.
const LEAPS: [f32; 2] = [75.0, 6.0];
/// The server's clock seems to run up to so many milliseconds a second fast against ours before we believe
/// that the line has become slower. And so fast the picture's own time follows.
const CREEPS: f64 = 1.0;
const FOLLOWS: f64 = 20.0;
/// Moments that are kept of each.
const KEPT: usize = 4;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Person {
    pub id: Id,
    pub state: State,
}

#[derive(Clone, Copy, Default)]
struct Track {
    id: Id,
    /// Oldest first, on the server's clock.
    moments: [(f64, State); KEPT],
    many: usize,
    /// The last news in which they were.
    heard: f64,
    /// Metres that the picture was off when better news came, and when that was.
    off: [f32; 3],
    off_at: f64,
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
            Some((shown, when)) if (ahead - shown).abs() < 200.0 => {
                let most = FOLLOWS * ((here - when) / 1000.0).clamp(0.0, 1.0);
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
        let shown = self.clock.shown.map(|s| here - s.0 - LATE_MS);
        // First, so that there is room for who comes in their place.
        for id in news.gone() {
            // An old message may tell of somebody who is back by now.
            self.tracks.retain(|t| t.id != id || t.heard > time);
        }
        for packed in news.states() {
            let (id, age, state) = State::unpack(packed, near);
            let at = time - f64::from(age);
            let room = is_new && self.tracks.len() < MOST_SEEN;
            match self.tracks.iter_mut().find(|t| t.id == id) {
                Some(t) => t.hear(time, at, state, shown),
                None if room => {
                    let mut t = Track {
                        id,
                        heard: time,
                        ..Track::default()
                    };
                    t.begin(at, state);
                    self.tracks.push(t);
                }
                None => {}
            }
        }
    }

    /// Everybody at this moment of our own clock. Call it once for each picture.
    pub fn people(&mut self, here: f64) -> &[Person] {
        self.out.clear();
        let (Some(server), Some((newest, came))) = (self.clock.at(here), self.newest) else {
            return &self.out;
        };
        if here - came > SILENCE_MS {
            self.tracks.clear();
        }
        self.tracks.retain(|t| newest - t.heard < FORGOTTEN_MS);
        let t = server - LATE_MS;
        let all = self.tracks.iter().map(|track| Person {
            id: track.id,
            state: track.mended(t),
        });
        self.out.extend(all);
        &self.out
    }
}

fn mix(a: f32, b: f32, part: f32) -> f32 {
    a + (b - a) * part
}
fn turned(a: f32, b: f32, part: f32) -> f32 {
    use std::f32::consts::{PI, TAU};
    a + ((b - a + PI).rem_euclid(TAU) - PI) * part
}
fn length(v: [f32; 3]) -> f32 {
    v.iter().map(|x| x * x).sum::<f32>().sqrt()
}

impl Track {
    fn begin(&mut self, at: f64, state: State) {
        (self.moments[0], self.many, self.off) = ((at, state), 1, [0.0; 3]);
    }

    fn hear(&mut self, time: f64, at: f64, state: State, shown: Option<f64>) {
        self.heard = self.heard.max(time);
        let (last_at, last) = self.moments[self.many - 1];
        // Came before, or is the same moment told once more: an age is only known to the millisecond.
        if self.moments[..self.many]
            .iter()
            .any(|m| (m.0 - at).abs() < 3.0)
        {
            return;
        }
        let apart = ((at - last_at).abs() / 1000.0) as f32;
        if length(state.from(&last)) > LEAPS[0] * apart + LEAPS[1] {
            // Late news of the place before must not bring them back.
            if at > last_at {
                self.begin(at, state);
            }
            return;
        }
        let before = shown.map(|t| self.mended(t));
        let place = self.moments[..self.many].partition_point(|m| m.0 < at);
        if self.many < KEPT {
            self.moments.copy_within(place..self.many, place + 1);
            self.moments[place] = (at, state);
            self.many += 1;
        } else if place > 0 {
            self.moments.copy_within(1..place, 0);
            self.moments[place - 1] = (at, state);
        }
        if let (Some(before), Some(t)) = (before, shown) {
            self.off = before.from(&self.plain(t));
            self.off_at = t;
        }
    }

    fn mended(&self, t: f64) -> State {
        let mut s = self.plain(t);
        let rest = (-(t - self.off_at).max(0.0) / MENDS_MS).exp() as f32;
        for (f, off) in s.feet.iter_mut().zip(self.off) {
            *f += off * rest;
        }
        s.settled()
    }

    /// As the moments say, without what is still being mended.
    fn plain(&self, t: f64) -> State {
        let known = &self.moments[..self.many];
        let after = known.partition_point(|m| m.0 <= t);
        if after == 0 {
            return known[0].1;
        }
        let (at, a) = known[after - 1];
        let Some(&(until, b)) = known.get(after) else {
            let (gone, mut s) = (t - at, a);
            let on = (gone.min(GOES_ON_MS) / 1000.0) as f32;
            for (f, v) in s.feet.iter_mut().zip(s.velocity) {
                *f += v * on;
            }
            if gone > GOES_ON_MS {
                (s.velocity, s.bank, s.low) = ([0.0; 3], 0.0, 0.0);
            }
            return s;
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
        s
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
            rides: true,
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

    /// Plays 20 s at 120 pictures a second. Returns the most metres off from where they really were, and the
    /// most that a picture's step was longer or shorter than the way they went.
    fn play(every: u32, lost: f64, twice: f64, late: f64) -> (f32, f32) {
        let mut r = Rng(5);
        let (mut c, mut to) = (Company::new(), [0; News::MOST_BYTES]);
        let mut line: Vec<(f64, Vec<u8>)> = Vec::new();
        let (skew, id) = (12_345.0, Id::new(5, 1));
        let (mut worst, mut jerk, mut last) = (0f32, 0f32, None::<(f64, State)>);
        for picture in 0..2400u32 {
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
            if picture > 120 {
                // The fastest way was 20 ms and more: they are that much further behind.
                let at = now - 20.0 - LATE_MS;
                worst = worst.max(length(p.state.from(&truth(at))));
                if let Some((was_at, was)) = last {
                    let real = length(truth(at).from(&truth(was_at)));
                    jerk = jerk.max((length(p.state.from(&was)) - real).abs());
                }
                last = Some((at, p.state));
            }
        }
        (worst, jerk)
    }

    #[test]
    fn somebody_on_a_board_is_where_they_were() {
        let (off, jerk) = play(1, 0.0, 0.0, 0.0);
        assert!(off < 0.02 && jerk < 0.01, "{off} {jerk}");
        // Far ones, told of five times a second, are on their way for longer than it is known.
        let (off, jerk) = play(4, 0.0, 0.0, 0.0);
        assert!(off < 0.5 && jerk < 0.01, "{off} {jerk}");
    }

    #[test]
    fn lost_late_and_doubled_news_moves_nobody_far() {
        let (off, jerk) = play(1, 0.05, 0.05, 60.0);
        assert!(off < 2.0 && jerk < 0.03, "{off} {jerk}");
        let (off, jerk) = play(1, 0.25, 0.25, 150.0);
        assert!(off < 2.0 && jerk < 0.03, "{off} {jerk}");
    }

    #[test]
    fn without_news_they_go_on_a_little_and_then_stand() {
        let (mut c, mut to) = (Company::new(), [0; News::MOST_BYTES]);
        for time in [1000, 1050, 1100] {
            let len = news(&mut to, time, &[(Id(1), 0)], &[]);
            c.hear(&News::read(&to[..len]).unwrap(), f64::from(time), [3, -2]);
        }
        let place = |c: &mut Company, now: f64| c.people(now).first().map(|p| p.state);
        let last = place(&mut c, 1200.0).unwrap();
        let on = place(&mut c, 1300.0).unwrap();
        assert!((length(on.from(&last)) - 4.0).abs() < 0.3);
        let (a, b) = (
            place(&mut c, 1500.0).unwrap(),
            place(&mut c, 3000.0).unwrap(),
        );
        assert!((length(a.from(&last)) - 10.0).abs() < 0.4 && a.velocity == [0.0; 3]);
        assert!(length(b.from(&a)) < 0.01);
        assert!(
            place(&mut c, 6200.0).is_none(),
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
        assert_eq!(c.people(1060.0).len(), 1);
        // The first message once more, and late.
        say(&mut c, 1000, &[(Id(1), 0), (Id(2), 0)], &[], 1070.0);
        assert_eq!(c.people(1080.0).len(), 1);
        // The word that somebody went got lost.
        for t in 0..40 {
            say(
                &mut c,
                1100 + t * 50,
                &[(Id(3), 0)],
                &[],
                f64::from(1100 + t * 50),
            );
        }
        let left: Vec<Id> = c.people(3100.0).iter().map(|p| p.id).collect();
        assert_eq!(left, [Id(3)]);
        c.clear();
        assert!(c.people(3200.0).is_empty());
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
        say(&mut c, 1250, 200.0);
        for t in 0..60 {
            let x = c.people(1250.0 + f64::from(t) * 8.0)[0].state.feet[0];
            assert!(x.abs() < 0.01 || (x - 200.0).abs() < 0.01, "{x}");
        }
    }
}
