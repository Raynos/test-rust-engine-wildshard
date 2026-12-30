//! Land that something stands on. Copies that end with distance, and the last shapes of models, are there whatever the detail. But they
//! hang from steps of land, and by its own error the land asks for those only as far as detail lets it: at a quarter of the
//! detail whole houses 260 m off were asked for by nobody.
//!
//! So with `Config::copies_stay` a round goes through all that has to stand and has no node yet, or waits for coarser land. The steps of land
//! on the way there keep their whole distance from then on, like what stands on them.

use crate::brain::{Brain, COPIES, EASING, FIXED, MAX_PARENTS_BITS, NO_CAP, ON, STAYS, Sabotage, USED, key};
use crate::meta::{self, ChildRef};
use crate::pos::{Box3, V3, len, sub};
use std::collections::{HashMap, HashSet};

/// So many batches are looked at in a picture, and for so many places the way is looked for, all in one zone.
const A_FRAME: u32 = 2_000;
const WAYS: usize = 32;
/// And so many loaded groups are gone through for them at most. What is left waits for the next picture: a turn must not stand still for it.
const A_WALK: usize = 1_000;
/// A step of land may reach a little past the coarser one that it hangs from: by this share of its size the way down looks further.
const PAST: f32 = 0.1;
/// Nanoseconds for a batch that is looked at, for a loaded group and for each finer one that it lists.
const BATCH_NS: u32 = 30;
const GROUP_NS: u32 = 80;
const KID_NS: u32 = 40;
/// So many of a batch's copies are asked for the land under them, at most.
const PLACES: usize = 16;
/// So many steps down from the zone's top the land stays at most for things that hang from land beside them.
const DEEPEST: u8 = 4;
/// What stands so much beyond the edge of the view, in shares of its own size, is looked for as well: the next little turn shows it.
const EDGE: f32 = 1.75;
/// So deep the way up from a batch goes at most: over shapes and the batches that place those.
const DEEP: u32 = 6;
/// Each step of land keeps a little less than the one above it, and the last has to reach far enough.
const SPARE: f32 = 1.25;

#[derive(Default)]
pub(crate) struct Carried {
    /// Up to how many metres each step of land stays.
    land: HashMap<u64, f32>,
    /// By content: the batches of which copies have to stand, how many groups were known then, and from how far off the middle
    /// of the zone the last copy can be seen.
    stay: Vec<(Vec<u32>, [usize; 2], f32)>,
    /// Where the round is.
    cell: u32,
    at: usize,
    /// What was found last, and the same sorted, so that nobody has to go through all of it.
    found: Vec<Wish>,
    sorted: Sorted,
    /// The zone it lies in, and the loaded groups that are still to be gone through there.
    walk: Option<u32>,
    open: Vec<(u32, u8)>,
    seen: HashSet<u32>,
    /// By place: so many steps down all its land stays, because something there hangs from land that doesn't lie under it.
    deep: HashMap<u32, u8>,
    /// This walk has asked for something.
    fresh: bool,
    /// What this took in the last picture, in nanoseconds of a laptop's fast core. Whoever doesn't say so makes the streamer think that
    /// the computer is slow, and then everything else gets less time.
    pub ns: u32,
}

/// Wishes by where they are from west to east, and by group. Each with how far that has to stay.
#[derive(Default)]
struct Sorted {
    places: Vec<[f32; 3]>,
    groups: Vec<(u32, f32)>,
    /// How far what nobody has a group for yet has to stay, and so many steps down the land stays as far, wherever it lies.
    lost: f32,
    deep: u8,
}

/// Something stands here up to so many metres, or this group is missing there itself.
struct Wish {
    at: V3,
    far: f32,
    group: Option<u32>,
}

impl Sorted {
    fn fill(&mut self, found: &[Wish]) {
        self.places.clear();
        self.groups.clear();
        self.places.extend(found.iter().map(|w| [w.at[0], w.at[2], w.far * SPARE]));
        self.groups.extend(found.iter().filter_map(|w| Some((w.group?, w.far * SPARE))));
        self.lost = found.iter().filter(|w| w.group.is_none()).map(|w| w.far * SPARE).fold(0.0, f32::max);
        self.places.sort_unstable_by(|a, b| a[0].total_cmp(&b[0]));
        self.groups.sort_unstable_by_key(|g| g.0);
    }

    /// How far this land has to stay, or 0. Seen from above: a roof lies over the box of the ground that its house stands on.
    fn far(&self, group: u32, b: &Box3) -> f32 {
        let from = self.groups.partition_point(|g| g.0 < group);
        let own = self.groups[from..].iter().take_while(|g| g.0 == group).map(|g| g.1);
        let from = self.places.partition_point(|w| w[0] < b[0]);
        let on = self.places[from..].iter().take_while(|w| w[0] <= b[3]).filter(|w| (b[2]..=b[5]).contains(&w[1])).map(|w| w[2]);
        own.chain(on).fold(0.0, f32::max)
    }
}

impl Brain {
    /// Up to how many metres something stands on this step of land that is there whatever the detail.
    #[inline]
    pub(crate) fn carries(&self, cell: u32, group: u32) -> Option<f32> {
        if self.carried.land.is_empty() { None } else { self.carried.land.get(&key(cell, group)).copied() }
    }

    fn know_what_stays(&mut self, content: usize) {
        self.carried.stay.resize_with(self.staying.len(), Default::default);
        let (staying, costs) = (&self.staying[content], &self.costs[content]);
        // Its copies may come later than the distances they stay to, and go and come again with its tables.
        let known = [staying.len(), costs.groups.len()];
        if self.carried.stay[content].1 == known {
            return;
        }
        let list: Vec<u32> = (0..).zip(staying.iter().zip(&costs.groups)).filter(|(_, (s, g))| **s > 0.0 && g.clumps > 0).map(|(i, _)| i).collect();
        let far = costs.clumps.iter().filter(|c| c.gone_at > 0.0).map(|c| c.gone_at + c.radius + c.at[0].hypot(c.at[2])).fold(0.0, f32::max);
        self.carried.stay[content] = (list, known, far);
    }

    /// Elsewhere other land carries what stays. What did so before goes by its error again: in December 2026 whoever jumped within the largest
    /// city kept 7,000 pages of land for walls that were behind them by then, and all distances stood at an eighth for good.
    fn nothing_carried(&mut self) {
        for id in 0..self.nodes.len() {
            let n = &self.nodes[id];
            if !n.is(USED) || n.is(COPIES | FIXED) || n.cap != STAYS {
                continue;
            }
            let Some(&p) = n.parents().first() else { continue };
            let up = &self.nodes[(p >> MAX_PARENTS_BITS) as usize];
            let Some(a) = self.pages.assets.get(up.asset as usize).filter(|a| a.has_record) else { continue };
            let (mut at, bit, mut kid) = (a.kids, (p & ((1 << MAX_PARENTS_BITS) - 1)) as usize, None);
            for i in 0..=bit.min(usize::from(a.kids_n).saturating_sub(1)) {
                kid = Some(self.kid_lists.step(&mut at, i));
            }
            if let Some(k) = kid.filter(|k| k.group == n.group) {
                let (reach, cap) = self.reach_of(n.cell, &k, up.reach, up.cap);
                (self.nodes[id].reach, self.nodes[id].cap) = (reach, cap);
                self.want_due.push(id as u32);
                self.cut_due.push(id as u32);
            }
        }
    }

    pub(crate) fn look_for_land(&mut self) {
        self.carried.ns = 0;
        if !self.cfg.copies_stay || self.cfg.sabotage == Sabotage::LandGoes {
            return;
        }
        if self.jump {
            self.carried.land.clear();
            self.nothing_carried();
            self.carried.deep.clear();
            self.carried.walk = None;
        }
        if self.carried.walk.is_some() {
            self.carry_land();
            return;
        }
        let (mut work, mut found, mut zones, mut on) = (0, std::mem::take(&mut self.carried.found), 0, 0);
        while work < A_FRAME && zones <= self.places.len() {
            work += 1;
            let cell = self.carried.cell;
            let Some(content) = self.places.get(cell as usize).map(|p| p.content as usize) else {
                (self.carried.cell, self.carried.at, zones) = (0, 0, zones + 1);
                continue;
            };
            let at = self.local(cell);
            if self.carried.at == 0 {
                self.know_what_stays(content);
            }
            let (list, _, far) = &self.carried.stay[content];
            // A zone that isn't open shows its far shape, with all that stands on it.
            let open = || self.by_key.get(key(cell, self.zones[content].top.group)).is_some_and(|id| self.nodes[id as usize].is(ON));
            let beyond = self.carried.at == 0 && (at[0].hypot(at[2]) > *far || !open());
            let Some(&group) = list.get(self.carried.at).filter(|_| !beyond) else {
                (self.carried.cell, self.carried.at, zones) = (cell + 1, 0, zones + 1);
                if found.is_empty() { continue } else { break }
            };
            self.carried.at += 1;
            let node = self.by_key.get(key(cell, group));
            if node.is_some_and(|id| self.nodes[id as usize].is(ON)) {
                continue;
            }
            let costs = &self.costs[content];
            // Its tables may have left since the round came to this zone.
            let Some(g) = costs.groups.get(group as usize) else { continue };
            let clumps = costs.clumps.iter().skip(g.first_clump as usize).take(usize::from(g.clumps));
            let stands = clumps.filter(|c| c.gone_at > 0.0 && c.rides == 0).find(|c| {
                let to = sub(c.at, at);
                len(to) - c.radius < c.gone_at && self.sizes.in_view(to, c.radius * EDGE)
            });
            let Some(c) = stands else { continue };
            let far = c.gone_at + c.radius;
            on = cell;
            match node {
                Some(id) => self.land_missing(id, far, DEEP, &mut found),
                // Nobody knows what it hangs from until that is there. It lies under one of its copies, and not always under the nearest.
                None => {
                    let all = costs.clumps.iter().skip(g.first_clump as usize).take(usize::from(g.clumps));
                    found.extend(all.filter(|c| c.rides == 0).take(PLACES).map(|c| Wish { at: c.at, far, group: None }));
                }
            }
            if found.len() >= WAYS {
                break;
            }
        }
        self.carried.ns += work * BATCH_NS;
        // All of them lie in one zone: the round stops at its end if it has found any.
        if !found.is_empty() {
            let cell = on;
            self.carried.sorted.fill(&found);
            let content = self.places[cell as usize].content as usize;
            let top = self.by_key.get(key(cell, self.zones[content].top.group));
            self.carried.sorted.deep = self.carried.deep.get(&cell).copied().unwrap_or(0);
            self.carried.fresh = false;
            self.carried.walk = Some(cell);
            self.carried.open.clear();
            self.carried.seen.clear();
            self.carried.open.extend(top.map(|id| (id, 0)));
            self.carry_land();
        }
        found.clear();
        self.carried.found = found;
    }

    /// The coarser groups that this one waits for and that nobody has asked for, all the way up: a batch may have all it hangs from, and
    /// that waits itself.
    fn land_missing(&self, id: u32, far: f32, deep: u32, out: &mut Vec<Wish>) {
        let n = &self.nodes[id as usize];
        let Some(a) = self.pages.assets.get(n.asset as usize).filter(|a| a.has_record && deep > 0) else { return };
        // It may be loaded and still wait, because its own error lets it show only from nearer by.
        if !n.is(COPIES | FIXED) && n.cap >= NO_CAP && n.cap != STAYS {
            out.push(Wish { at: std::array::from_fn(|i| (n.bx[i] + n.bx[i + 3]) * 0.5), far, group: Some(n.group) });
        }
        let mut at = a.ups;
        for i in 0..usize::from(a.ups_n) {
            let k: ChildRef = self.kid_lists.step(&mut at, i);
            match self.by_key.get(key(n.cell, k.group)) {
                // Half blended in for good is as bad as not there: nothing that hangs from it may come before it stands all by itself.
                Some(up) if !self.nodes[up as usize].is(ON) || self.nodes[up as usize].w < 1.0 && !self.nodes[up as usize].is(EASING) => {
                    self.land_missing(up, far, deep - 1, out)
                }
                Some(_) => {}
                None if self.does_without(n.cell, &k) => {}
                None => {
                    let b = k.bounds();
                    out.push(Wish { at: std::array::from_fn(|i| (b[i] + b[i + 3]) * 0.5), far, group: Some(k.group) });
                }
            }
        }
    }

    /// All steps of land there stay so far, down to the first that isn't loaded. The next round goes on from it.
    fn carry_land(&mut self) {
        let Some(cell) = self.carried.walk else { return };
        let (sorted, mut open) = (std::mem::take(&mut self.carried.sorted), std::mem::take(&mut self.carried.open));
        for _ in 0..A_WALK {
            let Some(at) = open.pop() else { break };
            self.carry_on(at, cell, &sorted, &mut open);
        }
        // Everything under it is there and nothing is on its way, but still nobody has a group for it: it hangs from land beside it.
        if open.is_empty() && sorted.lost > 0.0 && !self.carried.fresh && self.still_waits() <= 0.0 && self.unheard() < 64 {
            let deep = self.carried.deep.entry(cell).or_insert(0);
            *deep = (*deep + 1).min(DEEPEST);
        }
        self.carried.walk = (!open.is_empty()).then_some(cell);
        (self.carried.sorted, self.carried.open) = (sorted, open);
    }

    /// One loaded group: does it, or land that is finer than it, bear any of that? Then the way goes on down there.
    fn carry_on(&mut self, (id, steps): (u32, u8), cell: u32, sorted: &Sorted, open: &mut Vec<(u32, u8)>) {
        let n = &self.nodes[id as usize];
        if n.cell != cell || !n.is(USED) || n.is(COPIES) || n.asset as usize >= self.pages.assets.len() {
            return;
        }
        // What is always there, and what has a distance of its own, only shows the way.
        let own = !n.is(FIXED) && n.cap >= NO_CAP;
        let a = &self.pages.assets[n.asset as usize];
        let (group, bx, mut kid, count) = (n.group, n.bx, a.kids, if a.has_record { usize::from(a.kids_n) } else { 0 });
        let mut far = sorted.far(group, &bx);
        let mut fresh = false;
        self.carried.ns += GROUP_NS + count as u32 * KID_NS;
        for bit in 0..count {
            let k: ChildRef = self.kid_lists.step(&mut kid, bit);
            if k.tier & (meta::MODEL | meta::COPIES) != 0 {
                continue;
            }
            let b = k.bounds();
            let beside = if steps < sorted.deep { sorted.lost } else { 0.0 };
            let to = sorted.far(k.group, &b).max(beside);
            if own {
                fresh |= self.carried.stays_to(key(cell, k.group), to);
                far = far.max(to);
            }
            if (to > 0.0 || sorted.far(k.group, &wider(&b)) > 0.0)
                && let Some(next) = self.by_key.get(key(cell, k.group))
                && self.carried.seen.insert(next)
            {
                open.push((next, steps + 1));
            }
        }
        if !own {
            return;
        }
        fresh |= self.carried.stays_to(key(cell, group), far);
        if fresh || far > 0.0 && self.nodes[id as usize].cap != STAYS {
            self.carried.fresh = true;
            let least = far / self.whole(1.0);
            let n = &mut self.nodes[id as usize];
            (n.cap, n.reach) = (STAYS, n.reach.max(least));
            self.want_due.push(id);
            self.cut_due.push(id);
        }
    }
}

/// The same box, a little larger to its sides.
fn wider(b: &Box3) -> Box3 {
    let past = [(b[3] - b[0]) * PAST, (b[5] - b[2]) * PAST];
    [b[0] - past[0], b[1], b[2] - past[1], b[3] + past[0], b[4], b[5] + past[1]]
}

impl Carried {
    /// True if that is further than before.
    fn stays_to(&mut self, land: u64, far: f32) -> bool {
        if far <= 0.0 {
            return false;
        }
        let was = self.land.entry(land).or_insert(0.0);
        let further = far > *was;
        *was = was.max(far);
        further
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn land_is_found_from_above_and_by_its_number() {
        let wish = |x: f32, z: f32, far: f32, group| Wish { at: [x, 90.0, z], far, group };
        let mut sorted = Sorted::default();
        sorted.fill(&[wish(50.0, 5.0, 80.0, None), wish(5.0, 5.0, 100.0, None), wish(5.0, 50.0, 400.0, Some(7)), wish(6.0, 6.0, 40.0, None)]);
        let ground = [0.0, 0.0, 0.0, 10.0, 1.0, 10.0];
        assert_eq!(sorted.far(3, &ground), 100.0 * SPARE, "a roof 90 m over its ground stands on it");
        assert_eq!(sorted.far(7, &ground), 400.0 * SPARE, "it is asked for by its number");
        assert_eq!(sorted.far(3, &[20.0, 0.0, 0.0, 30.0, 1.0, 90.0]), 0.0);
        assert_eq!(sorted.far(3, &[50.0, 0.0, 5.0, 50.0, 1.0, 5.0]), 80.0 * SPARE, "right on the edge");
    }
}
