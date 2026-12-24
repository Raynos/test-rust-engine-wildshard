//! What isn't there can't say that it came into view.
//!
//! With `Config::view_first` and a full pool, finer groups outside the view are let go. Whoever they hang from then
//! looks again just before they can be in view: after so many metres, like everybody ([`crate::wheel`]), or after so many
//! degrees. In a quick turn that would be a thousand groups in a frame, and nobody's eye can follow it. So they wait
//! until the turn slows down, and then the ones that are most wrong come first.

use crate::brain::{Brain, Sabotage};
use crate::pos::{Box3, V3, len};
use crate::wheel::{Due, Wheel};
use crate::winners::MARGIN;

/// So many look again in a frame.
const MOST: usize = 256;
/// Radians a second above which they wait: 90 degrees.
const QUICK: f32 = 1.57;
/// The share of the way into view that is left for turning. The rest is for moving, because the two add up.
const TURNS: f32 = 0.9;

pub(crate) struct Gaps {
    wheel: Wheel,
    /// The least degrees, and the most pixels of all its gaps, for the group that is being looked at.
    slack: f32,
    px: f32,
    /// By group: the pixels that its worst gap is off by, whether it is due, and whether it stands in `list`.
    worst: Vec<f32>,
    waits: Vec<bool>,
    listed: Vec<bool>,
    due: Due,
    list: Vec<u32>,
    dir: V3,
    woken: Vec<u32>,
}

impl Gaps {
    pub fn new(count: usize) -> Self {
        Self {
            wheel: Wheel::new(count),
            slack: f32::MAX,
            px: 0.0,
            worst: vec![0.0; count],
            waits: vec![false; count],
            listed: vec![false; count],
            due: Due::new(count),
            list: Vec::with_capacity(count),
            dir: [0.0; 3],
            woken: Vec::with_capacity(MOST),
        }
    }

    /// A group is about to be looked at.
    pub fn begin(&mut self, id: u32) {
        (self.slack, self.px) = (f32::MAX, 0.0);
        self.forget(id);
    }

    /// What was known of its gaps is old, or it is gone itself.
    pub fn forget(&mut self, id: u32) {
        self.wheel.remove(id);
        self.waits[id as usize] = false;
    }

    /// It has been looked at. If it has gaps out of view, it sleeps until one could come into it.
    pub fn sleep(&mut self, id: u32) {
        if self.slack < f32::MAX {
            self.worst[id as usize] = self.px;
            self.wheel.sleep(id, self.slack);
        }
    }

    /// The view has turned by so many degrees at most, and looks along `dir`.
    fn turn(&mut self, degrees: f32, dir: V3, dt: f32, out: &mut Vec<u32>) {
        self.wheel.advance(f64::from(degrees), &mut self.due);
        while let Some(id) = self.due.pop() {
            self.waits[id as usize] = true;
            if !std::mem::replace(&mut self.listed[id as usize], true) {
                self.list.push(id); // each once, so there is always room
            }
        }
        let by = len(std::array::from_fn(|k| dir[k] - self.dir[k]));
        self.dir = dir;
        if by > QUICK * dt {
            return;
        }
        let (waits, listed) = (&self.waits, &mut self.listed);
        self.list.retain(|&id| {
            listed[id as usize] = waits[id as usize];
            waits[id as usize]
        });
        if self.list.len() > MOST {
            let worst = &self.worst;
            self.list.select_nth_unstable_by(MOST, |&a, &b| worst[b as usize].total_cmp(&worst[a as usize]));
        }
        for id in self.list.drain(..MOST.min(self.list.len())) {
            (self.waits[id as usize], self.listed[id as usize]) = (false, false);
            out.push(id);
        }
    }
}

impl Brain {
    /// Once a frame.
    pub(crate) fn turn_gaps(&mut self) {
        let degrees = self.sizes.swung();
        let mut out = std::mem::take(&mut self.gaps.woken);
        out.clear();
        self.gaps.turn(degrees, self.sizes.dir(), self.dt, &mut out);
        for &id in &out {
            self.want_due.push(id);
            if let Some(c) = &mut self.churn {
                let again = c.woken.insert(id, self.now).is_some_and(|t| self.now - t < 0.5);
                (c.counts[0], c.counts[1]) = (c.counts[0] + 1, c.counts[1] + u64::from(again));
            }
        }
        self.view_woken += out.len() as u64;
        self.gaps.woken = out;
    }

    /// A finer group of the one that is being looked at would be there if it were in view. Without it that is off by `px`
    /// pixels. Returns after how many metres it may come into view.
    pub(crate) fn waits_for_view(&mut self, cell: u32, bx: &Box3, px: f32) -> f32 {
        // Otherwise the card names what it sees.
        if !self.winners.by_view || !self.cfg.fill_gaps || self.cfg.sabotage == Sabotage::ForgetGaps {
            return f32::MAX;
        }
        let at = self.local(cell);
        let c: V3 = std::array::from_fn(|k| (bx[k] + bx[k + 3]) * 0.5 - at[k]);
        let (far, radius) = (len(c), 0.5 * len(std::array::from_fn(|k| bx[k + 3] - bx[k])));
        let off = self.sizes.degrees_off(c, radius + MARGIN * far);
        (self.gaps.slack, self.gaps.px) = (self.gaps.slack.min(TURNS * off), self.gaps.px.max(px));
        far * ((1.0 - TURNS) * off).to_radians().sin()
    }
}
