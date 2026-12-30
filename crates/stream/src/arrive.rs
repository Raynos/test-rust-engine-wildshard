//! Where detail begins after a jump.
//!
//! What fits is only known once most of it has been read about. So whoever began at full detail in a place that is too large
//! for the pools loaded for ten seconds what had to go again, saw it stand there for a moment, and then never again. In
//! such a place detail begins low and only grows: at what held there at rest, or if nobody has rested there yet, a good
//! deal lower than anywhere else in that kind. Until the camera moves or turns, only what is about to overflow takes
//! any of it back.
//!
//! A kind counts as too large if the page says so, which knows its size before its file is open, or once somebody had to rest
//! there with less than full detail. In all others nothing begins low.

use crate::brain::Brain;
use crate::pos::{V3, WorldPos, dot, len};

/// Halvings to begin at in a kind that is too large and that nobody knows yet. That is nearly the end of the ladder: from there
/// it takes a second or two to grow to a thirtieth of all distances, and falls nowhere.
const LOW: f32 = 6.0;
/// The same with a computer's whole store of so many pages. In the city, the largest kind there is, it rests at 2.8 at the start on
/// the largest canvas and finer everywhere else, so nothing falls from here. At `LOW` it stood there at a 36th of its
/// distances for ten seconds, with a sixth to a third of the store in use.
const LOW_IN_A_LARGE_STORE: f32 = 3.0;
const LARGE_STORE: u32 = 60_000;
/// The same with `Config::begins_least`, where every place begins low, and all distances with it: see `steer.rs`.
const LOW_EVERYWHERE: f32 = 3.5;
/// So many seconds after a jump nothing is decided about growing: next to nothing has been asked for by then.
const SETTLES_S: f64 = 0.5;
/// A need that differs by no larger share than this is the same. It has to be the same for so many seconds before detail grows.
const SAME_NEED: f32 = 0.02;
const STILL_S: f64 = 0.15;
/// And for so many seconds before that decides without waiting for a sweep.
const BY_NEED_S: f64 = 1.0;
/// So many halvings below its own rest a known place begins: on arrival a little more is needed than at rest.
const A_LITTLE: f32 = 0.25;
/// A kind that had to rest so few halvings below full detail fits well enough: beginning low there would show, and that doesn't.
const HARDLY: f32 = 0.5;
/// So many halvings below the lowest rest of its kind a place begins that nobody has rested at.
const LOWER: f32 = 1.0;
/// Halvings that detail may grow by at once: what lies beyond is only known after that.
pub(crate) const GROWS: f32 = 0.5;
/// After so many seconds in which nothing comes any more, what is there holds.
const HOLDS_S: f32 = 1.0;
/// The same at a place of the same kind that stands elsewhere in the world: something else stands beside it.
const ELSEWHERE: f32 = 0.5;
/// So many rests are remembered. A walk through one zone has more, but one that is near by takes the place of the old one.
const RESTS: usize = 64;
/// It is the same place within so many metres, and looks the same way within 50 degrees, as a cosine.
const NEAR_BY: f32 = 20.0;
const SAME_WAY: f32 = 0.643;

/// What held at rest somewhere, for another visit or another canvas: `down` is in halvings for a picture of [`ROWS`] rows at
/// `limit_px` [`PX`]. A store of the same size holds as many pages for the same distances, however fine the picture is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rested {
    pub at: WorldPos,
    pub dir: V3,
    pub down: f32,
}
const ROWS: f32 = 1_000.0;
const PX: f32 = 1.7;

/// Where the camera rested, which way it looked, in which kind, and the halvings that it had then.
#[derive(Clone, Copy)]
struct Held {
    at: WorldPos,
    dir: V3,
    kind: u32,
    down: f32,
}

pub(crate) struct Arrive {
    /// The halvings to begin at where nobody has rested yet.
    low: f32,
    /// By kind: it doesn't fit at full detail.
    large: Vec<bool>,
    held: Vec<Held>,
    /// The next one to be forgotten.
    oldest: usize,
    /// Detail began low here and grows, and the camera has neither moved nor turned since.
    pub grows: bool,
    /// And more may fit than it has now.
    pub goes_on: bool,
    /// The halvings it began with.
    pub began: f32,
    /// And since when it does.
    pub at: f64,
    /// The pages that are needed, and since when it is about as many.
    pub needed: u32,
    pub same_since: f64,
    /// When the need itself last decided, between two sweeps.
    pub decided: f64,
    /// What holds here is remembered already.
    pub is_told: bool,
    /// Detail began near what holds here, so it only takes small steps from there: a large one would go too far and come back.
    pub is_near: bool,
    /// And nobody outside has asked for it yet.
    pub is_new: bool,
}

impl Arrive {
    pub fn new(kinds: usize, page_slots: u32) -> Self {
        let low = Self::low_in(page_slots);
        Self { low, large: vec![false; kinds], held: Vec::with_capacity(RESTS), oldest: 0, grows: false, goes_on: false, began: 0.0, at: 0.0, needed: 0, same_since: 0.0, decided: 0.0, is_told: false, is_near: false, is_new: false }
    }

    fn low_in(whole_pages: u32) -> f32 {
        if whole_pages >= LARGE_STORE { LOW_IN_A_LARGE_STORE } else { LOW }
    }

    /// Where pages lie in pieces there are more slots than room, and only the room says how large the store is.
    pub fn has_room_for(&mut self, whole_pages: u32) {
        self.low = Self::low_in(whole_pages);
    }

    fn remember(&mut self, new: Held) {
        let same = |h: &Held| h.kind == new.kind && len(h.at.rel(&new.at)) <= NEAR_BY && dot(h.dir, new.dir) > SAME_WAY;
        if let Some(h) = self.held.iter_mut().find(|h| same(h)) {
            *h = new;
        } else if self.held.len() < RESTS {
            self.held.push(new);
        } else {
            self.held[self.oldest] = new;
            self.oldest = (self.oldest + 1) % RESTS;
        }
        self.large[new.kind as usize] |= new.down > HARDLY;
    }

    /// The halvings that held at this very place, or a little more than at the same place where that kind stands elsewhere.
    fn held_here(&self, at: &WorldPos, dir: V3, kind: u32) -> Option<f32> {
        let same_way = || self.held.iter().filter(|h| h.kind == kind).filter(|h| dot(h.dir, dir) > SAME_WAY);
        let here = same_way().filter(|h| len(h.at.rel(at)) <= NEAR_BY).map(|h| h.down).reduce(f32::max);
        // A kind stands in many cells, and in each the same is in the same place.
        let inside = |h: &&Held| len(std::array::from_fn(|k| h.at.m[k] - at.m[k])) <= NEAR_BY;
        let elsewhere = || same_way().filter(inside).map(|h| h.down + ELSEWHERE - A_LITTLE).reduce(f32::max);
        here.or_else(elsewhere)
    }

    /// The halvings to begin at, or `None` in a kind that fits as far as anybody knows.
    fn begins(&self, at: &WorldPos, dir: V3, kind: u32) -> Option<f32> {
        if !self.large[kind as usize] {
            return None;
        }
        let of_kind = || self.held.iter().filter(|h| h.kind == kind);
        let lowest = || of_kind().map(|h| h.down).reduce(f32::max).map_or(self.low, |d| (d + LOWER).min(self.low.max(d)));
        Some(self.held_here(at, dir, kind).map_or_else(lowest, |d| if d > 0.0 { d + A_LITTLE } else { 0.0 }))
    }
}

impl Brain {
    /// Say of a kind that all of it at full detail doesn't fit into the pools. Before the first frame, or whenever it changes.
    pub fn is_too_large(&mut self, kind: u32, is: bool) {
        self.arrive.large[kind as usize] = is;
    }

    /// Something held there on an earlier visit, or when somebody tried it for this world. So nobody begins low there. After
    /// `is_too_large` and `set_picture`, and with a store of the same size.
    pub fn knows_rest(&mut self, kind: u32, r: &Rested) {
        let down = (r.down + self.finer()).max(0.0);
        if self.arrive.large[kind as usize] {
            self.arrive.remember(Held { at: r.at, dir: r.dir, kind, down });
        }
    }

    /// All that is known, also from this visit, each with its kind.
    pub fn known_rests(&self) -> impl Iterator<Item = (u32, Rested)> {
        let finer = self.finer();
        self.arrive.held.iter().map(move |h| (h.kind, Rested { at: h.at, dir: h.dir, down: h.down - finer }))
    }

    /// Was a rest remembered since the last time that somebody asked?
    pub fn has_rested_anew(&mut self) -> bool {
        std::mem::take(&mut self.arrive.is_new)
    }

    /// By how many halvings this picture is finer than the one that `Rested` speaks of.
    fn finer(&self) -> f32 {
        (self.rows[1] / ROWS * PX / self.cfg.limit_px).log2()
    }

    /// Whoever closes the page never leaves the place. So it is remembered as soon as nothing has changed there for a while.
    pub(crate) fn remember_here(&mut self) {
        let holds = self.rests() && !self.is_still_low() && self.sizes.quiet_s() >= HOLDS_S;
        if holds && !self.arrive.is_told {
            self.arrive.is_told = true;
            self.remember_rest(self.cam);
        }
        self.arrive.is_told &= self.moved == 0.0 && !self.jump;
    }

    /// The store holds as much as one with so many whole pages: packed ones take less room, so there it isn't the room that says how
    /// large it is. Without this a computer's store counted as a small one, and began at the lowest detail there is.
    pub fn holds_as_much_as(&mut self, whole_pages: u32) {
        self.arrive.has_room_for(whole_pages);
    }

    fn kind_at(&self, at: &WorldPos) -> Option<u32> {
        self.places.iter().find(|p| p.origin.cell == at.cell).map(|p| p.content)
    }

    /// The camera leaves a place where it stood at rest, `at`.
    pub(crate) fn remember_rest(&mut self, at: WorldPos) {
        if self.settling || self.is_still_low() || self.cfg.back_px_per_s <= 0.0 || self.cfg.sabotage == crate::Sabotage::BeginAtFull {
            return;
        }
        if let Some(kind) = self.kind_at(&at) {
            self.arrive.remember(Held { at, dir: self.sizes.rest_dir(), kind, down: self.down.max(self.aims) });
            self.arrive.is_new |= self.arrive.large[kind as usize];
        }
    }

    /// Does it still grow from less than what a flight may begin with? Nobody waits long for that, least of all behind the menu.
    pub(crate) fn is_too_low(&self) -> bool {
        self.is_still_low() && self.now - self.arrive.at < crate::here::LUMPS_S && self.cfg.limit_px > self.fly_px() * 1.02 * self.stats.quality
    }

    /// Does detail still grow here? All that belongs to so little may be there already.
    pub fn is_still_low(&self) -> bool {
        self.arrive.grows && self.arrive.goes_on
    }

    /// Has the need stood still for a moment? What has only just come may not have told yet what hangs on it.
    pub(crate) fn needs_no_more(&self) -> bool {
        self.now - self.arrive.same_since >= STILL_S
    }

    /// On a busy processor a sweep takes half a minute. But what is needed is known in every frame. So once that has stood still
    /// for a while after the last step, it is time for the next, by what the last sweep of this place says of its size.
    pub(crate) fn grows_by_need(&self) -> bool {
        let since = self.arrive.same_since.max(self.sizes.changed_at()).max(self.arrive.decided);
        self.is_still_low() && self.now - since >= BY_NEED_S && self.unheard() < 64 && self.sizes.begun_here() >= self.arrive.at
    }

    /// Once a frame while detail grows.
    pub(crate) fn count_need(&mut self) {
        let (needs, was) = (self.pages.needed as f32, self.arrive.needed as f32);
        if (needs - was).abs() > was * SAME_NEED {
            (self.arrive.needed, self.arrive.same_since) = (self.pages.needed, self.now);
        }
    }

    /// In the first moment next to nothing has been asked for, and so nothing seems to be missing.
    pub(crate) fn settles_yet(&self) -> bool {
        self.now - self.arrive.at < SETTLES_S
    }

    /// The camera has just been put at `at`: with how much detail does it begin there?
    pub(crate) fn begin_low(&mut self, at: &WorldPos) {
        let full = self.cfg.sabotage == crate::Sabotage::BeginAtFull;
        let (kind, dir) = (self.kind_at(at).filter(|_| !full), self.sizes.dir());
        if self.is_lean() {
            self.arrive.low = LOW_EVERYWHERE;
        }
        let down = kind.and_then(|kind| self.arrive.begins(at, dir, kind));
        self.arrive.is_near = kind.is_some_and(|kind| self.arrive.held_here(at, dir, kind).is_some());
        self.arrive.grows = down.is_some_and(|d| d > 0.0);
        self.arrive.goes_on = self.arrive.grows;
        self.arrive.began = down.unwrap_or(0.0);
        (self.arrive.at, self.arrive.same_since, self.arrive.needed) = (self.now, self.now, 0);
        if let Some(down) = down {
            self.begin_at(down);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_large_store_begins_finer_and_no_other_does() {
        let begins = |pages: u32| {
            let mut a = Arrive::new(1, pages);
            a.large[0] = true;
            a.begins(&WorldPos::new(0, 0, [0.0; 3]), [1.0, 0.0, 0.0], 0)
        };
        assert_eq!([6_820, 49_152, 62_000].map(begins), [Some(LOW), Some(LOW), Some(LOW_IN_A_LARGE_STORE)]);
    }

    #[test]
    fn a_store_in_pieces_is_as_large_as_its_room_and_not_as_its_slots() {
        let world = crate::sim::model::World::nine_kinds(1, 1, true, 650);
        for (rooms, slots, low) in [(32_768, 64_000, LOW), (54_000, 72_000, LOW), (62_000, 82_666, LOW_IN_A_LARGE_STORE)] {
            let mut b = Brain::new(crate::Config { page_slots: slots, page_limit: slots, ..crate::Config::laptop() }, &world).unwrap();
            b.place_pages(rooms, rooms / 100 * 92, 0).unwrap();
            assert_eq!(b.arrive.low, low, "{rooms}");
            b.holds_as_much_as(62_000);
            assert_eq!(b.arrive.low, LOW_IN_A_LARGE_STORE, "{rooms} rooms with as much in them as 62,000 whole pages");
        }
    }

    #[test]
    fn a_known_place_begins_as_it_rested_and_an_unknown_one_lower() {
        let mut a = Arrive::new(2, LARGE_STORE - 1);
        let at = |x: f32| WorldPos::new(0, 0, [x, 0.0, 0.0]);
        let (ahead, back) = ([1.0, 0.0, 0.0], [-1.0, 0.0, 0.0]);
        assert_eq!(a.begins(&at(0.0), ahead, 0), None, "nobody said that it doesn't fit");
        a.large[0] = true;
        assert_eq!(a.begins(&at(0.0), ahead, 0), Some(LOW));
        a.remember(Held { at: at(0.0), dir: ahead, kind: 0, down: 2.0 });
        a.remember(Held { at: at(100.0), dir: ahead, kind: 0, down: 1.0 });
        assert_eq!([0.0, 110.0, 50.0].map(|x| a.begins(&at(x), ahead, 0)), [Some(2.25), Some(1.25), Some(3.0)]);
        assert_eq!(a.begins(&at(100.0), back, 0), Some(3.0), "the other way there is something else to see");
        let there = WorldPos::new(5, -3, [100.0, 0.0, 0.0]);
        assert_eq!(a.begins(&there, ahead, 0), Some(1.5), "the same place where that zone stands once more");
        assert_eq!(a.begins(&there, back, 0), Some(3.0));
        // The newest rest at a place counts, and what never had to give way isn't too large.
        a.remember(Held { at: at(5.0), dir: ahead, kind: 0, down: 0.5 });
        a.remember(Held { at: at(0.0), dir: ahead, kind: 1, down: 0.0 });
        assert_eq!([a.begins(&at(0.0), ahead, 0), a.begins(&at(0.0), ahead, 1)], [Some(0.75), None]);
        // Another kind learns it by itself.
        a.remember(Held { at: at(0.0), dir: ahead, kind: 1, down: 0.7 });
        assert_eq!(a.begins(&at(300.0), ahead, 1), Some(1.7));
        // It never grows without end.
        (0..500).for_each(|k| a.remember(Held { at: at(k as f32 * 100.0), dir: ahead, kind: 0, down: 1.0 }));
        assert_eq!(a.held.len(), RESTS);
    }
}
