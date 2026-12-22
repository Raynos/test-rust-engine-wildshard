//! How much of the graphics card the page takes: one of three sizes, chosen from what the browser
//! says about the machine, and one lower whenever the card turns out to have too little.
//!
//! A card can refuse a single command although there is room for the pools, because the command
//! needs memory of its own: for every corner in view and for every sample of the picture. So a
//! smaller size is smaller in all of that.

use gpu::rows::PoolSizes;

/// The most pixels a canvas gets with each, beside the pools: four samples and their depth take
/// 48 bytes for each pixel. The second is the screen of a MacBook Air.
const PIXELS: [f64; 4] = [f64::INFINITY, 2560.0 * 1664.0, 2.4e6, f64::INFINITY];

/// The largest first. The names are for the address, `?pools=`, and for the numbers on screen.
/// Whoever changes what a size holds does it in `PoolSizes`, and nowhere else.
const SIZES: [(&str, PoolSizes); 4] = [
    ("large", PoolSizes::LAPTOP),
    ("middle", PoolSizes::MIDDLE),
    ("small", PoolSizes::SMALL),
    // For quick checks. Nobody gets it without asking.
    ("tiny", PoolSizes::TINY),
];
const SMALLEST: usize = 2;

/// Goes up by one with every release that needs clearly less memory. What a page remembers from
/// before that no longer counts, so every machine gets one fresh try.
const EDITION: u32 = 1;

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
    /// own, so they only ever speak for a smaller size. A Mac with 32 GB has refused the large one,
    /// so nobody starts with that unless it is `known` to run there.
    /// `known`: the size that earlier visits ended up with, or ran well with.
    /// `died`: the size with which the last visit ended before its picture was there.
    pub fn fitting(memory: Option<f64>, known: Option<&str>, died: Option<&str>) -> Share {
        let by_memory = match memory {
            Some(gb) if gb <= 8.0 => 2,
            _ => 1,
        };
        let known = known.and_then(Share::remembered);
        let known = known.map_or(by_memory, |s| s.size);
        let after = died.and_then(Share::named).map_or(0, |s| s.size + 1);
        Share {
            size: known.max(after).min(SMALLEST),
        }
    }

    /// What the page keeps for the next visit.
    pub fn to_remember(self) -> String {
        format!("{} {EDITION}", self.name())
    }

    /// A name without a number was picked by hand, and counts in every release.
    fn remembered(text: &str) -> Option<Share> {
        let (name, edition) = text.split_once(' ').unwrap_or((text, ""));
        let counts = edition.is_empty() || edition.parse() == Ok(EDITION);
        Share::named(name).filter(|_| counts)
    }

    pub fn sizes(self) -> PoolSizes {
        SIZES[self.size].1
    }

    pub fn pixels(self) -> f64 {
        PIXELS[self.size]
    }

    /// Samples for each pixel, at most.
    pub fn samples(self) -> u32 {
        if self.size == SMALLEST { 1 } else { 4 }
    }

    /// Frames the card may be behind, at most.
    pub fn ahead(self) -> u64 {
        [4, 2, 1, 4][self.size]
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
        let name = |gb| Share::fitting(gb, None, None).name();
        assert_eq!(name(Some(32.0)), "middle");
        assert_eq!(name(Some(16.0)), "middle");
        assert_eq!(name(None), "middle");
        assert_eq!(name(Some(8.0)), "small");
        assert_eq!(name(Some(0.5)), "small");
    }

    #[test]
    fn a_visit_that_died_starts_smaller() {
        let name = |gb, died| Share::fitting(gb, None, Some(died)).name();
        assert_eq!(name(Some(32.0), "large"), "middle");
        assert_eq!(name(Some(32.0), "middle"), "small");
        assert_eq!(name(Some(8.0), "large"), "small");
        assert_eq!(name(Some(32.0), "small"), "small");
        assert_eq!(name(Some(32.0), "nonsense"), "middle");
    }

    #[test]
    fn goes_by_what_earlier_visits_found_out() {
        let name = |known, died| Share::fitting(Some(32.0), Some(known), died).name();
        assert_eq!(name("large", None), "large");
        assert_eq!(name("small", None), "small");
        assert_eq!(name("large", Some("large")), "middle");
        // What was found out with an earlier edition says nothing about this one.
        let small = Share::named("small").unwrap().to_remember();
        assert_eq!(name(&small, None), "small");
        assert_eq!(name("small 0", None), "middle");
    }

    #[test]
    fn goes_down_to_the_small_one_and_no_further() {
        let large = Share::named("laptop").unwrap();
        let small = large.less().and_then(Share::less).unwrap();
        assert_eq!((small.name(), small.less()), ("small", None));
        assert_eq!((small.samples(), small.ahead()), (1, 1));
        assert_eq!(Share::named("huge"), None);
    }

    #[test]
    fn each_takes_less_than_the_one_before() {
        let mb = |i: usize| SIZES[i].1.bytes() >> 20;
        assert!((1..SIZES.len()).all(|i| mb(i) < mb(i - 1)));
        println!("{:?}", [0, 1, 2, 3].map(mb));
    }
}
