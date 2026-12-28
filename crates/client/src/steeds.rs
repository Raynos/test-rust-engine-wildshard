//! What H calls: the zone's own mount for the place where one is, and nothing where it has none: no other one stands in.
//! Each zone says itself which are its own, and where they come: `zone.mount` in its TypeScript. Seven are known to every
//! page, `STEEDS`. Any other one a zone brings itself: its body is `name.wshero` in the data folder, and the zone's traits
//! say which of the seven it moves like, and what is different: `Own`. Their list is told once, when the world's traits
//! have come.

use std::sync::{PoisonError, RwLock};

use glam::{Quat, Vec3};
use hero::Ride;
use net::heroes::{KNOWN_RIDES, MOST_MOUNTS, MOST_RIDES};
use touch::mover::Pose;
use touch::{AtHome, BOAR, BOAT, CAMEL, ELK, HORSE, MANTA, Mount, OnWater, SHIP, Spar};

use crate::traits::Told;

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

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Steed {
    /// What a zone calls it that has one: `mount` in `touch::Winds::read`.
    pub name: &'static str,
    pub mount: &'static Mount,
    /// Of the seven it is made in `packages/sdk/heroes/`.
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

/// Whoever is far off is seen on theirs only if the crowd has room for each kind.
const _: () = assert!(STEEDS.len() + MOST_MOUNTS <= hero::MOUNTS);
const _: () = assert!(STEEDS.len() + 1 == KNOWN_RIDES as usize);

/// What a zone may say of its own mount: a word, how many numbers follow, and between which each of them lies. As fast as
/// the board is what the server believes and what loading keeps up with. `packages/sdk/src/winds.ts` has the same list.
const SAYS: [(&str, usize, f32, f32); 23] = [
    ("speed", 2, 1.0, 40.0),
    ("speeds_up", 1, 0.5, 40.0),
    ("coasts", 2, 0.0, 20.0),
    ("brakes", 1, 1.0, 60.0),
    ("eases_off", 1, 1.0, 60.0),
    ("stops", 1, 1.0, 60.0),
    ("turns", 2, 0.1, 8.0),
    ("grips", 1, 0.5, 20.0),
    ("hovers", 1, 0.1, 3.0),
    ("jump", 1, 0.0, 14.0),
    ("nose", 1, 0.3, 6.0),
    ("paces", 4, 0.5, 40.0),
    ("wades", 1, 0.2, 2.0),
    ("hull", 3, 0.1, 6.0),
    ("spar", 5, -6.0, 6.0),
    ("lifts", 1, 1.0, 30.0),
    ("bows", 2, 0.0, 1.5),
    ("higher", 1, 0.0, 6.0),
    ("farther", 2, 0.0, 4.0),
    ("lean", 1, 0.0, 1.0),
    ("heel", 1, 0.0, 1.0),
    ("round", 1, 1.0, 14.0),
    ("clears", 1, 0.0, 6.0),
];
/// So many wings, masts and the like one hull can have.
const MOST_SPARS: usize = 6;

/// A mount that a zone brings: it is like one of the seven, but for its body and some numbers. It carries one rider, and
/// is gone when they get off: only the ship stays, since others stand on its deck.
#[derive(Clone, Debug, PartialEq)]
pub struct Own {
    pub name: String,
    /// The name, the number and the file in here are still those of the one that it is like.
    like: Steed,
    mount: Mount,
    /// Those of its own hull, if it has said one.
    spars: Option<Vec<Spar>>,
}

impl Own {
    /// A line of a zone's traits after `mount name`. The first is `like horse`, or another of the seven, and each of the
    /// others a word and numbers as in `SAYS`: those of `Mount` and `Steed`, by the same names. `jump` is how fast it
    /// leaps up, `lean` and `heel` are `Steed::leans`, `hull long radius above` takes the place of all that was solid, and
    /// `spar across along radius above ahead` adds to it. A word of a later version is left out.
    pub fn hears(all: &mut Vec<Own>, name: &str, says: &[&str]) -> Result<(), String> {
        let is_name = name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
        if !is_name || !name.starts_with(|c: char| c.is_ascii_lowercase()) {
            return Err("its name is that of a file: small letters, digits and dashes".into());
        }
        let known = all.iter_mut().find(|o| o.name == name);
        match (says, known) {
            (["like", _], Some(_)) => Err("it says twice what it is like".into()),
            (["like", like], None) => {
                if STEEDS.iter().any(|s| s.name == name) {
                    return Err("every page has one of this name".into());
                }
                let like = *STEEDS.iter().find(|s| s.name == *like).ok_or("nobody knows what it is like")?;
                let mut mount = *like.mount;
                if let Some(flies) = &mut mount.flies {
                    flies.deck = false;
                }
                all.push(Own { name: name.into(), like, mount, spars: None });
                Ok(())
            }
            ([word, numbers @ ..], Some(own)) => own.takes(word, numbers),
            _ => Err("it has to say first what it is like".into()),
        }
    }

    fn takes(&mut self, word: &str, numbers: &[&str]) -> Result<(), String> {
        let Some((_, many, least, most)) = SAYS.iter().find(|s| s.0 == word) else { return Ok(()) };
        let mut n = [0.0f32; 5];
        if numbers.len() != *many {
            return Err(format!("{word} has {many} numbers"));
        }
        for (to, said) in n.iter_mut().zip(numbers) {
            let v = said.parse().ok().filter(|v| (*least..=*most).contains(v));
            *to = v.ok_or_else(|| format!("{word} lies between {least} and {most}"))?;
        }
        let name = self.like.name;
        let (m, s) = (&mut self.mount, &mut self.like);
        let lacks = |what: &str| format!("a {name} has no {what}");
        match word {
            "speed" if n[1] > n[0] => return Err("the first of its speeds is the greatest".into()),
            "speed" => (m.fastest, m.off_road) = (n[0], n[1]),
            "speeds_up" => m.speeds_up = n[0],
            "coasts" => m.coasts = [n[0], n[1]],
            "brakes" => m.brakes = n[0],
            "eases_off" => m.eases_off = n[0],
            "stops" => m.stops = n[0],
            "turns" => m.turns = [n[0], n[1]],
            "grips" => m.grips = n[0],
            "hovers" => m.hovers = n[0],
            "jump" if m.jumps == 0 => return Err(lacks("legs to jump with")),
            "jump" => m.jump = n[0],
            "nose" => m.nose = n[0],
            "paces" if !n[..4].is_sorted() => return Err("its paces go from slow to fast".into()),
            "paces" => *m.paces.as_mut().ok_or_else(|| lacks("legs"))? = [n[0], n[1], n[2], n[3]],
            "wades" => match &mut m.water {
                OnWater::Wades(deep) => *deep = n[0],
                _ => return Err(lacks("legs to wade with")),
            },
            "hull" => {
                let hull = m.hull.as_mut().ok_or_else(|| lacks("hull"))?;
                (hull.long, hull.radius, hull.above) = (n[0], n[1], n[2]);
                self.spars = Some(Vec::new());
            }
            "spar" => {
                let spars = self.spars.as_mut().ok_or("a spar comes after its hull")?;
                let [across, along, radius, above, ahead] = n;
                if across < 0.0 || along < 0.0 || radius < 0.05 || spars.len() == MOST_SPARS {
                    return Err(format!("a spar has a length and a radius above 0, and {MOST_SPARS} are the most"));
                }
                spars.push(Spar { across, along, radius, above, ahead });
            }
            "lifts" => m.flies.as_mut().ok_or_else(|| lacks("wings"))?.lifts = n[0],
            "bows" => m.flies.as_mut().ok_or_else(|| lacks("wings"))?.bows = [n[0], n[1]],
            "higher" => s.higher = n[0],
            "farther" => s.farther = [n[0], n[1]],
            "lean" => s.leans[0] = n[0],
            "heel" => s.leans[1] = n[0],
            "round" => s.round = n[0],
            "clears" => s.clears = n[0],
            _ => {}
        }
        Ok(())
    }

    /// It stays as long as the page.
    fn made(&self, number: u8) -> &'static Steed {
        let keep = |s: String| -> &'static str { Box::leak(s.into_boxed_str()) };
        let mut mount = Mount { number, ..self.mount };
        if let (Some(hull), Some(spars)) = (&mut mount.hull, &self.spars) {
            hull.spars = Box::leak(spars.clone().into_boxed_slice());
        }
        Box::leak(Box::new(Steed {
            name: keep(self.name.clone()),
            mount: Box::leak(Box::new(mount)),
            url: keep(format!("./data/{}.wshero", self.name)),
            ..self.like
        }))
    }
}

/// Those that a world's zones bring, by their numbers.
#[derive(Debug, Default)]
struct List(Vec<&'static Steed>);

static MORE: RwLock<List> = RwLock::new(List(Vec::new()));

fn read<T>(f: impl Fn(&List) -> T) -> T {
    f(&MORE.read().unwrap_or_else(PoisonError::into_inner))
}

/// The world's traits have come.
pub fn meet(told: &Told) {
    *MORE.write().unwrap_or_else(PoisonError::into_inner) = List::of(told);
}

/// So many kinds there are.
pub fn kinds() -> usize {
    STEEDS.len() + read(|l| l.0.len())
}

impl List {
    /// The place in the world's head gives the number, also of one that nobody brings any more. Those that the head doesn't
    /// have come last: only a page of single zones has such.
    fn of(told: &Told) -> List {
        let brought: Vec<&Own> = told.zones.iter().flat_map(|z| &z.1.mounts).collect();
        let mut names: Vec<&str> = told.mounts.iter().map(|n| &n[..]).collect();
        for own in &brought {
            if !names.contains(&&own.name[..]) {
                names.push(&own.name);
            }
        }
        let numbered = names.iter().zip(KNOWN_RIDES + 1..=MOST_RIDES);
        let made = numbered.filter_map(|(name, k)| Some(brought.iter().find(|o| o.name == *name)?.made(k)));
        List(made.collect())
    }
    fn all(&self) -> impl Iterator<Item = &'static Steed> {
        STEEDS.iter().chain(self.0.iter().copied())
    }
    fn gives(&self, own: &[AtHome], spot: Spot, can: impl Fn(&Steed) -> bool) -> Option<&'static Steed> {
        own.iter()
            .filter(|h| h.comes[spot as usize])
            .filter_map(|h| self.all().find(|s| s.name == h.name))
            .find(|s| can(s))
    }
}

/// Every page knows this one.
pub fn is_known(name: &str) -> bool {
    STEEDS.iter().any(|s| s.name == name)
}

impl Steed {
    /// Its place among them all, and which one has it.
    pub fn number(&self) -> usize {
        read(|l| l.all().position(|s| s.mount.number == self.mount.number)).unwrap_or(0)
    }
    pub fn numbered(number: usize) -> Option<&'static Steed> {
        read(|l| l.all().nth(number))
    }
    /// One of them, before any was called.
    pub fn first() -> &'static Steed {
        &STEEDS[0]
    }
    /// The one of a zone's own that comes where somebody is. `can` says whether it can come there. None: this zone has
    /// none for that place. One that nobody brings is left out: `tables` refuses such a world.
    pub fn of(
        own: &[AtHome],
        spot: Spot,
        can: impl Fn(&Steed) -> bool,
    ) -> Option<&'static Steed> {
        read(|l| l.gives(own, spot, &can))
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
    /// The one with this `Mount::number`.
    pub fn told(n: u8) -> Option<&'static Steed> {
        read(|l| l.all().find(|s| s.mount.number == n))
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
        Self::told(mount.number)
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
        let world = |zones: &str| List::of(&Told::read(&format!("world 1\nhero spirit\nmount dragon\n{zones}")).unwrap());
        let of = |list: &List, spot, can: fn(&Steed) -> bool| list.gives(winds.mounts(), spot, can).map(|s| s.name);
        let old = world("");
        assert_eq!(of(&old, Land, |_| true), Some("boat"), "the first");
        assert_eq!(of(&old, Land, |s| s.name != "boat"), Some("horse"), "there is no water near");
        assert_eq!(of(&old, Water, |_| true), Some("boat"));
        assert_eq!(of(&old, Water, |_| false), None, "no other stands in");
        assert_eq!((of(&old, Under, |_| true), of(&old, Air, |_| true)), (None, None), "nobody brings a dragon");
        assert_eq!(old.gives(&[], Land, |_| true), None);
        let new = world("zone mill\ntraits 1\nmount dragon like ship\n");
        assert_eq!((of(&new, Under, |_| true), of(&new, Air, |_| true)), (Some("dragon"), Some("dragon")));
        assert_eq!(of(&new, Land, |_| true), Some("boat"), "still the first");
    }

    #[test]
    fn a_zones_own_mount_is_like_another_but_for_what_it_says() {
        let said = "world 1\nhero spirit\nmount gone\nmount zebra\nzone a\ntraits 1\nmount dragon like ship\n\
            mount dragon speed 22 18\nmount dragon hull 2 1 0.5\nmount dragon spar 3 0 0.4 0.2 -0.5\nmount dragon round 8\n\
            mount dragon sings 3\nzone b\ntraits 1\nmount zebra like horse\n";
        let list = List::of(&Told::read(said).unwrap());
        let named = |name| list.all().find(|s| s.name == name).unwrap();
        // The head's places count, also that of one which nobody brings any more.
        let (zebra, dragon) = (named("zebra"), named("dragon"));
        assert_eq!((zebra.mount.number, dragon.mount.number, list.0.len()), (10, 11, 2));
        assert_eq!(*zebra.mount, Mount { number: 10, ..HORSE });
        assert_eq!((zebra.url, zebra.round, zebra.higher), ("./data/zebra.wshero", LIKE_A_HORSE, STEEDS[0].higher));
        assert_ne!(zebra.mount, &HORSE, "who gets off the one isn't off the other");
        let (mount, hull) = (dragon.mount, dragon.mount.hull.unwrap());
        assert_eq!((mount.fastest, mount.off_road, mount.speeds_up, dragon.round), (22.0, 18.0, SHIP.speeds_up, 8.0));
        assert_eq!((hull.long, hull.radius, hull.above, hull.spars.len()), (2.0, 1.0, 0.5, 1));
        assert!(mount.flies.is_some() && !dragon.has_deck() && SHIP.has_deck());
    }

    #[test]
    fn what_cant_be_is_refused_with_its_reason() {
        let why = |lines: &str| Told::read(&format!("zone a\ntraits 1\n{lines}")).unwrap_err();
        for (lines, reason) in [
            ("mount dragon speed 9 9", "first what it is like"),
            ("mount dragon like cow", "nobody knows"),
            ("mount horse like camel", "every page has one"),
            ("mount ../x like horse", "name is that of a file"),
            ("mount z like horse\nmount z like horse", "twice"),
            ("mount z like horse\nmount z speed 9", "2 numbers"),
            ("mount z like horse\nmount z speed 90 9", "between 1 and 40"),
            ("mount z like horse\nmount z speed NaN 9", "between 1 and 40"),
            ("mount z like horse\nmount z speed 9 12", "the greatest"),
            ("mount z like horse\nmount z lifts 9", "no wings"),
            ("mount z like horse\nmount z hull 1 1 1", "no hull"),
            ("mount z like boat\nmount z paces 1 2 3 4", "no legs"),
            ("mount z like horse\nmount z paces 1 3 2 4", "slow to fast"),
            ("mount z like ship\nmount z spar 1 0 1 0 0", "after its hull"),
        ] {
            assert!(why(lines).contains(reason), "{lines}: {}", why(lines));
        }
    }

    #[test]
    fn each_has_a_name_and_a_number_of_its_own() {
        for s in &STEEDS {
            assert!((2..=KNOWN_RIDES).contains(&s.mount.number), "{}", s.name);
            assert_eq!(Steed::told(s.mount.number), Some(s), "two have this number");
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
