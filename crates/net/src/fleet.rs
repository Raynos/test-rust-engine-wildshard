//! Flying ships that people steer, and leave in the air: whoever has one says in their own state where it is
//! ([`State::berth`]), so somebody who comes later, slept, or lost the line knows it as well as all others. The server
//! and each page keep a [`Fleet`]. Where its deck is follows from a [`Berth`] by `physics::ship_deck`.

use crate::PITCH;
use crate::company::{mix, turned};
use crate::state::{Id, State};

/// `State::rides` of whoever is at the helm of one.
pub const SHIP: u8 = 7;
/// `Deck::number` of all ships has this bit, and that of no other deck.
pub const SHIPS: u16 = 1 << 15;
/// A ship that nobody tells of any more stays for so many milliseconds, for those on its deck, and until a line that
/// was lost is there again.
pub const LINGERS_MS: f64 = 10_000.0;
/// One that comes so near to one of those, in metres, is that one: its owner has another number now.
const SAME: f32 = 3.0;
/// More metres than this between two moments are another ship.
const LEAPS: f32 = 20.0;

/// By which number everybody knows the deck of somebody's ship.
pub fn ship_of(id: Id) -> u16 {
    SHIPS | id.0
}

/// Where a ship was left.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Left {
    pub cell: [i32; 2],
    pub feet: [f32; 3],
    /// Where its bow looks, as `State::yaw` counts.
    pub yaw: f32,
}

/// Where a ship is, and how it goes. Its place counts as `State::feet` does.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Berth {
    pub cell: [i32; 2],
    pub feet: [f32; 3],
    pub velocity: [f32; 3],
    pub yaw: f32,
    pub bank: f32,
    /// Nobody is at its helm.
    pub empty: bool,
}

impl State {
    /// Their ship, if they have one.
    pub fn berth(&self) -> Option<Berth> {
        if self.rides == SHIP {
            return Some(Berth {
                cell: self.cell,
                feet: self.feet,
                velocity: self.velocity,
                yaw: self.yaw,
                bank: self.bank,
                empty: false,
            });
        }
        self.left.map(|l| Berth {
            cell: l.cell,
            feet: l.feet,
            yaw: l.yaw,
            empty: true,
            ..Berth::default()
        })
    }
}

impl Berth {
    /// Metres from another place to this one.
    fn from(&self, other: &Berth) -> [f32; 3] {
        let far = |c: usize| self.cell[c].wrapping_sub(other.cell[c]) as f32 * PITCH;
        [
            far(0) + (self.feet[0] - other.feet[0]),
            self.feet[1] - other.feet[1],
            far(1) + (self.feet[2] - other.feet[2]),
        ]
    }
    fn far(&self, other: &Berth) -> f32 {
        self.from(other).iter().map(|v| v * v).sum::<f32>().sqrt()
    }
    /// On the way to `b`, `part` of it behind them.
    pub(crate) fn toward(&self, b: &Berth, part: f32) -> Berth {
        let near = if part < 0.5 { self } else { b };
        if self.far(b) > LEAPS {
            return *near;
        }
        let way = b.from(self);
        Berth {
            cell: self.cell,
            feet: std::array::from_fn(|k| self.feet[k] + way[k] * part),
            velocity: std::array::from_fn(|k| mix(self.velocity[k], b.velocity[k], part)),
            yaw: turned(self.yaw, b.yaw, part),
            bank: mix(self.bank, b.bank, part),
            empty: near.empty,
        }
    }
}

/// Somebody's ship.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ship {
    pub id: Id,
    pub berth: Berth,
    /// When it was last told of, in milliseconds.
    pub heard: f64,
}

/// All ships that are here. Call `hear` for everybody who is there, and then `go`, at each moment.
#[derive(Clone, Debug, Default)]
pub struct Fleet {
    all: Vec<Ship>,
}

impl Fleet {
    /// `is`: the `State::berth` of somebody, now.
    pub fn hear(&mut self, id: Id, is: Option<Berth>, now: f64) {
        let known = self.all.iter().position(|s| s.id == id);
        let Some(berth) = is else {
            if let Some(k) = known {
                self.all.swap_remove(k);
            }
            return;
        };
        let ship = Ship {
            id,
            berth,
            heard: now,
        };
        if let Some(k) = known {
            self.all[k] = ship;
            return;
        }
        self.all
            .retain(|s| s.heard >= now || s.berth.far(&berth) > SAME);
        self.all.push(ship);
    }

    /// Those that nobody told of now stand still where they were, and are gone after a while.
    pub fn go(&mut self, now: f64) {
        self.all.retain(|s| now - s.heard < LINGERS_MS);
        for s in self.all.iter_mut().filter(|s| s.heard < now) {
            (s.berth.velocity, s.berth.bank, s.berth.empty) = ([0.0; 3], 0.0, true);
        }
    }

    pub fn all(&self) -> &[Ship] {
        &self.all
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn left(x: f32) -> State {
        State {
            feet: [0.0, 1.0, 0.0],
            left: Some(Left {
                cell: [0, 0],
                feet: [x, 40.0, 0.0],
                yaw: 1.0,
            }),
            ..State::default()
        }
    }

    #[test]
    fn a_ship_is_where_its_owner_says_and_outlives_a_lost_line() {
        let mut f = Fleet::default();
        let steers = State {
            rides: SHIP,
            feet: [5.0, 40.0, 0.0],
            velocity: [20.0, 0.0, 0.0],
            ..State::default()
        };
        f.hear(Id(1), steers.berth(), 0.0);
        f.go(0.0);
        assert!(f.all().len() == 1 && !f.all()[0].berth.empty);
        f.hear(Id(1), left(9.0).berth(), 50.0);
        f.go(50.0);
        assert!(f.all()[0].berth.empty && f.all()[0].berth.feet[0] == 9.0);
        // Their line is lost, and 2 s later they are somebody else with the same ship.
        f.go(2000.0);
        assert_eq!(f.all().len(), 1);
        f.hear(Id(1025), left(9.02).berth(), 2050.0);
        f.go(2050.0);
        assert!(f.all().len() == 1 && f.all()[0].id == Id(1025));
        // Two may stand in the same place, as long as both have an owner.
        for now in [2100.0, 2150.0] {
            f.hear(Id(1025), left(9.0).berth(), now);
            f.hear(Id(3), left(9.0).berth(), now);
            f.go(now);
        }
        assert_eq!(f.all().len(), 2);
        // Whoever gets on a horse has none any more, and whoever is gone for good has none after a while.
        f.hear(Id(3), State::default().berth(), 2200.0);
        f.go(2200.0);
        assert_eq!(f.all().len(), 1);
        f.go(2150.0 + LINGERS_MS);
        assert!(f.all().is_empty());
    }

    #[test]
    fn one_that_goes_and_loses_its_owner_stops_level() {
        let mut f = Fleet::default();
        let steers = State {
            rides: SHIP,
            velocity: [20.0, 0.0, 0.0],
            bank: 0.5,
            ..State::default()
        };
        f.hear(Id(1), steers.berth(), 0.0);
        f.go(50.0);
        let b = f.all()[0].berth;
        assert!(b.empty && b.velocity == [0.0; 3] && b.bank == 0.0);
    }
}
