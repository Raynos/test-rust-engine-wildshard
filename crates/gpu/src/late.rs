//! A part of the page pool that comes only when somebody needs it.
//!
//! Most of the world fits in fewer pages than one kind of zone wants. So the pages lie in two buffers, as they do for a card
//! that binds little at once. The larger one is there from the start and has the high numbers. In place of the other stands one
//! of a single page, until a kind comes near that asks for more. Every layout and every shader knows two buffers from
//! the start, so nothing is compiled then, and no page moves. Only the groups with that buffer in them are made anew.
//!
//! Nothing here knows the browser, so all of it is tested natively.

use std::cell::{Ref, RefCell};
use std::rc::{Rc, Weak};

/// How far the late buffer is.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Late {
    /// There is none: all pages are there from the start.
    #[default]
    Never,
    /// Nobody has asked for it.
    Waits,
    /// The card has been asked for the memory, and says later whether it has it.
    Asked,
    /// So many lots of it are cleared.
    Clears(u32),
    /// The card is at the last of them.
    Settles,
    /// Bound, and its pages may be used, for the rest of the visit.
    There,
    /// The card has no room. It isn't asked again, and the world makes do with less detail.
    Refused,
}

impl Late {
    /// Somebody needs it. True only the first time: then the card is to be asked.
    pub fn ask(&mut self) -> bool {
        let first = *self == Late::Waits;
        if first {
            *self = Late::Asked;
        }
        first
    }

    /// Whether the card has room.
    pub fn answered(&mut self, room: bool) {
        if *self == Late::Asked {
            *self = if room { Late::Clears(0) } else { Late::Refused };
        }
    }

    /// The next lot to clear, of so many. After the last one it only waits for the card.
    pub fn next_lot(&mut self, of: u32) -> Option<u32> {
        let Late::Clears(lot) = *self else { return None };
        *self = if lot + 1 < of { Late::Clears(lot + 1) } else { Late::Settles };
        Some(lot)
    }

    /// Its buffer is in every group now.
    pub fn bound(&mut self) {
        assert_eq!(*self, Late::Settles, "bound before the card was done with it");
        *self = Late::There;
    }

    /// May its pages be used?
    pub fn is_open(self) -> bool {
        matches!(self, Late::Never | Late::There)
    }
}

/// All that is made of the late thing, and made again when another one takes its place: the bind groups with the pages in them.
/// Whoever wants such a group has to go through here, since nobody else gets the buffer, so none can be forgotten.
pub struct Holders<P, G>(Rc<Inner<P, G>>);

struct Inner<P, G> {
    piece: RefCell<P>,
    all: RefCell<Vec<Weak<One<P, G>>>>,
}

struct One<P, G> {
    make: Box<dyn Fn(&P) -> G>,
    now: RefCell<G>,
}

/// One of them. It is made again only while somebody has it.
pub struct Held<P, G>(Rc<One<P, G>>);

impl<P, G> Clone for Holders<P, G> {
    fn clone(&self) -> Self {
        Holders(self.0.clone())
    }
}
impl<P, G> Clone for Held<P, G> {
    fn clone(&self) -> Self {
        Held(self.0.clone())
    }
}

impl<P, G> Holders<P, G> {
    pub fn new(piece: P) -> Self {
        Holders(Rc::new(Inner { piece: RefCell::new(piece), all: RefCell::default() }))
    }

    pub fn hold(&self, make: impl Fn(&P) -> G + 'static) -> Held<P, G> {
        let now = RefCell::new(make(&self.0.piece.borrow()));
        let one = Rc::new(One { make: Box::new(make), now });
        let mut all = self.0.all.borrow_mut();
        all.retain(|o| o.strong_count() > 0);
        all.push(Rc::downgrade(&one));
        Held(one)
    }

    /// From now on this one, in every group there is and in all that come. Returns how many were made again.
    pub fn swap(&self, piece: P) -> usize {
        self.0.piece.replace(piece);
        let piece = self.0.piece.borrow();
        let alive: Vec<_> = self.0.all.borrow().iter().filter_map(Weak::upgrade).collect();
        for one in &alive {
            one.now.replace((one.make)(&piece));
        }
        alive.len()
    }
}

impl<P: Clone, G> Holders<P, G> {
    /// As `swap`, where only a part of it is another.
    pub fn change(&self, how: impl FnOnce(&mut P)) -> usize {
        let mut piece = self.0.piece.borrow().clone();
        how(&mut piece);
        self.swap(piece)
    }
}

impl<P, G> Held<P, G> {
    /// As it is now. Not to be kept beyond the picture it is for.
    pub fn now(&self) -> Ref<'_, G> {
        self.0.now.borrow()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_comes_once_and_never_twice() {
        let mut late = Late::Waits;
        assert!(!late.is_open());
        assert!(late.ask() && !late.ask());
        assert_eq!(late.next_lot(3), None, "nothing goes there before the card has said yes");
        late.answered(true);
        let mut lots = Vec::new();
        while let Some(lot) = late.next_lot(3) {
            assert!(!late.is_open() && !late.ask());
            lots.push(lot);
        }
        assert_eq!((lots, late), (vec![0, 1, 2], Late::Settles));
        assert!(!late.is_open(), "its pages are used before it is bound");
        late.bound();
        assert!(late.is_open() && !late.ask());
        late.answered(false); // too late to say no
        assert_eq!((late, late.next_lot(3)), (Late::There, None));
    }

    /// The card's answer comes late, when pictures have long been drawn on.
    #[test]
    fn without_room_all_stays_as_it_is() {
        let mut late = Late::Waits;
        assert!(late.ask());
        late.answered(false);
        assert_eq!(late, Late::Refused);
        for _ in 0..3 {
            assert!(!late.ask() && !late.is_open() && late.next_lot(3).is_none());
        }
    }

    #[test]
    fn where_nothing_comes_late_nobody_asks() {
        let mut late = Late::Never;
        assert!(late.is_open() && !late.ask() && late.next_lot(3).is_none());
    }

    #[test]
    #[should_panic(expected = "bound before")]
    fn it_is_not_bound_before_the_card_is_done() {
        let mut late = Late::Waits;
        late.ask();
        late.bound();
    }

    /// Crowds and bodies are made over many pictures. One that began before the change and ends after it has the new piece too.
    #[test]
    fn every_group_is_made_again() {
        let holders = Holders::new(1);
        let other = holders.clone();
        let world = holders.hold(|p| format!("world of {p}"));
        let same = world.clone();
        let hero = other.hold(|p| format!("hero of {p}"));
        drop(holders.hold(|_| panic_after_first()));
        assert_eq!((world.now().as_str(), hero.now().as_str()), ("world of 1", "hero of 1"));
        assert_eq!(holders.swap(2), 2, "one that nobody has any more isn't made");
        let crowd = other.hold(|p| format!("crowd of {p}"));
        for (held, who) in [(&world, "world"), (&same, "world"), (&hero, "hero"), (&crowd, "crowd")] {
            assert_eq!(*held.now(), format!("{who} of 2"));
        }
    }

    /// Pages and tiles come each at their own time, and neither may bring back an old one of the other.
    #[test]
    fn what_comes_later_leaves_the_rest_as_it_is() {
        let holders = Holders::new(("one page", "few tiles"));
        let trunks = holders.hold(|p| format!("{} and {}", p.0, p.1));
        assert_eq!(holders.change(|p| p.1 = "all tiles"), 1);
        assert_eq!(*trunks.now(), "one page and all tiles");
        assert_eq!(holders.change(|p| p.0 = "all pages"), 1);
        assert_eq!(*trunks.now(), "all pages and all tiles");
    }

    fn panic_after_first() -> String {
        thread_local!(static MADE: std::cell::Cell<bool> = const { std::cell::Cell::new(false) });
        assert!(!MADE.replace(true), "made again for nobody");
        String::new()
    }
}
