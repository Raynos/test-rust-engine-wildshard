//! Fixed pools: slots that wait for the GPU before reuse, a fixed hash table, chunked lists,
//! and the table of loadable things.

use crate::meta::MAX_PAGES;
use crate::wheel::NONE;

/// A slot's number. Where pages lie in pieces there are more than 65,535 of them.
pub type Slot = u32;

/// Slots of one size. A freed slot can be reused only once the GPU has finished the last
/// frame that drew from it.
pub struct Slots {
    pub(crate) blocks: Option<crate::blocks::Blocks>,
    free: Vec<Slot>,
    waiting: Vec<(Slot, u32)>,
    first: usize,
    len: usize,
    /// These slots aren't there yet: `open`.
    closed: std::ops::Range<Slot>,
}

impl Slots {
    pub fn new(n: u32) -> Self {
        Self { blocks: None, free: (0..n).rev().collect(), waiting: vec![(0, 0); n as usize], first: 0, len: 0, closed: 0..0 }
    }
    /// Keeps the first `n` back until `open`. Before anything has taken one.
    pub fn close(&mut self, n: u32) {
        assert_eq!(self.free.len(), self.all(), "slots are closed before any is taken");
        assert!((n as usize) < self.all(), "some have to be there");
        self.closed = 0..n;
        self.free.truncate(self.all() - n as usize);
    }
    /// The same with the last `n`.
    pub fn close_last(&mut self, n: u32) {
        assert_eq!(self.free.len(), self.all(), "slots are closed before any is taken");
        assert!((n as usize) < self.all(), "some have to be there");
        self.closed = self.all() as Slot - n..self.all() as Slot;
        self.free.drain(..n as usize);
    }
    /// All of them are there from now on.
    pub fn open(&mut self) {
        self.free.extend(std::mem::take(&mut self.closed).rev());
    }
    pub fn closed(&self) -> usize {
        self.closed.len()
    }
    /// How many somebody has, needed or not.
    pub fn taken(&self) -> usize {
        self.all() - self.closed() - self.free() - self.waiting()
    }
    pub fn take(&mut self) -> Option<Slot> {
        self.free.pop()
    }
    /// `drawn` is the last frame that may have used the slot.
    pub fn give(&mut self, slot: Slot, drawn: u32) {
        if let Some(b) = &mut self.blocks { b.wait(slot); }
        let i = (self.first + self.len) % self.waiting.len();
        self.waiting[i] = (slot, drawn);
        self.len += 1;
    }
    pub fn give_now(&mut self, slot: Slot) {
        if let Some(b) = &mut self.blocks { b.release(slot, false); }
        self.free.push(slot);
    }
    /// The queue is in order of freeing, so an old entry behind a new one waits a little
    /// longer than it must, never less.
    pub fn reclaim(&mut self, gpu_done: u32) {
        while self.len > 0 && self.waiting[self.first].1 <= gpu_done {
            let slot = self.waiting[self.first].0;
            if let Some(b) = &mut self.blocks { b.release(slot, true); }
            self.free.push(slot);
            self.first = (self.first + 1) % self.waiting.len();
            self.len -= 1;
        }
    }
    /// How many there are in all.
    pub fn all(&self) -> usize {
        self.waiting.len()
    }
    pub fn free(&self) -> usize {
        self.free.len()
    }
    pub fn waiting(&self) -> usize {
        self.len
    }
}

/// u64 to u32, fixed size, open addressing. Key `u64::MAX` is not allowed.
pub struct Table {
    keys: Vec<u64>,
    vals: Vec<u32>,
    mask: usize,
}

impl Table {
    pub fn new(items: usize) -> Self {
        let n = (items * 2).next_power_of_two();
        Self { keys: vec![u64::MAX; n], vals: vec![0; n], mask: n - 1 }
    }
    #[inline]
    fn home(&self, k: u64) -> usize {
        (k.wrapping_mul(0x9E37_79B9_7F4A_7C15) >> 32) as usize & self.mask
    }
    #[inline]
    pub fn get(&self, k: u64) -> Option<u32> {
        let mut i = self.home(k);
        loop {
            if self.keys[i] == k {
                return Some(self.vals[i]);
            }
            if self.keys[i] == u64::MAX {
                return None;
            }
            i = (i + 1) & self.mask;
        }
    }
    pub fn insert(&mut self, k: u64, v: u32) {
        let mut i = self.home(k);
        while self.keys[i] != u64::MAX {
            debug_assert_ne!(self.keys[i], k);
            i = (i + 1) & self.mask;
        }
        self.keys[i] = k;
        self.vals[i] = v;
    }
    pub fn remove(&mut self, k: u64) {
        let mut i = self.home(k);
        while self.keys[i] != k {
            if self.keys[i] == u64::MAX {
                return;
            }
            i = (i + 1) & self.mask;
        }
        let mut j = i;
        loop {
            j = (j + 1) & self.mask;
            if self.keys[j] == u64::MAX {
                break;
            }
            let h = self.home(self.keys[j]);
            // Move back anything whose home isn't between the gap and here.
            if (j.wrapping_sub(h) & self.mask) >= (j.wrapping_sub(i) & self.mask) {
                self.keys[i] = self.keys[j];
                self.vals[i] = self.vals[j];
                i = j;
            }
        }
        self.keys[i] = u64::MAX;
    }
}

/// Short lists cut from one fixed block, four items to a chunk.
pub struct Chunks<T: Copy + Default> {
    items: Vec<[T; 4]>,
    next: Vec<u32>,
    free: u32,
    left: usize,
}

impl<T: Copy + Default> Chunks<T> {
    pub fn new(chunks: usize) -> Self {
        let next = (1..=chunks as u32).map(|i| if i as usize == chunks { NONE } else { i }).collect();
        Self { items: vec![[T::default(); 4]; chunks], next, free: 0, left: chunks }
    }
    pub fn store(&mut self, list: &[T]) -> Option<u32> {
        if list.is_empty() {
            return Some(NONE);
        }
        if self.left < list.len().div_ceil(4) {
            return None;
        }
        let first = self.free;
        let mut at = first;
        for (i, part) in list.chunks(4).enumerate() {
            if i > 0 {
                at = self.next[at as usize];
            }
            self.items[at as usize][..part.len()].copy_from_slice(part);
            self.left -= 1;
        }
        self.free = self.next[at as usize];
        self.next[at as usize] = NONE;
        Some(first)
    }
    pub fn drop_list(&mut self, first: u32) {
        let mut at = first;
        while at != NONE {
            let next = self.next[at as usize];
            self.next[at as usize] = self.free;
            self.free = at;
            self.left += 1;
            at = next;
        }
    }
    /// Item `i`, reading a list in order. `at` starts as the list's first chunk. This way
    /// the caller can change other things between items.
    #[inline]
    pub fn step(&self, at: &mut u32, i: usize) -> T {
        if i > 0 && i.is_multiple_of(4) {
            *at = self.next[*at as usize];
        }
        self.items[*at as usize][i % 4]
    }
    pub fn left(&self) -> usize {
        self.left
    }
    /// Read a sparse list in increasing order. Visit skipped chunk links
    /// without loading their items. Start with the first chunk and index 0.
    #[inline]
    pub(crate) fn forward(&self, at: &mut u32, chunk: &mut u32, bit: u32) -> T {
        while *chunk < bit / 4 {
            *at = self.next[*at as usize];
            *chunk += 1;
        }
        self.items[*at as usize][(bit % 4) as usize]
    }
    pub fn bytes(&self) -> usize {
        self.items.len() * (size_of::<[T; 4]>() + 4)
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum State {
    Free,
    /// Wanted, not asked for yet.
    Queued,
    /// Asked for.
    Sent,
    /// In memory, waiting for its turn to be copied to the GPU.
    Held,
    Live,
}

/// Something loadable: a group of pages, or a block of texture tiles.
#[derive(Clone, Copy)]
pub struct Asset {
    pub key: u64,
    pub first: u32,
    pub refs: u32,
    pub state: State,
    pub n: u8,
    pub copied: u8,
    pub tries: u8,
    pub kids_n: u8,
    pub tex_n: u8,
    pub has_record: bool,
    /// The last answer brought nothing.
    pub lost: bool,
    /// A sign: `load::READ_ON_SIGNS`.
    pub signs: bool,
    /// It keeps its zone's own look from afar: `Brain::keeps_look`.
    pub far: bool,
    pub slots: [Slot; MAX_PAGES],
    pub kids: u32,
    pub tex: u32,
    /// Its coarser groups, if the file names them.
    pub ups: u32,
    pub ups_n: u8,
    /// Nodes that use it (pages only).
    pub users: u32,
    /// The node that set the deadline, and the reach that goes with it.
    pub who: u32,
    pub reach: f32,
    pub need_at: f64,
    /// Its place in the order of loading, least first: see `Brain::score`.
    pub rank: f64,
    /// Pixels that the coarser version is wrong by, if that is in view. Below zero if it isn't near.
    pub off: f32,
    pub not_before: f64,
    pub asked_at: f64,
    pub drawn: u32,
    pub list_at: u32,
    pub ticket: u32,
    pub older: u32,
    pub newer: u32,
    /// Copied too late: a texture block then sharpens slowly from `sharp_from`.
    pub late: bool,
    pub sharp_from: f64,
    /// A mip of a ground picture: how far it had come at `turned_at`, and which way it has gone since.
    pub picture: bool,
    /// See [`crate::meta::WHOLE`].
    pub whole: bool,
    pub shown: f32,
    pub turned_at: f64,
    pub coming: bool,
    /// Pages only: where the sweep numbered `swept` has counted it so far, at the margin in
    /// use and at the least one. See `steer`.
    pub counted: [u8; 2],
    pub swept: u32,
}

impl Asset {
    const EMPTY: Asset = Asset {
        key: u64::MAX,
        first: 0,
        refs: 0,
        state: State::Free,
        n: 0,
        copied: 0,
        tries: 0,
        kids_n: 0,
        tex_n: 0,
        has_record: false,
        lost: false,
        signs: false,
        far: false,
        slots: [Slot::MAX; MAX_PAGES],
        kids: NONE,
        ups: NONE,
        ups_n: 0,
        tex: NONE,
        users: NONE,
        who: NONE,
        reach: 0.0,
        need_at: 0.0,
        rank: 0.0,
        off: 0.0,
        not_before: 0.0,
        asked_at: 0.0,
        drawn: 0,
        list_at: NONE,
        ticket: NONE,
        older: NONE,
        newer: NONE,
        late: false,
        sharp_from: 0.0,
        picture: false,
        whole: false,
        shown: 0.0,
        turned_at: 0.0,
        coming: false,
        counted: [0; 2],
        swept: 0,
    };
}

impl Asset {
    /// How many slots of the pool it takes with all its parts there. A picture that is always whole lies on the card by
    /// itself, so its tiles take none.
    pub fn places(&self) -> u32 {
        if self.whole { 0 } else { u32::from(self.n) }
    }
    /// How many it has now.
    pub fn placed(&self) -> u32 {
        if self.whole { 0 } else { u32::from(self.copied) }
    }
    /// How much of a ground picture shows, 0 to 1.
    pub fn shows(&self, now: f64, ease_s: f32) -> f32 {
        let step = (now - self.turned_at) as f32 / ease_s;
        if self.coming { (self.shown + step).min(1.0) } else { (self.shown - step).max(0.0) }
    }
    /// From now on it comes, or goes.
    pub fn turn(&mut self, coming: bool, now: f64, ease_s: f32) {
        (self.shown, self.turned_at, self.coming) = (self.shows(now, ease_s), now, coming);
    }
}

/// A pool of slots and the assets that live in it.
pub struct Pool {
    pub slots: Slots,
    pub assets: Vec<Asset>,
    free: Vec<u32>,
    pub table: Table,
    oldest: u32,
    newest: u32,
    /// Slots that something wants, loaded or not.
    pub needed: u32,
    /// Slots holding unwanted things, ready to be dropped.
    pub spare: u32,
    /// Slots promised to things already asked for.
    pub promised: u32,
}

impl Pool {
    pub fn new(slots: u32) -> Self {
        let n = slots + 16_384;
        Self {
            slots: Slots::new(slots),
            assets: vec![Asset::EMPTY; n as usize],
            free: (0..n).rev().collect(),
            table: Table::new(n as usize),
            oldest: NONE,
            newest: NONE,
            needed: 0,
            spare: 0,
            promised: 0,
        }
    }
    pub fn add(&mut self, key: u64, first: u32, n: u8) -> Option<u32> {
        let id = self.free.pop()?;
        self.assets[id as usize] = Asset { key, first, n, state: State::Queued, ..Asset::EMPTY };
        self.table.insert(key, id);
        Some(id)
    }
    /// Forgets an asset. Its slots must already have been given back.
    pub fn forget(&mut self, id: u32) {
        self.table.remove(self.assets[id as usize].key);
        self.assets[id as usize] = Asset::EMPTY;
        self.free.push(id);
    }
    pub fn park(&mut self, id: u32) {
        let last = self.newest;
        let a = &mut self.assets[id as usize];
        a.older = last;
        a.newer = NONE;
        self.spare += u32::from(a.n);
        if let Some(b) = &mut self.slots.blocks { b.park(&a.slots[..usize::from(a.n)], true); }
        if last == NONE {
            self.oldest = id;
        } else {
            self.assets[last as usize].newer = id;
        }
        self.newest = id;
    }
    pub fn unpark(&mut self, id: u32) {
        let a = self.assets[id as usize];
        self.spare -= u32::from(a.n);
        if let Some(b) = &mut self.slots.blocks { b.park(&a.slots[..usize::from(a.n)], false); }
        if a.older == NONE {
            self.oldest = a.newer;
        } else {
            self.assets[a.older as usize].newer = a.newer;
        }
        if a.newer == NONE {
            self.newest = a.older;
        } else {
            self.assets[a.newer as usize].older = a.older;
        }
    }
    /// The spare thing to drop first. Looks past a few that must stay a moment longer.
    pub fn oldest(&self, stays: impl Fn(&Asset) -> bool) -> Option<u32> {
        let mut id = self.oldest;
        for _ in 0..64 {
            if id == NONE || !stays(&self.assets[id as usize]) {
                break;
            }
            id = self.assets[id as usize].newer;
        }
        (id != NONE && !stays(&self.assets[id as usize])).then_some(id)
    }
    pub fn bytes(&self) -> usize {
        self.assets.len() * (size_of::<Asset>() + 4) + self.table.keys.len() * 12 + self.slots.waiting.len() * 12
            + self.slots.blocks.as_ref().map_or(0, |b| b.bytes())
    }
}
