//! Which shapes of a phone's people are on the card. There are a few seats of two kinds, and never more: those who are nearest
//! have them, whichever way the player looks, so nobody loses theirs by a turn of the head. Everybody's farthest shape is
//! always there, so whoever has no seat is coarser and never missing.
//!
//! A seat changes hands only after nobody was drawn with it in the last picture. Whoever has to leave theirs goes over into the
//! coarser shape first, as anybody does who walks away.

use format::life::lite::{FINE, Lite, MIDDLE};

/// Whoever has a seat counts as so much nearer: two at the same distance don't take it from each other again and again.
const KEEPS: f32 = 0.85;

#[derive(Clone, Copy, Debug, Default)]
struct Seat {
    holds: Option<u32>,
    /// Somebody nearer needs it.
    leaves: bool,
    /// Drawn in the picture that comes.
    drawn: bool,
}
/// A shape that is wanted, and from how far away. Below 0: whoever one speaks to, or could.
#[derive(Clone, Copy, Debug)]
struct Wish {
    shape: u32,
    off: f32,
}
/// Bring this shape into that seat of its kind.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Comes {
    pub shape: u32,
    pub kind: usize,
    pub seat: usize,
}

#[derive(Clone, Debug)]
pub struct Seats {
    /// By shape: its kind.
    kinds: Vec<usize>,
    all: [Vec<Seat>; 2],
    wishes: [Vec<Wish>; 2],
    /// Those that can't be read. Nobody waits for them.
    failed: Vec<u32>,
}
impl Seats {
    pub fn new(lite: &Lite) -> Self {
        Self::of(lite.shapes.iter().map(|s| s.kind as usize).collect(), lite.head.seats.map(|s| s as usize))
    }
    pub fn of(kinds: Vec<usize>, seats: [usize; 2]) -> Self {
        let room = kinds.len();
        Self {
            kinds,
            all: seats.map(|n| vec![Seat::default(); n]),
            wishes: [0; 2].map(|_| Vec::with_capacity(room)),
            failed: Vec::new(),
        }
    }
    /// It is here, and stays.
    pub fn has(&self, shape: u32) -> bool {
        self.all[self.kinds[shape as usize]].iter().any(|s| s.holds == Some(shape) && !s.leaves)
    }
    /// Nothing better will come, so nobody needs to wait.
    pub fn is_ready(&self, shape: u32) -> bool {
        self.has(shape) || self.failed.contains(&shape)
    }
    /// A new picture: nobody is drawn and nobody wants anything.
    pub fn begin(&mut self) {
        self.all.iter_mut().flatten().for_each(|s| s.drawn = false);
        self.wishes.iter_mut().for_each(Vec::clear);
    }
    /// Somebody is drawn with that shape.
    pub fn draws(&mut self, shape: u32) {
        let own = self.all[self.kinds[shape as usize]].iter_mut();
        own.filter(|s| s.holds == Some(shape)).for_each(|s| s.drawn = true);
    }
    pub fn want(&mut self, shape: u32, off: f32) {
        let off = if self.has(shape) { off * KEEPS } else { off };
        let own = &mut self.wishes[self.kinds[shape as usize]];
        match own.iter_mut().find(|w| w.shape == shape) {
            Some(w) => w.off = w.off.min(off),
            None => own.push(Wish { shape, off }),
        }
    }
    /// What to bring now, after all are drawn: one shape a picture at the most, the middle ones first.
    pub fn next_up(&mut self) -> Option<Comes> {
        let mut out = None;
        for kind in [MIDDLE, FINE] {
            let (seats, wishes) = (&mut self.all[kind], &mut self.wishes[kind]);
            wishes.retain(|w| !self.failed.contains(&w.shape));
            wishes.sort_by(|a, b| a.off.total_cmp(&b.off));
            wishes.truncate(seats.len());
            let wanted = |s: &Seat| s.holds.is_some_and(|h| wishes.iter().any(|w| w.shape == h));
            let here: Vec<bool> = seats.iter().map(wanted).collect();
            // Whoever is wanted again stays after all.
            seats.iter_mut().zip(&here).filter(|s| *s.1).for_each(|s| s.0.leaves = false);
            let missing = wishes.iter().filter(|w| !seats.iter().any(|s| s.holds == Some(w.shape)));
            let missing: Vec<u32> = missing.map(|w| w.shape).collect();
            // An empty one first, then one that nobody is drawn with. The others are told to go.
            let mut free: Vec<usize> = (0..seats.len()).filter(|&i| !here[i]).collect();
            free.sort_by_key(|&i| (seats[i].holds.is_some(), seats[i].drawn, !seats[i].leaves));
            for (&shape, &i) in missing.iter().zip(&free) {
                if seats[i].drawn {
                    seats[i].leaves = true;
                } else if out.is_none() {
                    out = Some(Comes { shape, kind, seat: i });
                }
            }
        }
        if let Some(c) = out {
            // What was in it is overwritten.
            self.all[c.kind][c.seat] = Seat::default();
        }
        out
    }
    /// It is in its seat now, or can't be read.
    pub fn came(&mut self, c: Comes, is_there: bool) {
        if is_there {
            self.all[c.kind][c.seat].holds = Some(c.shape);
        } else {
            self.failed.push(c.shape);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn picture(s: &mut Seats, wants: &[(u32, f32)], drawn: &[u32]) -> Option<Comes> {
        s.begin();
        wants.iter().for_each(|&(shape, off)| s.want(shape, off));
        drawn.iter().for_each(|&d| s.draws(d));
        let c = s.next_up();
        if let Some(c) = c {
            s.came(c, true);
        }
        c
    }

    #[test]
    fn nobody_is_overwritten_who_is_drawn() {
        let mut s = Seats::of(vec![MIDDLE; 4], [1, 2]);
        picture(&mut s, &[(0, 3.0), (1, 5.0)], &[]);
        picture(&mut s, &[(0, 3.0), (1, 5.0)], &[0]);
        assert!(s.has(0) && s.has(1));
        // Somebody nearer comes: the farther one is told, and keeps it as long as they are drawn with it.
        for _ in 0..9 {
            assert_eq!(picture(&mut s, &[(0, 3.0), (1, 5.0), (2, 1.0)], &[0, 1]), None);
            assert!(s.has(0) && !s.has(1) && !s.has(2));
        }
        assert_eq!(picture(&mut s, &[(0, 3.0), (1, 5.0), (2, 1.0)], &[0]).map(|c| c.shape), Some(2));
        assert!(s.has(0) && !s.has(1) && s.has(2));
        // Whoever is wanted again before they went stays.
        picture(&mut s, &[(0, 3.0), (2, 1.0), (3, 0.5)], &[0, 2]);
        assert!(!s.has(0));
        picture(&mut s, &[(0, 3.0), (2, 1.0)], &[0, 2]);
        assert!(s.has(0) && s.has(2));
    }
    #[test]
    fn two_at_the_same_distance_dont_take_turns() {
        let mut s = Seats::of(vec![MIDDLE; 2], [1, 1]);
        picture(&mut s, &[(0, 5.0), (1, 5.1)], &[]);
        for i in 0..100 {
            let off = 5.0 + (i % 3) as f32 * 0.2;
            assert_eq!(picture(&mut s, &[(0, off), (1, 5.0)], &[]), None);
        }
        assert_eq!(picture(&mut s, &[(0, 5.0), (1, 4.0)], &[]).map(|c| c.shape), Some(1));
    }
    #[test]
    fn whoever_has_a_seat_keeps_it_while_nobody_needs_it() {
        let mut s = Seats::of(vec![MIDDLE, FINE], [1, 1]);
        picture(&mut s, &[(0, 5.0), (1, 5.0)], &[]);
        picture(&mut s, &[(0, 5.0), (1, 5.0)], &[]);
        picture(&mut s, &[], &[]);
        assert!(s.has(0) && s.has(1));
    }
    #[test]
    fn nobody_waits_for_what_cant_be_read() {
        let mut s = Seats::of(vec![MIDDLE; 2], [1, 1]);
        s.begin();
        s.want(0, 1.0);
        let c = s.next_up().unwrap();
        s.came(c, false);
        assert!(s.is_ready(0) && !s.has(0));
        assert_eq!(picture(&mut s, &[(0, 1.0), (1, 9.0)], &[]).map(|c| c.shape), Some(1));
    }
}
