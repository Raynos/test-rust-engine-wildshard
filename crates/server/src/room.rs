//! Everybody who has the page open, in one table that one thread owns. 20 times a second it hears what all
//! have said, works out who sees whom, and passes each person's few bytes on to those who are near.
//!
//! All its memory is taken at the start and is the same for one person and for 1,024. Whoever reads too
//! slowly misses what was old by then, and nobody waits for them.

use crate::check::{Check, Reach, Verdict};
use crate::live::RESTARTS;
use crate::wire::{Gone, Wire};
use crate::yards::{self, CELLS, Knows, Walks, Yards};
use net::say::Writer;
use net::state::{OLDEST, Packed};
use net::{
    Answer, Ask, Called, Hello, Id, IsBot, MOST_PEOPLE, MOST_SEEN, Mine, Name, Names, News, PITCH,
    State, VERSION, Welcome, Why,
};
use std::collections::VecDeque;

/// Metres at which somebody comes into sight, and goes out of it again.
const SIGHT: [f32; 2] = [1000.0, 1150.0];
/// Somebody in sight stays there until another is this much nearer: else two would flicker at the end of a
/// full list. A part of the distance.
const HOLDS: f32 = 0.85;
/// So many of the nearest, within so many metres, are told of in every tick. All others in every fourth, and
/// whoever stands still in every tenth. Who is fast goes far between two words, and a lost one is seen: they
/// are told of in every second, wherever they are.
const NEAR: usize = 40;
const NEAR_M: f32 = 150.0;
const FAR_TICKS: u8 = 4;
const FAST: f32 = 12.0;
const FAST_TICKS: u8 = 2;
const STILL_TICKS: u8 = 10;
/// In as many ticks it is looked who sees whom: a part of all in each.
const LOOKS: u32 = 4;
/// Milliseconds without a move after which somebody stands still.
const STILL_MS: u32 = 500;
/// Milliseconds of news that may be on its way to somebody. Then it is tried again only now and then.
const ON_ITS_WAY_MS: u16 = 500;
const TRIES_MS: u32 = 1000;
/// Even if there is nothing new, so often somebody hears that.
const QUIET_MS: u32 = 500;
/// Whoever says nothing for so many milliseconds is gone.
const SILENT_MS: u32 = 10_000;
/// Messages that are read of one person in one tick. More wait in their own line.
const HEARS: usize = 8;
/// Whoever was refused has so long to hang up by themselves, and so many at once may take it.
const GOES_MS: u32 = 2_000;
const GOING: usize = 256;
/// Milliseconds a second by which a page's clock may seem to fall behind, before we believe it.
const CREEPS: f32 = 1.0;

/// Cells whose last three bits are the same share a list, eight cells apart, far beyond sight.
const LISTS: usize = 64;
const NOBODY: u16 = u16::MAX;
/// Milliseconds between two names of the same person: each goes to everybody who sees them.
const NAMES_MS: u32 = 1000;
/// More metres than this in a tick are no way but another place.
const LEAP: f32 = 5.0;

/// What is known of somebody's place.
#[derive(Clone, Copy, Default)]
struct Known {
    state: State,
    /// Only looks on, from a camera.
    watches: bool,
    /// When that was, on our clock, and when they last moved.
    at: u32,
    moved: u32,
    /// `Mine::goes`.
    goes: [f32; 2],
}

impl Known {
    fn is_fast(&self) -> bool {
        let [x, _, z] = self.state.velocity;
        x.hypot(z) > FAST
    }
}

struct Seen {
    id: Id,
    /// Ticks since they were told of. `NEW`: never.
    waits: u8,
    /// Which of their names was told: `Slot::names`.
    named: u8,
}
const NEW: u8 = u8::MAX;

struct Slot {
    id: Id,
    /// How often this number was given out.
    times: u32,
    has_said_hello: bool,
    known: Option<Known>,
    check: Check,
    /// The page's clock at its last word, and ours less that one with the shortest way of late.
    time: Option<(u32, f32)>,
    /// When we last heard anything, when it was a word that counted, and when we sent any news.
    spoke: u32,
    checked: u32,
    sent: u32,
    /// The last news that came there, by the last bits of its time.
    heard: u16,
    /// The nearest first `near` of them are told of in each tick.
    seen: Vec<Seen>,
    near: usize,
    /// Where they were at the end of the last tick, and of which crates they have heard.
    walked: Option<([i32; 2], [f32; 3], Option<net::Deck>)>,
    knows: [Option<Knows>; CELLS],
    /// `Mine::begun`, by its last word.
    begun: u8,
    is_bot: bool,
    /// They heard why, and are to go.
    is_refused: bool,
    /// What they are called, the how manieth of their names that is (0: none yet), since when, and whether the
    /// last one has still to be passed on.
    name: Option<Name>,
    names: u8,
    named: u32,
    is_new_name: bool,
}

/// What has happened since the start, and how long the last ticks took.
#[derive(Clone, Copy, Debug, Default)]
pub struct Stats {
    pub people: u32,
    pub ticks: u64,
    pub bytes_in: u64,
    pub bytes_out: u64,
    pub messages_in: u64,
    /// Words that came late or twice, that told of the impossible, and of another place at once.
    pub old: u64,
    pub refused: u64,
    pub leaps: u64,
    /// News that wasn't sent because the last was still on its way.
    pub skipped: u64,
    pub states_out: u64,
}

pub struct Room {
    /// The way to each, by their number.
    wires: Vec<Option<Box<dyn Wire>>>,
    slots: Vec<Slot>,
    /// Numbers that nobody has, the one that is free for the longest first.
    free: VecDeque<u16>,
    packed: Vec<Packed>,
    /// Who is in the cells of a list: the first, and after each the next.
    first: [u16; LISTS],
    next: Vec<u16>,
    /// While it is looked whom one sees: how near and who, and what was known of those seen before.
    around: Vec<(f32, u16)>,
    was: Vec<Option<(u8, u8)>>,
    gone: Vec<Id>,
    /// The news that is being written.
    page: Vec<u8>,
    tick: u32,
    pub stats: Stats,
    /// The crates that they push, once the zone files are read. Without them every page has its own.
    pub yards: Option<Yards>,
    walks: Vec<(u16, Walks)>,
    /// Who knows it is a bot, and may be called one.
    pub bot_key: Option<[u8; 16]>,
    /// `net::heroes::print` of the world's list: a page with another one would show somebody else. 0: not known, and
    /// then any is right.
    pub heroes: u32,
    /// Whoever was refused, and since when.
    going: Vec<(Box<dyn Wire>, u32)>,
}

impl Default for Room {
    fn default() -> Self {
        Self::new()
    }
}

fn say(wire: &mut dyn Wire, what: &[u8]) -> Result<(), Gone> {
    wire.send(&mut |to| {
        to[..what.len()].copy_from_slice(what);
        what.len()
    })
}

/// The list that a cell belongs to.
fn list(cell: [i32; 2]) -> usize {
    ((cell[0] & 7) | (cell[1] & 7) << 3) as usize
}

/// What a room goes by when it hears somebody.
#[derive(Clone, Copy)]
struct Here {
    bot_key: Option<[u8; 16]>,
    heroes: u32,
    reach: Reach,
}

impl Slot {
    fn empty() -> Slot {
        Slot {
            id: Id(0),
            times: 0,
            has_said_hello: false,
            known: None,
            check: Check::new(),
            time: None,
            spoke: 0,
            checked: 0,
            sent: 0,
            heard: 0,
            // Who comes stands beside who was there for a moment.
            seen: Vec::with_capacity(2 * MOST_SEEN),
            near: 0,
            walked: None,
            knows: [None; CELLS],
            begun: 0,
            is_bot: false,
            is_refused: false,
            name: None,
            names: 0,
            named: 0,
            is_new_name: false,
        }
    }

    /// Whom others can see.
    fn shown(&self) -> Option<&Known> {
        self.known.as_ref().filter(|k| !k.watches)
    }

    /// False: they are to go.
    fn hear(
        &mut self,
        wire: &mut dyn Wire,
        said: &[u8],
        now: u32,
        here: Here,
        stats: &mut Stats,
    ) -> bool {
        let Here { bot_key, heroes, reach } = here;
        let quiet = now.wrapping_sub(self.spoke);
        if !self.has_said_hello {
            let Some(hello) = Hello::read(said) else {
                return false;
            };
            // It wouldn't understand half of what is said here, or would show others as whom they aren't.
            if !hello.fits(Hello::with(heroes)) {
                wire.end(Why::OTHER_RELEASE);
                self.is_refused = true;
                return false;
            }
            self.has_said_hello = true;
            self.spoke = now;
            let welcome = Welcome {
                version: VERSION,
                id: self.id,
            };
            let answer = say(wire, &welcome.write());
            (self.sent, self.heard) = (now, now as u16);
            return answer.is_ok();
        }
        if let Some(Ask { sent }) = Ask::read(said) {
            // Behind something else it would come late, and be worth nothing.
            return match wire.is_free() {
                Ok(true) => say(wire, &Answer { time: now, sent }.write()).is_ok(),
                Ok(false) => true,
                Err(_) => false,
            };
        }
        if let Some(bot) = IsBot::read(said) {
            self.is_bot |= bot_key == Some(bot.key);
            return true;
        }
        if let Some(called) = Called::read(said) {
            // Whoever isn't allowed a name keeps the one they had.
            let name = called.map(|c| c.name);
            if let Some(name) = name.filter(|n| self.is_bot || !n.is_a_bots()) {
                self.is_new_name |= self.name != Some(name);
                self.name = Some(name);
            }
            return true;
        }
        let Some(mine) = Mine::read(said) else {
            return false;
        };
        self.spoke = now;
        // 0 is also what a page says that has heard nothing yet.
        if mine.heard != 0 {
            self.heard = mine.heard;
        }
        let ahead = now.wrapping_sub(mine.time) as i32 as f32;
        let ahead = match self.time {
            Some((time, _)) if mine.time.wrapping_sub(time) as i32 <= 0 => {
                stats.old += 1;
                return true;
            }
            Some((_, was)) => ahead.min(was + CREEPS * quiet as f32 / 1000.0),
            None => ahead,
        };
        self.time = Some((mine.time, ahead));
        // They have forgotten everything that is told only once.
        if self.begun != mine.begun {
            self.begun = mine.begun;
            self.knows = [None; CELLS];
            self.seen.iter_mut().for_each(|s| s.named = 0);
        }
        let at = mine.time.wrapping_add(ahead as i32 as u32);
        let at = now.wrapping_sub(now.wrapping_sub(at).min(OLDEST));
        let was = self.known.filter(|k| k.watches == mine.watches);
        if !mine.watches {
            let dt = now.wrapping_sub(self.checked) as f32 / 1000.0;
            self.checked = now;
            let verdict = self
                .check
                .go(reach, was.as_ref().map(|k| &k.state), &mine.state, dt);
            match verdict {
                Verdict::Right => {}
                Verdict::Leap => stats.leaps += u64::from(was.is_some()),
                Verdict::Refused => {
                    stats.refused += 1;
                    return true;
                }
            }
        }
        let moved = match was {
            Some(k) if k.state == mine.state => k.moved,
            _ => now,
        };
        self.known = Some(Known {
            state: mine.state,
            watches: mine.watches,
            at,
            moved,
            goes: mine.goes.unwrap_or_default(),
        });
        true
    }

    /// Lets others hear of a new name, if the last one isn't too fresh.
    fn name_goes_out(&mut self, now: u32) {
        if self.is_new_name && (self.names == 0 || now.wrapping_sub(self.named) >= NAMES_MS) {
            (self.is_new_name, self.named) = (false, now);
            self.names = self.names.wrapping_add(1).max(1);
        }
    }

    /// Whether news would come there, and not only wait.
    fn takes(&self, now: u32) -> bool {
        let on_its_way = (self.sent as u16).wrapping_sub(self.heard);
        // The last bits run over: what is heard can't be later than what was sent.
        let is_late = on_its_way > ON_ITS_WAY_MS && on_its_way < u16::MAX / 2;
        !is_late || now.wrapping_sub(self.sent) > TRIES_MS
    }
}

impl Room {
    pub fn new() -> Self {
        Self::of(MOST_PEOPLE)
    }

    /// A smaller one, for at most so many.
    pub fn of(people: usize) -> Self {
        let people = people.min(MOST_PEOPLE);
        Self {
            wires: (0..people).map(|_| None).collect(),
            slots: (0..people).map(|_| Slot::empty()).collect(),
            free: (0..people as u16).collect(),
            packed: vec![Packed::NONE; people],
            first: [NOBODY; LISTS],
            next: vec![NOBODY; people],
            around: Vec::with_capacity(people),
            was: vec![None; people],
            gone: Vec::with_capacity(MOST_SEEN),
            page: vec![0; News::MOST_BYTES],
            tick: 0,
            stats: Stats::default(),
            yards: None,
            walks: Vec::with_capacity(people),
            bot_key: None,
            heroes: 0,
            going: Vec::new(),
        }
    }

    pub fn is_empty(&self) -> bool {
        self.free.len() == self.wires.len() && self.going.is_empty()
    }

    /// Somebody new. If all numbers are taken they hear that at once.
    pub fn enter(&mut self, mut wire: Box<dyn Wire>, now: u32) {
        let Some(number) = self.free.pop_front() else {
            wire.end(Why::FULL);
            return self.goes(wire, now);
        };
        let slot = &mut self.slots[usize::from(number)];
        slot.times += 1;
        slot.id = Id::new(usize::from(number), slot.times);
        self.wires[usize::from(number)] = Some(wire);
        (slot.has_said_hello, slot.known, slot.time) = (false, None, None);
        (slot.spoke, slot.checked) = (now, now);
        (slot.sent, slot.near) = (now, 0);
        slot.check = Check::new();
        slot.seen.clear();
        (slot.walked, slot.knows, slot.begun) = (None, [None; CELLS], 0);
        (slot.is_bot, slot.name, slot.names, slot.is_new_name) = (false, None, 0, false);
        slot.is_refused = false;
    }

    /// The server is about to stop: everybody hears that, so that their pages say so and soon ask again.
    pub fn close(&mut self, now: u32) {
        for i in 0..self.wires.len() {
            if let Some(mut wire) = self.wires[i].take() {
                wire.end(RESTARTS);
                self.slots[i].known = None;
                self.free.push_back(i as u16);
                self.goes(wire, now);
            }
        }
    }

    /// The last word is said. If the line were cut now, what is still coming in would take it away again.
    fn goes(&mut self, wire: Box<dyn Wire>, now: u32) {
        if self.going.len() < GOING {
            self.going.push((wire, now));
        }
    }

    fn leave(&mut self, i: usize) {
        let wire = self.wires[i].take();
        self.slots[i].known = None;
        self.free.push_back(i as u16);
        if let Some(wire) = wire.filter(|_| self.slots[i].is_refused) {
            self.goes(wire, self.slots[i].spoke);
        }
    }

    /// `now`: milliseconds, `TICK_MS` after the last time.
    pub fn go(&mut self, now: u32) {
        self.hear(now);
        self.sort_in(now);
        self.push(now);
        for i in 0..self.wires.len() {
            let is_there = self.wires[i].is_some();
            if !is_there {
                continue;
            }
            let told = self.tell(i, now).and_then(|()| self.tell_names(i, now));
            if told.and_then(|()| self.tell_things(i, now)).is_err() {
                self.leave(i);
            }
        }
        self.tick = self.tick.wrapping_add(1);
        self.stats.ticks += 1;
        self.stats.people = (self.wires.len() - self.free.len()) as u32;
    }

    fn hear(&mut self, now: u32) {
        let mut said = [0; 128];
        let here = Here {
            bot_key: self.bot_key,
            heroes: self.heroes,
            reach: self.yards.as_ref().map(|y| y.reach).unwrap_or_default(),
        };
        self.going.retain_mut(|(wire, since)| {
            let more = (0..HEARS).try_for_each(|_| wire.hear(&mut said).map(drop));
            more.is_ok() && now.wrapping_sub(*since) < GOES_MS
        });
        for i in 0..self.wires.len() {
            for _ in 0..HEARS {
                let slot = &mut self.slots[i];
                let Some(wire) = &mut self.wires[i] else {
                    break;
                };
                let is_well = match wire.hear(&mut said) {
                    Ok(Some(len)) => {
                        self.stats.bytes_in += len as u64;
                        self.stats.messages_in += 1;
                        slot.hear(
                            &mut **wire,
                            &said[..len],
                            now,
                            here,
                            &mut self.stats,
                        )
                    }
                    Ok(None) if now.wrapping_sub(slot.spoke) <= SILENT_MS => break,
                    _ => false,
                };
                if !is_well {
                    self.leave(i);
                }
            }
            self.slots[i].name_goes_out(now);
        }
    }

    /// Lets everybody push what they stand against.
    fn push(&mut self, now: u32) {
        let Some(yards) = &mut self.yards else { return };
        self.walks.clear();
        for (i, slot) in self.slots.iter_mut().enumerate() {
            let state = slot.shown().map(|k| (k.state, k.goes));
            // Also from a deck that moves: `feet` is where they are in the world, or what this world has of it.
            let Some((s, goes)) = state else {
                slot.walked = None;
                continue;
            };
            let was = slot.walked.replace((s.cell, s.feet, s.deck));
            let from = was.map_or(s.feet, |(cell, feet, _)| {
                let by = |i: usize| (cell[i] - s.cell[i]) as f32 * PITCH;
                [feet[0] + by(0), feet[1], feet[2] + by(1)]
            });
            // Another place at once isn't a way there.
            let is_leap = (0..3).any(|i| (from[i] - s.feet[i]).abs() > LEAP);
            self.walks.push((
                i as u16,
                Walks {
                    cell: s.cell,
                    from: if is_leap { s.feet } else { from },
                    to: s.feet,
                    goes,
                    rides: s.rides != 0,
                    deck: s.deck.map(|d| {
                        let old = was.and_then(|w| w.2).filter(|w| w.number == d.number);
                        let near =
                            |o: &net::Deck| (0..3).all(|i| (o.feet[i] - d.feet[i]).abs() < LEAP);
                        let from = old.filter(near).map_or(d.feet, |o| o.feet);
                        (d.number, from, d.feet)
                    }),
                },
            ));
        }
        yards.go(now, self.walks.iter().copied());
    }

    /// What has moved of the crates round `i`. If the line is busy they hear it with the next tick's.
    fn tell_things(&mut self, i: usize, now: u32) -> Result<(), Gone> {
        let (Some(yards), Some(wire)) = (&mut self.yards, &mut self.wires[i]) else {
            return Ok(());
        };
        let slot = &mut self.slots[i];
        let Some(k) = &slot.known else { return Ok(()) };
        if !slot.takes(now) {
            return Ok(());
        }
        let yours = slot.time.map_or(0, |t| t.0);
        let cells = yards.around(k.state.cell, k.state.feet);
        yards::keep(&mut slot.knows, &cells);
        for cell in cells.into_iter().flatten() {
            let Some(knows) = yards::place_of(&mut slot.knows, cell) else {
                break;
            };
            if !wire.is_free()? {
                break;
            }
            if let Some(len) = yards.tell(i as u16, knows, cell, [now, yours], &mut self.page) {
                self.stats.bytes_out += len as u64;
                say(&mut **wire, &self.page[..len])?;
            }
        }
        Ok(())
    }

    /// What those are called whom `i` sees, the nearest first. Each name is told once.
    fn tell_names(&mut self, i: usize, now: u32) -> Result<(), Gone> {
        let Some(wire) = &mut self.wires[i] else {
            return Ok(());
        };
        if !self.slots[i].takes(now) || !wire.is_free()? {
            return Ok(());
        }
        let mut seen = std::mem::take(&mut self.slots[i].seen);
        let mut many = 0;
        let list = seen.iter_mut().filter_map(|s| {
            let slot = &self.slots[s.id.number()];
            let name = slot
                .name
                .filter(|_| slot.id == s.id && slot.names != s.named)?;
            // A newer one waits until it may go out.
            if slot.names == 0 || slot.is_new_name {
                return None;
            }
            s.named = slot.names;
            many += 1;
            Some((s.id, name))
        });
        let len = Names::write(&mut self.page, list);
        self.slots[i].seen = seen;
        if many == 0 {
            return Ok(());
        }
        self.stats.bytes_out += len as u64;
        say(&mut **wire, &self.page[..len])
    }

    /// Packs everybody once, and puts them into the list of their cell.
    fn sort_in(&mut self, now: u32) {
        self.first = [NOBODY; LISTS];
        for (i, slot) in self.slots.iter().enumerate() {
            let Some(k) = slot.shown() else { continue };
            self.packed[i] = k.state.pack(slot.id, now.wrapping_sub(k.at));
            let first = &mut self.first[list(k.state.cell)];
            (self.next[i], *first) = (*first, i as u16);
        }
    }

    /// Who is in sight of `i` now. Fills `gone` with those who no longer are.
    fn look(&mut self, i: usize) {
        self.gone.clear();
        let Some(me) = self.slots[i].known else {
            return;
        };
        for s in &self.slots[i].seen {
            self.was[s.id.number()] = Some((s.waits, s.named));
        }
        self.around.clear();
        for dz in -2..=2 {
            for dx in -2..=2 {
                let mut at = self.first[list([me.state.cell[0] + dx, me.state.cell[1] + dz])];
                while at != NOBODY {
                    let k = usize::from(at);
                    if k != i
                        && let Some(other) = self.slots[k].shown()
                    {
                        let [x, y, z] = other.state.from(&me.state);
                        let far = (x * x + y * y + z * z).sqrt();
                        let is_seen = self.was[k].is_some();
                        if far < SIGHT[usize::from(is_seen)] {
                            let far = far * if is_seen { HOLDS } else { 1.0 };
                            self.around.push((far, at));
                        }
                    }
                    at = self.next[k];
                }
            }
        }
        let nearer = |a: &(f32, u16), b: &(f32, u16)| a.0.total_cmp(&b.0);
        if self.around.len() > MOST_SEEN {
            self.around.select_nth_unstable_by(MOST_SEEN, nearer);
            self.around.truncate(MOST_SEEN);
        }
        if self.around.len() > NEAR {
            self.around.select_nth_unstable_by(NEAR, nearer);
        }
        // The near ones to the front, whatever order they are in there.
        let mut near = 0;
        for k in 0..self.around.len().min(NEAR) {
            if self.around[k].0 < NEAR_M {
                self.around.swap(near, k);
                near += 1;
            }
        }
        // Somebody else may have the number by now.
        for s in &self.slots[i].seen {
            if self.slots[s.id.number()].id != s.id {
                self.was[s.id.number()] = None;
                self.gone.push(s.id);
            }
        }
        let mut seen = std::mem::take(&mut self.slots[i].seen);
        let old = seen.len();
        for &(_, k) in &self.around {
            let (waits, named) = self.was[usize::from(k)].take().unwrap_or((NEW, 0));
            let id = self.slots[usize::from(k)].id;
            seen.push(Seen { id, waits, named });
        }
        for s in &seen[..old] {
            if self.was[s.id.number()].take().is_some() {
                self.gone.push(s.id);
            }
        }
        seen.drain(..old);
        (self.slots[i].seen, self.slots[i].near) = (seen, near);
    }

    /// News for `i`, if there is any and it would get there.
    fn tell(&mut self, i: usize, now: u32) -> Result<(), Gone> {
        let Some(wire) = &mut self.wires[i] else {
            return Ok(());
        };
        let is_free = wire.is_free()?;
        if !self.slots[i].has_said_hello {
            return Ok(());
        }
        for s in &mut self.slots[i].seen {
            s.waits = s.waits.saturating_add(u8::from(s.waits < NEW - 1));
        }
        // Who gets nothing now sees the same ones as before, so that no word of who went is lost.
        if !is_free || !self.slots[i].takes(now) {
            self.stats.skipped += 1;
            return Ok(());
        }
        self.gone.clear();
        if self.tick.wrapping_add(i as u32).is_multiple_of(LOOKS) {
            self.look(i);
        }
        let mut seen = std::mem::take(&mut self.slots[i].seen);
        let near = self.slots[i].near;
        let (mut news, mut states) = (Writer::new(&mut self.page, now), 0);
        for (n, s) in seen.iter_mut().enumerate() {
            let k = s.id.number();
            // Whoever went in this tick is told of at the next look.
            let known = self.slots[k].shown();
            let Some(known) = known.filter(|_| self.slots[k].id == s.id) else {
                continue;
            };
            let due = match now.wrapping_sub(known.moved) {
                STILL_MS.. => STILL_TICKS,
                _ if n < near => 1,
                _ if known.is_fast() => FAST_TICKS,
                _ => FAR_TICKS,
            };
            if s.waits < due {
                continue;
            }
            // Those who came at once are told of in different ticks from then on.
            s.waits = if s.waits == NEW { (k % 4) as u8 } else { 0 };
            news.state(&self.packed[k]);
            states += 1;
        }
        self.gone.iter().for_each(|&id| news.gone(id));
        let len = news.done();
        let slot = &mut self.slots[i];
        slot.seen = seen;
        // Now and then also that there is nothing new: so they know that we are here.
        if states == 0 && self.gone.is_empty() && now.wrapping_sub(slot.sent) < QUIET_MS {
            return Ok(());
        }
        slot.sent = now;
        self.stats.states_out += states;
        self.stats.bytes_out += len as u64;
        match &mut self.wires[i] {
            Some(wire) => say(&mut **wire, &self.page[..len]),
            None => Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use net::{Company, TICK_MS};
    use std::cell::RefCell;
    use std::rc::Rc;
    use std::sync::{Arc, Mutex};

    /// Both ends of a line in memory.
    #[derive(Default)]
    struct Line {
        to_room: VecDeque<Vec<u8>>,
        to_page: VecDeque<Vec<u8>>,
        is_shut: bool,
        is_stuck: bool,
        last_word: Option<Why>,
    }
    #[derive(Clone, Default)]
    struct End(Arc<Mutex<Line>>);
    impl Wire for End {
        fn hear(&mut self, into: &mut [u8]) -> Result<Option<usize>, Gone> {
            let mut l = self.0.lock().unwrap();
            match l.to_room.pop_front() {
                Some(m) => {
                    into[..m.len()].copy_from_slice(&m);
                    Ok(Some(m.len()))
                }
                None if l.is_shut => Err(Gone),
                None => Ok(None),
            }
        }
        fn is_free(&mut self) -> Result<bool, Gone> {
            Ok(!self.0.lock().unwrap().is_stuck)
        }
        fn send(&mut self, write: &mut dyn FnMut(&mut [u8]) -> usize) -> Result<(), Gone> {
            let mut b = vec![0; News::MOST_BYTES];
            let len = write(&mut b);
            b.truncate(len);
            self.0.lock().unwrap().to_page.push_back(b);
            Ok(())
        }
        fn end(&mut self, why: Why) {
            self.0.lock().unwrap().last_word = Some(why);
        }
    }

    struct Page {
        end: End,
        id: Id,
        heard: u16,
        states: usize,
        bytes: usize,
        gone: Vec<Id>,
        company: Company,
        begun: u8,
        names: Vec<(Id, String)>,
    }
    impl Page {
        fn enter(room: &mut Room, now: u32) -> Page {
            let end = End::default();
            let hello = Hello::OURS.write().to_vec();
            end.0.lock().unwrap().to_room.push_back(hello);
            room.enter(Box::new(end.clone()), now);
            Page {
                end,
                id: Id(0),
                heard: 0,
                states: 0,
                bytes: 0,
                gone: Vec::new(),
                company: Company::new(),
                begun: 0,
                names: Vec::new(),
            }
        }
        fn call(&self, name: &str) {
            let name = Name::of(name).unwrap();
            let mut b = [0; Called::MOST_BYTES];
            let len = Called { name }.write(&mut b);
            self.end
                .0
                .lock()
                .unwrap()
                .to_room
                .push_back(b[..len].to_vec());
        }
        fn say(&self, time: u32, state: State, watches: bool) {
            let mine = Mine {
                watches,
                heard: self.heard,
                time,
                state,
                goes: None,
                begun: self.begun,
            };
            let mut l = self.end.0.lock().unwrap();
            let mut b = [0; Mine::MOST_BYTES];
            let len = mine.write(&mut b);
            l.to_room.push_back(b[..len].to_vec());
        }
        fn hear(&mut self, now: u32, near: [i32; 2]) {
            let came: Vec<_> = self.end.0.lock().unwrap().to_page.drain(..).collect();
            for m in came {
                if let Some(w) = Welcome::read(&m) {
                    self.id = w.id;
                    continue;
                }
                if let Some(n) = Names::read(&m) {
                    self.names
                        .extend(n.list().map(|(id, n)| (id, n.as_str().to_string())));
                    continue;
                }
                let news = News::read(&m).unwrap();
                self.states += news.states().count();
                self.bytes += m.len();
                self.gone.extend(news.gone());
                self.company.hear(&news, f64::from(now), near);
                self.heard = self.company.heard();
            }
        }
    }
    fn at(x: f32, z: f32) -> State {
        State {
            feet: [x, 0.0, z],
            on_ground: true,
            ..State::default()
        }
        .settled()
    }

    /// So many people on a square of `wide` metres, each going round a small circle.
    fn crowd(
        many: usize,
        wide: f32,
        ticks: u32,
        mut each: impl FnMut(u32, &mut Room, &mut [Page]),
    ) {
        let mut room = Room::new();
        let mut pages: Vec<Page> = (0..many).map(|_| Page::enter(&mut room, 1000)).collect();
        let row = (many as f32).sqrt().ceil() as usize;
        for t in 0..ticks {
            let now = 1000 + t * TICK_MS;
            for (i, p) in pages.iter_mut().enumerate() {
                let place = |n: usize| (n as f32 / row as f32 - 0.5) * wide;
                let a = now as f32 / 1000.0 + i as f32;
                let s = at(
                    place(i % row) + a.cos() * 3.0,
                    place(i / row) + a.sin() * 3.0,
                );
                p.say(now + 77 * i as u32, s, false);
            }
            room.go(now);
            pages.iter_mut().for_each(|p| p.hear(now, [0, 0]));
            each(t, &mut room, &mut pages);
        }
    }

    #[test]
    fn two_see_each_other_and_nobody_themselves() {
        crowd(2, 10.0, 40, |t, _, pages| {
            if t < 10 {
                return;
            }
            let ids = [pages[0].id, pages[1].id];
            let now = f64::from(1000 + t * TICK_MS);
            for (p, other) in pages.iter_mut().zip([ids[1], ids[0]]) {
                let all: Vec<Id> = p.company.people(now).iter().map(|p| p.id).collect();
                assert_eq!(all, [other]);
            }
        });
    }

    #[test]
    fn a_thousand_in_one_place_cost_each_page_the_same() {
        let last = Rc::new(RefCell::new((0, 0)));
        crowd(1000, 200.0, 60, |t, room, pages| {
            let sum = |f: fn(&Page) -> usize| pages.iter().map(f).sum::<usize>();
            let now = (sum(|p| p.states), sum(|p| p.bytes));
            if t >= 20 {
                // 40 near ones 20 times a second and 160 far ones 5 times: 80 states in a tick.
                let states = now.0 - last.borrow().0;
                assert!(states <= 1000 * 95, "{states}");
                assert!(
                    pages
                        .iter_mut()
                        .all(|p| p.company.people(f64::from(1000 + t * 50)).len() == MOST_SEEN)
                );
            }
            *last.borrow_mut() = now;
            assert_eq!(
                (room.stats.refused, room.stats.skipped, room.stats.old),
                (0, 0, 0)
            );
        });
    }

    #[test]
    fn who_goes_far_or_away_is_told_to_be_gone() {
        let mut room = Room::new();
        let mut a = Page::enter(&mut room, 0);
        let mut b = Page::enter(&mut room, 0);
        let mut x = 0.0;
        let mut seen = Vec::new();
        for t in 1..700 {
            let now = t * TICK_MS;
            x += 2.0;
            a.say(now, at(0.0, 0.0), false);
            b.say(now, at(x, 0.0), false);
            room.go(now);
            a.hear(now, [0, 0]);
            b.hear(now, at(x, 0.0).cell);
            seen.push((x, a.company.people(f64::from(now)).len()));
        }
        let lost = seen
            .iter()
            .filter(|s| s.1 == 1)
            .map(|s| s.0)
            .fold(0.0, f32::max);
        assert!((1150.0..1170.0).contains(&lost), "{lost}");
        assert_eq!(
            (a.gone.as_slice(), b.gone.as_slice()),
            (&[b.id][..], &[a.id][..])
        );

        // Back near, and then the page is closed. Its number goes to nobody else for now.
        for t in 700..720 {
            let now = t * TICK_MS;
            b.say(now, at(5.0, 0.0), false);
            a.say(now, at(0.0, 0.0), false);
            room.go(now);
            a.hear(now, [0, 0]);
        }
        assert_eq!(a.company.people(36_000.0).len(), 1);
        b.end.0.lock().unwrap().is_shut = true;
        for t in 720..726 {
            a.say(t * TICK_MS, at(0.0, 0.0), false);
            room.go(t * TICK_MS);
            a.hear(t * TICK_MS, [0, 0]);
        }
        assert_eq!((a.gone.len(), a.company.people(36_300.0).len()), (2, 0));
        let mut c = Page::enter(&mut room, 36_300);
        room.go(36_300);
        c.hear(36_300, [0, 0]);
        assert!(c.id != b.id && c.id.number() == 2);
    }

    #[test]
    fn a_line_that_doubles_and_holds_back_stops_no_rider() {
        let mut room = Room::new();
        let a = Page::enter(&mut room, 0);
        let mut line: Vec<(u32, u32)> = Vec::new();
        let mut r = 9u32;
        for t in 1..1200 {
            let now = t * TICK_MS;
            for _ in 0..2 {
                r = r.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                line.push((now + (r >> 8) % 250, now));
            }
            line.sort();
            while line.first().is_some_and(|m| m.0 <= now) {
                let at_ms = line.remove(0).1;
                a.say(at_ms, at(at_ms as f32 * 0.04 - 1200.0, 0.0), false);
            }
            room.go(now);
        }
        assert_eq!((room.stats.refused, room.stats.leaps), (0, 0));
        assert!(room.stats.old > 1000);
    }

    #[test]
    fn who_watches_sees_and_isnt_seen() {
        let mut room = Room::new();
        let (mut a, mut b) = (Page::enter(&mut room, 0), Page::enter(&mut room, 0));
        for t in 1..20 {
            let now = t * TICK_MS;
            a.say(now, at(t as f32 * 30.0, 0.0), true);
            b.say(now, at(3.0, 0.0), false);
            room.go(now);
            a.hear(now, [0, 0]);
            b.hear(now, [0, 0]);
        }
        assert_eq!(
            (a.company.people(950.0).len(), b.company.people(950.0).len()),
            (1, 0)
        );
        assert_eq!(room.stats.refused, 0);
    }

    #[test]
    fn a_name_is_told_once_and_again_when_it_is_new_or_forgotten() {
        let mut room = Room::new();
        room.bot_key = Some([5; 16]);
        let mut pages = [0; 3].map(|_| Page::enter(&mut room, 0));
        let mut go = |from: u32, to: u32, pages: &mut [Page; 3]| {
            for t in from..to {
                let now = t * TICK_MS;
                for (k, p) in pages.iter().enumerate() {
                    p.say(now, at(k as f32 * 3.0, 0.0), false);
                }
                room.go(now);
                pages.iter_mut().for_each(|p| p.hear(now, [0, 0]));
            }
            pages.each_mut().map(|p| std::mem::take(&mut p.names))
        };
        pages[0].call("Quiet Otter");
        pages[1].call("Bot Ada");
        let told = go(1, 10, &mut pages);
        let ids = pages.each_ref().map(|p| p.id);
        let otter = |s: &str| vec![(ids[0], s.to_string())];
        assert_eq!(told, [vec![], otter("Quiet Otter"), otter("Quiet Otter")]);
        // With the key it is a bot. A wrong one changes nothing.
        for key in [[4; 16], [5; 16]] {
            let l = &pages[1].end.0;
            l.lock()
                .unwrap()
                .to_room
                .push_back(IsBot { key }.write().to_vec());
            pages[1].call("Bot Ada");
            let told = go(
                if key[0] == 4 { 10 } else { 15 },
                if key[0] == 4 { 15 } else { 20 },
                &mut pages,
            );
            assert_eq!(told[0].len(), usize::from(key[0] == 5));
        }
        // Nobody can shout with names: of many in a second the last one counts.
        go(20, 40, &mut pages);
        for k in 0..6 {
            pages[0].call(&format!("Otter {k}"));
        }
        assert_eq!(go(40, 45, &mut pages)[1], otter("Otter 5"));
        pages[0].call("Badger");
        pages[0].call("Fox");
        assert_eq!(go(45, 50, &mut pages)[1], []);
        assert_eq!(go(50, 70, &mut pages)[1], otter("Fox"));
        // A page that has slept hears all of them again, and only that page.
        pages[2].begun = 1;
        let told = go(70, 80, &mut pages);
        assert_eq!(told.map(|t| t.len()), [0, 0, 2]);
    }

    #[test]
    fn a_slow_reader_misses_the_old_and_holds_up_nobody() {
        crowd(30, 50.0, 200, |t, room, pages| {
            let is_stuck = (20..120).contains(&t);
            pages[0].end.0.lock().unwrap().is_stuck = is_stuck;
            if is_stuck && t > 20 {
                assert!(pages[0].end.0.lock().unwrap().to_page.is_empty());
            }
            if t == 119 {
                assert_eq!(room.stats.skipped, 99);
            }
            if t == 150 {
                assert_eq!(pages[0].company.people(f64::from(1000 + t * 50)).len(), 29);
            }
        });
        // One whose line takes everything and brings it to nobody: the news stops, and is tried now and then.
        let mut room = Room::new();
        let (a, mut b) = (Page::enter(&mut room, 0), Page::enter(&mut room, 0));
        for t in 1..200 {
            a.say(t * TICK_MS, at(t as f32 * 0.1, 0.0), false);
            b.say(t * TICK_MS, at(t as f32 * 0.1, 2.0), false);
            room.go(t * TICK_MS);
            b.hear(t * TICK_MS, [0, 0]);
        }
        let waiting = a.end.0.lock().unwrap().to_page.len();
        assert!((15..25).contains(&waiting), "{waiting}");
        assert!(b.states > 190, "{}", b.states);
    }

    #[test]
    fn whoever_has_another_list_of_heroes_loads_the_page_again() {
        let mut room = Room::new();
        room.heroes = 7;
        let said = [vec![0, 7], Hello::OURS.write()[..6].to_vec(), Hello::with(8).write().to_vec(), Hello::with(7).write().to_vec()];
        let mut pages = said.map(|hello| {
            let page = Page::enter(&mut room, 0);
            page.end.0.lock().unwrap().to_room[0] = hello;
            page
        });
        room.go(50);
        pages.iter_mut().for_each(|p| p.hear(50, [0, 0]));
        let words = pages.map(|p| p.end.0.lock().unwrap().last_word);
        // The second is as a page of before says it, only that its other number fits here by chance.
        assert_eq!(words, [Some(Why::OTHER_RELEASE), None, Some(Why::OTHER_RELEASE), None]);
    }

    #[test]
    fn silence_nonsense_and_other_versions_end_it() {
        let mut room = Room::new();
        let silent = Page::enter(&mut room, 0);
        let odd = Page::enter(&mut room, 0);
        let mut old = Page::enter(&mut room, 0);
        let mut newer = Page::enter(&mut room, 0);
        for (page, hello) in [
            (&old, vec![0, 5]),
            (
                &newer,
                Hello {
                    release: 1,
                    ..Hello::OURS
                }
                .write()
                .to_vec(),
            ),
        ] {
            page.end.0.lock().unwrap().to_room[0] = hello;
        }
        room.go(50);
        assert_eq!(room.stats.people, 2);
        for page in [&mut old, &mut newer] {
            page.hear(50, [0, 0]);
            assert_eq!(page.id, Id(0), "it isn't let in");
            assert_eq!(
                page.end.0.lock().unwrap().last_word,
                Some(Why::OTHER_RELEASE)
            );
        }
        odd.end.0.lock().unwrap().to_room.push_back(vec![1, 2, 3]);
        room.go(100);
        assert_eq!(room.stats.people, 1);
        room.go(10_000);
        assert_eq!(room.stats.people, 1);
        room.go(10_200);
        assert!(room.is_empty());
        drop(silent);
        // More than there are numbers.
        let all: Vec<Page> = (0..MOST_PEOPLE + 5)
            .map(|_| Page::enter(&mut room, 20_000))
            .collect();
        room.go(20_000);
        assert_eq!((room.stats.people, all.len()), (1024, 1029));
        let is_full = |p: &&Page| p.end.0.lock().unwrap().last_word == Some(Why::FULL);
        assert_eq!(all.iter().filter(is_full).count(), 5);
    }
}
