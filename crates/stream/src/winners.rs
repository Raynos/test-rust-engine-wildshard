//! What the graphics card saw. Fine detail is worth loading only where it shows: under clusters that
//! won a pixel. Everything else stays at the ladder, coarse shapes in all directions that are at most
//! [`LADDER_PX`] pixels wrong, so that a turn or a corner shows something at once.
//!
//! The card names a few thousand pixels of every picture, a frame or two late: [`Brain::won`]. That
//! marks a bit in the coarser group for each finer one that is worth having. A group counts as seen
//! while a coarser one has its bit. Bits last between one epoch and two, and epochs are long while the
//! pool has room.
//!
//! All of this is off unless `Config::winners` is set.

use crate::brain::{Brain, FIXED, MAX_PARENTS_BITS as BITS, Node, ON, Sabotage, Soft, UNSEEN, USED};
use crate::load::LADDER_PX;
use crate::meta::ChildRef;
use crate::pos::{Box3, V3, len};
use crate::wheel::NONE;

/// Seconds that an epoch lasts, with a full pool and with an empty one.
const EPOCH_S: [f32; 2] = [0.5, 5.0];
/// How full the pool is then.
const FULL: [f32; 2] = [0.9, 0.6];
/// So many frames after a group came on, the card must have named it if it is seen.
const ANSWERED: u32 = 8;

pub(crate) struct Winners {
    pub on: bool,
    pub epoch: u32,
    from: f64,
    /// The next node to look at again. All get their turn in every epoch.
    at: usize,
    /// By draw entry: its node, and the first frame that drew it.
    pub node_of: Vec<u32>,
    pub given: Vec<u32>,
}

impl Winners {
    pub fn new(on: bool, entries: usize) -> Self {
        Self { on, epoch: 2, from: 0.0, at: 0, node_of: vec![NONE; entries], given: vec![0; entries] }
    }
    pub(crate) fn fresh(&self, epoch: u32) -> bool {
        epoch + 1 >= self.epoch
    }
    fn bits(&self, n: &Node) -> u32 {
        match self.epoch - n.epoch {
            0 => n.won | n.was,
            1 => n.won,
            _ => 0,
        }
    }
}

impl Brain {
    /// What the card saw in the picture of `frame`: draw entries with a cluster that won a pixel, and
    /// the bits in [`crate::DrawEntry::hidden`] that would hide those clusters. 0 for a cluster that
    /// nothing finer replaces, and for the record that stands for a whole zone. In any order; an entry
    /// may come more than once.
    pub fn won(&mut self, frame: u32, hits: &[(u32, u32)]) {
        if !self.winners.on {
            return;
        }
        let records = self.supers + self.blocks..self.supers + self.blocks + self.places.len() as u32;
        for &(e, bits) in hits {
            if records.contains(&e) {
                self.record_won(e - records.start);
                continue;
            }
            let Some(&id) = self.winners.node_of.get(e as usize) else { continue };
            if id == NONE || self.winners.given[e as usize] > frame {
                continue;
            }
            if !self.winners.fresh(std::mem::replace(&mut self.nodes[id as usize].looked, self.winners.epoch)) {
                self.want_due.push(id); // its near pages
            }
            self.mark(id, bits);
            self.climb(id);
        }
    }

    /// A zone's record won a pixel, so its first group is worth having.
    fn record_won(&mut self, cell: u32) {
        let block = self.block_of[cell as usize];
        if let Some(bit) = self.members[block as usize].iter().position(|&c| c == cell) {
            self.mark(self.supers + block, 1 << bit);
        }
    }

    /// Whoever is seen needs all its coarser groups.
    fn climb(&mut self, id: u32) {
        let n = self.nodes[id as usize];
        for &p in n.parents() {
            if self.mark(p >> BITS, 1 << (p & 31)) && !self.nodes[(p >> BITS) as usize].is(FIXED) {
                self.climb(p >> BITS);
            }
        }
    }

    /// Returns whether that is news in this epoch.
    fn mark(&mut self, id: u32, bits: u32) -> bool {
        let epoch = self.winners.epoch;
        let n = self.nodes[id as usize];
        if !n.is(USED) {
            return false;
        }
        let old = self.winners.bits(&n);
        let m = &mut self.nodes[id as usize];
        if m.epoch != epoch {
            (m.was, m.won, m.epoch) = (if m.epoch + 1 == epoch { m.won } else { 0 }, 0, epoch);
        }
        let news = bits & !m.won != 0;
        m.won |= bits;
        let new = bits & !old;
        if new & !n.kids != 0 {
            self.want_due.push(id);
        }
        if n.is(FIXED) {
            for bit in (0..self.members[(id - self.supers) as usize].len()).filter(|bit| (new & n.kids) >> bit & 1 == 1) {
                let cell = self.members[(id - self.supers) as usize][bit];
                let top = self.zones[self.places[cell as usize].content as usize].top.group;
                if let Some(k) = self.by_key.get(crate::brain::key(cell, top)) {
                    self.see(k, true);
                }
            }
        } else if new & n.kids != 0 {
            let a = &self.pages.assets[n.asset as usize];
            let (mut at, count) = (a.kids, usize::from(a.kids_n));
            for bit in 0..count {
                let k = self.kid_lists.step(&mut at, bit);
                if (new & n.kids) >> bit & 1 == 1 && let Some(k) = self.by_key.get(crate::brain::key(n.cell, k.group)) {
                    self.see(k, true);
                }
            }
        }
        news
    }

    pub(crate) fn see(&mut self, id: u32, seen: bool) {
        let n = &mut self.nodes[id as usize];
        if n.is(UNSEEN) == seen {
            n.flags ^= UNSEEN;
            self.cut_due.push(id);
            self.want_due.push(id);
        }
    }

    /// Has the card named a cluster of a coarser group that this one would replace?
    fn named(&self, n: &Node) -> bool {
        n.parents().iter().any(|&p| {
            self.winners.bits(&self.nodes[(p >> BITS) as usize]) >> (p & 31) & 1 == 1
        })
    }

    /// Nobody can have named its clusters yet. What is finer is guessed at then, so that loading
    /// doesn't pause at every step.
    fn unanswered(&self, n: &Node) -> bool {
        !n.is(ON) || self.frame.saturating_sub(n.on_at) < ANSWERED
    }

    fn guessed(&self, n: &Node, sure: bool, bx: &Box3) -> bool {
        if n.is(FIXED) || !self.unanswered(n) || !sure {
            return false;
        }
        let at = self.local(n.cell);
        let middle: V3 = std::array::from_fn(|k| (bx[k] + bx[k + 3]) * 0.5 - at[k]);
        self.sizes.in_view_soon(middle, 0.5 * len(std::array::from_fn(|k| bx[k + 3] - bx[k])), self.vel)
    }

    /// Is a finer group that isn't linked yet worth more than its place on the ladder?
    pub(crate) fn kid_seen(&self, up: &Node, sure: bool, bit: u32, bx: &Box3) -> bool {
        !self.winners.on || self.winners.bits(up) >> bit & 1 == 1 || self.guessed(up, sure, bx)
    }

    /// Whether the finer groups of this one may be guessed at.
    pub(crate) fn sure(&self, n: &Node) -> bool {
        !self.winners.on || (!n.is(FIXED) && self.unanswered(n) && self.named(n))
    }

    pub(crate) fn is_seen(&self, id: u32) -> bool {
        let n = &self.nodes[id as usize];
        if !self.winners.on || n.is(FIXED) || self.winners.fresh(n.called) || self.named(n) {
            return true;
        }
        n.parents().iter().any(|&p| {
            let up = &self.nodes[(p >> BITS) as usize];
            self.guessed(up, self.named(up), &n.bx)
        })
    }

    /// Did a cluster of its own win a pixel lately? Only then are its near pages worth anything.
    pub(crate) fn looked_at(&self, n: &Node) -> bool {
        !self.winners.on || self.winners.fresh(n.looked) || (self.unanswered(n) && self.named(n))
    }

    /// The distance within which something is loaded and drawn that nobody sees.
    #[inline]
    pub(crate) fn ladder(&self, reach: f32) -> f32 {
        self.whole(reach) * self.cfg.limit_px / LADDER_PX
    }

    /// The distance within which something is loaded or drawn, by who sees it. The ladder gives way to
    /// nothing.
    #[inline]
    pub(crate) fn far(&self, soft: &Soft, [reach, cap]: [f32; 2], seen: bool) -> f32 {
        if !seen {
            return self.ladder(reach);
        }
        let far = self.soften(soft, reach, cap);
        if self.winners.on { far.max(self.ladder(reach)) } else { far }
    }

    /// Something that is seen can't be drawn before all its coarser groups are. Some of them may hide
    /// behind other things, so nobody else asks for them.
    pub(crate) fn call(&mut self, id: u32) {
        let n = self.nodes[id as usize];
        if !self.winners.on || n.is(ON) || n.is(FIXED) || self.cfg.sabotage == Sabotage::DontCallParents {
            return;
        }
        for &p in n.parents() {
            self.called(p >> BITS, false);
        }
        if n.linked == n.need {
            return;
        }
        let a = &self.pages.assets[n.asset as usize];
        let (mut at, count) = (a.ups, if a.has_record { usize::from(a.ups_n) } else { 0 });
        for i in 0..count {
            let k: ChildRef = self.kid_lists.step(&mut at, i);
            let there = self.by_key.get(crate::brain::key(n.cell, k.group));
            let id = there.or_else(|| self.create(n.cell, &k, k.bounds(), [k.error * self.reach, crate::brain::NO_CAP]));
            if let Some(p) = id {
                self.called(p, true);
            }
        }
    }

    fn called(&mut self, id: u32, link: bool) {
        let n = &mut self.nodes[id as usize];
        if n.is(FIXED) {
            return;
        }
        let new = !self.winners.fresh(std::mem::replace(&mut n.called, self.winners.epoch));
        self.see(id, true);
        if new || link {
            self.want_due.push(id);
        }
    }

    /// Looks at some nodes again each frame: is this still seen?
    pub(crate) fn look_again(&mut self) {
        if !self.winners.on {
            return;
        }
        let full = self.pages.needed as f32 / self.cfg.page_limit as f32;
        let room = ((FULL[0] - full) / (FULL[0] - FULL[1])).clamp(0.0, 1.0);
        let long = EPOCH_S[0] + (EPOCH_S[1] - EPOCH_S[0]) * room;
        let count = self.nodes.len();
        let step = (count as f32 * self.dt / EPOCH_S[0]) as usize + 1;
        let end = (self.winners.at + step).min(count);
        for id in self.winners.at..end {
            let n = self.nodes[id];
            if !n.is(USED) || n.is(FIXED) {
                continue;
            }
            let seen = self.is_seen(id as u32);
            self.see(id as u32, seen);
            if seen && !n.is(ON) {
                self.call(id as u32);
            }
            if n.kids.count_ones() < u32::from(self.pages.assets[n.asset as usize].kids_n) && self.unanswered(&n) && self.named(&n) {
                self.want_due.push(id as u32);
            }
        }
        self.winners.at = end;
        if end == count && self.now - self.winners.from >= f64::from(long) {
            self.winners.at = 0;
            self.winners.epoch += 1;
            self.winners.from = self.now;
        }
    }
}
