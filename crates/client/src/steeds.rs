//! What H calls: the zone's own mount for the place where one is, and nothing where it has none: no other one stands in. A new one is
//! one line in `STEEDS`, its numbers in `crates/physics/src/horse.rs`, `boat.rs` or
//! `ship.rs`, and its file in the data folder.

use glam::{Quat, Vec3};
use hero::Ride;
use touch::mover::Pose;
use touch::{BOAR, BOAT, CAMEL, ELK, HORSE, Mount, OnWater, SHIP};

use crate::who::Who;

/// Where somebody is who calls one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Spot {
    /// On the ground, or a few metres over it.
    Land,
    /// On top of water that is too deep to stand in.
    Water,
    /// Under water.
    Under,
    /// High over the ground.
    Air,
}

#[derive(Debug, PartialEq)]
pub struct Steed {
    /// The files of the zones that have one.
    zones: &'static [&'static str],
    /// Where it comes to somebody.
    spots: &'static [Spot],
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
        // The bay of Brasscap and the loaner of Cratefall are horses too, and look like this one for now.
        zones: &["nalati", "brasscap", "cratefall"],
        spots: &[Spot::Land],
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
        zones: &["signal-dunes"],
        spots: &[Spot::Land],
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
        zones: &["driftwood"],
        // To the shore, too, if there is water near.
        spots: &[Spot::Water, Spot::Land],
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
        zones: &["mossgate"],
        spots: &[Spot::Land],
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
        zones: &["pine-hollow"],
        spots: &[Spot::Land],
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
        zones: &["sky-reach"],
        spots: &[Spot::Land, Spot::Air],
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
    /// One of them, before any was called.
    pub fn first() -> &'static Steed {
        &STEEDS[0]
    }
    fn lives_with(&self, who: Who) -> bool {
        self.zones.iter().any(|z| Who::of_zone(z) == Some(who))
    }
    /// Whether the zone has any of its own.
    pub fn has(who: Option<Who>) -> bool {
        who.is_some_and(|w| STEEDS.iter().any(|s| s.lives_with(w)))
    }
    /// By who lives in the zone, and where one is in it. `can` says whether it can come there. None: this zone has none
    /// for that place.
    pub fn of(
        who: Option<Who>,
        spot: Spot,
        can: impl Fn(&Steed) -> bool,
    ) -> Option<&'static Steed> {
        let who = who?;
        let own = |s: &&Steed| s.lives_with(who) && s.spots.contains(&spot);
        STEEDS.iter().filter(own).find(|s| can(s))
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
        self.mount.has_deck()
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
    fn each_zone_gives_its_own_for_the_place_or_nothing() {
        use Spot::*;
        let table: [(&str, [Option<&Mount>; 4]); 10] = [
            // On land, on the water, under it, in the air.
            ("nalati", [Some(&HORSE), None, None, None]),
            ("signal-dunes", [Some(&CAMEL), None, None, None]),
            ("mossgate", [Some(&BOAR), None, None, None]),
            ("pine-hollow", [Some(&ELK), None, None, None]),
            ("sky-reach", [Some(&SHIP), None, None, Some(&SHIP)]),
            ("driftwood", [Some(&BOAT), Some(&BOAT), None, None]),
            ("village", [None; 4]),
            ("brasscap", [Some(&HORSE), None, None, None]),
            ("cratefall", [Some(&HORSE), None, None, None]),
            ("glowfen", [None; 4]),
        ];
        for (zone, has) in table {
            for (spot, has) in [Land, Water, Under, Air].into_iter().zip(has) {
                for name in [zone.to_string(), format!("{zone}.travel")] {
                    let who = Who::of_zone(&name);
                    let got = Steed::of(who, spot, |_| true).map(|s| s.mount);
                    assert_eq!(got, has, "{name} {spot:?}");
                    assert_eq!(Steed::of(who, spot, |_| false), None, "no other stands in");
                }
            }
        }
        for spot in [Land, Water, Under, Air] {
            assert_eq!(Steed::of(None, spot, |_| true), None);
        }
        for s in &STEEDS {
            assert!(
                s.zones.iter().all(|z| Who::of_zone(z).is_some()),
                "{:?}",
                s.zones
            );
            assert!((2..16).contains(&s.told), "{:?}", s.zones);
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
        assert!(a.pos == b.pos && a.turn.abs_diff_eq(b.turn, 1e-5));
    }
}
