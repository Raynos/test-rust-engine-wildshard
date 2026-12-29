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
//!
//! One that dies goes the same way, only with its hands full: the first one has its kinds, the page asks that one all
//! that is open of them, and then another one starts in its place. If it dies right after it was there again, the word
//! to give its kinds back may still be on its way to the first loader, and doesn't count any more.

use std::cell::Cell;
use std::collections::{HashMap, HashSet};

/// Which kind belongs to which loader, as long as that one is there. The first loader reckons it, and tells the others and
/// the page: all have to say the same.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Split {
    loaders: usize,
    /// By kind. Whatever isn't in here: every so-many-th kind.
    owner: Vec<u8>,
}

impl Split {
    pub fn even(loaders: usize) -> Split {
        Split::told(loaders, Vec::new())
    }

    /// As somebody else has reckoned it.
    pub fn told(loaders: usize, owner: Vec<u8>) -> Split {
        let loaders = loaders.max(1);
        Split { loaders, owner }
    }

    /// `sizes`: bytes of each kind's file. A loader's memory never shrinks, and a zone takes three times as much of it while it
    /// opens as later. Only the first loader stays for the whole visit. So of two, the second has the largest zones, until
    /// that is half of all bytes, and the memory that they took goes when it ends. With more loaders each has too small
    /// a part of the work for that.
    pub fn by_size(loaders: usize, sizes: &[u64]) -> Split {
        let all: u64 = sizes.iter().sum();
        if loaders != 2 || all == 0 {
            return Split::even(loaders);
        }
        let mut large: Vec<usize> = (0..sizes.len()).collect();
        large.sort_by_key(|&k| (std::cmp::Reverse(sizes[k]), k));
        let (mut owner, mut sum) = (vec![0; sizes.len()], 0);
        for k in large {
            if sum * 2 >= all {
                break;
            }
            owner[k] = 1;
            sum += sizes[k];
        }
        Split::told(loaders, owner)
    }

    pub fn of(&self, kind: usize) -> usize {
        match self.owner.get(kind) {
            Some(&i) => i as usize,
            None => kind % self.loaders,
        }
    }

    pub fn loaders(&self) -> usize {
        self.loaders
    }

    pub fn owner(&self) -> &[u8] {
        &self.owner
    }
}

/// Who is there. The page has one of these, and so has the fetcher: they change at different times.
pub struct Hands {
    split: Split,
    /// A bit for each that has ended.
    ended: Cell<u32>,
}

impl Hands {
    pub fn new(split: Split) -> Hands {
        let ended = Cell::default();
        Hands { split, ended }
    }

    /// The loader that has this kind now.
    pub fn of(&self, kind: usize) -> usize {
        match self.split.of(kind) {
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
        ((1 << self.split.loaders) - 1) & !self.ended.get()
    }
}

/// What a loader that starts says, before the page listens to it as to the others.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Word {
    /// It has begun, or it lives.
    Lives,
    /// Its zones are open: from now on it hears what it is asked. Only the message that says so counts as that.
    Opens,
    /// Anything else, for whoever hears the others. It may be an answer: a loader helps the others with their work before its own
    /// zones are open. Taken for the word above, that answer would be lost, and so would all questions that were then sent to
    /// a loader that doesn't hear them yet.
    Other,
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
    /// When it was asked, or its loader was last asked whether it still has it. On the same clock.
    pub sought: f64,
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

    /// Loader `i` has died, and whoever has its kinds now is to be asked all of this. An answer of the dead one, or of
    /// somebody who had a part of its work, may still be on its way.
    pub fn goes_over(&mut self, hands: &Hands, i: usize, now: f64) -> Vec<A> {
        let mut all = Vec::new();
        for (question, a) in self.open.iter_mut().filter(|(_, a)| a.of == i) {
            (a.of, a.at, a.sought, a.is_stuck) = (hands.of(a.kind), now, now, false);
            self.twice.insert(*question);
            all.push(a.ask.clone());
        }
        all
    }

    /// Loader `i` has nothing of this question. If somebody still waits for it, it is asked once more: returns whom, and what.
    /// Another loader may have made the answer, and that one is still on its way.
    pub fn again(
        &mut self,
        question: Question,
        i: usize,
        hands: &Hands,
        now: f64,
    ) -> Option<(usize, A)> {
        let a = self.open.get_mut(&question).filter(|a| a.of == i)?;
        (a.of, a.at, a.sought, a.is_stuck) = (hands.of(a.kind), now, now, false);
        self.twice.insert(question);
        Some((a.of, a.ask.clone()))
    }

    /// Questions that nobody has sought for so many seconds, by the loader they went to.
    pub fn to_seek(&mut self, now: f64, seconds: f64, loaders: usize) -> Vec<Vec<Question>> {
        let mut all = vec![Vec::new(); loaders];
        for (question, a) in self
            .open
            .iter_mut()
            .filter(|(_, a)| now - a.sought >= seconds)
        {
            a.sought = now;
            all[a.of].push(*question);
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
        let h = Hands::new(Split::even(4));
        assert_eq!((h.of(6), h.all()), (2, 0b1111));
        (1..4).for_each(|i| h.ends(i));
        assert_eq!((h.of(6), h.of(8), h.all()), (0, 0, 0b0001));
        h.is_there(2);
        assert_eq!((h.of(6), h.of(7), h.all()), (2, 0, 0b0101));
        assert!(h.has_ended(3) && !h.has_ended(2));
    }

    #[test]
    fn of_two_the_second_has_the_large_ones() {
        let s = Split::by_size(2, &[10, 90, 20, 30, 80, 25, 5]);
        assert_eq!(s.owner(), [0, 1, 0, 0, 1, 0, 0], "90 of 260 bytes aren't half, 170 are");
        assert_eq!([0, 1, 4, 6].map(|k| s.of(k)), [0, 1, 1, 0]);
        assert_eq!(Split::told(2, s.owner().to_vec()), s);
        let h = Hands::new(s);
        h.ends(1);
        assert_eq!((h.of(1), h.of(4)), (0, 0));
        // Any other number, or nobody knows how large they are: as ever.
        for s in [Split::by_size(4, &[10, 90, 20]), Split::by_size(1, &[10, 90, 20]), Split::by_size(2, &[0, 0, 0])] {
            assert_eq!([0, 1, 2, 7].map(|k| s.of(k)), [0, 1, 2, 7].map(|k| k % s.loaders()));
        }
    }

    fn asked(of: usize, kind: usize) -> Asked<u32> {
        Asked {
            of,
            kind,
            ask: 7,
            at: 0.0,
            sought: 0.0,
            is_stuck: false,
        }
    }

    #[test]
    fn a_question_that_two_were_asked_is_answered_once() {
        let h = Hands::new(Split::even(4));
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
        /// This one has died.
        Gone(usize),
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
        /// The page asks a loader whether it still has this question, and it says that it hasn't.
        Seek(u32),
        Lost(u32),
    }

    /// Ways in which it once was, or could be. Each shows that the test would see it.
    #[derive(Clone, Copy, PartialEq)]
    enum Fault {
        None,
        /// The page tells the fetcher that a loader is there again.
        PageSaysThere,
        /// The first word of a loader that starts counts as that its zones are open, though it is an answer.
        AnswerOpens,
        /// Now and then an answer is lost, and nobody seeks it.
        Loses,
        /// The same, and the page seeks it.
        LosesAndSeeks,
        /// One dies, and what it was asked is asked nobody else.
        DiesUnheard,
        /// One dies, and the first loader still gives its kinds back when it hears that late.
        GivesToTheDead,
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
        /// Questions whose pieces are there, for whoever has time.
        board: Vec<(usize, u32)>,
        /// Loaders that work, those that hear the page as well, and how the page hears those that start.
        works: [bool; LOADERS],
        hears: [bool; LOADERS],
        begins: [bool; LOADERS],
        fault: Fault,
    }

    impl Play {
        fn new(chance: u64, fault: Fault) -> Play {
            Play {
                ways: BTreeMap::new(),
                chance,
                page: Hands::new(Split::even(LOADERS)),
                fetcher: Hands::new(Split::even(LOADERS)),
                book: Book::new(8),
                starting: 0,
                waiting: vec![Vec::new(); LOADERS],
                others: 0,
                answers: BTreeMap::new(),
                board: Vec::new(),
                works: [true; LOADERS],
                hears: [true; LOADERS],
                begins: Default::default(),
                fault,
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
                sought: 0.0,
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
                (self.works[i], self.hears[i]) = (false, false);
            }
            self.board.retain(|b| b.0 == 0);
            self.book.others_ended();
            self.send(Way::Down(0), Says::Ended);
        }

        fn start(&mut self) {
            (1..LOADERS).for_each(|i| self.start_one(i));
        }

        fn start_one(&mut self, i: usize) {
            self.starting += 1;
            self.works[i] = true;
            self.begins[i] = true;
            self.send(Way::Down(0), Says::Way(i));
        }

        /// `Loaders::has_died`. The page hears of it behind all that this loader said to it, such as answers that it gave
        /// for others. Where words can be lost these are, too. What it had said to the fetcher may still be heard until
        /// that one knows. Not every one has a successor: `AGAIN`.
        fn dies(&mut self, i: usize) {
            let last = self.ways.remove(&Way::Up(i)).unwrap_or_default();
            if self.fault != Fault::LosesAndSeeks {
                last.into_iter().for_each(|says| self.hear(Way::Up(i), says));
            }
            self.page.ends(i);
            let to_it = [Way::Down(i), Way::FromFetcher(i)];
            self.ways.retain(|w, _| !to_it.contains(w));
            self.waiting[i].clear();
            (self.works[i], self.hears[i]) = (false, false);
            self.send(Way::Down(0), Says::Gone(i));
            for (kind, n) in self.book.goes_over(&self.page, i, 1.0) {
                if self.fault != Fault::DiesUnheard {
                    self.send(Way::Down(0), Says::Ask(kind, n));
                }
            }
            if self.chance(3) > 0 {
                self.start_one(i);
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

        /// `Loaders::is_there_again`
        fn is_there_again(&mut self, i: usize) {
            self.starting -= 1;
            self.begins[i] = false;
            self.page.is_there(i);
            match self.fault {
                Fault::PageSaysThere => self.send(Way::Down(0), Says::There(i)),
                _ => self.send(Way::Down(i), Says::Known),
            }
            for (kind, n) in self.book.goes_back(&self.page, i) {
                self.send(Way::Down(i), Says::Ask(kind, n));
            }
        }

        fn is_answered(&mut self, n: u32) {
            if self.book.answered((0, n)) == Answer::Awaited {
                *self.answers.entry(n).or_default() += 1;
            }
        }

        /// Any loader that works takes a job from the board, also one whose zones aren't open yet.
        fn work(&mut self) -> bool {
            if self.board.is_empty() {
                return false;
            }
            let (job, i) = (self.chance(self.board.len()), self.chance(LOADERS));
            let i = if self.works[i] { i } else { 0 };
            let (_, n) = self.board.remove(job);
            let loses = matches!(self.fault, Fault::Loses | Fault::LosesAndSeeks);
            if !(loses && self.chance(20) == 0) {
                self.send(Way::Up(i), Says::Answer(n));
            }
            true
        }

        /// `Loaders::seek`
        fn seek(&mut self) {
            for (i, all) in self.book.to_seek(1.0, 0.0, LOADERS).into_iter().enumerate() {
                all.iter()
                    .for_each(|q| self.send(Way::Down(i), Says::Seek(q.1)));
            }
        }

        /// Delivers one message, from any way that has one, or does some work. False: there is nothing.
        fn go_on(&mut self) -> bool {
            if self.chance(3) == 0 && self.work() {
                return true;
            }
            let full: Vec<Way> = self
                .ways
                .iter()
                .filter(|w| !w.1.is_empty())
                .map(|w| *w.0)
                .collect();
            if full.is_empty() {
                return self.work();
            }
            let way = full[self.chance(full.len())];
            let says = self.ways.get_mut(&way).unwrap().pop_front().unwrap();
            self.hear(way, says);
            true
        }

        /// What a message does where it comes to.
        fn hear(&mut self, way: Way, says: Says) {
            match (way, says) {
                (Way::Down(i), _) if !self.hears[i] => {} // it has no ears for that yet
                (Way::Down(i), Says::Seek(n)) => {
                    let has =
                        self.waiting[i].iter().any(|w| w.1 == n) || self.board.contains(&(i, n));
                    if !has {
                        self.send(Way::Up(i), Says::Lost(n));
                    }
                }
                (Way::Up(i), Says::Lost(n)) => {
                    if let Some((to, (kind, n))) = self.book.again((0, n), i, &self.page, 1.0) {
                        self.send(Way::Down(to), Says::Ask(kind, n));
                    }
                }
                (Way::Down(i), Says::Ask(kind, n)) if !self.is_others(i, kind) => {
                    self.waiting[i].push((kind, n));
                    self.send(Way::ToFetcher(i), Says::Want(kind, n));
                }
                (Way::Down(0), Says::Ended) => {
                    self.others = 0;
                    (1..LOADERS).for_each(|i| self.fetcher.ends(i));
                }
                (Way::Down(0), Says::Gone(i)) => {
                    self.others &= !(1 << i);
                    self.fetcher.ends(i);
                    self.ways.remove(&Way::ToFetcher(i));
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
                (Way::FromFetcher(0), Says::Back(i)) => {
                    if !self.fetcher.has_ended(i) || self.fault == Fault::GivesToTheDead {
                        self.gives_back(i);
                    }
                }
                (Way::FromFetcher(i), Says::Files) => {
                    self.hears[i] = true;
                    self.send(Way::Up(i), Says::Ready);
                }
                (Way::FromFetcher(i), Says::Came(kind, n)) => {
                    let count = self.waiting[i].len();
                    self.waiting[i].retain(|w| *w != (kind, n));
                    if self.waiting[i].len() < count {
                        self.board.push((i, n));
                    }
                }
                // `loaders::opened`
                (Way::Up(i), Says::Ready) if self.begins[i] => self.is_there_again(i),
                (Way::Up(i), Says::Answer(_))
                    if self.begins[i] && self.fault == Fault::AnswerOpens =>
                {
                    self.is_there_again(i)
                }
                (Way::Up(_), Says::Answer(n)) => self.is_answered(n),
                _ => {}
            }
        }

        /// Asks, ends and starts at any time, and with `dies` one of those that are there dies now and then. Returns how
        /// many questions got no answer.
        fn run(mut self, dies: bool) -> usize {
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
                    4 if dies && self.chance(4) == 0 => {
                        let i = 1 + self.chance(LOADERS - 1);
                        if !self.page.has_ended(i) {
                            self.dies(i);
                        }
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
            // Whatever was lost is found by now, however often.
            while self.fault == Fault::LosesAndSeeks && !self.book.open.is_empty() {
                self.seek();
                while self.go_on() {}
            }
            assert!(self.answers.values().all(|&n| n == 1), "one answer each");
            assert_eq!(self.answers.len() + self.book.open.len(), asked as usize);
            self.book.open.len()
        }
    }

    #[test]
    fn whatever_order_messages_come_in_every_question_is_answered_once() {
        for seed in 1..=400u64 {
            for fault in [Fault::None, Fault::LosesAndSeeks] {
                for dies in [false, true] {
                    let lost = Play::new(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15), fault).run(dies);
                    assert_eq!(lost, 0, "seed {seed}, one dies: {dies}");
                }
            }
        }
    }

    /// The ways it was first written. This shows that the test above would see them. The second one left holes for good on
    /// 27 December 2026: loaders that started in the middle of a jump had already helped with its work.
    #[test]
    fn the_test_above_sees_what_was_wrong_once() {
        let before = [Fault::PageSaysThere, Fault::AnswerOpens, Fault::Loses].map(|f| (f, false));
        let dying = [Fault::DiesUnheard, Fault::GivesToTheDead].map(|f| (f, true));
        for (n, (fault, dies)) in before.into_iter().chain(dying).enumerate() {
            let play = |seed: u64| Play::new(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15), fault).run(dies);
            assert!((1..=400).map(play).sum::<usize>() > 0, "way {n}");
        }
    }
}
