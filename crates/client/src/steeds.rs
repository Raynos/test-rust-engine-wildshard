//! What H calls: the zone's own mount for the place where one is, and nothing where it has none: no other one stands in.
//! Each zone says itself which are its own, and where they come: `zone.mount` in its TypeScript. A new kind of mount is
//! one line in `STEEDS`, its numbers in `crates/physics/src/horse.rs`, `boat.rs` or `ship.rs`, and its file in the data
//! folder.

use glam::{Quat, Vec3};
use hero::Ride;
use touch::mover::Pose;
use touch::{AtHome, BOAR, BOAT, CAMEL, ELK, HORSE, MANTA, Mount, OnWater, SHIP};

/// Where somebody is who calls one, in the order of `AtHome::comes`.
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
    /// What a zone calls it that has one: `mount` in `touch::Winds::read`.
    pub name: &'static str,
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

static STEEDS: [Steed; 7] = [
    Steed {
        name: "horse",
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
        name: "camel",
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
        name: "boat",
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
        name: "boar",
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
        name: "elk",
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
        name: "ship",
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
    Steed {
        name: "manta",
        mount: &MANTA,
        told: 8,
        url: "./data/manta.wshero",
        higher: 0.4,
        // Her wings are 9 m wide.
        farther: [1.6, 0.6],
        leans: [0.7, 0.0],
        round: 5.5,
        clears: 0.0,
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
    /// The one of a zone's own that comes where somebody is. `can` says whether it can come there. None: this zone has
    /// none for that place. One that this page doesn't know is left out.
    pub fn of(
        own: &[AtHome],
        spot: Spot,
        can: impl Fn(&Steed) -> bool,
    ) -> Option<&'static Steed> {
        own.iter()
            .filter(|h| h.comes[spot as usize])
            .filter_map(|h| STEEDS.iter().find(|s| s.name == h.name))
            .find(|s| can(s))
    }
    /// How it is turned, but for the way it looks. `sail`: as in `Motion::trim`. `nods`: radians that the waves turn a
    /// boat's bow up.
    pub fn tilt(&self, ride: &Ride, sail: f32, nods: f32) -> Quat {
        // Uphill its head goes up. To the side its legs make up for the slope.
        let [leans, heels] = self.leans;
        let lean = (ride.bank * leans - sail * heels) * ride.speed;
        let climbs = self.mount.flies.map_or(0.0, |f| f.bows[1]);
        touch::tilt(ride.face, ride.yaw, nods, lean, climbs.max(touch::CLIMBS))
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
            m if m.water == OnWater::Under => 4,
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
    fn a_zone_gives_its_own_for_the_place_or_nothing() {
        use Spot::*;
        let said = "winds 1\nmount boat 1 1 0 0\nmount dragon 1 1 1 1\nmount horse 1 0 0 0\n";
        let winds = touch::Winds::read(said).unwrap();
        let of = |spot, can: fn(&Steed) -> bool| Steed::of(winds.mounts(), spot, can).map(|s| s.name);
        assert_eq!(of(Land, |_| true), Some("boat"), "the first");
        assert_eq!(of(Land, |s| s.name != "boat"), Some("horse"), "there is no water near");
        assert_eq!(of(Water, |_| true), Some("boat"));
        assert_eq!(of(Water, |_| false), None, "no other stands in");
        assert_eq!((of(Under, |_| true), of(Air, |_| true)), (None, None), "this page knows no dragon");
        assert_eq!(Steed::of(&[], Land, |_| true), None);
    }

    #[test]
    fn each_has_a_name_and_a_number_of_its_own() {
        for s in &STEEDS {
            assert!((2..16).contains(&s.told), "{}", s.name);
            assert_eq!(Steed::told(s.told), Some(s), "two have this number");
            assert_eq!(Steed::on(s.mount), Some(s));
            assert_eq!(STEEDS.iter().filter(|o| o.name == s.name).count(), 1);
            assert_eq!(s.url, format!("./data/{}.wshero", s.name));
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
