//! Room for the tables of zone files: materials, models, plants and all else that isn't a page or
//! a tile. A world can have any number of kinds of zone, so their tables can't all stay. The card
//! has a fixed number of seats, and the nearest kinds sit in them.
//!
//! There are two rungs. Everything a file draws needs a [`LIGHT`] seat: what its land wears.
//! Copies of models, and what stands or moves in a zone, need a [`FULL`] seat as well. These are
//! far heavier, so there are fewer.
//!
//! A seat belongs to a file, not to a place: a hundred copies of a zone share one. How near a
//! file is goes by the nearest of its places, seen from all of the next few seconds' way. The
//! farthest files that still have a seat are drawn less and less far out, until nothing of them is
//! left. Only then can their seat go to another, once the card has finished with it.

use crate::brain::{Brain, COPIES, FIXED, MOST_PACE, Node, Sabotage, TILE_MARK, USED};
use crate::costs::Costs;
use crate::pool::{Slots, State};
use crate::pos::{path_dist, scale};

/// What a file's land wears: materials, textures, and the list of its tiles.
pub const LIGHT: usize = 0;
/// Models and their parts, plants, lamps, movers, solid shapes, final colours, and costs.
pub const FULL: usize = 1;
pub const RUNGS: usize = 2;

/// Tables that may be on their way at once.
const COMING: [u32; RUNGS] = [16, 4];
/// A sweep over all places takes so many frames.
const SWEEP: usize = 4;
/// Up to this share of the distance at which seats run out, nothing is held back. At the second
/// one a file has gone, which leaves the rest of the way for tables to load.
const FREE_TO: f32 = 0.5;
const GONE_AT: f32 = 0.95;
/// A group is held to a little less than its coarser one, so that that one always comes first.
const TIGHTER: f32 = 0.98;
/// Loading goes so much further out than drawing.
const LOADS_TO: f32 = 1.1;
/// While seats are short, nothing sleeps longer than this share of that distance: limits move.
const LOOK_AGAIN: f32 = 0.03;

/// Tables to load into a seat, or a seat that is empty from this frame on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Seat {
    pub content: u32,
    /// [`LIGHT`] or [`FULL`].
    pub rung: u8,
    pub seat: u16,
}

#[derive(Clone, Copy, PartialEq)]
enum Is {
    Out,
    Coming,
    In,
}

/// One file, on one rung.
#[derive(Clone, Copy)]
struct Sitter {
    is: Is,
    /// Among the nearest, so it should have a seat.
    chosen: bool,
    tries: u8,
    seat: u16,
    /// Groups on that need it.
    on: u32,
    /// Metres within which its groups may be drawn.
    held: f32,
    not_before: f64,
}

struct Rung {
    slots: Slots,
    of: Vec<Sitter>,
    coming: u32,
    /// Chosen, and without a seat.
    missing: u32,
    /// How near the nearest file is that finds no seat.
    edge: f32,
}

pub(crate) struct Seats {
    /// `None`: all tables are always there.
    rungs: [Option<Rung>; RUNGS],
    /// By file: how near it comes. What the last sweep found, and this one so far.
    near: Vec<f32>,
    next: Vec<f32>,
    order: Vec<u32>,
    at: usize,
    pub asks: Vec<Seat>,
    pub gone: Vec<Seat>,
    filled: Vec<Seat>,
}

impl Seats {
    pub fn new(seats: [u32; RUNGS], contents: usize) -> Self {
        let out = Sitter { is: Is::Out, chosen: false, tries: 0, seat: 0, on: 0, held: f32::MAX, not_before: 0.0 };
        let rungs = seats.map(|n| {
            (n > 0).then(|| Rung { slots: Slots::new(n), of: vec![out; contents], coming: 0, missing: 0, edge: f32::MAX })
        });
        let files = if rungs.iter().any(Option::is_some) { contents } else { 0 };
        let most = seats.iter().sum::<u32>() as usize;
        Self {
            rungs,
            near: vec![f32::MAX; files],
            next: vec![f32::MAX; files],
            order: (0..files as u32).collect(),
            at: 0,
            asks: Vec::with_capacity(most),
            gone: Vec::with_capacity(most),
            filled: Vec::with_capacity(most),
        }
    }

    fn sitter(&self, rung: usize, content: u32) -> Option<&Sitter> {
        Some(&self.rungs[rung].as_ref()?.of[content as usize])
    }

    /// Are the tables there that this file's land needs, or its copies?
    #[inline]
    pub fn ready(&self, content: u32, copies: bool) -> bool {
        let is_in = |rung| self.sitter(rung, content).is_none_or(|s| s.is == Is::In);
        is_in(LIGHT) && (!copies || is_in(FULL))
    }

    /// Metres within which something of this file may be drawn.
    #[inline]
    pub fn held(&self, content: u32, copies: bool, tight: f32) -> f32 {
        let of = |rung| self.sitter(rung, content).map_or(f32::MAX, |s| s.held);
        let held = if copies { of(LIGHT).min(of(FULL)) } else { of(LIGHT) };
        if held == f32::MAX { held } else { held * tight }
    }

    /// The longest that something may sleep, in metres.
    #[inline]
    pub fn nap(&self, copies: bool) -> f32 {
        let of = |rung: usize| self.rungs[rung].as_ref().map_or(f32::MAX, |r| r.edge);
        let edge = if copies { of(LIGHT).min(of(FULL)) } else { of(LIGHT) };
        if edge == f32::MAX { edge } else { (edge * LOOK_AGAIN).max(1.0) }
    }

    /// Something that needs tables was turned on, or off.
    pub fn count(&mut self, content: u32, copies: bool, on: bool) {
        for r in self.rungs[..if copies { RUNGS } else { FULL }].iter_mut().flatten() {
            let s = &mut r.of[content as usize];
            s.on = if on { s.on + 1 } else { s.on - 1 };
        }
    }

    /// Which files should sit, and how far out each may still be drawn.
    fn choose(&mut self) {
        for r in self.rungs.iter_mut().flatten() {
            let seats = r.slots.all();
            // A few seats stay over for files that are on their way in or out.
            let most = seats - (seats / 16 + 1).min(seats - 1);
            r.edge = f32::MAX;
            if self.order.len() > most {
                let near = &self.near;
                self.order.select_nth_unstable_by(most, |&a, &b| near[a as usize].total_cmp(&near[b as usize]).then(a.cmp(&b)));
                r.edge = self.near[self.order[most] as usize];
            }
            r.missing = 0;
            for (i, &c) in self.order.iter().enumerate() {
                let s = &mut r.of[c as usize];
                s.chosen = i < most;
                s.held = match self.near[c as usize] / r.edge {
                    _ if r.edge == f32::MAX => f32::MAX,
                    // More files than seats, right here.
                    _ if r.edge <= 0.0 => if s.chosen { f32::MAX } else { 0.0 },
                    share if share <= FREE_TO => f32::MAX,
                    share => GONE_AT * r.edge * (GONE_AT - FREE_TO) / (share - FREE_TO),
                };
                r.missing += u32::from(s.chosen && s.is == Is::Out);
            }
        }
    }

    /// Gives seats to files that should have one, the nearest first.
    fn give(&mut self, now: f64, frame: u32, careless: bool) {
        for (rung, r) in self.rungs.iter_mut().enumerate() {
            let Some(r) = r else { continue };
            for content in 0..r.of.len() {
                let s = &mut r.of[content];
                if s.is == Is::Coming && !s.chosen {
                    s.is = Is::Out;
                    r.coming -= 1;
                    // Nothing was ever drawn from it.
                    r.slots.give_now(s.seat);
                    self.gone.push(Seat { content: content as u32, rung: rung as u8, seat: s.seat });
                }
            }
            let near = &self.near;
            while r.missing > 0 && r.coming < COMING[rung] {
                let waits = r.of.iter().enumerate().filter(|(_, s)| s.chosen && s.is == Is::Out && s.not_before <= now);
                let Some((content, _)) = waits.min_by(|a, b| near[a.0].total_cmp(&near[b.0])) else { break };
                let Some(seat) = r.slots.take() else {
                    let idle = r.of.iter().enumerate().filter(|(_, s)| s.is == Is::In && !s.chosen && (s.on == 0 || careless));
                    let idle = idle.max_by(|a, b| near[a.0].total_cmp(&near[b.0]));
                    if let Some((content, _)) = idle.filter(|_| r.slots.waiting() < COMING[rung] as usize) {
                        let s = &mut r.of[content];
                        s.is = Is::Out;
                        // What stands in the zone was drawn until the last frame.
                        r.slots.give(s.seat, frame - 1);
                        self.gone.push(Seat { content: content as u32, rung: rung as u8, seat: s.seat });
                    }
                    break;
                };
                let s = &mut r.of[content];
                (s.is, s.seat) = (Is::Coming, seat);
                (r.coming, r.missing) = (r.coming + 1, r.missing - 1);
                self.asks.push(Seat { content: content as u32, rung: rung as u8, seat });
            }
        }
    }

    pub fn bytes(&self) -> usize {
        let of: usize = self.rungs.iter().flatten().map(|r| r.of.len() * size_of::<Sitter>() + r.slots.all() * 10).sum();
        of + self.near.len() * 12
    }

    /// The books: every seat is held by one file, free, or waiting for the card.
    /// `drawn`: by file, the groups that are on, and those of them that are copies.
    pub fn check(&self, drawn: &[[u32; RUNGS]]) -> Result<(), String> {
        for (rung, r) in self.rungs.iter().enumerate() {
            let Some(r) = r else { continue };
            let mut taken = vec![false; r.slots.all()];
            for (c, s) in r.of.iter().enumerate() {
                let drawn = drawn[c][rung];
                if s.on != drawn {
                    return Err(format!("file {c}, rung {rung}: counts {} groups on, has {drawn}", s.on));
                }
                if s.on > 0 && s.is != Is::In {
                    return Err(format!("file {c} is drawn without its tables of rung {rung}"));
                }
                if s.is != Is::Out && std::mem::replace(&mut taken[usize::from(s.seat)], true) {
                    return Err(format!("two files in seat {} of rung {rung}", s.seat));
                }
            }
            let used = taken.iter().filter(|t| **t).count();
            if used + r.slots.free() + r.slots.waiting() != r.slots.all() {
                return Err(format!("seats of rung {rung} leaked: {used} used, {} free, {} waiting", r.slots.free(), r.slots.waiting()));
            }
        }
        Ok(())
    }
}

/// How tightly the finer groups of something so tightly held are held.
pub(crate) fn tighter(tight: f32) -> f32 {
    tight * TIGHTER
}

/// Within how many metres something loads that may be drawn within `held`.
pub(crate) fn loads_to(held: f32) -> f32 {
    if held == f32::MAX { held } else { held * LOADS_TO }
}

impl Brain {
    /// Tables to load, each into its seat. Answer with [`Brain::tables`].
    pub fn table_asks(&self) -> &[Seat] {
        &self.seats.asks
    }

    /// Seats that are empty from this frame on. Draw nothing more from them, and drop what was on
    /// its way there. The same seat may be asked for again in a later frame.
    pub fn tables_gone(&self) -> &[Seat] {
        &self.seats.gone
    }

    /// A file's tables are on the card, in the seat they were asked for. Or they aren't to be had:
    /// then `costs` is `None`, and they are asked for again after a pause. `costs` counts only for
    /// [`FULL`], and may be empty.
    pub fn tables(&mut self, what: Seat, costs: Option<Costs>) {
        let Some(r) = self.seats.rungs.get_mut(usize::from(what.rung)).and_then(Option::as_mut) else { return };
        let Some(s) = r.of.get_mut(what.content as usize).filter(|s| s.is == Is::Coming && s.seat == what.seat) else {
            return; // nobody waits for it any more
        };
        r.coming -= 1;
        let Some(costs) = costs else {
            s.tries = (s.tries + 1).min(6);
            (s.is, s.not_before) = (Is::Out, self.now + 0.125 * f64::from(1u32 << s.tries));
            r.missing += u32::from(s.chosen);
            r.slots.give_now(what.seat);
            return;
        };
        (s.is, s.tries) = (Is::In, 0);
        if usize::from(what.rung) == FULL {
            self.costs[what.content as usize] = costs;
        }
        self.seats.filled.push(what);
    }

    /// Metres within which a node may be drawn, for want of seats.
    #[inline]
    pub(crate) fn held(&self, n: &Node) -> f32 {
        if n.is(FIXED) { f32::MAX } else { self.seats.held(self.places[n.cell as usize].content, n.is(COPIES), n.tight) }
    }

    /// Once a frame, before anything is drawn or loaded.
    pub(crate) fn sit(&mut self, gpu_done: u32) {
        if self.seats.near.is_empty() {
            return;
        }
        for r in self.seats.rungs.iter_mut().flatten() {
            r.slots.reclaim(gpu_done);
        }
        self.welcome();
        // How near every file comes in the next seconds. After a jump at once, else a part each frame.
        let places = self.places.len();
        if self.jump {
            self.seats.at = 0;
            self.seats.next.fill(f32::MAX);
        }
        let pace = (self.dt * 120.0).clamp(1.0, MOST_PACE) as usize;
        let end = if self.jump { places } else { (self.seats.at + (places / SWEEP + 1) * pace).min(places) };
        let way = scale(self.far_path, self.cfg.seats_ahead_s / self.cfg.ahead_s.max(0.1));
        for cell in self.seats.at..end {
            let c = self.places[cell].content as usize;
            let away = path_dist(self.local(cell as u32), way, &self.zones[c].bounds).0;
            self.seats.next[c] = self.seats.next[c].min(away);
        }
        self.seats.at = end;
        if end == places {
            let s = &mut self.seats;
            std::mem::swap(&mut s.near, &mut s.next);
            s.next.fill(f32::MAX);
            s.at = 0;
            s.choose();
        }
        self.seats.give(self.now, self.frame, self.cfg.sabotage == Sabotage::TakeSeatsInUse);
        for k in 0..self.seats.gone.len() {
            let s = self.seats.gone[k];
            if usize::from(s.rung) == FULL {
                self.costs[s.content as usize] = Costs::default();
            }
        }
    }

    /// Files whose tables have come: what waited for them may come on now.
    fn welcome(&mut self) {
        for k in 0..self.seats.filled.len() {
            let Seat { content, rung, .. } = self.seats.filled[k];
            for id in 0..self.nodes.len() {
                let n = &self.nodes[id];
                if n.is(USED) && !n.is(FIXED) && self.places[n.cell as usize].content == content {
                    self.cut_due.push(id as u32);
                    self.want_due.push(id as u32);
                }
            }
            if usize::from(rung) == LIGHT {
                // The list of its tiles starts out empty.
                for a in 0..self.tiles.assets.len() as u32 {
                    let x = &self.tiles.assets[a as usize];
                    if x.state == State::Live && (x.key >> 32) as u32 == content {
                        self.tile_change(a | TILE_MARK, true);
                    }
                }
            }
        }
        self.seats.filled.clear();
    }
}
