//! Finds the detail that fits.
//!
//! When a pool or the triangle list runs short, first load less far ahead. Only when that
//! isn't enough does everything get coarser together, by one number, the quality: the last
//! resort, and a failed run.
//!
//! The quality isn't felt for in small steps, because each step takes seconds to show. For
//! everything known, loaded or not, there is one quality at which it would come in. So one
//! sweep over it all gives the size of the world at every quality, and from that comes the
//! one that fits. Only what nobody has read about yet is missing, one step finer at most.

use crate::brain::{BLOCK_TRIS, Brain, Config, FAR_PAGE_TRIS, FIXED, MARGIN_MIN, NEAR_ERROR, NO_SLOT, ON, USED, ZONE_TRIS, key};
use crate::pool::State;
use crate::pos::{Box3, V3, WorldPos, box_dist, len, scale};
use crate::view::{PerView, VIEWS, Views, add, worst};
use crate::wheel::NONE;
use std::cell::Cell;

/// Levels of quality, eight to each halving, from 1 down to 1/64.
const PER_HALVING: f32 = 8.0;
const LEVELS: usize = 49;
const COARSEST: f32 = 6.0;
/// Over this share of a limit, give way.
const FULL: f32 = 1.0;
/// Under this, take some back. The gap is what keeps it from swinging.
const ROOMY: f32 = 0.84;
/// Where to land coming down.
const GOAL: f32 = 0.94;
/// And going up, where part of what will come isn't known yet.
const RAISE_TO: f32 = 0.9;
/// Pools are held a little lower, because other things share them for a while.
const POOLS_FULL: f32 = 0.97;
const POOLS_GOAL: f32 = 0.92;
/// Seconds between a change of quality and the end of its slide, with a sweep before it.
const AHEAD_S: f32 = 0.7;
/// Halvings to take back at once. What lies beyond isn't known until this has loaded.
const RAISE: f32 = 1.0;
/// Each time it had to go again, the next try is half as big, down to this, and stays under the
/// level that failed. So a world right at its limit comes to rest, and doesn't pulse.
const RAISE_LEAST: f32 = 1.0 / 16.0;

/// Detail that must go again within this many seconds came back too soon.
const TAKEN_BACK: f64 = 6.0;
/// Metres of flight after which that says nothing any more.
const ELSEWHERE: f32 = 200.0;

/// This full, a list is about to overflow, and quality goes down by this much in a second.
const ALMOST: f32 = 0.98;
const HURRIES: f32 = 0.4;
/// Quality moves in steps of this. Each is a twenty-fifth of a slide from one shape to the next.
const SHOWN: f32 = 0.01;
/// So long after a jump at most does it go straight to what fits.
const SETTLES_S: f64 = 10.0;

/// Something that takes room, counted at the lowest quality level it needs.
type Levels = [f32; LEVELS];

/// The size of the known world at every quality.
struct Curves {
    tris: [PerView; LEVELS],
    /// The same without any quality: things that never leave.
    always: PerView,
    entries: Levels,
    /// At the margin in use, and at the least one.
    pages: [Levels; 2],
    nodes: [Levels; 2],
    /// Pages whose record hasn't come, so nobody knows yet what they lead to.
    blind: Levels,
}

impl Curves {
    const EMPTY: Curves = Curves {
        tris: [[0.0; VIEWS]; LEVELS],
        always: [0.0; VIEWS],
        entries: [0.0; LEVELS],
        pages: [[0.0; LEVELS]; 2],
        nodes: [[0.0; LEVELS]; 2],
        blind: [0.0; LEVELS],
    };
}

pub(crate) struct Sizes {
    views: Views,
    sum: Box<Curves>,
    at: usize,
    sweep: u32,
    begun: f64,
    now_sum: PerView,
    /// Triangles drawn now in the worst direction.
    pub view_now: f32,
    /// How full the triangle list and the draw list are at each quality.
    drawn: Levels,
    /// The same for the pools, at the margin in use and at the least one.
    pools: [Levels; 2],
    blind: Levels,
    /// Triangles really drawn when all was quiet, against what the sweep said.
    true_tris: f32,
    /// Triangles drawn all round, kept up to date with every group that comes and goes.
    pub drawn_all: f64,
    /// The share of those that the worst direction sees, from the last sweep.
    seen: f64,
    refused: Cell<bool>,
    changed_at: f64,
    jumped_at: f64,
    raised_at: f64,
    /// Seconds to wait before taking detail back. Doubles each time it had to go again soon.
    patience: f64,
    /// Halvings to take back at the next try, at most, and how many the last one took.
    raise: f32,
    raised_by: f32,
    /// The halvings of the last try that failed. The next ones stay coarser.
    barred: f32,
    /// Where the camera was when it had to go again.
    taken_at: WorldPos,
}

/// Turns "needs level x or finer" into "in use at level x".
fn total(of: &mut Levels) {
    for k in (0..LEVELS - 1).rev() {
        of[k] += of[k + 1];
    }
}

fn at(curve: &Levels, halvings: f32) -> f32 {
    let x = (halvings * PER_HALVING).clamp(0.0, (LEVELS - 1) as f32);
    let k = (x as usize).min(LEVELS - 2);
    curve[k] + (curve[k + 1] - curve[k]) * (x - k as f32)
}

/// The fewest halvings at which `curve` fits under `goal`. If nothing fits, the fewest that
/// bring it as low as it goes: beyond that, detail would be lost for nothing.
fn fit(curve: &Levels, goal: f32) -> f32 {
    let last = curve[LEVELS - 1];
    let goal = goal.max(last * 1.02);
    let Some(k) = (1..LEVELS).rev().find(|&k| curve[k - 1] > goal) else { return 0.0 };
    let (fine, coarse) = (curve[k - 1], curve[k]);
    (k as f32 - ((goal - coarse) / (fine - coarse).max(1.0e-9)).clamp(0.0, 1.0)) / PER_HALVING
}

impl Sizes {
    pub fn new(cfg: &Config) -> Self {
        Self {
            views: Views::new(cfg.aspect, cfg.fov_y),
            sum: Box::new(Curves::EMPTY),
            at: 0,
            sweep: 1,
            begun: 0.0,
            now_sum: [0.0; VIEWS],
            view_now: 0.0,
            drawn: [0.0; LEVELS],
            pools: [[0.0; LEVELS]; 2],
            blind: [0.0; LEVELS],
            true_tris: 1.0,
            drawn_all: 0.0,
            seen: 1.0,
            refused: Cell::new(false),
            changed_at: 0.0,
            jumped_at: 0.0,
            raised_at: f64::MIN,
            patience: 0.0,
            raise: RAISE,
            raised_by: 0.0,
            barred: 0.0,
            taken_at: WorldPos::default(),
        }
    }
    /// After a jump a whole new place can come in at once, before a sweep has seen any of it.
    /// Rather than flood the renderer's list, finer groups then wait for the sweep.
    pub fn no_room(&self, view_tris: f32) -> bool {
        let full = self.drawn_all * self.seen > f64::from(view_tris) * 1.05;
        self.refused.set(self.refused.get() | full);
        full
    }
    fn restart(&mut self, now: f64) {
        *self.sum = Curves::EMPTY;
        self.now_sum = [0.0; VIEWS];
        self.at = 0;
        self.sweep += 1;
        self.begun = now;
    }
}

impl Brain {
    /// How many halvings of quality it takes until something `d` metres away, wanted within
    /// `reach`, is no longer wanted. The other way round from `soften`. Below 0: not wanted.
    #[inline]
    fn falls_at(&self, reach: f32, d: f32) -> f32 {
        if d >= reach {
            return -1.0;
        }
        let far = self.cfg.far_first;
        let away = (reach / d.max(0.01)).log2();
        let doublings = (reach / (self.reach * NEAR_ERROR)).max(1.0).log2();
        if away * far <= 0.5 * doublings { away } else { (away - 0.5 * doublings) / (1.0 - far).max(0.01) }
    }

    /// The level a thing needs: when it is wanted for its shape, and for loading at the
    /// margin in use and at the least one.
    #[inline]
    fn levels(&self, at: V3, bx: &Box3, reach: f32, have: bool) -> [Option<usize>; 3] {
        let d = box_dist(at, bx);
        let lead = self.cfg.lead_s * self.top;
        // As in `wanted`: what is here already is kept a little longer.
        let keep = if have { reach * 0.02 + 4.0 } else { 0.0 };
        let load = reach * self.cfg.lead_mul;
        // Where the camera will be by the time a change shows. In a dive, a step of detail
        // comes in for hundreds of zones at once.
        let soon = if self.speed > 1.0 { box_dist(std::array::from_fn(|k| at[k] + self.vel[k] * AHEAD_S), bx) } else { d };
        [(d.min(soon), reach), (d - lead * self.stats.margin - keep, load), (d - lead * MARGIN_MIN - keep, load)].map(|(d, reach)| {
            let h = self.falls_at(reach, d);
            (h >= 0.0).then_some(((h * PER_HALVING) as usize).min(LEVELS - 1))
        })
    }

    fn look(&mut self, id: u32) -> u32 {
        let n = self.nodes[id as usize];
        let at = self.local(n.cell);
        let ball = |b: &Box3| -> (V3, f32) {
            (std::array::from_fn(|k| (b[k] + b[k + 3]) * 0.5 - at[k]), 0.5 * len(std::array::from_fn(|k| b[k + 3] - b[k])))
        };
        let mut work = 2;
        let own = if n.is(FIXED) { [None; 3] } else { self.levels(at, &n.bx, n.reach, true) };
        if !n.is(FIXED) {
            let on = n.is(ON);
            if let Some(k) = own[0] {
                self.sizes.sum.entries[k] += f32::from(n.pages);
            }
            if on || own[0].is_some() {
                let (c, r) = ball(&n.bx);
                let more = self.sizes.views.of(c, r, f32::from(n.tris));
                self.count_tris(own[0], on, &more);
                work += 4;
                // It takes the place of a part of each coarser one.
                let share = -n.coarse / f32::from(n.linked.max(1));
                for &p in n.parents().iter().filter(|_| share < 0.0) {
                    let p = &self.nodes[(p >> 5) as usize];
                    if !p.is(FIXED) {
                        let (c, r) = ball(&p.bx);
                        let less = self.sizes.views.of(c, r, share);
                        self.count_tris(own[0], on, &less);
                        work += 4;
                    }
                }
            }
            let sweep = self.sizes.sweep;
            let a = &mut self.pages.assets[n.asset as usize];
            for m in 0..2 {
                let Some(k) = own[m + 1] else { continue };
                self.sizes.sum.nodes[m][k] += 1.0;
                // Copies of a zone share pages: count them once, for whoever needs them most.
                let pages = f32::from(a.n);
                let before = if a.swept == sweep { usize::from(a.counted[m]) } else { 0 };
                if before == 0 || k + 1 > before {
                    if before > 0 {
                        self.sizes.sum.pages[m][before - 1] -= pages;
                    }
                    self.sizes.sum.pages[m][k] += pages;
                    if a.swept != sweep {
                        a.counted = [0; 2];
                        a.swept = sweep;
                    }
                    a.counted[m] = k as u8 + 1;
                }
            }
            if let Some(k) = own[1].filter(|_| !a.has_record) {
                self.sizes.sum.blind[k] += f32::from(a.n);
            }
        }
        // With all at its best there is nothing finer to learn about.
        if self.stats.goal >= 1.0 {
            return work;
        }
        if n.is(FIXED) {
            if id >= self.supers {
                let b = (id - self.supers) as usize;
                for bit in 0..self.members[b].len() {
                    let cell = self.members[b][bit];
                    let top = self.zones[self.places[cell as usize].content as usize].top;
                    if n.kids >> bit & 1 == 0 && top.pages > 0 {
                        work += self.look_ahead(cell, &top, n.reach, None, true);
                    }
                }
            }
            return work;
        }
        let a = &self.pages.assets[n.asset as usize];
        if a.has_record {
            let (mut kid, kids_n) = (a.kids, usize::from(a.kids_n));
            // One copy of a zone speaks for all of them.
            let speaks = a.who == id || (n.same_next == NONE && n.same_prev == NONE);
            for bit in 0..kids_n {
                let k = self.kid_lists.step(&mut kid, bit);
                if n.kids >> bit & 1 == 0 {
                    work += self.look_ahead(n.cell, &k, n.reach, Some(&n.bx), speaks);
                }
            }
        }
        work
    }

    /// Counts a finer group that has no node yet.
    fn look_ahead(&mut self, cell: u32, k: &crate::meta::ChildRef, above: f32, up: Option<&Box3>, speaks: bool) -> u32 {
        let (at, bx) = (self.local(cell), k.bounds());
        let reach = (k.error * self.reach).min(above * crate::meta::BAND);
        let need = self.levels(at, &bx, reach, false);
        if need[1].is_none() || self.by_key.get(key(cell, k.group)).is_some() {
            return 1;
        }
        // Each of its coarser groups will count its share.
        let share = 1.0 / f32::from(k.parents.max(1));
        let content = self.places[cell as usize].content;
        let held = self.pages.table.get(key(content, k.group)).is_some_and(|a| self.pages.assets[a as usize].state != State::Free);
        for m in 0..2 {
            if let Some(l) = need[m + 1] {
                self.sizes.sum.nodes[m][l] += share;
                if speaks && !held {
                    self.sizes.sum.pages[m][l] += share * f32::from(k.pages);
                }
            }
        }
        let Some(l) = need[0] else { return 2 };
        let ball = |b: &Box3| -> (V3, f32) {
            (std::array::from_fn(|k| (b[k] + b[k + 3]) * 0.5 - at[k]), 0.5 * len(std::array::from_fn(|k| b[k + 3] - b[k])))
        };
        self.sizes.sum.entries[l] += share * f32::from(k.pages);
        let (c, r) = ball(&bx);
        let more = self.sizes.views.of(c, r, share * f32::from(k.tris));
        self.count_tris(Some(l), false, &more);
        if let Some(up) = up {
            let (c, r) = ball(up);
            let less = self.sizes.views.of(c, r, -share * k.coarse_tris() as f32);
            self.count_tris(Some(l), false, &less);
        }
        10
    }

    /// Adds to what a level needs, and to what is drawn now.
    #[inline]
    fn count_tris(&mut self, level: Option<usize>, now: bool, more: &PerView) {
        if let Some(k) = level {
            add(&mut self.sizes.sum.tris[k], more);
        }
        if now {
            add(&mut self.sizes.now_sum, more);
        }
    }

    /// Carries the sweep on a little. Ends with the sizes at every quality.
    pub(crate) fn measure(&mut self) {
        if self.jump || len(self.cam.rel(&self.sizes.taken_at)) > ELSEWHERE {
            (self.sizes.patience, self.sizes.raise, self.sizes.barred) = (0.0, RAISE, 0.0);
        }
        if self.jump {
            let now = self.now;
            // It might all be in one view.
            self.sizes.seen = 1.0;
            self.sizes.jumped_at = now;
            self.sizes.restart(now);
        }
        // Hurry while things are changing. That is when an old answer does harm.
        let hurry = self.snap || self.speed > 200.0 || self.stats.quality.min(self.stats.goal) < 1.0 || self.queued.len() + self.held.len() > 64;
        let budget = if hurry { 12_288 } else { 3072 };
        let (cells, blocks) = (self.places.len(), self.blocks as usize);
        let first_entry = (self.supers + self.blocks) as usize;
        let mut work = 0;
        while work < budget {
            let i = self.sizes.at;
            self.sizes.at += 1;
            if i < cells + blocks {
                work += 1;
                let (e, cell, tris) = if i < cells {
                    let e = &self.entries[first_entry + i];
                    (e, i, ZONE_TRIS + FAR_PAGE_TRIS * f32::from(e.far_pages))
                } else {
                    (&self.entries[self.supers as usize + i - cells], self.members[i - cells][0] as usize, BLOCK_TRIS)
                };
                if e.slot != NO_SLOT {
                    let more = self.sizes.views.of(scale(self.local(cell as u32), -1.0), 500.0, tris);
                    add(&mut self.sizes.now_sum, &more);
                    add(&mut self.sizes.sum.always, &more);
                    work += 4;
                }
            } else if let Some(n) = self.nodes.get(i - cells - blocks) {
                work += 1;
                if n.is(USED) {
                    work += self.look((i - cells - blocks) as u32);
                }
            } else {
                self.finish_sweep();
                break;
            }
        }
    }

    fn finish_sweep(&mut self) {
        let part = |limit: u32| 1.0 / limit.max(1) as f32;
        let c = self.cfg;
        let z = &mut self.sizes;
        z.view_now = worst(&z.now_sum);
        let mut at_level = z.sum.always;
        for k in (0..LEVELS).rev() {
            add(&mut at_level, &z.sum.tris[k]);
            z.drawn[k] = worst(&at_level) * z.true_tris / c.view_tris;
        }
        // Check the sums against the truth whenever nothing is on the move.
        let halvings = -self.stats.quality.log2();
        let quiet = self.now - z.changed_at > 1.0 && self.stats.quality == self.stats.goal && self.queued.len() + self.held.len() + self.want_due.len() + self.easing.len() < 32;
        let learn = |truth: f32, said: f32, by: &mut f32| *by += ((truth / said.max(1.0)).clamp(0.8, 1.25) - *by) * 0.5;
        if quiet && z.view_now > 1.0e5 {
            // `drawn` is already corrected by the old value.
            let said = at(&z.drawn, halvings) * c.view_tris / z.true_tris;
            learn(z.view_now, said, &mut z.true_tris);
        }
        for of in [&mut z.sum.entries, &mut z.sum.blind] {
            total(of);
        }
        let fixed = (self.supers + self.blocks) as f32;
        let always = fixed + self.places.len() as f32;
        // Not counted one by one, but they go up and down with the pages.
        let held = (self.pages.needed + self.pages.spare).max(1) as f32;
        let lists = ((c.kid_chunks - self.kid_lists.left() as u32) as f32 * part(c.kid_chunks - c.kid_chunks / 32))
            .max((c.tex_chunks - self.tex_lists.left() as u32) as f32 * part(c.tex_chunks - c.tex_chunks / 32))
            / held;
        let tiles = self.tiles.needed as f32 * part(c.tile_limit) / self.pages.needed.max(1) as f32;
        let each_page = lists.max(tiles).max(part(c.page_limit));
        
        for m in 0..2 {
            total(&mut z.sum.pages[m]);
            total(&mut z.sum.nodes[m]);
            for k in 0..LEVELS {
                let nodes = (z.sum.nodes[m][k] + fixed) * part(c.nodes - c.nodes / 32);
                z.pools[m][k] = (z.sum.pages[m][k] * each_page).max(nodes);
            }
        }
        for k in 0..LEVELS {
            z.drawn[k] = z.drawn[k].max((z.sum.entries[k] + always) * part(c.entries - c.entries / 32));
        }
        z.blind = z.sum.blind;
        z.seen = (f64::from(z.view_now) / z.drawn_all.max(1.0)).clamp(0.05, 1.0);
        self.choose();
        if self.sizes.refused.take() {
            for n in 0..self.nodes.len() as u32 {
                if self.nodes[n as usize].is(USED) {
                    self.cut_due.push(n);
                }
            }
        }
        let now = self.now;
        self.sizes.restart(now);
    }

    /// Picks the margin and the quality from the last sweep.
    fn choose(&mut self) {
        let z = &self.sizes;
        let (q, m) = (self.stats.goal, self.stats.margin);
        // Seen or not, there is no use in the next step before this one is there.
        let arrived = self.settling || self.stats.quality == q;
        let halvings = -q.log2();
        // The pools first try a smaller margin.
        let (mut new_m, mut which) = (m, 0);
        // What is wanted now is known exactly, once the last change has gone through. The sweep
        // then only has to say how it would change.
        let said = at(&z.pools[0], -self.loads.log2());
        let steady = self.want_due.len() < 64;
        let real = self.stats.full[..6].iter().copied().fold(0.0, f32::max);
        let scale = if steady && said > 0.01 { (real / said).clamp(0.5, 4.0) } else { 1.0 };
        let (pools, pools_least) = (at(&z.pools[0], halvings) * scale, at(&z.pools[1], halvings) * scale);
        let mut share = POOLS_GOAL;
        if pools > POOLS_FULL && m > MARGIN_MIN {
            if pools_least < POOLS_GOAL {
                new_m = MARGIN_MIN + (m - MARGIN_MIN) * (POOLS_GOAL - pools_least) / (pools - pools_least).max(1.0e-6);
            } else {
                (new_m, which, share) = (MARGIN_MIN, 1, pools_least);
            }
        } else {
            share = pools;
        }
        let load = |k: usize| z.drawn[k].max(z.pools[which][k] * scale);
        let all: Levels = std::array::from_fn(load);
        let mut new = halvings;
        if at(&z.drawn, halvings).max(share) > FULL {
            new = fit(&all, GOAL).max(halvings);
            if new > halvings && self.now - self.sizes.raised_at < TAKEN_BACK {
                self.sizes.patience = (self.sizes.patience * 2.0).clamp(2.0, 30.0);
                self.sizes.raise = (self.sizes.raised_by * 0.5).max(RAISE_LEAST);
                self.sizes.barred = halvings + RAISE_LEAST * 0.5;
                (self.sizes.raised_at, self.sizes.taken_at) = (f64::MIN, self.cam);
            }
        } else if arrived && halvings > 0.0 && at(&all, halvings) < ROOMY && z.begun >= z.changed_at + z.patience.max(0.05) {
            // Wait until most of what is wanted now has told what it leads to.
            let known = at(&z.blind, halvings) <= 16.0 + 0.02 * self.pages.needed as f32;
            if known {
                if at(&all, halvings) < 0.6 {
                    // So much room can't be the limit it ran into.
                    (self.sizes.raise, self.sizes.barred) = (RAISE, 0.0);
                }
                new = fit(&all, RAISE_TO).clamp(halvings - self.sizes.raise, halvings).max(self.sizes.barred.min(halvings));
                (self.sizes.raised_at, self.sizes.raised_by) = (self.now, halvings - new);
            }
        } else if pools < 0.85 && m < 1.0 && halvings == 0.0 && self.now - z.changed_at > 0.25 {
            new_m = (m * 1.1).min(1.0);
        }
        self.set_goal((-new.min(COARSEST)).exp2(), new_m);
    }

    fn set_goal(&mut self, new_q: f32, new_m: f32) {
        let (q, m) = (self.stats.goal, self.stats.margin);
        // Too little to see isn't worth waking everything for.
        if (new_q / q - 1.0).abs() < 0.005 && new_q < 1.0 && (new_m - m).abs() < 0.01 && new_m < 1.0 || (new_q, new_m) == (q, m) {
            return;
        }
        (self.stats.goal, self.stats.margin) = (new_q, new_m);
        self.sizes.changed_at = self.now;
        self.load_for_goal();
        self.wake(false, true);
        if self.settling {
            self.show_quality(new_q);
        }
    }

    /// From a quality, what `Softness` says.
    fn soft_at(&self, quality: f32) -> [f32; 2] {
        let halvings = -quality.log2();
        [(-halvings * (1.0 - self.cfg.far_first)).exp2(), halvings * self.cfg.far_first]
    }

    /// Finer detail loads before it is shown, and what is shown stays loaded until it has gone.
    /// Only when the pools are full nothing new comes in for what is about to go.
    fn load_for_goal(&mut self) {
        let pools = self.stats.full[..3].iter().copied().fold(0.0, f32::max);
        let q = if pools > POOLS_FULL { self.stats.goal } else { self.stats.goal.max(self.stats.quality) };
        self.loads = q;
        self.soft_load = self.soft_at(q);
    }

    /// Thresholds moved, so any sleeper may be wrong. Wake them; the budget spreads it.
    fn wake(&mut self, cut: bool, want: bool) {
        for n in 0..self.nodes.len() as u32 {
            if self.nodes[n as usize].is(USED) {
                if want {
                    self.want_due.push(n);
                }
                if cut {
                    self.cut_due.push(n);
                }
            }
        }
    }

    fn show_quality(&mut self, q: f32) {
        self.stats.quality = q;
        self.glide = q;
        self.soft = self.soft_at(q);
        let there = q == self.stats.goal;
        if there {
            self.sizes.changed_at = self.now;
            self.load_for_goal();
        }
        self.wake(true, there);
    }

    /// Takes `quality` a little further towards what fits: only in flight, and too slowly to see.
    /// It hurries when a list is as good as full.
    fn slide_quality(&mut self) {
        let (q, goal) = (self.stats.quality, self.stats.goal);
        let still = self.queued.len() + self.held.len() + self.want_due.len() + self.easing.len() < 32;
        if self.settling && !self.snap && (still && self.now - self.sizes.changed_at > 0.5 || self.now - self.sizes.jumped_at > SETTLES_S) {
            self.settling = false;
        }
        if q == goal {
            return;
        }
        let urgent = goal < q && self.stats.full.iter().any(|&f| f >= ALMOST);
        if self.moved == 0.0 && !urgent {
            return;
        }
        let by = if urgent { HURRIES } else if goal < q { self.cfg.coarser_per_s } else { self.cfg.finer_per_s };
        self.glide = if goal < q { (self.glide * (1.0 - by * self.dt)).max(goal) } else { (self.glide * (1.0 + by * self.dt)).min(goal) };
        if self.glide == goal || (self.glide / q - 1.0).abs() >= SHOWN {
            self.show_quality(self.glide);
        }
    }

    /// Writes down how full everything is. If a pool runs short before a sweep can say so, the
    /// margin gives way at once.
    pub(crate) fn steer(&mut self) {
        let part = |used: u32, limit: u32| used as f32 / limit.max(1) as f32;
        let c = &self.cfg;
        self.stats.full = [
            part(self.pages.needed, c.page_limit),
            part(self.tiles.needed, c.tile_limit),
            part(c.nodes - self.free_nodes.len() as u32, c.nodes - c.nodes / 32),
            part(c.entries - self.free_entries.len() as u32, c.entries - c.entries / 32),
            part(c.kid_chunks - self.kid_lists.left() as u32, c.kid_chunks - c.kid_chunks / 32),
            part(c.tex_chunks - self.tex_lists.left() as u32, c.tex_chunks - c.tex_chunks / 32),
            self.sizes.view_now / c.view_tris,
        ];
        let pools = self.stats.full[..6].iter().copied().fold(0.0, f32::max);
        let (q, m) = (self.stats.goal, self.stats.margin);
        if pools > 0.98 && m > MARGIN_MIN && self.now - self.sizes.changed_at > 0.25 {
            self.set_goal(q, (m * 0.8).max(MARGIN_MIN));
        }
        self.slide_quality();
        let s = &mut self.stats;
        s.quality_frames += u32::from(s.quality < 1.0);
        s.quality_min = s.quality_min.min(s.quality);
        s.margin_min = s.margin_min.min(s.margin);
    }
}
