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
    /// Previous and next together. The last 512 links are list heads,
    /// so even the first sleeper has a predecessor. NONE means awake.
    links: Vec<[u32; 2]>,
    heads: usize,
}

impl Wheel {
    pub fn new(nodes: usize) -> Self {
        Self {
            now: 0,
            part: 0.0,
            links: vec![[NONE; 2]; nodes + LEVELS * SLOTS as usize],
            heads: nodes,
        }
    }

    #[inline]
    pub fn remove(&mut self, n: u32) {
        let i = n as usize;
        let [p, x] = self.links[i];
        if p == NONE {
            return;
        }
        self.links[p as usize][1] = x;
        if x != NONE {
            self.links[x as usize][0] = p;
        }
        self.links[i][0] = NONE;
    }

    /// Sleep until about `metres` have been travelled.
    #[inline]
    pub fn sleep(&mut self, n: u32, metres: f32) {
        self.remove(n);
        let s = ((f64::from(metres.clamp(0.0, 1.0e6)) * TICKS) as u64).max(1);
        // Each level starts at 56 times the next power of eight.
        let level = ((64 - (s / 56).leading_zeros()) as usize)
            .div_ceil(3)
            .min(LEVELS - 1);
        let s = s.min((56 << (3 * level)) - 1);
        let slot = (((self.now + s) >> (3 * level)) % SLOTS) as usize;
        let i = n as usize;
        let head = self.heads + level * SLOTS as usize + slot;
        let old = std::mem::replace(&mut self.links[head][1], n);
        self.links[i] = [head as u32, old];
        if old != NONE {
            self.links[old as usize][0] = n;
        }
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
                let head = self.heads + level * SLOTS as usize + slot;
                let mut n = std::mem::replace(&mut self.links[head][1], NONE);
                while n != NONE {
                    self.links[n as usize][0] = NONE;
                    out.push(n);
                    n = self.links[n as usize][1];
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
        Self {
            ring: vec![0; nodes],
            inside: vec![false; nodes],
            first: 0,
            len: 0,
        }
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
        self.first = if self.first + 1 == self.ring.len() {
            0
        } else {
            self.first + 1
        };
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wake_order_across_level_edges_and_relinks() {
        let mut wheel = Wheel::new(128);
        let mut due = Due::new(128);
        // Reference buckets use the old loop to choose a level, and plain
        // lists in insertion order. Check every wake, including its order.
        let mut buckets = vec![Vec::<u32>::new(); LEVELS * SLOTS as usize];
        let mut now = 0u64;
        for step in 0..160u32 {
            for j in 0..93 {
                let id = (step * 17 + j * 21) % 128;
                for list in &mut buckets {
                    list.retain(|&n| n != id);
                }
                if j % 11 == 0 {
                    wheel.remove(id);
                    continue;
                }
                let edge = 56u64 << (3 * (j % 7));
                let metres = (edge + u64::from(j / 7 % 3) - 1) as f32 / TICKS as f32;
                wheel.sleep(id, metres);
                let s = (f64::from(metres) * TICKS) as u64;
                let mut level = 0;
                while level + 1 < LEVELS && s >= 56 << (3 * level) {
                    level += 1;
                }
                let slot = ((now + s) >> (3 * level)) % SLOTS;
                buckets[level * SLOTS as usize + slot as usize].push(id);
            }
            let delta = 1u64 << (step % 26);
            wheel.advance(delta as f64 / TICKS, &mut due);
            for level in 0..LEVELS {
                let a = now >> (3 * level);
                let b = (now + delta) >> (3 * level);
                for k in a + 1..=b.min(a + SLOTS) {
                    let list = &mut buckets[level * SLOTS as usize + (k % SLOTS) as usize];
                    while let Some(id) = list.pop() {
                        assert_eq!(due.pop(), Some(id));
                    }
                }
            }
            assert!(due.is_empty());
            now += delta;
        }
    }
}
