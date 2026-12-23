//! Who one is where: the spirit on every road, and in a zone the hero that it has. And how the one turns into the
//! other: `hero.rs` does what is said here, and draws it.

use gpu::hero::Part;

use crate::camera::WorldPos;
use crate::params::Who;

/// Metres from a zone's middle to where one becomes its hero: where its land ends and the road begins. The
/// middle of the road is at 281.25.
pub const EDGE: f32 = 250.0;
/// So many metres past the edge it happens, in both directions: whoever walks along it doesn't change all the time.
const PLAY: f32 = 3.0;
/// Metres from the edge of a zone with a hero at which that hero is fetched. At 40 m/s, the fastest on
/// a board, that leaves ten seconds.
const AHEAD: f32 = 400.0;

/// Seconds that a change takes. `?change=` says otherwise, to look at it.
pub const TAKES: f32 = 0.45;
/// Metres over the feet between which all of a body is, whatever it does.
const LOW: f32 = -0.4;
const HIGH: f32 = 2.2;

/// Metres from the middle of a cell to somebody, along the axis on which they are farther.
fn off(at: WorldPos, cell: [i32; 2]) -> f32 {
    let d = at.from(WorldPos {
        cell,
        pos: glam::Vec3::ZERO,
    });
    d.x.abs().max(d.z.abs())
}

/// Remembers in which zone somebody is its hero.
#[derive(Clone, Copy, Debug, Default)]
pub struct Place(Option<[i32; 2]>);

impl Place {
    /// Who one is there. `first`: they weren't anywhere before, so there is no play.
    pub fn who(
        &mut self,
        at: WorldPos,
        first: bool,
        hero_of: impl Fn([i32; 2]) -> Option<Who>,
    ) -> Who {
        let play = if first { 0.0 } else { PLAY };
        if self
            .0
            .is_some_and(|c| first || hero_of(c).is_none() || off(at, c) > EDGE + play)
        {
            self.0 = None;
        }
        if off(at, at.cell) <= EDGE - play && hero_of(at.cell).is_some() {
            self.0 = Some(at.cell);
        }
        self.0.and_then(hero_of).unwrap_or_default()
    }
}

/// The hero of a zone that one may soon be in.
pub fn ahead(at: WorldPos, hero_of: impl Fn([i32; 2]) -> Option<Who>) -> Option<Who> {
    let near = |x: i32, z: i32| {
        let cell = [at.cell[0] + x, at.cell[1] + z];
        hero_of(cell).filter(|_| off(at, cell) < EDGE + AHEAD)
    };
    (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| (x, z)))
        .find_map(|(x, z)| near(x, z))
}

/// From a body of light to a lit one, or the other way. If one turns round, it runs back on the way it came.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Change {
    pub from: Who,
    pub to: Who,
    /// How much of it is over, 0 to 1.
    over: f32,
}

/// Whose body one has, and into whose it turns.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Worn {
    who: Who,
    change: Option<Change>,
}

impl Worn {
    /// At once, without a change. If the one who is wanted isn't here, then the other. None: nobody is.
    pub fn new(wanted: Who, here: impl Fn(Who) -> bool) -> Option<Self> {
        let who = [wanted, wanted.other()].into_iter().find(|w| here(*w))?;
        Some(Self { who, change: None })
    }

    /// Whoever isn't here yet comes when they are. False: nobody is here any more.
    pub fn go(&mut self, wanted: Who, here: impl Fn(Who) -> bool, dt: f32, takes: f32) -> bool {
        if self.change.is_some_and(|c| !here(c.from) || !here(c.to)) || !here(self.who) {
            let Some(new) = Self::new(wanted, &here) else {
                return false;
            };
            *self = new;
        }
        if self.change.is_none() && wanted != self.who && here(wanted) {
            self.change = Some(Change::new(self.who, wanted));
        }
        if let Some(who) = self.change.as_mut().and_then(|c| c.go(wanted, dt, takes)) {
            *self = Self { who, change: None };
        }
        true
    }

    /// Whose it was, until a change is over.
    pub fn who(&self) -> Who {
        self.who
    }

    /// What of a body is there now.
    pub fn part(&self, who: Who) -> Option<Part> {
        match self.change {
            Some(c) => Some(c.part(who)),
            None => (who == self.who).then_some(Part::ALL),
        }
    }
}

/// How far `at` is between two moments, 0 to 1, slow at both ends.
fn between(at: f32, from: f32, to: f32) -> f32 {
    let t = ((at - from) / (to - from)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

impl Change {
    pub fn new(from: Who, to: Who) -> Self {
        Self {
            from,
            to,
            over: 0.0,
        }
    }

    /// Goes on towards who is wanted. Says who it is once it is over.
    pub fn go(&mut self, wanted: Who, dt: f32, takes: f32) -> Option<Who> {
        let step = dt / takes.max(1e-3);
        if wanted == self.from {
            self.over = (self.over - step).max(0.0);
            return (self.over <= 0.0).then_some(self.from);
        }
        self.over = (self.over + step).min(1.0);
        (self.over >= 1.0).then_some(self.to)
    }

    /// What of a body is there now: of the one that was, or of the one that comes.
    pub fn part(&self, who: Who) -> Part {
        let t = self.over;
        let high = |t: f32| LOW + (HIGH - LOW) * t;
        let (cut, shade) = if self.to == Who::Spirit {
            // All of the hero turns to light, and the spirit rises in it.
            (between(t, 0.42, 1.0), between(t, 0.3, 0.9))
        } else {
            // The hero's shape rises over the spirit in light, stands there for a moment, and its colours rise.
            (between(t, 0.0, 0.42), between(t, 0.1, 0.6))
        };
        let (cut, comes) = (high(cut), who == self.to);
        let (light, colours) = match (who, comes) {
            (Who::Spirit, _) => (0.0, Part::FAR),
            (_, true) => (0.0, high(between(t, 0.5, 1.0))),
            (_, false) => (between(t, 0.0, 0.3), Part::FAR),
        };
        Part {
            from: if comes { -Part::FAR } else { cut },
            to: if comes { cut } else { Part::FAR },
            colours,
            light,
            shade: if comes { shade } else { 1.0 - shade },
            // Both have the same. The spirit's isn't touched by the change.
            board: who == Who::Spirit,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use glam::Vec3;

    fn at(x: f32) -> WorldPos {
        WorldPos {
            cell: [0, 0],
            pos: Vec3::ZERO,
        }
        .moved(Vec3::new(x, 5.0, 10.0))
    }
    /// Rook's zone is east of the village.
    fn hero_of(cell: [i32; 2]) -> Option<Who> {
        (cell == [1, 0]).then_some(Who::Rook)
    }
    /// The edge of that zone, from the village's middle.
    const ITS: f32 = gpu::rows::CELL_METRES - EDGE;

    #[test]
    fn one_changes_at_the_edge_and_not_all_the_time() {
        let mut p = Place::default();
        assert_eq!(p.who(at(0.0), true, hero_of), Who::Spirit);
        let mut seen = Vec::new();
        for x in [
            ITS - 30.0,
            ITS + 1.0,
            ITS + 4.0,
            ITS - 2.0,
            ITS + 1.0,
            ITS - 4.0,
            ITS + 2.0,
        ] {
            seen.push(p.who(at(x), false, hero_of));
        }
        use Who::{Rook, Spirit};
        assert_eq!(seen, [Spirit, Spirit, Rook, Rook, Rook, Spirit, Spirit]);
        // Whoever walks along the edge, a metre to and fro, stays who they are.
        for i in 0..100 {
            assert_eq!(p.who(at(ITS + (i as f32).sin()), false, hero_of), Spirit);
        }
    }

    #[test]
    fn who_begins_to_walk_in_a_zone_is_its_hero_at_once() {
        let mut p = Place::default();
        assert_eq!(p.who(at(ITS + 0.5), true, hero_of), Who::Rook);
        // And somewhere else, the next time, nothing is left of that.
        assert_eq!(p.who(at(ITS - 0.5), true, hero_of), Who::Spirit);
        assert_eq!(p.who(at(-500.0), false, hero_of), Who::Spirit);
    }

    #[test]
    fn a_hero_is_fetched_before_the_edge_is_there() {
        assert_eq!(ahead(at(0.0), hero_of), Some(Who::Rook));
        assert_eq!(ahead(at(ITS - AHEAD + 1.0), hero_of), Some(Who::Rook));
        assert_eq!(ahead(at(ITS - AHEAD - 1.0), hero_of), None);
        assert_eq!(ahead(at(0.0), |_| None), None);
    }

    #[test]
    fn a_change_begins_and_ends_as_nothing_but_one_body() {
        for (from, to) in [(Who::Spirit, Who::Rook), (Who::Rook, Who::Spirit)] {
            let mut c = Change::new(from, to);
            let all = |p: Part| p.from < LOW + 0.1 && p.to > HIGH - 0.1;
            let none = |p: Part| p.to < LOW + 0.1 || p.from > HIGH - 0.1;
            assert!(all(c.part(from)) && none(c.part(to)));
            assert_eq!((c.part(from).light, c.part(from).shade), (0.0, 1.0));
            let (mut steps, mut last) = (0, c);
            let end = loop {
                let end = c.go(to, 0.01, TAKES);
                steps += 1;
                // Where the one ends the other begins, and nothing makes a jump.
                assert_eq!(c.part(to).to, c.part(from).from);
                assert!((c.part(from).shade + c.part(to).shade - 1.0).abs() < 1e-5);
                assert!((c.part(to).to - last.part(to).to).abs() < 0.25);
                assert!((c.part(from).light - last.part(from).light).abs() < 0.15);
                last = c;
                if end.is_some() {
                    break end;
                }
            };
            assert_eq!((end, steps), (Some(to), 45));
            assert!(all(c.part(to)) && none(c.part(from)));
            let (p, whole) = (c.part(to), HIGH - 0.1);
            assert!(p.light == 0.0 && p.colours > whole && p.shade == 1.0);
        }
    }

    const DT: f32 = 0.01;
    fn both(w: &Worn) -> bool {
        w.part(Who::Spirit).is_some() && w.part(Who::Rook).is_some()
    }

    #[test]
    fn who_comes_late_comes_when_they_are_here() {
        let only = |who: Who| who == Who::Spirit;
        assert_eq!(Worn::new(Who::Rook, |_| false), None);
        // Rook's file is missing: one stays the spirit, all over his zone.
        let mut w = Worn::new(Who::Rook, only).unwrap();
        for _ in 0..500 {
            assert!(w.go(Who::Rook, only, DT, TAKES));
            assert_eq!(w.part(Who::Spirit), Some(Part::ALL));
            assert_eq!(w.part(Who::Rook), None);
        }
        // Now it is here.
        for i in 0..45 {
            assert_eq!(w.who(), Who::Spirit, "{i}");
            w.go(Who::Rook, |_| true, DT, TAKES);
        }
        assert_eq!((w.who(), w.part(Who::Spirit)), (Who::Rook, None));
        assert_eq!(w.part(Who::Rook), Some(Part::ALL));
        // The graphics card was lost: whoever comes back first is there at once.
        assert!(!w.go(Who::Rook, |_| false, DT, TAKES));
        assert!(w.go(Who::Rook, only, DT, TAKES));
        assert_eq!(w.part(Who::Spirit), Some(Part::ALL));
    }

    #[test]
    fn another_choice_in_the_middle_of_a_change() {
        let mut w = Worn::new(Who::Spirit, |_| true).unwrap();
        let mut last = Part::FAR;
        for i in 0..200 {
            // The menu says one, then the other, then the first again.
            let wanted = if (15..30).contains(&i) {
                Who::Spirit
            } else {
                Who::Rook
            };
            assert!(w.go(wanted, |_| true, DT, TAKES));
            if both(&w) {
                let from = w.part(Who::Spirit).unwrap().from;
                assert!(last == Part::FAR || (from - last).abs() < 0.25, "{i}");
                last = from;
            }
        }
        assert_eq!(w.who(), Who::Rook);
        // Its body is gone in the middle of a change.
        for _ in 0..10 {
            w.go(Who::Spirit, |_| true, DT, TAKES);
        }
        assert!(both(&w));
        w.go(Who::Spirit, |who| who == Who::Rook, DT, TAKES);
        assert_eq!(w.part(Who::Rook), Some(Part::ALL));
    }

    #[test]
    fn who_turns_round_goes_back_from_where_it_is() {
        let mut c = Change::new(Who::Spirit, Who::Rook);
        for _ in 0..20 {
            assert_eq!(c.go(Who::Rook, 0.01, TAKES), None);
        }
        let before = c.part(Who::Rook);
        assert_eq!(c.go(Who::Spirit, 0.0, TAKES), None);
        assert_eq!(c.part(Who::Rook), before);
        for _ in 0..19 {
            assert_eq!(c.go(Who::Spirit, 0.01, TAKES), None);
        }
        assert_eq!(c.go(Who::Spirit, 0.011, TAKES), Some(Who::Spirit));
    }
}
