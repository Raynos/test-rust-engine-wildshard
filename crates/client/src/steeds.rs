//! What H calls: each zone's own mount, and the horse where a zone has none. A new one is one line in `STEEDS`, its
//! numbers in `crates/physics/src/horse.rs`, and its file in the data folder.

use touch::{CAMEL, HORSE, Mount};

use crate::who::Who;

#[derive(Debug)]
pub struct Steed {
    /// The zone's file.
    zone: &'static str,
    pub mount: &'static Mount,
    /// From `packages/sdk/heroes/`.
    pub url: &'static str,
    /// The camera looks so many metres higher than at somebody on foot.
    pub higher: f32,
}

static STEEDS: [Steed; 2] = [
    Steed {
        zone: "nalati",
        mount: &HORSE,
        url: "./data/horse.wshero",
        higher: 0.75,
    },
    Steed {
        zone: "signal-dunes",
        mount: &CAMEL,
        url: "./data/camel.wshero",
        higher: 1.25,
    },
];

impl Steed {
    /// By who lives in the zone.
    pub fn of(who: Option<Who>) -> &'static Steed {
        let own = who.and_then(|w| STEEDS.iter().find(|s| Who::of_zone(s.zone) == Some(w)));
        own.unwrap_or(&STEEDS[0])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_desert_has_a_camel_and_who_has_nothing_gets_the_horse() {
        assert_eq!(*Steed::of(Who::of_zone("signal-dunes.travel")).mount, CAMEL);
        assert_eq!(*Steed::of(Who::of_zone("nalati")).mount, HORSE);
        assert_eq!(*Steed::of(Who::of_zone("brasscap")).mount, HORSE);
        assert_eq!(*Steed::of(None).mount, HORSE);
        for s in &STEEDS {
            assert!(Who::of_zone(s.zone).is_some(), "{}", s.zone);
        }
    }
}
