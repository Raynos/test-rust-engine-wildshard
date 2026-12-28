//! One person at one moment, in 18 bytes, 8 more while something carries them, and 9 more while a ship of theirs waits
//! somewhere. Nothing in it depends on who reads it, so the server packs each person once and copies those bytes to
//! everybody near.
//!
//! | Bits | What |
//! | ---: | --- |
//! | 10 + 3 | number, and how often it was given out before |
//! | 3 + 3 | cell, modulo 8 |
//! | 48 | the soles of the feet in the cell, to 1 cm, and from [`LOWEST`] to [`HIGHEST`] |
//! | 3 x 11 | speed, in sixteenths of a metre a second |
//! | 9 | where the body looks |
//! | 1 | on the ground |
//! | 4 | what the body does |
//! | 4 | what they ride |
//! | 4 + 7 | who one wants to be, its last seven bits beside the ship that waits |
//! | 6 | how old this is |
//! | 5 + 2 | riding: leaning into a curve, and how deep in the knees |
//! | 1 | on a deck, and then also: |
//! | 16 | which one |
//! | 3 x 13 | the feet from its middle, by its own axes: 2.5 cm |
//! | 9 | how it is turned |
//! | 1 of 8 | has a ship that waits, and then also: |
//! | 3 + 3, 48 | where, like themselves |
//! | 12 | how it is turned |

use crate::PITCH;
use crate::fleet::Left;
use std::f32::consts::TAU;

/// Metres of the lowest place that can be told, and of the highest.
pub const LOWEST: f32 = -300.0;
pub const HIGHEST: f32 = LOWEST + (UPS - 1) as f32 * 0.01;
/// Steps of 1 cm across a cell, and as many upwards as 48 bits have room for beside two of those.
const LEVELS: u64 = 56_250;
const UPS: u64 = (1 << 48) / (LEVELS * LEVELS);
const _: () = assert!(LEVELS as f32 * 0.01 == PITCH);
const SPEEDS: f32 = 16.0;
/// Steps in a metre on a deck, and the most of them to each side: 102 m. the longest, a whale, is 94 m to its tail.
const ON_DECK: f32 = 40.0;
const DECK_ENDS: f32 = 4095.0;
/// Up to here an age is told to the millisecond, and beyond in steps, up to `OLDEST`.
const FINE: u32 = 51;
const COARSE: u32 = 17;
/// Milliseconds. What is as old or older has this age.
pub const OLDEST: u32 = FINE + (63 - FINE) * COARSE;

const SHORT: usize = 18;
const DECK: usize = 8;
const WAITS: usize = 9;
const LONG: usize = SHORT + DECK + WAITS;
/// In the byte before the last of the first ones: a deck comes, too.
const CARRIED: u8 = 1 << 7;
/// In the last one, whose other bits are part of the choice: and a ship that waits.
const HAS_LEFT: u8 = 1;

/// The bytes of one person.
#[derive(Clone, Copy, Debug)]
pub struct Packed {
    bytes: [u8; LONG],
    len: usize,
}
impl Packed {
    /// The most that one takes.
    pub const MOST: usize = LONG;
    pub const NONE: Packed = Packed {
        bytes: [0; LONG],
        len: 0,
    };
    pub fn bytes(&self) -> &[u8] {
        &self.bytes[..self.len]
    }
    /// The first person in a row of them, and what comes after.
    pub fn first(b: &[u8]) -> Option<(Packed, &[u8])> {
        let has = |at: usize, bit: u8| Some(b.get(at)? & bit != 0);
        let deck = if has(SHORT - 2, CARRIED)? { DECK } else { 0 };
        let waits = if has(SHORT - 1, HAS_LEFT)? { WAITS } else { 0 };
        let len = SHORT + deck + waits;
        let (own, rest) = b.split_at_checked(len)?;
        let mut bytes = [0; LONG];
        bytes[..len].copy_from_slice(own);
        Some((Packed { bytes, len }, rest))
    }
}

/// A person's number and how often it was given out before, in 13 bits. Nobody else has the same for a while.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Id(pub u16);

impl Id {
    pub fn new(number: usize, times: u32) -> Id {
        Id((number & 1023) as u16 | ((times & 7) as u16) << 10)
    }
    pub fn number(self) -> usize {
        usize::from(self.0 & 1023)
    }
}

/// What the body does, as far as speed and ground don't tell it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Stance {
    /// Stands, walks, jumps, falls or rides.
    #[default]
    Plain,
    /// In the air by a second jump.
    Again,
    Glides,
    /// Pulls up over an edge. The body looks at the wall.
    Climbs,
    /// On top of the water, and under it.
    Swims,
    Dives,
    /// Lifts an arm and waves, standing, walking or riding.
    Waves,
}
impl Stance {
    /// Three bits tell of them, so there is room for one more.
    const ALL: [Stance; 7] = [
        Stance::Plain,
        Stance::Again,
        Stance::Glides,
        Stance::Climbs,
        Stance::Swims,
        Stance::Dives,
        Stance::Waves,
    ];
    /// A new one, from a page that knows more, looks plain.
    fn told(n: u32) -> Stance {
        Stance::ALL.get(n as usize).copied().unwrap_or_default()
    }
    /// Without ground under them they fall.
    pub fn falls(self) -> bool {
        matches!(self, Stance::Plain | Stance::Again | Stance::Waves)
    }
}

/// Something that moves and carries people: a lift, a ferry.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Deck {
    /// Which one of the zone in `State::cell`.
    pub number: u16,
    /// The feet from its middle, by its own axes. Everybody has it somewhere else at the same moment, by as much as
    /// their clocks and the way there take. On it everybody stands where they stand.
    pub feet: [f32; 3],
    /// Radians by which it is turned, as `State::yaw` counts.
    pub turn: f32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct State {
    pub cell: [i32; 2],
    /// Metres from the middle of the cell to the soles of the feet, on a board or a mount, too.
    pub feet: [f32; 3],
    /// Metres a second, by themselves: without what carries them.
    pub velocity: [f32; 3],
    /// Where the body looks: 0 is +Z, and a quarter turn is +X.
    pub yaw: f32,
    /// Riding: into a curve to the left, -1, or right, 1; and how deep in the knees, 0 to 1.
    pub bank: f32,
    pub low: f32,
    /// On a board: it hovers over something.
    pub on_ground: bool,
    pub stance: Stance,
    /// What they ride, 1 to `heroes::MOST_RIDES`, and 0 on foot. Only the pages know what that means.
    pub rides: u8,
    /// Who one wants to be, 0 to `MOST_HEROES`: 0 is whoever the zone has, and else 1 + the place in the world's list
    /// (`crate::heroes`). Only the pages know what that means.
    pub choice: u16,
    pub deck: Option<Deck>,
    /// Their flying ship, while they aren't at its helm.
    pub left: Option<Left>,
}

struct Bits(u128, u32);
impl Bits {
    fn put(&mut self, value: u32, bits: u32) {
        self.0 |= u128::from(value & ((1 << bits) - 1)) << self.1;
        self.1 += bits;
    }
    fn take(&mut self, bits: u32) -> u32 {
        let v = self.0 as u32 & ((1 << bits) - 1);
        self.0 >>= bits;
        v
    }
    fn signed(&mut self, bits: u32) -> f32 {
        ((self.take(bits) << (32 - bits)) as i32 >> (32 - bits)) as f32
    }
    /// A settled place, in 54 bits.
    fn place(&mut self, cell: [i32; 2], feet: [f32; 3]) {
        self.put(cell[0] as u32, 3);
        self.put(cell[1] as u32, 3);
        let level = |v: f32| step((v / PITCH + 0.5) * LEVELS as f32, LEVELS);
        let up = step((feet[1] - LOWEST) * 100.0, UPS);
        let all = (up * LEVELS + level(feet[0])) * LEVELS + level(feet[2]);
        self.put(all as u32 & 0xff_ffff, 24);
        self.put((all >> 24) as u32, 24);
    }
    fn placed(&mut self, near: [i32; 2]) -> ([i32; 2], [f32; 3]) {
        let cell = near.map(|n| {
            let by = (self.take(3) as i32).wrapping_sub(n).wrapping_add(4);
            n.wrapping_add(by.rem_euclid(8) - 4)
        });
        let all = u64::from(self.take(24)) | u64::from(self.take(24)) << 24;
        let level = |v: u64| ((v % LEVELS) as f32 / LEVELS as f32 - 0.5) * PITCH;
        let up = all / (LEVELS * LEVELS);
        (cell, [level(all / LEVELS), up as f32 / 100.0 + LOWEST, level(all)])
    }
}

/// The nearest of so many steps, and the first for what is no number.
fn step(v: f32, steps: u64) -> u64 {
    whole(v, 0.0, (steps - 1) as f32) as u64
}

/// Zero for what is no number.
fn whole(v: f32, low: f32, high: f32) -> i32 {
    v.round().clamp(low, high) as i32
}
fn angle(v: f32) -> u32 {
    whole(v.rem_euclid(TAU) / TAU * 512.0, 0.0, 512.0) as u32
}

/// Seen from above, `v` turned so that who looked along 0 looks along `by`.
pub(crate) fn turn(v: [f32; 3], by: f32) -> [f32; 3] {
    let (sin, cos) = by.sin_cos();
    [v[0] * cos + v[2] * sin, v[1], v[2] * cos - v[0] * sin]
}

impl State {
    /// The same place, counted from the middle of the cell that it lies in.
    pub fn settled(mut self) -> State {
        for (c, axis) in [(0, 0), (1, 2)] {
            let steps = (self.feet[axis] / PITCH).round();
            self.cell[c] = self.cell[c].saturating_add(steps as i32);
            self.feet[axis] -= steps * PITCH;
        }
        self
    }

    /// Metres to another place: level by cells, so near ones are exact however far out they are.
    pub fn from(&self, other: &State) -> [f32; 3] {
        let far = |c: usize| self.cell[c].wrapping_sub(other.cell[c]) as f32 * PITCH;
        [
            far(0) + (self.feet[0] - other.feet[0]),
            self.feet[1] - other.feet[1],
            far(1) + (self.feet[2] - other.feet[2]),
        ]
    }

    /// `age`: milliseconds. A deck of another cell than the feet are in, or one that is too large, isn't told of.
    pub fn pack(&self, id: Id, age: u32) -> Packed {
        let s = self.settled();
        let fits = |d: &Deck| d.feet.iter().all(|v| (v * ON_DECK).abs() <= DECK_ENDS);
        let deck = s.deck.filter(|d| s.cell == self.cell && fits(d));
        let mut b = Bits(0, 0);
        b.put(u32::from(id.0), 13);
        b.place(s.cell, s.feet);
        for v in s.velocity {
            b.put(whole(v * SPEEDS, -1023.0, 1023.0) as u32, 11);
        }
        b.put(angle(s.yaw), 9);
        b.put(s.on_ground.into(), 1);
        b.put(s.stance as u32, 3);
        b.put(s.rides.into(), 5);
        // Its other seven bits are in the last byte.
        b.put(s.choice.into(), 4);
        b.put(age_out(age), 6);
        let mut bytes = [0; LONG];
        bytes[..16].copy_from_slice(&b.0.to_le_bytes());
        let mut b = Bits(0, 0);
        b.put(whole(s.bank * 15.0, -15.0, 15.0) as u32, 5);
        b.put(whole(s.low * 3.0, 0.0, 3.0) as u32, 2);
        bytes[16] = b.0 as u8;
        bytes[SHORT - 1] = ((s.choice >> 4) as u8 & 127) << 1;
        let mut len = SHORT;
        if let Some(d) = deck {
            bytes[SHORT - 2] |= CARRIED;
            let mut b = Bits(0, 0);
            b.put(d.number.into(), 16);
            for v in d.feet {
                b.put(whole(v * ON_DECK, -DECK_ENDS, DECK_ENDS) as u32, 13);
            }
            b.put(angle(d.turn), 9);
            bytes[len..len + DECK].copy_from_slice(&(b.0 as u64).to_le_bytes());
            len += DECK;
        }
        if let Some(l) = s.left {
            bytes[SHORT - 1] |= HAS_LEFT;
            let at = State {
                cell: l.cell,
                feet: l.feet,
                ..State::default()
            };
            let at = at.settled();
            let mut b = Bits(0, 0);
            b.place(at.cell, at.feet);
            b.put(
                whole(l.yaw.rem_euclid(TAU) / TAU * 4096.0, 0.0, 4096.0) as u32,
                12,
            );
            bytes[len..len + WAITS].copy_from_slice(&b.0.to_le_bytes()[..WAITS]);
            len += WAITS;
        }
        Packed { bytes, len }
    }

    /// `near`: a cell less than four cells away, since only the last bits of a cell are told. Also returns
    /// whose it is and its age in milliseconds.
    pub fn unpack(from: &Packed, near: [i32; 2]) -> (Id, u32, State) {
        let word =
            |at: usize| u64::from_le_bytes(from.bytes[at..at + 8].try_into().unwrap_or([0; 8]));
        let mut b = Bits(u128::from(word(0)) | u128::from(word(8)) << 64, 0);
        let id = Id(b.take(13) as u16);
        let (cell, feet) = b.placed(near);
        let velocity = [0; 3].map(|_| b.signed(11) / SPEEDS);
        let yaw = b.signed(9) / 512.0 * TAU;
        let on_ground = b.take(1) == 1;
        let stance = Stance::told(b.take(3));
        let (rides, choice) = (b.take(5) as u8, b.take(4) as u16);
        let choice = choice | u16::from(from.bytes[SHORT - 1] >> 1) << 4;
        let age = age_in(b.take(6));
        let mut b = Bits(from.bytes[16].into(), 0);
        let (bank, low) = (b.signed(5) / 15.0, b.take(2) as f32 / 3.0);
        let deck = (from.bytes[SHORT - 2] & CARRIED != 0).then(|| {
            let mut b = Bits(word(SHORT).into(), 0);
            Deck {
                number: b.take(16) as u16,
                feet: [0; 3].map(|_| b.signed(13) / ON_DECK),
                turn: b.signed(9) / 512.0 * TAU,
            }
        });
        let left = (from.bytes[SHORT - 1] & HAS_LEFT != 0).then(|| {
            let mut all = [0; 16];
            all[..WAITS].copy_from_slice(&from.bytes[from.len - WAITS..from.len]);
            let mut b = Bits(u128::from_le_bytes(all), 0);
            let (cell, feet) = b.placed(near);
            Left {
                cell,
                feet,
                yaw: b.signed(12) / 4096.0 * TAU,
            }
        });
        let state = State {
            cell,
            feet,
            velocity,
            yaw,
            bank,
            low,
            on_ground,
            stance,
            rides,
            choice,
            deck,
            left,
        };
        (id, age, state)
    }
}

fn age_out(age: u32) -> u32 {
    match age {
        0..=FINE => age,
        _ => (FINE + (age - FINE + COARSE / 2) / COARSE).min(63),
    }
}
fn age_in(told: u32) -> u32 {
    told.min(FINE) + told.saturating_sub(FINE) * COARSE
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The same numbers every time.
    pub struct Rng(u32);
    impl Rng {
        fn next(&mut self) -> f32 {
            self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (self.0 >> 8) as f32 / (1 << 24) as f32
        }
        fn upto(&mut self, most: f32) -> f32 {
            (self.next() * 2.0 - 1.0) * most
        }
    }

    #[test]
    fn everything_comes_back_as_near_as_the_bits_allow() {
        let mut r = Rng(7);
        for i in 0..20_000u32 {
            let s = State {
                cell: [r.upto(40.0) as i32, r.upto(40.0) as i32],
                feet: [r.upto(281.0), r.upto(299.0), r.upto(281.0)],
                velocity: [r.upto(60.0), r.upto(60.0), r.upto(60.0)],
                yaw: r.upto(7.0),
                bank: r.upto(1.0),
                low: r.next(),
                on_ground: i % 2 == 0,
                rides: (i / 5 % 32) as u8,
                stance: Stance::told(i / 7 % 6),
                deck: (i % 4 == 0).then(|| Deck {
                    number: (i * 13) as u16,
                    feet: [r.upto(102.0), r.upto(102.0), r.upto(102.0)],
                    turn: r.upto(7.0),
                }),
                choice: (i * 37 % 2048) as u16,
                left: (i % 3 == 0).then(|| Left {
                    cell: [r.upto(2.0) as i32, r.upto(2.0) as i32],
                    feet: [r.upto(281.0), r.upto(299.0), r.upto(281.0)],
                    yaw: r.upto(7.0),
                }),
            };
            // Nobody is further from their ship than the bits can tell.
            let s = State {
                left: s.left.map(|l| Left {
                    cell: [s.cell[0] + l.cell[0], s.cell[1] + l.cell[1]],
                    ..l
                }),
                ..s
            };
            let id = Id::new(i as usize % 1024, i / 1024);
            let near = [
                s.cell[0] + r.upto(2.0) as i32,
                s.cell[1] + r.upto(2.0) as i32,
            ];
            let (who, age, t) = State::unpack(&s.pack(id, i % 300), near);
            assert_eq!((who, t.cell, t.choice), (id, s.cell, s.choice));
            assert_eq!(
                (t.on_ground, t.stance, t.rides),
                (s.on_ground, s.stance, s.rides)
            );
            let off = t.from(&s).map(f32::abs);
            assert!(
                off.iter().all(|o| *o < 0.0051),
                "{off:?}"
            );
            for k in 0..3 {
                assert!((t.velocity[k] - s.velocity[k]).abs() <= 0.5 / SPEEDS + 1e-4);
            }
            let turn = (t.yaw - s.yaw + TAU * 2.5).rem_euclid(TAU) - TAU / 2.0;
            assert!(turn.abs() < 0.0062, "{turn}");
            assert!((t.bank - s.bank).abs() < 0.034 && (t.low - s.low).abs() < 0.168);
            let turns = |a: f32, b: f32| (a - b + TAU * 2.5).rem_euclid(TAU) - TAU / 2.0;
            assert_eq!(t.deck.is_some(), s.deck.is_some());
            if let (Some(t), Some(s)) = (t.deck, s.deck) {
                let off = (0..3).map(|k| (t.feet[k] - s.feet[k]).abs());
                assert!(t.number == s.number && off.fold(0.0, f32::max) < 0.0127);
                assert!(turns(t.turn, s.turn).abs() < 0.0062);
            }
            assert_eq!(t.left.is_some(), s.left.is_some());
            if let (Some(t), Some(s)) = (t.left, s.left) {
                let off = (0..3).map(|k| (t.feet[k] - s.feet[k]).abs());
                assert!(t.cell == s.cell && off.fold(0.0, f32::max) < 0.0051);
                assert!(turns(t.yaw, s.yaw).abs() < 0.0008);
            }
            let real = (i % 300).min(OLDEST);
            assert!(age.abs_diff(real) <= COARSE / 2 && (real > FINE || age == real));
        }
    }

    #[test]
    fn every_height_that_a_zone_may_have_is_told_wherever_somebody_stands() {
        assert!((589.0..590.0).contains(&HIGHEST), "{HIGHEST}");
        let told = |feet: [f32; 3]| {
            let s = State { feet, ..State::default() };
            State::unpack(&s.pack(Id::new(1, 0), 0), [0, 0]).2.feet
        };
        for y in [LOWEST, -299.0, 0.0, 320.0, 355.4, 400.0, HIGHEST] {
            for (x, z) in [(-281.24, 281.24), (281.24, -281.24), (0.0, 0.0), (17.123, -200.777)] {
                let is = told([x, y, z]);
                assert!((0..3).all(|k| (is[k] - [x, y, z][k]).abs() < 0.0051), "{x} {y} {z}: {is:?}");
            }
        }
        // Past the ends one stands at the end.
        for (y, end) in [(900.0, HIGHEST), (-900.0, LOWEST)] {
            let is = told([0.0, y, 0.0])[1];
            assert!((is - end).abs() < 0.0051, "{is}, not {end}");
        }
    }

    #[test]
    fn a_place_over_the_edge_of_a_cell_is_in_the_next_one() {
        let s = State {
            cell: [7, -40],
            feet: [281.249, 1.0, -290.0],
            ..State::default()
        };
        let (_, _, t) = State::unpack(&s.pack(Id(0), 0), [8, -40]);
        assert!(t.from(&s).iter().all(|d| d.abs() < 0.02), "{t:?}");
        assert_eq!(t.cell[1], -41);
    }

    #[test]
    fn a_deck_that_cant_be_told_leaves_them_in_the_world() {
        let on = |cell_x: f32, x: f32| State {
            feet: [cell_x, 0.0, 0.0],
            deck: Some(Deck {
                feet: [x, 0.0, 0.0],
                ..Deck::default()
            }),
            ..State::default()
        };
        let deck = |s: State| {
            let p = s.pack(Id(0), 0);
            let (first, rest) = Packed::first(p.bytes()).unwrap();
            assert!(rest.is_empty());
            State::unpack(&first, [0, 0]).2.deck
        };
        assert!(deck(on(280.0, 101.0)).is_some());
        assert!(deck(on(282.0, 101.0)).is_none(), "of the next cell");
        assert!(deck(on(280.0, 103.0)).is_none(), "too large");
        assert!(deck(on(280.0, f32::NAN)).is_none());
    }

    #[test]
    fn what_is_no_number_does_no_harm() {
        let n = f32::NAN;
        let s = State {
            feet: [n, f32::INFINITY, -1e30],
            velocity: [n; 3],
            yaw: n,
            bank: n,
            low: n,
            ..State::default()
        };
        let (_, _, t) = State::unpack(&s.pack(Id(3), u32::MAX), [0, 0]);
        assert!(
            t.feet
                .iter()
                .chain(&t.velocity)
                .chain([&t.yaw, &t.bank, &t.low])
                .all(|v| v.is_finite())
        );
    }
}
