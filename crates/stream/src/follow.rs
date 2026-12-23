//! Lets the wanted detail follow the line.
//!
//! What comes late slides in where everybody sees it. So on a slow line it's better to want less: then
//! the whole picture is a little coarser, and what is wanted is there in time. After a jump the wanted
//! error starts at up to [`FLY_PX`], and one can fly as soon as all in view is that good. From there it
//! gets finer, but only while little is still on its way.
//!
//! It works by pretending that the canvas has fewer rows, see `slide_rows` in `steer.rs`, because
//! everything follows those already, the graphics card too.
//!
//! Without [`Brain::line_brings`] nothing of this happens.

use crate::brain::{Brain, FIXED, NO_CAP, ON, PAGE_BYTES, USED, key};
use crate::load::AT_LEAST;
use crate::meta::{BAND, MODEL, SKY};
use crate::pool::State;
use crate::pos::{Box3, PITCH, V3, box_dist, dot, len};
use crate::view::{axes_of, planes, sees};
use crate::seats::{Needing, tighter};

/// So many pixels may be wrong anywhere in view when flying begins, and so many are the most that a slow
/// line may cost.
pub const FLY_PX: f32 = 13.6;
/// Halvings from `Config::limit_px` to that.
const MOST: f32 = 3.0;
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
    /// Still on the way to the first picture with every detail.
    first: bool,
    /// Pages and tiles that were asked for or wait for it: those for what is in view, and all that are
    /// due or will be soon.
    pub waiting: [u32; 2],
    /// For [`Brain::judge`]: the next node, and what was found so far.
    at: usize,
    found: Found,
    /// What the last whole round found, if there was one since the last jump.
    fit: Option<Fit>,
    /// Seconds since that jump, and for how long the picture has been good enough.
    since_s: f32,
    good_s: f32,
    /// The four sides of the middle third of the picture, each way.
    middle: [V3; 4],
}

/// More pixels wrong than this counts as coarse when flying begins, and up to [`COARSE_SHARE`] of the picture
/// may be that. The share is counted high, for much of what is coarse lies behind something else: with 2% here
/// under 1% is seen as coarse. Textures don't count.
pub const COARSE_PX: f32 = 16.0;
pub const COARSE_SHARE: f32 = 0.02;
/// Seconds after a jump from which twice as much may be coarse, bit by bit: something hidden, asked for last, is
/// no reason to wait much longer.
const PATIENCE_S: [f32; 2] = [6.0, 10.0];
/// Seconds that all must have been good for. What has just come shows what else is missing.
const SURE_S: f32 = 0.5;
/// No shape in the middle third of the picture may be wrong by more than this, nor any zone's first shape
/// be missing by more, wherever one looks.
pub const FAR_OFF_PX: f32 = 64.0;
pub const OFF_SHARE: f32 = 0.0005;

/// One round over all that is drawn: areas as shares of the picture.
#[derive(Clone, Copy, Debug, Default)]
struct Found {
    /// What should be finer or lacks a texture.
    rough: f32,
    /// What of it is wrong by more than [`COARSE_PX`].
    coarse: f32,
    all: f32,
    off: f32,
    lacks: bool,
}

/// How far the picture is from good enough to fly.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Fit {
    /// The share of the picture that is wrong by more than [`COARSE_PX`] and will get better.
    pub coarse: f32,
    /// The same for [`FAR_OFF_PX`], in the middle of the picture.
    pub off: f32,
    /// Somewhere round the camera a zone shows only its record, though that is as wrong.
    pub lacks: bool,
}

/// Why one can't fly yet.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NotYet {
    /// Nobody has looked round since the last jump.
    Looking,
    /// No ground under the camera.
    Ground,
    /// A zone's first shape is missing somewhere round the camera.
    Lacks,
    /// Something in the middle of the picture is far off.
    Off,
    /// Too much of the picture is coarse.
    Coarse,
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

    /// Is the picture good enough to begin a flight?
    pub fn fit_to_fly(&self) -> bool {
        self.not_yet().is_none()
    }

    /// What is still in the way of that, the worst first.
    pub fn not_yet(&self) -> Option<NotYet> {
        // Something must have come at all, and what it leads to must have been looked at.
        let Some(fit) = self.fit().filter(|_| self.want_due.len() < 64) else { return Some(NotYet::Looking) };
        [
            (!self.stands_on_something(), NotYet::Ground),
            (fit.lacks, NotYet::Lacks),
            (fit.off > OFF_SHARE, NotYet::Off),
            (self.follow.good_s < SURE_S, NotYet::Coarse),
        ]
        .into_iter()
        .find_map(|(is, why)| is.then_some(why))
    }

    /// What the last whole look round found. `None` right after a jump.
    pub fn fit(&self) -> Option<Fit> {
        self.follow.fit.filter(|_| !self.jump)
    }

    /// Is the ground that is drawn under the camera there? Solid or not says nothing about it. No, until
    /// somebody has looked.
    pub fn has_ground(&self) -> bool {
        self.fit().is_some() && self.stands_on_something()
    }

    /// Is the zone here there with at least its first group? In the first frames nobody knows yet that
    /// anything is missing.
    pub fn stands_on_something(&self) -> bool {
        let here = |c: &u32| self.local(*c)[0].abs().max(self.local(*c)[2].abs()) <= PITCH * 0.5;
        (0..self.places.len() as u32).filter(here).all(|c| {
            let content = self.places[c as usize].content as usize;
            let top = self.zones[content].top;
            let there = |id: u32| self.nodes[id as usize].is(ON);
            // From high above it isn't wanted at all.
            let near = self.soften(&self.soft, top.error * self.reach, NO_CAP) * BAND;
            // Nobody knows yet what stands in a closed one.
            self.closed[content] == 0 && (top.pages == 0 || box_dist(self.local(c), &top.bounds()) >= near || self.by_key.get(key(c, top.group)).is_some_and(there))
        })
    }

    fn good_enough(&self) -> bool {
        self.stats.near_px.iter().chain(&self.stats.seen_px).all(|&px| px < FLY_PX * 1.02)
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
        if self.follow.rate > 0.0 {
            let seconds = FIRST_BYTES / (self.follow.rate * PAGE_BYTES as f32 * PACKED);
            (self.follow.down, self.follow.first) = (seconds.log2().clamp(0.0, MOST), true);
        }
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
            let known = self.want_due.len() < 256 && (self.good_enough() || f.waiting[0] == 0);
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
        self.follow.down = (f.down + step * self.dt).clamp(0.0, MOST);
        self.follow.first &= self.follow.down > 0.0;
    }
}

/// Seconds in which the whole picture is judged once, and while somebody waits to fly.
const JUDGE_S: [f32; 2] = [0.5, 0.1];

impl Brain {
    /// Judges some of what is drawn in each frame, for `Stats::rough`. Every spot of the land and of the
    /// zones' own things is shown by one group and lies under one finer group that isn't drawn there. If
    /// that one should be, or if the shown one lacks a texture, the spot is rough. A model counts once,
    /// where its nearest copies stand.
    pub(crate) fn judge(&mut self) {
        if self.jump {
            (self.follow.at, self.follow.found, self.follow.fit) = (0, Found::default(), None);
            (self.follow.since_s, self.follow.good_s) = (0.0, 0.0);
            return;
        }
        let f = &mut self.follow;
        f.since_s += self.dt;
        let may = COARSE_SHARE * (1.0 + ((f.since_s - PATIENCE_S[0]) / (PATIENCE_S[1] - PATIENCE_S[0])).clamp(0.0, 1.0));
        let good = f.fit.is_some_and(|f| f.coarse <= may && f.off <= OFF_SHARE && !f.lacks);
        f.good_s = if good { f.good_s + self.dt } else { 0.0 };
        if self.follow.at == 0 {
            let third = 2.0 * ((self.cfg.fov_y * 0.5).tan() / 3.0).atan();
            self.follow.middle = planes(axes_of(self.sizes.dir()), self.cfg.aspect, third);
        }
        let step = (self.nodes.len() as f32 * self.dt / JUDGE_S[usize::from(self.follow.good_s < SURE_S)]) as usize + 1;
        let end = (self.follow.at + step).min(self.nodes.len());
        for id in self.follow.at..end {
            let n = self.nodes[id];
            if n.is(ON) && n.is(USED) {
                let mut found = std::mem::take(&mut self.follow.found);
                if n.is(FIXED) { self.judge_zones(id as u32, &mut found) } else { self.judge_group(id as u32, &mut found) };
                self.follow.found = found;
            }
        }
        self.follow.at = end;
        if end == self.nodes.len() {
            let f = std::mem::take(&mut self.follow.found);
            let share = |of: f32| if f.all > 0.0 { of / f.all } else { 0.0 };
            self.stats.rough = share(f.rough);
            self.follow.fit = Some(Fit { coarse: share(f.coarse), off: share(f.off), lacks: f.lacks });
            self.follow.at = 0;
        }
    }

    /// The share of the picture that something's ball covers.
    fn area(&self, at: V3, bx: &Box3) -> f32 {
        let (c, r) = ball(at, bx);
        self.area_of(c, r)
    }

    /// The same for a ball at `c`, seen from the camera.
    fn area_of(&self, c: V3, r: f32) -> f32 {
        if !self.sizes.in_view(c, r) {
            return 0.0;
        }
        let up = (self.cfg.fov_y * 0.5).tan();
        let away = (dot(c, c) - r * r).max(1.0e-3);
        (std::f32::consts::PI * r * r / (away * 4.0 * up * up * self.cfg.aspect)).min(1.0)
    }

    /// How many pixels wrong something is as long as what reaches so far isn't there. As loading counts it.
    fn off(&self, reach: f32, away: f32) -> f32 {
        self.cfg.limit_px * self.whole(reach) / away.max(AT_LEAST)
    }

    /// The part of a ball, `away` from the camera, that is near enough to be wrong by more than `px`. The nearest corner
    /// alone would say that all the ground is wrong as soon as one stands on it.
    fn part_off(&self, reach: f32, away: f32, r: f32, px: f32) -> f32 {
        let until = self.cfg.limit_px * self.whole(reach) / px;
        ((until - away.max(AT_LEAST)) / (2.0 * r).max(0.1)).clamp(0.0, 1.0)
    }

    /// Zones that show only their record.
    fn judge_zones(&self, id: u32, found: &mut Found) {
        if id < self.supers {
            return;
        }
        let n = &self.nodes[id as usize];
        for (_, &cell) in self.members[(id - self.supers) as usize].iter().enumerate().filter(|(bit, _)| n.kids_on >> bit & 1 == 0) {
            let top = self.zones[self.places[cell as usize].content as usize].top;
            let (at, bx) = (self.local(cell), top.bounds());
            let area = self.area(at, &bx);
            let (away, reach) = (box_dist(at, &bx), top.error * self.reach);
            let due = top.pages > 0 && away < self.soften(&self.soft, self.whole(reach), NO_CAP);
            found.add(area, due, f32::from(u8::from(due && self.off(reach, away) > COARSE_PX)));
            found.lacks |= due && self.off(reach, away) > FAR_OFF_PX;
        }
    }

    fn judge_group(&self, id: u32, found: &mut Found) {
        let n = &self.nodes[id as usize];
        let a = &self.pages.assets[n.asset as usize];
        let content = self.places[n.cell as usize].content;
        if !self.looked_at(n) {
            return;
        }
        let at = self.local(n.cell);
        // A model's box holds all its copies. The nearest ones say how large it is in the picture.
        let model = self.costs[content as usize].is_model(n.group);
        let copies = if model { self.nearest_copies(at, content, n.group) } else { None };
        if model && copies.is_none() {
            return;
        }
        let far_off = |bx: &Box3| copies.map_or_else(|| box_dist(at, bx), |(c, r)| (len(c) - r).max(0.0));
        let area_of = |bx: &Box3| copies.map_or_else(|| self.area(at, bx), |(c, r)| self.area_of(c, r));
        let sure = self.sure(n);
        let away = far_off(&n.bx);
        let mut tex = a.tex;
        let mut blurred = false;
        for i in 0..usize::from(a.tex_n) {
            let t = self.tex_lists.step(&mut tex, i);
            let due = !t.is_near() && t.tiles & SKY == 0 && away < (t.reach * self.stats.sharp).min(self.whole(n.reach));
            if due && self.tiles.table.get(key(content, t.block)).is_none_or(|h| self.tiles.assets[h as usize].state != State::Live) {
                blurred = true;
            }
        }
        let (mut kid, count) = (a.kids, usize::from(a.kids_n));
        if count == 0 {
            found.add(area_of(&n.bx), blurred, 0.0);
            return;
        }
        for bit in 0..count {
            let k = self.kid_lists.step(&mut kid, bit);
            if n.kids_on >> bit & 1 == 1 || k.tier & MODEL != 0 && !model {
                continue;
            }
            let bx = k.bounds();
            let area = area_of(&bx) / f32::from(k.parents.max(1)) / if model { count as f32 } else { 1.0 };
            let (reach, cap) = self.reach_of(&k, n.reach, n.cap);
            let far = self.soften(&self.soft, self.whole(reach), cap).min(self.seats.held(content, Needing::of(&k), tighter(n.tight)));
            let away = far_off(&bx);
            let due = away < far && self.kid_seen(n, sure, bit as u32, n.cell, &bx);
            // While the line is slow, detail is held back and less is due. But what one sees is as wrong as it is.
            let held = away < self.seats.held(content, Needing::of(&k), tighter(n.tight));
            let shape = if held { k.error * self.reach } else { 0.0 };
            let (c, r) = copies.unwrap_or_else(|| ball(at, &bx));
            found.add(area, blurred || due, self.part_off(shape, away, r, COARSE_PX));
            if area > 0.0 && sees(&self.follow.middle, c, r) {
                found.off += area * self.part_off(shape, away, r, FAR_OFF_PX);
            }
        }
    }
}

impl Found {
    fn add(&mut self, area: f32, rough: bool, coarse: f32) {
        self.all += area;
        self.rough += if rough { area } else { 0.0 };
        self.coarse += area * coarse;
    }
}

/// The ball round a box, seen from `at`.
fn ball(at: V3, bx: &Box3) -> (V3, f32) {
    (std::array::from_fn(|k| (bx[k] + bx[k + 3]) * 0.5 - at[k]), 0.5 * len(std::array::from_fn(|k| bx[k + 3] - bx[k])))
}
