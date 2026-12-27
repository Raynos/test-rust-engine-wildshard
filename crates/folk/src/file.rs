//! Reads a `.wsfolk` file. All of it is checked here once, so that nothing after it needs checks.

use glam::Vec3;
use std::io::Read;
use std::ops::Range;

use crate::pack::{BOX, Body, unpack};

const MAGIC: u32 = 0x4b4c_4f46;
const VERSION: u32 = 2;
/// Before the three parts of the file, and before the lists of what is read.
const OUTER: usize = 24;
const HEAD: usize = 32;
/// No part is larger once it is unpacked.
const MOST: u64 = 24 << 20;
/// Bytes of a corner.
pub const CORNER: usize = 32;
/// How fine a body can be, the finest first.
pub const LEVELS: usize = 4;
/// Numbers that say how a figure looks, as they go to the card.
pub const LOOK: usize = 48;
const SHAPE: usize = LEVELS * 4;
const MOVE: usize = 32;
const STOP: usize = 32;
const PERSON: usize = 64;
const LINE: usize = 16;
const PARTS: usize = 8;
/// A body has no more bones than one workgroup works out.
const MOST_BONES: usize = 64;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Error {
    NotFolk,
    Version(u32),
    CutShort,
    /// What doesn't fit together.
    Wrong(&'static str),
}
impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        match self {
            Self::NotFolk => write!(f, "this is not a file of people"),
            Self::Version(v) => write!(
                f,
                "these people are of version {v}, and this reads {VERSION}"
            ),
            Self::CutShort => write!(f, "this file of people is cut short"),
            Self::Wrong(what) => write!(f, "this file of people is damaged: {what}"),
        }
    }
}
impl std::error::Error for Error {}
pub type Result<T> = std::result::Result<T, Error>;

/// Triangles of a level: the corner that they count from, the first index and how many.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct List {
    pub base: u32,
    pub first: u32,
    pub many: u32,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Figure {
    pub levels: [List; LEVELS],
    /// So tall against the resting body.
    pub tall: f32,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Move {
    pub name: String,
    pub first: u32,
    pub many: u32,
    pub loops: bool,
    pub seconds: f32,
    /// Metres a second that the feet go.
    pub speed: f32,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stop {
    /// In metres of the zone's cell.
    pub at: Vec3,
    pub yaw: f32,
    pub seconds: f32,
    pub does: u32,
    /// On the way to the next one, and not there.
    pub walks: bool,
    /// Behind a door: nobody sees them.
    pub inside: bool,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub says: String,
    /// The name of its sound. Empty: nobody has spoken it.
    pub sound: String,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Person {
    pub id: String,
    /// Empty: nobody knows it.
    pub name: String,
    pub role: String,
    pub figure: usize,
    pub stops: Range<usize>,
    /// Seconds into the round when the world began.
    pub ahead: f32,
    pub talks: u32,
    pub waits: u32,
    pub lines: Vec<Line>,
    pub child: bool,
}

/// All of it but what only the card wants.
#[derive(Clone, Debug)]
pub struct Folk {
    pub zone: String,
    pub bones: usize,
    /// The corners' places are parts of this box: its lowest corner and its size.
    pub low: Vec3,
    pub size: Vec3,
    pub figures: Vec<Figure>,
    pub moves: Vec<Move>,
    pub stops: Vec<Stop>,
    pub people: Vec<Person>,
    pub theme: Vec<(String, String)>,
    /// `LOOK` numbers for each figure.
    pub looks: Vec<f32>,
}

/// A part that was packed with zstd. It says itself how large it is.
fn opened(part: &[u8]) -> Result<Vec<u8>> {
    let bad = Error::Wrong("how it is packed");
    let from = ruzstd::decoding::StreamingDecoder::new(part).map_err(|_| bad.clone())?;
    let size = from.decoder.content_size();
    if !(1..=MOST).contains(&size) {
        return Err(bad);
    }
    let mut out = Vec::with_capacity(size as usize);
    from.take(size + 1)
        .read_to_end(&mut out)
        .map_err(|_| bad.clone())?;
    (out.len() as u64 == size).then_some(out).ok_or(bad)
}

struct Bytes<'a>(&'a [u8]);
impl Bytes<'_> {
    /// Places are checked before they are read, so these can't fail.
    fn u32(&self, at: usize) -> u32 {
        u32::from_le_bytes(std::array::from_fn(|k| self.0[at + k]))
    }
    fn f32(&self, at: usize) -> Result<f32> {
        let v = f32::from_bits(self.u32(at));
        v.is_finite()
            .then_some(v)
            .ok_or(Error::Wrong("a number is none"))
    }
    fn vec3(&self, at: usize) -> Result<Vec3> {
        Ok(Vec3::new(
            self.f32(at)?,
            self.f32(at + 4)?,
            self.f32(at + 8)?,
        ))
    }
}

impl Folk {
    /// Also gives what only the card wants, and where in the file the picture lies, a WebP.
    pub fn read(file: &[u8]) -> Result<(Self, Body, Range<usize>)> {
        let b = Bytes(file);
        if file.len() < OUTER || b.u32(0) != MAGIC {
            return Err(Error::NotFolk);
        }
        if b.u32(4) != VERSION {
            return Err(Error::Version(b.u32(4)));
        }
        let mut next = OUTER;
        let parts = [12, 16, 20].map(|k| {
            let from = next;
            next = from.saturating_add(b.u32(k) as usize);
            from..next
        });
        if b.u32(8) as usize != file.len() || next != file.len() {
            return Err(Error::CutShort);
        }
        let [text, body, picture] = parts;
        let (folk, moments, shapes) = Self::plain(&opened(&file[text])?)?;
        let body = unpack(&opened(&file[body])?, folk.bones, &moments)?;
        let folk = folk.dressed(&shapes, &body.lists)?;
        Ok((folk, body, picture))
    }
    /// Gives each figure the triangles of its shape.
    fn dressed(mut self, shapes: &[[u32; LEVELS]], lists: &[List]) -> Result<Self> {
        for (figure, look) in self.figures.iter_mut().zip(self.looks.chunks(LOOK)) {
            let shape = shapes.get(look[0] as usize).filter(|_| look[0] >= 0.0);
            let shape = shape.ok_or(Error::Wrong("a figure's shape"))?;
            for (level, &list) in figure.levels.iter_mut().zip(shape) {
                *level = *lists
                    .get(list as usize)
                    .ok_or(Error::Wrong("a level's triangles"))?;
            }
        }
        Ok(self)
    }
    /// The part that one reads. Also gives how many moments each movement has, and the lists of each shape.
    #[allow(clippy::type_complexity)]
    fn plain(file: &[u8]) -> Result<(Self, Vec<u32>, Vec<[u32; LEVELS]>)> {
        let b = Bytes(file);
        if file.len() < HEAD + PARTS * 8 {
            return Err(Error::CutShort);
        }
        let bones = b.u32(0) as usize;
        if b.u32(4) as usize != PARTS || bones == 0 || bones > MOST_BONES {
            return Err(Error::Wrong("its parts"));
        }
        let many = |i: usize| b.u32(HEAD + 4 + i * 8) as usize;
        let part = |i: usize, wide: usize| {
            let at = b.u32(HEAD + i * 8) as usize;
            let end = many(i).checked_mul(wide).and_then(|n| n.checked_add(at));
            end.filter(|&e| e <= file.len())
                .map(|e| at..e)
                .ok_or(Error::CutShort)
        };
        let shapes = part(0, SHAPE)?;
        let looks = part(1, LOOK * 4)?;
        let moves = part(2, MOVE)?;
        let stops = part(3, STOP)?;
        let lines = part(4, LINE)?;
        let people = part(5, PERSON)?;
        let theme = part(6, 16)?;
        let text = part(7, 1)?;

        let word = |at: usize| {
            let (from, n) = (b.u32(at) as usize, b.u32(at + 4) as usize);
            let own =
                text.start.saturating_add(from)..text.start.saturating_add(from).saturating_add(n);
            let own = file.get(own.clone()).filter(|_| own.end <= text.end);
            let own = own.ok_or(Error::Wrong("a text"))?;
            String::from_utf8(own.to_vec()).map_err(|_| Error::Wrong("a text"))
        };
        let shapes = shapes.step_by(SHAPE);
        let shapes = shapes.map(|s| std::array::from_fn(|k| b.u32(s + k * 4)));
        let looks = looks.step_by(4).map(|v| b.f32(v));
        let looks = looks.collect::<Result<Vec<_>>>()?;
        let none = List {
            base: 0,
            first: 0,
            many: 0,
        };
        let figures = looks.chunks(LOOK).map(|look| Figure {
            levels: [none; LEVELS],
            tall: look[1],
        });
        let figures = figures.collect::<Vec<_>>();
        let mut all = 0u32;
        let moves = moves.step_by(MOVE).map(|m| {
            let (first, n) = (b.u32(m), b.u32(m + 4));
            let seconds = b.f32(m + 20)?;
            // One after another, with none between.
            let is_next = first == std::mem::replace(&mut all, first.saturating_add(n));
            if !is_next || n == 0 || seconds <= 0.0 {
                return Err(Error::Wrong("a movement"));
            }
            Ok(Move {
                name: word(m + 12)?,
                first,
                many: n,
                loops: b.u32(m + 8) != 0,
                seconds,
                speed: b.f32(m + 24)?,
            })
        });
        let moves = moves.collect::<Result<Vec<_>>>()?;
        let known = |m: u32| (m as usize) < moves.len();
        let stops = stops.step_by(STOP).map(|s| {
            let stop = Stop {
                at: b.vec3(s)?,
                yaw: b.f32(s + 12)?,
                seconds: b.f32(s + 16)?,
                does: b.u32(s + 20),
                walks: b.u32(s + 24) == 1,
                inside: b.u32(s + 24) == 2,
            };
            let sound = stop.seconds > 0.0 && known(stop.does);
            sound.then_some(stop).ok_or(Error::Wrong("a stop"))
        });
        let stops = stops.collect::<Result<Vec<_>>>()?;
        let lines = lines.step_by(LINE).map(|l| {
            Ok(Line {
                says: word(l)?,
                sound: word(l + 8)?,
            })
        });
        let lines = lines.collect::<Result<Vec<_>>>()?;
        let people = people.step_by(PERSON).map(|p| {
            let u = |k: usize| b.u32(p + k * 4);
            let run = |from: u32, n: u32, all: usize| {
                let end = (from as usize)
                    .checked_add(n as usize)
                    .filter(|&e| e <= all);
                end.map(|e| from as usize..e)
                    .ok_or(Error::Wrong("a person's part"))
            };
            let own = run(u(7), u(8), stops.len())?;
            let says = run(u(9), u(10), lines.len())?;
            if own.is_empty() || u(6) as usize >= figures.len() || !known(u(11)) || !known(u(12)) {
                return Err(Error::Wrong("a person"));
            }
            Ok(Person {
                id: word(p)?,
                name: word(p + 8)?,
                role: word(p + 16)?,
                figure: u(6) as usize,
                stops: own,
                ahead: b.f32(p + 56)?,
                talks: u(11),
                waits: u(12),
                lines: lines[says].to_vec(),
                child: u(13) != 0,
            })
        });
        let people = people.collect::<Result<Vec<_>>>()?;
        let theme = theme.step_by(16).map(|t| Ok((word(t)?, word(t + 8)?)));
        let counts = moves.iter().map(|m| m.many).collect();
        let folk = Self {
            zone: word(8)?,
            bones,
            low: b.vec3(16)?,
            size: Vec3::splat(BOX),
            theme: theme.collect::<Result<_>>()?,
            figures,
            moves,
            stops,
            people,
            looks,
        };
        Ok((folk, counts, shapes.collect()))
    }
    /// How far a corner's place can be from the feet, for whoever asks whether somebody is in the picture.
    pub fn round(&self) -> f32 {
        self.low
            .abs()
            .max((self.low + self.size).abs())
            .max_element()
    }
}
