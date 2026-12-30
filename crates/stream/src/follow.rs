//! Lets the wanted detail follow the line.
//!
//! What comes late slides in where everybody sees it. So on a slow line it's better to want less: then
//! the whole picture is a little coarser, and what is wanted is there in time. After a jump the wanted
//! error starts at up to [`Brain::fly_px`], and one can fly as soon as all in view is that good. From there it
//! gets finer, but only while little is still on its way.
//!
//! It works by pretending that the canvas has fewer rows, see `slide_rows` in `steer.rs`, because
//! everything follows those already, the graphics card too.
//!
//! Without [`Brain::line_brings`] nothing of this happens.

use crate::brain::{Brain, FIXED, NO_CAP, ON, PAGE_BYTES, USED, key};
use crate::load::LADDER_PX;
use crate::meta::{BAND, COPIES, MODEL, SKY};
use crate::pool::State;
use crate::pos::{Box3, PITCH, V3, WorldPos, box_dist, dot, len};
use crate::runs::Walk;
use crate::seats::{Needing, tighter};
use crate::skyline::Sight;

/// So many pixels are the most that a slow line may cost in flight, and that a far shape may be wrong by.
pub const SLOW_PX: f32 = 13.6;
/// Halvings from `Config::limit_px` to that.
const MOST: f32 = 3.0;
/// So much of the picture's height may be wrong anywhere in view when flying begins, but never more than
/// [`SLOW_PX`]: 6.8 pixels of 1117. With twice as much, a tree in the next street was a green box and a far crystal a
/// yellow tent. By height, because a phone has many more pixels on each millimetre.
const FLY_SHARE: f32 = 0.0061;
/// Bytes on the line for each byte of a page or a tile, about.
const PACKED: f32 = 0.5;
/// About so much makes a first picture with every detail. A line that brings it in a second starts there.
const FIRST_BYTES: f32 = 80.0e6;
/// Seconds of work for what is in view that may wait on the line while the first picture gets finer.
const FEW_S: f32 = 0.3;
/// The same in flight, when detail starts to give way.
const LATE_S: f32 = 0.4;
/// Seconds of work that wait on the line beside that for an answer.
const QUEUE_S: f32 = 0.04;
/// Halvings a second in which the first picture gets finer at most: standing still, and in flight.
const FINER: [f32; 2] = [4.0, 1.0];

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Follow {
    /// Pages a second that the line brings, or 0 if nobody said.
    pub rate: f32,
    /// Seconds until the first byte of an answer.
    answer_s: f32,
    /// Halvings that detail stands below what the canvas could show.
    pub down: f32,
    /// Zones are being opened that the first picture needs: see [`Brain::wait_for_zones`].
    waits: bool,
    /// Still on the way to the first picture with every detail.
    first: bool,
    /// Only what the first picture lacks is asked for: see [`Brain::only_to_fly`].
    pub only: bool,
    /// So many times as much counts what is wrong with an outline against the sky: see [`Brain::sky_counts`]. 0 as 1.
    pub sky: f32,
    /// Pages and tiles that were asked for or wait for it: those for what is in view, and all that are
    /// due or will be soon.
    pub waiting: [u32; 2],
    /// For [`Brain::judge`]: the next node, and the areas so far: rough, and all.
    at: usize,
    areas: [f32; 2],
}

impl Follow {
    /// Pages that should be under way. Each step down to what is in view waits behind all of them, so no
    /// more than the line needs to stay busy.
    pub fn under_way(&self) -> f32 {
        self.rate * (2.0 * self.answer_s + QUEUE_S)
    }
}

impl Brain {
    /// How many bytes a second the line can bring, and after how many seconds an answer begins, as the
    /// page measures it. Say it whenever there are new numbers. From the first call on, detail follows the
    /// line.
    pub fn line_brings(&mut self, bytes_per_s: f32, answer_s: f32) {
        self.follow.answer_s = answer_s.clamp(0.0, 1.0);
        let new = self.follow.rate == 0.0;
        self.follow.rate = (bytes_per_s / (PAGE_BYTES as f32 * PACKED)).max(1.0);
        if new && self.settling {
            self.start_coarse();
        }
    }

    /// Is everything in view good enough to begin a flight?
    pub fn fit_to_fly(&self) -> bool {
        // Something must have come at all, and what it leads to must have been looked at.
        !self.jump && !self.is_too_low() && self.want_due.len() < 64 && self.good_enough() && self.stands_on_something() && self.lamps_light() && (self.follow.sky <= 1.0 || self.skyline.known())
    }

    /// Is the zone here there with at least its first group? In the first frames nobody knows yet that
    /// anything is missing.
    pub fn stands_on_something(&self) -> bool {
        self.zones_stand(0.0)
    }

    /// The same for all zones that begin within so many metres.
    pub(crate) fn zones_stand(&self, within: f32) -> bool {
        (0..self.places.len() as u32).filter(|&c| self.is_beside(c, within)).all(|c| {
            let content = self.places[c as usize].content as usize;
            let top = self.zones[content].top;
            let there = |id: u32| self.nodes[id as usize].is(ON);
            // From high above it isn't wanted at all.
            let near = self.soften(&self.soft, top.error * self.reach, NO_CAP) * BAND;
            // Nobody knows yet what stands in a closed one.
            self.closed[content] == 0 && (top.pages == 0 || box_dist(self.local(c), &top.bounds()) >= near || self.by_key.get(key(c, top.group)).is_some_and(there))
        })
    }

    /// Do the zones whose files aren't open look good enough from here? Their far shapes stand there, which are as
    /// wrong as the coarsest that they have. In the picture that may be what a flight begins with, and elsewhere
    /// what a sudden turn may show. Beyond `within` metres a far shape will always do.
    pub fn closed_are_fit(&self, within: f32) -> bool {
        (0..self.places.len()).all(|c| {
            let content = self.places[c].content as usize;
            if self.closed[content] == 0 {
                return true;
            }
            let (at, top) = (self.local(c as u32), self.zones[content].top);
            let b = self.in_its_cell(content);
            if box_dist(at, &b) > within {
                return true;
            }
            let px = self.cfg.limit_px * self.whole(top.error * self.reach) / box_dist(at, &b).max(1.5);
            let middle = std::array::from_fn(|k| (b[k] + b[k + 3]) * 0.5 - at[k]);
            let radius = 0.5 * len(std::array::from_fn(|k| b[k + 3] - b[k]));
            px < if self.sizes.in_view_soon(middle, radius, self.vel) { SLOW_PX } else { LADDER_PX }
        })
    }

    /// The box of a zone, no wider than its cell. What sticks out is little, and the box of its top group reaches so
    /// far that each neighbour would stand right here.
    fn in_its_cell(&self, content: usize) -> Box3 {
        let (b, half) = (self.zones[content].bounds, PITCH * 0.5);
        std::array::from_fn(|k| if k % 3 == 1 { b[k] } else { b[k].clamp(-half, half) })
    }

    /// While this is so, nothing is asked for but what one has to see to fly, as long as any of that is on its way.
    /// All else would take its share of the line and make the wait longer.
    pub fn only_to_fly(&mut self, only: bool) {
        self.follow.only = only;
    }

    /// How many times as much something counts that is wrong with an outline against the sky. For the wait until one can
    /// fly, and 1 after that: the picture wants all that is as wrong as this from the start, and lets go of nothing.
    pub fn sky_counts(&mut self, times: f32) {
        self.follow.sky = times;
    }

    /// Nothing gets finer while this is so.
    pub fn wait_for_zones(&mut self, waits: bool) {
        self.follow.waits = waits;
    }

    /// Is any of a ball in the picture? `c` as seen from the camera.
    pub fn sees_ball(&self, c: V3, radius: f32) -> bool {
        self.sizes.in_view_soon(c, radius, self.vel)
    }

    /// The kinds that aren't open, stand in the picture as it is now, and whose far shapes are wrong there by more than
    /// `share` of its height. The worst first. `errors`: by kind, how many metres its far shape is off.
    pub fn closed_in_view(&self, share: f32, errors: &[f32]) -> Vec<u32> {
        let mut found: Vec<(f32, u32)> = Vec::new();
        for (c, place) in self.places.iter().enumerate() {
            let content = place.content;
            if self.closed[content as usize] == 0 {
                continue;
            }
            let (at, b) = (self.local(c as u32), self.in_its_cell(content as usize));
            let error = errors.get(content as usize).copied().unwrap_or(0.0);
            let px = self.cfg.limit_px * self.whole(error * self.reach) / box_dist(at, &b).max(1.5);
            if px < share * self.rows[0] || !self.sizes.sees_box(std::array::from_fn(|k| b[k] - at[k % 3])) {
                continue;
            }
            match found.iter_mut().find(|f| f.1 == content) {
                Some(f) => f.0 = f.0.max(px),
                None => found.push((px, content)),
            }
        }
        found.sort_unstable_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        found.into_iter().map(|f| f.1).collect()
    }

    fn good_enough(&self) -> bool {
        let most = self.fly_px() * 1.02;
        self.stats.near_px.iter().chain(&self.stats.seen_px).all(|&px| px < most)
    }

    /// So many pixels may be wrong anywhere in view when flying begins.
    pub fn fly_px(&self) -> f32 {
        (self.rows[1] * FLY_SHARE).clamp(self.cfg.limit_px, SLOW_PX.max(self.cfg.limit_px))
    }

    /// What is wrong by more pixels than this goes before all else.
    pub(crate) fn hurry_px(&self) -> f32 {
        if self.follow.first { self.fly_px() } else { SLOW_PX }
    }

    /// The error in pixels that is wanted now. `Config::limit_px` at best.
    pub fn wanted_px(&self) -> f32 {
        self.cfg.limit_px * self.whole(1.0)
    }

    /// A reach as it would be if the line cost nothing.
    #[inline]
    pub(crate) fn whole(&self, reach: f32) -> f32 {
        reach * self.rows[0] / self.cfg.rows
    }

    pub(crate) fn start_coarse(&mut self) {
        // Where every place begins low already, the picture has all its rows from the start: one climb after the other would take twice as long.
        if self.follow.rate > 0.0 && !self.is_lean() {
            let seconds = FIRST_BYTES / (self.follow.rate * PAGE_BYTES as f32 * PACKED);
            (self.follow.down, self.follow.first) = (seconds.log2().clamp(0.0, self.most_down(true)), true);
        }
    }

    /// So many halvings a slow line may cost. The canvas may say its size after the line did.
    fn most_down(&self, first: bool) -> f32 {
        // What counts more against the sky has to be wanted at all.
        let finest = self.fly_px() / self.follow.sky.max(1.0);
        if first { (finest / self.cfg.limit_px).log2().clamp(0.0, MOST) } else { MOST }
    }

    /// A little coarser or finer, by how long the line has to go on for what waits.
    pub(crate) fn follow_line(&mut self) {
        let f = self.follow;
        if f.rate == 0.0 || self.jump {
            return;
        }
        let [view, all] = f.waiting.map(|n| n as f32 / f.rate);
        let late = (view / LATE_S).max(all / (LATE_S + self.cfg.lead_s));
        let step = if f.first {
            // What was asked for just now hasn't told yet what it leads to.
            let known = !f.waits && self.want_due.len() < 256 && (self.good_enough() || f.waiting[0] == 0);
            let fast = FINER[usize::from(self.moved > 0.0)];
            if known { -fast * (1.0 - view / FEW_S).max(0.0) } else { 0.0 }
        } else if self.moved == 0.0 {
            // Nobody flies on, so all of it will come.
            if view < FEW_S { -(1.0 + self.cfg.finer_per_s).log2() } else { 0.0 }
        } else if late > 1.0 {
            (1.0 + self.cfg.coarser_per_s).log2() * (late - 1.0).min(1.0)
        } else if late < 0.6 {
            -(1.0 + self.cfg.finer_per_s).log2()
        } else {
            0.0
        };
        self.follow.down = (f.down + step * self.dt).clamp(0.0, self.most_down(f.first));
        self.follow.first &= self.follow.down > 0.0;
    }
}

impl Follow {
    /// The next round of [`Brain::judge`] begins with the first node.
    pub(crate) fn judge_anew(&mut self) {
        (self.at, self.areas) = (0, [0.0; 2]);
    }
}

/// Seconds in which the whole picture is judged once.
const JUDGE_S: f32 = 0.5;

impl Brain {
    /// Judges some of what is drawn in each frame, for `Stats::rough`. Every spot of the land and of the
    /// zones' own things is shown by one group and lies under one finer group that isn't drawn there. If
    /// that one should be, or if the shown one lacks a texture, the spot is rough. Parts of models aren't
    /// judged, because nobody here knows where their copies stand.
    pub(crate) fn judge(&mut self) {
        let step = (self.nodes.len() as f32 * self.dt / JUDGE_S) as usize + 1;
        let end = (self.follow.at + step).min(self.nodes.len());
        for id in self.follow.at..end {
            let n = self.nodes[id];
            if n.is(ON) && n.is(USED) {
                // The skyline is only needed until one can fly, and as long as there is mist.
                if (self.follow.sky > 1.0 || self.mist.is_on()) && !n.is(FIXED) {
                    let (at, bx, content) = (self.local(n.cell), n.bx, self.places[n.cell as usize].content as usize);
                    if !self.costs[content].is_model(n.group) {
                        self.skyline.add(at, &bx);
                    }
                }
                if self.mist.is_on() && self.skyline.known() {
                    self.look_for_mist(id as u32);
                }
                let [rough, all] = if n.is(FIXED) { self.judge_zones(id as u32) } else { self.judge_group(id as u32) };
                self.follow.areas[0] += rough;
                self.follow.areas[1] += all;
            }
        }
        self.follow.at = end;
        if end == self.nodes.len() {
            if self.follow.sky > 1.0 || self.mist.is_on() {
                self.mist.done(self.skyline.known());
                self.skyline.done();
            }
            let [rough, all] = std::mem::take(&mut self.follow.areas);
            self.stats.rough = if all > 0.0 { rough / all } else { 0.0 };
            self.follow.at = 0;
        }
    }

    /// The share of the picture that something's ball covers.
    fn area(&self, at: V3, bx: &Box3) -> f32 {
        let c: V3 = std::array::from_fn(|k| (bx[k] + bx[k + 3]) * 0.5 - at[k]);
        let r = 0.5 * len(std::array::from_fn(|k| bx[k + 3] - bx[k]));
        if !self.sizes.in_view(c, r) {
            return 0.0;
        }
        let up = (self.cfg.fov_y * 0.5).tan();
        let away = (dot(c, c) - r * r).max(1.0e-3);
        (std::f32::consts::PI * r * r / (away * 4.0 * up * up * self.cfg.aspect)).min(1.0)
    }

    /// Far zones may wait in mist until no outline of theirs that has the sky behind it is wrong by more than `share` of
    /// the picture's height: see `mist.rs`. 0: none does. `errors`: by kind, how many metres its far shape is off.
    pub fn mist_over(&mut self, share: f32, errors: Vec<f32>) {
        self.mist = crate::mist::Mist::new(share, errors, self.places.len());
        self.mist.jumped(self.cam.cell, self.cam.m);
    }

    /// From the moment the player flies, mist only lifts.
    pub fn flies(&mut self, flies: bool) {
        self.mist.flies(flies);
    }

    /// Where the player waited, the cell of the first byte, and for 16 x 16 cells, row by row to the south, how much
    /// mist lies on the zone that stands there: 0 to 255. None if there is none anywhere.
    pub fn mist(&self) -> Option<(WorldPos, [i32; 2], crate::mist::Table)> {
        if !self.mist.is_on() {
            return None;
        }
        let first = self.mist.start.map(|c| c - crate::mist::AROUND);
        let (mut table, side) = (crate::mist::Table::default(), crate::mist::SIDE);
        for (i, place) in self.places.iter().enumerate() {
            let [x, z] = [0, 1].map(|k| place.origin.cell[k] - first[k]);
            if (0..side).contains(&x) && (0..side).contains(&z) {
                let at = (z * side + x) as usize;
                table[at / 16][at / 4 % 4] |= u32::from(self.mist.amount(i)) << (at % 4 * 8);
            }
        }
        Some((WorldPos { cell: self.mist.start, m: self.mist.eye }, first, table))
    }

    /// How a zone stands in the round, if it may have mist: not near by, and not so far off that it is part of a block.
    fn sight(&self, cell: u32) -> Option<Sight> {
        let place = &self.places[cell as usize];
        if (0..2).any(|k| (place.origin.cell[k] - self.mist.start[k]).abs() > crate::mist::AROUND) {
            return None;
        }
        let (at, bx) = (self.local(cell), self.in_its_cell(place.content as usize));
        let flat = |b: &Box3| std::array::from_fn(|k| if k % 3 == 1 { 0.0 } else { b[k] });
        let far = box_dist([at[0], 0.0, at[2]], &flat(&bx)) >= crate::mist::FROM_M;
        Sight::of(at, &bx).filter(|_| far)
    }

    pub(crate) fn lift_mist(&mut self) {
        if self.mist.is_on() {
            let sights: Vec<_> = (0..self.places.len() as u32).map(|c| self.sight(c)).collect();
            self.mist.step(self.dt, self.rows[0], &sights);
        }
        self.mist.here = self.cam.cell;
    }

    /// Tells the mist by how many pixels the outlines of something drawn are wrong, where the sky is behind them.
    fn look_for_mist(&mut self, id: u32) {
        let n = &self.nodes[id as usize];
        let px = |reach: f32, away: f32| self.cfg.limit_px * self.whole(reach) / away.max(1.5);
        let mut found: Vec<(u32, f32)> = Vec::new();
        if n.is(FIXED) {
            // Zones that show only their far shape.
            if id < self.supers {
                return;
            }
            for (_, &cell) in self.members[(id - self.supers) as usize].iter().enumerate().filter(|(bit, _)| n.kids_on >> bit & 1 == 0) {
                let content = self.places[cell as usize].content as usize;
                let (at, bx) = (self.local(cell), self.in_its_cell(content));
                if !self.mist.is_clear(cell as usize) && self.skyline.is_behind(at, &bx) {
                    let error = self.mist.errors.get(content).copied().unwrap_or(0.0);
                    found.push((cell, px(error * self.reach, box_dist(at, &bx))));
                }
            }
        } else if !self.mist.is_clear(n.cell as usize) {
            let a = &self.pages.assets[n.asset as usize];
            let (mut kid, count, at) = (a.kids, usize::from(a.kids_n), self.local(n.cell));
            let model = self.costs[self.places[n.cell as usize].content as usize].is_model(n.group);
            let nearest = if model { self.nearest(at, n.cell, n.group, false).near } else { 0.0 };
            let mut worst = 0.0f32;
            for bit in 0..count {
                let k = self.kid_lists.step(&mut kid, bit);
                // What stands on it isn't drawn at all before it comes, so it has no outline.
                if n.kids_on >> bit & 1 == 1 || !model && k.tier & MODEL != 0 {
                    continue;
                }
                let bx = k.bounds();
                let away = if k.tier & COPIES != 0 { box_dist(at, &bx).max(self.nearest(at, n.cell, k.group, false).near) } else { box_dist(at, &bx) };
                let wrong = px(self.reach_of(n.cell, &k, n.reach, n.cap).0, if model { nearest } else { away });
                if wrong > worst && (model || self.skyline.is_behind(at, &bx)) {
                    worst = wrong;
                }
            }
            if worst > 0.0 && (!model || self.has_sky_behind(at, n.cell, n.group, &n.bx)) {
                found.push((n.cell, worst));
            }
        }
        for (cell, px) in found {
            self.mist.wrong(cell as usize, px);
        }
    }

    /// Zones that show only their record.
    fn judge_zones(&self, id: u32) -> [f32; 2] {
        let mut sum = [0.0; 2];
        if id < self.supers {
            return sum;
        }
        let n = &self.nodes[id as usize];
        for (_, &cell) in self.members[(id - self.supers) as usize].iter().enumerate().filter(|(bit, _)| n.kids_on >> bit & 1 == 0) {
            let top = self.zones[self.places[cell as usize].content as usize].top;
            let (at, bx) = (self.local(cell), top.bounds());
            let area = self.area(at, &bx);
            let due = top.pages > 0 && box_dist(at, &bx) < self.soften(&self.soft, self.whole(top.error * self.reach), NO_CAP);
            sum = [sum[0] + if due { area } else { 0.0 }, sum[1] + area];
        }
        sum
    }

    fn judge_group(&self, id: u32) -> [f32; 2] {
        let n = &self.nodes[id as usize];
        let a = &self.pages.assets[n.asset as usize];
        let content = self.places[n.cell as usize].content;
        if self.costs[content as usize].is_model(n.group) || !self.looked_at(n) {
            return [0.0; 2];
        }
        let at = self.local(n.cell);
        let sure = self.sure(n);
        let away = box_dist(at, &n.bx);
        let mut tex = Walk::from(a.tex);
        let blurred = (0..a.tex_n).any(|_| {
            let t = self.tex_lists.next_block(&mut tex);
            let worn = t.tiles & crate::load::OWN == 0 || away < self.live[0];
            let due = !t.is_near() && t.tiles & SKY == 0 && worn && away < self.sharp_to(&t, self.stats.sharp).min(self.whole(n.reach));
            due && self.tiles.table.get(key(content, t.block)).is_none_or(|h| self.tiles.assets[h as usize].state != State::Live)
        });
        let (mut kid, count) = (a.kids, usize::from(a.kids_n));
        if count == 0 {
            let area = self.area(at, &n.bx);
            return [if blurred { area } else { 0.0 }, area];
        }
        let mut sum = [0.0; 2];
        for bit in 0..count {
            let k = self.kid_lists.step(&mut kid, bit);
            if n.kids_on >> bit & 1 == 1 || k.tier & MODEL != 0 {
                continue;
            }
            let bx = k.bounds();
            let area = self.area(at, &bx) / f32::from(k.parents.max(1));
            let (reach, cap) = self.reach_of(n.cell, &k, n.reach, n.cap);
            let far = self.soften(&self.soft, self.whole(reach), cap).min(self.seats.held(content, Needing::of(&k), tighter(n.tight)));
            let near = box_dist(at, &bx) < far;
            // A list of copies is due by its nearest clump, as in loading, or it would count as missing where none of them stand.
            let near = near && (k.tier & COPIES == 0 || self.nearest(at, n.cell, k.group, false).from(box_dist(at, &bx), far) < far);
            let rough = blurred || near && self.kid_seen(n, sure, bit as u32, [n.cell, k.group], &bx);
            sum = [sum[0] + if rough { area } else { 0.0 }, sum[1] + area];
        }
        sum
    }
}
