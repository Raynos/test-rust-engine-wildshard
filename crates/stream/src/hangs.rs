//! A batch places copies of many models at once, all over a town, and hangs from the last shape of each of them. As long as it
//! waited for every one, a stall near by asked for the last shapes of all that stood in the same batch: in the largest city 8,000
//! pages had no copy anywhere near.
//!
//! With `Config::copies_stay` a batch does without a last shape of which no copy can be seen: none stands within its own end, or all
//! are out of the view. The card draws nothing for such a copy. When one comes near, its last shape is
//! loaded and turned on by itself, and only then the batch hangs from it. When the last one has gone it lets the batch go.

use crate::brain::{Brain, COPIES, Node, ON, key};
use crate::meta::ChildRef;
use crate::nearest::Least;
use crate::wheel::NONE;

impl Brain {
    /// Where the copies of a model stand, if `group` is its last shape and may be done without.
    fn own_copies(&self, cell: u32, group: u32) -> Option<Least> {
        self.cfg.copies_stay.then(|| self.of_last_shape(cell, group)).flatten()
    }

    /// Can a batch stand without this coarser group of its own?
    pub(crate) fn does_without(&self, cell: u32, k: &ChildRef) -> bool {
        let Some(own) = self.own_copies(cell, k.group) else { return false };
        own.until >= 0.0 || !self.copies_around(cell, k.group, &k.bounds())
    }

    /// Does it hang from all that it needs?
    pub(crate) fn hangs(&self, n: &Node) -> bool {
        if n.linked == n.need {
            return true;
        }
        if !self.cfg.copies_stay || !n.is(COPIES) || n.asset == NONE || n.linked == 0 {
            return false;
        }
        let a = &self.pages.assets[n.asset as usize];
        if !a.has_record || a.ups_n != n.need {
            return false;
        }
        let mut at = a.ups;
        (0..usize::from(a.ups_n)).all(|i| {
            let k: ChildRef = self.kid_lists.step(&mut at, i);
            n.parents().iter().any(|&p| self.nodes[(p >> 5) as usize].group == k.group) || self.does_without(n.cell, &k)
        })
    }

    /// For a test: the coarser groups that it waits for and doesn't hang from yet, each with where its own copies are.
    pub(crate) fn waits_for(&self, n: &Node) -> Vec<(u32, String)> {
        if n.linked == n.need || n.asset == NONE || !self.pages.assets[n.asset as usize].has_record {
            return Vec::new();
        }
        let a = &self.pages.assets[n.asset as usize];
        let mut at = a.ups;
        let all = (0..usize::from(a.ups_n)).map(|i| self.kid_lists.step(&mut at, i)).collect::<Vec<ChildRef>>();
        let left = all.iter().filter(|k| !n.parents().iter().any(|&p| self.nodes[(p >> 5) as usize].group == k.group) && !self.does_without(n.cell, k));
        left.map(|k| (k.group, format!("{:?}, small {}, in the view {}", self.own_copies(n.cell, k.group), self.is_small(n.cell, k.group), self.copies_around(n.cell, k.group, &k.bounds())))).collect()
    }

    /// Nothing asks for this last shape any more: the batches that hang from it let go, but for those that have no other. True if any did.
    pub(crate) fn lets_go(&mut self, id: u32) -> bool {
        let n = self.nodes[id as usize];
        if n.kids == 0 || self.own_copies(n.cell, n.group).is_none() {
            return false;
        }
        let a = &self.pages.assets[n.asset as usize];
        let (mut at, count, mut any) = (a.kids, usize::from(a.kids_n), false);
        for bit in 0..count {
            let k = self.kid_lists.step(&mut at, bit);
            if n.kids >> bit & 1 == 0 {
                continue;
            }
            let Some(kid) = self.by_key.get(key(n.cell, k.group)) else { continue };
            let b = &self.nodes[kid as usize];
            if !b.is(COPIES) || b.linked < 2 || self.pages.assets[b.asset as usize].ups_n != b.need {
                continue;
            }
            self.weigh(kid, 1.0);
            let b = &mut self.nodes[kid as usize];
            let last = usize::from(b.linked) - 1;
            if let Some(i) = b.parents[..=last].iter().position(|&p| p == id << 5 | bit as u32) {
                b.parents.swap(i, last);
                b.linked -= 1;
            }
            self.weigh(kid, -1.0);
            let q = &mut self.nodes[id as usize];
            q.kids &= !(1 << bit);
            q.kids_on &= !(1 << bit);
            self.cut_due.push(kid);
            any = true;
        }
        if any {
            self.show(id);
            self.cut_due.push(id);
        }
        any
    }

    /// The triangles that a batch takes from each group it hangs from, back or anew: how many of those there are is about to change.
    pub(crate) fn weigh(&mut self, kid: u32, sign: f32) {
        let b = self.nodes[kid as usize];
        if b.is(ON) {
            for &p in b.parents() {
                self.nodes[(p >> 5) as usize].net += sign * b.coarse / f32::from(b.linked);
            }
        }
    }

    /// A batch that stands already gets one more to hang from. That has to stand by itself first.
    pub(crate) fn may_hang(&self, kid: u32, from: u32) -> bool {
        let q = &self.nodes[from as usize];
        !self.nodes[kid as usize].is(ON) || q.is(ON) && q.w == 1.0
    }
}
