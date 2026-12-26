//! Answers of the loaders, from the moment they come until their last page is on the card, and seats that wait
//! for their tables. Not all of it has to be taken in the picture it came in: see `budget`.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::rc::Rc;

pub struct Answer<T> {
    /// Goes up with every lost card.
    pub turn: u32,
    pub ticket: u32,
    /// Empty if the file was damaged there.
    pub made: Option<T>,
}

pub type Inbox<T> = Rc<RefCell<VecDeque<Answer<T>>>>;

pub fn inbox<T>(most: usize) -> Inbox<T> {
    Rc::new(RefCell::new(VecDeque::with_capacity(most)))
}

/// Whether ticket `a` was given out after `b`. Their numbers go round.
fn newer(a: u32, b: u32) -> bool {
    a != b && a.wrapping_sub(b) < 1 << 31
}

/// What came, and of that what the streamer knows of and hasn't copied yet.
pub struct Came<T> {
    pub inbox: Inbox<T>,
    /// By ticket, going round.
    held: Vec<Option<(u32, T)>>,
}

impl<T> Came<T> {
    pub fn new(tickets: usize) -> Came<T> {
        Came {
            inbox: inbox(tickets),
            held: std::iter::repeat_with(|| None).take(tickets).collect(),
        }
    }
    fn place(&self, ticket: u32) -> usize {
        ticket as usize % self.held.len()
    }

    /// The next one of this turn, in the order they came.
    pub fn next(&self, turn: u32) -> Option<(u32, Option<T>)> {
        loop {
            let a = self.inbox.borrow_mut().pop_front()?;
            // The workers overtake each other, so this may be for a ticket that was given up while
            // the answer to the next one with its place is here already.
            let held = &self.held[self.place(a.ticket)];
            let is_late = held.as_ref().is_some_and(|h| newer(h.0, a.ticket));
            if a.turn == turn && !is_late {
                return Some((a.ticket, a.made));
            }
        }
    }
    /// Keeps it until it is let go.
    pub fn hold(&mut self, ticket: u32, made: T) {
        let place = self.place(ticket);
        self.held[place] = Some((ticket, made));
    }
    pub fn get(&self, ticket: u32) -> Option<&T> {
        let held = self.held[self.place(ticket)].as_ref();
        held.filter(|h| h.0 == ticket).map(|h| &h.1)
    }
    /// All of it is on the card.
    pub fn done(&mut self, ticket: u32) {
        let place = self.place(ticket);
        // The place may have gone to a newer ticket already.
        if self.held[place].as_ref().is_some_and(|h| h.0 == ticket) {
            self.held[place] = None;
        }
    }
    /// Nobody wants it any more, whether it has been taken or not.
    pub fn let_go(&mut self, ticket: u32) {
        self.done(ticket);
        self.inbox.borrow_mut().retain(|a| a.ticket != ticket);
    }
    /// The card is another one.
    pub fn forget(&mut self) {
        self.held.fill_with(|| None);
        self.inbox.borrow_mut().clear();
    }
}

/// Things to do one after the other, some of which are called off before their turn.
pub struct Later<T>(VecDeque<T>);

impl<T: PartialEq> Later<T> {
    pub fn new(most: usize) -> Later<T> {
        Later(VecDeque::with_capacity(most))
    }
    pub fn add(&mut self, all: impl IntoIterator<Item = T>) {
        self.0.extend(all);
    }
    /// Whether it was still waiting. If not, it has been begun and has to be undone.
    pub fn call_off(&mut self, it: &T) -> bool {
        let at = self.0.iter().position(|l| l == it);
        at.is_some_and(|i| self.0.remove(i).is_some())
    }
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}
impl<T> Iterator for Later<T> {
    type Item = T;
    fn next(&mut self) -> Option<T> {
        self.0.pop_front()
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::sync::mpsc::channel;

    use super::*;
    use crate::budget::{ANSWERS, Budget};

    fn put<T>(came: &Came<T>, turn: u32, ticket: u32, made: T) {
        let made = Some(made);
        came.inbox
            .borrow_mut()
            .push_back(Answer { turn, ticket, made });
    }

    /// Four loaders answer all at once. One picture takes a few, and none is lost or taken twice.
    #[test]
    fn answers_are_taken_in_the_order_they_came_over_many_pictures() {
        let (to, from) = channel();
        for loader in 0..4 {
            let to = to.clone();
            std::thread::spawn(move || (0..50).for_each(|n| to.send(loader + 4 * n).unwrap()));
        }
        drop(to);
        let mut came = Came::new(256);
        let order: Vec<u32> = from.iter().collect();
        order.iter().for_each(|&t| put(&came, 1, t, t * 10));
        let (budget, clock) = (Budget::new(1.5), std::cell::Cell::new(0.0));
        let (mut taken, mut pictures) = (Vec::new(), 0);
        while taken.len() < 200 {
            budget.begin();
            budget.starts(clock.get());
            let mut done = 0;
            while budget.goes_on(done, ANSWERS, || clock.get()) {
                let Some((ticket, made)) = came.next(1) else {
                    break;
                };
                came.hold(ticket, made.unwrap());
                clock.set(clock.get() + 0.05);
                taken.push(ticket);
                done += 1;
            }
            assert!(done <= 13, "{done} in one picture");
            budget.stops(clock.get());
            pictures += 1;
        }
        assert_eq!(taken, order);
        assert!(pictures >= 16);
        assert!((0..200).all(|t| came.get(t) == Some(&(t * 10))));
    }

    #[test]
    fn what_is_given_up_on_its_way_goes_at_once() {
        let mut came = Came::new(8);
        let made = Arc::new(());
        (0..4).for_each(|t| put(&came, 1, t, made.clone()));
        for _ in 0..2 {
            let (ticket, made) = came.next(1).unwrap();
            came.hold(ticket, made.unwrap());
        }
        assert_eq!(Arc::strong_count(&made), 5);
        came.let_go(0); // the streamer knows of it
        came.let_go(3); // it hasn't been taken
        assert_eq!(Arc::strong_count(&made), 3);
        assert_eq!(came.next(1).map(|a| a.0), Some(2));
        assert!(came.next(1).is_none());
        // Ticket 9 has the place of 1 now, and the answer to 1 comes late.
        came.hold(9, made.clone());
        put(&came, 1, 1, made.clone());
        assert!(came.next(1).is_none());
        came.let_go(1);
        assert!(came.get(9).is_some() && came.get(1).is_none());
        // The numbers go round.
        came.hold(7, made.clone());
        came.hold(u32::MAX, made.clone());
        put(&came, 1, 7, made.clone());
        assert_eq!(came.next(1).map(|a| a.0), Some(7));
    }

    #[test]
    fn nothing_of_a_lost_card_is_taken_for_the_next_one() {
        let mut came = Came::new(8);
        let made = Arc::new(());
        (0..4).for_each(|t| put(&came, 1, t, made.clone()));
        let (ticket, first) = came.next(1).unwrap();
        came.hold(ticket, first.unwrap());
        came.forget();
        assert_eq!(Arc::strong_count(&made), 1);
        assert!(came.get(ticket).is_none());
        // A loader was still at work on an old question. The new card has the same ticket out.
        put(&came, 1, 2, made.clone());
        put(&came, 2, 2, made.clone());
        assert_eq!(came.next(2).map(|a| a.0), Some(2));
        assert!(came.next(2).is_none());
        assert_eq!(Arc::strong_count(&made), 1);
    }

    #[test]
    fn a_zone_let_go_before_its_turn_is_never_begun() {
        let mut later = Later::new(4);
        later.add(["a", "b", "c"]);
        assert_eq!(later.next(), Some("a"));
        assert!(later.call_off(&"b"));
        assert!(!later.call_off(&"a"), "that one has been begun");
        later.add(["b"]); // it is wanted again
        assert_eq!([later.next(), later.next()], [Some("c"), Some("b")]);
        assert!(later.next().is_none() && later.is_empty());
    }
}
