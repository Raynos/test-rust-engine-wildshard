//! Which loader does the work for which kinds of zone, and whom each open question went to.
//!
//! Every loader has each so-many-th kind. The others than the first may end for lack of work (`rest`), and until
//! they are there again the first one has their kinds. So a kind changes hands while questions about it are open,
//! and messages that crossed each other on the way are still coming. What has to hold then: every question gets
//! its answer, and gets it once.
//!
//! Three things see to that, and the test below plays them through in every order that messages can come in:
//! - The page asks the loader that is there again everything of its kinds that is open, and forgets nothing that the
//!   first one may still answer: the second of two answers is dropped here.
//! - That loader tells the fetcher itself that it is there, on the way on which it then asks for pieces. If the page
//!   said so, its first wishes could come before, and what came for them would go to the first loader.
//! - The fetcher tells the first loader to give the kinds back on the way on which it sends pieces, so none comes
//!   there for a question that is gone.

use std::cell::Cell;
use std::collections::{HashMap, HashSet};

/// Who is there. The page has one of these, and so has the fetcher: they change at different times.
pub struct Hands {
    loaders: usize,
    /// A bit for each that has ended.
    ended: Cell<u32>,
}

impl Hands {
    pub fn new(loaders: usize) -> Hands {
        let ended = Cell::default();
        Hands { loaders, ended }
    }

    /// The loader that has this kind now.
    pub fn of(&self, kind: usize) -> usize {
        match kind % self.loaders {
            i if self.has_ended(i) => 0,
            i => i,
        }
    }

    pub fn has_ended(&self, i: usize) -> bool {
        self.ended.get() >> i & 1 == 1
    }

    pub fn ends(&self, i: usize) {
        self.ended.set(self.ended.get() | 1 << i);
    }

    pub fn is_there(&self, i: usize) {
        self.ended.set(self.ended.get() & !(1 << i));
    }

    /// A bit for each that is there.
    pub fn all(&self) -> u32 {
        ((1 << self.loaders) - 1) & !self.ended.get()
    }
}

/// A question by its turn and its ticket.
pub type Question = (u32, u32);

pub struct Asked<A> {
    /// The loader that it went to.
    pub of: usize,
    pub kind: usize,
    pub ask: A,
    /// On the loaders' `clock`.
    pub at: f64,
    /// It is counted among the stuck ones.
    pub is_stuck: bool,
}

/// What an answer is worth.
#[derive(Debug, PartialEq)]
pub enum Answer {
    /// Somebody waits for it.
    Awaited,
    /// Another loader was quicker.
    Second,
    /// It was given up, or was never asked.
    Nobodys,
}

/// The open questions.
pub struct Book<A> {
    pub open: HashMap<Question, Asked<A>>,
    /// Those that two loaders were asked.
    twice: HashSet<Question>,
}

impl<A: Clone> Book<A> {
    pub fn new(room: usize) -> Book<A> {
        Book {
            open: HashMap::with_capacity(room),
            twice: HashSet::new(),
        }
    }

    pub fn answered(&mut self, question: Question) -> Answer {
        match self.open.remove(&question) {
            Some(_) => Answer::Awaited,
            None if self.twice.remove(&question) => Answer::Second,
            None => Answer::Nobodys,
        }
    }

    /// Loader `i` has its kinds again. Returns all that it is to be asked anew.
    pub fn goes_back(&mut self, hands: &Hands, i: usize) -> Vec<A> {
        let its = |a: &&mut Asked<A>| a.of == 0 && hands.of(a.kind) == i;
        let mut all = Vec::new();
        for (question, asked) in &mut self.open {
            if let Some(a) = Some(asked).filter(its) {
                a.of = i;
                self.twice.insert(*question);
                all.push(a.ask.clone());
            }
        }
        all
    }

    /// The others have ended with nothing in their hands, and whatever the first one was asked beside them is long
    /// answered.
    pub fn others_ended(&mut self) {
        self.twice.clear();
    }

    /// Nobody waits any more for what was asked before this turn.
    pub fn forget(&mut self, turn: u32) {
        self.open.retain(|q, _| q.0 >= turn);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::{BTreeMap, VecDeque};

    const LOADERS: usize = 4;
    const KINDS: usize = 10;

    #[test]
    fn the_first_has_the_kinds_of_those_that_ended() {
        let h = Hands::new(4);
        assert_eq!((h.of(6), h.all()), (2, 0b1111));
        (1..4).for_each(|i| h.ends(i));
        assert_eq!((h.of(6), h.of(8), h.all()), (0, 0, 0b0001));
        h.is_there(2);
        assert_eq!((h.of(6), h.of(7), h.all()), (2, 0, 0b0101));
        assert!(h.has_ended(3) && !h.has_ended(2));
    }

    fn asked(of: usize, kind: usize) -> Asked<u32> {
        Asked {
            of,
            kind,
            ask: 7,
            at: 0.0,
            is_stuck: false,
        }
    }

    #[test]
    fn a_question_that_two_were_asked_is_answered_once() {
        let h = Hands::new(4);
        h.ends(1);
        let mut b = Book::new(4);
        b.open.insert((1, 1), asked(0, 5));
        b.open.insert((1, 2), asked(0, 4));
        h.is_there(1);
        assert_eq!(b.goes_back(&h, 1), [7], "the first one's own stays there");
        assert_eq!(b.open[&(1, 1)].of, 1);
        assert_eq!(b.answered((1, 1)), Answer::Awaited);
        assert_eq!(b.answered((1, 1)), Answer::Second);
        assert_eq!(b.answered((1, 1)), Answer::Nobodys);
        assert_eq!(b.goes_back(&h, 1), [0; 0]);
        b.forget(2);
        assert_eq!(b.answered((1, 2)), Answer::Nobodys);
    }

    /// A message of the test below: what it is, a kind, and a question or a loader.
    #[derive(Clone, Copy, Debug)]
    enum Says {
        Ask(usize, u32),
        /// All others have ended.
        Ended,
        /// The way to a loader that starts.
        Way(usize),
        /// Only in the wrong order: the page tells the first loader that this one is there.
        There(usize),
        /// The page to a loader that is there again.
        Known,
        /// That loader to the fetcher.
        Here,
        /// The fetcher to the first loader.
        Back(usize),
        Want(usize, u32),
        Came(usize, u32),
        Files,
        Ready,
        Answer(u32),
    }

    /// Where messages wait: from the page to a loader, from there to the page, to the fetcher and from it.
    #[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
    enum Way {
        Down(usize),
        Up(usize),
        ToFetcher(usize),
        FromFetcher(usize),
    }

    /// Four loaders, the page and the fetcher, with messages that keep their order on each way and none between two
    /// ways. The first loader and the fetcher are one worker, but they talk as the others do.
    struct Play {
        ways: BTreeMap<Way, VecDeque<Says>>,
        chance: u64,
        page: Hands,
        fetcher: Hands,
        book: Book<(usize, u32)>,
        starting: usize,
        /// By loader: the questions that wait for a piece.
        waiting: Vec<Vec<(usize, u32)>>,
        /// `Loader::others`
        others: u32,
        answers: BTreeMap<u32, u32>,
        page_says_there: bool,
    }

    impl Play {
        fn new(chance: u64, page_says_there: bool) -> Play {
            Play {
                ways: BTreeMap::new(),
                chance,
                page: Hands::new(LOADERS),
                fetcher: Hands::new(LOADERS),
                book: Book::new(8),
                starting: 0,
                waiting: vec![Vec::new(); LOADERS],
                others: 0,
                answers: BTreeMap::new(),
                page_says_there,
            }
        }

        fn chance(&mut self, of: usize) -> usize {
            self.chance ^= self.chance << 13;
            self.chance ^= self.chance >> 7;
            self.chance ^= self.chance << 17;
            (self.chance >> 8) as usize % of
        }

        fn send(&mut self, way: Way, says: Says) {
            self.ways.entry(way).or_default().push_back(says);
        }

        fn ask(&mut self, number: u32) {
            let kind = self.chance(KINDS);
            let of = self.page.of(kind);
            let ask = Asked {
                of,
                kind,
                ask: (kind, number),
                at: 0.0,
                is_stuck: false,
            };
            self.book.open.insert((0, number), ask);
            self.send(Way::Down(of), Says::Ask(kind, number));
        }

        /// `Loaders::end_others`
        fn end(&mut self) {
            for i in 1..LOADERS {
                self.page.ends(i);
                let gone = |w: &Way| {
                    [
                        Way::Down(i),
                        Way::Up(i),
                        Way::ToFetcher(i),
                        Way::FromFetcher(i),
                    ]
                    .contains(w)
                };
                self.ways.retain(|w, _| !gone(w));
                self.waiting[i].clear();
            }
            self.book.others_ended();
            self.send(Way::Down(0), Says::Ended);
        }

        fn start(&mut self) {
            for i in 1..LOADERS {
                self.starting += 1;
                self.send(Way::Down(0), Says::Way(i));
            }
        }

        /// Whether this loader may not work on a kind: it is another's.
        fn is_others(&self, i: usize, kind: usize) -> bool {
            i == 0 && self.others >> (kind % LOADERS) & 1 == 1
        }

        fn gives_back(&mut self, i: usize) {
            self.others |= 1 << i;
            self.waiting[0].retain(|w| w.0 % LOADERS != i);
        }

        /// Delivers one message, from any way that has one. False: there is none.
        fn go_on(&mut self) -> bool {
            let full: Vec<Way> = self
                .ways
                .iter()
                .filter(|w| !w.1.is_empty())
                .map(|w| *w.0)
                .collect();
            if full.is_empty() {
                return false;
            }
            let way = full[self.chance(full.len())];
            let says = self.ways.get_mut(&way).unwrap().pop_front().unwrap();
            match (way, says) {
                (Way::Down(i), Says::Ask(kind, n)) if !self.is_others(i, kind) => {
                    self.waiting[i].push((kind, n));
                    self.send(Way::ToFetcher(i), Says::Want(kind, n));
                }
                (Way::Down(0), Says::Ended) => {
                    self.others = 0;
                    (1..LOADERS).for_each(|i| self.fetcher.ends(i));
                }
                (Way::Down(0), Says::Way(i)) => self.send(Way::FromFetcher(i), Says::Files),
                (Way::Down(0), Says::There(i)) => {
                    self.gives_back(i);
                    self.fetcher.is_there(i);
                }
                (Way::Down(i), Says::Known) => self.send(Way::ToFetcher(i), Says::Here),
                (Way::ToFetcher(i), Says::Here) => {
                    self.fetcher.is_there(i);
                    self.send(Way::FromFetcher(0), Says::Back(i));
                }
                (Way::ToFetcher(_), Says::Want(kind, n)) => {
                    let to = self.fetcher.of(kind);
                    self.send(Way::FromFetcher(to), Says::Came(kind, n));
                }
                (Way::FromFetcher(0), Says::Back(i)) => self.gives_back(i),
                (Way::FromFetcher(i), Says::Files) => self.send(Way::Up(i), Says::Ready),
                (Way::FromFetcher(i), Says::Came(kind, n)) => {
                    let count = self.waiting[i].len();
                    self.waiting[i].retain(|w| *w != (kind, n));
                    if self.waiting[i].len() < count {
                        self.send(Way::Up(i), Says::Answer(n));
                    }
                }
                (Way::Up(i), Says::Ready) => {
                    // `Loaders::is_there_again`
                    self.starting -= 1;
                    self.page.is_there(i);
                    match self.page_says_there {
                        true => self.send(Way::Down(0), Says::There(i)),
                        false => self.send(Way::Down(i), Says::Known),
                    }
                    for (kind, n) in self.book.goes_back(&self.page, i) {
                        self.send(Way::Down(i), Says::Ask(kind, n));
                    }
                }
                (Way::Up(_), Says::Answer(n)) => {
                    if self.book.answered((0, n)) == Answer::Awaited {
                        *self.answers.entry(n).or_default() += 1;
                    }
                }
                _ => {}
            }
            true
        }

        /// Asks, ends and starts at any time. Returns how many questions got no answer.
        fn run(mut self) -> usize {
            let mut asked = 0;
            let mut have_ended = false;
            for _ in 0..600 {
                match self.chance(8) {
                    0 | 1 => {
                        self.ask(asked);
                        asked += 1;
                    }
                    2 if have_ended && self.starting == 0 => {
                        self.start();
                        have_ended = false;
                    }
                    // Nobody has anything in hand then, and nobody is starting: see `Rest`.
                    3 if !have_ended && self.starting == 0 && self.book.open.is_empty() => {
                        self.end();
                        have_ended = true;
                    }
                    _ => {
                        self.go_on();
                    }
                }
                // Quiet comes now and then.
                if self.chance(60) == 0 {
                    while self.go_on() {}
                }
            }
            while self.go_on() {}
            assert!(self.answers.values().all(|&n| n == 1), "one answer each");
            assert_eq!(self.answers.len() + self.book.open.len(), asked as usize);
            self.book.open.len()
        }
    }

    #[test]
    fn whatever_order_messages_come_in_every_question_is_answered_once() {
        for seed in 1..=400u64 {
            let lost = Play::new(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15), false).run();
            assert_eq!(lost, 0, "seed {seed}");
        }
    }

    /// The way it was first written. This shows that the test above would see it.
    #[test]
    fn if_the_page_told_the_fetcher_pieces_would_go_to_the_wrong_loader() {
        let play = |seed: u64| Play::new(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15), true).run();
        assert!((1..=400).map(play).sum::<usize>() > 0);
    }
}
