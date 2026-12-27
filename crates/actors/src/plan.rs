//! Where an actor is, and which moments their body is made of, by the world's clock alone.

use format::life::{Actor, Leg, Life, Move, WayPoint, leg_flags, move_flags};
use glam::Vec3;
use std::f32::consts::{PI, TAU};

/// One finished moment of all bones, and how much of it there is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Moment {
    pub which: u32,
    pub weight: f32,
}
/// A movement, and the seconds since it began. None: they are at a moment of their own in it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Does {
    pub which: u32,
    pub since: Option<f32>,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Now {
    pub at: Vec3,
    pub yaw: f32,
    pub does: Does,
    /// What they did before, and how much of that is still there.
    pub did: Option<(Does, f32)>,
    pub on_way: bool,
    pub hidden: bool,
    /// They turn only to whoever speaks to them.
    pub stays: bool,
}
impl Now {
    pub const NOWHERE: Self = Self {
        at: Vec3::ZERO,
        yaw: 0.0,
        does: Does { which: 0, since: None },
        did: None,
        on_way: false,
        hidden: true,
        stays: false,
    };
}

/// The same angle, at most half a turn from none.
pub fn short(angle: f32) -> f32 {
    (angle + PI).rem_euclid(TAU) - PI
}
fn smooth(t: f32) -> f32 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// The way's points in the order in which this leg goes through them.
struct Points<'a> {
    all: &'a [WayPoint],
    back: bool,
}
impl Points<'_> {
    fn get(&self, i: usize) -> (Vec3, f32) {
        let i = if self.back { self.all.len() - 1 - i } else { i };
        let p = self.all[i];
        (p.at.into(), if self.back { 1.0 - p.part } else { p.part })
    }
    fn yaw(&self, piece: usize) -> f32 {
        if self.back {
            self.all[self.all.len() - 2 - piece].yaw + PI
        } else {
            self.all[piece].yaw
        }
    }
    /// Where one looks at a point itself.
    fn yaw_at(&self, i: usize) -> f32 {
        if self.back { self.all[self.all.len() - 1 - i].yaw + PI } else { self.all[i].yaw }
    }
    /// The piece that so much of the way lies on.
    fn piece_at(&self, part: f32) -> usize {
        let last = self.all.len() - 2;
        let n = if self.back {
            let from_end = self.all.partition_point(|p| p.part < 1.0 - part);
            self.all.len().saturating_sub(from_end + 1)
        } else {
            self.all.partition_point(|p| p.part <= part).saturating_sub(1)
        };
        n.min(last)
    }
}

/// Where somebody is on a leg after so many seconds, and where they look.
///
/// They don't turn on the spot where the way bends, which no feet could follow, but cut the corner: they are in the middle
/// of where the way is from `round` seconds before to `round` seconds after. At the way's ends that is less and less.
fn place(life: &Life, leg: &Leg, since: f32, round: f32) -> (Vec3, f32) {
    if leg.on_way == 0 {
        let spot = life.spots[leg.place as usize];
        return (spot.at.into(), spot.yaw);
    }
    let points = Points { all: life.points_of(leg.place), back: leg.flags & leg_flags::BACK != 0 };
    let k = points.piece_at(since / leg.seconds);
    let begins = |k: usize| points.get(k).1 * leg.seconds;
    let on = |k: usize, t: f32| {
        let long = (begins(k + 1) - begins(k)).max(1e-6);
        points.get(k).0.lerp(points.get(k + 1).0, ((t - begins(k)) / long).clamp(0.0, 1.0))
    };
    // The movement was made with the way: they look as its points say, in between too.
    if leg.flags & leg_flags::TOGETHER != 0 {
        let part = (since - begins(k)) / (begins(k + 1) - begins(k)).max(1e-6);
        let (from, to) = (points.yaw_at(k), points.yaw_at(k + 1));
        return (on(k, since), from + short(to - from) * part.clamp(0.0, 1.0));
    }
    let round = round.min(since).min(leg.seconds - since);
    if round < 1e-3 {
        return (on(k, since), points.yaw(k));
    }
    let (from, to) = (since - round, since + round);
    let first = points.piece_at(from / leg.seconds);
    let (mut at, mut turned, mut yaw) = (Vec3::ZERO, 0.0, points.yaw(first));
    let begun = yaw;
    for k in first..points.all.len() - 1 {
        let (a, b) = (begins(k).max(from), if k + 2 == points.all.len() { to } else { begins(k + 1).min(to) });
        if a >= to {
            break;
        }
        let share = (b - a).max(0.0) / (to - from);
        yaw += short(points.yaw(k) - yaw);
        at += on(k, (a + b) / 2.0) * share;
        turned += (yaw - begun) * share;
    }
    (at, begun + turned)
}

/// When every actor gets to each of their legs.
///
/// Whoever sets out doesn't have their full pace before the walk has come in over the standing, and whoever stops still
/// has some of it as long as it goes: else their feet slide. So a body is a little behind its way until it stands again.
#[derive(Clone, Debug)]
pub struct Rounds {
    /// By leg: seconds from the round's beginning at which it is over.
    ends: Vec<f32>,
    /// By leg: seconds that they are behind at its end.
    behind: Vec<f32>,
}
/// How much of what came in smoothly in `whole` seconds there was after `since`, added up.
fn came(since: f32, whole: f32) -> f32 {
    let t = (since / whole).clamp(0.0, 1.0);
    whole * t * t * t * (1.0 - t / 2.0) + (since - whole).max(0.0)
}
/// The leg before one of theirs.
fn before(a: &Actor, leg: usize) -> usize {
    let (first, legs) = (a.first_leg as usize, a.legs as usize);
    first + (leg - first + legs - 1) % legs
}
impl Rounds {
    pub fn new(life: &Life) -> Self {
        let mut ends = vec![0.0; life.legs.len()];
        let mut behind = ends.clone();
        for a in &life.actors {
            let mut sum = 0.0;
            for i in a.first_leg..a.first_leg + a.legs {
                sum += life.legs[i as usize].seconds;
                ends[i as usize] = sum;
            }
            let legs = a.first_leg as usize..(a.first_leg + a.legs) as usize;
            let turns = life.manners[a.manner as usize].turns;
            // Twice round, as the first leg follows on the last. Who never stands isn't behind.
            for i in legs.clone().chain(legs).filter(|&i| life.legs[i].on_way != 0) {
                behind[i] = match life.legs[before(a, i)].on_way != 0 {
                    true => behind[before(a, i)],
                    false => turns.min(life.legs[i].seconds) / 2.0,
                };
            }
        }
        Self { ends, behind }
    }
    /// An actor at that time of the world, in seconds.
    pub fn at(&self, life: &Life, actor: usize, time: f64) -> Now {
        let a = &life.actors[actor];
        let legs = life.legs_of(a);
        let ends = &self.ends[a.first_leg as usize..][..legs.len()];
        let whole = ends[legs.len() - 1];
        let into = (time + a.ahead as f64).rem_euclid(whole as f64) as f32;
        let k = ends.partition_point(|&e| e <= into).min(legs.len() - 1);
        let (leg, last) = (&legs[k], &legs[(k + legs.len() - 1) % legs.len()]);
        let since = (into - (ends[k] - leg.seconds)).clamp(0.0, leg.seconds);
        let does = |leg: &Leg, since: f32| Does {
            which: leg.does,
            since: (leg.flags & leg_flags::TOGETHER != 0).then_some(since),
        };
        let turns = life.manners[a.manner as usize].turns;
        let i = a.first_leg as usize + k;
        let was_behind = self.behind[before(a, i)];
        let sets_out = turns.min(leg.seconds).max(1e-3);
        let gone = match (leg.on_way != 0, last.on_way != 0) {
            (true, false) => came(since, sets_out),
            (true, true) => since - self.behind[i],
            _ => since,
        };
        let (at, looks) = place(life, leg, gone.max(0.0), turns);
        // Still on the way before: into the next, or until they stand.
        let still = match leg.on_way != 0 {
            true => (gone < 0.0).then_some(-gone),
            false => Some(was_behind * (1.0 - 2.0 * (since.min(sets_out) - came(since.min(sets_out), sets_out)) / sets_out)),
        };
        let still = still.filter(|&s| s > 1e-4).map(|s| place(life, last, last.seconds - s, turns).0);
        let part = |of: f32, seconds: f32| smooth(of / turns.min(seconds).max(1e-3));
        let before = place(life, last, last.seconds, turns).1;
        let over = part(since, leg.seconds);
        let other = last.does != leg.does || (last.flags | leg.flags) & leg_flags::TOGETHER != 0;
        let did = legs.len() > 1 && other && over < 1.0;
        Now {
            at: still.unwrap_or(at),
            yaw: if leg.on_way != 0 && leg.flags & leg_flags::TOGETHER != 0 { looks } else { before + short(looks - before) * over },
            does: does(leg, since),
            did: did.then(|| (does(last, last.seconds + since), 1.0 - over)),
            on_way: leg.on_way != 0,
            hidden: leg.flags & leg_flags::HIDDEN != 0,
            stays: leg.flags & leg_flags::STAYS != 0,
        }
    }
}

/// Adds the two moments of a movement that a time lies between. `first`: which of all moments is its first.
pub fn mix(of: &Move, first: u32, time: f64, weight: f32, out: &mut Vec<Moment>) {
    if weight <= 0.0 {
        return;
    }
    let loops = of.flags & move_flags::LOOPS != 0;
    let part = if loops {
        time.rem_euclid(of.seconds as f64) as f32 / of.seconds
    } else {
        (time as f32 / of.seconds).clamp(0.0, 1.0)
    };
    let last = if loops { of.moments } else { of.moments - 1 };
    let at = part * last as f32;
    let one = (at as u32).min(of.moments - 1);
    let two = if loops { (one + 1) % of.moments } else { (one + 1).min(of.moments - 1) };
    let share = at - one as f32;
    out.push(Moment { which: first + one, weight: weight * (1.0 - share) });
    if share > 0.0 {
        out.push(Moment { which: first + two, weight: weight * share });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use format::life::{Manner, Spot, Way};

    fn act(moments: u32, loops: bool) -> Move {
        Move { moments, flags: loops.into(), seconds: 2.0, ..Default::default() }
    }
    /// Two spots with a way of three pieces between them, which goes round a corner.
    fn town(legs: Vec<Leg>) -> Life {
        let spot = |x, yaw| Spot { at: [x, 0.0, 0.0], yaw, seats: 1, ..Default::default() };
        let point = |x, z, yaw, part| WayPoint { at: [x, 0.0, z], yaw, part };
        Life {
            manners: vec![Manner { turns: 0.45, ..Default::default() }],
            moves: vec![act(4, true), act(4, true)],
            firsts: vec![0, 4],
            spots: vec![spot(0.0, 0.3), spot(6.0, -0.3)],
            ways: vec![Way { points: 4, ..Default::default() }],
            points: vec![
                point(0.0, 0.0, 0.0, 0.0),
                point(0.0, 2.0, PI / 2.0, 0.2),
                point(6.0, 2.0, PI, 0.8),
                point(6.0, 0.0, 9.0, 1.0),
            ],
            actors: vec![Actor { legs: legs.len() as u32, ..Default::default() }],
            legs,
            ..Default::default()
        }
    }
    fn leg(place: u32, on_way: u32, seconds: f32, flags: u32) -> Leg {
        Leg { place, on_way, does: on_way, seconds, flags, ..Default::default() }
    }
    fn there_and_back() -> Life {
        town(vec![
            leg(0, 0, 10.0, 0),
            leg(0, 1, 10.0, 0),
            leg(1, 0, 10.0, 0),
            leg(0, 1, 10.0, leg_flags::BACK),
        ])
    }

    #[test]
    fn a_round_comes_back_to_where_it_began() {
        let f = there_and_back();
        let r = Rounds::new(&f);
        let at = |t: f64| r.at(&f, 0, t);
        assert_eq!(at(5.0).at, Vec3::ZERO);
        // Half of the 0.45 seconds in which they set out they are behind.
        assert!(at(15.225).at.distance(Vec3::new(3.0, 0.0, 2.0)) < 1e-4);
        assert_eq!(at(25.0).at.x, 6.0);
        assert!(at(35.225).at.distance(Vec3::new(3.0, 0.0, 2.0)) < 1e-4);
        // Back they look the other way.
        assert!((short(at(35.0).yaw - at(15.0).yaw).abs() - PI).abs() < 1e-4);
        // The world may be months old, or not begun.
        for time in [5.0, 12.0, 37.9] {
            let old = at(time + 40.0 * 400_000.0);
            assert!(old.at.distance(at(time).at) < 1e-3);
            assert!(at(time - 40.0).at.distance(at(time).at) < 1e-3);
        }
    }
    #[test]
    fn nobody_jumps_or_spins_round() {
        let on_and_on = town(vec![leg(0, 0, 3.0, 0), leg(0, 1, 10.0, 0), leg(0, 1, 10.0, leg_flags::BACK)]);
        for f in [there_and_back(), on_and_on, town(vec![leg(0, 0, 3.0, 0)])] {
            let r = Rounds::new(&f);
            let mut last = r.at(&f, 0, 0.0);
            for i in 1..20_000 {
                let now = r.at(&f, 0, i as f64 / 200.0);
                assert!(now.at.distance(last.at) < 0.01, "at {i}");
                assert!(short(now.yaw - last.yaw).abs() < 0.06, "at {i}");
                last = now;
            }
        }
    }
    /// The pace of the body is the share of the walk in it, or the feet slide.
    #[test]
    fn nobody_slides_who_sets_out_or_stops() {
        let f = there_and_back();
        let r = Rounds::new(&f);
        let walks = |t: f64| {
            let now = r.at(&f, 0, t);
            let share = now.did.map_or(1.0, |d| 1.0 - d.1);
            if now.does.which == 1 { share } else { 1.0 - share }
        };
        for t in (0..60).map(|i| 9.9 + i as f64 / 100.0).chain((0..60).map(|i| 19.9 + i as f64 / 100.0)) {
            let pace = r.at(&f, 0, t + 0.005).at.distance(r.at(&f, 0, t - 0.005).at) / 0.01;
            // 10 metres in 10 seconds.
            assert!((pace - walks(t)).abs() < 0.03, "{pace} and {} at {t}", walks(t));
        }
    }
    #[test]
    fn whoever_dances_looks_as_the_way_says_at_every_moment() {
        // Once round in eight seconds, in sixteen pieces.
        let mut f = town(vec![leg(0, 1, 8.0, leg_flags::TOGETHER)]);
        let turn = |k: u32| TAU * k as f32 / 16.0;
        f.points = (0..=16)
            .map(|k| WayPoint { at: [turn(k).sin(), 0.0, turn(k).cos()], yaw: turn(k), part: k as f32 / 16.0 })
            .collect();
        f.ways[0].points = 17;
        let r = Rounds::new(&f);
        for i in 0..1000 {
            let t = i as f64 * 0.0173;
            let off = short(r.at(&f, 0, t).yaw - TAU * (t / 8.0) as f32);
            assert!(off.abs() < 1e-3, "{off} at {t}");
        }
    }
    /// A right angle: they look where they go all along, and are never far from the way.
    #[test]
    fn whoever_comes_to_a_corner_cuts_it() {
        let mut f = town(vec![leg(0, 1, 10.0, 0)]);
        let point = |x, z, yaw, part| WayPoint { at: [x, 0.0, z], yaw, part };
        f.points = vec![point(0.0, 0.0, 0.0, 0.0), point(0.0, 5.0, PI / 2.0, 0.5), point(5.0, 5.0, PI / 2.0, 1.0)];
        f.ways[0].points = 3;
        let r = Rounds::new(&f);
        for i in 400..600 {
            let t = i as f64 / 100.0;
            let (now, next) = (r.at(&f, 0, t), r.at(&f, 0, t + 0.01));
            let goes = next.at - now.at;
            assert!(short(goes.x.atan2(goes.z) - now.yaw).abs() < 0.35, "at {t}");
            assert!(goes.length() > 0.0069 && now.at.distance(Vec3::new(0.0, 0.0, 5.0)) > 0.15);
        }
        assert!(r.at(&f, 0, 5.0).at.distance(Vec3::new(0.0, 0.0, 5.0)) < 0.2);
    }
    #[test]
    fn whoever_begins_together_is_at_the_same_moment() {
        let mut f = town(vec![leg(0, 0, 4.0, leg_flags::TOGETHER), leg(1, 0, 6.0, leg_flags::TOGETHER)]);
        f.legs[1].does = 1;
        let r = Rounds::new(&f);
        assert_eq!(r.at(&f, 0, 3.0).does, Does { which: 0, since: Some(3.0) });
        let now = r.at(&f, 0, 4.1);
        assert!((now.does.since.unwrap() - 0.1).abs() < 1e-4);
        assert!((now.did.unwrap().0.since.unwrap() - 4.1).abs() < 1e-4);
    }
    #[test]
    fn moments_are_a_whole_body_and_a_loop_has_no_end() {
        let sum = |m: &[Moment]| m.iter().map(|m| m.weight).sum::<f32>();
        for t in 0..100 {
            let mut out = Vec::new();
            mix(&act(4, true), 4, t as f64 * 0.07, 1.0, &mut out);
            assert!((sum(&out) - 1.0).abs() < 1e-5);
            assert!(out.iter().all(|m| (4..8).contains(&m.which)));
        }
        let mut out = Vec::new();
        mix(&act(4, true), 4, 1.75, 1.0, &mut out);
        assert_eq!((out[0].which, out[1].which), (7, 4));
        out.clear();
        mix(&act(4, false), 0, 9.0, 1.0, &mut out);
        assert_eq!(out, [Moment { which: 3, weight: 1.0 }]);
    }
}
