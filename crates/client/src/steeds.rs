//! What H calls: each zone's own mount, and the horse where a zone has none. A new one is one line in `STEEDS`, its
//! numbers in `crates/physics/src/horse.rs`, and its file in the data folder.

use touch::{BOAR, CAMEL, HORSE, Mount};

use crate::who::Who;

#[derive(Debug, PartialEq)]
pub struct Steed {
    /// The zone's file.
    zone: &'static str,
    pub mount: &'static Mount,
    /// Its number for other pages, from 2 to 15; 1 is the board. It stays the same for ever.
    pub told: u8,
    /// From `packages/sdk/heroes/`.
    pub url: &'static str,
    /// The camera looks so many metres higher than at somebody on foot.
    pub higher: f32,
}

static STEEDS: [Steed; 3] = [
    Steed {
        zone: "nalati",
        mount: &HORSE,
        told: 2,
        url: "./data/horse.wshero",
        higher: 0.75,
    },
    Steed {
        zone: "signal-dunes",
        mount: &CAMEL,
        told: 3,
        url: "./data/camel.wshero",
        higher: 1.25,
    },
    Steed {
        zone: "mossgate",
        mount: &BOAR,
        told: 4,
        url: "./data/boar.wshero",
        higher: 0.65,
    },
];

/// So many kinds there are.
pub const KINDS: usize = STEEDS.len();

impl Steed {
    /// Its place among them all, and which one has it.
    pub fn number(&self) -> usize {
        (STEEDS.iter().position(|s| std::ptr::eq(s, self))).unwrap_or(0)
    }
    pub fn numbered(number: usize) -> Option<&'static Steed> {
        STEEDS.get(number)
    }
    /// By who lives in the zone.
    pub fn of(who: Option<Who>) -> &'static Steed {
        let own = who.and_then(|w| STEEDS.iter().find(|s| Who::of_zone(s.zone) == Some(w)));
        own.unwrap_or(&STEEDS[0])
    }
    /// The one with this number. An older page doesn't know a new one.
    pub fn told(n: u8) -> Option<&'static Steed> {
        STEEDS.iter().find(|s| s.told == n)
    }
    /// The one that moves like that. None for the board.
    pub fn on(mount: &Mount) -> Option<&'static Steed> {
        STEEDS.iter().find(|s| s.mount == mount)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn some_zones_have_their_own_and_who_has_nothing_gets_the_horse() {
        assert_eq!(*Steed::of(Who::of_zone("signal-dunes.travel")).mount, CAMEL);
        assert_eq!(*Steed::of(Who::of_zone("mossgate")).mount, BOAR);
        assert_eq!(*Steed::of(Who::of_zone("nalati")).mount, HORSE);
        assert_eq!(*Steed::of(Who::of_zone("brasscap")).mount, HORSE);
        assert_eq!(*Steed::of(None).mount, HORSE);
        for s in &STEEDS {
            assert!(Who::of_zone(s.zone).is_some(), "{}", s.zone);
            assert!((2..16).contains(&s.told), "{}", s.zone);
            assert_eq!(Steed::told(s.told), Some(s), "two have this number");
            assert_eq!(Steed::on(s.mount), Some(s));
        }
    }
}
