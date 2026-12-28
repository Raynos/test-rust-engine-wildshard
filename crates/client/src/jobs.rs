//! The loaders share the work of making answers.
//!
//! Each zone is open in one loader only. That one writes all that some answers take on the `board`, and
//! whichever loader has time makes them and sends them straight to the drawing worker. So all of them can
//! work on one zone, and none needs memory for a zone that it hasn't open.
//!
//! Jobs aren't sent as messages, because in Safari's engine those between two workers wait for the page's own
//! thread. There and back took 0.9 ms, and 31 ms while the page was busy; over shared memory with `waitAsync`
//! it took 0.1 to 0.2 ms, busy or not (2026-12-23).

use std::cell::{Cell, RefCell};

use bytemuck::cast_slice;
use gpu::js::{get, now_ms};
use js_sys::{Array, Atomics, Int32Array, Promise, SharedArrayBuffer, Uint8Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{MessageChannel, MessagePort};

use crate::board::{
    self, ALL_FAILED, Board, Claim, LARGE, Late, MOST_QUESTIONS, Memory, NEWS, SLOTS, Taken,
};
use crate::desk::Key;
use crate::loader::{Held, Loader, hear, question};
use crate::pieces::Ask;
use crate::plan::{Bench, Job, Kit, Wrong};
use crate::ready;

/// About how long things take to make, in microseconds, to cut the work into jobs.
const PAGE_US: u32 = 250;
const TILE_US: u32 = 100;
/// The work of one job. Less, and handing it out takes longer than doing it; more, and something urgent waits.
const JOB_US: u32 = 1_500;
/// So often each loader looks for jobs that nobody finishes, in milliseconds, and after so many looks at one
/// that hasn't moved it gives that back. The longest job is about 10 ms, and 60 on a slow phone.
const LOOK_MS: i32 = 250;
const LOOKS: u32 = 4;
/// Kits of zones that jobs were about stay here.
const KITS: usize = 16;

/// The least comes first: what the picture lacks now, below 0, and then what it will need soonest. Alike for
/// things within half a doubling, so that those can be made in the order in which they lie in the file.
fn urgency(rank: f64) -> i32 {
    let steps = |v: f64| (2.0 * v.max(1e-3).log2()).floor() as i32;
    if rank < 0.0 {
        -1_000 - steps(-rank)
    } else {
        100 + steps(rank)
    }
}

/// A question whose pieces are all here.
pub struct Ready {
    ask: Array,
    kind: usize,
    wants: Ask,
    urgency: i32,
    /// Where in the file its first piece lies.
    place: u64,
    /// Microseconds, about.
    work: u32,
    /// A loader stood still over it, or over another in the same job. See `Loader::try_again`.
    was_left: bool,
}

impl Ready {
    pub fn new(ask: &Array, kind: usize, wants: Ask, place: u64, pages: u32) -> Ready {
        let work = match wants {
            Ask::Tiles(_, count, _) => count.saturating_mul(TILE_US),
            _ => pages * PAGE_US,
        };
        Ready {
            urgency: urgency(ask.get(6).as_f64().unwrap_or(0.0)),
            ask: ask.clone(),
            kind,
            wants,
            place,
            work,
            was_left: false,
        }
    }

    fn key(&self) -> (i32, usize, u64) {
        (self.urgency, self.kind, self.place)
    }
}

/// A browser's shared memory.
struct Shared {
    words: Int32Array,
    bytes: Uint8Array,
}

/// None of these can fail on an array in shared memory.
const SOUND: &str = "the board is shared memory";

impl Memory for Shared {
    fn load(&self, word: u32) -> i32 {
        Atomics::load(&self.words, word).expect_throw(SOUND)
    }
    fn store(&self, word: u32, value: i32) {
        Atomics::store(&self.words, word, value).expect_throw(SOUND);
    }
    fn turn(&self, word: u32, from: i32, to: i32) -> bool {
        Atomics::compare_exchange(&self.words, word, from, to).expect_throw(SOUND) == from
    }
    fn write(&self, at: u32, bytes: &[u8]) {
        let to = self.bytes.subarray(at, at + bytes.len() as u32);
        to.copy_from(bytes);
    }
    fn read(&self, at: u32, out: &mut [u8]) {
        let from = self.bytes.subarray(at, at + out.len() as u32);
        from.copy_to(out);
    }
}

impl Shared {
    /// None where workers can't share memory, or can't wait for each other without standing still.
    fn new(memory: &JsValue) -> Option<Shared> {
        let memory: SharedArrayBuffer = memory.clone().dyn_into().ok()?;
        let can_wait = get(&get(&js_sys::global(), "Atomics"), "waitAsync").is_function();
        can_wait.then(|| Shared {
            words: Int32Array::new(&memory),
            bytes: Uint8Array::new(&memory),
        })
    }

    /// Wakes the loaders that have nothing to do.
    fn tell(&self) {
        Atomics::add(&self.words, NEWS, 1).expect_throw(SOUND);
        Atomics::notify(&self.words, NEWS).expect_throw(SOUND);
    }

    /// Until there is other news than this.
    async fn wait(&self, news: i32) {
        let said = Atomics::wait_async(&self.words, NEWS, news).expect_throw(SOUND);
        if let Ok(until) = get(&said, "value").dyn_into::<Promise>() {
            let _ = JsFuture::from(until).await;
        }
    }
}

/// The memory for the board, if there can be one. A single loader has nobody to share its work with.
pub fn board(loaders: u32) -> JsValue {
    match loaders > 1 && get(&js_sys::global(), "SharedArrayBuffer").is_function() {
        true => SharedArrayBuffer::new(board::SIZE).into(),
        false => JsValue::NULL,
    }
}

/// One loader's part in it.
pub struct Jobs {
    /// Without one, each loader makes the answers about its own zones.
    board: Option<Board<Shared>>,
    /// The least urgent first, if they are sorted.
    ready: RefCell<Vec<Ready>>,
    is_sorted: Cell<bool>,
    /// What this loader wrote into each slot last.
    out: RefCell<[Vec<Ready>; SLOTS as usize]>,
    /// Questions that were left. They go out one by one, and never to this loader.
    left: RefCell<Vec<Ready>>,
    /// What was left twice, by number of the zone. Nobody tries it again.
    given_up: RefCell<Vec<(usize, Ask)>>,
    /// Two ends of a channel to itself. It rings after whatever has come before, so questions get in between
    /// two jobs. That doesn't wait for the page: it took 6 µs in Safari's engine, busy or not.
    bell: [MessagePort; 2],
    rang: Cell<bool>,
    waits: Cell<bool>,
    /// Counts them if there is no board.
    zones: Cell<u32>,
    /// By number of the zone, last used first.
    kits: RefCell<Vec<(u32, Kit)>>,
    pub bench: RefCell<Bench>,
    said_too_large: Cell<bool>,
    /// Milliseconds spent on answers that the drawing worker wasn't told yet, and since when it works on one.
    worked: Cell<f64>,
    since: Cell<Option<f64>>,
}

impl Jobs {
    /// `data` is what the loader was started with.
    pub fn new(data: &JsValue) -> Jobs {
        let bell = MessageChannel::new().expect_throw("a browser with workers has channels");
        let share = get(data, "share").as_f64().unwrap_or(0.0) as u32;
        Jobs {
            board: Shared::new(&get(data, "board")).map(|m| Board::new(m, share)),
            ready: RefCell::default(),
            is_sorted: Cell::new(true),
            out: RefCell::default(),
            left: RefCell::default(),
            given_up: RefCell::default(),
            bell: [bell.port1(), bell.port2()],
            rang: Cell::new(false),
            waits: Cell::new(false),
            zones: Cell::new(0),
            kits: RefCell::default(),
            bench: RefCell::default(),
            said_too_large: Cell::new(false),
            worked: Cell::new(0.0),
            since: Cell::new(None),
        }
    }

    /// Counts how long it takes.
    pub fn time<R>(&self, work: impl FnOnce() -> R) -> R {
        if self.since.get().is_some() {
            return work(); // it is part of something that is being timed
        }
        self.since.set(Some(now_ms()));
        let made = work();
        let took = self.since.take().map_or(0.0, |from| now_ms() - from);
        self.worked.set(self.worked.get() + took);
        made
    }

    /// Milliseconds of work since this was last asked. It goes out with an answer.
    pub fn worked(&self) -> f64 {
        self.worked.take()
    }

    /// A number for a zone that opens. No other zone has it, in any loader.
    pub fn new_zone(&self) -> u32 {
        let own = || {
            self.zones.set(self.zones.get() + 1);
            self.zones.get()
        };
        self.board.as_ref().map_or_else(own, Board::new_zone)
    }

    /// Tells the other loaders how many bytes of zones this one has open.
    pub fn has_open(&self, bytes: u64) {
        self.board.iter().for_each(|b| b.has_open(bytes));
    }

    /// The other loaders have ended.
    pub fn others_ended(&self) {
        self.board.iter().for_each(Board::others_ended);
    }

    /// This one has died. What it has left on the board goes back to whoever put it there: `look_after`.
    pub fn one_ended(&self, share: usize) {
        self.board.iter().for_each(|b| b.one_ended(share as u32));
    }

    /// What waits here about these zones goes. Returns the questions.
    pub fn drop_those(&self, is_its: impl Fn(usize) -> bool) -> Vec<Array> {
        let lists = [&self.ready, &self.left];
        let gone = lists.map(|l| l.borrow_mut().extract_if(.., |r| is_its(r.kind)).collect::<Vec<_>>());
        gone.into_iter().flatten().map(|r| r.ask).collect()
    }

    /// Bytes of zones that the others have open, if they can say so.
    pub fn others_have_open(&self) -> Option<u64> {
        self.board.as_ref().map(Board::others_have_open)
    }

    /// Somebody waits for an answer about this zone, and it hasn't been handed out.
    pub fn waits(&self, kind: usize) -> bool {
        let is_in = |all: &[Ready]| all.iter().any(|r| r.kind == kind);
        is_in(&self.ready.borrow()) || is_in(&self.left.borrow())
    }

    /// All its pieces are here, and the answer isn't made yet.
    pub fn has(&self, key: Key) -> bool {
        let is_in = |all: &[Ready]| all.iter().any(|r| question(&r.ask) == key);
        // A slot's list stays until the slot is written again, long after somebody has answered all of it.
        let is_out = |slot| self.board.as_ref().is_some_and(|b| b.is_out(slot));
        is_in(&self.ready.borrow())
            || is_in(&self.left.borrow())
            || (0..)
                .zip(self.out.borrow().iter())
                .any(|(slot, all)| is_in(all) && is_out(slot))
    }

    /// Whether this question has cost two loaders already.
    pub fn is_given_up(&self, kind: usize, wants: Ask) -> bool {
        self.given_up.borrow().contains(&(kind, wants))
    }

    pub fn push(&self, ready: Ready) {
        self.ready.borrow_mut().push(ready);
        self.is_sorted.set(false);
        self.ring();
    }

    pub fn ring(&self) {
        if !self.rang.replace(true) {
            let _ = self.bell[1].post_message(&JsValue::NULL);
        }
    }

    /// The most urgent questions about one zone, for one job.
    fn next(&self) -> Vec<Ready> {
        let mut ready = self.ready.borrow_mut();
        if !self.is_sorted.replace(true) {
            ready.sort_unstable_by_key(|r| std::cmp::Reverse(r.key()));
        }
        let Some(first) = ready.pop() else {
            return Vec::new();
        };
        let mut work = first.work;
        let mut all = vec![first];
        while let Some(next) = ready.last() {
            let alike = (next.urgency, next.kind) == (all[0].urgency, all[0].kind);
            if !alike || work + next.work > JOB_US || all.len() == MOST_QUESTIONS {
                break;
            }
            work += next.work;
            all.extend(ready.pop());
        }
        all
    }

    /// Puts back what `next` gave last.
    fn put_back(&self, all: Vec<Ready>) {
        self.ready.borrow_mut().extend(all.into_iter().rev());
    }
}

impl Loader {
    /// From now on this loader works on jobs whenever it has time.
    pub fn hear_jobs(&self) {
        let Some(me) = self.me.upgrade() else { return };
        let own = me.clone();
        hear(&self.jobs.bell[0], move |_| me.work());
        self.jobs.ring();
        if self.jobs.board.is_some() {
            let look = Closure::<dyn FnMut()>::new(move || own.look_after()).into_js_value();
            let _ = self
                .scope
                .set_interval_with_callback_and_timeout_and_arguments_0(
                    look.unchecked_ref(),
                    LOOK_MS,
                );
        }
    }

    /// Sees to what a loader that died or stands still has left on the board.
    fn look_after(&self) {
        let Some(board) = &self.jobs.board else {
            return;
        };
        if !self.jobs.left.borrow().is_empty() {
            self.jobs.ring(); // there may be a slot by now
        }
        let Some(late) = board.look_after(LOOKS) else {
            return;
        };
        let what = match late {
            Late::Job => "a job",
            Late::Slot => "a slot",
        };
        web_sys::console::warn_1(&format!("a loader left {what} lying on the board").into());
        self.steps.tell("left", what.into()); // the page puts it into its report
        board.memory.tell();
    }

    /// Somebody stood still over these. One of them may be what killed that loader, so each goes out once more,
    /// alone and to others: the zone is open nowhere but here. It goes before anything else, so if it lies there
    /// for long, nobody is left to take it. What is left again is given up. So a question that kills costs two
    /// loaders at most, and those that only came with it are answered. If the zone was closed meanwhile, there
    /// is no second try.
    fn try_again(&self, all: impl Iterator<Item = Ready>) {
        for r in all {
            if !r.was_left && self.zones.borrow().contains_key(&r.kind) {
                let again = Ready {
                    was_left: true,
                    urgency: i32::MIN,
                    ..r
                };
                self.jobs.left.borrow_mut().push(again);
                continue;
            }
            self.steps.tell("left", "a question for good".into());
            self.jobs.given_up.borrow_mut().push((r.kind, r.wants));
            self.refuse_left(&r.ask, r.kind, r.wants);
        }
    }

    /// The answer to a question that was given up.
    pub fn refuse_left(&self, ask: &Array, kind: usize, wants: Ask) {
        let why = format!("zone {kind}: two loaders stood still over {wants:?}");
        self.answer(ask, Err(why));
    }

    fn work(&self) {
        let jobs = &self.jobs;
        jobs.rang.set(false);
        // Before looking: what comes meanwhile isn't slept through.
        let news = jobs.board.as_ref().map(|b| b.memory.load(NEWS));
        self.take_more();
        if jobs.time(|| self.do_one()) {
            return jobs.ring();
        }
        let (Some(news), Some(me)) = (news, self.me.upgrade()) else {
            return;
        };
        if !jobs.waits.replace(true) {
            spawn_local(async move {
                if let Some(board) = &me.jobs.board {
                    board.memory.wait(news).await;
                }
                me.jobs.waits.set(false);
                me.jobs.ring();
            });
        }
    }

    /// Hands out all it can, and then does one job itself. False: there was nothing to do.
    fn do_one(&self) -> bool {
        let jobs = &self.jobs;
        let Some(board) = &jobs.board else {
            let own = jobs.next();
            self.make_all(&own);
            return !own.is_empty();
        };
        while let Some(back) = board.back() {
            let all = std::mem::take(&mut jobs.out.borrow_mut()[back.slot as usize]);
            let all = (0..).zip(all).filter(|(n, _)| back.numbers.contains(n));
            let all = all.map(|(_, r)| r);
            match back.left {
                true => self.try_again(all),
                // Once more here: this finds the fault and sees to it.
                false => all.for_each(|r| self.make(&r.ask, r.kind, &r.wants)),
            }
        }
        let own = jobs.next();
        self.hand_out(board);
        let comes_first = |urgency| own.first().is_none_or(|o| urgency < o.urgency);
        if let Some((_, slot)) = board.first().filter(|f| comes_first(f.0)) {
            jobs.put_back(own);
            if let Some(taken) = board.take(slot) {
                self.make_job(board, taken);
            }
            return true;
        }
        self.make_all(&own);
        !own.is_empty()
    }

    fn make_all(&self, all: &[Ready]) {
        all.iter().for_each(|r| self.make(&r.ask, r.kind, &r.wants));
    }

    fn hand_out(&self, board: &Board<Shared>) {
        let mut any = false;
        loop {
            let left = self.jobs.left.borrow().last().map(|r| r.urgency);
            let urgency = left.or_else(|| self.jobs.ready.borrow().last().map(|r| r.urgency));
            let Some(claim) = urgency.and_then(|u| board.claim(u)) else {
                break;
            };
            let all = match left {
                Some(_) => self.jobs.left.borrow_mut().pop().into_iter().collect(),
                None => self.jobs.next(),
            };
            if self.fill(board, claim, &all) {
                // Their bytes are on the board now.
                all.iter().for_each(|r| self.let_go(&r.ask));
                self.jobs.out.borrow_mut()[claim.slot as usize] = all;
                any = true;
            } else {
                // Too large, or its bytes are gone: that is seen to here.
                board.give_up(claim);
                self.make_all(&all);
            }
        }
        if any {
            board.memory.tell();
        }
    }

    /// Writes a job into a slot. False if that can't be.
    fn fill(&self, board: &Board<Shared>, claim: Claim, all: &[Ready]) -> bool {
        let zones = self.zones.borrow();
        let Some(Held { zone, id, .. }) = all.first().and_then(|r| zones.get(&r.kind)) else {
            return false;
        };
        let plan = |r: &Ready| Some((question(&r.ask), zone.plan(&r.wants).ok()?));
        let Some(plans) = all.iter().map(plan).collect::<Option<Vec<_>>>() else {
            return false;
        };
        let read = &mut |at: u64, out: &mut [u8]| zone.read(at, out);
        let Ok(job) = Job::new(*id, plans, read) else {
            return false;
        };
        let words = job.to_words();
        let kit: &[u8] = cast_slice(zone.kit_words());
        let is_large = kit.len() > LARGE;
        if is_large && !board.lay_by(*id, kit) {
            return false;
        }
        let parts = [
            cast_slice(&words),
            if is_large { &[] } else { kit },
            &job.bytes[..],
        ];
        let size: usize = parts.iter().map(|p| p.len()).sum();
        if size > board::SLOT as usize && !self.jobs.said_too_large.replace(true) {
            // Once is enough: somebody has to see it, and it would come with every job.
            let what = format!("a job of {size} bytes, which is too large to hand on: zone {}", all[0].kind);
            web_sys::console::warn_1(&what.as_str().into());
            self.steps.tell("left", what.as_str().into());
        }
        board.give(claim, (all[0].urgency, all[0].was_left), *id, parts)
    }

    /// Does a job, and answers if it is still this loader's then.
    fn make_job(&self, board: &Board<Shared>, taken: Taken) {
        // The job first. If that isn't as it was written, the zone's number may be wrong too.
        let job = board.words(&taken, 0).zip(board.bytes(&taken, 2));
        let job = job.and_then(|(words, bytes)| Job::from_words(&words, bytes));
        let job = job.filter(|j| j.zone == taken.zone);
        let kits = &mut *self.jobs.kits.borrow_mut();
        if let Some(i) = kits.iter().position(|k| k.0 == taken.zone) {
            kits[..=i].rotate_right(1);
        } else if let Some(kit) = job
            .as_ref()
            .and_then(|_| {
                let with_it = board.words(&taken, 1)?;
                match with_it.is_empty() {
                    true => Kit::from_words(&board.laid_by(taken.zone)?),
                    false => Kit::from_words(&with_it),
                }
            })
        {
            kits.truncate(KITS - 1);
            kits.insert(0, (taken.zone, kit));
        }
        let kit = kits.first().filter(|k| k.0 == taken.zone);
        let Some((job, (_, kit))) = job.zip(kit) else {
            // It isn't as it was written, so its owner does it.
            board.finish(&taken, &ALL_FAILED);
            return board.memory.tell();
        };
        let (mut number, mut failed, mut good) = (0, Vec::new(), Vec::new());
        let mut bench = self.jobs.bench.borrow_mut();
        job.make(&mut bench, kit, |question, made| {
            match made {
                Ok(made) => good.push((question, ready::to_send(cast_slice(&made)))),
                Err(_) => failed.push(number),
            }
            number += 1;
        });
        if !board.finish(&taken, &failed) {
            return;
        }
        for ([turn, ticket], (made, only)) in good {
            let worked = self.jobs.worked().into();
            let answer = Array::of5(&turn.into(), &ticket.into(), &made, &false.into(), &worked);
            let _ = self.scope.post_message_with_transfer(&answer, &only);
        }
        if !failed.is_empty() {
            board.memory.tell(); // its owner may have nothing else to do
        }
    }

    /// Makes an answer right here, from the zone that is open here.
    pub fn make(&self, ask: &Array, kind: usize, wants: &Ask) {
        let made = {
            let zones = self.zones.borrow();
            let Some(Held { zone, id, .. }) = zones.get(&kind) else {
                drop(zones);
                return self.hear_ask(ask); // it was closed meanwhile
            };
            let read = &mut |at: u64, out: &mut [u8]| zone.read(at, out);
            let plan = zone.plan(wants).map_err(Wrong::from);
            let bench = &mut *self.jobs.bench.borrow_mut();
            plan.and_then(|plan| bench.make(*id, zone.kit(), &plan, read))
        };
        match made {
            Ok(made) => self.answer(ask, Ok(cast_slice(&made))),
            Err(wrong) => self.failed(ask, kind, wrong),
        }
    }
}
