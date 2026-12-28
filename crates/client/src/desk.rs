//! Which questions a loader works on at once, where it can't read the disk itself.
//!
//! Then the pieces of the zones' files come to it as bytes, and lie in its memory until the answers are made.
//! In Safari's engine only the first loader can read the disk, so there this is so for all others.
//!
//! An answer may take more than one piece, and it is made when its turn comes, not when the last piece does. If
//! newer pieces pushed out what an open question needs, it would have to ask for it again, and push out what
//! others need. With the new form of the zones that went on without end, and coming back on a phone the picture
//! never got sharp (2026-12-23). So what an open question needs stays here, and there are only as many questions
//! open as the memory has room for. The others wait, the most urgent first.

use std::collections::{HashMap, VecDeque};

/// A zone and a piece of its file.
pub type Id = (u32, u32);
/// The turn and the ticket of a question.
pub type Key = [u32; 2];

/// Pieces in memory, up to a number of bytes.
#[derive(Default)]
pub struct Memory {
    pieces: HashMap<Id, Vec<u8>>,
    /// The oldest first.
    order: VecDeque<Id>,
    bytes: usize,
    /// How many open questions need a piece, whether it is here or not, and its bytes.
    needed: HashMap<Id, (u32, usize)>,
}

impl Memory {
    pub fn get(&self, id: Id) -> Option<&[u8]> {
        self.pieces.get(&id).map(|p| &p[..])
    }

    pub fn put(&mut self, id: Id, bytes: Vec<u8>) {
        self.remove(id);
        self.bytes += bytes.len();
        self.pieces.insert(id, bytes);
        self.order.push_back(id);
    }

    pub fn remove(&mut self, id: Id) {
        if let Some(old) = self.pieces.remove(&id) {
            self.bytes -= old.len();
            self.order.retain(|o| *o != id);
        }
    }

    /// Takes out the oldest that no open question needs until there is no more than `room`, and returns them.
    /// The newest stays.
    pub fn trim(&mut self, room: usize) -> Vec<Id> {
        let newest = self.order.back().copied();
        let mut gone = Vec::new();
        if self.bytes <= room {
            return gone;
        }
        self.order.retain(|id| {
            let stays = self.bytes <= room || self.needed.contains_key(id) || Some(*id) == newest;
            if !stays {
                self.bytes -= self.pieces.remove(id).map_or(0, |p| p.len());
                gone.push(*id);
            }
            stays
        });
        gone
    }

    /// Bytes that `pieces` add to what open questions need.
    fn adds(&self, pieces: &[(Id, usize)]) -> usize {
        let new = pieces
            .iter()
            .filter(|(id, _)| !self.needed.contains_key(id));
        new.map(|(_, len)| len).sum()
    }

    fn need(&mut self, pieces: &[(Id, usize)]) {
        for &(id, len) in pieces {
            self.needed.entry(id).or_insert((0, len)).0 += 1;
        }
    }

    fn let_go(&mut self, pieces: &[(Id, usize)]) {
        for (id, _) in pieces {
            if let Some(n) = self.needed.get_mut(id) {
                n.0 -= 1;
                if n.0 == 0 {
                    self.needed.remove(id);
                }
            }
        }
    }
}

/// One question. The least `rank` is the most urgent.
struct Question<Q> {
    key: Key,
    rank: f64,
    pieces: Vec<(Id, usize)>,
    ask: Q,
}

/// The questions, and the pieces for those that are open.
pub struct Desk<Q> {
    pub memory: Memory,
    /// Bytes that open questions may need. One question is always taken on, however much it needs.
    room: usize,
    open: HashMap<Key, Question<Q>>,
    used: usize,
    later: Vec<Question<Q>>,
}

impl<Q: Clone> Desk<Q> {
    pub fn new(room: usize) -> Desk<Q> {
        Desk {
            memory: Memory::default(),
            room,
            open: HashMap::new(),
            used: 0,
            later: Vec::new(),
        }
    }

    /// A question that needs these pieces, each once. False: it has to wait until `take_next` gives it back. One that
    /// is open already may be heard again.
    pub fn take_on(&mut self, key: Key, rank: f64, pieces: Vec<(Id, usize)>, ask: Q) -> bool {
        if self.open.contains_key(&key) {
            return true;
        }
        let q = Question {
            key,
            rank,
            pieces,
            ask,
        };
        let is_first = self.later.iter().all(|l| q.rank < l.rank);
        if is_first && self.fits(&q) {
            self.begin(q);
            return true;
        }
        self.later.push(q);
        false
    }

    fn fits(&self, q: &Question<Q>) -> bool {
        self.open.is_empty() || self.used + self.memory.adds(&q.pieces) <= self.room
    }

    fn begin(&mut self, q: Question<Q>) {
        self.used += self.memory.adds(&q.pieces);
        self.memory.need(&q.pieces);
        self.open.insert(q.key, q);
    }

    /// It has to wait until others have gone.
    pub fn is_later(&self, key: Key) -> bool {
        self.later.iter().any(|q| q.key == key)
    }

    /// The most urgent question that waits, if there is room for it now. It is open from then on.
    pub fn take_next(&mut self) -> Option<Q> {
        let ranks = self.later.iter().enumerate();
        let (first, _) = ranks.min_by(|a, b| a.1.rank.total_cmp(&b.1.rank))?;
        if !self.fits(&self.later[first]) {
            return None;
        }
        let q = self.later.swap_remove(first);
        let ask = q.ask.clone();
        self.begin(q);
        Some(ask)
    }

    /// Room for something more urgent than what is open: puts back the least urgent question that `waits` for
    /// its pieces, if one that waits here comes before it. Returns it.
    pub fn give_way(&mut self, waits: impl Fn(&Key) -> bool) -> Option<Key> {
        let first = self.later.iter().map(|q| q.rank).min_by(f64::total_cmp)?;
        let open = self.open.values().filter(|q| waits(&q.key));
        let last = open.max_by(|a, b| a.rank.total_cmp(&b.rank))?;
        let key = (first < last.rank).then_some(last.key)?;
        let q = self.end(key)?;
        self.later.push(q);
        Some(key)
    }

    fn end(&mut self, key: Key) -> Option<Question<Q>> {
        let q = self.open.remove(&key)?;
        self.memory.let_go(&q.pieces);
        self.used -= self.memory.adds(&q.pieces);
        Some(q)
    }

    /// Nobody wants to know any more what still waits for its turn here.
    pub fn forget(&mut self, key: Key) {
        self.later.retain(|q| q.key != key);
    }

    /// The question has its answer, or needs its pieces no more. True: another one may fit now.
    pub fn let_go(&mut self, key: Key) -> bool {
        self.end(key).is_some() && !self.later.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LEN: usize = 500;

    /// A loader without a disk of its own, and what it does step by step: pieces that it asked for come all at
    /// once, and after each such batch it makes a few answers. A question needs two or three packs that it shares
    /// with its neighbours, as the pages of a zone in the new form do. Returns how many answers were made, how
    /// many bytes were in memory at the most, and how often a piece came. `cured`: open questions keep theirs.
    fn run(questions: u32, room: usize, cured: bool) -> (usize, usize, usize) {
        let needs = |i: u32| {
            let far = i.wrapping_mul(7919) % (questions / 4 + 1);
            let mut all = vec![(0, i / 4), (0, i / 4 + 1), (1, far)];
            all.dedup();
            all
        };
        let open = if cured { room * 3 / 4 } else { usize::MAX };
        let mut desk: Desk<u32> = Desk::new(open);
        let (mut waiting, mut ready) = (Vec::new(), VecDeque::new());
        let (mut made, mut most, mut came) = (vec![false; questions as usize], 0, 0);
        let mut asked: Vec<Id> = Vec::new();
        let hear = |i: u32,
                    desk: &mut Desk<u32>,
                    waiting: &mut Vec<u32>,
                    ready: &mut VecDeque<u32>,
                    asked: &mut Vec<Id>| {
            let pieces = needs(i);
            if cured {
                let sizes = pieces.iter().map(|&id| (id, LEN)).collect();
                if !desk.take_on([0, i], (i * 31 % 97) as f64, sizes, i) {
                    return;
                }
            }
            let missing = pieces.iter().filter(|id| desk.memory.get(**id).is_none());
            let missing: Vec<Id> = missing.copied().collect();
            match missing.is_empty() {
                true => ready.push_back(i),
                false => {
                    asked.extend(missing);
                    waiting.push(i);
                }
            }
        };
        for i in 0..questions {
            hear(i, &mut desk, &mut waiting, &mut ready, &mut asked);
        }
        for _ in 0..questions * 4 {
            for id in std::mem::take(&mut asked) {
                if desk.memory.get(id).is_none() {
                    came += 1;
                    desk.memory.put(id, vec![0; LEN]);
                    desk.memory.trim(room);
                    most = most.max(desk.memory.bytes);
                }
            }
            for i in std::mem::take(&mut waiting) {
                hear(i, &mut desk, &mut waiting, &mut ready, &mut asked);
            }
            for _ in 0..8 {
                let Some(i) = ready.pop_front() else { break };
                if needs(i).iter().all(|id| desk.memory.get(*id).is_some()) {
                    made[i as usize] = true;
                    desk.let_go([0, i]);
                } else {
                    hear(i, &mut desk, &mut waiting, &mut ready, &mut asked);
                }
            }
            while let Some(i) = desk.take_next() {
                hear(i, &mut desk, &mut waiting, &mut ready, &mut asked);
            }
        }
        (made.iter().filter(|m| **m).count(), most, came)
    }

    #[test]
    fn every_question_is_answered_in_a_small_memory() {
        let room = 20 * LEN;
        let (made, most, came) = run(480, room, true);
        assert_eq!(made, 480);
        assert!(most <= room + LEN, "{most} bytes");
        assert!(came < 3 * 480, "{came} pieces came");
        // Without it, most are never answered, however long one waits.
        let (made, _, came) = run(480, room, false);
        assert!(made < 480 / 2, "{made} answers, {came} pieces came");
    }

    #[test]
    fn the_most_urgent_goes_first_and_others_give_way() {
        let mut desk: Desk<char> = Desk::new(100);
        let piece = |i| vec![((0, i), 60)];
        assert!(desk.take_on([0, 1], 5.0, piece(1), 'a'));
        assert!(desk.take_on([0, 2], 6.0, piece(1), 'b'), "the same piece");
        assert!(!desk.take_on([0, 3], 7.0, piece(2), 'c'));
        assert!(!desk.take_on([0, 4], -9.0, piece(3), 'd'));
        assert_eq!(desk.take_next(), None);
        // Only those give way that wait for pieces, and only for something more urgent.
        assert_eq!(desk.give_way(|k| k[1] == 1), Some([0, 1]));
        assert_eq!(desk.take_next(), None, "b still has the piece");
        assert_eq!(desk.give_way(|_| true), Some([0, 2]));
        assert_eq!(desk.take_next(), Some('d'));
        assert_eq!(desk.give_way(|_| true), None);
        assert!(desk.let_go([0, 4]));
        assert_eq!([desk.take_next(), desk.take_next()], [Some('a'), Some('b')]);
        assert!(!desk.let_go([0, 9]), "nobody knows that one");
        // One that needs more than there is goes alone.
        assert!(desk.let_go([0, 1]) && desk.let_go([0, 2]));
        assert_eq!(desk.take_next(), Some('c'));
        assert!(!desk.let_go([0, 3]));
        assert!(desk.take_on([0, 5], 1.0, vec![((0, 9), 500)], 'e'));
        assert_eq!((desk.used, desk.open.len()), (500, 1));
    }

    #[test]
    fn what_is_needed_stays() {
        let mut m = Memory::default();
        m.need(&[((0, 1), 10)]);
        for i in 1..5 {
            m.put((0, i), vec![i as u8; 10]);
        }
        assert_eq!(m.trim(20), [(0, 2), (0, 3)]);
        assert_eq!((m.get((0, 1)).map(|p| p[0]), m.bytes), (Some(1), 20));
        m.let_go(&[((0, 1), 10)]);
        assert_eq!(m.trim(10), [(0, 1)]);
        m.put((0, 4), vec![0; 3]);
        assert_eq!((m.bytes, m.order.len()), (3, 1));
    }
}
