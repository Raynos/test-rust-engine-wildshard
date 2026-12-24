//! What H calls: each zone's own mount, and the horse where a zone has none, or where its own can't be. A new one is
//! one line in `STEEDS`, its numbers in `crates/physics/src/horse.rs` or `boat.rs`, and its file in the data folder.

use touch::{BOAR, BOAT, CAMEL, HORSE, Mount};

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
    /// And it is as far off as on a board at this part of its speed: slow, and what full speed adds.
    pub farther: [f32; 2],
    /// Radians that it leans at full speed: into the sharpest curve, and away from the wind in its sail.
    pub leans: [f32; 2],
    /// All of it and of whoever sits on it is within so many metres of the ground under it.
    pub round: f32,
}

/// `Steed::round` of what stands on four legs, with antlers.
pub const LIKE_A_HORSE: f32 = 3.6;

static STEEDS: [Steed; 4] = [
    Steed {
        zone: "nalati",
        mount: &HORSE,
        told: 2,
        url: "./data/horse.wshero",
        higher: 0.75,
        farther: [0.4, 0.4],
        leans: [0.16, 0.0],
        round: LIKE_A_HORSE,
    },
    Steed {
        zone: "signal-dunes",
        mount: &CAMEL,
        told: 3,
        url: "./data/camel.wshero",
        higher: 1.25,
        farther: [0.4, 0.4],
        leans: [0.16, 0.0],
        round: LIKE_A_HORSE,
    },
    Steed {
        zone: "driftwood",
        mount: &BOAT,
        told: 6,
        url: "./data/boat.wshero",
        higher: 0.9,
        // Her mast is 6 m high.
        farther: [1.3, 0.6],
        leans: [0.2, 0.06],
        round: 7.0,
    },
    Steed {
        zone: "mossgate",
        mount: &BOAR,
        told: 4,
        url: "./data/boar.wshero",
        higher: 0.65,
        farther: [0.4, 0.4],
        leans: [0.16, 0.0],
        round: LIKE_A_HORSE,
    },
];

/// So many kinds there are.
pub const KINDS: usize = STEEDS.len();
// Everybody in a crowd knows how to sit on so many.
const _: () = assert!(KINDS <= hero::MOUNTS);

impl Steed {
    /// Its place among them all, and which one has it.
    pub fn number(&self) -> usize {
        (STEEDS.iter().position(|s| std::ptr::eq(s, self))).unwrap_or(0)
    }
    pub fn numbered(number: usize) -> Option<&'static Steed> {
        STEEDS.get(number)
    }
    /// By who lives in the zone. `can` says whether one can come where it is called.
    pub fn of(who: Option<Who>, can: impl Fn(&Steed) -> bool) -> &'static Steed {
        let own = who.and_then(|w| STEEDS.iter().find(|s| Who::of_zone(s.zone) == Some(w)));
        own.filter(|s| can(s)).unwrap_or(&STEEDS[0])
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
    use touch::OnWater;

    #[test]
    fn some_zones_have_their_own_and_who_has_nothing_gets_the_horse() {
        let of = |who| *Steed::of(who, |_| true).mount;
        assert_eq!(of(Who::of_zone("signal-dunes.travel")), CAMEL);
        assert_eq!(of(Who::of_zone("mossgate")), BOAR);
        assert_eq!(of(Who::of_zone("nalati")), HORSE);
        assert_eq!(of(Who::of_zone("brasscap")), HORSE);
        assert_eq!(of(None), HORSE);
        let shore = Who::of_zone("driftwood");
        assert_eq!(of(shore), BOAT);
        let inland = Steed::of(shore, |s| s.mount.water != OnWater::Floats);
        assert_eq!(*inland.mount, HORSE);
        for s in &STEEDS {
            assert!(Who::of_zone(s.zone).is_some(), "{}", s.zone);
            assert!((2..16).contains(&s.told), "{}", s.zone);
            assert_eq!(Steed::told(s.told), Some(s), "two have this number");
            assert_eq!(Steed::on(s.mount), Some(s));
        }
    }
}
