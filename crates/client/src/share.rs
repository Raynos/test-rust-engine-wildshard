//! How much of the graphics card the page takes: one of six sizes, chosen from what the browser
//! says about the machine, and one lower whenever the card turns out to have too little.
//!
//! A card can refuse a single command although there is room for the pools, because the command
//! needs memory of its own: for every corner in view and for every sample of the picture. So a
//! smaller size is smaller in all of that.

use gpu::rows::{Card, PoolSizes, Setup};

/// The most pixels a canvas gets with each, beside the pools: four samples and their depth take
/// 48 bytes for each pixel. How much detail they get is up to `PoolSizes::rows`.
const PIXELS: [f64; 6] = [f64::INFINITY, 3.0e6, 1.5e6, 1.0e6, 1.0e6, 1.0e6];

/// The largest first. The names are for the address, `?pools=`, and for the numbers on screen.
/// Whoever changes what a size holds does it in `PoolSizes`, and nowhere else.
const SIZES: [(&str, PoolSizes); 6] = [
    ("large", PoolSizes::LAPTOP),
    ("middle", PoolSizes::MIDDLE),
    ("small", PoolSizes::SMALL),
    ("phone", PoolSizes::PHONE),
    ("iphone", PoolSizes::IPHONE),
    ("tiny", PoolSizes::TINY),
];
/// What a card begins with that isn't Apple's.
const MIDDLE: usize = 1;
/// What a machine with little memory begins with, and what a phone does.
const SMALL: usize = 2;
const PHONE: usize = 3;
/// The same, if Apple made it, or if nobody knows.
const IPHONE: usize = 4;
const SMALLEST: usize = 5;

/// Goes up by one with every release that needs clearly less memory, or that cures losses of the card.
/// What a page remembers from before that no longer counts, so every machine gets one fresh try.
const EDITION: u32 = 3;

fn counts(edition: &str) -> bool {
    edition.parse() == Ok(EDITION)
}

/// What a card may be unable to bear beside the amount of memory, in the order it is given up.
/// Each loss takes away one more, so the report of a page that runs in the end says which it was.
/// Smooth edges aren't here, because they go with the small sizes.
const SUSPECTS: [&str; 4] = ["transient targets", "warm draws", "own shaders", "hiding"];

/// What a smaller size, or anything else given up, has been charged with. A visit that ended by itself while it loaded may
/// have been a browser that was closed by force, so it counts less than a card that was lost for sure.
const ENDED: u32 = 1;
const LOST: u32 = 2;
/// So many visits in a row must end by themselves while they load before one begins smaller. One alone may have been somebody who
/// closed the browser, which not every phone tells us.
const MANY_ENDS: u32 = 2;
/// With so many strikes, so many good visits must follow before a page tries again what it gave up last. A good visit had
/// all in and then a minute without a loss. Nothing is given up for ever: a machine may have had one bad day.
const WAITS: [u32; 5] = [0, 1, 3, 10, 30];

/// What the page can know of a machine before it takes anything.
#[derive(Clone, Copy, Debug, Default)]
pub struct Machine {
    /// The gigabytes the browser owns up to. It rounds them and stops at a number of its own.
    pub memory: Option<f64>,
    /// A phone's browser ends a page that takes too much, and may say nothing of its memory.
    pub phone: bool,
    /// None if nothing is known of it yet.
    pub card: Option<Card>,
}

/// All that a page takes of the graphics card.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Taken {
    pub share: Share,
    /// The card times its passes.
    pub clock: bool,
    /// A loss has been answered with another try at the same size, and no minute of peace has
    /// followed yet.
    again: bool,
    /// One sample for each pixel. With four, large's graphics process held 600 MB more while
    /// loading, and rough edges are a far smaller loss than a smaller size.
    plain: bool,
    /// How many of `SUSPECTS` are given up.
    without: usize,
    /// See `WAITS`. The good visits since the last strike, or since the last try to get something back.
    strikes: u32,
    good: u32,
    /// If this visit goes well, it takes a strike away: it tries what was given up, or has everything already.
    clears: bool,
    /// Something was given up, and no good visit has followed yet. What else is given up now belongs to the same strike.
    down: bool,
    /// All that was given up went because visits ended, never because a card was lost. Then one finished picture is proof enough.
    ended: bool,
    /// The visit before tried to get something back, and hasn't said that it went well.
    tried: bool,
    /// The size was picked by hand, and stays.
    picked: bool,
    /// A card went away in some visit. A minute of peace doesn't wipe it out, or a card that breaks because of what `has_room_for_passes`
    /// allows would break once in every visit. Only a new `EDITION` forgets it.
    lost: bool,
}

const AGAIN: &str = "again";
const PLAIN: &str = "plain";
const DOWN: &str = "down";
const BY_ENDS: &str = "ended";
const TRIED: &str = "tried";
const CARD_LOST: &str = "lost";

impl Taken {
    /// `known`: what an earlier visit remembered.
    pub fn new(share: Share, clock: bool, known: Option<&str>) -> Taken {
        let mut parts = known.unwrap_or("").split(' ').skip(1);
        let same = parts.next().is_some_and(counts);
        let rest: Vec<_> = parts.filter(|_| same).collect();
        let without = rest.iter().find_map(|n| n.parse().ok());
        let number = |mark: char| rest.iter().find_map(|n| n.strip_prefix(mark)?.parse().ok()).unwrap_or(0);
        let (strikes, down) = (number('s').min(WAITS.len() as u32 - 1), rest.contains(&DOWN));
        Taken {
            share,
            clock,
            again: rest.contains(&AGAIN),
            plain: rest.contains(&PLAIN),
            without: without.unwrap_or(0).min(SUSPECTS.len()),
            strikes,
            good: number('g'),
            clears: false,
            down,
            // Pages up to 53.3 didn't write it. But a lost card is two strikes, so a single one came from a visit that ended.
            ended: rest.contains(&BY_ENDS) || down && strikes == ENDED,
            tried: rest.contains(&TRIED),
            picked: known.is_some_and(|k| !k.contains(' ') && Share::named(k).is_some()),
            lost: rest.contains(&CARD_LOST),
        }
    }

    /// Whether a visit takes the plainer files. They are asked for before the card is there, but all that the card may change of what `begin`
    /// chooses is large into middle, and a phone's size.
    pub fn takes_plainer(memory: Option<f64>, phone: bool, known: Option<&str>, died: Option<&str>, ends: u32) -> bool {
        Taken::begin(Machine { memory, phone, card: None }, false, known, died, ends).0.has_few()
    }

    /// Whether a visit with packed shapes has room for a large city in full, that is on every computer.
    pub fn holds_a_city_packed(memory: Option<f64>, phone: bool, known: Option<&str>, died: Option<&str>, ends: u32) -> bool {
        Taken::begin(Machine { memory, phone, card: None }, false, known, died, ends).0.share.holds_a_city_packed()
    }

    /// Too few pages for a large city in full.
    fn has_few(self) -> bool {
        self.share.is_small() || !self.may_grow()
    }

    /// Whether the pages that come late may be asked for: with the middle size not right after a loss, since they may have been why.
    pub fn may_grow(self) -> bool {
        self.share.size != MIDDLE || !self.again || self.clears
    }

    /// This size without its late pages, because the card has no room for them or was lost over them. A large city has holes then,
    /// so the next visit begins one smaller, and in the end with the plainer files. None: nothing is remembered.
    pub fn too_short(self) -> Option<Taken> {
        (!self.share.is_small()).then(|| self.smaller()).flatten()
    }

    /// What a visit begins with, and what the next one must know from now on, if that is new: a visit may end without a word.
    /// The arguments are those of `Share::fitting`. `ends`: so many visits in a row have ended before their picture was there, with
    /// the last one, and nobody left those as far as the page could tell.
    pub fn begin(machine: Machine, clock: bool, known: Option<&str>, died: Option<&str>, ends: u32) -> (Taken, Option<String>) {
        let most = Share::fitting(machine, None, None);
        let died = died.filter(|d| Share::named(d).is_some());
        let before = Taken::new(Share::fitting(machine, known, None), clock, known);
        if died.is_some() && (ends >= MANY_ENDS || before.tried) {
            let taken = Taken { share: Share::fitting(machine, known, died), ..before }.struck(ENDED);
            return (taken, Some(taken.to_remember()));
        }
        let mut taken = Taken { tried: false, ..before };
        // The same once more, and nothing larger.
        if died.is_some() {
            return (taken, None);
        }
        if taken.picked {
            return (taken, None);
        }
        let Some(more) = taken.more(most) else {
            taken.clears = taken.strikes > 0;
            taken.ended &= taken.clears;
            return (taken, None);
        };
        if taken.strikes == 0 && taken.ended {
            // One step is back, and the next one follows at once.
            (taken.strikes, taken.good) = (ENDED, WAITS[ENDED as usize]);
        } else if taken.strikes == 0 {
            // From before pages counted. Then only a lost card took anything away for good.
            taken.strikes = LOST;
        }
        if taken.good < WAITS[taken.strikes as usize] {
            return (taken, None);
        }
        // However this try ends, the next visit doesn't try the same at once. Only if it goes well, it says so itself. But whoever
        // only left it early gets the same try again, where no card was ever lost.
        let good = if taken.waits_for_a_picture() { taken.good } else { 0 };
        let rests = Taken { good, down: false, tried: true, ..taken }.to_remember();
        // A loss leads straight back, without another try at the same.
        (Taken { again: true, clears: true, down: false, good: 0, strikes: taken.strikes, ended: taken.ended, ..more }, Some(rests))
    }

    /// With what was given up last. None if `most` is all this machine ever gets, and it has that.
    fn more(self, most: Share) -> Option<Taken> {
        if self.without > 0 {
            return Some(Taken { without: self.without - 1, ..self });
        }
        if self.share.size > most.size {
            let share = Share { size: self.share.size - 1 };
            return Some(Taken { share, ..self });
        }
        (self.plain && most.samples() > 1).then_some(Taken { plain: false, ..self })
    }

    /// Going down several steps with no good visit between them counts once, also if the page loads itself again for each.
    fn struck(self, by: u32) -> Taken {
        let strikes = if self.down { self.strikes.max(by) } else { self.strikes + by };
        let ended = by == ENDED && (self.strikes == 0 || self.ended);
        Taken { strikes: strikes.min(WAITS.len() as u32 - 1), good: 0, clears: false, down: true, ended, tried: false, picked: false, ..self }
    }

    /// The card said at once that the size is too large for it.
    pub fn smaller(self) -> Option<Taken> {
        self.share.less().map(|share| Taken { share, ..self.struck(LOST) })
    }

    /// What to try after a loss: first without the clock, which costs nobody anything, or once more
    /// the same, then without smooth edges, then the smaller sizes, then without one suspect more
    /// each time. None if nothing is left to give up.
    pub fn less(self) -> Option<Taken> {
        self.gives_up().map(|taken| Taken { lost: true, ..taken })
    }

    fn gives_up(self) -> Option<Taken> {
        if self.clock {
            let (clock, again) = (false, true);
            return Some(Taken {
                clock,
                again,
                clears: false,
                ..self
            });
        }
        if !self.again {
            return Some(Taken {
                again: true,
                clears: false,
                ..self
            });
        }
        if !self.plain && self.share.samples() > 1 {
            return Some(Taken {
                plain: true,
                ..self.struck(LOST)
            });
        }
        if let Some(share) = self.share.less() {
            return Some(Taken { share, ..self.struck(LOST) });
        }
        (self.without < SUSPECTS.len()).then_some(Taken {
            without: self.without + 1,
            ..self.struck(LOST)
        })
    }

    fn waits_for_a_picture(self) -> bool {
        self.ended && self.strikes <= ENDED
    }

    /// All is in for the first time. Where only visits that ended took something away, and for the first time, that is proof
    /// enough: the next visit gets it back. What to remember then.
    pub fn pictured(self) -> Option<Taken> {
        (self.waits_for_a_picture() && self.strikes > 0).then(|| self.proven())
    }

    /// The card has had its minute of peace, so the next loss counts as the first.
    pub fn proven(self) -> Taken {
        let strikes = self.strikes - u32::from(self.clears && self.strikes > 0);
        let good = if self.clears || strikes == 0 { 0 } else { self.good + 1 };
        Taken { again: false, clears: false, down: false, strikes, good, ..self }
    }

    pub fn setup(self, samples: u32) -> Setup {
        Setup {
            air: false,
            samples: samples.min(if self.plain { 1 } else { self.share.samples() }),
            clock: self.clock,
            transient: self.without < 1,
            warm_draws: self.without < 2,
            sky_smaller: 1,
            between: false,
            passes: false,
            once: 0,
            floors: false,
            road: false,
            parts: false,
            lacks: Default::default(),
            reads: false,
            fresh: 0,
            slept: false,
            again: false,
            refused: 0,
            makers: 0,
            sunless: false,
            low: false,
            two_mips: false,
            tight: false,
            thin: 0,
            signs: false,
            late: false,
            refuses: false,
        }
    }

    /// `Setup::passes` keeps 235 MB more at 2938 x 1670. Only cards with the large pools have shown that they bear it, which no
    /// phone has. Low graphics take one sample, and `Setup::two_passes` says no to those. A card that was ever lost does without.
    pub fn has_room_for_passes(self) -> bool {
        self.share.name() == "large" && self.hiding() && !self.plain && !self.again && !self.lost
    }

    pub fn own_shaders(self) -> bool {
        self.without < 3
    }

    pub fn hiding(self) -> bool {
        self.without < 4
    }

    /// What the page keeps for the next visit.
    pub fn to_remember(self) -> String {
        let without = match self.without {
            0 => String::new(),
            n => format!(" {n}"),
        };
        let again = if self.again { " again" } else { "" };
        let plain = if self.plain { " plain" } else { "" };
        if self.picked {
            return self.share.name().into();
        }
        let count = |mark, n: u32| if n > 0 { format!(" {mark}{n}") } else { String::new() };
        let (strikes, good) = (count('s', self.strikes), count('g', self.good));
        let down = if self.down { " down" } else { "" };
        let ended = if self.ended { " ended" } else { "" };
        let tried = if self.tried { " tried" } else { "" };
        let lost = if self.lost { " lost" } else { "" };
        format!("{} {EDITION}{without}{again}{plain}{strikes}{good}{down}{ended}{tried}{lost}", self.share.name())
    }

    /// For the loading screen and for the details that a player can copy.
    pub fn says(self) -> String {
        let clock = if self.clock { ", passes timed" } else { "" };
        let without = match self.without {
            0 => String::new(),
            n => format!(", without {}", SUSPECTS[..n].join(", ")),
        };
        let plain = if self.plain { ", one sample" } else { "" };
        let tries = if self.clears && self.again { ", tried again" } else { "" };
        format!("pools {}{plain}{clock}{without}{tries}", self.share.name())
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Share {
    size: usize,
}

impl Share {
    pub fn named(name: &str) -> Option<Share> {
        // The old name of the large one.
        let name = if name == "laptop" { "large" } else { name };
        let size = SIZES.iter().position(|(n, _)| *n == name)?;
        Some(Share { size })
    }

    /// The same for a program that somebody starts by hand: a name that no page has is an error, with the names there are.
    pub fn asked(name: &str) -> Result<Share, String> {
        let names = || SIZES.map(|(n, _)| n).join(", ");
        Share::named(name).ok_or_else(|| format!("no pools are called {name:?}, only {}", names()))
    }

    /// Memory only ever speaks for a smaller size, since browsers stop counting early. The smaller ones have
    /// far less detail, so everybody else with an Apple chip starts with the large one, and only a loss leads
    /// away from it. With any other card that memory is the computer's, and nothing tells how much the card has.
    /// `known`: the size that earlier visits ended up with, or ran well with.
    /// `died`: the size with which the last visit ended before its picture was there.
    pub fn fitting(machine: Machine, known: Option<&str>, died: Option<&str>) -> Share {
        let by_memory = match machine.memory {
            _ if machine.phone && machine.card.is_some_and(|c| !c.apple) => PHONE,
            _ if machine.phone => IPHONE,
            Some(gb) if gb < 8.0 => SMALL,
            // An older browser says 8 for all that have more, too.
            Some(8.0) => 1,
            _ if machine.card.is_some_and(|c| !c.apple) => 1,
            _ => 0,
        };
        // What was picked by hand may be more than the machine would get by itself.
        let picked = known.is_some_and(|k| !k.contains(' '));
        let known = known.and_then(Share::remembered).map(|s| s.size);
        let known = known.map_or(by_memory, |s| if picked { s } else { s.max(by_memory) });
        let after = died.and_then(Share::named).map_or(0, |s| s.size + 1);
        Share {
            size: known.max(after).min(SMALLEST),
        }
    }

    /// A name without a number was picked by hand, and counts in every release.
    fn remembered(text: &str) -> Option<Share> {
        let mut parts = text.split(' ');
        let share = Share::named(parts.next()?)?;
        parts.next().is_none_or(counts).then_some(share)
    }

    pub fn is_below(self, other: Share) -> bool {
        self.size > other.size
    }

    /// Too few pages for a large city in full, whatever comes late.
    pub fn is_small(self) -> bool {
        self.size >= SMALL
    }

    /// The largest city needs 27,387 plain pages. Packed, 24,000 hold as much as 38,400 of those. A phone's sizes don't.
    pub fn holds_a_city_packed(self) -> bool {
        self.sizes().pages >= PoolSizes::SMALL.pages
    }

    pub fn sizes(self) -> PoolSizes {
        SIZES[self.size].1
    }

    pub fn pixels(self) -> f64 {
        PIXELS[self.size]
    }

    /// Samples for each pixel, at most.
    pub fn samples(self) -> u32 {
        if self.size >= SMALL { 1 } else { 4 }
    }

    /// Frames the card may be behind, at most.
    pub fn ahead(self) -> u64 {
        [4, 2, 1, 1, 1, 1][self.size]
    }

    pub fn name(self) -> &'static str {
        SIZES[self.size].0
    }

    /// The next smaller one, if there is one.
    pub fn less(self) -> Option<Share> {
        (self.size < SMALLEST).then_some(Share {
            size: self.size + 1,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn computer(memory: Option<f64>) -> Machine {
        Machine { memory, ..Machine::default() }
    }

    /// The files are asked for before the card is known, and a plainer one goes with a small size only.
    #[test]
    fn whether_a_size_is_small_is_known_without_the_card() {
        let sizes = SIZES.map(|(n, _)| n);
        let written = sizes.iter().flat_map(|n| ["", " down", " s1 g1", " s1 g0 tried", " 1 s2 g3"].map(|rest| format!("{n} {EDITION}{rest}")));
        let known: Vec<Option<String>> = [None].into_iter().chain(sizes.map(|n| Some(n.into()))).chain(written.map(Some)).collect();
        for memory in [None, Some(2.0), Some(4.0), Some(8.0), Some(32.0)] {
            for (known, died) in known.iter().flat_map(|k| [None, Some("large"), Some("middle"), Some("small")].map(|d| (k.as_deref(), d))) {
                for (ends, apple) in [(0, true), (0, false), (2, true), (2, false)] {
                    let machine = Machine { card: Some(Card { apple }), ..computer(memory) };
                    let begun = Taken::begin(machine, false, known, died, ends).0;
                    assert_eq!(Taken::takes_plainer(memory, false, known, died, ends), begun.has_few(), "{memory:?} {known:?} {died:?} {ends} {apple}");
                }
            }
        }
        assert_eq!([Some(4.0), Some(8.0), None].map(|gb| Taken::takes_plainer(gb, false, None, None, 0)), [true, false, false]);
    }

    #[test]
    fn packed_every_computer_has_a_large_city_in_full_and_no_phone() {
        let holds = |gb, phone, known| Taken::holds_a_city_packed(gb, phone, known, None, 0);
        assert_eq!([Some(2.0), Some(4.0), Some(8.0), None].map(|gb| holds(gb, false, None)), [true; 4]);
        assert_eq!([Some(4.0), None].map(|gb| holds(gb, true, None)), [false; 2]);
        assert_eq!(["small", "phone", "iphone", "tiny"].map(|name| Share::named(name).unwrap().holds_a_city_packed()), [true, false, false, false]);
        assert!(!holds(Some(4.0), false, Some("iphone")), "a computer that was lost with more");
    }

    /// Once lost, the card isn't asked for the late pages again, and never a large city in full with the few that are left.
    #[test]
    fn a_middle_size_that_stays_short_takes_the_plainer_files_next_time() {
        let pc = Machine { card: Some(Card { apple: false }), ..computer(None) };
        let begin = |known: &str| Taken::begin(pc, false, Some(known), None, 0).0;
        let plainer = |known: &str| Taken::takes_plainer(None, false, Some(known), None, 0);
        let first = Taken::begin(pc, false, None, None, 0).0;
        assert!(first.may_grow() && !first.has_few());
        let lost = first.less().unwrap();
        assert_eq!((lost.share.name(), lost.may_grow()), ("middle", false));
        // The visit ends before the minute of peace is over.
        let known = lost.to_remember();
        // (nothing knows yet that this card gets the middle, but a remembered size is never made larger)
        assert!(plainer(&known) && !begin(&known).may_grow());
        // After it everything is as before, unless the late pages themselves were refused, or there when the card was lost.
        assert!(lost.proven().may_grow() && !plainer(&lost.proven().to_remember()));
        let next = first.too_short().unwrap();
        assert_eq!(next.share.name(), "small");
        let mut known = next.to_remember();
        for _ in 0..WAITS[LOST as usize] {
            assert!(plainer(&known) && begin(&known).share.is_small());
            known = begin(&known).proven().to_remember();
        }
        // Then it tries them once more.
        assert!(begin(&known).may_grow() && !plainer(&known));
        // A large one keeps what it had, and nothing is below the small one for this.
        let large = Taken::begin(computer(None), false, None, None, 0).0;
        assert!(large.less().unwrap().may_grow());
        assert_eq!((large.too_short().unwrap().share.name(), next.too_short()), ("middle", None));
    }

    #[test]
    fn a_card_that_isnt_apples_starts_in_the_middle() {
        let with = |gb: Option<f64>, apple| Machine { card: Some(Card { apple }), ..computer(gb) };
        let name = |gb, apple| Share::fitting(with(gb, apple), None, None).name();
        for gb in [None, Some(16.0), Some(32.0)] {
            assert_eq!((name(gb, true), name(gb, false)), ("large", "middle"));
        }
        assert_eq!((name(Some(8.0), false), name(Some(4.0), false)), ("middle", "small"));
        // Too little memory still leads one down, and good visits back to the middle, never past it.
        let pc = with(Some(32.0), false);
        let (taken, _) = Taken::begin(pc, false, None, None, 0);
        assert_eq!(taken.smaller().unwrap().share.name(), "small");
        let mut known = Some(taken.smaller().unwrap().proven().to_remember());
        let mut names = vec![];
        for _ in 0..40 {
            let (taken, news) = Taken::begin(pc, false, known.as_deref(), None, 0);
            names.push(taken.share.name());
            known = Some(taken.proven().to_remember()).or(news);
        }
        assert_eq!((names[0], names[39]), ("small", "middle"));
        assert!(!names.contains(&"large"));
        let kept = format!("large {EDITION}");
        assert_eq!(Share::fitting(pc, Some(&kept), None).name(), "middle", "a page from before knew no cards");
        // Picked by hand it's anybody's.
        assert_eq!(Share::fitting(pc, Some("large"), None).name(), "large");
    }

    #[test]
    fn memory_only_speaks_for_less() {
        let name = |gb| Share::fitting(computer(gb), None, None).name();
        assert_eq!(name(Some(32.0)), "large");
        assert_eq!(name(Some(16.0)), "large");
        assert_eq!(name(None), "large");
        assert_eq!(Share::fitting(Machine { phone: true, ..computer(None) }, None, None).name(), "iphone");
        assert_eq!(name(Some(8.0)), "middle");
        assert_eq!(name(Some(4.0)), "small");
        assert_eq!(name(Some(0.5)), "small");
    }

    #[test]
    fn a_visit_that_died_starts_smaller() {
        let name = |gb, died| Share::fitting(computer(gb), None, Some(died)).name();
        assert_eq!(name(Some(32.0), "large"), "middle");
        assert_eq!(name(Some(32.0), "middle"), "small");
        assert_eq!(name(Some(8.0), "large"), "middle");
        assert_eq!(name(Some(8.0), "middle"), "small");
        assert_eq!(name(Some(32.0), "small"), "phone");
        assert_eq!(name(Some(32.0), "phone"), "iphone");
        assert_eq!(name(Some(32.0), "iphone"), "tiny");
        assert_eq!(name(Some(32.0), "tiny"), "tiny");
        assert_eq!(name(Some(32.0), "nonsense"), "large");
    }

    #[test]
    fn goes_by_what_earlier_visits_found_out() {
        let name = |known, died| Share::fitting(computer(Some(32.0)), Some(known), died).name();
        assert_eq!(name("large", None), "large");
        assert_eq!(name("small", None), "small");
        assert_eq!(name("large", Some("large")), "middle");
        // What was found out with an earlier edition says nothing about this one.
        let small = Taken::new(Share::named("small").unwrap(), false, None);
        let small = small.to_remember();
        assert_eq!(name(&small, None), "small");
        assert_eq!(name("small 0", None), "large");
    }

    #[test]
    fn a_new_edition_gives_one_fresh_try() {
        let open = |known: &str| {
            let share = Share::fitting(computer(Some(32.0)), Some(known), None);
            Taken::new(share, false, Some(known))
        };
        let fresh = Taken::new(Share::named("large").unwrap(), false, None);
        for old in ["middle 2", "middle 2 again", "small 2 4 again plain"] {
            assert_eq!(open(old), fresh, "{old}");
        }
        let now = |rest: &str| open(&format!("middle {EDITION}{rest}"));
        assert_eq!(now("").says(), "pools middle");
        assert_eq!(now(" again plain").says(), "pools middle, one sample");
        // Picked by hand.
        assert_eq!(open("middle").says(), "pools middle");

        // If the fresh try fails too, it goes down as before, and the next visit begins where this one ended.
        let mut taken = open("middle 2 again");
        let mut all = vec![];
        for _ in 0..4 {
            taken = taken.less().unwrap();
            assert_eq!(open(&taken.to_remember()), taken);
            all.push(taken.says());
        }
        assert_eq!(all[..2], ["pools large", "pools large, one sample"]);
        assert_eq!(all[2], "pools middle, one sample");
        assert_eq!(all[3], "pools small, one sample");
    }

    /// How a visit ends.
    #[derive(Clone, Copy, PartialEq)]
    enum End {
        /// All in, and a minute without a loss.
        Well,
        /// Left before that, and the page heard it, or was hidden first.
        Early,
        /// Left as soon as all was in.
        Seen,
        /// The browser is gone while it loads, or the power is.
        Killed,
        /// The browser is gone after that. Nobody hears of it.
        KilledLater,
        /// The card is lost, over and over, until the page takes so little that it holds, and then it ends well.
        Bears(usize, bool),
    }
    use End::*;

    /// What a page remembers, over many visits.
    struct Visitor {
        machine: Machine,
        known: Option<String>,
        died: Option<String>,
        ends: u32,
    }

    impl Visitor {
        fn new(gb: f64) -> Visitor {
            Visitor { machine: computer(Some(gb)), known: None, died: None, ends: 0 }
        }

        fn iphone() -> Visitor {
            Visitor { machine: Machine { phone: true, ..computer(None) }, ..Visitor::new(0.0) }
        }

        /// What the next visit begins with.
        fn next(&self) -> Taken {
            let ends = self.ends + u32::from(self.died.is_some());
            Taken::begin(self.machine, false, self.known.as_deref(), self.died.as_deref(), ends).0
        }

        /// As `page.rs` and `draw.rs` do it. Returns what the visit began with.
        fn visit(&mut self, end: End) -> String {
            self.ends += u32::from(self.died.is_some());
            let (mut taken, news) = Taken::begin(self.machine, false, self.known.as_deref(), self.died.take().as_deref(), self.ends);
            let began = format!("{}{}", taken.share.name(), if taken.plain { " plain" } else { "" });
            self.known = news.or(self.known.take());
            if !matches!(end, Early | Killed) {
                self.ends = 0;
                if let (Well | Seen | KilledLater, Some(seen)) = (end, taken.pictured()) {
                    taken = seen;
                    self.known = Some(seen.to_remember());
                }
            }
            match end {
                Early | Seen | KilledLater => {}
                Killed => self.died = Some(taken.share.name().into()),
                Well => self.known = Some(taken.proven().to_remember()),
                Bears(size, plain) => {
                    while taken.share.size < size || (plain && !taken.plain) {
                        taken = taken.less().unwrap();
                        self.known = Some(taken.to_remember());
                    }
                    self.known = Some(taken.proven().to_remember());
                }
            }
            began
        }

        /// How many visits it takes until one begins with `with`, if all before it go well.
        fn visits_until(&mut self, with: &str) -> usize {
            (0..100).find(|_| self.visit(Well) == with).unwrap()
        }
    }

    #[test]
    fn a_browser_that_was_killed_costs_one_visit() {
        let mut m = Visitor::new(32.0);
        assert_eq!(m.visit(Well), "large");
        assert_eq!(m.visit(Killed), "large");
        assert_eq!(m.visit(Killed), "large", "one alone says nothing");
        assert_eq!(m.visit(Well), "middle");
        assert_eq!(m.visit(Well), "large");
        assert_eq!(m.visit(Well), "large");
        // All is forgotten.
        assert_eq!(m.known.as_deref(), Some(&*format!("large {EDITION}")));
        assert_eq!(m.visit(Well), "large");
    }

    #[test]
    fn a_lost_card_waits_longer_than_a_killed_browser_and_longer_each_time() {
        let waits = |end: End| {
            let mut m = Visitor::new(32.0);
            [(); 4].map(|()| {
                m.visit(end);
                m.visits_until("large plain")
            })
        };
        // In the first visit it still had smooth edges.
        let lost = waits(Bears(1, true));
        // The visit in which it was lost ended well, and is the first of three.
        assert_eq!(lost[..2], [2, 9], "{lost:?}");
        assert!(lost[2..].iter().all(|n| *n >= 9), "{lost:?}");
        let mut m = Visitor::new(32.0);
        let killed = [(); 4].map(|()| {
            [Killed; 2].into_iter().for_each(|end| drop(m.visit(end)));
            m.visits_until("large")
        });
        assert_eq!(killed[0], 1);
        assert!(killed[0] < lost[0], "{killed:?} {lost:?}");
    }

    /// A machine that can't hold the large size, whatever way it fails there.
    #[test]
    fn never_the_same_crash_twice_in_a_row() {
        for (end, name) in [(Killed, "killed"), (KilledLater, "killed later"), (Bears(1, true), "lost")] {
            let mut m = Visitor::new(32.0);
            // One loss for sure, so that something was given up.
            m.visit(Bears(1, true));
            let mut tries = vec![];
            for n in 0..200 {
                let large = m.next().share.size == 0;
                m.visit(if large { end } else { Well });
                if large {
                    tries.push(n);
                }
            }
            assert!(tries.len() > 1, "{name}: it does try again");
            assert!(tries.windows(2).all(|w| w[1] - w[0] > 1), "{name}: {tries:?}");
            let last = tries[tries.len() - 1] - tries[tries.len() - 2];
            assert!(end == KilledLater || last >= 30, "{name}: seldom in the end, {tries:?}");
        }
    }

    /// While it opens there is no picture to carry on from, so each loss loads the page again.
    #[test]
    fn going_down_counts_once_over_several_reloads_too() {
        let mut known: Option<String> = None;
        for _ in 0..3 {
            let (taken, _) = Taken::begin(computer(Some(32.0)), false, known.as_deref(), None, 0);
            known = Some(taken.less().unwrap().to_remember());
        }
        assert_eq!(known.as_deref(), Some(&*format!("middle {EDITION} again plain s2 down lost")));
        let mut m = Visitor { known, ..Visitor::new(32.0) };
        assert_eq!(m.visits_until("large plain"), 3);
        assert_eq!(m.visits_until("large"), 1);
    }

    #[test]
    fn a_visit_that_is_left_early_neither_helps_nor_harms() {
        let mut m = Visitor::new(32.0);
        [Killed; 2].into_iter().for_each(|end| drop(m.visit(end)));
        for _ in 0..5 {
            assert_eq!(m.visit(Early), "middle");
        }
        m.visit(Well);
        // No proof, but no fault either.
        assert_eq!(m.visit(Early), "large");
        assert_eq!(m.visit(Well), "large");
        // After a lost card it needs good visits again.
        let mut m = Visitor::new(32.0);
        [Bears(1, true), Well, Well].into_iter().for_each(|end| drop(m.visit(end)));
        assert_eq!(m.visit(Early), "large plain");
        assert_eq!(m.visit(Well), "middle plain");
    }

    /// Whoever closes the browser while it loads gets the same game the next time.
    #[test]
    fn who_closes_the_page_while_it_loads_loses_nothing() {
        let mut m = Visitor::iphone();
        for end in [Early, Early, Early, Killed, Early, Seen, Killed, Well, Killed, Seen] {
            assert_eq!(m.visit(end), "iphone");
        }
    }

    #[test]
    fn two_ends_in_a_row_take_one_size_and_one_picture_brings_it_back() {
        let mut m = Visitor::iphone();
        assert_eq!([Killed, Killed, Seen, Seen, Seen].map(|end| m.visit(end)), ["iphone", "iphone", "tiny", "iphone", "iphone"]);
        // Leaving in between neither counts nor makes up for anything.
        assert_eq!([Killed, Early, Killed, Early, Seen, Seen].map(|end| m.visit(end)), ["iphone", "iphone", "iphone", "tiny", "tiny", "iphone"]);
        let mut m = Visitor::new(32.0);
        assert_eq!([Killed, Killed, Killed, Seen, Seen, Seen].map(|end| m.visit(end)), ["large", "large", "middle", "small", "middle", "large"]);
        // Picked by hand it holds just as long.
        let mut m = Visitor { known: Some("phone".into()), ..Visitor::iphone() };
        assert_eq!([Killed, Seen, Killed, Killed, Seen].map(|end| m.visit(end)), ["phone", "phone", "phone", "phone", "iphone"]);
    }

    #[test]
    fn who_was_made_smaller_by_an_older_page_gets_back_after_one_picture() {
        let mut m = Visitor { known: Some(format!("tiny {EDITION} s1 down")), ..Visitor::iphone() };
        assert_eq!([Seen, Seen, Seen].map(|end| m.visit(end)), ["tiny", "iphone", "iphone"]);
        // A lost card still waits.
        let mut m = Visitor { known: Some(format!("tiny {EDITION} s2 down")), ..Visitor::iphone() };
        assert_eq!([Seen, Seen, Seen].map(|end| m.visit(end)), ["tiny"; 3]);
    }

    /// A machine that bears only some size ends up there, and seldom tries a larger one in the end.
    #[test]
    fn a_crash_loop_ends_in_a_size_that_runs() {
        for (mut m, bears) in [(Visitor::iphone(), "tiny"), (Visitor::new(32.0), "tiny"), (Visitor::new(32.0), "small")] {
            let bears = Share::named(bears).unwrap().size;
            let mut bad = vec![];
            for _ in 0..300 {
                let ends = m.next().share.size < bears;
                m.visit(if ends { Killed } else { Well });
                bad.push(ends);
            }
            let first = bad.iter().position(|bad| !bad).unwrap();
            assert!(first <= 6, "it runs in visit {first}");
            assert!(bad[first..].windows(2).all(|w| !(w[0] && w[1])), "never twice in a row again");
            assert!(bad[200..].iter().filter(|bad| **bad).count() <= 4, "seldom in the end");
        }
    }

    #[test]
    fn a_page_from_before_gets_back_too() {
        for old in ["middle", "small"].map(|n| format!("{n} {EDITION}")).into_iter().chain([format!("large {EDITION} plain"), format!("small {EDITION} 2 plain")]) {
            let mut m = Visitor { known: Some(old.clone()), ..Visitor::new(32.0) };
            let visits = m.visits_until("large");
            assert!((3..=20).contains(&visits), "{old}: {visits}");
            m.visit(Well);
            assert_eq!(m.visit(Well), "large", "{old}");
        }
    }

    #[test]
    fn nobody_gets_more_than_the_machine_owns_up_to() {
        for (gb, name) in [(8.0, "middle"), (4.0, "small")] {
            let mut m = Visitor::new(gb);
            for end in [Well, Killed, Well, Well, Killed, Killed, Well, Well, Well, Well, Well, Well] {
                let began = m.visit(end);
                assert!(Share::named(&began).unwrap().size >= Share::named(name).unwrap().size, "{gb}: {began}");
            }
            m.visits_until(name);
        }
        let phone = |known: &str| Taken::begin(Machine { phone: true, ..computer(None) }, false, Some(known), None, 0).0.share.name();
        // Also one that got by with more before phones had a size of their own.
        for known in ["small", "phone", "iphone"] {
            assert_eq!(phone(&format!("{known} {EDITION} s1 g30")), "iphone");
        }
        assert_eq!(phone(&format!("tiny {EDITION} s2 g0")), "tiny");
    }

    #[test]
    fn what_was_picked_by_hand_stays() {
        let mut m = Visitor { known: Some("middle".into()), ..Visitor::new(32.0) };
        for _ in 0..50 {
            assert_eq!(m.visit(Well), "middle");
        }
        assert_eq!(m.known.as_deref(), Some("middle"));
    }

    #[test]
    fn gives_up_one_thing_after_the_other() {
        let mut taken = Taken::new(Share::named("middle").unwrap(), true, None);
        let mut all = vec![taken.says()];
        while let Some(less) = taken.less() {
            taken = less;
            all.push(taken.says());
        }
        assert_eq!(all[0], "pools middle, passes timed");
        assert_eq!(all[1..3], ["pools middle", "pools middle, one sample"]);
        assert_eq!(all[3..7], ["small", "phone", "iphone", "tiny"].map(|n| format!("pools {n}, one sample")));
        assert_eq!(all[7], "pools tiny, one sample, without transient targets");
        let last =
            "pools tiny, one sample, without transient targets, warm draws, own shaders, hiding";
        assert_eq!((all.len(), all[10].as_str()), (11, last));
        assert!(!taken.setup(4).transient && !taken.own_shaders() && !taken.hiding());
        assert_eq!(taken.setup(4).samples, 1);

        // The next visit goes on from there, but not a new release.
        let known = taken.to_remember();
        assert_eq!(Share::remembered(&known), Some(taken.share));
        assert_eq!(Taken::new(taken.share, false, Some(&known)), taken);
        let old = known.replace(&format!(" {EDITION} "), " 1 ");
        assert_eq!(Taken::new(taken.share, false, Some(&old)).without, 0);
        let odd = [" x", " "].map(|rest| format!("tiny {EDITION}{rest}"));
        for odd in ["tiny", "", &odd[0], &odd[1]] {
            assert_eq!(Taken::new(taken.share, false, Some(odd)).without, 0);
        }
        // One loss a day costs nothing that one sees. Only what keeps more memory stays off, in the next visits too.
        let one = Taken::new(Share::named("large").unwrap(), false, None);
        assert_eq!(one.less().unwrap().says(), one.says());
        let after = one.less().unwrap().proven();
        assert_eq!(Taken { lost: false, ..after }, one);
        let mut next = Some(after.to_remember());
        for _ in 0..20 {
            let taken = Taken::new(one.share, false, next.as_deref()).proven();
            assert!(!taken.has_room_for_passes());
            next = Some(taken.to_remember());
        }
        let other = next.unwrap().replace(&format!(" {EDITION}"), " 1");
        assert!(Taken::new(one.share, false, Some(&other)).has_room_for_passes(), "another edition begins anew");
        let two = one.less().and_then(Taken::less).unwrap();
        assert_eq!(two.says(), "pools large, one sample");
        assert_eq!((two.setup(4).samples, one.setup(4).samples), (1, 4));
        assert_eq!(two.less().unwrap().says(), "pools middle, one sample");
        assert!(one.proven().has_room_for_passes() && !one.less().unwrap().has_room_for_passes() && !two.has_room_for_passes());
        for name in ["middle", "small", "phone", "iphone", "tiny"] {
            assert!(!Taken::new(Share::named(name).unwrap(), false, None).has_room_for_passes(), "{name}");
        }
    }

    #[test]
    fn goes_down_to_the_smallest_one_and_no_further() {
        let large = Share::named("laptop").unwrap();
        let small = large.less().and_then(Share::less).unwrap();
        assert_eq!((small.samples(), small.ahead()), (1, 1));
        let last = small.less().and_then(Share::less).and_then(Share::less).unwrap();
        assert_eq!((small.name(), last.name(), last.less()), ("small", "tiny", None));
        assert_eq!((last.samples(), last.ahead()), (1, 1));
        assert_eq!(Share::named("huge"), None);
    }

    #[test]
    fn each_takes_less_than_the_one_before() {
        let mb = |i: usize| SIZES[i].1.bytes() >> 20;
        assert!((1..SIZES.len()).all(|i| mb(i) < mb(i - 1)));
        // A program knows them all by the names of the page, and says so when it doesn't know one.
        assert!(SIZES.iter().all(|(n, sizes)| Share::asked(n).unwrap().sizes() == *sizes));
        assert_eq!(Share::asked("laptop").unwrap().sizes(), PoolSizes::LAPTOP);
        assert_eq!(Share::asked("big").err().unwrap(), r#"no pools are called "big", only large, middle, small, phone, iphone, tiny"#);
        println!("{:?}", [0, 1, 2, 3, 4, 5].map(mb));
    }

    /// The streamer loads what the card then chooses, so both have to know the same rule.
    #[test]
    fn card_and_streamer_keep_the_same_copies_whole() {
        let steps = gpu::wgsl::cut_steps(&gpu::rows::PoolSizes::LAPTOP);
        let choose = &steps.iter().find(|(name, _)| *name == "choose").unwrap().1;
        for (name, value) in [
            ("WHOLE_WITHIN", stream::WHOLE_WITHIN),
            ("NEAR_POWER", stream::NEAR_POWER),
        ] {
            let line = format!("const {name} = {value:?};");
            assert!(choose.contains(&line), "{line}");
        }
    }
}
