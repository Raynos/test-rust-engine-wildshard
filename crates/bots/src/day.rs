//! What a bot does with its day: it leaves the place where people meet on a mount, on its board or on foot, goes to a zone that it
//! was least in, does a few things there that belong to the zone, comes back, and rests with the others.

use crate::bot::{Bot, Now, Pace, SIDES, Todo, gate, level};
use crate::data::{PITCH, Spots, World};
use crate::finder::{Answer, Ask, Finder};
use crate::paths::{Found, Goal, Need};
use crate::ways::{Ways, What};
use glam::Vec3;
use std::collections::HashMap;
use std::time::{Duration, Instant};
use touch::BOARD;

/// So long it rests where people meet, in seconds.
const RESTS: [f32; 2] = [20.0, 60.0];
/// It tries so many things in a zone at most.
const TURNS: u8 = 6;
/// Seconds for which nobody tries again what couldn't be got to.
const SHUNS: f64 = 900.0;
/// Seconds that somebody waits for a lift or a ferry to come.
pub(crate) const PATIENCE: f64 = 100.0;
/// All ways are to be known after so many seconds, or the bots come in without them.
const LEARNS: u64 = 240;
/// Bots have numbers below this.
const NOBODY: usize = 1000;

/// What there is to do in a zone.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Thing {
    Ladder,
    Lift,
    /// Goes far, and not only up: a ship, a raft, a cart on rails.
    Ferry,
    Swim,
    Crate,
    View,
}
impl Thing {
    pub const ALL: [Thing; 6] = [
        Thing::Ladder,
        Thing::Lift,
        Thing::Ferry,
        Thing::Swim,
        Thing::Crate,
        Thing::View,
    ];
    pub fn name(self) -> &'static str {
        ["ladders", "lifts", "ferries", "swims", "crates", "views"][self as usize]
    }
}

/// How it travels today.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Travels {
    Steed,
    Board,
    Runs,
}

/// Its plan.
#[derive(Clone, Debug)]
pub struct Day {
    /// The cell that it is going to, or in.
    pub to: [i32; 2],
    /// Things that it still wants to do there.
    pub left: u8,
    turns: u8,
    /// Tries to get out of this cell.
    pub tries: u8,
    pub(crate) by: Travels,
    /// What it is about, and which one of them. Of a crate, where it lay.
    pub now: Option<(Thing, usize)>,
    pub crate_at: Vec3,
    /// What went wrong on this stay.
    failed: [u8; 6],
    been: HashMap<[i32; 2], u16>,
}
impl Day {
    /// It has come in somewhere, and begins there.
    pub fn at(cell: [i32; 2]) -> Day {
        Day {
            to: cell,
            left: 2,
            turns: 0,
            tries: 0,
            by: Travels::Runs,
            now: None,
            crate_at: Vec3::ZERO,
            failed: [0; 6],
            been: HashMap::new(),
        }
    }

    /// The same, but it knows where it was.
    pub fn after(self, last: Day) -> Day {
        Day {
            been: last.been,
            ..self
        }
    }
}
impl Default for Day {
    fn default() -> Day {
        Day::at([0, 0])
    }
}

/// What all of them know: where nobody gets to.
#[derive(Default)]
pub struct Places(HashMap<(usize, Thing, usize), f64>);
impl Places {
    pub fn shun(&mut self, kind: usize, thing: Thing, number: usize, now: f64) {
        self.0.insert((kind, thing, number), now + SHUNS);
    }
    fn is_open(&self, kind: usize, thing: Thing, number: usize, now: f64) -> bool {
        self.0.get(&(kind, thing, number)).is_none_or(|t| now > *t)
    }

    /// Nobody tries what no known way leads to, nor a lift of which one gets to fewer than so many `stops` on foot: 1 if
    /// somebody looks where else one gets on, or else 2, since from a single one it leads nowhere.
    pub fn keep_to(&mut self, kind: usize, spots: &Spots, ways: &Ways, stops: usize) {
        let count = |is: &dyn Fn(What) -> bool| ways.places.iter().filter(|p| is(p.what)).count();
        for n in 0..spots.ladders.len() {
            if count(&|w| w == What::Ladder(n as u16)) == 0 {
                self.shun(kind, Thing::Ladder, n, f64::INFINITY);
            }
        }
        for n in 0..spots.crates.len() {
            if count(&|w| w == What::Crate(n as u16)) == 0 {
                self.shun(kind, Thing::Crate, n, f64::INFINITY);
            }
        }
        for (n, lift) in spots.lifts.iter().enumerate() {
            if count(&|w| matches!(w, What::Lift(l, _) if usize::from(l) == n)) < stops {
                let thing = if lift.goes_far() {
                    Thing::Ferry
                } else {
                    Thing::Lift
                };
                self.shun(kind, thing, n, f64::INFINITY);
            }
        }
    }

    /// Before anybody comes in: the ways between the gates, and which things one gets to. Else all would stand and
    /// wait for that in their first minutes. What nobody gets to is told in the notes.
    pub fn learn(&mut self, world: &World, finder: &Finder) -> Vec<String> {
        let began = Instant::now();
        let mut kinds: Vec<usize> = world
            .allowed
            .iter()
            .filter_map(|c| world.kind(*c))
            .collect();
        kinds.sort_unstable();
        kinds.dedup();
        type About = Option<(Thing, usize)>;
        let mut asked: Vec<(usize, About, Vec3)> = Vec::new();
        let first = gate(SIDES[0], 6.0);
        let mut ask = |kind, about, at, ask| {
            finder.ask(NOBODY + asked.len(), kind, ask);
            asked.push((kind, about, at));
        };
        for &kind in &kinds {
            // The far end of most lifts is where only they lead, so they are looked at in any case.
            for (i, l) in world.kinds[kind].spots.lifts.iter().enumerate() {
                let thing = if l.goes_far() {
                    Thing::Ferry
                } else {
                    Thing::Lift
                };
                let at = l.stops[0].pose.pos;
                ask(kind, Some((thing, i)), at, Ask::Lift { number: i });
            }
            if let Some(ways) = finder.ways_of(kind) {
                self.keep_to(kind, &world.kinds[kind].spots, ways, 1);
                continue;
            }
            let to = |at: Vec3, near, rides, level| Ask::Way {
                from: first,
                goal: Goal { at, near, level },
                need: Need {
                    rides,
                    most: 60_000,
                },
            };
            for side in &SIDES[1..] {
                let at = gate(*side, 2.0);
                ask(kind, None, at, to(at, 2.5, true, true));
            }
            let spots = &world.kinds[kind].spots;
            for (i, l) in spots.ladders.iter().enumerate() {
                let at = l.foot + l.out * 0.9;
                ask(kind, Some((Thing::Ladder, i)), at, to(at, 1.0, false, true));
            }
            for (i, at) in spots.crates.iter().enumerate() {
                ask(
                    kind,
                    Some((Thing::Crate, i)),
                    *at,
                    to(*at, 1.4, false, true),
                );
            }
        }
        let mut notes = Vec::new();
        let (count, mut heard) = (asked.len(), 0);
        while heard < count {
            let Some(left) = Duration::from_secs(LEARNS).checked_sub(began.elapsed()) else {
                break;
            };
            let Ok((who, answer)) = finder.answers.recv_timeout(left) else {
                break;
            };
            heard += 1;
            let Some((kind, about, at)) = who.checked_sub(NOBODY).and_then(|i| asked.get(i)) else {
                continue;
            };
            let short = match answer {
                Answer::Way(Found::Way(_)) => continue,
                Answer::Way(Found::Near(p)) => {
                    let end = p.last().copied().unwrap_or(first);
                    format!("the way ends {:.0} m short, at {end:.1}", end.distance(*at))
                }
                Answer::Way(Found::Shut(n)) => format!("no way, only {n} places round the gate"),
                Answer::Way(Found::Nothing) => "nothing there".into(),
                Answer::Lift(ways) => {
                    let good = ways.iter().flatten().count();
                    if good > 1 {
                        continue;
                    }
                    format!("one gets on at {good} of its {} stops", ways.len())
                }
            };
            let name = &world.kinds[*kind].name;
            let what = match about {
                Some((thing, n)) => {
                    // A lift goes its round for ever, so that is no better another time.
                    let since = match thing {
                        Thing::Lift | Thing::Ferry => f64::INFINITY,
                        _ => 0.0,
                    };
                    self.shun(*kind, *thing, *n, since);
                    format!("{} {n}", thing.name())
                }
                None => "gate".into(),
            };
            notes.push(format!("{name}: {what} at {at:.1}: {short}"));
        }
        notes.push(format!(
            "{heard} of {count} ways are known after {:.0} s",
            began.elapsed().as_secs_f64()
        ));
        notes
    }
}

impl Bot {
    /// What next?
    pub(crate) fn think(&mut self, now: &mut Now) {
        let (cell, world) = (self.body.cell, now.world);
        self.began = None;
        self.tries = 0;
        self.day.now = None;
        let Some(kind) = world.kind(cell).filter(|_| world.is_allowed(cell)) else {
            // It got out of where bots are.
            return self.goes_away();
        };
        if cell != self.day.to {
            return self.travels(now, kind);
        }
        while self.day.left > 0 && self.day.turns < TURNS {
            self.day.turns += 1;
            if self.picks(now, kind) {
                return;
            }
        }
        match world.home() {
            Some(home) if home != cell => {
                (self.day.to, self.day.tries) = (home, 0);
                self.travels(now, kind);
            }
            _ => self.rests_and_leaves(now, kind),
        }
    }

    /// Something of this zone that it has done least. Whether there is any.
    fn picks(&mut self, now: &Now, kind: usize) -> bool {
        let spots = &now.world.kinds[kind].spots;
        let time = now.time;
        let open = |thing, count: usize| -> Vec<usize> {
            (0..count)
                .filter(|n| now.places.is_open(kind, thing, *n, time))
                .collect()
        };
        let lifts = |far: bool, thing| {
            let mut all = open(thing, spots.lifts.len());
            all.retain(|n| spots.lifts[*n].goes_far() == far && now.clock.is_some());
            all
        };
        let water = usize::from(now.world.water_of(kind).is_some());
        let mut best: Option<(f32, Thing, Vec<usize>)> = None;
        for thing in Thing::ALL {
            let all = match thing {
                Thing::Ladder => open(thing, spots.ladders.len()),
                Thing::Lift => lifts(false, thing),
                Thing::Ferry => lifts(true, thing),
                Thing::Swim => open(thing, water),
                Thing::Crate => open(thing, now.crates.len()),
                Thing::View => vec![0],
            };
            let failed = self.day.failed[thing as usize];
            if self.body.glides() && !matches!(thing, Thing::View | Thing::Ladder) {
                continue;
            }
            // Twice in vain is enough for one stay, but one can always look about.
            if all.is_empty() || failed > 1 && thing != Thing::View {
                continue;
            }
            let cost = self.tally.did[thing as usize] as f32 + f32::from(failed) + self.rng.roll();
            if best.as_ref().is_none_or(|b| cost < b.0) {
                best = Some((cost, thing, all));
            }
        }
        let Some((_, thing, all)) = best else {
            return false;
        };
        let Some(&n) = self.rng.one(&all) else {
            return false;
        };
        let pace = Pace::Walks(self.rng.upto(0.6, 1.0));
        let goal = |at, near| Goal {
            at,
            near,
            level: true,
        };
        self.day.now = Some((thing, n));
        match thing {
            Thing::Ladder => {
                let l = spots.ladders[n];
                let at = l.foot + l.out * 0.9;
                let secs = self.rng.upto(1.0, 3.0);
                self.script.extend([
                    Todo::Way(goal(at, 1.0), pace, 40_000),
                    Todo::Along(vec![at], pace),
                    Todo::Up(l),
                    Todo::Wait(secs, None),
                    Todo::Down(l),
                ]);
            }
            Thing::Lift | Thing::Ferry => self.script.push_back(Todo::Lift(n)),
            Thing::Swim => {
                self.script.push_back(Todo::Swim(120.0));
                self.script.push_back(Todo::Did(thing));
                self.script.push_back(Todo::Swim(20.0));
                return true;
            }
            Thing::Crate => {
                let at = now.crates[n];
                self.day.crate_at = at;
                self.script
                    .push_back(Todo::Way(goal(at, 1.4), pace, 40_000));
                self.script.push_back(Todo::Push(n));
            }
            Thing::View => {
                // As high up as it gets on that side.
                let turn = self.rng.upto(0.0, std::f32::consts::TAU);
                let most = PITCH * 0.5 - 20.0;
                let far = Vec3::new(turn.sin(), 0.0, turn.cos()) * self.rng.upto(40.0, 80.0);
                let at = self.body.feet() + far + Vec3::Y * 60.0;
                let at = Vec3::new(at.x.clamp(-most, most), at.y, at.z.clamp(-most, most));
                let secs = self.rng.upto(2.0, 5.0);
                self.script.extend([
                    Todo::View(goal(at, 1.0), pace, 5000),
                    Todo::Wait(secs, Some(at + far * 10.0)),
                ]);
            }
        }
        self.script.push_back(Todo::Did(thing));
        true
    }

    /// It couldn't do what it was about.
    pub(crate) fn fails(&mut self, now: &mut Now, why: &str) {
        let Some((thing, n)) = self.day.now.take() else {
            return;
        };
        self.day.failed[thing as usize] += 1;
        self.tally.failed[thing as usize] += 1;
        let Some(kind) = now.world.kind(self.body.cell).filter(|_| !why.is_empty()) else {
            return;
        };
        // For others the lift or the view is as good as before.
        if matches!(thing, Thing::Ladder | Thing::Crate) {
            now.places.shun(kind, thing, n, now.time);
        }
        self.says(now, &format!("{} {n}: {why}", thing.name()));
    }

    /// Into the ring where people meet, and when it has rested on the way to another zone.
    fn rests_and_leaves(&mut self, now: &Now, kind: usize) {
        let cell = self.body.cell;
        let turn = self.number as f32 * 2.4;
        let at = Vec3::new(turn.sin(), 0.0, turn.cos()) * self.rng.upto(5.0, 9.0);
        let goal = Goal {
            at,
            near: 1.5,
            level: false,
        };
        self.script
            .push_back(Todo::Way(goal, Pace::Walks(0.9), 60_000));
        self.script
            .push_back(Todo::Rest(self.rng.upto(RESTS[0], RESTS[1])));

        *self.day.been.entry(cell).or_default() += 1;
        let been = std::mem::take(&mut self.day.been);
        let mut best = (f32::MAX, cell);
        for &c in now.world.allowed.iter().filter(|c| **c != cell) {
            let cost = f32::from(been.get(&c).copied().unwrap_or(0)) + self.rng.roll();
            if cost < best.0 {
                best = (cost, c);
            }
        }
        let by = match self.rng.roll() {
            r if r < 0.4 => Travels::Steed,
            r if r < 0.75 => Travels::Board,
            _ => Travels::Runs,
        };
        let left = if self.rng.roll() < 0.5 { 2 } else { 3 };
        self.day = Day {
            left,
            by,
            been,
            ..Day::at(best.1)
        };
        *self.day.been.entry(best.1).or_default() += 1;
        if best.1 != cell {
            self.travels(now, kind);
        }
    }

    /// To the next cell on the way to where it wants.
    fn travels(&mut self, now: &Now, kind: usize) {
        let (cell, to) = (self.body.cell, self.day.to);
        let far = |c: [i32; 2]| (to[0] - c[0]).abs() + (to[1] - c[1]).abs();
        let next = |s: &[i32; 2]| [cell[0] + s[0], cell[1] + s[1]];
        self.day.tries += 1;
        // Through a gate that it doesn't get to there may be no way: then round about.
        let any = self.day.tries > 3;
        if self.day.tries > 8 {
            // From a few steps back there may be one.
            self.day.tries = 3;
            return self.goes_away();
        }
        let open: Vec<[i32; 2]> = SIDES
            .iter()
            .filter(|s| now.world.is_allowed(next(s)) && (any || far(next(s)) < far(cell)))
            .copied()
            .collect();
        let Some(&side) = self.rng.one(&open) else {
            return self.goes_away();
        };
        let pace = match self.day.by {
            Travels::Steed if now.world.only_boards => Pace::Rides(&BOARD),
            Travels::Runs => Pace::Runs,
            Travels::Board => Pace::Rides(&BOARD),
            // Where the zone has none, they take their board.
            Travels::Steed => Pace::Rides(now.world.kinds[kind].steed().unwrap_or(&BOARD)),
        };
        let goal = Goal {
            at: gate(side, 2.0),
            near: 2.5,
            level: true,
        };
        self.script.push_back(Todo::Way(goal, pace, 60_000));
        self.script.push_back(Todo::Cross(side, pace));
    }
}

/// For who waits for a lift: seconds until it is time to get on, which is now if there are `needs` of them left, but
/// no more than `lead` beyond that.
pub fn opens(stop: &crate::data::Stop, period: f64, part: f64, needs: f64, lead: f64) -> f64 {
    let until = stop.until - needs;
    let from = (stop.from + 0.3).max(until - lead);
    if from > until {
        return f64::INFINITY;
    }
    let after = |round: f64| part <= until + round;
    let round = if after(0.0) { 0.0 } else { period };
    (from + round - part).max(0.0)
}

/// The stop of these at which it is time soonest, if somebody waits for that at all. `far`: seconds to walk to each.
pub fn soonest(lift: &crate::data::Lift, stops: &[(usize, f64)], clock: f64) -> Option<usize> {
    let wait = |&(i, far): &(usize, f64)| {
        let part = (clock + far).rem_euclid(lift.period);
        (i, opens(&lift.stops[i], lift.period, part, 2.0, 6.0))
    };
    let best = stops.iter().map(wait).min_by(|a, b| a.1.total_cmp(&b.1))?;
    (best.1 < PATIENCE).then_some(best.0)
}

pub(crate) fn off_by(a: Vec3, b: Vec3) -> f32 {
    level(a - b).length()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::{Lift, Stop, made};
    use crate::known::Known;
    use crate::ways::Place;
    use touch::mover::Pose;

    #[test]
    fn it_knows_when_to_get_on() {
        let stop = Stop {
            from: 10.0,
            until: 30.0,
            pose: Pose::NONE,
        };
        let at = |part| opens(&stop, 60.0, part, 4.0, 6.0);
        assert_eq!(at(0.0), 20.0);
        assert_eq!(at(19.0), 1.0);
        assert_eq!(at(22.0), 0.0);
        assert_eq!(at(26.0), 0.0);
        // Too late for this round.
        assert_eq!(at(27.0), 53.0);
        assert!(opens(&stop, 60.0, 0.0, 25.0, 6.0).is_infinite());
    }

    #[test]
    fn what_nobody_gets_to_is_left_alone_for_a_while() {
        let mut p = Places::default();
        p.shun(3, Thing::Ladder, 1, 0.0);
        assert!(!p.is_open(3, Thing::Ladder, 1, 10.0) && p.is_open(3, Thing::Ladder, 2, 10.0));
        assert!(p.is_open(3, Thing::Ladder, 1, SHUNS + 1.0));
    }

    #[test]
    fn a_lift_with_one_stop_is_left_alone_for_good() {
        let stop = |n: usize, pos| Stop {
            from: n as f64 * 30.0,
            until: n as f64 * 30.0 + 10.0,
            pose: Pose { pos, ..Pose::NONE },
        };
        let lift = |far| Lift {
            number: 0,
            name: "made".into(),
            period: 60.0,
            ends: [Vec3::splat(-1.0), Vec3::ONE],
            stops: vec![stop(0, Vec3::ZERO), stop(1, far)],
        };
        let place = |lift, stop| Place {
            what: What::Lift(lift, stop),
            at: Vec3::ZERO,
            aboard: vec![Vec3::ZERO],
        };
        // Both stops of the first are known, and one of each of the others: a lift and a ferry.
        let (up, along) = (Vec3::Y * 20.0, Vec3::X * 90.0);
        let mut world = made::world(&made::floor());
        world.kinds[0].spots.lifts = vec![lift(up), lift(up), lift(along)];
        let ways = Ways {
            places: vec![place(0, 0), place(0, 1), place(1, 0), place(2, 1)],
            ..Ways::default()
        };
        let all = [(Thing::Lift, 0), (Thing::Lift, 1), (Thing::Ferry, 2)];
        let late = SHUNS * 100.0;
        let open = |p: &Places| all.map(|(thing, n)| p.is_open(0, thing, n, late));

        // As the ways alone have it: somebody may still find another stop on the ground, or nobody looks.
        for (stops, tried) in [(1, [true; 3]), (2, [true, false, false])] {
            let mut p = Places::default();
            p.keep_to(0, &world.kinds[0].spots, &ways, stops);
            assert_eq!(open(&p), tried, "{stops}");
        }
        // Once it is heard that one gets on nowhere else.
        let mut known = Known::new(1);
        known.put(0, ways, vec![2; 3]);
        let mut p = Places::default();
        let notes = p.learn(&world, &Finder::knowing(known));
        assert_eq!(open(&p), [true, false, false], "{notes:?}");
    }
}
