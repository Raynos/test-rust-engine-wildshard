//! Room for what a kind of zone brings besides pages and tiles: its file, materials, models, plants
//! and shaders. A world can have any number of kinds, so these can't all stay. There is a fixed
//! number of seats, and the nearest kinds sit in them: "One seat for each kind of zone" in
//! docs/architecture.md.
//!
//! There are seven rungs, each with its own seats, and all but the last three with a line and budgets of
//! their own. A kind can sit on some and not on others. A seat belongs to a kind, not to a place: a hundred copies of a zone share one. How
//! near a kind is goes by the nearest of its places, seen from all of the next few seconds' way.
//!
//! The farthest kinds that still have a seat are drawn less and less far out, until nothing of them
//! is left. Only then can their seat go to another, once the card has finished with it.

use crate::brain::{Brain, COPIES, FINE, FIXED, MOST_PACE, Node, Sabotage, TILE_MARK, USED};
use crate::costs::Costs;
use crate::nearest::Stands;
use crate::meta::{self, ChildRef};
use crate::pool::{Slots, State};
use crate::pos::{PITCH, path_dist, scale};
use crate::shaders::LIVE_AT;

/// The kind's file is open: its groups can be asked for, and its ground's picture.
pub const FILE: usize = 0;
/// All that isn't named elsewhere: materials, textures, lamps, facts, the kind's own sky. Land finer than
/// [`COARSE`] needs it.
pub const TABLES: usize = 1;
/// Plants, in the 3 x 3 cells round the camera.
pub const PLANTS: usize = 2;
/// Models and their parts, for copies near and far.
pub const MODELS: usize = 3;
/// Those of the kind's own shaders that draw at any distance, within [`STAY_WITHIN`] metres if one stays there. The next two
/// share a line and a budget with them.
pub const SHADERS: usize = 4;
/// Those for what one sees through, which draw only in the 3 x 3 cells round the camera.
pub const THROUGH: usize = 5;
/// The solid rest, which draws nothing past [`LIVE_AT`].
pub const PLAIN: usize = 6;
pub const RUNGS: usize = 7;

/// Rungs that share a budget.
const SHARES: [&[usize]; 5] = [&[FILE], &[TABLES], &[PLANTS], &[MODELS], &[SHADERS, THROUGH, PLAIN]];

/// How much of each table a kind takes, by rung. What the numbers stand for is up to the page;
/// 0 is nothing.
pub type Needs = [[u32; 8]; RUNGS];

/// Land that is more metres wrong than this needs only its file.
pub const COARSE: f32 = 1.0;
/// One stays below this speed, or after so many seconds.
pub const STAY_WITHIN: f32 = 1000.0;
const STAY_SPEED: f32 = 150.0;
const STAY_S: f64 = 3.0;
/// Who sits counts as this much of its distance, so that two don't take turns.
const SITS: f32 = 0.9;

/// Tables that may be on their way at once.
const COMING: [u32; RUNGS] = [16, 4, 4, 8, 4, 4, 4];
/// A sweep over all places takes so many frames.
const SWEEP: usize = 4;
/// The place where seats run out comes nearer by at most so many metres for each metre flown, or so many a second.
const EDGE_COMES: f32 = 1.7;
const EDGE_LEAST: f32 = 200.0;
/// Up to this share of the distance at which seats run out, nothing is held back. At the second
/// one a kind has gone, which leaves the rest of the way for tables to load.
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
    /// [`FILE`] to [`PLAIN`].
    pub rung: u8,
    pub seat: u32,
    /// Another one each time a seat is given, so that a late answer can't be taken for a new one.
    pub turn: u32,
}

/// What something hangs on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Needing {
    /// Coarse land, and the ground's picture.
    File,
    /// Fine land, and textures.
    Tables,
    /// Copies and their models.
    Models,
}

impl Needing {
    pub const fn rungs(self) -> &'static [usize] {
        match self {
            Self::File => &[FILE],
            Self::Tables => &[FILE, TABLES],
            Self::Models => &[FILE, MODELS],
        }
    }
    pub fn of(k: &ChildRef) -> Self {
        match k {
            _ if k.tier & meta::COPIES != 0 => Self::Models,
            _ if k.error > COARSE => Self::File,
            _ => Self::Tables,
        }
    }
    pub fn flags(self) -> u8 {
        match self {
            Self::File => 0,
            Self::Tables => FINE,
            Self::Models => COPIES,
        }
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Is {
    Out,
    Coming,
    In,
}

/// One kind, on one rung.
#[derive(Clone, Copy)]
struct Sitter {
    is: Is,
    /// Among the nearest, so it should have a seat.
    chosen: bool,
    tries: u8,
    seat: u32,
    turn: u32,
    /// Groups on that need it.
    on: u32,
    /// Metres within which its groups may be drawn.
    held: f32,
    not_before: f64,
    /// Since when it has been near enough.
    since: f64,
}

struct Rung {
    slots: Slots,
    budget: [u32; 8],
    /// What the kinds with a seat take, and those that the card hasn't finished with. Of a shared budget each rung counts its own.
    used: [u32; 8],
    leaving: Vec<(u32, u32)>,
    of: Vec<Sitter>,
    coming: u32,
    /// Chosen, and without a seat.
    missing: u32,
    /// How near the nearest kind is that finds no seat.
    edge: f32,
}

impl Rung {
    fn take(&mut self, needs: &[u32; 8]) {
        (0..8).for_each(|k| self.used[k] += needs[k]);
    }
    fn free(&mut self, needs: &[u32; 8]) {
        (0..8).for_each(|k| self.used[k] -= needs[k]);
    }
}

pub(crate) struct Seats {
    /// All the rungs used by geometry have room. Only choose() changes
    /// their distance limits. This does not mean the tables have arrived.
    pub(crate) unlimited: bool,
    /// `None`: all tables are always there.
    rungs: [Option<Rung>; RUNGS],
    needs: Vec<Needs>,
    /// By kind: how near it comes, and how near it is if it's in the 3 x 3 cells round the camera.
    /// What the last sweep found, and this one so far.
    near: Vec<[f32; 2]>,
    next: Vec<[f32; 2]>,
    /// Room for putting the kinds in line.
    key: Vec<f32>,
    order: Vec<u32>,
    /// The line for shaders: where one stands in it, on which rung, and which kind.
    line: Vec<(f32, usize, usize)>,
    at: usize,
    turn: u32,
    pub asks: Vec<Seat>,
    pub gone: Vec<Seat>,
    filled: Vec<Seat>,
    /// When it was last settled who should sit.
    chose: f64,
}

/// One sweep's start.
const AWAY: [f32; 2] = [f32::MAX; 2];

/// So much of a budget, or of the seats, may be taken at once. The rest is for coming and going.
pub use format::limits::most_of;

impl Seats {
    pub fn new(seats: [u32; RUNGS], budgets: Needs, needs: Vec<Needs>) -> Self {
        let kinds = needs.len();
        let out = Sitter { is: Is::Out, chosen: false, tries: 0, seat: 0, turn: 0, on: 0, held: f32::MAX, not_before: 0.0, since: f64::MAX };
        let rungs = std::array::from_fn(|k| {
            let n = seats[k];
            (n > 0).then(|| Rung {
                slots: Slots::new(n),
                budget: budgets[k],
                used: [0; 8],
                leaving: Vec::with_capacity(n as usize),
                of: vec![out; kinds],
                coming: 0,
                missing: 0,
                edge: f32::MAX,
            })
        });
        let kinds = if rungs.iter().any(Option::is_some) { kinds } else { 0 };
        let most = seats.iter().sum::<u32>() as usize;
        Self {
            unlimited: true,
            rungs,
            needs: if kinds > 0 { needs } else { Vec::new() },
            near: vec![AWAY; kinds],
            next: vec![AWAY; kinds],
            key: vec![0.0; kinds],
            order: (0..kinds as u32).collect(),
            line: Vec::with_capacity(kinds * 3),
            at: 0,
            turn: 0,
            asks: Vec::with_capacity(most),
            gone: Vec::with_capacity(most),
            filled: Vec::with_capacity(most),
            chose: 0.0,
        }
    }

    fn sitter(&self, rung: usize, content: u32) -> Option<&Sitter> {
        Some(&self.rungs[rung].as_ref()?.of[content as usize])
    }

    /// Is all there that this needs?
    #[inline]
    pub fn ready(&self, content: u32, what: Needing) -> bool {
        what.rungs().iter().all(|&rung| self.sitter(rung, content).is_none_or(|s| s.is == Is::In))
    }

    /// Metres within which something of this kind may be drawn.
    #[inline]
    pub fn held(&self, content: u32, what: Needing, tight: f32) -> f32 {
        if self.unlimited { return f32::MAX; }
        let held = what.rungs().iter().map(|&rung| self.sitter(rung, content).map_or(f32::MAX, |s| s.held)).fold(f32::MAX, f32::min);
        if held == f32::MAX { held } else { held * tight }
    }

    /// The longest that something may sleep, in metres.
    #[inline]
    pub fn nap(&self, what: Needing) -> f32 {
        if self.unlimited { return f32::MAX; }
        let edge = what.rungs().iter().map(|&rung| self.rungs[rung].as_ref().map_or(f32::MAX, |r| r.edge)).fold(f32::MAX, f32::min);
        if edge == f32::MAX { edge } else { (edge * LOOK_AGAIN).max(1.0) }
    }

    /// Something that needs tables was turned on, or off.
    pub fn count(&mut self, content: u32, what: Needing, on: bool) {
        for &rung in what.rungs() {
            let Some(r) = &mut self.rungs[rung] else { continue };
            let s = &mut r.of[content as usize];
            s.on = if on { s.on + 1 } else { s.on - 1 };
        }
    }

    /// Which kinds should sit, and how far out each may still be drawn. They stand in line by how
    /// near they are. The first that breaks a budget gets no seat, nor does anyone behind it.
    fn choose(&mut self, now: f64, speed: f32, jump: bool) {
        let nearer = if jump { f32::MAX } else { (speed * EDGE_COMES).max(EDGE_LEAST) * (now - self.chose) as f32 };
        self.chose = now;
        self.choose_shaders(now, speed);
        for (rung, r) in self.rungs[..SHADERS].iter_mut().enumerate() {
            let Some(r) = r else { continue };
            for (c, (key, near)) in self.key.iter_mut().zip(&self.near).enumerate() {
                let s = &r.of[c];
                *key = if rung == PLANTS { near[1] } else { near[0] };
                if s.is != Is::Out && *key < f32::MAX {
                    *key *= SITS;
                }
            }
            let key = &self.key;
            let by_key = |&a: &u32, &b: &u32| key[a as usize].total_cmp(&key[b as usize]).then(a.cmp(&b));
            let most = (most_of(r.slots.all() as u32) as usize).min(self.order.len());
            if most < self.order.len() {
                self.order.select_nth_unstable_by(most, by_key);
            }
            self.order[..most].sort_unstable_by(by_key);
            let mut sum = [0u32; 8];
            let end = self.order[..most].iter().position(|&c| {
                let needs = &self.needs[c as usize][rung];
                (0..8).for_each(|k| sum[k] += needs[k]);
                key[c as usize] == f32::MAX || (0..8).any(|k| r.budget[k] > 0 && sum[k] > most_of(r.budget[k]))
            });
            let end = end.unwrap_or(most);
            let refused = self.order[end..].iter().map(|&c| c as usize).filter(|&c| key[c] < f32::MAX);
            let edge = refused.map(|c| self.near[c][0]).fold(f32::MAX, f32::min);
            // A sharp turn swings the way ahead round, and with it who is refused. Nobody's tables go while they
            // are drawn, so what is drawn may take its time to thin out.
            let least = if r.edge < f32::MAX { r.edge - nearer } else { 0.0 };
            r.edge = edge.max(least);
            r.missing = 0;
            for (i, &c) in self.order.iter().enumerate() {
                let s = &mut r.of[c as usize];
                s.chosen = i < end;
                s.held = match self.near[c as usize][0] / r.edge {
                    _ if r.edge == f32::MAX => f32::MAX,
                    // More kinds than seats, right here.
                    _ if r.edge <= 0.0 => if s.chosen { f32::MAX } else { 0.0 },
                    share if share <= FREE_TO => f32::MAX,
                    share => GONE_AT * r.edge * (GONE_AT - FREE_TO) / (share - FREE_TO),
                };
                r.missing += u32::from(s.chosen && s.is == Is::Out);
            }
        }
        self.unlimited = [FILE, TABLES, MODELS].into_iter().all(|k| self.rungs[k].as_ref().is_none_or(|r| r.edge == f32::MAX));
    }

    /// Who should have a seat for shaders. First in line is what draws something from here, the nearest first, and then what soon
    /// would. The first that breaks the budget gets no seat, nor does anyone behind it.
    fn choose_shaders(&mut self, now: f64, speed: f32) {
        self.line.clear();
        for rung in [SHADERS, THROUGH, PLAIN] {
            let Some(r) = &mut self.rungs[rung] else { continue };
            (r.edge, r.missing) = (f32::MAX, 0);
            for (c, (s, near)) in r.of.iter_mut().zip(&self.near).enumerate() {
                (s.chosen, s.held) = (false, f32::MAX);
                if near[0] > STAY_WITHIN {
                    s.since = f64::MAX;
                    continue;
                }
                s.since = s.since.min(now);
                let sits = s.is != Is::Out;
                if sits || speed < STAY_SPEED || now - s.since >= STAY_S {
                    let away = near[0] * if sits { SITS } else { 1.0 };
                    self.line.push((in_line(rung, [away, near[1]]), rung, c));
                }
            }
        }
        self.line.sort_unstable_by(|a, b| a.0.total_cmp(&b.0).then((a.1, a.2).cmp(&(b.1, b.2))));
        let (mut sum, mut seats, mut is_full) = ([0u32; 8], [0; RUNGS], false);
        for &(_, rung, c) in &self.line {
            let Some(r) = &mut self.rungs[rung] else { continue };
            (0..8).for_each(|k| sum[k] += self.needs[c][rung][k]);
            seats[rung] += 1;
            is_full = is_full || seats[rung] > most_of(r.slots.all() as u32) || (0..8).any(|k| r.budget[k] > 0 && sum[k] > most_of(r.budget[k]));
            if is_full {
                r.edge = r.edge.min(self.near[c][0]);
            } else {
                r.of[c].chosen = true;
                r.missing += u32::from(r.of[c].is == Is::Out);
            }
        }
    }

    /// What all kinds on these rungs take together.
    fn used(&self, share: &[usize]) -> [u32; 8] {
        let mut used = [0; 8];
        for r in share.iter().filter_map(|&rung| self.rungs[rung].as_ref()) {
            (0..8).for_each(|k| used[k] += r.used[k]);
        }
        used
    }

    fn fits(&self, rung: usize, needs: &[u32; 8]) -> bool {
        let (used, budget) = (self.used(shares(rung)), self.rungs[rung].as_ref().map_or([0; 8], |r| r.budget));
        (0..8).all(|k| budget[k] == 0 || used[k] + needs[k] <= budget[k])
    }

    /// Will this fit as soon as the card is through with all who have gone? Until then nothing of theirs is given away.
    fn will_fit(&self, rung: usize, needs: &[u32; 8]) -> bool {
        let Some(r) = &self.rungs[rung] else { return false };
        let used = self.used(shares(rung));
        let back = |k: usize| {
            let of = |&on: &usize| self.rungs[on].iter().flat_map(|r| &r.leaving).map(|l| self.needs[l.1 as usize][on][k]).sum::<u32>();
            shares(rung).iter().map(of).sum::<u32>()
        };
        r.slots.free() + r.slots.waiting() > 0 && (0..8).all(|k| r.budget[k] == 0 || used[k] - back(k) + needs[k] <= r.budget[k])
    }

    /// Gives seats to kinds that should have one, the nearest first.
    fn give(&mut self, now: f64, frame: u32, careless: bool) {
        for (rung, r) in self.rungs.iter_mut().enumerate() {
            let Some(r) = r.as_mut().filter(|r| r.coming > 0) else { continue };
            for content in 0..r.of.len() {
                let s = r.of[content];
                if s.is == Is::Coming && !s.chosen {
                    r.of[content].is = Is::Out;
                    r.coming -= 1;
                    // Nothing was ever drawn from it.
                    r.slots.give_now(s.seat);
                    r.free(&self.needs[content][rung]);
                    self.gone.push(Seat { content: content as u32, rung: rung as u8, seat: s.seat, turn: s.turn });
                }
            }
        }
        for share in SHARES {
            while let Some((rung, content)) = self.next_of(share, now) {
                let needs = self.needs[content][rung];
                let fits = self.fits(rung, &needs);
                let seat = self.rungs[rung].as_mut().filter(|_| fits).and_then(|r| r.slots.take());
                let Some(seat) = seat else {
                    // Whoever has just gone makes room once the card is through with it. If that will do, nobody else goes.
                    if !self.will_fit(rung, &needs) {
                        // For want of a seat only somebody on the same rung can help.
                        let same = [rung];
                        self.send_away(if fits { &same } else { share }, frame, careless);
                    }
                    break;
                };
                self.turn += 1;
                let Some(r) = &mut self.rungs[rung] else { break };
                r.take(&needs);
                let s = &mut r.of[content];
                (s.is, s.seat, s.turn) = (Is::Coming, seat, self.turn);
                (r.coming, r.missing) = (r.coming + 1, r.missing - 1);
                self.asks.push(Seat { content: content as u32, rung: rung as u8, seat, turn: self.turn });
            }
        }
    }

    /// The rung and the kind that is the next to get a seat on one of these.
    fn next_of(&self, share: &[usize], now: f64) -> Option<(usize, usize)> {
        let all = share.iter().filter_map(|&rung| Some((rung, self.rungs[rung].as_ref()?)));
        let waits = all.filter(|(rung, r)| r.missing > 0 && r.coming < COMING[*rung]).flat_map(|(rung, r)| {
            let of = r.of.iter().enumerate().filter(move |(_, s)| s.chosen && s.is == Is::Out && s.not_before <= now);
            of.map(move |(c, _)| (rung, c))
        });
        waits.min_by(|&a, &b| self.place(a).total_cmp(&self.place(b)))
    }

    /// The last in line who sits on one of these rungs and shouldn't goes, unless many are going already.
    fn send_away(&mut self, share: &[usize], frame: u32, careless: bool) {
        let all = share.iter().filter_map(|&rung| Some((rung, self.rungs[rung].as_ref()?)));
        let idle = all.flat_map(|(rung, r)| {
            let of = r.of.iter().enumerate().filter(move |(_, s)| s.is == Is::In && !s.chosen && (s.on == 0 || careless));
            of.map(move |(c, _)| (rung, c))
        });
        let Some((rung, content)) = idle.max_by(|&a, &b| self.place(a).total_cmp(&self.place(b))) else { return };
        let Some(r) = self.rungs[rung].as_mut().filter(|r| r.slots.waiting() < COMING[rung] as usize) else { return };
        r.of[content].is = Is::Out;
        let s = r.of[content];
        // What stands in the zone was drawn until the last frame.
        r.slots.give(s.seat, frame - 1);
        r.leaving.push((frame - 1, content as u32));
        self.gone.push(Seat { content: content as u32, rung: rung as u8, seat: s.seat, turn: s.turn });
    }

    /// Where a kind stands in the line for this rung.
    fn place(&self, (rung, content): (usize, usize)) -> f32 {
        in_line(rung, self.near[content])
    }

    fn reclaim(&mut self, gpu_done: u32) {
        for (rung, r) in self.rungs.iter_mut().enumerate() {
            let Some(r) = r else { continue };
            r.slots.reclaim(gpu_done);
            while let Some(&(_, content)) = r.leaving.first().filter(|l| l.0 <= gpu_done) {
                r.free(&self.needs[content as usize][rung]);
                r.leaving.remove(0);
            }
        }
    }

    pub fn bytes(&self) -> usize {
        let of: usize = self.rungs.iter().flatten().map(|r| r.of.len() * size_of::<Sitter>() + r.slots.all() * 18).sum();
        of + self.near.len() * (2 * size_of::<[f32; 2]>() + 8 + size_of::<Needs>()) + self.line.capacity() * size_of::<(f32, usize, usize)>()
    }

    /// For each rung: kinds with a seat, how near the nearest without one is, and the fullest
    /// budget as a share.
    pub fn state(&self) -> [(u32, f32, f32); RUNGS] {
        std::array::from_fn(|k| {
            let Some(r) = &self.rungs[k] else { return (0, f32::MAX, 0.0) };
            let used = self.used(shares(k));
            let full = (0..8).filter(|&b| r.budget[b] > 0).map(|b| used[b] as f32 / r.budget[b] as f32).fold(0.0, f32::max);
            (r.of.iter().filter(|s| s.is == Is::In).count() as u32, r.edge, full)
        })
    }

    /// The books: every seat is held by one kind, free, or waiting for the card, and no budget is
    /// broken. `drawn`: by kind and rung, the groups on that need it.
    pub fn check(&self, drawn: &[[u32; RUNGS]]) -> Result<(), String> {
        for (rung, r) in self.rungs.iter().enumerate() {
            let Some(r) = r else { continue };
            let mut taken = vec![false; r.slots.all()];
            let mut used = [0u32; 8];
            let mut take = |c: usize| (0..8).for_each(|k| used[k] += self.needs[c][rung][k]);
            r.leaving.iter().for_each(|l| take(l.1 as usize));
            for (c, s) in r.of.iter().enumerate() {
                let drawn = drawn[c][rung];
                if s.on != drawn {
                    return Err(format!("kind {c}, rung {rung}: counts {} groups on, has {drawn}", s.on));
                }
                if s.on > 0 && s.is != Is::In {
                    return Err(format!("kind {c} is drawn without its tables of rung {rung}"));
                }
                if s.is != Is::Out {
                    take(c);
                    if std::mem::replace(&mut taken[s.seat as usize], true) {
                        return Err(format!("two kinds in seat {} of rung {rung}", s.seat));
                    }
                }
            }
            let all = self.used(shares(rung));
            if used != r.used || (0..8).any(|k| r.budget[k] > 0 && all[k] > r.budget[k]) {
                return Err(format!("rung {rung} takes {used:?}, counts {:?}, may take {:?}", r.used, r.budget));
            }
            // A seat and what its kind took come back with the same frame, so nobody waits for more than the card.
            if r.leaving.len() != r.slots.waiting() {
                return Err(format!("rung {rung}: {} kinds leave, but {} seats wait for the card", r.leaving.len(), r.slots.waiting()));
            }
            let held = taken.iter().filter(|t| **t).count();
            if held + r.slots.free() + r.slots.waiting() != r.slots.all() {
                return Err(format!("seats of rung {rung} leaked: {held} used, {} free, {} waiting", r.slots.free(), r.slots.waiting()));
            }
        }
        Ok(())
    }
}

/// All rungs that share this one's budget.
fn shares(rung: usize) -> &'static [usize] {
    SHARES.into_iter().find(|s| s.contains(&rung)).unwrap_or(&[])
}

/// Where somebody stands in the line for this rung, by [`Seats::near`]. What draws nothing from so far away comes behind all
/// that does, by how many metres are missing: it is nobody's loss yet.
fn in_line(rung: usize, [away, beside]: [f32; 2]) -> f32 {
    let until = match rung {
        // Whoever stands beside the camera's cell counts as beside, however small the zone is in its own.
        THROUGH if beside < f32::MAX => return away,
        THROUGH => PITCH,
        PLAIN => LIVE_AT,
        _ => return away,
    };
    if away > until { STAY_WITHIN + away - until } else { away }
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

    /// For each rung: kinds with a seat, metres to the nearest without one, and the fullest budget
    /// as a share.
    pub fn seated(&self) -> [(u32, f32, f32); RUNGS] {
        self.seats.state()
    }

    /// A kind's tables are on the card, in the seat they were asked for. Or they aren't to be had, or
    /// there is no room for them after all: then `costs` is `None`, and they are asked for again after
    /// a pause. `costs` counts only for [`MODELS`], and may be empty. With [`Brain::set_stands`] before
    /// this, its models are as detailed as the nearest copy asks for.
    pub fn tables(&mut self, what: Seat, costs: Option<Costs>) {
        let Some(r) = self.seats.rungs.get_mut(usize::from(what.rung)).and_then(Option::as_mut) else { return };
        let Some(s) = r.of.get_mut(what.content as usize).filter(|s| s.is == Is::Coming && s.seat == what.seat && s.turn == what.turn) else {
            // Nobody waits for it any more.
            if let Some(costs) = costs.filter(|_| usize::from(what.rung) == MODELS) {
                self.costs_left[what.content as usize] = Some(costs);
            }
            return;
        };
        r.coming -= 1;
        let Some(costs) = costs else {
            s.tries = (s.tries + 1).min(6);
            (s.is, s.not_before) = (Is::Out, self.now + 0.125 * f64::from(1u32 << s.tries));
            r.missing += u32::from(s.chosen);
            r.slots.give_now(what.seat);
            r.free(&self.seats.needs[what.content as usize][usize::from(what.rung)]);
            return;
        };
        (s.is, s.tries) = (Is::In, 0);
        if usize::from(what.rung) == MODELS {
            self.costs[what.content as usize] = costs;
            self.nearest.forget();
            self.count_fulls();
        }
        self.seats.filled.push(what);
    }

    /// The file of this kind isn't open yet: until [`Brain::opened`] its record stands, it gets no seat and
    /// nobody asks for anything of it. Only before the first frame.
    pub fn shut(&mut self, content: u32) {
        assert!(self.frame == 0, "a kind that may be drawn can't be shut");
        self.closed[content as usize] = std::mem::take(&mut self.zones[content as usize].top.pages);
    }

    /// The file of this kind is open from now on: it may sit, and its groups may be asked for.
    pub fn opened(&mut self, content: u32) {
        let pages = std::mem::take(&mut self.closed[content as usize]);
        if pages == 0 {
            return;
        }
        self.zones[content as usize].top.pages = pages;
        for cell in 0..self.places.len() {
            if self.places[cell].content == content {
                self.want_due.push(self.supers + self.block_of[cell]);
            }
        }
    }

    /// How many groups that are on need the tables of this kind on this rung.
    pub fn drawn_from(&self, content: u32, rung: usize) -> u32 {
        self.seats.sitter(rung, content).map_or(0, |s| s.on)
    }

    /// Is this kind among the nearest, and still without the seat that it should have?
    pub fn lacks_seat(&self, content: u32, rung: usize) -> bool {
        self.seats.sitter(rung, content).is_some_and(|s| s.chosen && s.is == Is::Out && s.not_before <= self.now)
    }

    /// Metres within which a node may be drawn, for want of seats.
    #[inline]
    pub(crate) fn held(&self, n: &Node) -> f32 {
        if n.is(FIXED) { f32::MAX } else { self.seats.held(self.places[n.cell as usize].content, n.needing(), n.tight) }
    }

    /// The same for what it wears: textures, near pages, and the ground's picture.
    #[inline]
    pub(crate) fn held_worn(&self, n: &Node, picture: bool) -> f32 {
        let what = if picture { Needing::File } else { Needing::Tables };
        self.held(n).min(self.seats.held(self.places[n.cell as usize].content, what, n.tight))
    }

    /// Once a frame, before anything is drawn or loaded.
    pub(crate) fn sit(&mut self, gpu_done: u32) {
        if self.seats.near.is_empty() {
            return;
        }
        self.seats.reclaim(gpu_done);
        self.welcome();
        // How near every kind comes in the next seconds. After a jump at once, else a part each frame.
        let places = self.places.len();
        if self.jump {
            self.seats.at = 0;
            self.seats.next.fill(AWAY);
        }
        let pace = (self.dt * 120.0).clamp(1.0, MOST_PACE) as usize;
        let end = if self.jump { places } else { (self.seats.at + (places / SWEEP + 1) * pace).min(places) };
        let way = scale(self.far_path, self.cfg.seats_ahead_s / self.cfg.ahead_s.max(0.1));
        for cell in self.seats.at..end {
            let c = self.places[cell].content as usize;
            if self.closed[c] > 0 {
                continue; // it takes no seat, and nobody's place either
            }
            let at = self.local(cell as u32);
            let away = path_dist(at, way, &self.zones[c].bounds).0;
            let next = &mut self.seats.next[c];
            next[0] = next[0].min(away);
            if at[0].abs().max(at[2].abs()) <= PITCH * 1.5 {
                next[1] = next[1].min(crate::pos::box_dist(at, &self.zones[c].bounds));
            }
        }
        self.seats.at = end;
        if end == places {
            let s = &mut self.seats;
            std::mem::swap(&mut s.near, &mut s.next);
            s.next.fill(AWAY);
            s.at = 0;
            s.choose(self.now, self.speed, self.jump);
        }
        self.seats.give(self.now, self.frame, self.cfg.sabotage == Sabotage::TakeSeatsInUse);
        for k in 0..self.seats.gone.len() {
            let s = self.seats.gone[k];
            if usize::from(s.rung) == MODELS {
                self.costs_left[s.content as usize] = Some(std::mem::take(&mut self.costs[s.content as usize]));
                self.stands[s.content as usize] = Stands::default();
                self.count_fulls();
            }
        }
    }

    /// Kinds whose tables have come: what waited for them may come on now.
    fn welcome(&mut self) {
        for k in 0..self.seats.filled.len() {
            let Seat { content, rung, .. } = self.seats.filled[k];
            let rung = usize::from(rung);
            if matches!(rung, PLANTS | SHADERS | THROUGH | PLAIN) {
                continue; // nothing here waits for them
            }
            for id in 0..self.nodes.len() {
                let n = &self.nodes[id];
                if n.is(USED) && !n.is(FIXED) && self.places[n.cell as usize].content == content {
                    if rung == MODELS && n.is(COPIES) {
                        // Its pages may have been asked for before anybody knew what it places.
                        let thins = self.costs[content as usize].thins(n.group);
                        self.nodes[id].thins = thins;
                    }
                    if rung == MODELS {
                        self.nodes[id].wakes = self.stands[content as usize].wakes(self.nodes[id].group);
                    }
                    self.cut_due.push(id as u32);
                    self.want_due.push(id as u32);
                }
            }
            if rung == FILE || rung == TABLES {
                // The list of its tiles starts out empty.
                for a in 0..self.tiles.assets.len() as u32 {
                    let x = &self.tiles.assets[a as usize];
                    if x.state == State::Live && (x.key >> 32) as u32 == content && x.picture == (rung == FILE) {
                        self.tile_change(a | TILE_MARK, true);
                    }
                }
            }
        }
        self.seats.filled.clear();
    }
}
