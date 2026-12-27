//! Where somebody is, and which moments their body is made of, by the world's clock alone.

use crate::file::{Folk, Move};
use glam::Vec3;
use std::f32::consts::{PI, TAU};

/// Seconds in which somebody turns the way of the next stop, and goes over into what they do there.
const TURNS: f32 = 0.45;

/// One finished moment of all bones, and how much of it there is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Moment {
    pub which: u32,
    pub weight: f32,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Now {
    pub at: Vec3,
    pub yaw: f32,
    pub does: u32,
    /// What they did before, and how much of that is still there.
    pub did: Option<(u32, f32)>,
    pub walks: bool,
    /// Nobody sees them, there behind the door.
    pub inside: bool,
}

/// The same angle, at most half a turn from none.
pub(crate) fn short(angle: f32) -> f32 {
    (angle + PI).rem_euclid(TAU) - PI
}
fn smooth(t: f32) -> f32 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// When everybody gets to each of their stops.
#[derive(Clone, Debug)]
pub struct Rounds {
    /// By stop: seconds from the round's beginning at which it is over.
    ends: Vec<f32>,
}
impl Rounds {
    pub fn new(folk: &Folk) -> Self {
        let mut ends = vec![0.0; folk.stops.len()];
        for p in &folk.people {
            let mut sum = 0.0;
            for i in p.stops.clone() {
                sum += folk.stops[i].seconds;
                ends[i] = sum;
            }
        }
        Self { ends }
    }
    /// Somebody at that time of the world, in seconds.
    pub fn at(&self, folk: &Folk, person: usize, time: f64) -> Now {
        let p = &folk.people[person];
        let (first, many) = (p.stops.start, p.stops.len());
        let ends = &self.ends[p.stops.clone()];
        let whole = ends[many - 1];
        let into = (time + p.ahead as f64).rem_euclid(whole as f64) as f32;
        let k = ends.partition_point(|&e| e <= into).min(many - 1);
        let (stop, next) = (folk.stops[first + k], folk.stops[first + (k + 1) % many]);
        let before = folk.stops[first + (k + many - 1) % many];
        let since = into - (ends[k] - stop.seconds);
        let at = if stop.walks {
            stop.at
                .lerp(next.at, (since / stop.seconds).clamp(0.0, 1.0))
        } else {
            stop.at
        };
        if many == 1 {
            return Now {
                at,
                yaw: stop.yaw,
                does: stop.does,
                did: None,
                walks: false,
                inside: stop.inside,
            };
        }
        // On a way every step is a stop of its own, shorter than a turn.
        let turned = smooth(since / TURNS.min(stop.seconds));
        let did = (before.does != stop.does && turned < 1.0).then_some((before.does, 1.0 - turned));
        Now {
            at,
            yaw: before.yaw + short(stop.yaw - before.yaw) * turned,
            does: stop.does,
            did,
            walks: stop.walks,
            inside: stop.inside,
        }
    }
}

/// Adds the two moments of a movement that a time lies between.
pub fn mix(of: &Move, time: f64, weight: f32, out: &mut Vec<Moment>) {
    if weight <= 0.0 {
        return;
    }
    let part = if of.loops {
        time.rem_euclid(of.seconds as f64) as f32 / of.seconds
    } else {
        (time as f32 / of.seconds).clamp(0.0, 1.0)
    };
    let last = if of.loops { of.many } else { of.many - 1 };
    let at = part * last as f32;
    let one = (at as u32).min(of.many - 1);
    let two = if of.loops {
        (one + 1) % of.many
    } else {
        (one + 1).min(of.many - 1)
    };
    let share = at - one as f32;
    out.push(Moment {
        which: of.first + one,
        weight: weight * (1.0 - share),
    });
    if share > 0.0 {
        out.push(Moment {
            which: of.first + two,
            weight: weight * share,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file::{Error, Person, Stop};

    fn stop(x: f32, yaw: f32, seconds: f32, does: u32, walks: bool) -> Stop {
        Stop {
            at: Vec3::new(x, 0.0, 0.0),
            yaw,
            seconds,
            does,
            walks,
            inside: false,
        }
    }
    fn act(first: u32, many: u32, loops: bool) -> Move {
        Move {
            name: String::new(),
            first,
            many,
            loops,
            seconds: 2.0,
            speed: 0.0,
        }
    }
    fn town(stops: Vec<Stop>) -> Folk {
        let person = Person {
            id: String::new(),
            name: String::new(),
            role: String::new(),
            figure: 0,
            stops: 0..stops.len(),
            ahead: 0.0,
            talks: 0,
            waits: 0,
            lines: Vec::new(),
            child: false,
        };
        Folk {
            zone: String::new(),
            bones: 1,
            low: Vec3::ZERO,
            size: Vec3::ONE,
            figures: Vec::new(),
            moves: vec![act(0, 4, true), act(4, 4, true)],
            stops,
            people: vec![person],
            theme: Vec::new(),
            looks: Vec::new(),
        }
    }

    #[test]
    fn a_round_comes_back_to_where_it_began() {
        let f = town(vec![
            stop(0.0, 0.0, 10.0, 0, false),
            stop(0.0, 1.5, 4.0, 1, true),
            stop(6.0, 0.0, 10.0, 0, false),
            stop(6.0, -1.5, 4.0, 1, true),
        ]);
        let r = Rounds::new(&f);
        assert_eq!(r.at(&f, 0, 5.0).at.x, 0.0);
        assert!((r.at(&f, 0, 12.0).at.x - 3.0).abs() < 1e-5);
        assert_eq!(r.at(&f, 0, 20.0).at.x, 6.0);
        // The world may be months old, or not begun.
        for time in [5.0, 12.0, 27.9] {
            let old = r.at(&f, 0, time + 28.0 * 400_000.0);
            assert!(old.at.distance(r.at(&f, 0, time).at) < 1e-3);
            assert!(r.at(&f, 0, time - 28.0).at.distance(r.at(&f, 0, time).at) < 1e-3);
        }
    }
    #[test]
    fn nobody_jumps_or_spins_round() {
        let f = town(vec![
            stop(0.0, 3.0, 2.0, 0, false),
            stop(0.0, -3.0, 0.3, 1, true),
            stop(0.4, -3.0, 0.3, 1, true),
            stop(0.8, 2.8, 2.0, 0, false),
            stop(0.8, 0.0, 0.6, 1, true),
        ]);
        let r = Rounds::new(&f);
        let mut last = r.at(&f, 0, 0.0);
        for i in 1..2000 {
            let now = r.at(&f, 0, i as f64 / 200.0);
            assert!(now.at.distance(last.at) < 0.01, "at {i}");
            assert!(short(now.yaw - last.yaw).abs() < 0.1, "at {i}");
            last = now;
        }
    }
    #[test]
    fn moments_are_a_whole_body_and_a_loop_has_no_end() {
        let sum = |m: &[Moment]| m.iter().map(|m| m.weight).sum::<f32>();
        for t in 0..100 {
            let mut out = Vec::new();
            mix(&act(4, 4, true), t as f64 * 0.07, 1.0, &mut out);
            assert!((sum(&out) - 1.0).abs() < 1e-5);
            assert!(out.iter().all(|m| (4..8).contains(&m.which)));
        }
        let mut out = Vec::new();
        mix(&act(4, 4, true), 1.75, 1.0, &mut out);
        assert_eq!((out[0].which, out[1].which), (7, 4));
        out.clear();
        mix(&act(0, 4, false), 9.0, 1.0, &mut out);
        assert_eq!(
            out,
            [Moment {
                which: 3,
                weight: 1.0
            }]
        );
    }
    #[test]
    fn what_is_no_file_of_people_is_refused() {
        assert_eq!(Folk::read(&[0; 400]).unwrap_err(), Error::NotFolk);
        let mut head = vec![0; 400];
        head[..4].copy_from_slice(&0x4b4c_4f46u32.to_le_bytes());
        head[4] = 1;
        assert_eq!(Folk::read(&head).unwrap_err(), Error::Version(1));
        head[4] = 2;
        assert_eq!(Folk::read(&head).unwrap_err(), Error::CutShort);
        head[8..10].copy_from_slice(&400u16.to_le_bytes());
        head[12..14].copy_from_slice(&376u16.to_le_bytes());
        assert!(matches!(Folk::read(&head), Err(Error::Wrong(_))));
    }
}
