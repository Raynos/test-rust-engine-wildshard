//! Where the copies of each model stand, so that a part of a model counts by the nearest of them. Its
//! box holds all copies in the zone: whoever stands among them is in it, and by the box alone all
//! detail of every model would be needed at once.

use crate::brain::Brain;
use crate::costs::{Clump, Costs, carry};
use crate::pos::{Box3, V3, box_dist, len, sub};
use format::{Mover, NONE, Shard};
use std::cell::Cell;

/// One zone's. The clumps are those of its [`Costs`].
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Stands {
    /// By group: the model it is a part of. 0 for the land, and for what goes by its box.
    model: Vec<u16>,
    /// By model, and one more: where its clumps begin in `clumps`.
    first: Vec<u32>,
    /// Numbers in [`Costs::clumps`], or with `MOVES` in `ways`.
    clumps: Vec<u32>,
    /// What clumps do that something carries.
    ways: Vec<Way>,
    /// Where such a clump may be: for each part of its way one box.
    boxes: Vec<Box3>,
    /// By group: is it nearer at one time than at another though the camera stands still? So for the parts of what is
    /// carried, and for the batch that places it.
    wakes: Vec<bool>,
}

const MOVES: u32 = 1 << 31;
/// In the word of a group: `Stands::wakes`.
const WAKES: u32 = 1 << 16;

/// Its boxes, one after another, are for equal parts of so many seconds. A period of 0: one box for good.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Way {
    first: u32,
    parts: u32,
    period: f32,
}

/// A box also holds where its clump will be in so many seconds after its part of the way: all its detail has to come
/// before it is there. One of them is for [`Brain::beat`], which may be that late.
const AHEAD_S: f64 = 7.0;
/// About so many seconds of a way have a box of their own, and no way has more boxes than that.
const PART_S: f64 = 2.0;
const MOST_PARTS: usize = 256;
/// Seconds between two places that are looked at on a way.
const LOOK_S: f64 = 0.1;
/// Movers carried by movers: as in `physics::mover`.
const DEEPEST: usize = 8;

/// A turn and a place, 3 x 4, row major.
pub type Rows = [[f32; 4]; 3];

/// `Some` if everybody can say where the mover is at any time: its own pose, in the frame of what carries it.
pub type Paths<'a> = &'a dyn Fn(usize, f64) -> Option<Rows>;

/// Where a ball that rides along is at even steps of a mover's period, and how far it goes in the longest of them.
fn looks(paths: Paths<'_>, mover: usize, period: f64, at: V3) -> Option<Vec<V3>> {
    let n = if period > 0.0 { ((period / LOOK_S).ceil() as usize).clamp(16, 16_384) } else { 1 };
    (0..n).map(|i| paths(mover, period * i as f64 / n as f64).map(|r| carry(&r, at))).collect()
}

fn back(r: &Rows, p: V3) -> V3 {
    let d: V3 = std::array::from_fn(|k| p[k] - r[k][3]);
    std::array::from_fn(|k| r[0][k] * d[0] + r[1][k] * d[1] + r[2][k] * d[2])
}

/// The boxes of a clump's way through its zone, and the period, if all its carriers go by the clock alone.
fn boxes_along(c: &Clump, movers: &[Mover], stood: &[Rows], paths: Paths<'_>) -> Option<(Vec<Box3>, f64)> {
    let first = (c.rides as usize).checked_sub(1)?;
    let mut chain = vec![first];
    while let Ok(p) = usize::try_from(movers.get(*chain.last()?)?.parent) {
        chain.push(p);
        if chain.len() > DEEPEST {
            return None;
        }
    }
    // The clump is counted where its carrier starts.
    let (mut at, mut radius) = (back(stood.get(first)?, c.at), c.radius);
    let outer = chain.pop()?;
    // Whatever moves inside the outermost carrier only makes the ball larger: their periods have nothing in common.
    for m in chain {
        let all = looks(paths, m, f64::from(movers[m].period), at)?;
        let bx = around(all.iter());
        at = std::array::from_fn(|k| 0.5 * (bx[k] + bx[k + 3]));
        radius += all.iter().map(|&p| len(sub(p, at))).fold(0.0, f32::max) + longest(&all, 0, all.len());
    }
    let period = f64::from(movers[outer].period).max(0.0);
    let all = looks(paths, outer, period, at)?;
    let (n, parts) = (all.len(), if period <= AHEAD_S + PART_S { 1 } else { ((period / PART_S).ceil() as usize).min(MOST_PARTS) });
    let ahead = if parts == 1 { 0 } else { (AHEAD_S / period * n as f64).ceil() as usize + 1 };
    let boxes = (0..parts).map(|k| {
        let (from, to) = (k * n / parts, ((k + 1) * n).div_ceil(parts) + ahead);
        let count = (to - from).min(n);
        let bx = around((from..from + count).map(|i| &all[i % n]));
        // Between two looks it is on a curve.
        let r = radius + longest(&all, from, count);
        std::array::from_fn(|k| if k < 3 { bx[k] - r } else { bx[k] + r })
    });
    Some((boxes.collect(), if parts == 1 { 0.0 } else { period }))
}

fn around<'a>(all: impl Iterator<Item = &'a V3>) -> Box3 {
    all.fold([f32::MAX, f32::MAX, f32::MAX, f32::MIN, f32::MIN, f32::MIN], |b, p| std::array::from_fn(|k| if k < 3 { b[k].min(p[k]) } else { b[k].max(p[k - 3]) }))
}

/// What lies in both, or the first where nothing does.
fn in_both(a: Box3, b: Box3) -> Box3 {
    let both: Box3 = std::array::from_fn(|k| if k < 3 { a[k].max(b[k]) } else { a[k].min(b[k]) });
    if (0..3).all(|k| both[k] <= both[k + 3]) { both } else { a }
}

/// Half of the longest step between two looks.
fn longest(all: &[V3], from: usize, count: usize) -> f32 {
    let n = all.len();
    (from..from + count).map(|i| len(sub(all[(i + 1) % n], all[i % n]))).fold(0.0, f32::max) * 0.5
}

/// A mover's way, and where the clump stands now. Not all of a clump need ride on it.
fn all_along(way: Box3, c: &Clump) -> Box3 {
    std::array::from_fn(|k| if k < 3 { way[k].min(c.at[k] - c.radius) } else { way[k].max(c.at[k - 3] + c.radius) })
}

/// All the places where a clump may ever be, if something carries it. Who only stands in the way of something that
/// moves, as a village does under a great animal's round, stands still.
fn ridden(c: &Clump, movers: &[Mover]) -> Option<Box3> {
    let m = movers.get((c.rides as usize).checked_sub(1)?)?;
    Some(all_along(std::array::from_fn(|k| if k < 3 { m.swept_min[k] } else { m.swept_max[k - 3] }), c))
}

impl Stands {
    /// `paths`: where movers are that go by the clock. What rides on another, such as a craft that somebody steers, counts
    /// as near all along its mover's box.
    pub fn of(shard: &Shard<'_>, costs: &Costs, paths: Paths<'_>) -> Self {
        let t = &shard.tables;
        let stood = crate::costs::stands(shard);
        let mut model: Vec<u16> = t.groups.iter().map(|g| g.model).collect();
        // Batches wait for the last group of each model they place, so that one goes by its box.
        for m in t.models.iter().filter(|m| m.top != NONE) {
            model[m.top as usize] = 0;
        }
        let mut first = vec![0u32; t.models.len() + 1];
        for c in &costs.clumps {
            first[c.curve as usize + 1] += 1;
        }
        for m in 0..t.models.len() {
            first[m + 1] += first[m];
        }
        let mut next = first.clone();
        let mut clumps = vec![0; costs.clumps.len()];
        // A clump is counted where it starts, so for one that rides its mover's way counts.
        let (mut ways, mut boxes) = (Vec::new(), Vec::new());
        let (mut moving, mut moves) = (vec![false; t.models.len()], vec![false; costs.clumps.len()]);
        for (i, c) in costs.clumps.iter().enumerate() {
            clumps[next[c.curve as usize] as usize] = ridden(c, shard.movers).map_or(i as u32, |all| {
                let (mut some, period) = boxes_along(c, shard.movers, &stood, paths).unwrap_or((vec![all], 0.0));
                // It is never outside its mover's box either, so it never counts as nearer than by that alone.
                some.iter_mut().for_each(|b| *b = in_both(*b, all));
                ways.push(Way { first: boxes.len() as u32, parts: some.len() as u32, period: period as f32 });
                if some.len() > 1 {
                    (moving[c.curve as usize], moves[i]) = (true, true);
                }
                boxes.extend(some);
                MOVES | (ways.len() - 1) as u32
            });
            next[c.curve as usize] += 1;
        }
        let places = |g: usize| costs.groups.get(g).is_some_and(|g| moves[g.first_clump as usize..][..usize::from(g.clumps)].contains(&true));
        let wakes = t.groups.iter().enumerate().map(|(i, g)| moving[usize::from(g.model)] || places(i)).collect();
        Self { model, first, clumps, ways, boxes, wakes }
    }

    /// For a report: groups that are parts of models, those of them that go by the nearest copy, and clumps
    /// that may move.
    pub fn told(&self, shard: &Shard<'_>) -> [usize; 3] {
        let parts = shard.tables.groups.iter().filter(|g| g.model > 0).count();
        [parts, self.model.iter().filter(|&&m| m > 0).count(), self.ways.len()]
    }

    /// As words, to pass on from a worker.
    pub fn to_words(&self) -> Vec<u32> {
        let mut out = vec![self.model.len() as u32, self.first.len() as u32, self.ways.len() as u32, self.boxes.len() as u32];
        out.extend(self.ways.iter().flat_map(|w| [w.first, w.parts, w.period.to_bits()]));
        out.extend(self.boxes.iter().flatten().map(|x| x.to_bits()));
        out.extend(self.model.iter().zip(&self.wakes).map(|(&m, &w)| u32::from(m) | if w { WAKES } else { 0 }));
        out.extend_from_slice(&self.first);
        out.extend_from_slice(&self.clumps);
        out
    }

    pub fn from_words(words: &[u32]) -> Option<Self> {
        let [groups, models, ways, boxes, rest @ ..] = words else { return None };
        let (ways, rest) = rest.split_at_checked(*ways as usize * 3)?;
        let ways: Vec<Way> = ways.as_chunks::<3>().0.iter().map(|&[first, parts, period]| Way { first, parts, period: f32::from_bits(period) }).collect();
        let (boxes, rest) = rest.split_at_checked(*boxes as usize * 6)?;
        let boxes: Vec<Box3> = boxes.as_chunks::<6>().0.iter().map(|b| b.map(f32::from_bits)).collect();
        let (model, rest) = rest.split_at_checked(*groups as usize)?;
        let (first, clumps) = rest.split_at_checked(*models as usize)?;
        let good = first.is_sorted() && first.last().is_none_or(|&n| n as usize == clumps.len()) && model.iter().all(|&m| m & 0xFFFF == 0 || ((m & 0xFFFF) as usize) + 1 < first.len());
        let good = good && clumps.iter().all(|&c| c & MOVES == 0 || ((c & !MOVES) as usize) < ways.len());
        let good = good && ways.iter().all(|w| w.parts > 0 && w.first as usize + w.parts as usize <= boxes.len());
        let wakes = model.iter().map(|&m| m & WAKES != 0).collect();
        good.then(|| Self { model: model.iter().map(|&m| m as u16).collect(), first: first.to_vec(), clumps: clumps.to_vec(), ways, boxes, wakes })
    }

    #[inline]
    fn model(&self, group: u32) -> usize {
        self.model.get(group as usize).map_or(0, |&m| usize::from(m))
    }

    /// Does it come nearer and go by itself?
    #[inline]
    pub(crate) fn wakes(&self, group: u32) -> bool {
        self.wakes.get(group as usize).is_some_and(|&w| w)
    }

    /// Metres to the nearest copy of a model, or a little less, now and in the next [`AHEAD_S`].
    fn nearest(&self, costs: &Costs, model: usize, at: V3, clock: f64) -> f32 {
        let (from, to) = (self.first[model] as usize, self.first[model + 1] as usize);
        let away = |&i: &u32| {
            if i & MOVES != 0 {
                let w = &self.ways[(i & !MOVES) as usize];
                let part = if w.period > 0.0 { ((clock / f64::from(w.period)).rem_euclid(1.0) * f64::from(w.parts)) as u32 } else { 0 };
                return box_dist(at, &self.boxes[(w.first + part.min(w.parts - 1)) as usize]);
            }
            costs.clumps.get(i as usize).map_or(0.0, |c| (len(sub(c.at, at)) - c.radius).max(0.0))
        };
        self.clumps[from..to].iter().map(away).fold(f32::MAX, f32::min)
    }

    /// The boxes round the copies of a model within so many metres. Those that move are left out.
    fn within<'a>(&'a self, costs: &'a Costs, model: usize, at: V3, metres: f32) -> impl Iterator<Item = Box3> + 'a {
        let all = &self.clumps[self.first[model] as usize..self.first[model + 1] as usize];
        let stand = all.iter().filter(|&&i| i & MOVES == 0).filter_map(|&i| costs.clumps.get(i as usize));
        let near = stand.filter(move |c| len(sub(c.at, at)) - c.radius <= metres);
        near.map(|c| std::array::from_fn(|k| if k < 3 { c.at[k] - c.radius } else { c.at[k - 3] + c.radius }))
    }
}

/// The last distance that was worked out for a model in a placed zone, and from where.
#[derive(Clone, Copy)]
struct Known {
    key: u64,
    at: V3,
    away: f32,
    /// `Brain::beat` then. It counts only for what moves.
    beat: u32,
}

/// Many groups ask for the same model in a frame, and the camera moves little between two frames.
pub(crate) struct Nearest {
    known: Vec<Cell<Known>>,
}

/// Room for that many. A power of two.
const KNOWN: usize = 8192;
/// How far the eye may move before a distance is worked out anew, in metres and as a share of it.
const STALE: [f32; 2] = [0.25, 0.02];

impl Nearest {
    pub fn new() -> Self {
        Self { known: vec![Cell::new(Known { key: u64::MAX, at: [0.0; 3], away: 0.0, beat: 0 }); KNOWN] }
    }

    /// The distances may no longer hold.
    pub fn forget(&self) {
        self.known.iter().for_each(|k| k.set(Known { key: u64::MAX, ..k.get() }));
    }

    pub fn bytes(&self) -> usize {
        size_of_val(&self.known[..])
    }
}

impl Brain {
    /// A part of a model is at least so far from `at`, in metres of its zone. 0 where only its box is known.
    /// `ahead`: for the count of where the camera will be, which has its own memory.
    #[inline]
    pub(crate) fn nearest(&self, at: V3, cell: u32, group: u32, ahead: bool) -> f32 {
        let content = self.places[cell as usize].content as usize;
        let stands = &self.stands[content];
        let model = stands.model(group);
        if model == 0 {
            return 0.0;
        }
        let key = u64::from(cell) << 17 | (model as u64) << 1 | u64::from(ahead);
        let place = &self.nearest.known[(key.wrapping_mul(0x9E37_79B9_7F4A_7C15) >> 51) as usize % KNOWN];
        let k = place.get();
        let beat = if stands.wakes(group) { self.beat } else { 0 };
        if k.key == key && k.beat == beat {
            let moved = len(sub(at, k.at));
            if moved <= STALE[0].max(k.away * STALE[1]) {
                return (k.away - moved).max(0.0);
            }
        }
        let away = stands.nearest(&self.costs[content], model, at, self.clock);
        place.set(Known { key, at, away, beat });
        away
    }

    /// Does a group stand against the sky, or one of the copies of its model that are about as near as the nearest?
    pub(crate) fn has_sky_behind(&self, at: V3, cell: u32, group: u32, bx: &Box3) -> bool {
        let content = self.places[cell as usize].content as usize;
        let stands = &self.stands[content];
        match stands.model(group) {
            0 => self.skyline.is_behind(at, bx),
            model => {
                let metres = self.nearest(at, cell, group, false) * 1.2 + 1.0;
                stands.within(&self.costs[content], model, at, metres).any(|b| self.skyline.is_behind(at, &b))
            }
        }
    }

    /// What moves by itself comes nearer though the camera stands still, and then no travelled metre wakes it. So
    /// once a second, or when the clock is put to another time, it is all looked at again.
    pub(crate) fn go_with_the_clock(&mut self, clock: f64) {
        self.clock = clock;
        let beat = clock.rem_euclid(1.0e9) as u32;
        if std::mem::replace(&mut self.beat, beat) == beat {
            return;
        }
        for i in 0..self.occupied.len() {
            let mut bits = self.occupied[i];
            while bits != 0 {
                let n = i as u32 * 64 + bits.trailing_zeros();
                bits &= bits - 1;
                if self.nodes[n as usize].wakes {
                    self.want_due.push(n);
                    self.cut_due.push(n);
                }
            }
        }
    }

    /// Where the copies of a kind's models stand. They go with its costs, and count only with them.
    pub fn set_stands(&mut self, content: u32, stands: Stands) {
        self.stands[content as usize] = stands;
        self.nearest.forget();
        self.wake(true, true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Two models. The first stands at three places, the second rides on a mover.
    fn wood() -> (Stands, Costs) {
        let clump = |x: f32, curve| Clump { at: [x, 0.0, 0.0], radius: 2.0, count: 1.0, curve, ..Clump::default() };
        let costs = Costs { clumps: vec![clump(0.0, 1), clump(100.0, 1), clump(-50.0, 1), clump(20.0, 2)], ..Costs::default() };
        let stands = Stands { model: vec![0, 1, 1, 2], first: vec![0, 0, 3, 4], clumps: vec![0, 1, 2, MOVES], ways: vec![Way { first: 0, parts: 1, period: 0.0 }], boxes: vec![[10.0, -5.0, -5.0, 200.0, 5.0, 5.0]], wakes: vec![false; 4] };
        (stands, costs)
    }

    #[test]
    fn the_nearest_copy_counts_and_a_mover_all_along_its_way() {
        let (s, costs) = wood();
        assert_eq!(s.nearest(&costs, 1, [60.0, 0.0, 0.0], 0.0), 38.0);
        assert_eq!(s.nearest(&costs, 1, [101.0, 0.0, 0.0], 0.0), 0.0);
        assert_eq!(s.nearest(&costs, 2, [150.0, 0.0, 0.0], 0.0), 0.0, "it may be there by now");
        assert_eq!(s.nearest(&costs, 2, [0.0, 0.0, 0.0], 0.0), 10.0);
        assert_eq!(s.nearest(&Costs::default(), 1, [60.0, 0.0, 0.0], 0.0), 0.0, "without the clumps nobody knows");
    }

    /// A great animal goes round in 100 s, 100 m from the middle, and carries a clump that a wheel in it turns.
    fn round() -> ([Mover; 2], impl Fn(usize, f64) -> Option<Rows>) {
        let animal = Mover { period: 100.0, parent: -1, swept_min: [-120.0; 3], swept_max: [120.0; 3], ..bytemuck::Zeroable::zeroed() };
        let wheel = Mover { period: 3.0, parent: 0, ..animal };
        let turned = |a: f64, r: f32| {
            let (s, c) = (a.sin() as f32, a.cos() as f32);
            [[c, 0.0, -s, r * c], [0.0, 1.0, 0.0, 0.0], [s, 0.0, c, r * s]]
        };
        let paths = move |m: usize, t: f64| Some(if m == 0 { turned(t * std::f64::consts::TAU / 100.0, 100.0) } else { turned(t * std::f64::consts::TAU / 3.0, 0.0) });
        ([animal, wheel], paths)
    }

    #[test]
    fn what_rides_is_never_nearer_than_it_counts_from_now_until_all_of_it_can_be_there() {
        let (movers, paths) = round();
        let stood = [paths(0, 0.0).unwrap(), crate::costs::chain(&paths(0, 0.0).unwrap(), &paths(1, 0.0).unwrap())];
        for rides in [1u32, 2] {
            // 4 m off the middle of what carries it.
            let c = Clump { at: carry(&stood[rides as usize - 1], [4.0, 1.0, 0.0]), radius: 2.0, rides, ..Clump::default() };
            let (boxes, period) = boxes_along(&c, &movers, &stood, &paths).expect("both go by the clock");
            assert_eq!((boxes.len(), period), (50, 100.0));
            let costs = Costs { clumps: vec![c], ..Costs::default() };
            let s = Stands { model: vec![0, 1], first: vec![0, 0, 1], clumps: vec![MOVES], ways: vec![Way { first: 0, parts: 50, period: 100.0 }], boxes, wakes: vec![false, true] };
            for eye in [[100.0, 0.0, 0.0], [-90.0, 5.0, 20.0], [0.0, 0.0, -300.0]] {
                let (mut near, mut far) = (f32::MAX, 0.0f32);
                for k in 0..1000 {
                    let now = 5.0e8 + f64::from(k) * 0.1;
                    let says = s.nearest(&costs, 1, eye, now);
                    // A second of that is for `Brain::beat`.
                    for later in 0..=70 {
                        let t = now + f64::from(later) * 0.1;
                        let on = if rides == 1 { paths(0, t).unwrap() } else { crate::costs::chain(&paths(0, t).unwrap(), &paths(1, t).unwrap()) };
                        let really = len(sub(carry(&on, [4.0, 1.0, 0.0]), eye)) - c.radius;
                        assert!(says <= really.max(0.0) + 1.0e-3, "{rides}: {says} m, and {really} after {later} tenths of a second");
                    }
                    (near, far) = (near.min(says), far.max(says));
                }
                // Its whole way would count as near all the time.
                assert!(far > near + 100.0, "{near} to {far}");
            }
        }
    }

    #[test]
    fn no_part_of_a_way_counts_as_nearer_than_its_movers_box() {
        let (way, all) = ([-9.0, 0.0, 2.0, 5.0, 4.0, 6.0], [-5.0, -5.0, -5.0, 9.0, 3.0, 5.0]);
        assert_eq!(in_both(way, all), [-5.0, 0.0, 2.0, 5.0, 3.0, 5.0]);
        for at in [[-20.0, 0.0, 0.0], [0.0, 30.0, 0.0], [1.0, 1.0, 9.0], [0.0, 1.0, 3.0]] {
            assert!(box_dist(at, &in_both(way, all)) >= box_dist(at, &way).max(box_dist(at, &all)));
        }
        assert_eq!(in_both([20.0, 0.0, 0.0, 21.0, 1.0, 1.0], all), [20.0, 0.0, 0.0, 21.0, 1.0, 1.0]);
    }

    #[test]
    fn a_craft_and_what_hangs_on_it_count_all_along_the_box() {
        let (movers, paths) = round();
        let stood = [paths(0, 0.0).unwrap(); 2];
        let c = Clump { radius: 2.0, rides: 2, ..Clump::default() };
        assert_eq!(boxes_along(&c, &movers, &stood, &|m, t| if m == 0 { None } else { paths(m, t) }), None);
        assert_eq!(boxes_along(&Clump { rides: 9, ..c }, &movers, &stood, &paths), None, "a mover that isn't there");
        let own = Mover { parent: 0, ..movers[0] };
        assert_eq!(boxes_along(&Clump { rides: 1, ..c }, &[own, movers[1]], &stood, &paths), None, "it hangs on itself");
    }

    /// In Glowfen one stood 15.7 m nearer than it counted.
    #[test]
    fn who_stands_still_beside_a_movers_way_counts_from_where_they_stand() {
        let (mut s, mut costs) = wood();
        let way = [10.0, -5.0, -5.0, 14.0, 5.0, 5.0];
        costs.clumps[3] = Clump { at: [12.0, 0.0, 0.0], radius: 24.0, ..costs.clumps[3] };
        s.boxes = vec![all_along(way, &costs.clumps[3])];
        // One of its copies may stand at x = 36.
        assert!(s.nearest(&costs, 2, [40.0, 0.0, 0.0], 0.0) <= 4.0);
        assert_eq!(all_along([0.0, 0.0, 0.0, 90.0, 9.0, 9.0], &Clump { at: [5.0; 3], radius: 2.0, ..Clump::default() }), [0.0, 0.0, 0.0, 90.0, 9.0, 9.0]);
    }

    /// In Sky Reach two thirds of all clumps stand still in the box that Old Mossback flies round in, 600 m wide. They
    /// counted as near from everywhere, and brought every detail.
    #[test]
    fn a_village_under_a_great_animals_round_stands_still() {
        let whale = Mover { swept_min: [-299.0, -69.0, -292.0], swept_max: [299.0, 246.0, 292.0], ..bytemuck::Zeroable::zeroed() };
        let house = Clump { at: [100.0, 0.0, 0.0], radius: 5.0, ..Clump::default() };
        assert_eq!(ridden(&house, &[whale]), None);
        let garden = Clump { rides: 1, ..house };
        assert_eq!(ridden(&garden, &[whale]), Some([-299.0, -69.0, -292.0, 299.0, 246.0, 292.0]));
        assert_eq!(ridden(&Clump { rides: 2, ..house }, &[whale]), None, "a mover that isn't there");
    }

    #[test]
    fn it_survives_the_way_as_words_and_crooked_ones_are_refused() {
        let (s, _) = wood();
        let words = s.to_words();
        assert_eq!(Stands::from_words(&words), Some(s));
        assert_eq!(Stands::from_words(&words[..words.len() - 1]), None);
        for i in 0..words.len() {
            for bad in [0, 1, 9, MOVES | 7, u32::MAX] {
                let mut w = words.clone();
                w[i] = bad;
                // Refused, or harmless.
                if let Some(s) = Stands::from_words(&w) {
                    (0..s.model.len() as u32).map(|g| s.model(g)).filter(|&m| m > 0).for_each(|m| _ = s.nearest(&wood().1, m, [1.0; 3], 5.0));
                }
            }
        }
    }
}
