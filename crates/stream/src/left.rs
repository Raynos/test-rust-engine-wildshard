//! What should stand in the picture and isn't drawn at all. A store or a list that is full may make things coarser, never leave them out.
//! Land always has a coarser shape in its place, and so has a zone that isn't open yet. Large copies that end at a distance of their own have
//! none: `Costs::staying`. Those of open zones are looked through here, a few groups in each frame, and counted by why they are missing.

use crate::brain::{Brain, ON, UNSEEN, key};
use crate::fulls::LARGE;
use crate::pool::State;
use crate::pos::{len, sub};

/// So many groups are looked at in a frame.
const A_FRAME: u32 = 1_500;
/// A copy counts as standing up to this share of the distance at which the last one is gone: further out it is thin, or grows just now.
const STANDS: f32 = 0.8;
/// And if it is at least so many pixels wide.
const SEEN_PX: f32 = 1.5;
/// See `LARGE_DOTS` in the shaders.
const LARGE_DOTS: f32 = 6.4;

/// Copies in view that aren't drawn.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Left {
    /// Nobody has asked for them.
    pub unasked: u32,
    /// Their page is on its way.
    pub coming: u32,
    /// It is here, but isn't drawn yet: something coarser has to come first, or there is no seat.
    pub held: u32,
    /// The card's list of triangles had no room for them.
    pub no_room: u32,
    /// The three kinds of thing that most are missing of: the content, the number of the model in it, and how many.
    pub most: [[u32; 3]; 3],
}

impl Left {
    pub fn all(&self) -> u32 {
        self.unasked + self.coming + self.held + self.no_room
    }
}

/// Where the round is, and what it has found so far.
#[derive(Default)]
pub(crate) struct Round {
    cell: u32,
    group: u32,
    found: Left,
    by: Vec<[u32; 3]>,
    /// About how large each model of this kind of zone is: `Costs::balls`.
    balls: (Option<u32>, Vec<f32>),
    /// The last whole one.
    was: Left,
}

impl Brain {
    /// What the last whole round found. A round begun before a jump or a turn counts too: at rest the next one is right.
    pub fn left_out(&self) -> Left {
        self.left.was
    }

    /// Goes on with the round. `full_from`: the rank from which the card leaves copies out, 0 if none: `ws_rank_near` in the shaders.
    pub fn look_for_left(&mut self, full_from: u32) {
        // Over so many dots a copy always comes, in its coarsest form at least: `ws_large_ranks`.
        let large = ((4.0 * (1.0 + self.rows[0] / (0.5 * self.cfg.fov_y).tan() / (10.0 * LARGE_DOTS)).log2()) as u32 + 1) * 2;
        let full_from = if full_from > 0 { full_from.max(large) } else { 0 };
        let (mut r, mut work) = (std::mem::take(&mut self.left), 0);
        while work < A_FRAME {
            let Some(place) = self.places.get(r.cell as usize) else {
                r.by.sort_unstable_by_key(|b| std::cmp::Reverse(b[2]));
                for (to, by) in r.found.most.iter_mut().zip(&r.by) {
                    *to = *by;
                }
                r = Round { was: r.found, balls: r.balls, ..Round::default() };
                break;
            };
            let costs = &self.costs[place.content as usize];
            // A zone that isn't open shows its far shape, with all that stands on it.
            let open = || self.by_key.get(key(r.cell, self.zones[place.content as usize].top.group)).is_some_and(|id| self.nodes[id as usize].is(ON));
            if r.group as usize >= costs.groups.len() || r.group == 0 && !open() {
                (r.cell, r.group) = (r.cell + 1, 0);
                work += 1;
                continue;
            }
            let (cell, group) = (r.cell, r.group);
            r.group += 1;
            let g = costs.groups[group as usize];
            if g.clumps == 0 || !self.staying[place.content as usize].get(group as usize).is_some_and(|s| *s > 0.0) {
                continue; // nothing to look at, and there are many
            }
            work += 1;
            if r.balls.0 != Some(place.content) {
                r.balls = (Some(place.content), costs.balls());
            }
            let node = self.by_key.get(key(cell, group)).map(|id| &self.nodes[id as usize]);
            // What hides behind other things isn't loaded, and nobody misses it.
            let on = node.is_some_and(|n| n.is(ON));
            if node.is_some_and(|n| n.is(UNSEEN)) || on && full_from == 0 {
                continue;
            }
            let at = self.local(cell);
            let mut lost = 0.0;
            for c in costs.clumps.iter().skip(g.first_clump as usize).take(usize::from(g.clumps)).filter(|c| c.gone_at > 0.0 && c.rides == 0 && r.balls.1[c.curve as usize] * c.big.exp2() >= LARGE) {
                let to = sub(c.at, at);
                let away = (len(to) - c.radius).max(1.0);
                let wide = r.balls.1[c.curve as usize] * c.big.exp2();
                let px = 2.0 * wide / away * 0.5 * self.rows[0] / (0.5 * self.cfg.fov_y).tan();
                let rank = (4.0 * (1.0 + away / (10.0 * wide).max(1e-3)).log2()) as u32 * 2 + 1;
                if on && rank < full_from {
                    continue;
                }
                if len(to) + c.radius < STANDS * c.gone_at.min(if c.thin_from > 0.0 { c.thin_from / STANDS } else { f32::MAX }) && px >= SEEN_PX && self.sizes.in_view(to, c.radius) {
                    lost += c.count;
                    match r.by.iter_mut().find(|b| b[..2] == [place.content, c.curve]) {
                        Some(b) => b[2] += c.count as u32,
                        None => r.by.push([place.content, c.curve, c.count as u32]),
                    }
                }
            }
            if lost > 0.0 {
                let why = match node.map(|n| self.pages.assets[n.asset as usize].state) {
                    _ if on => &mut r.found.no_room,
                    None => &mut r.found.unasked,
                    Some(State::Live) => &mut r.found.held,
                    Some(_) => &mut r.found.coming,
                };
                *why += lost as u32;
            }
        }
        self.left = r;
    }
}
