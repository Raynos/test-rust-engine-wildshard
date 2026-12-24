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
//!
//! `Config::view_first` is the same without a card. What is in the view counts as seen. The rest isn't held
//! to the ladder: it stays as it is until the pool is full, and then gives way before the picture does, by
//! the same pixels everywhere.

use crate::brain::{Brain, FIXED, MAX_PARENTS_BITS as BITS, Node, ON, Sabotage, Soft, UNSEEN, USED};
use crate::load::LADDER_PX;
use crate::meta::ChildRef;
use crate::pos::{Box3, V3, dot, len};
use crate::wheel::NONE;

/// Seconds that an epoch lasts, with a full pool and with an empty one.
const EPOCH_S: [f32; 2] = [0.5, 5.0];
/// How full the pool is then.
const FULL: [f32; 2] = [0.9, 0.6];
/// So many frames after a group came on, the card must have named it if it is seen.
const ANSWERED: u32 = 8;

/// What lies this much outside the view, as a share of its distance, counts as in it.
pub(crate) const MARGIN: f32 = 0.15;
/// After a turn by so much, as a cosine, it is asked what isn't there: 5 degrees, less than that margin.
const ASKS_AT: f32 = 0.9962;
const ONE_DEGREE: f32 = 0.999_847_7;
/// Radians a second: 90 degrees.
const QUICK: f32 = 1.57;
/// Or after so many metres.
const ASKS_WAY: f32 = 8.0;
/// Halvings of its distance that what lies outside may lose before the picture itself loses any: from 1.7
/// pixels wrong to 6.8, if the camera turns there. The first number is what it always loses.
pub(crate) const BEHIND: [f32; 2] = [0.0, 2.0];
/// Seconds in which everything is looked at once again while the camera doesn't turn.
const ROUND_S: f32 = 0.25;

pub(crate) struct Winners {
    /// The card says what is seen, or else the view does.
    pub on: bool,
    /// Without the card: everything in the view and a little round it is seen.
    pub by_view: bool,
    /// Then: the halvings that all the rest has lost, and the share of its distance that is left.
    pub behind: f32,
    pub fade: f32,
    pub epoch: u32,
    from: f64,
    /// The next node to look at again. All get their turn in every epoch.
    at: usize,
    /// By draw entry: its node, and the first frame that drew it.
    pub node_of: Vec<u32>,
    pub given: Vec<u32>,
}

impl Winners {
    pub fn new(card: bool, view: bool, entries: usize) -> Self {
        Self { on: card || view, by_view: view && !card, behind: 0.0, fade: 1.0, epoch: 2, from: 0.0, at: 0, node_of: vec![NONE; entries], given: vec![0; entries] }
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
        if !self.winners.on || self.winners.by_view {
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
    pub(crate) fn kid_seen(&self, up: &Node, sure: bool, bit: u32, cell: u32, bx: &Box3) -> bool {
        if self.winners.by_view {
            return self.around_view(cell, bx);
        }
        !self.winners.on || self.winners.bits(up) >> bit & 1 == 1 || self.guessed(up, sure, bx)
    }

    /// Whether the finer groups of this one may be guessed at.
    pub(crate) fn sure(&self, n: &Node) -> bool {
        !self.winners.on || self.winners.by_view || (!n.is(FIXED) && self.unanswered(n) && self.named(n))
    }

    pub(crate) fn is_seen(&self, id: u32) -> bool {
        let n = &self.nodes[id as usize];
        if !self.winners.on || n.is(FIXED) || self.winners.fresh(n.called) {
            return true;
        }
        if self.winners.by_view {
            return self.around_view(n.cell, &n.bx);
        }
        if self.named(n) {
            return true;
        }
        n.parents().iter().any(|&p| {
            let up = &self.nodes[(p >> BITS) as usize];
            self.guessed(up, self.named(up), &n.bx)
        })
    }

    /// Did a cluster of its own win a pixel lately? Only then are its near pages worth anything.
    pub(crate) fn looked_at(&self, n: &Node) -> bool {
        !self.winners.on || self.winners.by_view || self.winners.fresh(n.looked) || (self.unanswered(n) && self.named(n))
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
        if !seen && !self.winners.by_view {
            return self.ladder(reach);
        }
        let mut far = self.soften(soft, reach, cap);
        if !seen {
            far = far.min(reach * self.winners.fade);
        }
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

    /// Is something in the view, or a little outside it?
    fn around_view(&self, cell: u32, bx: &Box3) -> bool {
        let at = self.local(cell);
        let c: V3 = std::array::from_fn(|k| (bx[k] + bx[k + 3]) * 0.5 - at[k]);
        let radius = 0.5 * len(std::array::from_fn(|k| bx[k + 3] - bx[k]));
        self.sizes.in_view_soon(c, radius + MARGIN * len(c), self.vel)
    }

    /// Lets those look again whose gaps show most, so many in a frame.
    pub(crate) fn serve_gaps(&mut self) {
        let t = self.cfg.trial;
        if t & (2048 | 4096 | 8192) == 0 {
            return;
        }
        if t & 8192 != 0 {
            let dir = self.sizes.dir();
            if dot(dir, self.rested.0) < ONE_DEGREE {
                self.rested = (dir, self.now, false);
            } else if !self.rested.2 && self.now - self.rested.1 >= 0.1 {
                self.rested.2 = true;
                for i in 0..self.lacks_view.len() {
                    let mut bits = self.lacks_view[i];
                    while bits != 0 {
                        self.gap_new.push(i as u32 * 64 + bits.trailing_zeros());
                        bits &= bits - 1;
                    }
                }
            }
        }
        while let Some(id) = self.gap_new.pop() {
            if !std::mem::replace(&mut self.gap_waits[id as usize], true) {
                self.gap_list.push((self.gap_px[id as usize], id));
            }
        }
        // 16384: in a turn so quick that the eye can't follow, nobody is asked until it slows down.
        let dir = self.sizes.dir();
        let by = len(std::array::from_fn(|k| dir[k] - self.looked_dir[k]));
        self.looked_dir = dir;
        if t & 16384 != 0 && by > QUICK * self.dt {
            return;
        }
        let most = if t & 2048 != 0 { 64 } else { 256 };
        if self.gap_list.len() > most {
            self.gap_list.select_nth_unstable_by(most, |a, b| b.0.total_cmp(&a.0));
        }
        for (_, id) in self.gap_list.drain(..most.min(self.gap_list.len())) {
            // Whoever has been looked at meanwhile has nothing to do.
            if std::mem::replace(&mut self.gap_waits[id as usize], false) {
                self.want_due.push(id);
                self.view_woken += 1;
                if let Some(c) = &mut self.churn {
                    let again = c.woken.insert(id, self.now).is_some_and(|t| self.now - t < 0.5);
                    (c.counts[0], c.counts[1]) = (c.counts[0] + 1, c.counts[1] + u64::from(again));
                }
            }
        }
    }

    /// What isn't there can't say that it came into view, so whoever is coarser looks again: after every few
    /// degrees, and once the turn is over.
    fn ask_view(&mut self) {
        let dir = self.sizes.dir();
        let far = self.cfg.trial & 128 != 0 && len(self.cam.rel(&self.lacks_from)) > ASKS_WAY;
        if self.cfg.trial & 256 == 0 || !far && (dir == self.lacks_dir || self.sizes.turned() && dot(dir, self.lacks_dir) > ASKS_AT) {
            return;
        }
        (self.lacks_dir, self.lacks_from) = (dir, self.cam);
        for i in 0..self.lacks_view.len() {
            let mut bits = self.lacks_view[i];
            while bits != 0 {
                self.want_due.push(i as u32 * 64 + bits.trailing_zeros());
                self.view_woken += 1;
                bits &= bits - 1;
            }
        }
    }

    /// The same without a card. A turn shows in the same frame.
    fn look_round(&mut self, most: u32) {
        self.ask_view();
        let count = self.nodes.len();
        let share = if self.sizes.turned() { 1.0 } else { (self.dt / ROUND_S).min(1.0) };
        self.stats.work[2] = (count as f32 * share) as u32 + 1;
        let mut work = 0;
        for _ in 0..self.stats.work[2] {
            if work == most {
                break;
            }
            self.winners.at = (self.winners.at + 1) % count;
            let id = self.winners.at as u32;
            let n = &self.nodes[id as usize];
            if !n.is(USED) || n.is(FIXED) {
                continue;
            }
            work += 1;
            let on = n.is(ON);
            let seen = self.is_seen(id);
            self.see(id, seen);
            if seen && !on {
                self.call(id);
            }
        }
        self.stats.work[2] = work;
        if self.now - self.winners.from >= f64::from(EPOCH_S[0]) {
            self.winners.epoch += 1;
            self.winners.from = self.now;
        }
    }

    /// Looks at some nodes again each frame: is this still seen?
    pub(crate) fn look_again(&mut self, most: u32) {
        if !self.winners.on {
            return;
        }
        if self.winners.by_view {
            self.look_round(most);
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
