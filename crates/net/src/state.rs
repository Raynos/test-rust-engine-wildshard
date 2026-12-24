//! One person at one moment, in 16 bytes. Nothing in it depends on who reads it, so the server packs each
//! person once and copies those bytes to everybody near.
//!
//! | Bits | What |
//! | ---: | --- |
//! | 10 + 3 | number, and how often it was given out before |
//! | 3 + 3 | cell, modulo 8 |
//! | 3 x 16 | the soles of the feet in the cell: 9 mm level, 1 cm up |
//! | 3 x 11 | speed, in sixteenths of a metre a second |
//! | 9 | where the body looks |
//! | 5 + 2 | on a board: leaning into a curve, and how deep in the knees. On foot the 2 are `Moves` |
//! | 1 + 1 | on the ground, on a board |
//! | 4 | who one wants to be |
//! | 6 | how old this is |

use crate::PITCH;
use std::f32::consts::TAU;

/// Metres of the lowest place that can be told. The highest is 655 m above it.
const LOW: f32 = -300.0;
const SPEEDS: f32 = 16.0;
/// Up to here an age is told to the millisecond, and beyond in steps, up to `OLDEST`.
const FINE: u32 = 51;
const COARSE: u32 = 17;
/// Milliseconds. What is as old or older has this age.
pub const OLDEST: u32 = FINE + (63 - FINE) * COARSE;

pub type Packed = [u8; 16];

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

/// What speed and ground don't tell of somebody on foot.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Moves {
    #[default]
    Plain,
    /// In the air by a second jump.
    Again,
    Glides,
    /// Pulls up over an edge.
    Climbs,
}
impl Moves {
    fn told(bits: u32) -> Moves {
        [Moves::Plain, Moves::Again, Moves::Glides, Moves::Climbs][bits as usize & 3]
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct State {
    pub cell: [i32; 2],
    /// Metres from the middle of the cell to the soles of the feet, on a board too.
    pub feet: [f32; 3],
    /// Metres a second.
    pub velocity: [f32; 3],
    /// Where the body looks: 0 is +Z, and a quarter turn is +X.
    pub yaw: f32,
    /// On a board: into a curve to the left, -1, or right, 1; and how deep in the knees, 0 to 1.
    pub bank: f32,
    pub low: f32,
    /// On a board: it hovers over something.
    pub on_ground: bool,
    pub rides: bool,
    /// On foot. On a board it is always plain.
    pub moves: Moves,
    /// Who one wants to be, 0 to 15. Only the pages know what that means.
    pub choice: u8,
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
}

/// Zero for what is no number.
fn whole(v: f32, low: f32, high: f32) -> i32 {
    v.round().clamp(low, high) as i32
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

    /// `age`: milliseconds.
    pub fn pack(&self, id: Id, age: u32) -> Packed {
        let s = self.settled();
        let mut b = Bits(0, 0);
        b.put(u32::from(id.0), 13);
        b.put(s.cell[0] as u32, 3);
        b.put(s.cell[1] as u32, 3);
        let level = |v: f32| whole((v / PITCH + 0.5) * 65536.0, 0.0, 65535.0) as u32;
        b.put(level(s.feet[0]), 16);
        b.put(whole((s.feet[1] - LOW) * 100.0, 0.0, 65535.0) as u32, 16);
        b.put(level(s.feet[2]), 16);
        for v in s.velocity {
            b.put(whole(v * SPEEDS, -1023.0, 1023.0) as u32, 11);
        }
        b.put(
            whole(s.yaw.rem_euclid(TAU) / TAU * 512.0, 0.0, 512.0) as u32,
            9,
        );
        b.put(whole(s.bank * 15.0, -15.0, 15.0) as u32, 5);
        let low = whole(s.low * 3.0, 0.0, 3.0) as u32;
        b.put(if s.rides { low } else { s.moves as u32 }, 2);
        b.put(s.on_ground.into(), 1);
        b.put(s.rides.into(), 1);
        b.put(s.choice.into(), 4);
        b.put(age_out(age), 6);
        b.0.to_le_bytes()
    }

    /// `near`: a cell less than four cells away, since only the last bits of a cell are told. Also returns
    /// whose it is and its age in milliseconds.
    pub fn unpack(from: &Packed, near: [i32; 2]) -> (Id, u32, State) {
        let mut b = Bits(u128::from_le_bytes(*from), 0);
        let id = Id(b.take(13) as u16);
        let cell = near.map(|n| {
            n.wrapping_add(
                (b.take(3) as i32)
                    .wrapping_sub(n)
                    .wrapping_add(4)
                    .rem_euclid(8)
                    - 4,
            )
        });
        let level = |v: u32| (v as f32 / 65536.0 - 0.5) * PITCH;
        let x = level(b.take(16));
        let y = b.take(16) as f32 / 100.0 + LOW;
        let feet = [x, y, level(b.take(16))];
        let mut signed = |bits: u32| ((b.take(bits) << (32 - bits)) as i32 >> (32 - bits)) as f32;
        let velocity = [0; 3].map(|_| signed(11) / SPEEDS);
        let yaw = signed(9) / 512.0 * TAU;
        let bank = signed(5) / 15.0;
        let low = b.take(2);
        let (on_ground, rides) = (b.take(1) == 1, b.take(1) == 1);
        let state = State {
            cell,
            feet,
            velocity,
            yaw,
            bank,
            low: if rides { low as f32 / 3.0 } else { 0.0 },
            on_ground,
            rides,
            moves: Moves::told(if rides { 0 } else { low }),
            choice: b.take(4) as u8,
        };
        (id, age_in(b.take(6)), state)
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
                rides: i % 3 == 0,
                moves: Moves::told(if i % 3 == 0 { 0 } else { i / 3 }),
                choice: (i % 16) as u8,
            };
            let id = Id::new(i as usize % 1024, i / 1024);
            let near = [
                s.cell[0] + r.upto(3.0) as i32,
                s.cell[1] + r.upto(3.0) as i32,
            ];
            let (who, age, t) = State::unpack(&s.pack(id, i % 300), near);
            assert_eq!((who, t.cell, t.choice), (id, s.cell, s.choice));
            assert_eq!(
                (t.on_ground, t.rides, t.moves),
                (s.on_ground, s.rides, s.moves)
            );
            let off = t.from(&s).map(f32::abs);
            assert!(
                off[0] < 0.0045 && off[1] < 0.0051 && off[2] < 0.0045,
                "{off:?}"
            );
            for k in 0..3 {
                assert!((t.velocity[k] - s.velocity[k]).abs() <= 0.5 / SPEEDS + 1e-4);
            }
            let turn = (t.yaw - s.yaw + TAU * 2.5).rem_euclid(TAU) - TAU / 2.0;
            assert!(turn.abs() < 0.0062, "{turn}");
            let low = if s.rides { s.low } else { 0.0 };
            assert!((t.bank - s.bank).abs() < 0.034 && (t.low - low).abs() < 0.168);
            let real = (i % 300).min(OLDEST);
            assert!(age.abs_diff(real) <= COARSE / 2 && (real > FINE || age == real));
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
