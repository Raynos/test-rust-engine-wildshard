//! Lets go of the player after a jump as soon as all is there right round them, whatever is still missing further off.
//!
//! [`Brain::fit_to_fly`] asks for the whole view. Where the pools are too small for all that the place wants, far pieces
//! wait for ever, and the view is never that good. So this is a second way, not another measure for the first one.
//!
//! It only looks at what is near, and asks the same questions as the streamer: would it be drawn at the detail that the
//! steering allows now, and by how many pixels is the picture wrong without it? In every direction, as one turns at once.

use crate::brain::{Brain, FIXED, ON, Sabotage, UNSEEN, USED, key};
use crate::load::{BLUR_COUNTS, LADDER_PX};
use crate::meta::{COPIES, MODEL, PICTURE, SKY, WHOLE};
use crate::nearest::Least;
use crate::pool::State;
use crate::pos::{Box3, PITCH, V3, box_dist, len};
use crate::runs::Walk;
use crate::seats::{Needing, tighter};
use crate::wheel::NONE;

/// Nothing is wrong by less than this on the ground at one's feet: as in `Brain::score`.
const AT_LEAST: f32 = 1.5;
/// So many seconds after the floor came somebody may still be held because what is near gets finer or sharper.
pub(crate) const LUMPS_S: f64 = 2.0;
/// So many zones can be near at most: four meet at a corner. With more nobody is let go.
const ZONES: usize = 8;
/// A pool that is needed for so much of its limit brings nothing that isn't worth more than what is there.
const FULL: f32 = 0.98;

impl Brain {
    /// Is everything within so many metres there, all round? Without a floor of its zone it is never true, but solid
    /// shapes are none of this one's business: whoever walks before they are there is held by them.
    ///
    /// Cheap while it is false: what was missing in the frame before is asked for first.
    pub fn stands_near(&mut self, within: f32) -> bool {
        if self.jump || !self.zones_stand(within) {
            self.floor_at = f64::INFINITY;
            return false;
        }
        self.floor_at = self.floor_at.min(self.now);
        // Where detail has just begun low all of it is there at once, and a second later there is more. For that nobody waits long.
        if self.now - self.floor_at < LUMPS_S && self.is_still_low() && self.coarsest_near(within) >= self.fly_px() * 1.02 {
            return false;
        }
        // And while it grows, something finer is always just on its way. So from then on what it began with is enough, and
        // everywhere a surface that is blurred: a city's pictures take half a minute.
        self.long_here = self.now - self.floor_at >= LUMPS_S;
        self.soft_near = if self.arrive.grows && self.long_here { self.soft_at(self.arrive.began.max(self.down)) } else { self.soft };
        if self.lacking != NONE && self.lacks(self.lacking, within) {
            return false;
        }
        self.lacking = self.first_lacking(within).unwrap_or(NONE);
        self.lacking == NONE && self.lamps_light()
    }

    /// Is the picture of its lamps all there in the zone one stands in? No shader reads it before that, and what they light is dark:
    /// see [`crate::meta::WHOLE`]. True where there is none, and as long as the group that brings it isn't there.
    pub(crate) fn lamps_light(&self) -> bool {
        let mut here = (0..self.places.len() as u32).filter(|&c| self.is_beside(c, 0.0));
        self.cfg.sabotage == Sabotage::LampsWait || here.all(|c| {
            let content = self.places[c as usize].content;
            let Some(id) = self.by_key.get(key(c, self.zones[content as usize].top.group)) else { return true };
            let n = &self.nodes[id as usize];
            if !n.is(ON) || n.asset == NONE {
                return true;
            }
            let a = &self.pages.assets[n.asset as usize];
            let mut at = Walk::from(a.tex);
            (0..a.tex_n).map(|_| self.tex_lists.next_block(&mut at)).all(|t| t.is_near() || t.tiles & WHOLE == 0 || self.tile_block(content, t.block).is_some())
        })
    }

    /// By how many pixels the coarsest thing is wrong that stands within so many metres, all round, against full detail: what it
    /// lacks may not be wanted here at all.
    pub fn coarsest_near(&self, within: f32) -> f32 {
        let mut most = 0.0f32;
        for n in self.nodes.iter().filter(|n| n.is(USED) && n.is(ON) && !n.is(FIXED)) {
            let a = &self.pages.assets[n.asset as usize];
            let at = self.local(n.cell);
            if !a.has_record || box_dist(at, &n.bx) > within {
                continue;
            }
            let (mut kid, mut chunk, mut off) = (a.kids, 0, !n.kids_on & u32::MAX.checked_shr(32 - u32::from(a.kids_n)).unwrap_or(0));
            while off != 0 {
                let bit = off.trailing_zeros();
                off &= off - 1;
                let k = self.kid_lists.forward(&mut kid, &mut chunk, bit);
                let eye = box_dist(at, &k.bounds());
                if k.error < self.cfg.finest || eye > within {
                    continue;
                }
                let least = if k.tier & (MODEL | COPIES) != 0 { self.nearest(at, n.cell, k.group, false) } else { Least::BOX };
                let away = eye.max(least.near);
                let reach = self.reach_of(n.cell, &k, n.reach, n.cap).0;
                if away <= within && away < reach && least.until < 0.0 {
                    most = most.max(self.px(reach, away));
                }
            }
        }
        most
    }

    /// For looking into a wait: what is still missing, in words.
    pub fn lacks_near_by(&self, within: f32) -> String {
        let Some(id) = self.first_lacking(within) else { return format!("nothing, floors {}", self.zones_stand(within)) };
        let n = &self.nodes[id as usize];
        let a = &self.pages.assets[n.asset as usize];
        let away = box_dist(self.local(n.cell), &n.bx);
        let (px, shows) = (self.px(n.reach, away), self.far(&self.soft, [n.reach, n.cap], !n.is(UNSEEN)));
        format!(
            "group {} of zone {}, pictures alone {}, {away:.1} m off, {px:.0} px, shows within {shows:.0} m, on {}, unseen {}, {:?}, linked {} of {}, room for {} less, detail {:.2}, waiting {}, full {:.2?}",
            n.group, n.cell, n.is(ON) && self.lacks_pictures(n, self.local(n.cell), away, within), n.is(ON), n.is(UNSEEN), a.state, n.linked, n.need, self.stats.no_room, self.stats.quality, self.stats.queued + self.stats.in_flight, self.stats.full
        )
    }

    /// The first group that is missing or that something finer is missing from.
    fn first_lacking(&self, within: f32) -> Option<u32> {
        let (mut cells, mut n) = ([NONE; ZONES], 0);
        for c in (0..self.places.len() as u32).filter(|&c| self.is_beside(c, within)) {
            *cells.get_mut(n)? = c;
            n += 1;
        }
        let cells = &cells[..n];
        for (i, &word) in self.occupied.iter().enumerate() {
            let mut rest = word;
            while rest != 0 {
                let id = i as u32 * 64 + rest.trailing_zeros();
                rest &= rest - 1;
                if cells.contains(&self.nodes[id as usize].cell) && self.lacks(id, within) {
                    return Some(id);
                }
            }
        }
        None
    }

    /// Is the camera over this zone, or no further than so many metres beside it?
    pub(crate) fn is_beside(&self, cell: u32, within: f32) -> bool {
        let at = self.local(cell);
        at[0].abs().max(at[2].abs()) <= PITCH * 0.5 + within
    }

    /// Should a group be drawn and isn't, or does it lack something finer or a picture that should be there?
    fn lacks(&self, id: u32, within: f32) -> bool {
        let n = &self.nodes[id as usize];
        if !n.is(USED) || n.is(FIXED) || n.asset == NONE {
            return false;
        }
        let at = self.local(n.cell);
        let eye = box_dist(at, &n.bx);
        // Its finer groups lie in its box.
        if eye > within {
            return false;
        }
        let least = self.nearest(at, n.cell, n.group, false);
        if !n.is(ON) {
            return self.is_wrong_without(at, &n.bx, (eye, least), [n.reach, n.cap, self.held(n)], !n.is(UNSEEN), within);
        }
        let a = &self.pages.assets[n.asset as usize];
        if !a.has_record {
            return false;
        }
        let content = self.places[n.cell as usize].content;
        let (sure, tight) = (self.sure(n), tighter(n.tight));
        let mut pending = !n.kids & u32::MAX.checked_shr(32 - u32::from(a.kids_n)).unwrap_or(0);
        let (mut kid, mut chunk) = (a.kids, 0);
        while pending != 0 {
            let bit = pending.trailing_zeros();
            pending &= pending - 1;
            let k = self.kid_lists.forward(&mut kid, &mut chunk, bit);
            let bx = k.bounds();
            let eye = box_dist(at, &bx);
            // Those that have a node are looked at by themselves, and so is one that hangs from others too.
            if k.error < self.cfg.finest || eye > within {
                continue;
            }
            let least = if k.tier & (MODEL | COPIES) != 0 { self.nearest(at, n.cell, k.group, false) } else { Least::BOX };
            let (reach, cap) = self.reach_of(n.cell, &k, n.reach, n.cap);
            let held = self.seats.held(content, Needing::of(&k), tight);
            let seen = self.kid_seen(n, sure, bit, [n.cell, k.group], &bx);
            if self.is_wrong_without(at, &bx, (eye, least), [reach, cap, held], seen, within)
                && self.by_key.get(key(n.cell, k.group)).is_none_or(|id| !self.nodes[id as usize].is(ON))
            {
                return true;
            }
        }
        self.lacks_pictures(n, at, eye.max(least.near), within)
    }

    /// The same for its textures and its near pages, but only in the picture: behind one a surface may be plain for a while.
    fn lacks_pictures(&self, n: &crate::brain::Node, at: V3, away: f32, within: f32) -> bool {
        let a = &self.pages.assets[n.asset as usize];
        // Where the pools are full it may never come, and the painted look is all there will be. Shapes are worth waiting for.
        if self.long_here || away > within || n.is(UNSEEN) || !self.is_in_picture(at, &n.bx) || self.fullest(6) > FULL {
            return false;
        }
        let shown = self.shown_at(n);
        if shown <= self.live[1] && self.lacks_near(n, shown) && self.waits_for_near(n, shown) && self.px(self.live[1].min(n.reach), away) >= self.fly_px() * 1.02 {
            return true;
        }
        // Where the textures find no room, waiting brings none.
        if self.stats.no_room > 0 {
            return false;
        }
        let (content, mut tex) = (self.places[n.cell as usize].content, Walk::from(a.tex));
        (0..a.tex_n).any(|_| {
            let t = self.tex_lists.next_block(&mut tex);
            if t.is_near() || t.tiles & SKY != 0 {
                return false;
            }
            let kept = self.sharp_to(&t, self.stats.sharp);
            if kept <= 0.0 {
                return false;
            }
            let reach = (kept * self.line_share).min(n.reach);
            let shows = self.soften(&self.soft_near, reach, n.cap).min(self.held_worn(n, t.tiles & PICTURE != 0));
            let there = || self.tiles.table.get(key(content, t.block)).is_some_and(|t| self.tiles.assets[t as usize].state == State::Live);
            away < shows && self.px(reach, away) * BLUR_COUNTS >= self.fly_px() * 1.02 && !there()
        })
    }

    /// Should something be drawn now, by its distance and by the detail that is allowed, and is the picture wrong without it
    /// by more than what a flight may begin with? Where nobody looks, by more than what a sudden turn may show: that comes
    /// before everything else, and what is finer may wait behind the whole picture for ever.
    fn is_wrong_without(&self, at: V3, bx: &Box3, (eye, least): (f32, Least), [reach, cap, held]: [f32; 3], seen: bool, within: f32) -> bool {
        let away = eye.max(least.near);
        away <= within
            && least.until < 0.0
            && away < self.far(&self.soft_near, [reach, cap], seen).min(held)
            && self.px(reach, away) >= if seen && self.is_in_picture(at, bx) { self.fly_px() * 1.02 } else { LADDER_PX }
    }

    fn px(&self, reach: f32, away: f32) -> f32 {
        self.cfg.limit_px * self.whole(reach) / away.max(AT_LEAST)
    }

    fn is_in_picture(&self, at: V3, bx: &Box3) -> bool {
        let middle: V3 = std::array::from_fn(|k| (bx[k] + bx[k + 3]) * 0.5 - at[k]);
        self.sizes.in_view_soon(middle, 0.5 * len(std::array::from_fn(|k| bx[k + 3] - bx[k])), self.vel)
    }
}
