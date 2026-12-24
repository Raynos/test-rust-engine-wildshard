//! Answers what bots ask for by the ways that were worked out beforehand, at once and without looking at any ground.

use crate::finder::{Answer, Ask};
use crate::paths::{Found, Goal};
use crate::ways::{Place, Ways, What};
use glam::Vec3;
use std::cell::RefCell;
use std::sync::Arc;

/// Somebody this near a way is on it: metres level, and up or down.
const ON: [f32; 2] = [4.0, 1.6];
/// Of the ways that somebody is on, so many are tried.
const TRIES: usize = 6;
/// A goal this far over the ground is one for whoever wants to look about: as high up there as one gets.
const HIGH: f32 = 30.0;
/// What a net says that knows much ground, but no way.
const SOME: usize = 1000;

fn level(v: Vec3) -> f32 {
    v.x.hypot(v.z)
}

/// The nearest place on a line, and how far that is.
fn beside(at: Vec3, a: Vec3, b: Vec3) -> (Vec3, f32) {
    let by = (b - a).with_y(0.0);
    let part = (at - a).dot(by) / by.length_squared().max(1e-4);
    let there = a.lerp(b, part.clamp(0.0, 1.0));
    (there, level(at - there))
}

/// The ways of all kinds of zones that are here.
pub struct Known {
    /// By the number of the kind, with how many stops each of its lifts has.
    zones: Vec<Option<(Ways, Vec<usize>)>>,
    rng: RefCell<crate::Rng>,
}

impl Known {
    pub fn new(seed: u32) -> Known {
        Known {
            zones: Vec::new(),
            rng: RefCell::new(crate::Rng(seed)),
        }
    }

    pub fn put(&mut self, kind: usize, ways: Ways, stops: Vec<usize>) {
        if self.zones.len() <= kind {
            self.zones.resize_with(kind + 1, || None);
        }
        self.zones[kind] = Some((ways, stops));
    }

    pub fn of(&self, kind: usize) -> Option<&Ways> {
        self.zones.get(kind)?.as_ref().map(|z| &z.0)
    }

    /// All but `Ask::Shut` have an answer, also where nothing is known.
    pub fn answer(&self, kind: usize, ask: Ask) -> Option<Answer> {
        let roll = self.rng.borrow_mut().roll();
        match self.zones.get(kind) {
            Some(Some((ways, stops))) => ways.answer(ask, stops, roll),
            _ => Ways::default().answer(ask, &[], roll),
        }
    }
}

impl Ways {
    /// The place that a goal means.
    fn meant(&self, from: Vec3, goal: &Goal) -> Option<usize> {
        let looks_about = goal.at.y - from.y > HIGH;
        let fits = |p: &Place| {
            if looks_about {
                return p.what == What::View && p.at.distance(from) > 8.0;
            }
            // Others may stand where they were made to stand: the ring is no more exact than that.
            let more = if goal.level { 1.5 } else { 4.0 };
            let off = p.at - goal.at;
            level(off) <= goal.near + more && (!goal.level || off.y.abs() < 1.5)
        };
        let far = |i: &usize| level(self.places[*i].at - goal.at);
        (0..self.places.len())
            .filter(|i| fits(&self.places[*i]))
            .min_by(|a, b| far(a).total_cmp(&far(b)))
    }

    /// From wherever somebody stands on one of the ways, or near it, to a place.
    pub fn from_here(&self, from: Vec3, to: usize, rides: bool) -> Option<Vec<Vec3>> {
        let mut starts: Vec<(f32, usize, usize)> = Vec::new();
        for (i, w) in self.ways.iter().enumerate().filter(|w| w.1.rides || !rides) {
            let near = |(k, p): (usize, &[Vec3])| {
                let (there, far) = beside(from, p[0], p[1]);
                (far < ON[0] && (from.y - there.y).abs() < ON[1]).then_some((far, i, k))
            };
            let best = w.points.windows(2).enumerate().filter_map(near);
            starts.extend(best.min_by(|a, b| a.0.total_cmp(&b.0)));
        }
        starts.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut best: Option<(f32, Vec<Vec3>)> = None;
        for (far, i, k) in starts.into_iter().take(TRIES) {
            let w = &self.ways[i];
            let Some(on) = self.between(w.to.into(), to, rides) else {
                continue;
            };
            let mut points = vec![from];
            points.extend(&w.points[k + 1..]);
            for n in on {
                points.extend(&self.ways[n].points[1..]);
            }
            let long = points.windows(2).map(|p| p[0].distance(p[1])).sum::<f32>() + far * 4.0;
            if best.as_ref().is_none_or(|b| long < b.0) {
                best = Some((long, points));
            }
        }
        best.map(|b| b.1)
    }

    /// `stops`: of each lift of the zone. `roll`: from 0 to 1, by chance.
    pub fn answer(&self, ask: Ask, stops: &[usize], roll: f32) -> Option<Answer> {
        Some(match ask {
            Ask::Way { from, goal, need } => {
                if goal.is_met(from) {
                    return Some(Answer::Way(Found::Way(vec![from])));
                }
                let to = self.meant(from, &goal);
                let way = to.and_then(|to| self.from_here(from, to, need.rides));
                Answer::Way(way.map_or(Found::Shut(SOME), Found::Way))
            }
            Ask::Swim { from, within } => {
                let near = |p: &&(usize, &Place)| {
                    p.1.what == What::Swim && level(p.1.at - from) < within.max(60.0)
                };
                let all: Vec<_> = self.places.iter().enumerate().collect();
                let all: Vec<_> = all.iter().filter(near).collect();
                let to = all.get((roll * all.len() as f32) as usize);
                let way = to.and_then(|p| self.from_here(from, p.0, false));
                Answer::Way(way.map_or(Found::Nothing, Found::Way))
            }
            Ask::Lift { number } => {
                let mut all = vec![None; stops.get(number).copied().unwrap_or(0)];
                for p in &self.places {
                    if let What::Lift(n, stop) = p.what
                        && usize::from(n) == number
                        && let Some(to) = all.get_mut(usize::from(stop))
                    {
                        *to = Some(p.aboard.clone());
                    }
                }
                Answer::Lift(Arc::new(all))
            }
            Ask::Shut { .. } => return None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ways::Way;

    fn at(x: f32, z: f32) -> Vec3 {
        Vec3::new(x, 0.0, z)
    }

    /// From a gate east to a crossing, and from there to a view up north and a swim in the south.
    fn ways() -> Ways {
        let place = |what, at| Place {
            what,
            at,
            aboard: vec![],
        };
        let mut all = Ways {
            places: vec![
                place(What::Gate(0), at(100.0, 0.0)),
                place(What::Middle(0), at(0.0, 0.0)),
                place(What::View, Vec3::new(0.0, 9.0, -50.0)),
                place(What::Swim, at(0.0, 40.0)),
            ],
            ..Ways::default()
        };
        for (a, b, rides) in [(0, 1, true), (1, 2, false), (1, 3, false)] {
            for (from, to) in [(a, b), (b, a)] {
                let [p, q] = [from, to].map(|n: u16| all.places[usize::from(n)].at);
                all.ways.push(Way {
                    from,
                    to,
                    rides,
                    points: vec![p, p.lerp(q, 0.5), q],
                });
            }
        }
        all
    }
    fn found(from: Vec3, goal: Vec3, rides: bool) -> Found {
        let goal = Goal {
            at: goal,
            near: 1.0,
            level: true,
        };
        let need = crate::paths::Need { rides, most: 0 };
        match ways().answer(Ask::Way { from, goal, need }, &[], 0.0) {
            Some(Answer::Way(f)) => f,
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn it_goes_on_from_the_middle_of_a_way() {
        let from = at(70.0, 2.0);
        // Not back to the gate first, although a way leads there, too.
        let to_middle = vec![from, at(50.0, 0.0), at(0.0, 0.0)];
        assert_eq!(found(from, at(0.5, 0.0), true), Found::Way(to_middle));
        let Found::Way(p) = found(from, Vec3::new(10.0, 60.0, -90.0), false) else {
            panic!("no way up");
        };
        assert_eq!(p.last(), Some(&Vec3::new(0.0, 9.0, -50.0)));
    }

    #[test]
    fn what_it_does_not_know_it_says() {
        // Nobody rides up there, nobody knows that place, and nobody is far from all ways.
        assert_eq!(found(at(70.0, 0.0), at(0.0, 40.0), true), Found::Shut(SOME));
        assert_eq!(
            found(at(70.0, 0.0), at(20.0, 20.0), false),
            Found::Shut(SOME)
        );
        assert_eq!(
            found(at(70.0, 30.0), at(0.0, 0.0), false),
            Found::Shut(SOME)
        );
    }

    #[test]
    fn swims_and_lifts() {
        let mut all = ways();
        let swim = Ask::Swim {
            from: at(3.0, 0.0),
            within: 120.0,
        };
        let Some(Answer::Way(Found::Way(p))) = all.answer(swim, &[], 0.99) else {
            panic!("no water");
        };
        assert_eq!(p.last(), Some(&at(0.0, 40.0)));
        all.places.push(Place {
            what: What::Lift(1, 2),
            at: at(1.0, 0.0),
            aboard: vec![at(1.0, 0.0), at(2.0, 0.0)],
        });
        let Some(Answer::Lift(stops)) = all.answer(Ask::Lift { number: 1 }, &[2, 3], 0.0) else {
            panic!("no lift");
        };
        assert!(stops.len() == 3 && stops[0].is_none() && stops[2].is_some());
    }
}
