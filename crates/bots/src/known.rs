//! Answers what bots ask for by the ways that were worked out beforehand, at once and without looking at any ground.

use crate::data::{World, plain, texts, told};
use crate::finder::{Answer, Ask};
use crate::paths::{Found, Goal};
use crate::ways::{Place, Stamp, Way, Ways, What, one};
use glam::Vec3;
use std::cell::RefCell;
use std::path::Path;
use std::sync::Arc;

/// Somebody this near a way is on it: metres level, and up or down.
const ON: [f32; 2] = [4.0, 1.6];
/// Of the ways that somebody is on, so many are tried. At a gate there may be more than twenty side by side, half of
/// which lead back to the gate.
const TRIES: usize = 48;
/// So far from a gate a way cuts the corner that comes by it: metres.
const CUTS: f32 = 10.0;
/// As long as the ground there is no more uneven than that.
const EVEN: f32 = 0.6;
/// A goal this far over the ground is one for whoever wants to look about: as high up there as one gets.
const HIGH: f32 = 30.0;
/// What a net says that knows much ground, but no way.
const SOME: usize = 1000;
/// A piece of a way that is longer, seen from above, is a flight with a wind: `paths::straight` makes none so long.
const FLIGHT: f32 = 52.0;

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

/// Leaves out all of a way that comes after it has reached the goal.
fn until_met(points: &mut Vec<Vec3>, goal: &Goal) {
    for i in 1..points.len() {
        let (a, b) = (points[i - 1], points[i]);
        let parts = (a.distance(b) / 0.5).ceil().max(1.0) as usize;
        let on = (1..=parts).map(|k| a.lerp(b, k as f32 / parts as f32));
        if let Some(there) = on.into_iter().find(|p| goal.is_met(*p)) {
            points.truncate(i);
            points.push(there);
            return;
        }
    }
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

    /// Those of the file that a page takes, `name.ways`, for each zone of the world that it was made for. The notes say
    /// for which it wasn't.
    pub fn of_file(data: &Path, name: &str, world: &World) -> (Known, Vec<String>) {
        let (mut known, mut notes) = (Known::new(5), Vec::new());
        let Ok(file) = plain(&data.join(format!("{name}.ways"))) else {
            return (
                known,
                vec![format!("no {name}.ways: all ways are looked for")],
            );
        };
        let texts = texts(data, name);
        let texts = [&*texts[0], &*texts[1], &*texts[2]];
        for (n, kind) in world.kinds.iter().enumerate() {
            let Some(root) = kind.root else { continue };
            let its = |w: &Ways| w.stamp == Stamp(root, told(texts, &kind.name));
            match one(&file, &kind.name).and_then(Ways::read).filter(its) {
                Some(ways) => {
                    let stops = kind.spots.lifts.iter().map(|l| l.stops.len()).collect();
                    known.put(n, ways, stops);
                }
                None => notes.push(format!("{}: its ways are looked for", kind.name)),
            }
        }
        (known, notes)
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
                // Under a flight nobody is on that way.
                (level(p[1] - p[0]) < FLIGHT && far < ON[0] && (from.y - there.y).abs() < ON[1])
                    .then_some((far, i, k))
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
                self.goes_on(&mut points, &self.ways[n], rides);
            }
            let long = points.windows(2).map(|p| p[0].distance(p[1])).sum::<f32>() + far * 4.0;
            if best.as_ref().is_none_or(|b| long < b.0) {
                best = Some((long, points));
            }
        }
        best.map(|b| b.1)
    }

    /// Puts a way behind another. Nobody goes up to a gate that isn't where it wants to: who rides turns so wide that it
    /// is out by it, and who has just come in would go back first.
    fn goes_on(&self, points: &mut Vec<Vec3>, by: &Way, rides: bool) {
        let place = &self.places[usize::from(by.from)];
        let mut skip = 1;
        // Who walks can keep to the way, and beside it there may be a gap.
        if rides && matches!(place.what, What::Gate(_)) {
            let far = |p: &Vec3| level(*p - place.at);
            let whole = points.clone();
            let mut cut = None;
            while points.len() > 1 && points.last().is_some_and(|p| far(p) < CUTS) {
                cut = points.pop();
            }
            let mut here = points.last().map_or(0.0, far);
            // From farther off it keeps to its way until it is as near as that.
            if let (Some(cut), Some(&last)) = (cut, points.last())
                && here > CUTS * 2.0
            {
                points.push(last.lerp(cut, (here - CUTS) / (here - far(&cut))));
                here = CUTS;
            }
            let on = by.points.iter().position(|p| far(p) > CUTS.max(here + 3.0));
            // The last one is where it wants to, whatever lies before it.
            skip = on.unwrap_or(by.points.len() - 1);
            // Only over even ground: where it goes up or down, there may be a gap beside the way.
            let left = whole[points.len().min(whole.len()) - 1..].iter();
            let heights = left.chain(&by.points[..=skip]).map(|p| p.y);
            let [low, high] = heights.fold([f32::MAX, f32::MIN], |[a, b], y| [a.min(y), b.max(y)]);
            if high - low > EVEN {
                (*points, skip) = (whole, 1);
            }
        }
        points.extend(&by.points[skip..]);
    }

    /// `stops`: of each lift of the zone. `roll`: from 0 to 1, by chance.
    pub fn answer(&self, ask: Ask, stops: &[usize], roll: f32) -> Option<Answer> {
        Some(match ask {
            Ask::Way { from, goal, need } => {
                if goal.is_met(from) {
                    return Some(Answer::Way(Found::Way(vec![from])));
                }
                let to = self.meant(from, &goal);
                let mut way = to.and_then(|to| self.from_here(from, to, need.rides));
                // It ends where the goal is reached, as one that is looked for does: behind a gate begins another zone.
                if let Some(p) = &mut way {
                    until_met(p, &goal);
                }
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
    fn a_way_ends_where_its_goal_is_reached() {
        let mut way = vec![at(0.0, 0.0), at(10.0, 0.0), at(20.0, 0.0)];
        let goal = |x: f32| Goal {
            at: at(x, 0.0),
            near: 2.5,
            level: true,
        };
        until_met(&mut way, &goal(18.0));
        assert_eq!(way, [at(0.0, 0.0), at(10.0, 0.0), at(15.5, 0.0)]);
        until_met(&mut way, &goal(60.0));
        assert_eq!(way.len(), 3);
    }

    #[test]
    fn it_goes_on_from_the_middle_of_a_way() {
        let from = at(70.0, 2.0);
        // Not back to the gate first, although a way leads there, too.
        let Found::Way(p) = found(from, at(0.5, 0.0), true) else {
            panic!("no way to the middle");
        };
        assert_eq!(p[..2], [from, at(50.0, 0.0)]);
        // It ends as soon as it is near enough.
        assert!(p.len() == 3 && (0.5..2.0).contains(&p[2].x), "{p:?}");
        let Found::Way(p) = found(from, Vec3::new(10.0, 60.0, -90.0), false) else {
            panic!("no way up");
        };
        assert_eq!(p.last(), Some(&Vec3::new(0.0, 9.0, -50.0)));
    }

    #[test]
    fn who_comes_in_by_a_gate_does_not_go_back_to_it_first() {
        let place = |x, z| Place {
            what: What::Middle(0),
            at: at(x, z),
            aboard: vec![],
        };
        let mut all = Ways {
            places: vec![place(100.0, 0.0)],
            ..Ways::default()
        };
        // Those that lead to the gate come first, and all lie side by side there.
        for n in 1..=12u16 {
            all.places.push(place(0.0, f32::from(n) * 5.0));
            let points = vec![all.places[n as usize].at, at(80.0, 0.0), at(100.0, 0.0)];
            all.ways.push(Way {
                from: n,
                to: 0,
                rides: true,
                points,
            });
        }
        for n in 0..12 {
            let mut points = all.ways[n].points.clone();
            points.reverse();
            all.ways.push(Way {
                from: 0,
                to: n as u16 + 1,
                rides: true,
                points,
            });
        }
        let way = all.from_here(at(92.0, 1.0), 12, true).unwrap();
        assert!(way.iter().all(|p| p.x < 95.0), "{way:?}");
    }

    #[test]
    fn by_a_gate_it_cuts_the_corner() {
        let place = |what, at| Place {
            what,
            at,
            aboard: vec![],
        };
        let mut all = Ways {
            places: vec![
                place(What::Gate(0), at(100.0, 0.0)),
                place(What::Middle(0), at(0.0, 0.0)),
                place(What::View, at(60.0, 60.0)),
            ],
            ..Ways::default()
        };
        // Nothing leads to the view but a way that begins at the gate, and leaves it aslant.
        let to_gate = [(0.0, 0.0), (50.0, 0.0), (97.0, 0.0), (100.0, 0.0)];
        let to_view = [(100.0, 0.0), (98.0, 2.0), (80.0, 20.0), (60.0, 60.0)];
        for (from, to, points) in [(1, 0, to_gate), (0, 2, to_view)] {
            let points = points.map(|p| at(p.0, p.1)).to_vec();
            let rides = true;
            all.ways.push(Way {
                from,
                to,
                rides,
                points,
            });
        }
        let way = |x: f32, to| all.from_here(at(x, 0.0), to, true).unwrap();
        let (corner, view) = (at(80.0, 20.0), at(60.0, 60.0));
        // Whoever has just come in, and whoever comes from the middle.
        assert_eq!(way(90.0, 2), [at(90.0, 0.0), corner, view]);
        let on = [at(20.0, 0.0), at(50.0, 0.0), at(90.0, 0.0), corner, view];
        let near = way(20.0, 2).into_iter().zip(on);
        assert!(near.clone().count() == 5 && near.clone().all(|p| p.0.distance(p.1) < 0.1));
        // Not where the way goes down beside a gap.
        let mut steep = all.clone();
        steep.ways[1].points[2].y = -2.0;
        let down = steep.from_here(at(90.0, 0.0), 2, true).unwrap();
        assert!(down.contains(&at(98.0, 2.0)), "{down:?}");
        // Nor on foot, however even it is.
        let walks = all.from_here(at(90.0, 0.0), 2, false).unwrap();
        assert!(walks.contains(&at(98.0, 2.0)), "{walks:?}");
        // To the gate itself it goes all the way.
        assert_eq!(way(90.0, 0).last(), Some(&at(100.0, 0.0)));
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
