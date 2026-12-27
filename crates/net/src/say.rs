//! The messages about people and time; [`crate::things`] has the one about crates. All numbers are little-endian, and all times are milliseconds on the teller's own clock.
//! Whoever gets a message that they can't read gets `None`, whatever is in it.

use crate::state::{Id, Packed, State};
use crate::{MOST_SEEN, RELEASE, VERSION};

const HELLO: u8 = 0;
const WALKS: u8 = 1;
const WATCHES: u8 = 2;
const ASK: u8 = 3;
const WELCOME: u8 = 128;
const NEWS: u8 = 129;
const ANSWER: u8 = 130;

pub(crate) fn u16_at(b: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_le_bytes(b.get(at..at + 2)?.try_into().ok()?))
}
fn u32_at(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?))
}

/// The first word of a page.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hello {
    pub version: u8,
    pub release: u32,
    /// `heroes::print` of the world's list. 0: whoever says this knows of none.
    pub heroes: u32,
}
impl Hello {
    /// What everybody says who was built together with this and has no list of heroes.
    pub const OURS: Hello = Hello {
        version: VERSION,
        release: RELEASE,
        heroes: 0,
    };
    pub const BYTES: usize = 10;
    pub fn with(heroes: u32) -> Hello {
        Hello { heroes, ..Hello::OURS }
    }
    /// Whether two of them understand each other. Who knows of no list takes the other's.
    pub fn fits(self, other: Hello) -> bool {
        let known = self.heroes == 0 || other.heroes == 0 || self.heroes == other.heroes;
        known && (self.version, self.release) == (other.version, other.release)
    }
    pub fn write(self) -> [u8; Hello::BYTES] {
        let [a, b, c, d] = self.release.to_le_bytes();
        let [e, f, g, h] = self.heroes.to_le_bytes();
        [HELLO, self.version, a, b, c, d, e, f, g, h]
    }
    pub fn read(b: &[u8]) -> Option<Hello> {
        match *b {
            [HELLO, version, a, b, c, d, e, f, g, h] => {
                let release = u32::from_le_bytes([a, b, c, d]);
                let heroes = u32::from_le_bytes([e, f, g, h]);
                Some(Hello { version, release, heroes })
            }
            // Until version 6 it said nothing of the heroes, and until version 5 only its version.
            [HELLO, version, a, b, c, d] => {
                let release = u32::from_le_bytes([a, b, c, d]);
                Some(Hello { version, release, heroes: 0 })
            }
            [HELLO, version] => Some(Hello { version, release: 0, heroes: 0 }),
            _ => None,
        }
    }
}

/// Why the server ends a line: a WebSocket's number for it, and a word for whoever reads it there.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Why {
    pub code: u16,
    pub word: &'static str,
}
impl Why {
    const fn of(code: u16, word: &'static str) -> Why {
        Why { code, word }
    }
    /// `web/live.js` knows these by their numbers.
    pub const OTHER_RELEASE: Why = Why::of(4001, "another release: load the page again");
    pub const FULL: Why = Why::of(4002, "full: as many people are here as there is room for");
    /// It comes back in a moment, and the page may ask again soon.
    pub const RESTARTS: Why = Why::of(4003, "the server starts again");
    pub const NOT_OURS: Why = Why::of(1002, "no page of ours says that");
    pub const TOO_MANY: Why = Why::of(1008, "too many messages");
    pub const TOO_LARGE: Why = Why::of(1009, "a message is too large");
}

/// A page wants to know what time it is, and says what its own clock shows. It asks at any moment between two ticks:
/// else each would wait equally long until the server reads it, and that would look like a long way there.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ask {
    pub sent: f64,
}
impl Ask {
    /// `web/live.js` writes it, just before it goes: this, and then `sent`.
    pub const KIND: u8 = ASK;
    pub const BYTES: usize = 9;
    pub fn write(self) -> [u8; Ask::BYTES] {
        let mut b = [ASK; Ask::BYTES];
        b[1..].copy_from_slice(&self.sent.to_le_bytes());
        b
    }
    pub fn read(b: &[u8]) -> Option<Ask> {
        let [ASK, sent @ ..] = b else { return None };
        let sent = f64::from_le_bytes(sent.try_into().ok()?);
        sent.is_finite().then_some(Ask { sent })
    }
}

/// The server's clock when it read an [`Ask`], and what that said.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Answer {
    pub time: u32,
    pub sent: f64,
}
impl Answer {
    /// `web/live.js` reads it, for how long a way there and back takes: this, `time`, and then `sent`.
    pub const KIND: u8 = ANSWER;
    pub const BYTES: usize = 13;
    pub fn write(self) -> [u8; Answer::BYTES] {
        let mut b = [ANSWER; Answer::BYTES];
        b[1..5].copy_from_slice(&self.time.to_le_bytes());
        b[5..].copy_from_slice(&self.sent.to_le_bytes());
        b
    }
    pub fn read(b: &[u8]) -> Option<Answer> {
        let [ANSWER, rest @ ..] = b else { return None };
        let (time, sent) = rest.split_at_checked(4)?;
        let sent = f64::from_le_bytes(sent.try_into().ok()?);
        let time = u32_at(time, 0)?;
        sent.is_finite().then_some(Answer { time, sent })
    }
}

/// The server's answer. With another version than one's own there is nothing more to say.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Welcome {
    pub version: u8,
    pub id: Id,
}
impl Welcome {
    pub fn write(self) -> [u8; 4] {
        let [a, b] = self.id.0.to_le_bytes();
        [WELCOME, self.version, a, b]
    }
    pub fn read(b: &[u8]) -> Option<Welcome> {
        let id = Id(u16_at(b, 2)?);
        (b.len() == 4 && b[0] == WELCOME).then_some(Welcome { version: b[1], id })
    }
    pub fn fits(self) -> bool {
        self.version == VERSION
    }
}

/// Where one is, `TICK_MS` after the last.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Mine {
    /// Only looks on, from a camera. Nobody sees them.
    pub watches: bool,
    /// The last bits of `News::time` in the last news that came. So the server knows how much is still on
    /// its way, and sends no more to somebody who doesn't get it.
    pub heard: u16,
    pub time: u32,
    pub state: State,
    /// Metres a second along x and z that they mean to go, as long as there is something near that they may push. Who
    /// pushes is slower than that.
    pub goes: Option<[f32; 2]>,
    /// Goes up when the page has lost what it knew, since it slept or the line was new. Then it hears again of all that
    /// is told only once: of crates and of names.
    pub begun: u8,
}
impl Mine {
    const HEAD: usize = 12;
    pub const MOST_BYTES: usize = Mine::HEAD + Packed::MOST + 2;
    /// `goes` in steps of so many metres a second: up to 16.
    const PACE: f32 = 1.0 / 8.0;
    /// Into the front of `b`, and gives how many bytes it is.
    pub fn write(&self, b: &mut [u8; Mine::MOST_BYTES]) -> usize {
        let s = self.state.settled();
        // A deck counts only in the cell that it was told for, so the state itself is packed.
        let packed = self.state.pack(Id(0), 0);
        let len = Mine::HEAD + packed.bytes().len();
        b[1] = self.begun;
        b[0] = if self.watches { WATCHES } else { WALKS };
        b[2..4].copy_from_slice(&self.heard.to_le_bytes());
        b[4..8].copy_from_slice(&self.time.to_le_bytes());
        b[8..10].copy_from_slice(&(s.cell[0] as i16).to_le_bytes());
        b[10..12].copy_from_slice(&(s.cell[1] as i16).to_le_bytes());
        b[Mine::HEAD..len].copy_from_slice(packed.bytes());
        let Some(goes) = self.goes else { return len };
        let fine = goes.map(|v| (v / Mine::PACE).round().clamp(-127.0, 127.0) as i8 as u8);
        b[len..len + 2].copy_from_slice(&fine);
        len + 2
    }
    pub fn read(b: &[u8]) -> Option<Mine> {
        if !matches!(b.first()?, &(WALKS | WATCHES)) {
            return None;
        }
        let cell = [u16_at(b, 8)?, u16_at(b, 10)?].map(|c| i32::from(c as i16));
        let (heard, time) = (u16_at(b, 2)?, u32_at(b, 4)?);
        let (packed, rest) = Packed::first(b.get(Mine::HEAD..)?)?;
        let goes = match *rest {
            [] => None,
            [x, z] => Some([x, z].map(|v| f32::from(v as i8) * Mine::PACE)),
            _ => return None,
        };
        Some(Mine {
            watches: b[0] == WATCHES,
            heard,
            time,
            state: State::unpack(&packed, cell).2,
            goes,
            begun: b[1],
        })
    }
}

/// Others, as the server knows them at `time`, and who is out of sight now.
#[derive(Clone, Copy, Debug)]
pub struct News<'a> {
    pub time: u32,
    states: &'a [u8],
    gone: &'a [u8],
}
impl<'a> News<'a> {
    const HEAD: usize = 8;
    /// No news is longer.
    pub const MOST_BYTES: usize = News::HEAD + MOST_SEEN * (Packed::MOST + 2);

    pub fn read(b: &'a [u8]) -> Option<News<'a>> {
        if b.len() < News::HEAD || b[0] != NEWS {
            return None;
        }
        let rest = &b[News::HEAD..];
        let mut gone = rest;
        for _ in 0..b[1] {
            gone = Packed::first(gone)?.1;
        }
        (gone.len() == usize::from(b[2]) * 2).then(|| News {
            time: u32_at(b, 4).unwrap_or(0),
            states: &rest[..rest.len() - gone.len()],
            gone,
        })
    }
    pub fn states(&self) -> impl Iterator<Item = Packed> + use<'a> {
        let mut left = self.states;
        std::iter::from_fn(move || {
            let (packed, rest) = Packed::first(left)?;
            left = rest;
            Some(packed)
        })
    }
    pub fn gone(&self) -> impl Iterator<Item = Id> + use<'a> {
        self.gone
            .as_chunks::<2>()
            .0
            .iter()
            .map(|b| Id(u16::from_le_bytes(*b)))
    }
}

/// Writes news into a buffer of at least `News::MOST_BYTES`: first the states, then who is gone.
pub struct Writer<'a> {
    to: &'a mut [u8],
    len: usize,
}
impl<'a> Writer<'a> {
    pub fn new(to: &'a mut [u8], time: u32) -> Self {
        to[..4].copy_from_slice(&[NEWS, 0, 0, 0]);
        to[4..8].copy_from_slice(&time.to_le_bytes());
        Writer {
            to,
            len: News::HEAD,
        }
    }
    pub fn state(&mut self, s: &Packed) {
        debug_assert!(self.to[2] == 0 && usize::from(self.to[1]) < MOST_SEEN);
        let s = s.bytes();
        self.to[self.len..self.len + s.len()].copy_from_slice(s);
        self.len += s.len();
        self.to[1] += 1;
    }
    pub fn gone(&mut self, id: Id) {
        debug_assert!(usize::from(self.to[2]) < MOST_SEEN);
        self.to[self.len..self.len + 2].copy_from_slice(&id.0.to_le_bytes());
        self.len += 2;
        self.to[2] += 1;
    }
    /// How many bytes it is.
    pub fn done(self) -> usize {
        self.len
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fleet::Left;
    use crate::state::Deck;

    #[test]
    fn each_message_comes_back() {
        let other = Hello {
            version: 9,
            release: 0x8765_4321,
            heroes: 0xfedc_ba98,
        };
        for hello in [other, Hello::OURS] {
            assert_eq!(Hello::read(&hello.write()), Some(hello));
        }
        let old = Hello::read(&other.write()[..2]).unwrap();
        assert_eq!((old.version, old.release), (9, 0));
        // Pages of release 50 and before are understood, so that they can be told to load again.
        let old = Hello::read(&other.write()[..6]).unwrap();
        assert_eq!((old.version, old.release, old.heroes), (9, 0x8765_4321, 0));
        assert!(!old.fits(Hello::OURS));
        let [a, b] = [1, 2].map(Hello::with);
        assert!(a.fits(a) && a.fits(Hello::OURS) && Hello::OURS.fits(b) && !a.fits(b));
        let w = Welcome {
            version: 1,
            id: Id::new(700, 5),
        };
        assert_eq!(Welcome::read(&w.write()), Some(w));
        let state = State {
            cell: [-40, 39],
            feet: [1.0, 2.0, 3.0],
            deck: Some(Deck::default()),
            left: Some(Left::default()),
            on_ground: true,
            ..State::default()
        };
        let mine = Mine {
            watches: false,
            heard: 65_000,
            time: 4_000_000_000,
            state,
            goes: Some([-3.25, 15.0]),
            begun: 7,
        };
        let mut b = [0; Mine::MOST_BYTES];
        assert_eq!(mine.write(&mut b), Mine::MOST_BYTES);
        let back = Mine::read(&b).unwrap();
        assert_eq!(
            (back.heard, back.time, back.watches, back.state.cell),
            (65_000, 4_000_000_000, false, [-40, 39])
        );
        assert_eq!(back.goes, mine.goes);
        assert!(back.state.from(&state).iter().all(|d| d.abs() < 0.01));

        let mut to = [0; News::MOST_BYTES];
        let mut w = Writer::new(&mut to, 77);
        for i in 0..MOST_SEEN {
            w.state(&state.pack(Id(i as u16), 5));
        }
        for i in 0..MOST_SEEN {
            w.gone(Id(1000 + i as u16));
        }
        let len = w.done();
        assert_eq!(len, News::MOST_BYTES);
        let n = News::read(&to[..len]).unwrap();
        assert_eq!((n.time, n.states().count()), (77, MOST_SEEN));
        assert_eq!(n.gone().last(), Some(Id(1199)));
    }

    #[test]
    fn an_ask_and_its_answer_come_back_the_same() {
        let (ask, time) = (
            Ask {
                sent: 1.766e12 + 0.25,
            },
            4_000_000_000,
        );
        assert_eq!(Ask::read(&ask.write()), Some(ask));
        let answer = Answer {
            time,
            sent: ask.sent,
        };
        assert_eq!(Answer::read(&answer.write()), Some(answer));
        assert!(Ask::read(&ask.write()[..8]).is_none() && Ask::read(&answer.write()).is_none());
        assert!(Answer::read(&answer.write()[..12]).is_none());
        assert!(Ask::read(&Ask { sent: f64::NAN }.write()).is_none());
    }

    #[test]
    fn what_was_cut_or_mangled_is_no_message() {
        let mut to = [0; News::MOST_BYTES];
        let mut w = Writer::new(&mut to, 1);
        w.state(&State::default().pack(Id(1), 0));
        let on_deck = State {
            deck: Some(Deck::default()),
            ..State::default()
        };
        w.state(&on_deck.pack(Id(3), 0));
        let has_left = State {
            left: Some(Left::default()),
            ..State::default()
        };
        w.state(&has_left.pack(Id(4), 0));
        w.gone(Id(2));
        let len = w.done();
        let mine = Mine {
            watches: true,
            heard: 0,
            time: 0,
            state: State::default(),
            goes: None,
            begun: 7,
        };
        let mut b = [0; Mine::MOST_BYTES];
        let mine_len = mine.write(&mut b);
        let mine = &b[..mine_len];
        for cut in 0..len {
            assert!(News::read(&to[..cut]).is_none());
        }
        for cut in 0..mine.len() {
            assert!(Mine::read(&mine[..cut]).is_none() && Welcome::read(&mine[..cut]).is_none());
        }
        // Any bytes at all: it may be wrong, but it ends.
        let mut n = 1u32;
        for i in 0..50_000 {
            let mut any = [0u8; 60];
            for b in &mut any {
                n = n.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                *b = (n >> 24) as u8;
            }
            any[0] = [HELLO, WALKS, WATCHES, WELCOME, NEWS][i % 5];
            let any = &any[..i % 61];
            let _ = (Hello::read(any), Welcome::read(any), Mine::read(any));
            if let Some(n) = News::read(any) {
                n.states()
                    .for_each(|s| assert!(State::unpack(&s, [0, 0]).2.feet[1].is_finite()));
            }
        }
    }
}
