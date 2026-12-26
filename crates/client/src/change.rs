//! Who one is where: the spirit on every road, and in a zone the hero that it has. And how the one turns into the
//! other: `hero.rs` does what is said here, and draws it.

use std::cell::Cell;
use std::rc::Rc;

use glam::Vec3;
use gpu::hero::Part;

use crate::camera::WorldPos;
use crate::who::Who;

/// Metres from a zone's middle to where one becomes its hero: where its land ends and the road begins. The
/// middle of the road is at 281.25.
pub const EDGE: f32 = 250.0;
/// So many metres past the edge it happens, in both directions: whoever walks along it doesn't change all the time.
const PLAY: f32 = 3.0;
/// Metres from the edge of a zone with a hero at which that hero is fetched. At 40 m/s, the fastest on
/// a board, that leaves ten seconds.
const AHEAD: f32 = 400.0;
/// Whose zone is nearest counts from where one will be in so many seconds.
const SOON: f32 = 3.0;
/// With others in sight only those are fetched into whose zone one comes within so many seconds as one goes now, or
/// is so many metres from: else there would be no place for whoever is from elsewhere.
const LATER: f32 = 10.0;
const CLOSE: f32 = 60.0;
/// Another's zone has to be so many metres nearer before they are fetched in place of one who is here.
const NEARER: f32 = 20.0;
/// How many are fetched ahead, at most: the zones of two may be as near as each other.
pub const NEXT: usize = 2;

/// Seconds that a change takes. `?change=` says otherwise, to look at it.
pub const TAKES: f32 = 0.45;
/// Metres over the feet between which all of a body is, whatever it does.
const LOW: f32 = -0.4;
const HIGH: f32 = 2.2;

/// Metres from the middle of a cell to somebody, along the axis on which they are farther.
fn off(at: WorldPos, cell: [i32; 2]) -> f32 {
    let d = at.from(WorldPos {
        cell,
        pos: Vec3::ZERO,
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

/// The heroes of the zones that one may soon be in, the nearest first. `here`: whoever is loaded. `alone`: nobody
/// else needs a place, so all round are fetched long before.
pub fn ahead(
    at: WorldPos,
    velocity: Vec3,
    hero_of: impl Fn([i32; 2]) -> Option<Who>,
    here: impl Fn(Who) -> bool,
    alone: bool,
) -> [Option<Who>; NEXT] {
    let soon = at.moved(velocity * SOON);
    let later = at.moved(velocity * LATER);
    let comes = |cell| alone || off(at, cell).min(off(later, cell)) < EDGE + CLOSE;
    let mut next: [Option<(Who, f32)>; NEXT] = [None; NEXT];
    for (x, z) in (-1..=1).flat_map(|x| (-1..=1).map(move |z| (x, z))) {
        let cell = [at.cell[0] + x, at.cell[1] + z];
        let Some(who) = hero_of(cell).filter(|_| off(at, cell) < EDGE + AHEAD && comes(cell)) else {
            continue;
        };
        let far = off(soon, cell) - if here(who) { NEARER } else { 0.0 };
        // The same zone may lie there more than once.
        if let Some(same) = next.iter().position(|n| n.is_some_and(|n| n.0 == who)) {
            if next[same].is_some_and(|n| n.1 <= far) {
                continue;
            }
            next[same..].rotate_left(1);
            next[NEXT - 1] = None;
        }
        if let Some(i) = next.iter().position(|n| n.is_none_or(|n| far < n.1)) {
            next[i..].rotate_right(1);
            next[i] = Some((who, far));
        }
    }
    next.map(|n| n.map(|n| n.0))
}

/// Whose file should come next: of the heroes of the zones that one may soon be in the nearest that `lacks` it, from
/// where one will be in a moment. Others in sight don't matter: a file needs no place among the bodies.
pub fn next_file(
    at: WorldPos,
    velocity: Vec3,
    hero_of: impl Fn([i32; 2]) -> Option<Who>,
    lacks: impl Fn(Who) -> bool,
) -> Option<Who> {
    let next = ahead(at, velocity, hero_of, |_| false, true);
    next.into_iter().flatten().find(|&who| lacks(who))
}

/// Whose files the browser has kept.
#[derive(Clone, Copy, Debug)]
pub struct Kept([f64; Self::MOST]);

impl Default for Kept {
    fn default() -> Self {
        Self([f64::NEG_INFINITY; Self::MOST])
    }
}

impl Kept {
    /// More than there are heroes.
    const MOST: usize = 32;
    /// The server lets the browser keep a file for ten minutes. A little before that it counts as gone.
    const SECONDS: f64 = 540.0;

    /// `now` is in seconds.
    pub fn came(&mut self, who: Who, now: f64) {
        if let Some(since) = self.0.get_mut(who.number()) {
            *since = now;
        }
    }
    /// Somebody for whom there is no room here counts as kept, or their file would be fetched for ever.
    pub fn has(&self, who: Who, now: f64) -> bool {
        let since = self.0.get(who.number());
        since.is_none_or(|since| now - since < Self::SECONDS)
    }
}

/// The file of a body that is on its way: since when, and whether that is over. Only the download counts. Reading the
/// file and drawing take long on a slow machine, and no land has to wait for them.
#[derive(Clone, Debug, Default)]
pub struct Coming(Option<(f64, Rc<Cell<bool>>)>);

impl Coming {
    /// Seconds after which the line counts as slow. At 50 Mbit/s a file took 0.7 s beside all the land, and what the
    /// browser has kept next to nothing. So there no land ever waits.
    const SLOW: f64 = 1.0;

    /// `now` is in seconds. Whoever downloads it sets what this returns as soon as it is here, or can't be had.
    pub fn begins(&mut self, now: f64) -> Rc<Cell<bool>> {
        let over = Rc::new(Cell::new(false));
        self.0 = Some((now, over.clone()));
        over
    }
    pub fn is_over(&self) -> bool {
        self.0.as_ref().is_none_or(|(_, over)| over.get())
    }
    /// Does it come slowly?
    pub fn is_slow(&self, now: f64) -> bool {
        !self.is_over() && self.0.as_ref().is_some_and(|(since, _)| now - since > Self::SLOW)
    }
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
    /// At once, without a change. If the one who is wanted isn't here, then the spirit, or whoever is. None: nobody is.
    pub fn new(wanted: Who, here: impl Fn(Who) -> bool) -> Option<Self> {
        let first = [wanted, Who::SPIRIT].into_iter();
        let who = first.chain(Who::all()).find(|w| here(*w))?;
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
            Some(c) => (who == c.from || who == c.to).then(|| c.part(who)),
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

    /// What of a body is there now: of the one that was, or of the one that comes. From one hero to another the
    /// one turns to light while the other rises.
    pub fn part(&self, who: Who) -> Part {
        let t = self.over;
        let high = |t: f32| LOW + (HIGH - LOW) * t;
        let (cut, shade) = if self.to == Who::SPIRIT {
            // All of the hero turns to light, and the spirit rises in it.
            (between(t, 0.42, 1.0), between(t, 0.3, 0.9))
        } else {
            // The hero's shape rises over the spirit in light, stands there for a moment, and its colours rise.
            (between(t, 0.0, 0.42), between(t, 0.1, 0.6))
        };
        let (cut, comes) = (high(cut), who == self.to);
        let spirit = who == Who::SPIRIT;
        let (light, colours) = match comes {
            _ if spirit => (0.0, Part::FAR),
            true => (0.0, high(between(t, 0.5, 1.0))),
            false => (between(t, 0.0, 0.3), Part::FAR),
        };
        Part {
            from: if comes { -Part::FAR } else { cut },
            to: if comes { cut } else { Part::FAR },
            colours,
            light,
            shade: if comes { shade } else { 1.0 - shade },
            // Both have the same. The spirit's isn't touched by the change.
            board: spirit || (!comes && self.to != Who::SPIRIT),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(x: f32) -> WorldPos {
        WorldPos {
            cell: [0, 0],
            pos: Vec3::ZERO,
        }
        .moved(Vec3::new(x, 5.0, 10.0))
    }
    /// Rook's zone is east of the village.
    fn hero_of(cell: [i32; 2]) -> Option<Who> {
        (cell == [1, 0]).then_some(Who::ROOK)
    }
    /// The edge of that zone, from the village's middle.
    const ITS: f32 = gpu::rows::CELL_METRES - EDGE;

    #[test]
    fn one_changes_at_the_edge_and_not_all_the_time() {
        let mut p = Place::default();
        assert_eq!(p.who(at(0.0), true, hero_of), Who::SPIRIT);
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
        let (s, r) = (Who::SPIRIT, Who::ROOK);
        assert_eq!(seen, [s, s, r, r, r, s, s]);
        // Whoever walks along the edge, a metre to and fro, stays who they are.
        for i in 0..100 {
            assert_eq!(p.who(at(ITS + (i as f32).sin()), false, hero_of), s);
        }
    }

    #[test]
    fn the_file_of_the_zone_ahead_comes_first_and_then_one_more() {
        // Two zones west of Rook's lives somebody else, and nobody between.
        let (rook, other) = (Who::ROOK, Who::made_up(8));
        let hero_of = |c: [i32; 2]| match c {
            [0, 0] => Some(rook),
            [1, 0] => None,
            [0, 1] => Some(other),
            _ => None,
        };
        let here = WorldPos {
            cell: [1, 1],
            pos: Vec3::new(-150.0, 0.0, -150.0),
        };
        let north = Vec3::new(0.0, 0.0, -50.0);
        let next = |to: Vec3, has: &[Who]| next_file(here, to, hero_of, |w| !has.contains(&w));
        // To the west lives the one, and to the north west the other.
        assert_eq!(next(Vec3::new(-50.0, 0.0, 0.0), &[]), Some(other));
        assert_eq!(next(north, &[other]), Some(rook));
        assert_eq!(next(north, &[other, rook]), None);
    }

    #[test]
    fn whoever_is_kept_comes_again_only_after_a_while() {
        let mut k = Kept::default();
        assert!(!k.has(Who::ROOK, 0.0));
        k.came(Who::ROOK, 10.0);
        assert!(k.has(Who::ROOK, 500.0) && !k.has(Who::ROOK, 560.0));
        assert!(!k.has(Who::SPIRIT, 20.0));
        assert!(Who::all().all(|w| w.number() < Kept::MOST));
    }

    #[test]
    fn land_waits_only_for_a_file_that_comes_slowly() {
        let mut c = Coming::default();
        assert!(!c.is_slow(100.0), "it is here, or nobody wants it");
        // The browser has kept it, or the line is a fast one.
        let over = c.begins(100.0);
        assert!(!c.is_slow(100.7));
        over.set(true);
        assert!(c.is_over() && !c.is_slow(101.0));
        // It is here, and nobody has drawn a frame with it yet: that isn't the line's fault.
        assert!(!c.is_slow(130.0));
        // A slow line, and then it comes or it can't be had.
        let over = c.begins(200.0);
        assert!(c.is_slow(201.1) && c.is_slow(230.0));
        over.set(true);
        assert!(!c.is_slow(230.1));
    }

    #[test]
    fn who_begins_to_walk_in_a_zone_is_its_hero_at_once() {
        let mut p = Place::default();
        assert_eq!(p.who(at(ITS + 0.5), true, hero_of), Who::ROOK);
        // And somewhere else, the next time, nothing is left of that.
        assert_eq!(p.who(at(ITS - 0.5), true, hero_of), Who::SPIRIT);
        assert_eq!(p.who(at(-500.0), false, hero_of), Who::SPIRIT);
    }

    /// Each has a zone of their own, all round the village.
    const HUNTER: Who = Who::made_up(2);
    const RIDER: Who = Who::made_up(3);
    fn many(cell: [i32; 2]) -> Option<Who> {
        match cell {
            [1, 0] => Some(Who::ROOK),
            [0, 1] => Some(HUNTER),
            [-1, 0] | [-1, 1] => Some(RIDER),
            _ => None,
        }
    }

    #[test]
    fn a_hero_is_fetched_before_the_edge_is_there() {
        let go = |x: f32| ahead(at(x), Vec3::ZERO, hero_of, |_| false, true);
        assert_eq!(go(0.0), [Some(Who::ROOK), None]);
        assert_eq!(go(ITS - AHEAD + 1.0), [Some(Who::ROOK), None]);
        assert_eq!(go(ITS - AHEAD - 1.0), [None; 2]);
        assert_eq!(ahead(at(0.0), Vec3::ZERO, |_| None, |_| false, true), [None; 2]);
    }

    #[test]
    fn with_others_in_sight_a_hero_is_fetched_ten_seconds_before() {
        let go = |x: f32, vx: f32| ahead(at(x), Vec3::X * vx, hero_of, |_| false, false)[0];
        assert_eq!(go(ITS - AHEAD + 1.0, 0.0), None);
        assert_eq!(go(ITS - AHEAD + 1.0, 40.0), Some(Who::ROOK));
        assert_eq!(go(ITS - CLOSE - 60.0, 4.5), None);
        assert_eq!(go(ITS - CLOSE + 1.0, 0.0), Some(Who::ROOK));
        // Not for whoever goes away from there, unless it is close.
        assert_eq!(go(ITS - 300.0, -40.0), None);
        assert_eq!(go(ITS + 10.0, -40.0), Some(Who::ROOK));
    }

    #[test]
    fn of_many_the_nearest_two_are_fetched_and_each_once() {
        let nobody = |_: Who| false;
        let go = |x: f32, vx: f32| ahead(at(x), Vec3::X * vx, many, nobody, true);
        assert_eq!(go(100.0, 0.0), [Some(Who::ROOK), Some(HUNTER)]);
        assert_eq!(go(-100.0, 0.0), [Some(RIDER), Some(HUNTER)]);
        // Where one is going counts, and not only where one is.
        assert_eq!(go(-20.0, 0.0)[0], Some(RIDER));
        assert_eq!(go(-20.0, 40.0)[0], Some(Who::ROOK));
        // Somebody who is here isn't sent away for a few metres.
        let only = |who: Who| who == Who::ROOK;
        assert_eq!(ahead(at(-5.0), Vec3::ZERO, many, only, true)[0], Some(Who::ROOK));
        assert_eq!(ahead(at(-50.0), Vec3::ZERO, many, only, true)[0], Some(RIDER));
    }

    #[test]
    fn one_hero_turns_into_another_too() {
        let mut w = Worn::new(Who::ROOK, |_| true).unwrap();
        for _ in 0..20 {
            w.go(HUNTER, |_| true, DT, TAKES);
        }
        let (was, comes) = (w.part(Who::ROOK).unwrap(), w.part(HUNTER).unwrap());
        assert_eq!((was.from, w.part(Who::SPIRIT)), (comes.to, None));
        // There is one board under both.
        assert!(was.board && !comes.board && was.light > 0.9);
        // Somebody else is wanted before that is over: one after the other.
        for i in 0..100 {
            w.go(RIDER, |_| true, DT, TAKES);
            let seen = [Who::SPIRIT, Who::ROOK, HUNTER, RIDER].map(|who| w.part(who).is_some());
            assert!(seen.iter().filter(|s| **s).count() <= 2, "{i} {seen:?}");
        }
        assert_eq!((w.who(), w.part(RIDER)), (RIDER, Some(Part::ALL)));
    }

    #[test]
    fn a_change_begins_and_ends_as_nothing_but_one_body() {
        for (from, to) in [(Who::SPIRIT, Who::ROOK), (Who::ROOK, Who::SPIRIT)] {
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
        w.part(Who::SPIRIT).is_some() && w.part(Who::ROOK).is_some()
    }

    #[test]
    fn who_comes_late_comes_when_they_are_here() {
        let only = |who: Who| who == Who::SPIRIT;
        assert_eq!(Worn::new(Who::ROOK, |_| false), None);
        // Rook's file is missing: one stays the spirit, all over his zone.
        let mut w = Worn::new(Who::ROOK, only).unwrap();
        for _ in 0..500 {
            assert!(w.go(Who::ROOK, only, DT, TAKES));
            assert_eq!(w.part(Who::SPIRIT), Some(Part::ALL));
            assert_eq!(w.part(Who::ROOK), None);
        }
        // Now it is here.
        for i in 0..45 {
            assert_eq!(w.who(), Who::SPIRIT, "{i}");
            w.go(Who::ROOK, |_| true, DT, TAKES);
        }
        assert_eq!((w.who(), w.part(Who::SPIRIT)), (Who::ROOK, None));
        assert_eq!(w.part(Who::ROOK), Some(Part::ALL));
        // The graphics card was lost: whoever comes back first is there at once.
        assert!(!w.go(Who::ROOK, |_| false, DT, TAKES));
        assert!(w.go(Who::ROOK, only, DT, TAKES));
        assert_eq!(w.part(Who::SPIRIT), Some(Part::ALL));
    }

    #[test]
    fn another_choice_in_the_middle_of_a_change() {
        let mut w = Worn::new(Who::SPIRIT, |_| true).unwrap();
        let mut last = Part::FAR;
        for i in 0..200 {
            // The menu says one, then the other, then the first again.
            let wanted = if (15..30).contains(&i) {
                Who::SPIRIT
            } else {
                Who::ROOK
            };
            assert!(w.go(wanted, |_| true, DT, TAKES));
            if both(&w) {
                let from = w.part(Who::SPIRIT).unwrap().from;
                assert!(last == Part::FAR || (from - last).abs() < 0.25, "{i}");
                last = from;
            }
        }
        assert_eq!(w.who(), Who::ROOK);
        // Its body is gone in the middle of a change.
        for _ in 0..10 {
            w.go(Who::SPIRIT, |_| true, DT, TAKES);
        }
        assert!(both(&w));
        w.go(Who::SPIRIT, |who| who == Who::ROOK, DT, TAKES);
        assert_eq!(w.part(Who::ROOK), Some(Part::ALL));
    }

    #[test]
    fn who_turns_round_goes_back_from_where_it_is() {
        let mut c = Change::new(Who::SPIRIT, Who::ROOK);
        for _ in 0..20 {
            assert_eq!(c.go(Who::ROOK, 0.01, TAKES), None);
        }
        let before = c.part(Who::ROOK);
        assert_eq!(c.go(Who::SPIRIT, 0.0, TAKES), None);
        assert_eq!(c.part(Who::ROOK), before);
        for _ in 0..19 {
            assert_eq!(c.go(Who::SPIRIT, 0.01, TAKES), None);
        }
        assert_eq!(c.go(Who::SPIRIT, 0.011, TAKES), Some(Who::SPIRIT));
    }
}
