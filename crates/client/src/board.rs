//! A board in shared memory on which loaders leave work for each other. `jobs` says what that work is.
//!
//! It has a few slots. A slot goes from `EMPTY` by `FILLING` to `READY` and by `TAKEN` back to `EMPTY`, or to
//! `FAILED` if its owner, the loader that wrote it, has to see to a part of the job.
//!
//! A loader may die with a slot in its hands, or stand still for a long time. So a job that nobody finishes goes
//! back to its owner, and a slot that nobody finishes filling is free again: see `look_after`. Nobody else tries
//! the same job at once, because it may be what killed the first one. The first one may still wake up. That does
//! no harm, because each time that somebody takes or fills a slot, its state is a number that doesn't come again
//! for 8 million times, and only the one whose number still stands there may go on. Whoever comes too late throws
//! its work away. Should one have stood still in the middle of writing, the sums show it.

use std::cell::Cell;

/// One being done and one that waits, for each of four loaders.
pub const SLOTS: u32 = 8;
/// Slots that are kept free for what the picture lacks now.
const URGENT_ONLY: u32 = 2;
/// Bytes of one job.
pub const SLOT: u32 = 512 << 10;
/// Words of a slot's head, and before the first of them.
const HEAD: u32 = 16;
/// What all jobs of a zone take (`plan::Kit`) goes with each of them, up to so many bytes. A larger one lies on a
/// shelf once. The city's has 522,632, which left no room in a slot for the job itself: so one loader did all of
/// the city alone, and the other three stood still (2026-12-28).
pub const LARGE: usize = 128 << 10;
/// Shelves, and the bytes of one. The browser only takes memory for what has been written to.
const SHELVES: u32 = 2;
const SHELF: u32 = 2 << 20;
/// Bytes of all heads, which come first: the board's own, the slots' and the shelves'.
const HEADS: u32 = 4 * HEAD * (1 + SLOTS + SHELVES);
/// Bytes of the whole board. It is the same for any number of zones.
pub const SIZE: u32 = HEADS + SLOTS * SLOT + SHELVES * SHELF;
/// The word that goes up when there is something new for others.
pub const NEWS: u32 = 0;
/// These count up on the board and not in each loader, so that one that is started anew uses no number again.
/// First, how often somebody took or filled a slot.
const STATES: u32 = 1;
/// How many zones have been opened.
const ZONES: u32 = 2;
/// From here on, for each loader, bytes of the zones that it has open.
const OPEN: u32 = 8;
/// A state has three bits for a loader.
const LOADERS: u32 = 8;

// What a slot's head has, by word.
const STATE: u32 = 0;
/// The least comes first. Below 0 it is something that the picture lacks now.
const URGENCY: u32 = 1;
/// The number of the zone it is about.
const ZONE: u32 = 2;
/// Bytes of each part of the job.
const PARTS: u32 = 3;
pub const PART_COUNT: usize = 3;
/// The sum of each part.
const SUMS: u32 = 6;
/// The sum of all that and of whose job it is, but for the urgency, which does no harm if it is wrong.
const WHOLE: u32 = 9;

// What a shelf's head has, by word.
/// The number of the zone whose kit lies there. 0: nothing does. Below 0: a loader is writing, see `mark`.
const WHOSE: u32 = 0;
const LENGTH: u32 = 1;
const SUM: u32 = 2;
/// The state's number when it was written. The one that has been there longest goes first.
const SINCE: u32 = 3;

// The lowest three bits of a state. The next three are its owner. Then `TAKEN` has three for who took it, and
// `READY` one for `CAREFUL`, and the rest is a number that goes up. `FAILED` has one for `LEFT` and then one for
// each question that the owner has to see to.
const EMPTY: i32 = 0;
const READY: i32 = 1;
const FAILED: i32 = 2;
const FILLING: i32 = 3;
const TAKEN: i32 = 4;
const KIND: i32 = 7;
const OWNER_AT: u32 = 3;
const TAKER_AT: u32 = 6;
const NUMBER_AT: u32 = 9;
/// Somebody left the same work lying before. If that was because it kills, it mustn't be its owner who does it:
/// the zone is open nowhere else.
const CAREFUL: i32 = 1 << 6;
/// Whoever had the job didn't finish it.
const LEFT: i32 = 1 << 6;
/// Questions of one job, so that there is a bit for each.
pub const MOST_QUESTIONS: usize = 16;
/// For `finish`, when nothing of a job could be done.
pub const ALL_FAILED: [u32; MOST_QUESTIONS] = {
    let (mut all, mut i) = ([0; MOST_QUESTIONS], 0);
    while i < MOST_QUESTIONS {
        all[i] = i as u32;
        i += 1;
    }
    all
};

/// Can loaders hand on work for a zone whose kit has so many bytes? If not, the one that has it open does all of it
/// alone, and nothing but its slowness shows that. `tables` asks for each zone, and stops.
pub fn takes(kit: usize) -> Result<(), String> {
    if kit <= SHELF as usize {
        return Ok(());
    }
    let (is, most) = (kit as f64 / 1e6, SHELF as f64 / 1e6);
    Err(format!(
        "its lists of models, materials and lights have {is:.2} MB, and {most:.2} are the most that loaders can hand on: \
         one of them would load the whole zone alone, four times slower. Fewer models, or a larger `SHELF` in board.rs"
    ))
}

/// Memory that several workers see. Whatever one wrote before `store` or `turn`, others see once they have
/// loaded that value.
pub trait Memory {
    fn load(&self, word: u32) -> i32;
    fn store(&self, word: u32, value: i32);
    /// Changes a word if it still is `from`.
    fn turn(&self, word: u32, from: i32, to: i32) -> bool;
    fn write(&self, at: u32, bytes: &[u8]);
    fn read(&self, at: u32, out: &mut [u8]);
}

/// One loader's hand on the board.
pub struct Board<M> {
    pub memory: M,
    share: u32,
    /// The state of each slot at the last `look_after`, and for how many of them it has been the same.
    seen: Cell<[(i32, u32); SLOTS as usize]>,
}

/// A slot that this loader fills.
#[derive(Clone, Copy, Debug)]
pub struct Claim {
    pub slot: u32,
    state: i32,
}

/// What `look_after` found, and has seen to.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Late {
    /// A job that nobody finished. It is its owner's again.
    Job,
    /// A slot that somebody began to fill. It is free again.
    Slot,
}

/// What came back of a job that this loader wrote.
#[derive(Debug, PartialEq)]
pub struct Back {
    pub slot: u32,
    /// The questions that this loader has to see to.
    pub numbers: Vec<u32>,
    /// Nobody could tell why: whoever had them stood still.
    pub left: bool,
}

/// A job that this loader has taken.
#[derive(Clone, Copy, Debug)]
pub struct Taken {
    slot: u32,
    /// The slot's state for as long as the job is this loader's.
    state: i32,
    pub zone: u32,
    parts: [u32; PART_COUNT],
    sums: [u32; PART_COUNT],
    /// Its head is as its owner wrote it.
    sound: bool,
}

fn sum(bytes: &[u8]) -> u32 {
    let (words, rest) = bytes.as_chunks::<4>();
    let words = words.iter().map(|w| u32::from_le_bytes(*w));
    let rest = rest.iter().map(|&b| b as u32);
    words.chain(rest).fold(0, u32::wrapping_add)
}

/// The sum of a slot's head.
fn whole(owner: i32, zone: u32, parts: [u32; PART_COUNT], sums: [u32; PART_COUNT]) -> u32 {
    let all = [owner as u32, zone].into_iter().chain(parts).chain(sums);
    all.fold(1, |s: u32, v| {
        (s.rotate_left(5) ^ v).wrapping_mul(0x9e37_79b1)
    })
}

fn words_of(bytes: &[u8]) -> Vec<u32> {
    let (words, _) = bytes.as_chunks::<4>();
    words.iter().map(|w| u32::from_le_bytes(*w)).collect()
}

fn owner(state: i32) -> i32 {
    state >> OWNER_AT & 7
}

fn head(slot: u32, what: u32) -> u32 {
    HEAD * (1 + slot) + what
}

fn place(slot: u32) -> u32 {
    HEADS + slot * SLOT
}

/// The same for a shelf.
fn shelf_head(shelf: u32, what: u32) -> u32 {
    head(SLOTS + shelf, what)
}
fn shelf_place(shelf: u32) -> u32 {
    HEADS + SLOTS * SLOT + shelf * SHELF
}
/// Stands in `WHOSE` while this loader writes.
fn mark(share: u32) -> i32 {
    -1 - share as i32
}

impl<M: Memory> Board<M> {
    pub fn new(memory: M, share: u32) -> Board<M> {
        Board {
            memory,
            share,
            seen: Cell::default(),
        }
    }

    /// The next number of these. Nobody gets the same.
    fn next(&self, word: u32) -> u32 {
        loop {
            let last = self.memory.load(word);
            let next = last.wrapping_add(1);
            if self.memory.turn(word, last, next) {
                return next as u32;
            }
        }
    }

    /// A number for a zone that opens. No other zone has it, in any loader.
    pub fn new_zone(&self) -> u32 {
        self.next(ZONES)
    }

    /// This loader has so many bytes of zones open.
    pub fn has_open(&self, bytes: u64) {
        let bytes = bytes.min(i32::MAX as u64) as i32;
        self.memory.store(OPEN + self.share, bytes);
    }

    /// The others have ended, and nothing is open there any more.
    pub fn others_ended(&self) {
        let others = (0..LOADERS).filter(|&s| s != self.share);
        others.for_each(|s| {
            self.memory.store(OPEN + s, 0);
            self.leaves_shelves(s);
        });
    }

    /// This one has died, and nothing is open there any more.
    pub fn one_ended(&self, share: u32) {
        if share < LOADERS && share != self.share {
            self.memory.store(OPEN + share, 0);
            self.leaves_shelves(share);
        }
    }

    /// What this one, which has ended, was writing is nothing.
    fn leaves_shelves(&self, share: u32) {
        (0..SHELVES).for_each(|s| {
            self.memory.turn(shelf_head(s, WHOSE), mark(share), 0);
        });
    }

    fn shelf_of(&self, zone: u32) -> Option<u32> {
        (0..SHELVES).find(|&s| self.memory.load(shelf_head(s, WHOSE)) == zone as i32)
    }

    /// Lays a zone's kit on a shelf if it isn't there yet. False: not now, somebody else is writing.
    pub fn lay_by(&self, zone: u32, kit: &[u8]) -> bool {
        if self.shelf_of(zone).is_some() {
            return true;
        }
        let load = |s, what| self.memory.load(shelf_head(s, what));
        let all = (0..SHELVES).map(|s| (load(s, WHOSE), load(s, SINCE), s));
        let oldest = all.filter(|a| a.0 >= 0).min_by_key(|a| (a.0 != 0, a.1));
        let Some((was, _, s)) = oldest.filter(|_| kit.len() <= SHELF as usize) else {
            return false;
        };
        if !self.memory.turn(shelf_head(s, WHOSE), was, mark(self.share)) {
            return false;
        }
        self.memory.write(shelf_place(s), kit);
        let since = self.next(STATES) as i32;
        for (what, value) in [(LENGTH, kit.len() as i32), (SUM, sum(kit) as i32), (SINCE, since)] {
            self.memory.store(shelf_head(s, what), value);
        }
        self.memory.turn(shelf_head(s, WHOSE), mark(self.share), zone as i32)
    }

    /// A zone's kit from its shelf. None if it isn't there any more.
    pub fn laid_by(&self, zone: u32) -> Option<Vec<u32>> {
        let s = self.shelf_of(zone)?;
        let load = |what| self.memory.load(shelf_head(s, what)) as u32;
        let (length, right) = (load(LENGTH), load(SUM));
        let mut out = vec![0; length.min(SHELF) as usize];
        self.memory.read(shelf_place(s), &mut out);
        // Somebody may have written another one meanwhile.
        (load(WHOSE) == zone && sum(&out) == right).then(|| words_of(&out))
    }

    /// Bytes of the zones that the other loaders have open.
    pub fn others_have_open(&self) -> u64 {
        let others = (0..LOADERS).filter(|&s| s != self.share);
        others.map(|s| self.memory.load(OPEN + s) as u64).sum()
    }

    /// A state that no slot has had for a long time.
    fn new_state(&self, kind: i32, owner: i32) -> i32 {
        let taker = if kind == TAKEN { self.share } else { 0 };
        kind | owner << OWNER_AT | (self.next(STATES) << NUMBER_AT | taker << TAKER_AT) as i32
    }

    fn load(&self, slot: u32, what: u32) -> i32 {
        self.memory.load(head(slot, what))
    }
    fn store(&self, slot: u32, what: u32, value: i32) {
        self.memory.store(head(slot, what), value);
    }
    fn turn(&self, slot: u32, from: i32, to: i32) -> bool {
        self.memory.turn(head(slot, STATE), from, to)
    }

    /// A slot to fill, for this loader alone. It has to call `give` or `give_up` then.
    pub fn claim(&self, urgency: i32) -> Option<Claim> {
        let free = match urgency < 0 {
            true => SLOTS,
            false => SLOTS - URGENT_ONLY,
        };
        let is_free = |&s: &u32| self.load(s, STATE) == EMPTY;
        (0..free).find(is_free)?; // no number for nothing
        let state = self.new_state(FILLING, self.share as i32);
        let slot = (0..free).find(|&s| self.turn(s, EMPTY, state))?;
        Some(Claim { slot, state })
    }

    pub fn give_up(&self, c: Claim) {
        self.turn(c.slot, c.state, EMPTY);
    }

    /// Writes a job into a claimed slot, for anybody to take, or for anybody else if it is `careful`. False if it
    /// is too large, or if the slot isn't this loader's any more.
    pub fn give(
        &self,
        c: Claim,
        (urgency, careful): (i32, bool),
        zone: u32,
        parts: [&[u8]; PART_COUNT],
    ) -> bool {
        let Claim { slot, state } = c;
        let size: usize = parts.iter().map(|p| p.len()).sum();
        if size > SLOT as usize || self.load(slot, STATE) != state {
            return false;
        }
        let mut at = place(slot);
        let (lens, sums) = (parts.map(|p| p.len() as u32), parts.map(sum));
        for (i, p) in parts.iter().enumerate() {
            self.memory.write(at, p);
            self.store(slot, PARTS + i as u32, lens[i] as i32);
            self.store(slot, SUMS + i as u32, sums[i] as i32);
            at += lens[i];
        }
        self.store(slot, URGENCY, urgency);
        self.store(slot, ZONE, zone as i32);
        self.store(slot, WHOLE, whole(owner(state), zone, lens, sums) as i32);
        let ready = state - FILLING + READY + if careful { CAREFUL } else { 0 };
        self.turn(slot, state, ready)
    }

    /// A job in this state is there for this loader.
    fn may_take(&self, state: i32) -> bool {
        let own = owner(state) as u32 == self.share;
        state & KIND == READY && !(own && state & CAREFUL != 0)
    }

    /// The most urgent job that nobody has taken yet, whosever it is: its urgency and its slot.
    pub fn first(&self) -> Option<(i32, u32)> {
        let ready = (0..SLOTS).filter(|&s| self.may_take(self.load(s, STATE)));
        ready.map(|s| (self.load(s, URGENCY), s)).min()
    }

    /// None if somebody else was quicker. The one who has it must call `finish`.
    pub fn take(&self, slot: u32) -> Option<Taken> {
        let from = self.load(slot, STATE);
        if !self.may_take(from) {
            return None;
        }
        let state = self.new_state(TAKEN, owner(from));
        self.turn(slot, from, state).then(|| {
            let zone = self.load(slot, ZONE) as u32;
            let parts = [0, 1, 2].map(|i| self.load(slot, PARTS + i) as u32);
            let sums = [0, 1, 2].map(|i| self.load(slot, SUMS + i) as u32);
            Taken {
                slot,
                state,
                zone,
                parts,
                sums,
                sound: self.load(slot, WHOLE) as u32 == whole(owner(from), zone, parts, sums),
            }
        })
    }

    /// Whether what this loader wrote into the slot last isn't finished yet, or came back and waits for it.
    pub fn is_out(&self, slot: u32) -> bool {
        let state = self.load(slot, STATE);
        state != EMPTY && owner(state) as u32 == self.share
    }

    /// To be called now and then, as long as the page runs. Gives a job back to its owner that has been in the
    /// same hands `times` times in a row, and frees a slot that has been filled for twice as many. A `CAREFUL`
    /// job that nobody takes goes back too: there may be nobody left. Counting calls and no time means that a
    /// page that stood still for an hour doesn't take everybody's slots when it goes on.
    pub fn look_after(&self, times: u32) -> Option<Late> {
        let mut seen = self.seen.get();
        for (slot, (state, same)) in (0..).zip(&mut seen) {
            let now = self.load(slot, STATE);
            *same = if now == *state { *same + 1 } else { 1 };
            *state = now;
        }
        self.seen.set(seen);
        (0..).zip(seen).find_map(|(slot, (state, same))| {
            let (to, late) = match state & KIND {
                TAKEN if same >= times => (failed(state, &ALL_FAILED) | LEFT, Late::Job),
                READY if state & CAREFUL != 0 && same >= 8 * times => {
                    (failed(state, &ALL_FAILED) | LEFT, Late::Job)
                }
                FILLING if same >= 2 * times => (EMPTY, Late::Slot),
                _ => return None,
            };
            self.turn(slot, state, to).then_some(late)
        })
    }

    /// One part of a job. None if it isn't as it was written: somebody else has the slot by now, or wrote into
    /// it too late.
    pub fn bytes(&self, t: &Taken, part: usize) -> Option<Vec<u8>> {
        let before: u64 = t.parts[..part].iter().map(|&p| p as u64).sum();
        if !t.sound || before + t.parts[part] as u64 > SLOT as u64 {
            return None;
        }
        let mut out = vec![0; t.parts[part] as usize];
        self.memory.read(place(t.slot) + before as u32, &mut out);
        (sum(&out) == t.sums[part]).then_some(out)
    }
    pub fn words(&self, t: &Taken, part: usize) -> Option<Vec<u32>> {
        self.bytes(t, part).map(|b| words_of(&b))
    }

    /// Ends a job. `numbers` are the questions that its owner has to see to itself. False: it took so long that
    /// the owner has it back and sees to its answers, so this loader mustn't send any.
    pub fn finish(&self, t: &Taken, numbers: &[u32]) -> bool {
        let to = match numbers {
            [] => EMPTY,
            _ => failed(t.state, numbers),
        };
        self.turn(t.slot, t.state, to)
    }

    /// A job of this loader that came back. Its slot is empty then. If the owner has died, its slot is lost: the
    /// others have fewer then, and make more of their own answers themselves.
    pub fn back(&self) -> Option<Back> {
        let mine = |s: i32| s & KIND == FAILED && owner(s) as u32 == self.share;
        let states = (0..SLOTS).map(|slot| (slot, self.load(slot, STATE)));
        let (slot, state) = states.into_iter().find(|s| mine(s.1))?;
        self.store(slot, STATE, EMPTY); // nobody else changes one that has failed
        let is_in = |n: &u32| state >> (NUMBER_AT + n) & 1 == 1;
        Some(Back {
            slot,
            numbers: (0..MOST_QUESTIONS as u32).filter(is_in).collect(),
            left: state & LEFT != 0,
        })
    }
}

/// The state for a job that goes back to its owner because of these questions.
fn failed(state: i32, numbers: &[u32]) -> i32 {
    let bits = numbers.iter().fold(0, |b, n| b | 1 << n);
    FAILED | owner(state) << OWNER_AT | bits << NUMBER_AT
}

#[cfg(test)]
mod tests {
    use super::*;
    use bytemuck::cast_slice;
    use std::cell::RefCell;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicI32, AtomicU8, AtomicU32, Ordering::*};

    struct Real {
        words: Vec<AtomicI32>,
        bytes: Vec<AtomicU8>,
    }

    impl Memory for Arc<Real> {
        fn load(&self, word: u32) -> i32 {
            self.words[word as usize].load(SeqCst)
        }
        fn store(&self, word: u32, value: i32) {
            self.words[word as usize].store(value, SeqCst);
        }
        fn turn(&self, word: u32, from: i32, to: i32) -> bool {
            let word = &self.words[word as usize];
            word.compare_exchange(from, to, SeqCst, SeqCst).is_ok()
        }
        // Without any order of their own, as plain bytes in shared memory are.
        fn write(&self, at: u32, bytes: &[u8]) {
            let to = &self.bytes[at as usize..at as usize + bytes.len()];
            to.iter().zip(bytes).for_each(|(t, &b)| t.store(b, Relaxed));
        }
        fn read(&self, at: u32, out: &mut [u8]) {
            let from = &self.bytes[at as usize..at as usize + out.len()];
            out.iter_mut()
                .zip(from)
                .for_each(|(o, b)| *o = b.load(Relaxed));
        }
    }

    /// Memory where something else happens in the middle: before the use of it with that number.
    struct Between<'a> {
        real: Arc<Real>,
        uses: Cell<u32>,
        what: RefCell<Option<Box<dyn FnOnce() + 'a>>>,
    }

    impl Between<'_> {
        fn real(&self) -> &Arc<Real> {
            let left = self.uses.get();
            self.uses.set(left.wrapping_sub(1));
            if left == 0 {
                let what = self.what.borrow_mut().take();
                what.into_iter().for_each(|w| w());
            }
            &self.real
        }
    }

    impl Memory for Between<'_> {
        fn load(&self, word: u32) -> i32 {
            self.real().load(word)
        }
        fn store(&self, word: u32, value: i32) {
            self.real().store(word, value);
        }
        fn turn(&self, word: u32, from: i32, to: i32) -> bool {
            self.real().turn(word, from, to)
        }
        fn write(&self, at: u32, bytes: &[u8]) {
            self.real().write(at, bytes);
        }
        fn read(&self, at: u32, out: &mut [u8]) {
            self.real().read(at, out);
        }
    }

    fn memory() -> Arc<Real> {
        Arc::new(Real {
            words: (0..HEADS / 4).map(|_| 0.into()).collect(),
            bytes: (0..SIZE).map(|_| 0.into()).collect(),
        })
    }

    #[test]
    fn a_large_kit_lies_there_once_for_all() {
        assert!(takes(SHELF as usize).is_ok() && takes(SHELF as usize + 4).unwrap_err().contains("2.10 MB"));
        assert!(LARGE < SLOT as usize / 2, "what goes with each job leaves room for the job");
        let all = memory();
        let [a, b] = [0, 1].map(|share| Board::new(all.clone(), share));
        let kit = |zone: u32| vec![zone as u8; SHELF as usize - 4 * zone as usize];
        let is = |zone| b.laid_by(zone) == Some(words_of(&kit(zone)));
        assert!(b.laid_by(1).is_none());
        assert!(!a.lay_by(1, &[0; SHELF as usize + 4]), "it doesn't fit");
        assert!(a.lay_by(1, &kit(1)) && b.lay_by(2, &kit(2)) && is(1) && is(2));
        let written = all.words[STATES as usize].load(SeqCst);
        assert!(b.lay_by(1, &[]) && is(1), "what is there isn't written again");
        assert_eq!(all.words[STATES as usize].load(SeqCst), written);
        assert!(a.lay_by(3, &kit(3)) && is(3) && is(2) && b.laid_by(1).is_none(), "the oldest goes");
    }

    /// Whoever ends in the middle of writing takes no shelf along, and nobody reads half of a kit.
    #[test]
    fn a_kit_is_whole_or_not_there() {
        let all = memory();
        let kit = |zone: u32| vec![zone as u8; 4_000];
        for at in 0..16 {
            let b = Board::new(all.clone(), 1);
            [1, 2].iter().for_each(|&z| assert!(b.lay_by(z, &kit(z))));
            let other = Board::new(all.clone(), 2);
            let what = || [3, 4].iter().for_each(|&z| assert!(other.lay_by(z, &kit(z))));
            let between = Between {
                real: all.clone(),
                uses: Cell::new(at),
                what: RefCell::new(Some(Box::new(what))),
            };
            let a = Board::new(between, 0);
            let read = a.laid_by(2);
            assert!(read.is_none_or(|r| r == words_of(&kit(2))), "before use {at}");
            (0..SHELVES).for_each(|s| all.words[shelf_head(s, WHOSE) as usize].store(0, SeqCst));
        }
        (0..SHELVES).for_each(|s| all.words[shelf_head(s, WHOSE) as usize].store(mark(1), SeqCst));
        let first = Board::new(all, 0);
        assert!(!first.lay_by(5, &kit(5)), "both are being written");
        first.one_ended(1);
        assert!(first.lay_by(5, &kit(5)) && first.laid_by(5) == Some(words_of(&kit(5))));
    }

    #[test]
    fn the_most_urgent_goes_first_and_finds_room() {
        let all = memory();
        let [a, b] = [0, 1].map(|share| Board::new(all.clone(), share));
        for i in 0..SLOTS - URGENT_ONLY {
            let slot = a.claim(5).unwrap();
            assert!(a.give(slot, (5 - i as i32, false), 1, [&[], &[], &[]]));
        }
        assert!(a.claim(0).is_none());
        let slot = b.claim(-3).unwrap();
        assert!(b.give(slot, (-3, false), 2, [&[1, 0, 0, 0], &[], &[7, 8]]));
        let (urgency, slot) = a.first().unwrap();
        assert_eq!(urgency, -3);
        let taken = a.take(slot).unwrap();
        assert!(b.take(slot).is_none());
        assert_eq!((taken.zone, a.words(&taken, 0)), (2, Some(vec![1])));
        assert_eq!(a.bytes(&taken, 2), Some(vec![7, 8]));
        assert!(a.finish(&taken, &[0, 15]) && !a.finish(&taken, &[]));
        assert_eq!(a.back(), None);
        let (numbers, left) = (vec![0, 15], false);
        assert_eq!(
            b.back(),
            Some(Back {
                slot,
                numbers,
                left
            })
        );
        assert_eq!(b.back(), None);
        let again = b.claim(-1).unwrap();
        assert_eq!(again.slot, slot);
        let large = vec![0; SLOT as usize];
        assert!(!b.give(again, (0, false), 0, [&large, &[1], &[]]));
    }

    /// Nobody makes an answer any more once its job is finished, so a question without one is lost then.
    #[test]
    fn a_job_is_out_until_it_is_finished() {
        let all = memory();
        let [a, b] = [0, 1].map(|share| Board::new(all.clone(), share));
        let give = |board: &Board<Arc<Real>>| {
            let claim = board.claim(0).unwrap();
            assert!(board.give(claim, (0, false), 9, [&[], &[], &[]]));
            claim.slot
        };
        let slot = give(&a);
        assert!(a.is_out(slot) && !b.is_out(slot));
        let taken = b.take(slot).unwrap();
        assert!(a.is_out(slot) && !b.is_out(slot));
        assert!(b.finish(&taken, &[3]) && a.is_out(slot));
        assert!(a.back().is_some() && !a.is_out(slot));
        // The same slot, once somebody else has it.
        let taken = b.take(give(&a)).unwrap();
        assert!(b.finish(&taken, &[]) && !a.is_out(slot));
        assert_eq!(give(&b), slot);
        assert!(!a.is_out(slot) && b.is_out(slot));
    }

    /// What `look_after` says each time: nothing, a job or a slot.
    fn looks<M: Memory>(board: &Board<M>, times: u32) -> String {
        let one = |_| match board.look_after(4) {
            None => '-',
            Some(Late::Job) => 'j',
            Some(Late::Slot) => 's',
        };
        (0..times).map(one).collect()
    }

    fn all_back(slot: u32) -> Option<Back> {
        let (numbers, left) = (ALL_FAILED.to_vec(), true);
        Some(Back {
            slot,
            numbers,
            left,
        })
    }

    #[test]
    fn a_job_that_nobody_finishes_goes_back() {
        let all = memory();
        let [a, b, c] = [0, 1, 2].map(|share| Board::new(all.clone(), share));
        let claim = a.claim(0).unwrap();
        assert!(a.give(claim, (0, false), 9, [&[1, 0, 0, 0], &[], &[]]));
        let dead = b.take(claim.slot).unwrap();
        assert_eq!(looks(&c, 9), "---j-----");
        // The first one wakes up, and must not answer.
        assert!(!b.finish(&dead, &[]) && !b.finish(&dead, &ALL_FAILED));
        assert_eq!((b.back(), c.back()), (None, None));
        assert_eq!(a.back(), all_back(claim.slot));
        // Work that goes on is never late, however often somebody looks.
        for _ in 0..9 {
            let claim = a.claim(-1).unwrap();
            assert_eq!(looks(&c, 1), "-");
            assert!(a.give(claim, (0, false), 9, [&[], &[], &[]]));
            let taken = b.take(claim.slot).unwrap();
            assert_eq!(looks(&c, 1), "-");
            assert!(b.finish(&taken, &[]));
        }
    }

    #[test]
    fn a_careful_job_is_for_others() {
        let all = memory();
        let [a, b, c] = [0, 1, 2].map(|share| Board::new(all.clone(), share));
        let claim = a.claim(0).unwrap();
        assert!(a.give(claim, (0, true), 9, [&[1, 0, 0, 0], &[], &[]]));
        assert!(a.first().is_none() && a.take(claim.slot).is_none());
        let taken = b.first().and_then(|(_, slot)| b.take(slot)).unwrap();
        assert_eq!((taken.zone, b.words(&taken, 0)), (9, Some(vec![1])));
        assert!(b.finish(&taken, &[2]));
        let (slot, numbers, left) = (claim.slot, vec![2], false);
        assert_eq!(
            a.back(),
            Some(Back {
                slot,
                numbers,
                left
            })
        );
        // There is nobody else any more.
        let claim = a.claim(0).unwrap();
        assert!(a.give(claim, (0, true), 9, [&[], &[], &[]]));
        let looked = looks(&c, 40);
        assert_eq!(
            (looked.find('j'), looked.matches('-').count()),
            (Some(31), 39)
        );
        assert_eq!(a.back(), all_back(claim.slot));
    }

    /// A loader that is started anew sits in the seat of the one that died, whose slot may still lie there.
    #[test]
    fn who_is_started_anew_uses_no_number_again() {
        let all = memory();
        let [old, b] = [0, 1].map(|share| Board::new(all.clone(), share));
        let zones = [old.new_zone(), b.new_zone()];
        old.has_open(5);
        b.has_open(3);
        assert_eq!((old.others_have_open(), b.others_have_open()), (3, 5));
        let asleep = old.claim(0).unwrap();
        assert_eq!(looks(&b, 8), "-------s");
        let new = Board::new(all.clone(), 0);
        assert!(!zones.contains(&new.new_zone()));
        new.has_open(0);
        assert_eq!(b.others_have_open(), 0);
        let claim = new.claim(0).unwrap();
        assert!(claim.slot == asleep.slot && claim.state != asleep.state);
        assert!(!old.give(asleep, (0, false), 1, [&[9; 8], &[], &[]]));
        assert!(new.give(claim, (0, false), 2, [&[1; 8], &[], &[]]));
        // What the old one had given and comes back now is for the new one.
        let taken = b.take(claim.slot).unwrap();
        assert!(taken.zone == 2 && b.finish(&taken, &[0]) && new.back().is_some());
    }

    /// One loader stands still at any point while it fills a slot. Meanwhile the slot is freed, and another one
    /// fills it with a job of its own.
    #[test]
    fn who_wakes_up_while_it_writes_does_no_harm() {
        let (mut whole, mut broken, mut own) = (0, 0, 0);
        for at in 0..24 {
            let all = memory();
            let [b, c] = [1, 2].map(|share| Board::new(all.clone(), share));
            let lost = Cell::new(false);
            let meanwhile = || {
                lost.set(looks(&b, 9).contains('s'));
                if lost.get() {
                    let claim = c.claim(0).unwrap();
                    assert!(c.give(claim, (0, false), 7, [&[1; 8], &[2; 4], &[3; 9]]));
                }
            };
            let memory = Between {
                real: all.clone(),
                uses: Cell::new(at),
                what: RefCell::new(Some(Box::new(meanwhile))),
            };
            let a = Board::new(memory, 0);
            let Some(claim) = a.claim(0) else {
                panic!("the board was empty")
            };
            let given = a.give(claim, (0, false), 5, [&[9; 12], &[8; 8], &[7; 5]]);
            assert!(!(given && lost.get()), "{at}");
            a.give_up(claim);
            let taken = b.take(claim.slot).unwrap();
            let read = b
                .bytes(&taken, 0)
                .zip(b.bytes(&taken, 1).zip(b.bytes(&taken, 2)));
            match (read, lost.get()) {
                (Some(read), false) => {
                    assert_eq!(
                        (taken.zone, read),
                        (5, (vec![9; 12], (vec![8; 8], vec![7; 5])))
                    );
                    own += 1;
                }
                (Some(read), true) => {
                    assert_eq!(
                        (taken.zone, read),
                        (7, (vec![1; 8], (vec![2; 4], vec![3; 9])))
                    );
                    whole += 1;
                }
                (None, true) => broken += 1,
                (None, false) => panic!("its own job isn't as it was written: {at}"),
            }
            // Whatever became of it, it goes back to the one whose questions it has.
            assert!(b.finish(&taken, &ALL_FAILED));
            let (mine, theirs) = (a.back().is_some(), c.back().is_some());
            assert_eq!((mine, theirs), (!lost.get(), lost.get()), "{at}");
        }
        assert!(whole > 0 && broken > 9 && own > 0, "{whole} {broken} {own}");
    }

    /// One loader stands still at any point while it does a job. Meanwhile that goes back to its owner, who fills
    /// the slot with another one.
    #[test]
    fn who_wakes_up_while_it_reads_does_no_harm() {
        let (mut in_time, mut late) = (0, 0);
        for at in 0..24 {
            let all = memory();
            let [b, c] = [1, 2].map(|share| Board::new(all.clone(), share));
            let first = c.claim(0).unwrap();
            assert!(c.give(first, (0, false), 7, [&[1; 8], &[2; 4], &[3; 9]]));
            let lost = Cell::new(false);
            let meanwhile = || {
                lost.set(looks(&b, 5).contains('j'));
                if lost.get() {
                    assert_eq!(c.back(), all_back(first.slot));
                    let claim = c.claim(0).unwrap();
                    assert!(c.give(claim, (0, false), 5, [&[9; 12], &[8; 8], &[7; 5]]));
                }
            };
            let memory = Between {
                real: all.clone(),
                uses: Cell::new(at),
                what: RefCell::new(Some(Box::new(meanwhile))),
            };
            let a = Board::new(memory, 0);
            let taken = a.take(first.slot).unwrap();
            let read = a.bytes(&taken, 0).zip(a.bytes(&taken, 2));
            assert_eq!(a.finish(&taken, &[]), !lost.get(), "{at}");
            if lost.get() {
                late += 1;
                let next = b.take(first.slot).unwrap();
                assert_eq!((next.zone, b.bytes(&next, 2)), (5, Some(vec![7; 5])));
            } else {
                in_time += 1;
                assert_eq!((taken.zone, read), (7, Some((vec![1; 8], vec![3; 9]))));
            }
        }
        assert!(in_time > 0 && late > 9, "{in_time} {late}");
    }

    #[test]
    fn a_slot_that_nobody_finishes_filling_is_free_again() {
        let all = memory();
        let [a, b, c] = [0, 1, 2].map(|share| Board::new(all.clone(), share));
        let lost = a.claim(0).unwrap();
        assert_eq!(looks(&b, 9), "-------s-");
        let next = c.claim(0).unwrap();
        assert_eq!(next.slot, lost.slot);
        // The first one wakes up before it has written anything, and leaves the slot alone.
        assert!(!a.give(lost, (0, false), 1, [&[9; 8], &[9; 4], &[9; 9]]));
        a.give_up(lost);
        assert!(c.give(next, (0, false), 2, [&[1; 8], &[2; 4], &[3; 9]]));
        assert_eq!(b.take(next.slot).unwrap().zone, 2);
    }

    /// Four loaders with questions of their own. A third can't be answered by others, and now and then one
    /// lets a slot lie while it fills it or does the job, or comes back to it long after. On a busy machine a
    /// thread may stand still anywhere else too.
    #[test]
    fn every_question_is_answered_exactly_once() {
        const EACH: u32 = 20_000;
        let all = memory();
        let answers: Arc<Vec<AtomicU32>> =
            Arc::new((0..4 * EACH).map(|_| AtomicU32::new(0)).collect());
        let left = Arc::new(AtomicU32::new(4 * EACH));
        let run = |share: u32| {
            let board = Board::new(all.clone(), share);
            let (answers, left) = (answers.clone(), left.clone());
            move || {
                let answer = |q: u32| {
                    answers[q as usize].fetch_add(1, SeqCst);
                    left.fetch_sub(1, SeqCst);
                };
                let mut luck = 0x9e37_79b9u32.wrapping_mul(share + 1);
                let mut dice = move || {
                    luck ^= luck << 13;
                    luck ^= luck >> 17;
                    luck ^= luck << 5;
                    luck
                };
                let mut own: Vec<u32> = (share * EACH..(share + 1) * EACH).collect();
                let mut out: [Vec<u32>; SLOTS as usize] = Default::default();
                let give = |claim: Claim, some: &[u32]| {
                    let check: Vec<u32> = some.iter().map(|q| q ^ 0xabcd).collect();
                    let parts = [cast_slice(some), &[], cast_slice(&check)];
                    board.give(claim, (0, some[0].is_multiple_of(7)), share, parts)
                };
                let [
                    mut helped,
                    mut again,
                    mut over,
                    mut late,
                    mut freed,
                    mut dropped,
                ] = [0; 6];
                let mut asleep: Vec<(Taken, Vec<u32>)> = Vec::new();
                let mut half_done: Vec<(Claim, Vec<u32>)> = Vec::new();
                while left.load(SeqCst) > 0 {
                    while let Some(Back { slot, numbers, .. }) = board.back() {
                        let sent = std::mem::take(&mut out[slot as usize]);
                        let sent = (0..).zip(sent).filter(|(n, _)| numbers.contains(n));
                        sent.for_each(|(_, q)| {
                            again += 1;
                            answer(q);
                        });
                    }
                    while !own.is_empty() {
                        let urgency = dice() as i32 % 100;
                        let Some(claim) = board.claim(urgency) else {
                            break;
                        };
                        let some = own.split_off(own.len().saturating_sub(1 + dice() as usize % 5));
                        match dice() % 500 {
                            0 => own.extend(some), // as if it had died
                            1 => half_done.push((claim, some)),
                            _ if give(claim, &some) => out[claim.slot as usize] = some,
                            _ => own.extend(some), // it stood still, and the slot was freed
                        }
                    }
                    match board.look_after(50) {
                        Some(Late::Job) => over += 1,
                        Some(Late::Slot) => freed += 1,
                        None => {}
                    }
                    if let Some(t) = board.first().and_then(|(_, slot)| board.take(slot)) {
                        let read = board.words(&t, 0).zip(board.words(&t, 2));
                        let Some((some, check)) = read else {
                            board.finish(&t, &ALL_FAILED); // its owner answers
                            continue;
                        };
                        assert!(some.iter().zip(&check).all(|(q, c)| q ^ 0xabcd == *c));
                        assert!(some.iter().all(|q| q / EACH == t.zone) && !some.is_empty());
                        helped += (t.zone != share) as u32;
                        match dice() % 100 {
                            0 => continue, // as if it had died
                            1 => {
                                asleep.push((t, some));
                                continue;
                            }
                            _ => {}
                        }
                        let failed: Vec<u32> =
                            (0..some.len() as u32).filter(|_| dice() % 3 == 0).collect();
                        if board.finish(&t, &failed) {
                            let good = (0..).zip(&some).filter(|(i, _)| !failed.contains(i));
                            good.for_each(|(_, &q)| answer(q));
                        } else {
                            late += 1;
                        }
                    }
                    if dice() % 64 == 0 {
                        for (t, some) in asleep.drain(..) {
                            match board.finish(&t, &[]) {
                                true => some.iter().for_each(|&q| answer(q)),
                                false => late += 1,
                            }
                        }
                        for (claim, some) in half_done.drain(..) {
                            match give(claim, &some) {
                                true => out[claim.slot as usize] = some,
                                false => {
                                    dropped += 1;
                                    own.extend(some);
                                }
                            }
                        }
                    }
                    if dice() % 4 == 0 {
                        own.pop().into_iter().for_each(&answer);
                    }
                }
                [helped, again, over, late, freed, dropped]
            }
        };
        let threads = [0, 1, 2, 3].map(|share| std::thread::spawn(run(share)));
        let mut sums = [0; 6];
        for t in threads {
            let one = t.join().unwrap();
            sums.iter_mut().zip(one).for_each(|(s, n)| *s += n);
        }
        println!("helped, done again, given back, too late, freed, dropped: {sums:?}");
        assert!(sums.iter().all(|&n| n > 0));
        assert!(answers.iter().all(|a| a.load(SeqCst) == 1));
        // Slots that somebody left half filled at the very end are free again soon. There is no job left.
        let last = Board::new(all.clone(), 4);
        assert!((0..120).all(|_| last.look_after(50) != Some(Late::Job)));
        let states = (0..SLOTS).map(|s| all.load(head(s, STATE)));
        assert!(states.into_iter().all(|s| s == EMPTY));
    }
}
