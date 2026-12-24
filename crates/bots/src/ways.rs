//! The ways of one kind of zone, worked out beforehand: between its gates, and to all that there is to do. So a page
//! needs no net of places and no time to look for ways. `bin/ways.rs` writes them.
//!
//! They belong to one zone file and to the lines about that zone in the world's texts: `Stamp`. With any other, nobody
//! may go by them, since a wall may stand there now.

use crate::data::{PITCH, World};
use crate::finder::{Answer, Ask, Finder};
use crate::paths::{Found, Goal, Need};
use glam::Vec3;
use std::cmp::Reverse;
use std::collections::BinaryHeap;

const MAGIC: [u8; 8] = *b"WSWAYS1\n";
/// Metres of a step in the file: a place is within 4 mm.
const FINE: f32 = 1.0 / 128.0;
/// Places that a search may look at.
const MOST: usize = 250_000;
/// Each place is joined to so many of the nearest others.
const JOINED: usize = 4;
/// Two places to look about from are at least so far apart.
const APART: f32 = 25.0;
const VIEWS: usize = 6;
const SWIMS: usize = 3;
/// Where people sit together, in metres from the middle.
const RING: f32 = 7.0;
const PLACES: usize = 8;

/// The first bytes of `ZoneHead::root_hash`, and `hash16` of what the world's texts say of the zone.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Stamp(pub [u8; 16], pub [u8; 16]);

/// What there is at a place. The numbers are those in `Spots`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum What {
    /// The number of its side in `bot::SIDES`.
    Gate(u8),
    Ladder(u16),
    /// Which lift, and at which of its stops one gets on here. `Place::aboard` leads onto it.
    Lift(u16, u8),
    Crate(u16),
    /// In deep water.
    Swim,
    View,
    /// One of the places round the middle.
    Middle(u8),
}
impl What {
    fn word(self) -> u32 {
        let [kind, a, b]: [u32; 3] = match self {
            What::Gate(n) => [0, 0, n.into()],
            What::Ladder(n) => [1, n.into(), 0],
            What::Lift(n, stop) => [2, n.into(), stop.into()],
            What::Crate(n) => [3, n.into(), 0],
            What::Swim => [4, 0, 0],
            What::View => [5, 0, 0],
            What::Middle(n) => [6, 0, n.into()],
        };
        kind | a << 8 | b << 24
    }
    fn of(word: u32) -> Option<What> {
        let (a, b) = ((word >> 8) as u16, (word >> 24) as u8);
        Some(match word & 0xff {
            0 if b < 4 => What::Gate(b),
            1 => What::Ladder(a),
            2 => What::Lift(a, b),
            3 => What::Crate(a),
            4 => What::Swim,
            5 => What::View,
            6 => What::Middle(b),
            _ => return None,
        })
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Place {
    pub what: What,
    pub at: Vec3,
    /// From there onto the lift.
    pub aboard: Vec<Vec3>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Way {
    pub from: u16,
    pub to: u16,
    /// There is room for somebody who rides.
    pub rides: bool,
    /// Its first is the place that it comes from, and its last the one that it leads to.
    pub points: Vec<Vec3>,
}
impl Way {
    pub fn long(&self) -> f32 {
        self.points.windows(2).map(|p| p[0].distance(p[1])).sum()
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Ways {
    pub stamp: Stamp,
    pub places: Vec<Place>,
    pub ways: Vec<Way>,
}

/// Three bytes a number, which hold far more than a zone.
fn put(to: &mut Vec<u8>, points: &[Vec3]) {
    to.extend((points.len() as u16).to_le_bytes());
    for v in points.iter().flat_map(|p| p.to_array()) {
        let v = (v / FINE).round().clamp(-8e6, 8e6) as i32;
        to.extend(&v.to_le_bytes()[..3]);
    }
}

struct Reads<'a>(&'a [u8]);
impl<'a> Reads<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let (a, b) = self.0.split_at_checked(n)?;
        self.0 = b;
        Some(a)
    }
    fn array<const N: usize>(&mut self) -> Option<[u8; N]> {
        self.take(N)?.try_into().ok()
    }
    fn short(&mut self) -> Option<u16> {
        self.array().map(u16::from_le_bytes)
    }
    fn points(&mut self) -> Option<Vec<Vec3>> {
        let n = usize::from(self.short()?);
        let one = |b: &[u8]| (i32::from_le_bytes([0, b[0], b[1], b[2]]) >> 8) as f32 * FINE;
        let point = |b: &[u8; 9]| Vec3::new(one(&b[..3]), one(&b[3..6]), one(&b[6..]));
        Some(
            self.take(n * 9)?
                .as_chunks::<9>()
                .0
                .iter()
                .map(point)
                .collect(),
        )
    }
}

/// The ways of all zones in one file, `name.ways` beside `name.wsworld`: of each its name and its own bytes.
pub fn all(zones: &[(String, Vec<u8>)]) -> Vec<u8> {
    let mut to = Vec::new();
    for (name, bytes) in zones {
        to.push(name.len() as u8);
        to.extend(name.as_bytes());
        to.extend((bytes.len() as u32).to_le_bytes());
        to.extend(bytes);
    }
    to
}

/// Those of one zone in there.
pub fn one<'a>(all: &'a [u8], name: &str) -> Option<&'a [u8]> {
    let mut r = Reads(all);
    loop {
        let [len] = r.array::<1>()?;
        let is_it = r.take(len.into())? == name.as_bytes();
        let len = u32::from_le_bytes(r.array()?);
        let bytes = r.take(len as usize)?;
        if is_it {
            return Some(bytes);
        }
    }
}

impl Ways {
    pub fn write(&self) -> Vec<u8> {
        let mut to = MAGIC.to_vec();
        to.extend(self.stamp.0);
        to.extend(self.stamp.1);
        to.extend((self.places.len() as u16).to_le_bytes());
        to.extend((self.ways.len() as u16).to_le_bytes());
        for p in &self.places {
            to.extend(p.what.word().to_le_bytes());
            put(&mut to, &[p.at]);
            put(&mut to, &p.aboard);
        }
        for w in &self.ways {
            to.extend(w.from.to_le_bytes());
            to.extend(w.to.to_le_bytes());
            to.push(w.rides.into());
            put(&mut to, &w.points);
        }
        to
    }

    /// None if anything in it isn't as it should be.
    pub fn read(bytes: &[u8]) -> Option<Ways> {
        let mut r = Reads(bytes);
        if r.array()? != MAGIC {
            return None;
        }
        let stamp = Stamp(r.array()?, r.array()?);
        let (places, ways) = (r.short()?, r.short()?);
        let mut all = Ways {
            stamp,
            ..Ways::default()
        };
        for _ in 0..places {
            let what = What::of(u32::from_le_bytes(r.array()?))?;
            let at = *r.points()?.first()?;
            let aboard = r.points()?;
            all.places.push(Place { what, at, aboard });
        }
        for _ in 0..ways {
            let (from, to) = (r.short()?, r.short()?);
            let [rides] = r.array::<1>()?;
            let points = r.points()?;
            if from >= places || to >= places || points.len() < 2 {
                return None;
            }
            all.ways.push(Way {
                from,
                to,
                rides: rides != 0,
                points,
            });
        }
        r.0.is_empty().then_some(all)
    }

    /// The numbers of the ways that lead from one place to another, the shortest there is.
    pub fn between(&self, from: usize, to: usize, rides: bool) -> Option<Vec<usize>> {
        let mut best = vec![(f32::MAX, usize::MAX); self.places.len()];
        let mut open = BinaryHeap::new();
        best.get_mut(from)?.0 = 0.0;
        // In centimetres, since a float has no order.
        open.push(Reverse((0u32, from)));
        while let Some(Reverse((cost, at))) = open.pop() {
            if at == to {
                break;
            }
            if cost as f32 > best[at].0 * 100.0 + 1.0 {
                continue;
            }
            let leads = |w: &(usize, &Way)| usize::from(w.1.from) == at && (w.1.rides || !rides);
            for (i, w) in self.ways.iter().enumerate().filter(leads) {
                let (next, cost) = (usize::from(w.to), best[at].0 + w.long());
                if cost < best[next].0 {
                    best[next] = (cost, i);
                    open.push(Reverse(((cost * 100.0) as u32, next)));
                }
            }
        }
        let (mut at, mut all) = (to, Vec::new());
        while at != from {
            let i = best.get(at)?.1;
            all.push(i);
            at = usize::from(self.ways.get(i)?.from);
        }
        all.reverse();
        Some(all)
    }

    /// Drops all that one doesn't get to from a gate, or not back from: whoever went there would stay for ever.
    fn keep_what_leads_back(&mut self) -> Vec<Place> {
        let ends = |w: &Way| [w.from, w.to].map(usize::from);
        // A gate counts if one gets in by it and out.
        let counts = |i: usize| {
            let [from, to] = [0, 1].map(|k| self.ways.iter().any(|w| ends(w)[k] == i));
            matches!(self.places[i].what, What::Gate(_)) && from && to
        };
        let gates: Vec<usize> = (0..self.places.len()).filter(|i| counts(*i)).collect();
        let reach = |back: bool| {
            let mut seen = vec![false; self.places.len()];
            let mut open = gates.clone();
            while let Some(i) = open.pop() {
                if std::mem::replace(&mut seen[i], true) {
                    continue;
                }
                for w in &self.ways {
                    let [from, to] = ends(w);
                    let (a, b) = if back { (to, from) } else { (from, to) };
                    if a == i && !seen[b] {
                        open.push(b);
                    }
                }
            }
            seen
        };
        let (there, back) = (reach(false), reach(true));
        let mut number = vec![None; self.places.len()];
        let (mut kept, mut lost) = (Vec::new(), Vec::new());
        for (i, p) in std::mem::take(&mut self.places).into_iter().enumerate() {
            if there[i] && back[i] {
                number[i] = Some(kept.len() as u16);
                kept.push(p);
            } else {
                lost.push(p);
            }
        }
        self.places = kept;
        self.ways.retain_mut(|w| {
            let [Some(from), Some(to)] = [w.from, w.to].map(|n| number[usize::from(n)]) else {
                return false;
            };
            (w.from, w.to) = (from, to);
            true
        });
        lost
    }

    /// Looks for all of them, which takes a minute or so, and says what nobody gets to, and why.
    pub fn find(world: &World, finder: &Finder, kind: usize, stamp: Stamp) -> (Ways, Vec<String>) {
        let ask = |ask| {
            finder.ask(0, kind, ask);
            finder.answers.recv().ok().map(|a| a.1)
        };
        let way = |from: Vec3, goal: Goal, rides: bool| {
            let need = Need { rides, most: MOST };
            match ask(Ask::Way { from, goal, need }) {
                Some(Answer::Way(f)) => f,
                _ => Found::Nothing,
            }
        };
        let place = |what, at| Place {
            what,
            at,
            aboard: Vec::new(),
        };
        let mut all = Ways {
            stamp,
            ..Ways::default()
        };
        let mut notes = Vec::new();
        for (n, side) in crate::bot::SIDES.iter().enumerate() {
            let at = crate::bot::gate(*side, 1.0);
            all.places.push(place(What::Gate(n as u8), at));
        }
        let start = all.places[0].at;

        // On the ground as it is there: what is asked for may lie a little over it or beside it.
        let spots = &world.kinds[kind].spots;
        let mut goals = Vec::new();
        for (n, l) in spots.ladders.iter().enumerate() {
            goals.push((What::Ladder(n as u16), l.foot + l.out * 0.9, 1.0, true));
        }
        for (n, at) in spots.crates.iter().enumerate() {
            goals.push((What::Crate(n as u16), *at, 1.4, true));
        }
        for n in 0..PLACES {
            let turn = n as f32 / PLACES as f32 * std::f32::consts::TAU;
            let at = Vec3::new(turn.sin(), 0.0, turn.cos()) * RING;
            goals.push((What::Middle(n as u8), at, 1.5, false));
        }
        for (what, at, near, level) in goals {
            let why = match way(start, Goal { at, near, level }, false) {
                Found::Way(p) => {
                    all.places.extend(p.last().map(|p| place(what, *p)));
                    continue;
                }
                Found::Near(p) => {
                    let end = p.last().copied().unwrap_or(start);
                    let short = end.distance(at);
                    format!("the way ends {short:.0} m short, at {end:.1}")
                }
                Found::Shut(n) => format!("no way, {n} places round the gate"),
                Found::Nothing => "nothing there".into(),
            };
            notes.push(format!("{what:?} at {at:.1}: {why}"));
        }
        for n in 0..spots.lifts.len() {
            let Some(Answer::Lift(stops)) = ask(Ask::Lift { number: n }) else {
                continue;
            };
            for (stop, aboard) in stops.iter().enumerate() {
                let Some(aboard) = aboard.clone().filter(|a| !a.is_empty()) else {
                    continue;
                };
                all.places.push(Place {
                    what: What::Lift(n as u16, stop as u8),
                    at: aboard[0],
                    aboard,
                });
            }
        }
        // As high up as one gets on each side.
        for n in 0..2 * VIEWS {
            let turn = n as f32 / (2 * VIEWS) as f32 * std::f32::consts::TAU;
            let at = Vec3::new(turn.sin() * PITCH * 0.3, 60.0, turn.cos() * PITCH * 0.3);
            let count = |all: &Ways, w| all.places.iter().filter(|p| p.what == w).count();
            if count(&all, What::View) < VIEWS {
                let goal = Goal {
                    at,
                    near: 1.0,
                    level: true,
                };
                let end = match way(start, goal, false) {
                    Found::Way(p) | Found::Near(p) => p.last().copied(),
                    _ => None,
                };
                let is_new = |e: &Vec3| {
                    let near = |p: &Place| p.what == What::View && e.distance(p.at) < APART;
                    !all.places.iter().any(near)
                };
                if let Some(at) = end.filter(is_new) {
                    all.places.push(place(What::View, at));
                }
            }
            if world.water_of(kind).is_some() && count(&all, What::Swim) < SWIMS {
                let from = all.places[n % all.places.len()].at;
                if let Some(Answer::Way(Found::Way(p))) = ask(Ask::Swim {
                    from,
                    within: 150.0,
                }) {
                    all.places.extend(p.last().map(|p| place(What::Swim, *p)));
                }
            }
        }

        let is_gate = |p: &Place| matches!(p.what, What::Gate(_));
        for i in 0..all.places.len() {
            let here = all.places[i].at;
            let far = |j: &usize| here.distance(all.places[*j].at);
            let mut others: Vec<usize> = (0..all.places.len()).filter(|j| *j != i).collect();
            others.sort_by(|a, b| far(a).total_cmp(&far(b)));
            // The gates all with each other, and everything with its nearest gate.
            let gates = others.iter().filter(|j| is_gate(&all.places[**j]));
            let gates = gates.take(if is_gate(&all.places[i]) { 3 } else { 1 });
            let mut to: Vec<usize> = gates.chain(others.iter().take(JOINED)).copied().collect();
            to.sort_unstable();
            to.dedup();
            for (a, b) in to.into_iter().flat_map(|j| [(i, j), (j, i)]) {
                if all
                    .ways
                    .iter()
                    .any(|w| [w.from, w.to].map(usize::from) == [a, b])
                {
                    continue;
                }
                let [from, end] = [a, b].map(|n| all.places[n].at);
                let goal = Goal {
                    at: end,
                    near: 1.0,
                    level: true,
                };
                // With room for a mount if there is such a way.
                let found = [true, false].into_iter().find_map(|rides| {
                    let Found::Way(p) = way(from, goal, rides) else {
                        return None;
                    };
                    Some((p, rides))
                });
                let Some((mut points, rides)) = found else {
                    continue;
                };
                if points.last() != Some(&end) {
                    points.push(end);
                }
                if points.len() > 1 {
                    all.ways.push(Way {
                        from: a as u16,
                        to: b as u16,
                        rides,
                        points,
                    });
                }
            }
        }
        for p in all.keep_what_leads_back() {
            let Place { what, at, .. } = p;
            notes.push(format!("{what:?} at {at:.1}: no way there, or none back"));
        }
        (all, notes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::made;
    use std::sync::Arc;

    fn three() -> Ways {
        let at = |x: f32| Vec3::new(x, -200.25, 281.0 - x);
        let place = |what, x, aboard| Place {
            what,
            at: at(x),
            aboard,
        };
        let way = |from: u16, to: u16, a: f32, b: f32| Way {
            from,
            to,
            rides: from == 0,
            points: vec![at(a), at((a + b) / 2.0), at(b)],
        };
        Ways {
            stamp: Stamp([7; 16], [9; 16]),
            places: vec![
                place(What::Gate(2), 0.0, vec![]),
                place(What::Lift(300, 2), 5.0, vec![at(5.0), at(6.0)]),
                place(What::Middle(7), 20.0, vec![]),
            ],
            ways: vec![
                way(0, 1, 0.0, 5.0),
                way(1, 2, 5.0, 20.0),
                way(2, 0, 20.0, 0.0),
            ],
        }
    }

    #[test]
    fn what_is_written_is_read_again_and_nothing_else() {
        let ways = three();
        let bytes = ways.write();
        assert_eq!(Ways::read(&bytes), Some(ways));
        for n in 0..bytes.len() {
            assert_eq!(Ways::read(&bytes[..n]), None, "{n} bytes");
        }
        let mut long = bytes.clone();
        long.push(0);
        assert_eq!(Ways::read(&long), None);
    }

    #[test]
    fn a_file_has_the_ways_of_many_zones() {
        let zones = [
            ("a".to_string(), vec![1, 2, 3]),
            ("bc".to_string(), three().write()),
        ];
        let file = all(&zones);
        assert_eq!(one(&file, "a"), Some(&[1, 2, 3][..]));
        assert_eq!(one(&file, "bc").and_then(Ways::read), Some(three()));
        assert_eq!(one(&file, "b"), None);
        assert_eq!(one(&file[..9], "bc"), None);
    }

    #[test]
    fn the_shortest_way_goes_over_other_places() {
        let ways = three();
        assert_eq!(ways.between(0, 2, false), Some(vec![0, 1]));
        assert_eq!(ways.between(1, 0, false), Some(vec![1, 2]));
        // Only the first has room for a mount.
        assert_eq!(ways.between(0, 1, true), Some(vec![0]));
        assert_eq!(ways.between(0, 2, true), None);
        assert_eq!(ways.between(1, 1, false), Some(vec![]));
    }

    #[test]
    fn nobody_is_sent_where_no_way_leads_back() {
        let mut ways = three();
        assert!(ways.clone().keep_what_leads_back().is_empty());
        ways.ways.pop();
        assert_eq!(ways.keep_what_leads_back().len(), 3);
        assert!(ways.places.is_empty() && ways.ways.is_empty());
    }

    #[test]
    fn without_ground_at_the_gates_there_are_no_ways() {
        // The yard is smaller than a cell.
        let world = Arc::new(made::yard());
        let finder = Finder::new(world.clone(), 1.0);
        let (ways, notes) = Ways::find(&world, &finder, 0, Stamp::default());
        assert!(ways.places.is_empty() && ways.ways.is_empty() && !notes.is_empty());
    }
}
