//! Wakes a node once the camera has travelled far enough for something to change.
//!
//! A node that is `s` metres from its next change can't change before the camera has moved
//! `s` metres, so it is put to sleep until then. Waking may come early (by up to an eighth
//! of `s`), never late.

pub const NONE: u32 = u32::MAX;
const TICKS: f64 = 64.0; // a metre
const LEVELS: usize = 8;
const SLOTS: u64 = 64;

pub struct Wheel {
    now: u64,
    part: f64,
    head: [[u32; SLOTS as usize]; LEVELS],
    next: Vec<u32>,
    prev: Vec<u32>,
    at: Vec<u16>,
}

impl Wheel {
    pub fn new(nodes: usize) -> Self {
        Self {
            now: 0,
            part: 0.0,
            head: [[NONE; SLOTS as usize]; LEVELS],
            next: vec![NONE; nodes],
            prev: vec![NONE; nodes],
            at: vec![u16::MAX; nodes],
        }
    }

    pub fn remove(&mut self, n: u32) {
        let i = n as usize;
        let at = self.at[i];
        if at == u16::MAX {
            return;
        }
        let (p, x) = (self.prev[i], self.next[i]);
        if p == NONE {
            self.head[usize::from(at) / 64][usize::from(at) % 64] = x;
        } else {
            self.next[p as usize] = x;
        }
        if x != NONE {
            self.prev[x as usize] = p;
        }
        self.at[i] = u16::MAX;
    }

    /// Sleep until about `metres` have been travelled.
    pub fn sleep(&mut self, n: u32, metres: f32) {
        self.remove(n);
        let s = ((f64::from(metres.clamp(0.0, 1.0e6)) * TICKS) as u64).max(1);
        let mut level = 0;
        while level + 1 < LEVELS && s >= 56 << (3 * level) {
            level += 1;
        }
        let s = s.min((56 << (3 * level)) - 1);
        let slot = (((self.now + s) >> (3 * level)) % SLOTS) as usize;
        let i = n as usize;
        let old = self.head[level][slot];
        self.next[i] = old;
        self.prev[i] = NONE;
        if old != NONE {
            self.prev[old as usize] = n;
        }
        self.head[level][slot] = n;
        self.at[i] = (level * 64 + slot) as u16;
    }

    /// Moves everything due after another `metres` of travel into `out`.
    pub fn advance(&mut self, metres: f64, out: &mut Due) {
        let t = metres * TICKS + self.part;
        let whole = t.floor();
        self.part = t - whole;
        let old = self.now;
        self.now += whole as u64;
        for level in 0..LEVELS {
            let (a, b) = (old >> (3 * level), self.now >> (3 * level));
            for k in 0..(b - a).min(SLOTS) {
                let slot = ((a + 1 + k) % SLOTS) as usize;
                let mut n = std::mem::replace(&mut self.head[level][slot], NONE);
                while n != NONE {
                    self.at[n as usize] = u16::MAX;
                    out.push(n);
                    n = self.next[n as usize];
                }
            }
        }
    }
}

/// A queue of nodes to look at. Each node is in it at most once, so it can't overflow.
pub struct Due {
    ring: Vec<u32>,
    inside: Vec<bool>,
    first: usize,
    len: usize,
}

impl Due {
    pub fn new(nodes: usize) -> Self {
        Self { ring: vec![0; nodes], inside: vec![false; nodes], first: 0, len: 0 }
    }
    #[inline]
    pub fn push(&mut self, n: u32) {
        if !std::mem::replace(&mut self.inside[n as usize], true) {
            let i = self.first + self.len;
            let cap = self.ring.len();
            self.ring[if i >= cap { i - cap } else { i }] = n;
            self.len += 1;
        }
    }
    #[inline]
    pub fn pop(&mut self) -> Option<u32> {
        if self.len == 0 {
            return None;
        }
        let n = self.ring[self.first];
        self.first = if self.first + 1 == self.ring.len() { 0 } else { self.first + 1 };
        self.len -= 1;
        self.inside[n as usize] = false;
        Some(n)
    }
    pub fn len(&self) -> usize {
        self.len
    }
    pub fn is_empty(&self) -> bool {
        self.len == 0
    }
}
