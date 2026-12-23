//! How much of the graphics card the page takes: one of four sizes, chosen from what the browser
//! says about the machine, and one lower whenever the card turns out to have too little.
//!
//! A card can refuse a single command although there is room for the pools, because the command
//! needs memory of its own: for every corner in view and for every sample of the picture. So a
//! smaller size is smaller in all of that.

use gpu::rows::{PoolSizes, Setup};

/// The most pixels a canvas gets with each, beside the pools: four samples and their depth take
/// 48 bytes for each pixel. How much detail they get is up to `PoolSizes::rows`.
const PIXELS: [f64; 5] = [f64::INFINITY, f64::INFINITY, 3.0e6, 1.5e6, f64::INFINITY];

/// The largest first. The names are for the address, `?pools=`, and for the numbers on screen.
/// Whoever changes what a size holds does it in `PoolSizes`, and nowhere else.
const SIZES: [(&str, PoolSizes); 5] = [
    ("huge", PoolSizes::HUGE),
    ("large", PoolSizes::LAPTOP),
    ("middle", PoolSizes::MIDDLE),
    ("small", PoolSizes::SMALL),
    // For quick checks. Nobody gets it without asking.
    ("tiny", PoolSizes::TINY),
];
const HUGE: usize = 0;
const LARGE: usize = 1;
const SMALLEST: usize = 3;

/// The gigabytes the browser must own up to before a page tries the huge size. Browsers that say
/// nothing, or never more than 8, get the large one.
///
/// What `navigator.deviceMemory` says, looked up on 2026-12-23 in MDN's browser-compat-data: Chrome on
/// computers 2, 4, 8, 16 or 32 from version 147 on, and at most 8 before. Edge is listed as the same as
/// Chrome. Firefox and Safari have no such value. The W3C draft rounds to the nearest power of two, so
/// 24 GB say 16, and 32 stands for 36, 48, 128 or more.
const MUCH_MEMORY: f64 = 32.0;

/// Pools, pictures and all else on the card together stay under this with the huge size. That fits the
/// whole screen of a 16 inch MacBook Pro, 3456 x 2234. A larger screen gets the large size.
const MOST_WITH_HUGE: f64 = 2_450.0 * 1024.0 * 1024.0;

/// Goes up by one with every release that needs clearly less memory. What a page remembers from
/// before that no longer counts, so every machine gets one fresh try.
const EDITION: u32 = 2;

fn counts(edition: &str) -> bool {
    edition.parse() == Ok(EDITION)
}

/// What a card may be unable to bear beside the amount of memory, in the order it is given up.
/// Each loss takes away one more, so the report of a page that runs in the end says which it was.
/// Smooth edges aren't here, because they go with the smallest size.
const SUSPECTS: [&str; 4] = ["transient targets", "warm draws", "own shaders", "hiding"];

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
    /// This machine had some trouble once, with this size or another, so no visit tries huge again.
    not_huge: bool,
}

const AGAIN: &str = "again";
const PLAIN: &str = "plain";
const NOT_HUGE: &str = "not-huge";

impl Taken {
    /// `known`: what an earlier visit remembered. `died`: see `Share::fitting`.
    pub fn new(share: Share, clock: bool, known: Option<&str>, died: Option<&str>) -> Taken {
        let mut parts = known.unwrap_or("").split(' ').skip(1);
        let same = parts.next().is_some_and(counts);
        let rest: Vec<_> = parts.filter(|_| same).collect();
        let without = rest.iter().find_map(|n| n.parse().ok());
        Taken {
            share,
            clock,
            again: rest.contains(&AGAIN),
            plain: rest.contains(&PLAIN),
            without: without.unwrap_or(0).min(SUSPECTS.len()),
            not_huge: rest.contains(&NOT_HUGE) || died.is_some(),
        }
    }

    /// What to try after a loss: first without the clock, which costs nobody anything, or once more
    /// the same, then without smooth edges, then the smaller sizes, then without one suspect more
    /// each time. None if nothing is left to give up.
    /// The huge size is given up at once: the large one is what everybody else has.
    pub fn less(mut self) -> Option<Taken> {
        if self.share.size == HUGE {
            return self.smaller();
        }
        self.not_huge = true;
        if self.clock {
            let (clock, again) = (false, true);
            return Some(Taken {
                clock,
                again,
                ..self
            });
        }
        if !self.again {
            return Some(Taken {
                again: true,
                ..self
            });
        }
        if !self.plain && self.share.samples() > 1 {
            return Some(Taken {
                plain: true,
                ..self
            });
        }
        if let Some(smaller) = self.smaller() {
            return Some(smaller);
        }
        (self.without < SUSPECTS.len()).then_some(Taken {
            without: self.without + 1,
            ..self
        })
    }

    /// The next smaller size, with all else as it is. None at the smallest.
    pub fn smaller(self) -> Option<Taken> {
        Some(Taken {
            share: self.share.less()?,
            not_huge: true,
            ..self
        })
    }

    /// The card has had its minute of peace, so the next loss counts as the first.
    pub fn proven(self) -> Taken {
        Taken {
            again: false,
            ..self
        }
    }

    pub fn setup(self, samples: u32) -> Setup {
        Setup {
            samples: samples.min(if self.plain { 1 } else { self.share.samples() }),
            clock: self.clock,
            transient: self.without < 1,
            warm_draws: self.without < 2,
        }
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
        let not_huge = if self.not_huge { " not-huge" } else { "" };
        format!(
            "{} {EDITION}{without}{again}{plain}{not_huge}",
            self.share.name()
        )
    }

    /// For the loading screen and for the details that a player can copy.
    pub fn says(self) -> String {
        let clock = if self.clock { ", passes timed" } else { "" };
        let without = match self.without {
            0 => String::new(),
            n => format!(", without {}", SUSPECTS[..n].join(", ")),
        };
        let plain = if self.plain { ", one sample" } else { "" };
        format!("pools {}{plain}{clock}{without}", self.share.name())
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

    /// `memory`: the gigabytes the browser owns up to. It rounds them and stops at a number of its
    /// own, so they only ever speak for a smaller size. The smaller ones have far less detail, so
    /// everybody else starts with the large one, or with the huge one if there is much memory, and
    /// only a loss leads away from it.
    /// `phone`: a phone's browser ends a page that takes too much, and may say nothing of its memory.
    /// `known`: the size that earlier visits ended up with, or ran well with.
    /// `died`: the size with which the last visit ended before its picture was there.
    pub fn fitting(
        memory: Option<f64>,
        phone: bool,
        known: Option<&str>,
        died: Option<&str>,
    ) -> Share {
        let by_memory = match memory {
            _ if phone => SMALLEST,
            Some(gb) if gb < 8.0 => SMALLEST,
            // An older browser says 8 for all that have more, too.
            Some(8.0) => LARGE + 1,
            Some(gb) if gb >= MUCH_MEMORY => HUGE,
            _ => LARGE,
        };
        // That large ran well says nothing against huge. But where a card was lost with it, or somebody
        // picked it by hand, the text is longer or shorter.
        let untried = known.is_some_and(|k| k == format!("{} {EDITION}", SIZES[LARGE].0));
        let known = known.and_then(Share::remembered);
        let known = known.map_or(by_memory, |s| match s.size {
            LARGE if untried => by_memory.min(LARGE),
            size => size,
        });
        let after = died.and_then(Share::named).map_or(HUGE, |s| s.size + 1);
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

    /// The large size instead of the huge one, if all of it would be too much for a screen of so many
    /// pixels.
    pub fn on_screen(self, pixels: f64) -> Share {
        let all = self.sizes().bytes_with_picture(pixels, self.samples());
        match self.size {
            HUGE if all > MOST_WITH_HUGE => Share { size: LARGE },
            _ => self,
        }
    }

    pub fn sizes(self) -> PoolSizes {
        SIZES[self.size].1
    }

    pub fn pixels(self) -> f64 {
        match self.size {
            // For a window that moves to a larger screen later on.
            HUGE => self.sizes().most_pixels(MOST_WITH_HUGE, self.samples()),
            size => PIXELS[size],
        }
    }

    /// Samples for each pixel, at most.
    pub fn samples(self) -> u32 {
        if self.size == SMALLEST { 1 } else { 4 }
    }

    /// Frames the card may be behind, at most.
    pub fn ahead(self) -> u64 {
        [4, 4, 2, 1, 4][self.size]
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

    #[test]
    fn memory_only_speaks_for_less() {
        let name = |gb| Share::fitting(gb, false, None, None).name();
        assert_eq!(name(Some(32.0)), "huge");
        assert_eq!(name(Some(16.0)), "large");
        assert_eq!(name(None), "large");
        assert_eq!(Share::fitting(None, true, None, None).name(), "small");
        assert_eq!(name(Some(8.0)), "middle");
        assert_eq!(name(Some(4.0)), "small");
        assert_eq!(name(Some(0.5)), "small");
    }

    #[test]
    fn a_visit_that_died_starts_smaller() {
        let name = |gb, died| Share::fitting(gb, false, None, Some(died)).name();
        assert_eq!(name(Some(32.0), "large"), "middle");
        assert_eq!(name(Some(32.0), "middle"), "small");
        assert_eq!(name(Some(8.0), "large"), "middle");
        assert_eq!(name(Some(8.0), "middle"), "small");
        assert_eq!(name(Some(32.0), "small"), "small");
        assert_eq!(name(Some(32.0), "nonsense"), "huge");
        assert_eq!(name(Some(32.0), "huge"), "large");
    }

    #[test]
    fn goes_by_what_earlier_visits_found_out() {
        let name = |known, died| Share::fitting(Some(32.0), false, Some(known), died).name();
        assert_eq!(name("large", None), "large");
        assert_eq!(name("small", None), "small");
        assert_eq!(name("large", Some("large")), "middle");
        // What was found out with an earlier edition says nothing about this one.
        let small = Taken::new(Share::named("small").unwrap(), false, None, None);
        let small = small.to_remember();
        assert_eq!(name(&small, None), "small");
        assert_eq!(name("small 0", None), "huge");
    }

    #[test]
    fn gives_up_one_thing_after_the_other() {
        let mut taken = Taken::new(Share::named("middle").unwrap(), true, None, None);
        let mut all = vec![taken.says()];
        while let Some(less) = taken.less() {
            taken = less;
            all.push(taken.says());
        }
        assert_eq!(all[0], "pools middle, passes timed");
        assert_eq!(all[1..3], ["pools middle", "pools middle, one sample"]);
        assert_eq!(all[3], "pools small, one sample");
        assert_eq!(all[4], "pools small, one sample, without transient targets");
        let last =
            "pools small, one sample, without transient targets, warm draws, own shaders, hiding";
        assert_eq!((all.len(), all[7].as_str()), (8, last));
        assert!(!taken.setup(4).transient && !taken.own_shaders() && !taken.hiding());
        assert_eq!(taken.setup(4).samples, 1);

        // The next visit goes on from there, but not a new release.
        let known = taken.to_remember();
        assert_eq!(Share::remembered(&known), Some(taken.share));
        assert_eq!(Taken::new(taken.share, false, Some(&known), None), taken);
        let old = known.replace(&format!(" {EDITION} "), " 1 ");
        assert_eq!(Taken::new(taken.share, false, Some(&old), None).without, 0);
        for odd in ["small", "small 2 x", "", "small 2 "] {
            assert_eq!(Taken::new(taken.share, false, Some(odd), None).without, 0);
        }
        // One loss a day costs nothing.
        let one = Taken::new(Share::named("large").unwrap(), false, None, None);
        assert_eq!(one.less().unwrap().says(), one.says());
        assert_eq!(one.less().unwrap().proven().says(), one.says());
        let two = one.less().and_then(Taken::less).unwrap();
        assert_eq!(two.says(), "pools large, one sample");
        assert_eq!((two.setup(4).samples, one.setup(4).samples), (1, 4));
        assert_eq!(two.less().unwrap().says(), "pools middle, one sample");
    }

    #[test]
    fn huge_is_tried_once_and_left_at_the_first_trouble() {
        let next = |known: &str, died| Share::fitting(Some(32.0), false, Some(known), died);
        // An earlier visit ran well with large, before there was a huge one.
        assert_eq!(next("large 2", None).name(), "huge");
        assert_eq!(next("large", None).name(), "large");
        assert_eq!(
            Share::fitting(Some(16.0), false, Some("large 2"), None).name(),
            "large"
        );
        let huge = Taken::new(next("large 2", None), false, Some("large 2"), None);
        assert_eq!(next(&huge.to_remember(), None).name(), "huge");
        // The card said no, or was lost: large, with all else as it was.
        let large = huge.less().unwrap();
        assert_eq!(Some(large), huge.smaller());
        assert_eq!(
            (large.says(), large.setup(4).samples),
            ("pools large".into(), 4)
        );
        let known = large.proven().to_remember();
        assert_eq!(next(&known, None).name(), "large");
        assert_eq!(Taken::new(large.share, false, Some(&known), None), large);
        // The browser died with it, and nothing could be written down. After one good visit with
        // large it isn't tried again.
        let share = next(&huge.to_remember(), Some("huge"));
        assert_eq!(share.name(), "large");
        let known = Taken::new(share, false, Some("huge 2"), Some("huge")).to_remember();
        assert_eq!(next(&known, None).name(), "large");
    }

    #[test]
    fn who_ever_had_trouble_with_large_is_never_offered_huge() {
        let next = |known: &str, died| Share::fitting(Some(32.0), false, Some(known), died).name();
        for known in [
            "large 2 again",
            "large 2 plain",
            "large 2 1",
            "large 2 not-huge",
        ] {
            assert_eq!(next(known, None), "large", "{known}");
        }
        assert_eq!(next("middle 2", None), "middle");
        // It ended while loading with large, which nobody could write down.
        assert_eq!(next("large 2", Some("large")), "middle");
        let large = Taken::new(Share::named("large").unwrap(), false, None, None);
        // Every step down from large, and a minute of peace after it.
        let mut taken = Some(large);
        while let Some(less) = taken.and_then(Taken::less) {
            assert_ne!(next(&less.to_remember(), None), "huge", "{}", less.says());
            assert_ne!(next(&less.proven().to_remember(), None), "huge");
            taken = Some(less);
        }
    }

    #[test]
    fn a_screen_with_more_pixels_stays_with_large() {
        let huge = Share::named("huge").unwrap();
        for [w, h] in [[2992.0, 1504.0], [3456.0, 1964.0], [3456.0, 2234.0]] {
            assert_eq!(huge.on_screen(w * h).name(), "huge");
            assert!(huge.pixels() >= w * h);
        }
        assert_eq!(huge.on_screen(5120.0 * 2880.0).name(), "large");
        let all = huge.sizes().bytes_with_picture(huge.pixels(), 4);
        assert!(all <= MOST_WITH_HUGE + 1.0);
        let small = Share::named("small").unwrap();
        assert_eq!(small.on_screen(1e9), small);
    }

    #[test]
    fn goes_down_to_the_small_one_and_no_further() {
        let large = Share::named("laptop").unwrap();
        let small = large.less().and_then(Share::less).unwrap();
        assert_eq!((small.name(), small.less()), ("small", None));
        assert_eq!((small.samples(), small.ahead()), (1, 1));
        assert_eq!(Share::named("giant"), None);
    }

    #[test]
    fn each_takes_less_than_the_one_before() {
        let mb = |i: usize| SIZES[i].1.bytes() >> 20;
        assert!((1..SIZES.len()).all(|i| mb(i) < mb(i - 1)));
        println!("{:?}", [0, 1, 2, 3, 4].map(mb));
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
