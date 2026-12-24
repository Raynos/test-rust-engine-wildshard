//! What H calls: each zone's own mount, and the horse where a zone has none, or where its own can't be. A new one is
//! one line in `STEEDS`, its numbers in `crates/physics/src/horse.rs`, `boat.rs` or
//! `ship.rs`, and its file in the data folder.

use glam::{Quat, Vec3};
use hero::Ride;
use touch::mover::Pose;
use touch::{BOAR, BOAT, CAMEL, ELK, HORSE, Mount, OnWater, SHIP};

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
    /// What of it is higher than so many metres over its feet never hides its rider: one sees through it there. 0: it
    /// has no sail.
    pub clears: f32,
}

/// `Steed::round` of what stands on four legs, with antlers.
pub const LIKE_A_HORSE: f32 = 3.6;

static STEEDS: [Steed; 6] = [
    Steed {
        zone: "nalati",
        mount: &HORSE,
        told: 2,
        url: "./data/horse.wshero",
        higher: 0.75,
        farther: [0.4, 0.4],
        leans: [0.16, 0.0],
        round: LIKE_A_HORSE,
        clears: 0.0,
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
        clears: 0.0,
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
        clears: 1.0,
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
        clears: 0.0,
    },
    Steed {
        zone: "pine-hollow",
        mount: &ELK,
        told: 5,
        url: "./data/elk.wshero",
        higher: 0.9,
        // His antlers are over 3 m high.
        farther: [0.6, 0.4],
        leans: [0.16, 0.0],
        round: LIKE_A_HORSE,
        clears: 0.0,
    },
    Steed {
        zone: "sky-reach",
        mount: &SHIP,
        told: 7,
        url: "./data/ship.wshero",
        // So one looks over its sail to the horizon, and under it at whoever steers.
        higher: 1.6,
        // Its wings are 6 m wide.
        farther: [1.4, 0.5],
        leans: [0.6, 0.0],
        round: 6.0,
        clears: 1.0,
    },
];

/// How somebody rides, for a body with bones.
pub fn ride_of(r: touch::Riding) -> Ride {
    Ride {
        yaw: r.yaw,
        bank: r.bank,
        speed: r.speed,
        low: r.low,
        face: r.face,
    }
}

/// So many kinds there are.
pub const KINDS: usize = STEEDS.len();
/// Whoever is far off is seen on theirs only if the crowd has room for each kind.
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
    /// How it is turned, but for the way it looks. `sail`: as in `Motion::trim`. `nods`: radians that the waves turn a
    /// boat's bow up.
    pub fn tilt(&self, ride: &Ride, sail: f32, nods: f32) -> Quat {
        // Uphill its head goes up. To the side its legs make up for the slope.
        let [leans, heels] = self.leans;
        let lean = (ride.bank * leans - sail * heels) * ride.speed;
        touch::tilt(ride.face, ride.yaw, nods, lean)
    }
    /// People stand on its deck while it goes, and when nobody steers it.
    pub fn has_deck(&self) -> bool {
        self.mount.flies.is_some()
    }
    /// Where that deck is, with its feet at a place.
    pub fn deck(&self, feet: Vec3, ride: &Ride) -> Pose {
        Pose {
            pos: feet,
            turn: Quat::from_rotation_y(ride.yaw) * self.tilt(ride, 0.0, 0.0),
        }
    }
    /// The one with this number. An older page doesn't know a new one.
    pub fn told(n: u8) -> Option<&'static Steed> {
        STEEDS.iter().find(|s| s.told == n)
    }
    /// What a zone's file calls its kind: `format::Ride`.
    pub fn told_as(&self) -> i32 {
        match self.mount {
            m if m.water == OnWater::Floats => 2,
            m if m.flies.is_some() => 3,
            _ => 1,
        }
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
        let of = |who| *Steed::of(who, |_| true).mount;
        assert_eq!(of(Who::of_zone("signal-dunes.travel")), CAMEL);
        assert_eq!(of(Who::of_zone("mossgate")), BOAR);
        assert_eq!(of(Who::of_zone("pine-hollow")), ELK);
        assert_eq!(of(Who::of_zone("nalati")), HORSE);
        assert_eq!(of(Who::of_zone("brasscap")), HORSE);
        assert_eq!(of(None), HORSE);
        let shore = Who::of_zone("driftwood");
        assert_eq!(of(shore), BOAT);
        assert_eq!(of(Who::of_zone("sky-reach.travel")), SHIP);
        let inland = Steed::of(shore, |s| s.mount.water != OnWater::Floats);
        assert_eq!(*inland.mount, HORSE);
        for s in &STEEDS {
            assert!(Who::of_zone(s.zone).is_some(), "{}", s.zone);
            assert!((2..16).contains(&s.told), "{}", s.zone);
            assert_eq!(Steed::told(s.told), Some(s), "two have this number");
            assert_eq!(Steed::on(s.mount), Some(s));
        }
    }

    /// The server has only `touch::ship_deck`, and the crates on a deck are where that says.
    #[test]
    fn a_ship_leans_for_the_server_as_it_does_here() {
        let ship = Steed::told(net::SHIP).unwrap();
        assert!(ship.has_deck() && *ship.mount == SHIP);
        let (feet, velocity, yaw, bank) = (
            Vec3::new(3.0, 40.0, 5.0),
            Vec3::new(9.0, 6.0, 12.0),
            0.7,
            0.8,
        );
        let ride = Ride {
            yaw,
            bank,
            speed: velocity.with_y(0.0).length() / SHIP.fastest,
            low: 0.0,
            face: SHIP.flies.unwrap().face(velocity.y, yaw),
        };
        let (a, b) = (
            ship.deck(feet, &ride),
            touch::ship_deck(feet, velocity, yaw, bank),
        );
        assert!(a.pos == b.pos && a.turn.angle_between(b.turn) < 1e-3);
    }
}
