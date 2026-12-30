//! Where the copies of each model stand, so that a part of a model counts by the nearest of them. Its
//! box holds all copies in the zone: whoever stands among them is in it, and by the box alone all
//! detail of every model would be needed at once.

use crate::brain::Brain;
use crate::costs::{Clump, Costs, Listed, carry};
use crate::fulls::Full;
use crate::meta::BAND;
use crate::pos::{Box3, V3, box_dist, len, sub};
use format::{Mover, NONE, Shard};
use std::cell::Cell;

/// One zone's. The clumps are those of its [`Costs`].
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Stands {
    /// By group: the model it is a part of. 0 for the land.
    model: Vec<u16>,
    /// By group: is it the last one of its model? Batches wait for that, so it counts by their boxes and not by the copies.
    top: Vec<bool>,
    /// By model, and one more: where its clumps begin in `clumps`.
    first: Vec<u32>,
    /// Numbers in [`Costs::clumps`], or with `MOVES` in `ways`.
    clumps: Vec<u32>,
    /// What clumps do that something carries.
    ways: Vec<Way>,
    /// Where such a clump may be: for each part of its way one box. After those one for each batch that places models:
    /// it holds the batch as the brain sees it, and wherever its copies may ever be.
    boxes: Vec<Box3>,
    /// The groups of those batches, one for each of the last of `boxes`.
    batches: Vec<u32>,
    /// For each of them, how far off its coarser version is, in metres.
    errors: Vec<f32>,
    /// For each model, by how many metres at most a foot of its copies lies outside its clump's ball. 255: some never end.
    foot: Vec<u8>,
    /// By model, and one more: where its batches begin in `lists`.
    lists_first: Vec<u32>,
    /// The numbers in `batches` of those that place a model.
    lists: Vec<u32>,
    /// By group: is it nearer at one time than at another though the camera stands still? So for the parts of what is
    /// carried, and for the batch that places it.
    wakes: Vec<bool>,
}

const MOVES: u32 = 1 << 31;
/// In the word of a group: `Stands::wakes`.
const WAKES: u32 = 1 << 16;
/// The same: `Stands::top`.
const TOP: u32 = 1 << 17;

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
/// The last group of a model counts as so many metres nearer than its nearest batch: that comes only once this one is there
/// and has slid to its full weight.
const FIRST_M: f32 = 16.0;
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
/// moves, as a town does under a great animal's round, stands still.
fn ridden(c: &Clump, movers: &[Mover]) -> Option<Box3> {
    let m = movers.get((c.rides as usize).checked_sub(1)?)?;
    Some(all_along(std::array::from_fn(|k| if k < 3 { m.swept_min[k] } else { m.swept_max[k - 3] }), c))
}

fn ball_box(c: &Clump) -> Box3 {
    std::array::from_fn(|k| if k < 3 { c.at[k] - c.radius } else { c.at[k - 3] + c.radius })
}

/// How far off something counts as.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Least {
    /// It is no nearer than that, in metres, whatever its box says.
    pub near: f32,
    /// Metres until one of its copies can be seen at all. Below 0: one may stand there.
    pub until: f32,
}

impl Least {
    /// Only its box is known.
    pub const BOX: Least = Least { near: 0.0, until: f32::NEG_INFINITY };

    /// Metres to it where it is wanted within `reach`, `eye` metres from its box. That is under `reach` if its box is and one of
    /// its copies can stand, both. So what the card would draw is there at any detail and on any screen, and a metre flown
    /// changes this by a metre at most.
    #[inline]
    pub fn from(self, eye: f32, reach: f32) -> f32 {
        eye.max(self.near).max(reach + self.until)
    }
}

/// Metres until the first copy in a batch can be seen, or less. A batch is as wide as its copies stand apart, and those that end at
/// 100 m may do so all over a town: whoever stands in that box need not have one near. Minus infinity, and so by its box alone, for all
/// other groups, for batches with a copy that never ends, since something coarser may stand in for them, and for what something
/// carries. What counts is where a copy's foot is, for by that the card ends it: some shapes hang hundreds of metres from theirs.
fn batch_until(costs: &Costs, group: u32, at: V3) -> f32 {
    const NOW: f32 = f32::NEG_INFINITY;
    let Some(g) = costs.groups.get(group as usize) else { return NOW };
    let Some(all) = costs.clumps.get(g.first_clump as usize..g.first_clump as usize + usize::from(g.clumps)) else { return NOW };
    if all.is_empty() || g.fill == u8::MAX || all.iter().any(|c| c.gone_at <= 0.0 || c.rides > 0) {
        return NOW;
    }
    all.iter().map(|c| len(sub(c.at, at)) - c.radius - c.gone_at).fold(f32::MAX, f32::min) - f32::from(g.fill)
}

/// Metres to the nearest clump of a batch, or less. A batch is as wide as its copies stand apart, so whoever stands in its box may have
/// none of them near: in the largest city 2,000 batches and the last shapes of 8,000 models counted as right at one's feet, whatever the
/// detail. 0, and so by its box alone, where something carries one of its copies, or if nobody said where they stand.
///
/// `own`: how many metres off it is wanted at full detail. It has slid in wholly at [`BAND`] of that. What has a plain stand-in has to
/// be wholly there as far as that starts, or the stand-ins of the whole picture come nearer. So it counts as nearer by what it lacks to that.
fn batch_near(costs: &Costs, group: u32, at: V3, own: f32) -> f32 {
    let Some(g) = costs.groups.get(group as usize) else { return 0.0 };
    let Some(all) = costs.clumps.get(g.first_clump as usize..g.first_clump as usize + usize::from(g.clumps)) else { return 0.0 };
    let near = |c: &Clump| if c.rides > 0 { 0.0 } else { (len(sub(c.at, at)) - c.radius).max(0.0) };
    let near = all.iter().map(near).reduce(f32::min).unwrap_or(0.0);
    let stays = |f: &Full| f.away(at) - (f.starts - BAND * own).max(0.0);
    costs.stood_for(group).iter().map(stays).fold(near, f32::min).max(0.0)
}

/// What [`Stands`] takes of a zone's tables, besides its movers and costs. It is far smaller, so the tables needn't stand beside
/// the costs.
pub struct Ground {
    /// By group: its model, whether it is the last one of that, its ball and its error.
    model: Vec<u16>,
    top: Vec<bool>,
    balls: Vec<[f32; 4]>,
    errors: Vec<f32>,
    /// How many models there are.
    models: usize,
    /// Where each mover stands at first.
    stood: Vec<Rows>,
}

impl Ground {
    pub fn of(shard: &Shard<'_>) -> Self {
        let t = &shard.tables;
        let mut top = vec![false; t.groups.len()];
        for m in t.models.iter().skip(1).filter(|m| m.top != NONE) {
            top[m.top as usize] = true;
        }
        Self {
            model: t.groups.iter().map(|g| g.model).collect(),
            top,
            balls: t.groups.iter().map(|g| g.sphere).collect(),
            errors: t.groups.iter().map(|g| g.error).collect(),
            models: t.models.len(),
            stood: crate::costs::stands(shard),
        }
    }
}

impl Stands {
    /// `paths`: where movers are that go by the clock. What rides on another, such as a craft that somebody steers, counts
    /// as near all along its mover's box.
    pub fn of(shard: &Shard<'_>, costs: &Costs, paths: Paths<'_>) -> Self {
        Self::of_lists(shard, &Listed { groups: &costs.groups, clumps: &costs.clumps }, paths)
    }

    /// The same from the lists where they lie, see [`Costs::listed`].
    pub fn of_lists(shard: &Shard<'_>, costs: &Listed<'_>, paths: Paths<'_>) -> Self {
        Self::on(Ground::of(shard), shard.movers, costs, paths)
    }

    /// The same once the zone's tables are gone.
    pub fn on(ground: Ground, movers: &[Mover], costs: &Listed<'_>, paths: Paths<'_>) -> Self {
        let Ground { model, top, models, balls, errors, stood } = ground;
        let mut first = vec![0u32; models + 1];
        for c in costs.clumps {
            first[c.curve as usize + 1] += 1;
        }
        for m in 0..models {
            first[m + 1] += first[m];
        }
        let mut next = first.clone();
        let mut clumps = vec![0; costs.clumps.len()];
        // A clump is counted where it starts, so for one that rides its mover's way counts.
        let (mut ways, mut boxes) = (Vec::new(), Vec::new());
        let (mut moving, mut moves) = (vec![false; models], vec![false; costs.clumps.len()]);
        for (i, c) in costs.clumps.iter().enumerate() {
            clumps[next[c.curve as usize] as usize] = ridden(c, movers).map_or(i as u32, |all| {
                let (mut some, period) = boxes_along(c, movers, &stood, paths).unwrap_or((vec![all], 0.0));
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
        let wakes = model.iter().enumerate().map(|(i, &m)| moving[usize::from(m)] || places(i)).collect();
        // A batch is a finer group of the last group of each model that it places, and is asked for by its own box. If that
        // group ever counted as farther off than one of its batches, the batch would wait for it, and all its copies with it.
        let (mut placed, mut batches, mut own_errors) = (Vec::<(u32, u32)>::new(), Vec::new(), Vec::new());
        for (i, (g, (at, error))) in (0..).zip(costs.groups.iter().zip(balls.iter().zip(&errors))).filter(|(_, (g, _))| g.clumps > 0) {
            let mut bx = crate::real::sphere_box(*at);
            for c in &costs.clumps[g.first_clump as usize..][..usize::from(g.clumps)] {
                let all = ridden(c, movers).unwrap_or_else(|| ball_box(c));
                bx = std::array::from_fn(|k| if k < 3 { bx[k].min(all[k]) } else { bx[k].max(all[k]) });
                placed.push((c.curve, batches.len() as u32));
            }
            // Rounded as in the tables, or the batch would be nearer by a hair.
            boxes.push(crate::meta::ChildRef::pack_bounds(&bx).map(|v| f32::from(v) / 32.0));
            batches.push(i);
            own_errors.push(*error);
        }
        placed.sort_unstable();
        placed.dedup();
        boxes.shrink_to_fit();
        let lists_first = (0..=models as u32).map(|m| placed.partition_point(|p| p.0 < m) as u32).collect();
        let lists = placed.into_iter().map(|p| p.1).collect();
        let mut all = Self { model, top, first, clumps, ways, boxes, batches, errors: own_errors, foot: Vec::new(), lists_first, lists, wakes };
        all.foot = (0..all.lists_first.len()).map(|m| all.foot_of(costs, m)).collect();
        all
    }

    fn foot_of(&self, costs: &Listed<'_>, model: usize) -> u8 {
        let Some(&[from, to]) = self.lists_first.get(model..model + 2).and_then(|f| f.first_chunk()) else { return u8::MAX };
        let fill = |&b: &u32| costs.groups[self.batches[b as usize] as usize].fill;
        self.lists[from as usize..to as usize].iter().map(fill).max().unwrap_or(u8::MAX)
    }

    /// For a report: groups that are parts of models, those of them that go by the nearest copy, and clumps
    /// that may move.
    pub fn told(&self, shard: &Shard<'_>) -> [usize; 3] {
        let parts = shard.tables.groups.iter().filter(|g| g.model > 0).count();
        [parts, (0..self.model.len() as u32).filter(|&g| self.model(g) > 0).count(), self.ways.len()]
    }

    /// As words, to pass on from a worker.
    pub fn to_words(&self) -> Vec<u32> {
        let many = 6 + 3 * self.ways.len() + 6 * self.boxes.len() + self.model.len() + self.first.len() + self.lists_first.len() + self.lists.len() + 2 * self.batches.len() + self.foot.len() + self.clumps.len();
        let mut out = Vec::with_capacity(many);
        out.extend([self.model.len(), self.first.len(), self.ways.len(), self.boxes.len(), self.lists.len(), self.batches.len()].map(|n| n as u32));
        out.extend(self.ways.iter().flat_map(|w| [w.first, w.parts, w.period.to_bits()]));
        out.extend(self.boxes.iter().flatten().map(|x| x.to_bits()));
        out.extend(self.model.iter().zip(&self.wakes).zip(&self.top).map(|((&m, &w), &t)| u32::from(m) | if w { WAKES } else { 0 } | if t { TOP } else { 0 }));
        out.extend_from_slice(&self.first);
        out.extend_from_slice(&self.lists_first);
        out.extend_from_slice(&self.lists);
        out.extend_from_slice(&self.batches);
        out.extend(self.errors.iter().map(|e| e.to_bits()));
        out.extend(self.foot.iter().map(|&f| u32::from(f)));
        out.extend_from_slice(&self.clumps);
        out
    }

    pub fn from_words(words: &[u32]) -> Option<Self> {
        let [groups, models, ways, boxes, lists, batches, rest @ ..] = words else { return None };
        let (ways, rest) = rest.split_at_checked(*ways as usize * 3)?;
        let ways: Vec<Way> = ways.as_chunks::<3>().0.iter().map(|&[first, parts, period]| Way { first, parts, period: f32::from_bits(period) }).collect();
        let (boxes, rest) = rest.split_at_checked(*boxes as usize * 6)?;
        let boxes: Vec<Box3> = boxes.as_chunks::<6>().0.iter().map(|b| b.map(f32::from_bits)).collect();
        let (model, rest) = rest.split_at_checked(*groups as usize)?;
        let (first, rest) = rest.split_at_checked(*models as usize)?;
        let (lists_first, rest) = rest.split_at_checked(*models as usize)?;
        let (lists, rest) = rest.split_at_checked(*lists as usize)?;
        let (batches, rest) = rest.split_at_checked(*batches as usize)?;
        let (errors, rest) = rest.split_at_checked(batches.len())?;
        let (foot, clumps) = rest.split_at_checked(*models as usize)?;
        let good = lists_first.is_sorted() && lists_first.last().is_none_or(|&n| n as usize == lists.len()) && lists.iter().all(|&b| (b as usize) < batches.len()) && batches.len() <= boxes.len();
        let good = good && first.is_sorted() && first.last().is_none_or(|&n| n as usize == clumps.len()) && model.iter().all(|&m| m & 0xFFFF == 0 || ((m & 0xFFFF) as usize) + 1 < first.len());
        let good = good && clumps.iter().all(|&c| c & MOVES == 0 || ((c & !MOVES) as usize) < ways.len());
        let good = good && ways.iter().all(|w| w.parts > 0 && w.first as usize + w.parts as usize <= boxes.len());
        let is = |flag: u32| model.iter().map(|&m| m & flag != 0).collect();
        good.then(|| Self {
            model: model.iter().map(|&m| m as u16).collect(),
            top: is(TOP),
            first: first.to_vec(),
            clumps: clumps.to_vec(),
            ways,
            boxes,
            lists_first: lists_first.to_vec(),
            lists: lists.to_vec(),
            batches: batches.to_vec(),
            errors: errors.iter().map(|&e| f32::from_bits(e)).collect(),
            foot: foot.iter().map(|&f| f as u8).collect(),
            wakes: is(WAKES),
        })
    }

    /// The model whose copies say how near a group is. 0 for the land, and for the last group of a model.
    #[inline]
    fn model(&self, group: u32) -> usize {
        let last = self.top.get(group as usize).is_some_and(|&t| t);
        self.model.get(group as usize).map_or(0, |&m| if last { 0 } else { usize::from(m) })
    }

    /// The model of which a group is the last one, if batches are known to place it.
    #[inline]
    pub(crate) fn top_of(&self, group: u32) -> usize {
        let m = self.model.get(group as usize).map_or(0, |&m| usize::from(m));
        let last = self.top.get(group as usize).is_some_and(|&t| t);
        if last && m > 0 && self.lists_first[m] < self.lists_first[m + 1] { m } else { 0 }
    }

    /// For a made-up world whose lists place no models: the groups of its batches in order, and how far off the coarser version of each is.
    pub fn of_batches(all: impl IntoIterator<Item = (u32, f32)>) -> Self {
        let (batches, errors) = all.into_iter().unzip();
        Self { batches, errors, ..Self::default() }
    }

    /// [`batch_near`] with what is known here. `reach`: metres for each metre of error, at full detail.
    fn list_from(&self, costs: &Costs, group: u32, at: V3, reach: f32) -> f32 {
        let own = if costs.stood_for(group).is_empty() { None } else { self.batches.binary_search(&group).ok().and_then(|n| self.errors.get(n)) };
        batch_near(costs, group, at, own.map_or(f32::INFINITY, |e| e * reach))
    }

    /// For a report: how far a group counts as, by its copies, or by its batches if it is the last one of its model. `reach` as above.
    pub fn away(&self, costs: &Costs, group: u32, at: V3, clock: f64, reach: f32) -> Least {
        match (self.model(group), self.top_of(group)) {
            (0, 0) => Least { near: self.list_from(costs, group, at, reach), until: batch_until(costs, group, at) },
            (0, m) => self.nearest_list(costs, m, at, &|b| self.list_from(costs, b, at, reach)),
            (m, _) => self.nearest(costs, m, at, Some(clock)),
        }
    }

    /// For the test of [`Self::away`]: the box of one batch is lost.
    pub fn lose(&mut self, list: usize) {
        if let Some(&b) = self.lists.get(list) {
            let n = self.boxes.len() - self.batches.len() + b as usize;
            self.boxes[n] = [f32::MAX; 6];
        }
    }

    /// For the last group of a model: no more than what any batch that places it says of itself, less [`FIRST_M`].
    fn nearest_list(&self, costs: &Costs, model: usize, at: V3, near: &dyn Fn(u32) -> f32) -> Least {
        let lists = &self.lists[self.lists_first[model] as usize..self.lists_first[model + 1] as usize];
        let boxes = &self.boxes[self.boxes.len() - self.batches.len()..];
        let mut least = Least { near: f32::MAX, until: f32::MAX };
        for &b in lists {
            let bx = box_dist(at, &boxes[b as usize]);
            if bx < least.near {
                least.near = least.near.min(bx.max(near(self.batches[b as usize])));
            }
            if least.until > f32::NEG_INFINITY {
                least.until = least.until.min(batch_until(costs, self.batches[b as usize], at));
            }
        }
        // Nor more than its own finer groups, which hang from it.
        let until = least.until.min(self.until(costs, model, at));
        Least { near: (least.near - FIRST_M).max(0.0), until: until - FIRST_M }
    }

    /// The model of a group, also of its last one, if it is known where its copies stand.
    #[inline]
    fn placed(&self, group: u32) -> usize {
        let m = self.model.get(group as usize).map_or(0, |&m| usize::from(m));
        if m > 0 && self.first[m] < self.first[m + 1] { m } else { 0 }
    }

    /// Does it come nearer and go by itself?
    #[inline]
    pub(crate) fn wakes(&self, group: u32) -> bool {
        self.wakes.get(group as usize).is_some_and(|&w| w)
    }

    /// Metres until the first copy of a model can be seen, or less. Minus infinity if one never ends or moves.
    fn until(&self, costs: &Costs, model: usize, at: V3) -> f32 {
        let foot = self.foot.get(model).copied().unwrap_or(u8::MAX);
        if foot == u8::MAX {
            return f32::NEG_INFINITY;
        }
        let mut least = f32::MAX;
        for &i in &self.clumps[self.first[model] as usize..self.first[model + 1] as usize] {
            match costs.clumps.get(i as usize) {
                Some(c) if i & MOVES == 0 && c.gone_at > 0.0 && c.rides == 0 => least = least.min(len(sub(c.at, at)) - c.radius - c.gone_at),
                _ => return f32::NEG_INFINITY,
            }
        }
        if least == f32::MAX { f32::NEG_INFINITY } else { least - f32::from(foot) }
    }

    /// How far a model's copies count as, now and in the next [`AHEAD_S`]. Without a clock: as near as they ever come.
    fn nearest(&self, costs: &Costs, model: usize, at: V3, clock: Option<f64>) -> Least {
        Least { near: self.copy_from(costs, model, at, clock), until: self.until(costs, model, at) }
    }

    /// Metres to the nearest copy of a model, or a little less, now and in the next [`AHEAD_S`], or without a clock at any time.
    fn copy_from(&self, costs: &Costs, model: usize, at: V3, clock: Option<f64>) -> f32 {
        let (from, to) = (self.first[model] as usize, self.first[model + 1] as usize);
        let away = |&i: &u32| {
            if i & MOVES != 0 {
                let w = &self.ways[(i & !MOVES) as usize];
                let to = |part: u32| box_dist(at, &self.boxes[(w.first + part) as usize]);
                if w.parts == 1 || w.period <= 0.0 {
                    return to(0);
                }
                let period = f64::from(w.period);
                let Some(clock) = clock else {
                    // Each box also holds the seconds after its part, so a few of them hold the whole way.
                    let apart = 1 + (AHEAD_S * f64::from(w.parts) / period).min(1.0e6) as usize;
                    return (0..w.parts).step_by(apart).map(to).fold(f32::MAX, f32::min);
                };
                let part = ((clock / period).rem_euclid(1.0) * f64::from(w.parts)) as u32;
                return to(part.min(w.parts - 1));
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
        near.map(ball_box)
    }
}

/// The last distance that was worked out for a model in a placed zone, and from where.
#[derive(Clone, Copy)]
struct Known {
    key: u64,
    at: V3,
    least: Least,
    /// `Brain::beat` then. It counts only for what moves.
    beat: u32,
}

/// Many groups ask for the same model in a frame, and the camera moves little between two frames.
pub(crate) struct Nearest {
    known: Vec<Cell<Known>>,
    /// The same for batches, by their groups. Many models ask for the same ones.
    lists: Vec<Cell<Known>>,
}

/// Room for that many. A power of two.
const KNOWN: usize = 8192;
/// How far the eye may move before a distance is worked out anew, in metres and as a share of it.
const STALE: [f32; 2] = [0.25, 0.02];
/// For batches less: a last shape has to count as nearer than all that wait for it, and it has only [`FIRST_M`] to spare.
const STALE_LISTS: [f32; 2] = [0.25, 0.005];

impl Nearest {
    pub fn new() -> Self {
        let none = vec![Cell::new(Known { key: u64::MAX, at: [0.0; 3], least: Least::BOX, beat: 0 }); KNOWN];
        Self { lists: none.clone(), known: none }
    }

    /// The distances may no longer hold.
    pub fn forget(&self) {
        self.known.iter().chain(&self.lists).for_each(|k| k.set(Known { key: u64::MAX, ..k.get() }));
    }

    pub fn bytes(&self) -> usize {
        size_of_val(&self.known[..]) + size_of_val(&self.lists[..])
    }
}

impl Brain {
    /// How far a group counts as from `at`, in metres of its zone, when it is asked whether it is wanted.
    /// `ahead`: for the count of where the camera will be, which has its own memory.
    #[inline]
    pub(crate) fn nearest(&self, at: V3, cell: u32, group: u32, ahead: bool) -> Least {
        let content = self.places[cell as usize].content as usize;
        let stands = &self.stands[content];
        let (part, top) = (stands.model(group), stands.top_of(group));
        if part.max(top) == 0 {
            return Least { near: self.list_near(content, cell, group, at), until: batch_until(&self.costs[content], group, at) };
        }
        self.recall(at, cell, [part.max(top) as u32, u32::from(top > 0)], stands.wakes(group), ahead)
    }

    /// [`batch_near`], remembered for the next one who asks. What isn't a batch counts by its box.
    fn list_near(&self, content: usize, cell: u32, group: u32, at: V3) -> f32 {
        if self.costs[content].groups.get(group as usize).is_none_or(|g| g.clumps == 0) {
            return 0.0;
        }
        let key = u64::from(cell) << 32 | u64::from(group);
        let place = &self.nearest.lists[(key.wrapping_mul(0x9E37_79B9_7F4A_7C15) >> 51) as usize % KNOWN];
        let k = place.get();
        if k.key == key {
            let moved = len(sub(at, k.at));
            if moved <= STALE_LISTS[0].max(k.least.near * STALE_LISTS[1]) {
                return (k.least.near - moved).max(0.0);
            }
        }
        let near = self.stands[content].list_from(&self.costs[content], group, at, self.reach);
        place.set(Known { key, at, least: Least { near, ..Least::BOX }, beat: 0 });
        near
    }

    /// Something is drawn at least so many metres from the eye. The last group of a model too is drawn only where its own copies
    /// stand, whichever batches wait for it.
    pub(crate) fn shown_at(&self, n: &crate::brain::Node) -> f32 {
        let (at, stands) = (self.local(n.cell), &self.stands[self.places[n.cell as usize].content as usize]);
        let model = stands.placed(n.group);
        let copy = if model == 0 { 0.0 } else { self.recall(at, n.cell, [model as u32, 0], stands.wakes(n.group), false).near };
        box_dist(at, &n.bx).max(copy)
    }

    #[inline]
    fn recall(&self, at: V3, cell: u32, [model, top]: [u32; 2], wakes: bool, ahead: bool) -> Least {
        let content = self.places[cell as usize].content as usize;
        let key = u64::from(cell) << 18 | u64::from(top) << 17 | u64::from(model) << 1 | u64::from(ahead);
        let place = &self.nearest.known[(key.wrapping_mul(0x9E37_79B9_7F4A_7C15) >> 51) as usize % KNOWN];
        let k = place.get();
        let beat = if top == 0 && wakes { self.beat } else { 0 };
        if k.key == key && k.beat == beat {
            let moved = len(sub(at, k.at));
            if moved <= STALE[0].max(k.least.near.max(k.least.until) * STALE[1]) {
                return Least { near: (k.least.near - moved).max(0.0), until: k.least.until - moved };
            }
        }
        let (stands, costs, model) = (&self.stands[content], &self.costs[content], model as usize);
        let least = if top > 0 && self.cfg.copies_stay {
            // It is wanted from as far off as the batches that hang from it, but only once one of its own copies can be seen: they do
            // without it until then, see hangs.rs.
            let list = stands.nearest_list(costs, model, at, &|b| self.list_near(content, cell, b, at));
            Least { near: list.near, until: stands.until(costs, model, at) - FIRST_M }
        } else if top > 0 { stands.nearest_list(costs, model, at, &|b| self.list_near(content, cell, b, at)) } else { stands.nearest(costs, model, at, (!self.cfg.whole_round).then_some(self.clock)) };
        place.set(Known { key, at, least, beat });
        least
    }

    /// The copies of the model whose last shape this group is: how near the nearest is, and how far until one can be seen.
    pub(crate) fn of_last_shape(&self, cell: u32, group: u32) -> Option<Least> {
        let stands = &self.stands[self.places[cell as usize].content as usize];
        let m = stands.top_of(group);
        (m > 0).then(|| self.recall(self.local(cell), cell, [m as u32, 0], stands.wakes(group), false))
    }

    /// How many metres the largest copy of the model that this group belongs to is across, if anybody knows.
    pub(crate) fn across(&self, content: usize, group: u32) -> Option<f32> {
        let stands = &self.stands[content];
        let m = stands.placed(group);
        let first = stands.clumps.get(*stands.first.get(m)? as usize).filter(|_| m > 0)?;
        let curve = self.costs[content].clumps.get((first & !MOVES) as usize)?.curve;
        self.model_across[content].get(curve as usize).copied().filter(|a| *a > 0.0)
    }

    /// Does the model of this group have a few copies, up to so many, or is one carried about? The cook knows where a thing stands only if it
    /// stands once and still. A clump that is carried counts as one. No for the land, and where nobody knows.
    pub(crate) fn stands_about(&self, content: usize, group: u32, most: f32) -> bool {
        let (stands, clumps) = (&self.stands[content], &self.costs[content].clumps);
        let m = stands.placed(group);
        let all = &stands.clumps[if m == 0 { 0..0 } else { stands.first[m] as usize..stands.first[m + 1] as usize }];
        let count: f32 = all.iter().map(|&i| if i & MOVES != 0 { 1.0 } else { clumps.get(i as usize).map_or(0.0, |c| c.count) }).sum();
        count <= most && (count > 1.0 || all.iter().any(|&i| i & MOVES != 0))
    }

    /// The clumps of a model's copies, seen from the camera, for each of its groups. None for the land, and if one of them moves.
    pub(crate) fn balls_of(&self, cell: u32, group: u32) -> Option<impl Iterator<Item = (V3, f32)> + '_> {
        let content = self.places[cell as usize].content as usize;
        let (stands, costs, at) = (&self.stands[content], &self.costs[content], self.local(cell));
        let m = if self.cfg.copies_stay { stands.placed(group) } else { 0 };
        let all = &stands.clumps[if m == 0 { 0..0 } else { stands.first[m] as usize..stands.first[m + 1] as usize }];
        let stand = !all.is_empty() && all.iter().all(|&i| i & MOVES == 0 && costs.clumps.get(i as usize).is_some_and(|c| c.rides == 0));
        stand.then(|| all.iter().map(move |&i| costs.clumps[i as usize]).map(move |c| (sub(c.at, at), c.radius)))
    }

    /// Is something in the view, or a little outside it? The box round all copies of a model is as large as their town and always is, so
    /// for them it takes one of the clumps in which they stand.
    pub(crate) fn copies_around(&self, cell: u32, group: u32, bx: &Box3) -> bool {
        self.around_view(cell, bx) && self.balls_of(cell, group).is_none_or(|mut all| all.any(|(c, radius)| self.ball_around(c, radius)))
    }

    /// Does a group stand against the sky, or one of the copies of its model that are about as near as the nearest?
    pub(crate) fn has_sky_behind(&self, at: V3, cell: u32, group: u32, bx: &Box3) -> bool {
        let content = self.places[cell as usize].content as usize;
        let stands = &self.stands[content];
        match stands.model(group) {
            0 => self.skyline.is_behind(at, bx),
            model => {
                let metres = self.nearest(at, cell, group, false).near * 1.2 + 1.0;
                stands.within(&self.costs[content], model, at, metres).any(|b| self.skyline.is_behind(at, &b))
            }
        }
    }

    /// What moves by itself comes nearer though the camera stands still, and then no travelled metre wakes it. So
    /// once a second, or when the clock is put to another time, it is all looked at again. With `Config::whole_round`
    /// nothing hangs on the clock.
    pub(crate) fn go_with_the_clock(&mut self, clock: f64) {
        if self.cfg.whole_round {
            return;
        }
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

    /// From now on what moves goes by [`Config::whole_round`](crate::Config::whole_round), or not.
    pub fn goes_round(&mut self, whole: bool) {
        if std::mem::replace(&mut self.cfg.whole_round, whole) != whole {
            self.nearest.forget();
            self.wake(true, true);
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
        // Group 2 is the last one of model 1, and two batches place that: two copies, and one.
        let boxes = vec![[10.0, -5.0, -5.0, 200.0, 5.0, 5.0], [-3.0, -3.0, -3.0, 102.0, 3.0, 3.0], [-52.0, -2.0, -2.0, -48.0, 2.0, 2.0]];
        let stands = Stands { model: vec![0, 1, 1, 2], top: vec![false, false, true, false], first: vec![0, 0, 3, 4], clumps: vec![0, 1, 2, MOVES], ways: vec![Way { first: 0, parts: 1, period: 0.0 }], boxes, batches: vec![7, 8], errors: vec![1.0; 2], foot: vec![255, 5, 255, 255], lists_first: vec![0, 0, 2, 2], lists: vec![0, 1], wakes: vec![false; 4] };
        (stands, costs)
    }

    #[test]
    fn the_nearest_copy_counts_and_a_mover_all_along_its_way() {
        let (s, costs) = wood();
        let near = |costs: &Costs, model, x| s.nearest(costs, model, [x, 0.0, 0.0], Some(0.0));
        assert_eq!(near(&costs, 1, 60.0), Least { near: 38.0, ..Least::BOX });
        assert_eq!(near(&costs, 1, 101.0), Least::BOX);
        assert_eq!(near(&costs, 2, 150.0), Least::BOX, "it may be there by now");
        assert_eq!(near(&costs, 2, 0.0).near, 10.0);
        assert_eq!(near(&Costs::default(), 1, 60.0), Least::BOX, "without the clumps nobody knows");
    }

    /// A batch whose copies stand all over a town is no nearer than the nearest of them, and neither are the last shapes it needs.
    #[test]
    fn whoever_stands_between_the_copies_of_a_batch_has_none_of_them_at_their_feet() {
        let (s, mut costs) = wood();
        costs.groups = vec![Default::default(); 9];
        costs.groups[7] = crate::costs::GroupCost { first_clump: 0, clumps: 2, ..Default::default() };
        let near = |costs: &Costs, x: f32| {
            let at = [x, 0.0, 0.0];
            (box_dist(at, &s.boxes[1]).max(batch_near(costs, 7, at, f32::INFINITY)), s.nearest_list(costs, 1, at, &|b| batch_near(costs, b, at, f32::INFINITY)).near)
        };
        assert_eq!((near(&costs, 50.0), near(&costs, 1.0).0), ((48.0, 48.0 - FIRST_M), 0.0));
        assert_eq!(batch_near(&costs, 8, [50.0, 0.0, 0.0], f32::INFINITY), 0.0, "of this one nobody said where its copies are");
        // Copies at 0 with a stand-in that starts at 95 m, in a list that is wanted up to 60 m or up to 200.
        let mut held = costs.clone();
        held.full = vec![Full { group: 7, radius: 2.0, starts: 95.0, ..Full::default() }];
        let from = |x: f32, own: f32| batch_near(&held, 7, [-x, 0.0, 0.0], own);
        assert!(from(96.0, 60.0) < BAND * 60.0 && from(98.0, 60.0) > BAND * 60.0, "a list with a stand-in is wholly there as far as that starts");
        assert_eq!((from(96.0, 200.0), batch_near(&costs, 7, [-96.0, 0.0, 0.0], 60.0)), (94.0, 94.0), "no nearer if it reaches that far, or has none");
        costs.clumps[1].rides = 1;
        assert_eq!(near(&costs, 50.0), (0.0, 0.0), "what rides may be anywhere in the box");
    }

    #[test]
    fn the_last_group_of_a_model_counts_by_the_batches_that_wait_for_it() {
        let (s, costs) = wood();
        assert_eq!((s.model(1), s.top_of(1), s.model(2), s.top_of(2)), (1, 0, 0, 1));
        // Between its two batches, inside the box round all copies.
        assert_eq!((s.nearest_list(&costs, 1, [-25.0, 0.0, 0.0], &|b| batch_near(&costs, b, [-25.0, 0.0, 0.0], f32::INFINITY)).near, s.nearest_list(&costs, 1, [0.0, 40.0, 0.0], &|b| batch_near(&costs, b, [0.0, 40.0, 0.0], f32::INFINITY)).near), (22.0 - FIRST_M, 37.0 - FIRST_M));
        for x in -90..150 {
            let at = [x as f32, 1.0, 0.0];
            assert!(s.nearest_list(&costs, 1, at, &|b| batch_near(&costs, b, at, f32::INFINITY)).near <= s.nearest(&costs, 1, at, Some(0.0)).near, "a finer group hangs from it, at {x} m");
        }
        // The first batch says where its copies stand, at 0 and 100 m, and both are gone at 30.
        let ends = |c: &Clump| Clump { gone_at: 30.0, ..*c };
        let mut told = Costs { clumps: costs.clumps.iter().map(ends).collect(), groups: vec![Default::default(); 9], ..Costs::default() };
        told.groups[7] = crate::costs::GroupCost { first_clump: 0, clumps: 2, fill: 5, ..Default::default() };
        let middle = [50.0, 0.0, 0.0];
        assert_eq!(s.nearest_list(&costs, 1, middle, &|b| batch_near(&costs, b, middle, f32::INFINITY)), Least::BOX, "in its box");
        // The second batch has a copy at -50, and what it says comes last.
        told.groups[8] = crate::costs::GroupCost { first_clump: 2, clumps: 1, fill: 5, ..Default::default() };
        assert_eq!((batch_until(&told, 7, middle), batch_until(&told, 8, middle)), (48.0 - 5.0 - 30.0, 98.0 - 5.0 - 30.0));
        assert_eq!((s.until(&told, 1, middle), s.nearest_list(&told, 1, middle, &|b| batch_near(&told, b, middle, f32::INFINITY)).until), (13.0, 13.0 - FIRST_M));
        for x in -90..150 {
            let at = [x as f32, 1.0, 0.0];
            let (top, finer, list) = (s.nearest_list(&told, 1, at, &|b| batch_near(&told, b, at, f32::INFINITY)), s.nearest(&told, 1, at, Some(0.0)), Least { near: batch_near(&told, 7, at, f32::INFINITY), until: batch_until(&told, 7, at) });
            for reach in [5.0, 15.0, 30.0, 400.0] {
                let last = top.from(0.0, reach);
                assert!(last <= list.from(box_dist(at, &s.boxes[1]), reach) && last <= finer.from(0.0, reach), "both wait for it, at {x} m");
                // At any detail it is there exactly if its box and one of its clumps are in reach, and a copy may stand there.
                let stands = told.clumps[..2].iter().any(|c| len(sub(c.at, at)) - c.radius - 5.0 < 30.0);
                let near = told.clumps[..2].iter().map(|c| len(sub(c.at, at)) - c.radius).fold(f32::MAX, f32::min);
                assert_eq!(list.from(box_dist(at, &s.boxes[1]), reach) < reach, box_dist(at, &s.boxes[1]).max(near) < reach && stands, "{x} m, reach {reach}");
            }
        }
        told.groups[7].fill = 255;
        assert_eq!(batch_until(&told, 7, middle), f32::NEG_INFINITY, "a foot lies too far off to say");
        told.groups[7].fill = 5;
        told.clumps[1].gone_at = 0.0;
        assert_eq!((batch_until(&told, 7, middle), s.until(&told, 1, middle)), (f32::NEG_INFINITY, f32::NEG_INFINITY), "one of them never ends");
        let unknown = Stands { lists_first: vec![0; 4], lists: vec![], ..s };
        assert_eq!((unknown.top_of(2), unknown.model(2)), (0, 0), "by its box, if nobody knows its batches");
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
            let s = Stands { model: vec![0, 1], first: vec![0, 0, 1], clumps: vec![MOVES], ways: vec![Way { first: 0, parts: 50, period: 100.0 }], boxes, wakes: vec![false, true], ..Stands::default() };
            for eye in [[100.0, 0.0, 0.0], [-90.0, 5.0, 20.0], [0.0, 0.0, -300.0]] {
                let (mut near, mut far) = (f32::MAX, 0.0f32);
                for k in 0..1000 {
                    let now = 5.0e8 + f64::from(k) * 0.1;
                    let says = s.nearest(&costs, 1, eye, Some(now)).near;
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

    /// A whale's shapes were swapped every few seconds before somebody who only stood there, by where it was just then.
    #[test]
    fn with_the_whole_round_nothing_changes_before_who_stands_still() {
        let (movers, paths) = round();
        let stood = [paths(0, 0.0).unwrap(); 2];
        let c = Clump { at: carry(&stood[0], [4.0, 1.0, 0.0]), radius: 2.0, rides: 1, ..Clump::default() };
        let (boxes, period) = boxes_along(&c, &movers, &stood, &paths).expect("it goes by the clock");
        let ways = vec![Way { first: 0, parts: boxes.len() as u32, period: period as f32 }];
        let s = Stands { model: vec![0, 1], first: vec![0, 0, 1], clumps: vec![MOVES], ways, boxes, wakes: vec![false, true], ..Stands::default() };
        let world = crate::sim::model::World::nine_kinds(1, 1, true, 650);
        for whole_round in [true, false] {
            let mut b = Brain::new(crate::Config { whole_round, ..crate::Config::laptop() }, &world).unwrap();
            let content = b.places[0].content;
            b.costs[content as usize].clumps = vec![c];
            b.set_stands(content, s.clone());
            // From the middle it is about as far off all the time.
            for (eye, ever) in [([100.0, 0.0, 0.0], 0.0), ([-90.0, 5.0, 20.0], 0.0), ([0.0, 0.0, -300.0], 194.0)] {
                let (mut near, mut far, mut really) = (f32::MAX, 0.0f32, f32::MAX);
                for k in 0..1000 {
                    let now = 5.0e8 + f64::from(k) * 0.1;
                    b.go_with_the_clock(now);
                    let says = b.recall(eye, 0, [1, 0], true, false).near;
                    (near, far) = (near.min(says), far.max(says));
                    really = really.min((len(sub(carry(&paths(0, now).unwrap(), [4.0, 1.0, 0.0]), eye)) - c.radius).max(0.0));
                }
                assert!(near <= really + 1.0e-3 && near >= ever - 45.0, "{near} m, and it comes to {really}");
                assert_eq!(near == far, whole_round, "{near} to {far} m while somebody stands still");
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
        assert!(s.nearest(&costs, 2, [40.0, 0.0, 0.0], Some(0.0)).near <= 4.0);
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
                    (0..s.model.len() as u32).map(|g| s.model(g)).filter(|&m| m > 0).for_each(|m| _ = [Some(5.0), None].map(|clock| s.nearest(&wood().1, m, [1.0; 3], clock)));
                    (0..s.model.len() as u32).map(|g| s.top_of(g)).filter(|&m| m > 0).for_each(|m| _ = s.nearest_list(&wood().1, m, [1.0; 3], &|_| 0.0));
                }
            }
        }
    }
}
