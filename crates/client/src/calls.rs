//! Who calls out in a zone without being asked, such as somebody who sells something: one at a time, the nearer the
//! likelier, and never the same one twice while there is another. Nobody calls while the player talks with somebody.
//! `world.folk` has a line for each: the zone, `call`, the place in metres and the recordings that they take in turn. Those
//! are in the zone's `.wsvoice`.

use glam::{Quat, Vec3};

/// Half as loud from here, and not at all from there, in metres.
const HALF: f32 = 11.0;
const FAR: f32 = 48.0;
/// From another floor one hears nobody.
const FLOORS: f32 = 14.0;
/// Seconds between two calls, and those after a talk.
const PAUSE: [f32; 2] = [4.5, 11.0];
const AFTER_TALK: f32 = 2.0;
/// So long before it is due it's known who calls, so that the recording can come.
const AHEAD: f32 = 4.0;
const LOUD: f32 = 1.1;

/// Who calls, and from where.
#[derive(Clone, Debug, PartialEq)]
pub struct Caller {
    pub zone: String,
    pub at: Vec3,
    pub sounds: Vec<String>,
}
impl Caller {
    pub fn read(line: &str) -> Option<Self> {
        let mut words = line.split_whitespace();
        let (zone, what) = (words.next()?.to_owned(), words.next()?);
        let mut number = || words.next()?.parse::<f32>().ok().filter(|n| n.is_finite());
        let at = Vec3::new(number()?, number()?, number()?);
        let sounds: Vec<_> = words.map(str::to_owned).collect();
        (what == "call" && !sounds.is_empty()).then_some(Self { zone, at, sounds })
    }
}

/// A call as the page has to make it: how loud, how far to the right (-1 to 1) and up to which tone, in Hz.
#[derive(Clone, Debug, PartialEq)]
pub struct Call {
    pub sound: String,
    pub gain: f32,
    pub side: f32,
    pub tone: f32,
}

#[derive(Debug)]
pub struct Calls {
    all: Vec<Caller>,
    /// How often each has called.
    had: Vec<usize>,
    wait: f32,
    last: Option<usize>,
    next: Option<usize>,
}
impl Calls {
    pub fn new(all: Vec<Caller>) -> Self {
        Self { had: vec![0; all.len()], all, wait: PAUSE[0], last: None, next: None }
    }

    /// Before each picture. `ear`: where one hears from, in the zone. `dice`: a number from 0 to 1. What is due now.
    pub fn go(&mut self, ear: (Vec3, Quat), talks: bool, dt: f32, dice: impl Fn() -> f32) -> Option<Call> {
        if talks {
            (self.wait, self.next) = (self.wait.max(AFTER_TALK), None);
            return None;
        }
        self.wait -= dt;
        if self.wait <= AHEAD && self.next.is_none() {
            self.next = self.choose(ear.0, dice());
        }
        if self.wait > 0.0 {
            return None;
        }
        self.wait = PAUSE[0] + dice() * (PAUSE[1] - PAUSE[0]);
        let n = self.next.take()?;
        let to = self.all[n].at - ear.0;
        let far = to.with_y(0.0).length();
        // One may have gone away since.
        if far >= FAR || to.y.abs() > FLOORS {
            return None;
        }
        let call = Call {
            sound: self.sound(n).to_owned(),
            gain: LOUD / (1.0 + (far / HALF).powi(2)),
            side: (to.dot(ear.1 * Vec3::X) / far.max(4.0)).clamp(-0.8, 0.8),
            tone: 1800.0 + 9000.0 / (1.0 + (far / 18.0).powi(2)),
        };
        self.had[n] += 1;
        self.last = Some(n);
        Some(call)
    }

    /// The recording that will be wanted next.
    pub fn soon(&self) -> Option<&str> {
        self.next.map(|n| self.sound(n))
    }
    fn sound(&self, n: usize) -> &str {
        let own = &self.all[n].sounds;
        &own[self.had[n] % own.len()]
    }

    fn choose(&self, ear: Vec3, dice: f32) -> Option<usize> {
        let near = |n: &usize| {
            let to = self.all[*n].at - ear;
            to.with_y(0.0).length() < FAR && to.y.abs() <= FLOORS
        };
        let mut all: Vec<usize> = (0..self.all.len()).filter(near).collect();
        if all.len() > 1 {
            all.retain(|&n| Some(n) != self.last);
        }
        let share = |n: usize| 1.0 / (1.0 + ((self.all[n].at - ear).with_y(0.0).length() / HALF).powi(2));
        let mut left = dice * all.iter().map(|&n| share(n)).sum::<f32>();
        for &n in &all {
            left -= share(n);
            if left <= 0.0 {
                return Some(n);
            }
        }
        all.last().copied()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HERE: (Vec3, Quat) = (Vec3::ZERO, Quat::IDENTITY);

    fn caller(x: f32, sounds: &[&str]) -> Caller {
        let sounds = sounds.iter().map(|s| s.to_string()).collect();
        Caller { zone: "a".into(), at: Vec3::new(x, 0.0, 0.0), sounds }
    }
    /// All that is heard in so many seconds, with some dice.
    fn heard(calls: &mut Calls, ear: (Vec3, Quat), seconds: usize) -> Vec<Call> {
        let rolled = std::cell::Cell::new(0.13f32);
        let dice = || {
            rolled.set((rolled.get() * 7.3 + 0.31).fract());
            rolled.get()
        };
        (0..seconds * 10).filter_map(|_| calls.go(ear, false, 0.1, dice)).collect()
    }

    #[test]
    fn a_line_says_who_calls_and_every_other_line_is_none() {
        let read = Caller::read("a call 1.5 -2 3 x_1 x_2").unwrap();
        assert_eq!((read.zone.as_str(), read.at), ("a", Vec3::new(1.5, -2.0, 3.0)));
        assert_eq!(read.sounds, ["x_1", "x_2"]);
        for line in ["a voice phones", "a", "", "a call 1 2 3", "a call 1 2 x_1", "a call NaN 0 0 x_1"] {
            assert_eq!(Caller::read(line), None, "{line}");
        }
    }

    #[test]
    fn nobody_calls_twice_in_a_row_and_each_takes_their_calls_in_turn() {
        let mut calls = Calls::new(vec![caller(3.0, &["a1", "a2"]), caller(9.0, &["b1", "b2"]), caller(20.0, &["c1"])]);
        let all = heard(&mut calls, HERE, 600);
        // 4.5 to 11 seconds between two.
        assert!((50..140).contains(&all.len()), "{}", all.len());
        assert!(all.windows(2).all(|w| w[0].sound[..1] != w[1].sound[..1]));
        for who in ["a", "b"] {
            let own: Vec<_> = all.iter().filter(|c| c.sound.starts_with(who)).collect();
            assert!(own.len() > 3 && own.windows(2).all(|w| w[0].sound != w[1].sound));
        }
    }

    #[test]
    fn who_is_alone_calls_again() {
        let mut calls = Calls::new(vec![caller(3.0, &["a1"])]);
        assert!(heard(&mut calls, HERE, 60).len() > 4);
    }

    #[test]
    fn it_is_quiet_far_away_on_another_floor_and_during_a_talk() {
        let mut calls = Calls::new(vec![caller(3.0, &["a1"])]);
        assert_eq!(heard(&mut calls, (Vec3::X * 60.0, Quat::IDENTITY), 60), []);
        assert_eq!(heard(&mut calls, (Vec3::Y * 20.0, Quat::IDENTITY), 60), []);
        for _ in 0..600 {
            assert_eq!(calls.go(HERE, true, 0.1, || 0.5), None);
            assert_eq!(calls.soon(), None);
        }
        // Not at once after it either.
        assert_eq!(heard(&mut calls, HERE, 1), []);
    }

    #[test]
    fn the_nearer_is_louder_and_one_on_the_right_is_heard_there() {
        let one = |x| heard(&mut Calls::new(vec![caller(x, &["a1"])]), HERE, 30).remove(0);
        let [near, far, left] = [2.0, 30.0, -30.0].map(one);
        assert!(near.gain > far.gain * 4.0 && near.tone > far.tone);
        assert!(far.side > 0.7 && left.side < -0.7);
        assert!(far.gain == left.gain && near.gain <= LOUD);
    }
}
