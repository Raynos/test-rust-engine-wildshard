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
//!
//! With `Config::card_hides` as well, what is behind a wall gives way like what is behind one's back. Of each page on the
//! card, [`Brain::showed`] hears whether any of it was drawn. Only what has been in the view for a second, and has been
//! drawn or could have been, is hidden by that; all else counts as seen, so a turn or a jump shows no less than without.

use crate::brain::{Brain, FIXED, MAX_PARENTS_BITS as BITS, Node, ON, Sabotage, Soft, UNSEEN, USED, keeps_all};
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

/// What lies this much outside the view, as a share of its distance, counts as in it.
pub(crate) const MARGIN: f32 = 0.15;
/// Halvings of its distance that what lies outside may lose before the picture itself loses any: from 1.7
/// pixels wrong to 6.8, if the camera turns there. The first number is what it always loses.
pub(crate) const BEHIND: [f32; 2] = [0.0, 2.0];
/// Seconds in which everything is looked at once again while the camera doesn't turn.
const ROUND_S: f32 = 0.25;
/// Epochs, of half a second each, that something has to be in the view, and to be drawn, before it can count as hidden.
const PROVEN: u32 = 3;
/// Above so many metres a second nothing counts as hidden.
pub(crate) const HIDES_UP_TO: f32 = 40.0;
/// In a word of [`Brain::showed`]: something of the page was drawn. The other bits, and this one too, are the finer groups that
/// would replace what was.
pub const SHOWED: u32 = 1 << 31;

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
    /// For `Config::card_hides`: the last epoch with a word from the card, the last with a jump or a fast flight, and the frames
    /// in which the last epochs began, newest first.
    pub heard: u32,
    pub anew_from: u32,
    pub began: [u32; PROVEN as usize],
}

impl Winners {
    pub fn new(card: bool, view: bool, entries: usize) -> Self {
        Self { on: card || view, by_view: view && !card, behind: 0.0, fade: 1.0, epoch: 2, from: 0.0, at: 0, node_of: vec![NONE; entries], given: vec![0; entries], heard: 0, anew_from: 2, began: [0; PROVEN as usize] }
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

    /// What the card drew in a picture of a moment ago, if `Config::card_hides`: a word for each piece of the pages' store, 0
    /// where no page starts there or none of it was drawn. See [`SHOWED`].
    pub fn showed(&mut self, words: &[u32]) {
        if !self.hides() {
            return;
        }
        self.winners.heard = self.winners.epoch;
        for id in 0..self.nodes.len() as u32 {
            let n = &self.nodes[id as usize];
            if !n.is(USED) || !n.is(ON) || n.is(FIXED) {
                continue;
            }
            let a = &self.pages.assets[n.asset as usize];
            let places = self.page_places();
            let word = a.slots[..usize::from(a.n)].iter().fold(0, |sum, &slot| {
                let at = if places.is_empty() { slot * crate::pieces::PIECES } else { places[slot as usize] };
                sum | words.get(at as usize).copied().unwrap_or(0)
            });
            if word == 0 {
                continue;
            }
            self.nodes[id as usize].looked = self.winners.epoch;
            self.see_shown(id);
            self.mark(id, word);
            self.climb(id);
        }
    }

    pub(crate) fn hides(&self) -> bool {
        self.winners.by_view && self.cfg.card_hides
    }

    fn see_shown(&mut self, id: u32) {
        let n = &self.nodes[id as usize];
        if n.is(UNSEEN) && self.copies_around(n.cell, n.group, &n.bx) {
            self.see(id, true);
        }
    }

    /// Has the card had its say about all that is in the view?
    fn tells(&self) -> bool {
        self.hides() && self.winners.fresh(self.winners.heard) && self.winners.epoch >= self.winners.anew_from + PROVEN
    }

    fn long_on(&self, n: &Node) -> bool {
        n.is(ON) && n.on_at < self.winners.began[PROVEN as usize - 1]
    }

    /// In the view for a while, and the card has drawn neither it nor what it would replace.
    fn is_hidden(&self, n: &Node) -> bool {
        if !self.tells() || self.winners.epoch < n.away + PROVEN {
            return false;
        }
        if n.is(ON) {
            // Pages that place copies have no clusters of their own, so nobody can say.
            // A part of a model may be there and not drawn because each copy is too far away for it. Then what it would replace is.
            return self.long_on(n) && !self.places_copies(n) && !self.winners.fresh(n.looked) && self.winners.bits(n) == 0 && !self.named(n);
        }
        n.parents().iter().all(|&p| self.hides_kid(&self.nodes[(p >> BITS) as usize], p & 31))
    }

    /// Would this finer group of `up` be drawn only where nothing shows?
    fn hides_kid(&self, up: &Node, bit: u32) -> bool {
        if up.is(FIXED) || self.places_copies(up) {
            return false;
        }
        up.is(UNSEEN) || self.long_on(up) && self.winners.epoch >= up.away + PROVEN && self.winners.bits(up) >> bit & 1 == 0
    }

    fn places_copies(&self, n: &Node) -> bool {
        n.thins || n.is(crate::brain::COPIES) && n.cap >= crate::brain::NO_CAP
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
    pub(crate) fn kid_seen(&self, up: &Node, sure: bool, bit: u32, [cell, group]: [u32; 2], bx: &Box3) -> bool {
        if self.winners.by_view {
            return self.copies_around(cell, group, bx) && !(self.tells() && self.hides_kid(up, bit));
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
            return self.copies_around(n.cell, n.group, &n.bx) && !self.is_hidden(n);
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
        self.whole(reach) * self.cfg.limit_px / LADDER_PX * (-self.sizes.starving.down.max(self.gives_look()) + self.gives_look()).exp2()
    }

    /// The distance within which something is loaded or drawn, by who sees it. The ladder gives way to
    /// nothing, but where not even that fits: see `starve`.
    #[inline]
    pub(crate) fn far(&self, soft: &Soft, [reach, cap]: [f32; 2], seen: bool) -> f32 {
        if !seen && !self.winners.by_view {
            return self.ladder(reach);
        }
        let mut far = self.soften(soft, reach, cap);
        if !seen {
            far = far.min(self.aside(reach, cap));
        }
        if self.winners.on { far.max(self.ladder(reach)) } else { far }
    }

    /// The same for what lies outside the view, without the ladder. What stays whatever the detail stays there as well, or a quick turn
    /// would show holes, but for small ones far off: `Config::turns`. Its finer shapes go.
    #[inline]
    pub(crate) fn aside(&self, reach: f32, cap: f32) -> f32 {
        if !keeps_all(cap) {
            reach * self.winners.fade
        } else if cap < 0.0 {
            // The last shape of a model gets what is left of the room. Its batch does without it until it comes into view: hangs.rs.
            self.whole(reach) * self.room.ring * if cap.is_infinite() { 1.0 } else { self.cfg.turns }
        } else if cap.is_infinite() {
            self.whole(reach)
        } else {
            self.whole(reach) * self.cfg.turns
        }
    }

    /// The distance within which something is loaded.
    #[inline]
    pub(crate) fn loads_from(&self, reach: [f32; 2], seen: bool) -> f32 {
        self.far(if seen { &self.soft_seen } else { &self.soft_load }, reach, seen)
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
        if self.hangs(&n) {
            return;
        }
        let a = &self.pages.assets[n.asset as usize];
        let (mut at, count) = (a.ups, if a.has_record { usize::from(a.ups_n) } else { 0 });
        for i in 0..count {
            let k: ChildRef = self.kid_lists.step(&mut at, i);
            if self.does_without(n.cell, &k) {
                continue;
            }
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
    pub(crate) fn around_view(&self, cell: u32, bx: &Box3) -> bool {
        let at = self.local(cell);
        let c: V3 = std::array::from_fn(|k| (bx[k] + bx[k + 3]) * 0.5 - at[k]);
        let radius = 0.5 * len(std::array::from_fn(|k| bx[k + 3] - bx[k]));
        self.ball_around(c, radius)
    }
    pub(crate) fn ball_around(&self, c: V3, radius: f32) -> bool {
        self.sizes.in_view_soon(c, radius + MARGIN * len(c), self.vel)
    }

    /// The same without a card. A turn shows in the same frame.
    fn look_round(&mut self, most: u32) {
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
            // What lies only a little outside it counts as seen, and the card can't have drawn it.
            if self.cfg.card_hides && !self.sees(n.cell, &n.bx) {
                self.nodes[id as usize].away = self.winners.epoch;
            }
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
            self.winners.began.rotate_right(1);
            self.winners.began[0] = self.frame;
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
