//! Crates and barrels that somebody has pushed: how the server tells where they lie, and where a page draws them. A
//! place is that of a thing's middle, in metres of its own zone, and each cell has its own things. What is on a lift or
//! a ferry has its place in that deck's metres: everybody knows where the deck is, and nothing is told while the thing
//! only goes along with it.
//!
//! What lies still isn't told of again, so nothing of this may get lost on the way; whoever could not be told gets it
//! with the next message. A page draws a thing that others push a little in the past, like themselves.

const THINGS: u8 = 131;
/// No cell has more things that are away from home.
pub const MOST_THINGS: usize = 64;
const IS_ALL: u8 = 1;
const HAS_YOURS: u8 = 2;
/// A place goes in steps of so many metres, 24 bits for each axis.
const FINE: f32 = 1.0 / 4096.0;
/// The three smaller parts of a turn are never larger than this.
const SMALL: f32 = std::f32::consts::FRAC_1_SQRT_2;

/// No deck. Of more in one zone, the others carry no things.
const GROUND: u8 = u8::MAX;

/// Where a thing is, and how it is turned: x, y, z, w.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Lies {
    /// The deck that it is on, as `Deck::number`, if any. Then the rest counts in that one's own metres.
    pub on: Option<u8>,
    pub at: [f32; 3],
    pub turn: [f32; 4],
}

impl Lies {
    /// Between this and `to`. A turn takes the shorter way. There is nothing between two decks.
    pub fn mix(&self, to: &Lies, part: f32) -> Lies {
        if self.on != to.on {
            return *self;
        }
        let one = |a: f32, b: f32| a + (b - a) * part;
        let dot: f32 = self.turn.iter().zip(to.turn).map(|(a, b)| a * b).sum();
        let way = if dot < 0.0 { -1.0 } else { 1.0 };
        let turn: [f32; 4] = std::array::from_fn(|i| one(self.turn[i], to.turn[i] * way));
        let long = turn.iter().map(|v| v * v).sum::<f32>().sqrt().max(1e-6);
        Lies {
            on: self.on,
            at: std::array::from_fn(|i| one(self.at[i], to.at[i])),
            turn: turn.map(|v| v / long),
        }
    }
}

/// One thing of a cell, by its number in the zone's list.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Thing {
    pub number: u16,
    pub lies: Lies,
}

impl Thing {
    pub const BYTES: usize = 16;
    fn write(&self, b: &mut [u8]) {
        let l = &self.lies;
        b[..2].copy_from_slice(&self.number.to_le_bytes());
        for (to, v) in b[2..11].as_chunks_mut::<3>().0.iter_mut().zip(l.at) {
            let v = (v / FINE).round().clamp(-8_388_607.0, 8_388_607.0) as i32;
            to.copy_from_slice(&v.to_le_bytes()[..3]);
        }
        // The largest part follows from the others. 10 bits for each of them.
        let most = (1..4).fold(0, |m, i| {
            if l.turn[i].abs() > l.turn[m].abs() {
                i
            } else {
                m
            }
        });
        let way = if l.turn[most] < 0.0 { -1.0 } else { 1.0 };
        let mut bits = most as u32;
        for i in (0..4).filter(|i| *i != most) {
            let v = (l.turn[i] * way / SMALL).clamp(-1.0, 1.0);
            bits = bits << 10 | (v * 511.0 + 511.0).round() as u32;
        }
        b[11..15].copy_from_slice(&bits.to_le_bytes());
        b[15] = l.on.unwrap_or(GROUND);
    }
    fn read(b: &[u8; Thing::BYTES]) -> Thing {
        let at = std::array::from_fn(|i| {
            let k = 2 + 3 * i;
            (i32::from_le_bytes([0, b[k], b[k + 1], b[k + 2]]) >> 8) as f32 * FINE
        });
        let bits = u32::from_le_bytes([b[11], b[12], b[13], b[14]]);
        let (most, mut turn, mut left, mut shift) = ((bits >> 30) as usize, [0.0; 4], 1.0f32, 30);
        for i in (0..4).filter(|i| *i != most) {
            shift -= 10;
            turn[i] = ((bits >> shift & 1023) as f32 - 511.0) / 511.0 * SMALL;
            left -= turn[i] * turn[i];
        }
        turn[most] = left.max(0.0).sqrt();
        Thing {
            number: u16::from_le_bytes([b[0], b[1]]),
            lies: Lies {
                on: (b[15] != GROUND).then_some(b[15]),
                at,
                turn,
            },
        }
    }
}

/// What has moved in a cell since the last message about it.
#[derive(Clone, Copy, Debug)]
pub struct Things<'a> {
    pub cell: [i32; 2],
    /// The server's clock.
    pub time: u32,
    /// The clock of the page that gets this, at the last place of its own that is counted in here. Only while it is
    /// near one of the things.
    pub yours: Option<u32>,
    /// These are all that aren't at home. Whatever else was told of before is there again.
    pub is_all: bool,
    list: &'a [[u8; Thing::BYTES]],
}
impl<'a> Things<'a> {
    const HEAD: usize = 16;
    pub const MOST_BYTES: usize = Things::HEAD + MOST_THINGS * Thing::BYTES;

    /// Returns how many bytes it is. More than `MOST_THINGS` are left out.
    pub fn write(
        to: &mut [u8],
        cell: [i32; 2],
        time: u32,
        yours: Option<u32>,
        is_all: bool,
        list: impl Iterator<Item = Thing>,
    ) -> usize {
        let has_yours = if yours.is_some() { HAS_YOURS } else { 0 };
        to[0] = THINGS;
        to[1] = has_yours | if is_all { IS_ALL } else { 0 };
        to[2..4].fill(0);
        to[4..6].copy_from_slice(&(cell[0] as i16).to_le_bytes());
        to[6..8].copy_from_slice(&(cell[1] as i16).to_le_bytes());
        to[8..12].copy_from_slice(&time.to_le_bytes());
        to[12..16].copy_from_slice(&yours.unwrap_or(0).to_le_bytes());
        let mut len = Things::HEAD;
        for t in list.take(MOST_THINGS) {
            t.write(&mut to[len..]);
            len += Thing::BYTES;
        }
        len
    }
    pub fn read(b: &'a [u8]) -> Option<Things<'a>> {
        let (head, rest) = b.split_at_checked(Things::HEAD)?;
        let (list, left) = rest.as_chunks::<{ Thing::BYTES }>();
        if head[0] != THINGS || !left.is_empty() || list.len() > MOST_THINGS {
            return None;
        }
        let cell = |i: usize| i32::from(i16::from_le_bytes([head[i], head[i + 1]]));
        let time = |i: usize| u32::from_le_bytes([head[i], head[i + 1], head[i + 2], head[i + 3]]);
        Some(Things {
            cell: [cell(4), cell(6)],
            time: time(8),
            yours: (head[1] & HAS_YOURS != 0).then(|| time(12)),
            is_all: head[1] & IS_ALL != 0,
            list,
        })
    }
    pub fn list(&self) -> impl Iterator<Item = Thing> + use<'a> {
        self.list.iter().map(Thing::read)
    }
}

/// Milliseconds that a thing which others push is drawn in the past at the least: as much as they are themselves.
const LATE_MS: f64 = 150.0;
const LATEST_MS: f64 = 400.0;
/// That much more than the last messages took.
const SPARE_MS: f64 = 60.0;
/// How fast it is forgotten that one took long, in milliseconds a second.
const FORGETS: f64 = 20.0;
/// What wasn't told of lay still until so many milliseconds before the next word.
const TICK_MS: f64 = crate::TICK_MS as f64;
const KEPT: usize = 12;

struct Track {
    number: u16,
    /// Oldest first, on the server's clock.
    moments: [(f64, Lies); KEPT],
    many: usize,
}

/// The things of one cell, as a page knows them.
#[derive(Default)]
pub struct Yard {
    cell: Option<[i32; 2]>,
    tracks: Vec<Track>,
    /// The time of the last message, the page's own in it, and how long it took of late.
    time: f64,
    yours: Option<f64>,
    took: f64,
}

/// Where a thing is for a page.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Seen {
    pub number: usize,
    /// As late as others are drawn.
    pub late: Lies,
    /// As the server has it since the last message.
    pub last: Lies,
    /// It moves, or has only just stopped.
    pub moves: bool,
}

impl Yard {
    pub fn cell(&self) -> Option<[i32; 2]> {
        self.cell
    }
    pub fn clear(&mut self) {
        *self = Self::default();
    }
    /// The page's own clock at the last place of its own that the server has counted in, if it is near the things.
    pub fn yours(&self) -> Option<f64> {
        self.yours
    }

    /// `now`: the server's clock when it came, and `own` the page's.
    pub fn hear(&mut self, said: &Things, now: f64, own: f64) {
        let time = f64::from(said.time);
        if self.cell != Some(said.cell) {
            let took = self.took;
            *self = Yard {
                cell: Some(said.cell),
                took,
                ..Self::default()
            };
        } else if time < self.time {
            return;
        } else if said.is_all {
            let listed = |t: &Track| said.list().any(|s| s.number == t.number);
            self.tracks.retain(listed);
        }
        let passed = (time - self.time).clamp(0.0, 1000.0) / 1000.0;
        self.took = (now - time).max(self.took - FORGETS * passed).max(0.0);
        self.time = time;
        // The page's clock runs over after 49 days, so only the difference counts.
        self.yours = said
            .yours
            .map(|y| own - f64::from((own as u64 as u32).wrapping_sub(y) as i32));
        for t in said.list() {
            let known = self.tracks.iter_mut().position(|k| k.number == t.number);
            let i = known.unwrap_or_else(|| {
                self.tracks.push(Track {
                    number: t.number,
                    moments: [(time, t.lies); KEPT],
                    many: 0,
                });
                self.tracks.len() - 1
            });
            self.tracks[i].hear(time, t.lies);
        }
    }

    /// All that aren't at home, at `now` on the server's clock.
    pub fn seen(&self, now: f64) -> impl Iterator<Item = Seen> + '_ {
        let at = now - (self.took + SPARE_MS).clamp(LATE_MS, LATEST_MS);
        self.tracks.iter().map(move |t| Seen {
            number: t.number.into(),
            late: t.at(at),
            last: t.last().1,
            moves: at < t.last().0 + TICK_MS,
        })
    }
}

impl Track {
    fn last(&self) -> (f64, Lies) {
        self.moments[self.many.max(1) - 1]
    }
    fn hear(&mut self, time: f64, lies: Lies) {
        if self.many > 0 {
            let (last, was) = self.last();
            if time <= last {
                return;
            }
            if time - last > 1.5 * TICK_MS {
                self.put(time - TICK_MS, was);
            }
        }
        self.put(time, lies);
    }
    fn put(&mut self, time: f64, lies: Lies) {
        if self.many == KEPT {
            self.moments.rotate_left(1);
            self.many -= 1;
        }
        self.moments[self.many] = (time, lies);
        self.many += 1;
    }
    fn at(&self, time: f64) -> Lies {
        let known = &self.moments[..self.many.max(1)];
        let next = known.partition_point(|m| m.0 <= time);
        let Some(before) = next.checked_sub(1).map(|i| known[i]) else {
            return known[0].1;
        };
        let Some(after) = known.get(next) else {
            return before.1;
        };
        let part = (time - before.0) / (after.0 - before.0);
        before.1.mix(&after.1, part as f32)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lies(x: f32) -> Lies {
        Lies {
            on: None,
            at: [x, -11.25, 200.0],
            turn: [0.0, 0.6, 0.0, 0.8],
        }
    }
    fn told(time: u32, is_all: bool, list: &[Thing]) -> Vec<u8> {
        let mut b = vec![0; Things::MOST_BYTES];
        let len = Things::write(
            &mut b,
            [-3, 40],
            time,
            Some(7),
            is_all,
            list.iter().copied(),
        );
        b.truncate(len);
        b
    }

    #[test]
    fn a_message_comes_back() {
        let mut list = Vec::new();
        for i in 0..MOST_THINGS as u16 {
            // All around, so that each part is the largest once.
            let a = f32::from(i) * 0.7;
            let turn = [
                a.sin() * 0.5,
                a.cos() * 0.5,
                (a * 2.0).sin(),
                (a * 3.0).cos(),
            ];
            let long = turn.iter().map(|v| v * v).sum::<f32>().sqrt();
            let turn = turn.map(|v| v / long);
            let at = [-281.0 + a, 0.5 * a, 280.9];
            list.push(Thing {
                number: i,
                lies: Lies {
                    on: (i % 3 > 0).then_some(i as u8),
                    at,
                    turn,
                },
            });
        }
        let b = told(9, true, &list);
        assert_eq!(b.len(), Things::MOST_BYTES);
        let back = Things::read(&b).unwrap();
        assert_eq!(
            (back.cell, back.time, back.yours, back.is_all),
            ([-3, 40], 9, Some(7), true)
        );
        for (a, b) in list.iter().zip(back.list()) {
            assert_eq!(a.number, b.number);
            let (a, b) = (a.lies, b.lies);
            assert!(
                a.at.iter().zip(b.at).all(|(a, b)| (a - b).abs() < 2e-4),
                "{a:?} {b:?}"
            );
            let dot: f32 = a.turn.iter().zip(b.turn).map(|(a, b)| a * b).sum();
            assert!(dot.abs() > 0.999_99, "{a:?} {b:?}");
        }
        for cut in 0..b.len() {
            assert!(Things::read(&b[..cut]).is_none_or(|t| t.list().count() < MOST_THINGS));
        }
        assert!(Things::read(&b[..17]).is_none() && crate::News::read(&b).is_none());
    }

    #[test]
    fn what_starts_after_a_rest_does_not_creep_there() {
        let mut y = Yard::default();
        let hear = |y: &mut Yard, time: u32, x: f32| {
            let b = told(
                time,
                time == 0,
                &[Thing {
                    number: 5,
                    lies: lies(x),
                }],
            );
            y.hear(&Things::read(&b).unwrap(), f64::from(time) + 10.0, 0.0);
        };
        hear(&mut y, 0, 1.0);
        // It lay still for 10 s, and then goes 2 m/s.
        for i in 0..5 {
            hear(&mut y, 10_000 + i * 50, 1.1 + i as f32 * 0.1);
        }
        let x = |now: f64| {
            let s = y.seen(now).next().unwrap();
            (s.late.at[0], s.last.at[0], s.moves)
        };
        assert_eq!(x(10_050.0).0, 1.0);
        assert!((x(10_125.0).0 - 1.05).abs() < 1e-3);
        assert!((x(10_250.0).0 - 1.3).abs() < 1e-3);
        assert!((x(10_300.0).1 - 1.5).abs() < 1e-3 && x(10_300.0).2);
        assert!((x(11_000.0).0 - 1.5).abs() < 1e-3 && !x(11_000.0).2);
    }

    #[test]
    fn a_list_of_all_sends_the_rest_home() {
        let mut y = Yard::default();
        let two = [1, 2].map(|number| Thing {
            number,
            lies: lies(1.0),
        });
        y.hear(
            &Things::read(&told(0, true, &two)).unwrap(),
            0.0,
            5_000_000_000.0,
        );
        assert_eq!(y.seen(500.0).count(), 2);
        // The page's clock has run over once, and is 7 again a little later.
        let b = told(1000, false, &[]);
        y.hear(&Things::read(&b).unwrap(), 1000.0, 4_294_967_296.0 + 30.0);
        assert_eq!(
            (y.yours(), y.seen(1100.0).count()),
            (Some(4_294_967_296.0 + 7.0), 2)
        );
        y.hear(
            &Things::read(&told(2000, true, &two[1..])).unwrap(),
            2000.0,
            0.0,
        );
        assert_eq!(y.seen(2000.0).map(|s| s.number).collect::<Vec<_>>(), [2]);
        assert_eq!(y.cell(), Some([-3, 40]));
        // An old one that came late.
        y.hear(&Things::read(&told(1500, true, &[])).unwrap(), 2001.0, 0.0);
        assert_eq!(y.seen(2000.0).count(), 1);
    }
}
