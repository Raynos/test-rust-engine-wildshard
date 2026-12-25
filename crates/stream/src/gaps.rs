//! What isn't there can't say that it came into view.
//!
//! With `Config::view_first` and a full pool, finer groups outside the view are let go. Whoever they hang from then
//! looks again just before they can be in view: after so many metres, like everybody ([`crate::wheel`]), or after so many
//! degrees. In a quick turn that would be a thousand groups in a frame, and nobody's eye can follow it. So they wait
//! until the turn slows down, and then the ones that are most wrong come first.
//!
//! In a pool that is always full, what came back during a turn would take the room of what is drawn, and the picture would
//! lose some of its distance for it. There they wait until the camera rests, and take only pages that are free:
//! [`Fill::AtRest`].

use crate::brain::{Brain, FIXED};
use crate::load::TILE;
use crate::pos::{Box3, V3, len};
use crate::wheel::{Due, Wheel};
use crate::winners::MARGIN;

/// So many look again in a frame.
const MOST: usize = 256;
/// Radians a second above which they wait: 90 degrees.
const QUICK: f32 = 1.57;
/// The share of the way into view that is left for turning. The rest is for moving, because the two add up.
const TURNS: f32 = 0.9;
/// At rest: so long after the last movement, in seconds, up to this share of what the pool may hold, and at most so many
/// in a frame. Pages that nobody has read yet may lead to so many more.
const RESTS_S: f32 = 0.1;
const MOST_AT_REST: usize = 64;
const BRINGS: u32 = 3;
/// What this takes for each group: the wheel, `due`, and the four lists below.
pub(crate) const BYTES: usize = 8 + 5 + 4 + 1 + 1 + 4;

/// When what was let go outside the view comes back.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Fill {
    /// Once the camera has moved far enough.
    Moved,
    /// Also at rest, as far as pages are free.
    AtRest,
    /// Also just before it can be in view.
    InTurns,
}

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
    /// Whether it turns too fast for any eye, and for how many seconds the camera has been at rest.
    quick: bool,
    /// Seconds since the view last turned quickly, and whether that is long enough.
    calm_s: f32,
    pub(crate) calm: bool,
    rests_s: f32,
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
            quick: false,
            calm_s: 1.0,
            calm: true,
            rests_s: 0.0,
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
    fn turn(&mut self, degrees: f32, dir: V3, dt: f32) {
        self.wheel.advance(f64::from(degrees), &mut self.due);
        while let Some(id) = self.due.pop() {
            self.waits[id as usize] = true;
            if !std::mem::replace(&mut self.listed[id as usize], true) {
                self.list.push(id); // each once, so there is always room
            }
        }
        let by = len(std::array::from_fn(|k| dir[k] - self.dir[k]));
        (self.dir, self.quick) = (dir, by > QUICK * dt);
    }

    /// Puts the ones that are most wrong first. Returns how many that are.
    fn worst_first(&mut self, most: usize) -> usize {
        let (waits, listed) = (&self.waits, &mut self.listed);
        self.list.retain(|&id| {
            listed[id as usize] = waits[id as usize];
            waits[id as usize]
        });
        if self.list.len() > most {
            let worst = &self.worst;
            self.list.select_nth_unstable_by(most, |&a, &b| worst[b as usize].total_cmp(&worst[a as usize]));
        }
        most.min(self.list.len())
    }
}

impl Brain {
    /// Once a frame.
    pub(crate) fn turn_gaps(&mut self) {
        for (k, p) in [&self.pages, &self.tiles].into_iter().enumerate() {
            let used = p.needed as f32 / p.slots.all() as f32;
            self.most_used[k] = self.most_used[k].max(used);
        }
        let degrees = self.sizes.swung();
        self.gaps.turn(degrees, self.sizes.dir(), self.dt);
        self.gaps.calm_s = if self.gaps.quick { 0.0 } else { self.gaps.calm_s + self.dt };
        let calm = self.gaps.calm_s >= RESTS_S;
        if calm != std::mem::replace(&mut self.gaps.calm, calm) {
            self.see_shown();
            if calm && self.cfg.shown_loads && self.loads > self.down {
                self.wake(false, true);
            }
        }
        self.gaps.rests_s = if self.holds() { self.gaps.rests_s + self.dt } else { 0.0 };
        match self.cfg.fill_gaps {
            Fill::InTurns if !self.gaps.quick => self.wake_gaps(None),
            Fill::AtRest if self.gaps.rests_s >= RESTS_S && !self.gaps.list.is_empty() => {
                let free = self.free_for_gaps();
                if free > 0 {
                    self.wake_gaps(Some(free));
                }
            }
            _ => {}
        }
    }

    /// How many may look again at rest, so that what they bring back finds its room.
    fn free_for_gaps(&self) -> usize {
        let limit = self.cfg.page_limit as f32 * self.cfg.gaps_up_to;
        if self.fullest(6) > self.cfg.gaps_up_to {
            return 0;
        }
        // What is on its way counts as needed already, but not what it leads to.
        let queued = self.queued.iter().filter(|&&h| h & TILE == 0).map(|&h| u32::from(self.asset(h).n)).sum::<u32>();
        let used = self.pages.needed + BRINGS * (queued + self.pages.promised);
        ((limit - used as f32) / (1 + BRINGS) as f32).clamp(0.0, MOST_AT_REST as f32) as usize
    }

    /// The most wrong look again, at most so many of those that are in view. Outside it nothing comes back.
    fn wake_gaps(&mut self, seen: Option<usize>) {
        let count = self.gaps.worst_first(if seen.is_some() { MOST } else { self.cfg.gaps_most });
        let mut list = std::mem::take(&mut self.gaps.list);
        let mut left = seen.unwrap_or(MOST);
        if seen.is_some() {
            let worst = &self.gaps.worst;
            list[..count].sort_unstable_by(|&a, &b| worst[b as usize].total_cmp(&worst[a as usize]));
        }
        let mut kept = 0;
        for at in 0..count {
            let id = list[at];
            let n = &self.nodes[id as usize];
            if seen.is_some() && (n.is(FIXED) || self.around_view(n.cell, &n.bx)) {
                if left == 0 {
                    list[kept] = id;
                    kept += 1;
                    continue;
                }
                left -= 1;
            }
            (self.gaps.waits[id as usize], self.gaps.listed[id as usize]) = (false, false);
            self.want_due.push(id);
            self.view_woken += 1;
            if let Some(c) = &mut self.churn {
                let again = c.woken.insert(id, self.now).is_some_and(|t| self.now - t < 0.5);
                (c.counts[0], c.counts[1]) = (c.counts[0] + 1, c.counts[1] + u64::from(again));
            }
        }
        list.drain(kept..count);
        self.gaps.list = list;
    }

    /// A finer group of the one that is being looked at would be there if it were in view. Without it that is off by `px`
    /// pixels. Returns after how many metres it may come into view.
    pub(crate) fn waits_for_view(&mut self, cell: u32, bx: &Box3, px: f32) -> f32 {
        // Otherwise the card names what it sees.
        if !self.winners.by_view || self.cfg.fill_gaps == Fill::Moved {
            return f32::MAX;
        }
        let at = self.local(cell);
        let c: V3 = std::array::from_fn(|k| (bx[k] + bx[k + 3]) * 0.5 - at[k]);
        let (far, radius) = (len(c), 0.5 * len(std::array::from_fn(|k| bx[k + 3] - bx[k])));
        let off = self.sizes.degrees_off(c, radius + MARGIN * far);
        (self.gaps.slack, self.gaps.px) = (self.gaps.slack.min((TURNS * off).max(self.cfg.gaps_floor)), self.gaps.px.max(px));
        far * ((1.0 - TURNS) * off).to_radians().sin()
    }
}
