//! Decides which zone shader group compiles next, and which ones we keep.
//!
//! This is plain logic with no browser in it, so it is tested natively. The browser half
//! is in `pipelines.rs`. Everything has a fixed size and nothing here allocates after
//! `Scheduler::new`.
//!
//! A group goes `Queued -> Compiling -> Warming -> Ready -> Dropped`. "Warming" means the
//! browser finished the compile, and the first (hidden) draw has not finished yet.

use std::collections::VecDeque;

/// What a pipeline is made from. The device generation is part of the key, so a pipeline
/// made on a lost device can never be mistaken for a live one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PipelineKey {
    /// Hash of the group's WGSL.
    pub content: u64,
    /// Fixed state: `wgsl::Variant::bits`, and from bit 4 on `wgsl::Uses::bits`.
    pub variant: u8,
    pub generation: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum State {
    Queued,
    Compiling,
    Warming,
    Ready,
    Dropped,
}

/// Names one request. It stays safe to use after the entry is reused: it just stops
/// matching, and `state` says `Dropped`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Handle {
    index: u16,
    epoch: u32,
}

impl Handle {
    /// Stands for a group that was refused. It's `Dropped` for ever, so it draws as baked.
    pub const NONE: Handle = Handle {
        index: 0,
        epoch: u32::MAX,
    };

    pub fn index(self) -> usize {
        self.index as usize
    }
}

/// Goes with a compile job or a warm draw, and comes back when the browser is done.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Ticket {
    pub handle: Handle,
    pub generation: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct Limits {
    /// Compiles running in the browser at once.
    pub outstanding: usize,
    /// Pipelines held, counting those still compiling.
    pub live: usize,
    /// Entries in the table: held pipelines plus the waiting list.
    pub table: usize,
}

impl Default for Limits {
    fn default() -> Self {
        Limits {
            // More at once would hold up the browser's graphics process, which the window needs too.
            outstanding: 4,
            live: 192,
            table: 512,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RequestError {
    /// The waiting list is full of more urgent work.
    Full,
    /// This group was in use when a device was lost, so it stays switched off.
    Blocked,
}

/// Which groups stay switched off after a device was lost.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Blame {
    Nobody,
    /// Those whose first draw was on its way.
    Warming,
    /// Those too that became ready not long before.
    New,
    /// All, because the page goes on without any.
    All,
}

/// What to do about a finished compile.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Finish {
    /// Keep the pipeline; it now waits for its warm draw.
    Keep,
    /// Nobody wants it any more: throw the pipeline away.
    Stale,
    /// The compile failed, and the entry is dropped.
    Failed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Start {
    pub ticket: Ticket,
    /// A ready pipeline that must be released to make room.
    pub evict: Option<Handle>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Counts {
    pub queued: u32,
    pub compiling: u32,
    pub warming: u32,
    pub ready: u32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Totals {
    pub started: u64,
    pub finished: u64,
    pub failed: u64,
    pub stale: u64,
    pub warmed: u64,
    pub evicted: u64,
    pub refused: u64,
    /// Groups that became ready after their deadline.
    pub late: u64,
}

#[derive(Clone, Copy)]
struct Entry {
    key: PipelineKey,
    epoch: u32,
    state: State,
    deadline: f64,
    order: u64,
    last_used: u64,
    ready_at: u64,
    warm_sent: bool,
}

const FREE: Entry = Entry {
    key: PipelineKey {
        content: 0,
        variant: 0,
        generation: 0,
    },
    epoch: 0,
    state: State::Dropped,
    deadline: f64::INFINITY,
    order: 0,
    last_used: 0,
    ready_at: 0,
    warm_sent: false,
};

const BLOCK_LIST: usize = 64;
/// A group that became ready within this many frames of a device loss is new.
const SUSPECT_FRAMES: u64 = 240;

pub struct Scheduler {
    limits: Limits,
    generation: u32,
    entries: Box<[Entry]>,
    /// Jobs the browser is still running, including ones nobody wants any more. They hold
    /// a place because a started compile can't be stopped.
    in_browser: usize,
    order: u64,
    blocked: [(u64, u8); BLOCK_LIST],
    blocked_len: usize,
    /// What didn't compile on this device: the same text would only fail again.
    broken: VecDeque<(u64, u8)>,
    blocked_next: usize,
    totals: Totals,
}

impl Scheduler {
    pub fn new(limits: Limits) -> Self {
        assert!(limits.table <= u16::MAX as usize && limits.live <= limits.table);
        assert!(limits.outstanding > 0 && limits.outstanding <= limits.live);
        Scheduler {
            limits,
            generation: 1,
            entries: vec![FREE; limits.table].into_boxed_slice(),
            in_browser: 0,
            order: 0,
            blocked: [(0, 0); BLOCK_LIST],
            blocked_len: 0,
            broken: VecDeque::with_capacity(BLOCK_LIST),
            blocked_next: 0,
            totals: Totals::default(),
        }
    }

    pub fn limits(&self) -> Limits {
        self.limits
    }

    /// So many compiles at once from now on, and no more than at the start.
    #[cfg_attr(not(target_arch = "wasm32"), allow(dead_code))]
    pub(crate) fn set_outstanding(&mut self, n: usize) {
        self.limits.outstanding = n;
    }

    /// The groups the browser is busy with: their content.
    pub fn busy(&self) -> impl Iterator<Item = u64> + '_ {
        let busy = |e: &&Entry| matches!(e.state, State::Compiling | State::Warming);
        self.entries.iter().filter(busy).map(|e| e.key.content)
    }

    pub fn generation(&self) -> u32 {
        self.generation
    }

    pub fn totals(&self) -> Totals {
        self.totals
    }

    fn get(&self, h: Handle) -> Option<&Entry> {
        self.entries.get(h.index()).filter(|e| e.epoch == h.epoch)
    }

    fn get_mut(&mut self, h: Handle) -> Option<&mut Entry> {
        self.entries
            .get_mut(h.index())
            .filter(|e| e.epoch == h.epoch)
    }

    fn handle(&self, i: usize) -> Handle {
        Handle {
            index: i as u16,
            epoch: self.entries[i].epoch,
        }
    }

    pub fn state(&self, h: Handle) -> State {
        self.get(h).map_or(State::Dropped, |e| e.state)
    }

    pub fn key(&self, h: Handle) -> Option<PipelineKey> {
        self.get(h).map(|e| e.key)
    }

    pub fn is_blocked(&self, content: u64, variant: u8) -> bool {
        self.blocked[..self.blocked_len].contains(&(content, variant))
    }

    pub fn find(&self, content: u64, variant: u8) -> Option<Handle> {
        let key = PipelineKey {
            content,
            variant,
            generation: self.generation,
        };
        self.entries
            .iter()
            .position(|e| e.state != State::Dropped && e.key == key)
            .map(|i| self.handle(i))
    }

    /// Asks for a group to be ready by `deadline` (seconds, any clock, used consistently).
    /// Asking again for the same group returns the same handle with the new deadline.
    ///
    /// When the table is full, the least urgent waiting group makes way if it is less
    /// urgent than this one. Its handle then reads `Dropped`.
    pub fn request(
        &mut self,
        content: u64,
        variant: u8,
        deadline: f64,
    ) -> Result<Handle, RequestError> {
        if self.is_blocked(content, variant) || self.broken.contains(&(content, variant)) {
            return Err(RequestError::Blocked);
        }
        if let Some(h) = self.find(content, variant) {
            self.set_deadline(h, deadline);
            return Ok(h);
        }
        let free = self.entries.iter().position(|e| e.state == State::Dropped);
        let index = match free.or_else(|| self.least_urgent_queued(deadline)) {
            Some(i) => i,
            None => {
                self.totals.refused += 1;
                return Err(RequestError::Full);
            }
        };
        self.order += 1;
        self.entries[index] = Entry {
            key: PipelineKey {
                content,
                variant,
                generation: self.generation,
            },
            epoch: self.entries[index].epoch.wrapping_add(1),
            state: State::Queued,
            deadline,
            order: self.order,
            last_used: 0,
            ready_at: 0,
            warm_sent: false,
        };
        Ok(self.handle(index))
    }

    fn least_urgent_queued(&self, than: f64) -> Option<usize> {
        let mut worst: Option<usize> = None;
        for (i, e) in self.entries.iter().enumerate() {
            if e.state == State::Queued
                && e.deadline > than
                && worst.is_none_or(|w| e.deadline > self.entries[w].deadline)
            {
                worst = Some(i);
            }
        }
        worst
    }

    /// Re-sorts the group: call it as the camera turns.
    pub fn set_deadline(&mut self, h: Handle, deadline: f64) {
        if let Some(e) = self.get_mut(h) {
            e.deadline = deadline;
        }
    }

    /// Marks a group as drawn this frame. The least recently drawn go first when full.
    pub fn touch(&mut self, h: Handle, frame: u64) {
        if let Some(e) = self.get_mut(h) {
            e.last_used = e.last_used.max(frame);
        }
    }

    /// The caller no longer wants the group. Returns true if a pipeline must be released
    /// now. A compile already running is left to finish, and its result is thrown away.
    pub fn cancel(&mut self, h: Handle) -> bool {
        let Some(e) = self.get_mut(h) else {
            return false;
        };
        let had_pipeline = matches!(e.state, State::Warming | State::Ready);
        e.state = State::Dropped;
        had_pipeline
    }

    /// The next compile to start, or nothing if the browser is busy enough. The caller
    /// calls this at most once a frame.
    ///
    /// `frame` protects pipelines drawn this frame or the last from being evicted.
    pub fn next_start(&mut self, frame: u64) -> Option<Start> {
        self.next_start_of(frame, |_, _| true)
    }

    /// The same among those that `may` be made now, by what they are and by their deadline. The others go on waiting.
    pub fn next_start_of(&mut self, frame: u64, may: impl Fn(PipelineKey, f64) -> bool) -> Option<Start> {
        if self.in_browser >= self.limits.outstanding {
            return None;
        }
        let mut best: Option<usize> = None;
        let mut live = 0;
        for (i, e) in self.entries.iter().enumerate() {
            match e.state {
                State::Queued if !may(e.key, e.deadline) => {}
                State::Queued => {
                    let sooner = best.is_none_or(|b| {
                        let b = &self.entries[b];
                        (e.deadline, e.order) < (b.deadline, b.order)
                    });
                    if sooner {
                        best = Some(i);
                    }
                }
                State::Compiling | State::Warming | State::Ready => live += 1,
                State::Dropped => {}
            }
        }
        let index = best?;
        let mut evict = None;
        if live >= self.limits.live {
            let old = self.least_recently_used(frame)?;
            evict = Some(self.handle(old));
            self.entries[old].state = State::Dropped;
            self.totals.evicted += 1;
        }
        self.entries[index].state = State::Compiling;
        self.in_browser += 1;
        self.totals.started += 1;
        let ticket = Ticket {
            handle: self.handle(index),
            generation: self.generation,
        };
        Some(Start { ticket, evict })
    }

    fn least_recently_used(&self, frame: u64) -> Option<usize> {
        let mut oldest: Option<usize> = None;
        for (i, e) in self.entries.iter().enumerate() {
            if e.state == State::Ready
                && e.last_used + 1 < frame
                && oldest.is_none_or(|o| {
                    let o = &self.entries[o];
                    (e.last_used, e.order) < (o.last_used, o.order)
                })
            {
                oldest = Some(i);
            }
        }
        oldest
    }

    /// The browser finished a compile.
    pub fn finish(&mut self, t: Ticket, ok: bool) -> Finish {
        if t.generation != self.generation {
            self.totals.stale += 1;
            return Finish::Stale; // `lose_device` already forgot these jobs
        }
        self.in_browser -= 1;
        let Some(e) = self
            .get_mut(t.handle)
            .filter(|e| e.state == State::Compiling)
        else {
            self.totals.stale += 1;
            return Finish::Stale;
        };
        if !ok {
            e.state = State::Dropped;
            let what = (e.key.content, e.key.variant);
            if self.broken.len() == BLOCK_LIST {
                self.broken.pop_front();
            }
            self.broken.push_back(what);
            self.totals.failed += 1;
            return Finish::Failed;
        }
        e.state = State::Warming;
        self.totals.finished += 1;
        Finish::Keep
    }

    /// The next compiled group that needs its hidden first draw. At most once a frame.
    pub fn next_warm(&mut self) -> Option<Ticket> {
        let mut best: Option<usize> = None;
        for (i, e) in self.entries.iter().enumerate() {
            if e.state == State::Warming
                && !e.warm_sent
                && best.is_none_or(|b| {
                    let b = &self.entries[b];
                    (e.deadline, e.order) < (b.deadline, b.order)
                })
            {
                best = Some(i);
            }
        }
        let i = best?;
        self.entries[i].warm_sent = true;
        Some(Ticket {
            handle: self.handle(i),
            generation: self.generation,
        })
    }

    /// The hidden draw finished on the graphics card. Returns true if the group is ready.
    /// `now` is on the same clock as the deadlines.
    pub fn warmed(&mut self, t: Ticket, frame: u64, now: f64) -> bool {
        if t.generation != self.generation {
            return false;
        }
        let Some(e) = self.get_mut(t.handle).filter(|e| e.state == State::Warming) else {
            return false;
        };
        e.state = State::Ready;
        // A fresh pipeline counts as used, or it would be the first one evicted.
        e.last_used = frame;
        e.ready_at = frame;
        let late = now > e.deadline;
        self.totals.warmed += 1;
        self.totals.late += late as u64;
        true
    }

    /// The device is gone, and every pipeline with it. Groups to blame are switched off, and
    /// all others go back in the queue for the new device. Returns how many were switched off.
    pub fn lose_device(&mut self, frame: u64, blame: Blame) -> usize {
        self.generation = self.generation.wrapping_add(1);
        self.in_browser = 0;
        self.broken.clear();
        let mut off = 0;
        for i in 0..self.entries.len() {
            let e = self.entries[i];
            let suspect = match e.state {
                State::Warming => e.warm_sent && blame != Blame::Nobody,
                State::Ready => {
                    blame == Blame::New && frame.saturating_sub(e.ready_at) < SUSPECT_FRAMES
                }
                _ => false,
            };
            if e.state == State::Dropped {
                continue;
            }
            if blame == Blame::All {
                self.entries[i].state = State::Dropped;
                off += 1;
            } else if suspect {
                self.block(e.key.content, e.key.variant);
                self.entries[i].state = State::Dropped;
                off += 1;
            } else {
                let e = &mut self.entries[i];
                e.state = State::Queued;
                e.key.generation = self.generation;
                e.warm_sent = false;
            }
        }
        off
    }

    fn block(&mut self, content: u64, variant: u8) {
        self.blocked[self.blocked_next] = (content, variant);
        self.blocked_next = (self.blocked_next + 1) % BLOCK_LIST;
        self.blocked_len = (self.blocked_len + 1).min(BLOCK_LIST);
    }

    pub fn counts(&self) -> Counts {
        let mut c = Counts::default();
        for e in &self.entries {
            match e.state {
                State::Queued => c.queued += 1,
                State::Compiling => c.compiling += 1,
                State::Warming => c.warming += 1,
                State::Ready => c.ready += 1,
                State::Dropped => {}
            }
        }
        c
    }

    /// Jobs running in the browser, wanted or not.
    pub fn in_browser(&self) -> usize {
        self.in_browser
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn small(outstanding: usize, live: usize, table: usize) -> Scheduler {
        Scheduler::new(Limits {
            outstanding,
            live,
            table,
        })
    }

    /// Runs a group all the way to `Ready`.
    fn make_ready(s: &mut Scheduler, content: u64, frame: u64) -> Handle {
        let h = s.request(content, 0, 0.0).unwrap();
        let start = s.next_start(frame).unwrap();
        assert_eq!(start.ticket.handle, h);
        assert_eq!(s.finish(start.ticket, true), Finish::Keep);
        let w = s.next_warm().unwrap();
        assert!(s.warmed(w, frame, 0.0));
        h
    }

    #[test]
    fn what_may_not_be_made_yet_waits_and_holds_up_nobody() {
        let mut s = Scheduler::new(Limits::default());
        let first = s.request(1, 0, 1.0).unwrap();
        let second = s.request(2, 1, 2.0).unwrap();
        let third = s.request(3, 1, 9.0).unwrap();
        let now = |at: f64| move |key: PipelineKey, deadline: f64| key.variant == 0 || deadline <= at;
        assert_eq!(s.next_start_of(1, now(0.0)).unwrap().ticket.handle, first);
        assert!(s.next_start_of(2, now(1.9)).is_none());
        assert_eq!((s.state(second), s.state(third)), (State::Queued, State::Queued));
        assert_eq!(s.next_start_of(3, now(2.0)).unwrap().ticket.handle, second);
        assert!(s.next_start_of(4, now(8.0)).is_none());
        // Somebody came nearer to it.
        s.set_deadline(third, 7.0);
        assert_eq!(s.next_start_of(5, now(8.0)).unwrap().ticket.handle, third);
    }

    #[test]
    fn goes_through_every_state() {
        let mut s = Scheduler::new(Limits::default());
        let h = s.request(1, 0, 5.0).unwrap();
        assert_eq!(s.state(h), State::Queued);
        let t = s.next_start(1).unwrap().ticket;
        assert_eq!(s.state(h), State::Compiling);
        assert!(s.next_warm().is_none());
        assert_eq!(s.finish(t, true), Finish::Keep);
        assert_eq!(s.state(h), State::Warming);
        let w = s.next_warm().unwrap();
        assert!(s.next_warm().is_none(), "a group is warmed once");
        assert_eq!(
            s.state(h),
            State::Warming,
            "not ready until the draw is done"
        );
        assert!(s.warmed(w, 3, 4.0));
        assert_eq!(s.state(h), State::Ready);
        assert_eq!(s.totals().late, 0);
        assert!(s.cancel(h));
        assert_eq!(s.state(h), State::Dropped);
    }

    #[test]
    fn soonest_deadline_goes_first_and_can_change() {
        let mut s = Scheduler::new(Limits::default());
        let a = s.request(1, 0, 9.0).unwrap();
        let b = s.request(2, 0, 3.0).unwrap();
        let c = s.request(3, 0, 3.0).unwrap();
        s.set_deadline(a, 1.0);
        let order: Vec<_> = (0..3)
            .map(|_| s.next_start(1).unwrap().ticket.handle)
            .collect();
        assert_eq!(
            order,
            [a, b, c],
            "equal deadlines keep the order they were asked in"
        );
        assert!(s.next_start(1).is_none());
    }

    #[test]
    fn warm_draws_follow_deadlines_too() {
        let mut s = Scheduler::new(Limits::default());
        let a = s.request(1, 0, 2.0).unwrap();
        let b = s.request(2, 0, 3.0).unwrap();
        let ta = s.next_start(1).unwrap().ticket;
        let tb = s.next_start(2).unwrap().ticket;
        s.finish(ta, true);
        s.finish(tb, true);
        s.set_deadline(b, 1.0);
        assert_eq!(s.next_warm().unwrap().handle, b);
        assert_eq!(s.next_warm().unwrap().handle, a);
    }

    #[test]
    fn never_more_than_the_limit_in_the_browser() {
        let mut s = small(16, 192, 512);
        for i in 0..40 {
            s.request(i, 0, i as f64).unwrap();
        }
        let started: Vec<_> = std::iter::from_fn(|| s.next_start(1)).collect();
        assert_eq!(started.len(), 16);
        // A cancelled job still holds its place, because the browser is still working on it.
        s.cancel(started[0].ticket.handle);
        assert!(s.next_start(2).is_none());
        assert_eq!(s.finish(started[0].ticket, true), Finish::Stale);
        assert!(s.next_start(3).is_some());
        assert_eq!(s.in_browser(), 16);
    }

    #[test]
    fn asking_twice_is_one_job() {
        let mut s = Scheduler::new(Limits::default());
        let a = s.request(7, 1, 9.0).unwrap();
        assert_eq!(s.request(7, 1, 2.0), Ok(a));
        assert_ne!(
            s.request(7, 2, 2.0),
            Ok(a),
            "other fixed state is another pipeline"
        );
        assert_eq!(s.counts().queued, 2);
    }

    #[test]
    fn least_recently_drawn_is_dropped_at_the_cap() {
        let mut s = small(1, 3, 8);
        let a = make_ready(&mut s, 1, 1);
        let b = make_ready(&mut s, 2, 2);
        let c = make_ready(&mut s, 3, 3);
        s.touch(a, 50);
        s.touch(b, 10);
        s.touch(c, 40);
        s.request(4, 0, 0.0).unwrap();
        let start = s.next_start(51).unwrap();
        assert_eq!(start.evict, Some(b));
        assert_eq!(s.state(b), State::Dropped);
        assert_eq!((s.state(a), s.state(c)), (State::Ready, State::Ready));
    }

    #[test]
    fn a_pipeline_on_screen_is_never_dropped() {
        let mut s = small(1, 2, 8);
        let a = make_ready(&mut s, 1, 1);
        let b = make_ready(&mut s, 2, 1);
        s.touch(a, 99);
        s.touch(b, 100);
        let c = s.request(3, 0, 0.0).unwrap();
        assert!(
            s.next_start(100).is_none(),
            "both were drawn this frame or the last"
        );
        assert_eq!(s.state(c), State::Queued);
        s.touch(b, 101);
        assert_eq!(s.next_start(101).unwrap().evict, Some(a));
    }

    #[test]
    fn an_endless_supply_of_groups_stays_inside_the_cap() {
        let mut s = small(16, 192, 512);
        let mut tickets = std::collections::VecDeque::new();
        for frame in 1..6000u64 {
            let _ = s.request(frame, 0, frame as f64);
            if let Some(st) = s.next_start(frame) {
                tickets.push_back((frame + 30, st.ticket));
            }
            while tickets.front().is_some_and(|t| t.0 <= frame) {
                s.finish(tickets.pop_front().unwrap().1, true);
            }
            if let Some(w) = s.next_warm() {
                s.warmed(w, frame, 0.0);
            }
            let c = s.counts();
            assert!(c.compiling + c.warming + c.ready <= 192);
            assert!(s.in_browser() <= 16);
        }
        assert!(s.totals().evicted > 2000);
    }

    #[test]
    fn a_full_table_keeps_the_urgent_work() {
        let mut s = small(1, 2, 3);
        let far = s.request(1, 0, 90.0).unwrap();
        s.request(2, 0, 10.0).unwrap();
        s.request(3, 0, 20.0).unwrap();
        assert_eq!(s.request(4, 0, 95.0), Err(RequestError::Full));
        let near = s.request(5, 0, 1.0).unwrap();
        assert_eq!(
            s.state(far),
            State::Dropped,
            "the least urgent one made way"
        );
        assert_eq!(s.state(near), State::Queued);
        assert_eq!(s.totals().refused, 1);
    }

    #[test]
    fn old_handles_and_tickets_do_nothing() {
        let mut s = small(2, 2, 2);
        let a = s.request(1, 0, 1.0).unwrap();
        let ta = s.next_start(1).unwrap().ticket;
        s.cancel(a);
        // The place is reused by another group while the old compile still runs.
        let b = s.request(2, 0, 1.0).unwrap();
        assert_eq!(a.index(), b.index());
        assert_eq!(s.finish(ta, true), Finish::Stale);
        assert_eq!(s.state(a), State::Dropped);
        assert_eq!(s.state(b), State::Queued);
        assert!(!s.cancel(a));
        assert_eq!(s.state(b), State::Queued);
    }

    #[test]
    fn a_failed_compile_is_dropped_and_frees_its_place() {
        let mut s = small(1, 1, 2);
        let a = s.request(1, 0, 1.0).unwrap();
        let t = s.next_start(1).unwrap().ticket;
        assert_eq!(s.finish(t, false), Finish::Failed);
        assert_eq!(s.state(a), State::Dropped);
        assert_eq!(s.request(1, 0, 1.0), Err(RequestError::Blocked));
        s.request(2, 0, 1.0).unwrap();
        assert!(s.next_start(2).is_some());
    }

    #[test]
    fn device_loss_requeues_the_old_and_blocks_the_suspects() {
        let mut s = Scheduler::new(Limits::default());
        let old = make_ready(&mut s, 1, 10);
        let new = make_ready(&mut s, 2, 5000);
        let compiling = s.request(3, 0, 1.0).unwrap();
        let t = s.next_start(5001).unwrap().ticket;
        assert_eq!(s.lose_device(5002, Blame::New), 1);
        assert_eq!(s.state(old), State::Queued);
        assert_eq!(s.state(new), State::Dropped);
        assert_eq!(s.state(compiling), State::Queued);
        assert_eq!(s.request(2, 0, 0.0), Err(RequestError::Blocked));
        // The old device's answer arrives late.
        assert_eq!(s.finish(t, true), Finish::Stale);
        assert_eq!(s.state(compiling), State::Queued);
        assert_eq!(s.in_browser(), 0);
        assert_eq!(s.key(old).unwrap().generation, s.generation());
        assert!(s.next_start(5003).is_some());
    }

    #[test]
    fn a_planned_restart_blames_nobody() {
        let mut s = Scheduler::new(Limits::default());
        let h = make_ready(&mut s, 1, 10);
        assert_eq!(s.lose_device(11, Blame::Nobody), 0);
        assert_eq!(s.state(h), State::Queued);
    }

    #[test]
    fn a_loss_while_loading_blames_only_first_draws() {
        let mut s = Scheduler::new(Limits::default());
        let ready = make_ready(&mut s, 1, 10);
        let warming = s.request(2, 0, 1.0).unwrap();
        let t = s.next_start(11).unwrap().ticket;
        assert_eq!(s.busy().collect::<Vec<_>>(), [2]);
        s.finish(t, true);
        assert!(s.next_warm().is_some());
        assert_eq!(s.lose_device(12, Blame::Warming), 1);
        assert_eq!(s.state(ready), State::Queued);
        assert_eq!(s.state(warming), State::Dropped);
        assert_eq!(s.state(Handle::NONE), State::Dropped);
        // A page that goes on without any shader of a zone compiles none.
        assert_eq!(s.lose_device(13, Blame::All), 1);
        assert_eq!(s.state(ready), State::Dropped);
        assert!(s.next_start(14).is_none());
    }
}
