//! Reads a `.wsfolk` file. All of it is checked here once, so that nothing after it needs checks.

use glam::Vec3;
use std::ops::Range;

const MAGIC: u32 = 0x4b4c_4f46;
const VERSION: u32 = 1;
const HEAD: usize = 64;
/// Bytes of a corner.
pub const CORNER: usize = 32;
/// How fine a body can be, the finest first.
pub const LEVELS: usize = 4;
/// Numbers that say how a figure looks, as they go to the card.
pub const LOOK: usize = 48;
const SHAPE: usize = LEVELS * 12;
const MOVE: usize = 32;
const STOP: usize = 32;
const PERSON: usize = 64;
const PARTS: usize = 13;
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
type Result<T> = std::result::Result<T, Error>;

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
    pub lines: Vec<String>,
    pub child: bool,
}

/// All of it but what only the card wants: the ranges say where that lies in the file.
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
    pub corners: Range<usize>,
    pub indexes: Range<usize>,
    /// `LOOK` numbers for each figure.
    pub looks: Range<usize>,
    /// Twelve short numbers for each bone of each moment.
    pub moments: Range<usize>,
    /// Each a WebP.
    pub pictures: Vec<Range<usize>>,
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
    pub fn read(file: &[u8]) -> Result<Self> {
        let b = Bytes(file);
        if file.len() < HEAD + PARTS * 8 || b.u32(0) != MAGIC {
            return Err(Error::NotFolk);
        }
        if b.u32(4) != VERSION {
            return Err(Error::Version(b.u32(4)));
        }
        if b.u32(8) as usize != file.len() {
            return Err(Error::CutShort);
        }
        let bones = b.u32(12) as usize;
        if b.u32(48) as usize != PARTS || bones == 0 || bones > MOST_BONES {
            return Err(Error::Wrong("its parts"));
        }
        let many = |i: usize| b.u32(68 + i * 8) as usize;
        let part = |i: usize, wide: usize| {
            let at = b.u32(64 + i * 8) as usize;
            let end = many(i).checked_mul(wide).and_then(|n| n.checked_add(at));
            end.filter(|&e| e <= file.len())
                .map(|e| at..e)
                .ok_or(Error::CutShort)
        };
        let corners = part(0, CORNER)?;
        let indexes = part(1, 2)?;
        let shapes = part(2, SHAPE)?;
        let looks = part(3, LOOK * 4)?;
        let moments = part(4, bones * 24)?;
        let moves = part(5, MOVE)?;
        let stops = part(6, STOP)?;
        let lines = part(7, 8)?;
        let people = part(8, PERSON)?;
        let theme = part(9, 16)?;
        let sizes = part(10, 4)?;
        let text = part(12, 1)?;

        let word = |at: usize| {
            let (from, n) = (b.u32(at) as usize, b.u32(at + 4) as usize);
            let own =
                text.start.saturating_add(from)..text.start.saturating_add(from).saturating_add(n);
            let own = file.get(own.clone()).filter(|_| own.end <= text.end);
            let own = own.ok_or(Error::Wrong("a text"))?;
            String::from_utf8(own.to_vec()).map_err(|_| Error::Wrong("a text"))
        };
        for c in corners.clone().step_by(CORNER) {
            if (16..20).any(|k| file[c + k] as usize >= bones) {
                return Err(Error::Wrong("a corner's bone"));
            }
        }
        let shapes = shapes.step_by(SHAPE).map(|s| {
            let mut levels = [List {
                base: 0,
                first: 0,
                many: 0,
            }; LEVELS];
            for (k, l) in levels.iter_mut().enumerate() {
                let [base, first, n] = std::array::from_fn(|i| b.u32(s + k * 12 + i * 4));
                *l = List {
                    base,
                    first,
                    many: n,
                };
                let end = first
                    .checked_add(n)
                    .filter(|&e| e as usize <= many(1) && n % 3 == 0);
                let end = end.ok_or(Error::Wrong("a level's triangles"))? as usize;
                let own = indexes.start + first as usize * 2..indexes.start + end * 2;
                let far = own
                    .step_by(2)
                    .map(|i| u16::from_le_bytes([file[i], file[i + 1]]))
                    .max();
                if base as usize + far.unwrap_or(0) as usize >= many(0) {
                    return Err(Error::Wrong("a triangle's corner"));
                }
            }
            Ok(levels)
        });
        let shapes = shapes.collect::<Result<Vec<_>>>()?;
        let figures = looks.clone().step_by(LOOK * 4).map(|f| {
            let shape = b.f32(f)?;
            let levels = shapes.get(shape as usize).filter(|_| shape >= 0.0);
            let picture = b.f32(f + 8)?;
            if picture >= many(10) as f32 {
                return Err(Error::Wrong("a figure's picture"));
            }
            Ok(Figure {
                levels: *levels.ok_or(Error::Wrong("a figure's shape"))?,
                tall: b.f32(f + 4)?,
            })
        });
        let figures = figures.collect::<Result<Vec<_>>>()?;
        let moves = moves.step_by(MOVE).map(|m| {
            let (first, n) = (b.u32(m), b.u32(m + 4));
            let ends = first
                .checked_add(n)
                .filter(|&e| n > 0 && e as usize <= many(4));
            let seconds = b.f32(m + 20)?;
            if ends.is_none() || seconds <= 0.0 {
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
        let lines = lines.step_by(8).map(word).collect::<Result<Vec<_>>>()?;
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
        let mut next = part(11, 0)?.start;
        let pictures = sizes.step_by(4).map(|s| {
            let from = next;
            next = from
                .checked_add(b.u32(s) as usize)
                .filter(|&e| e <= file.len())
                .ok_or(Error::CutShort)?;
            Ok(from..next)
        });
        Ok(Self {
            zone: word(40)?,
            bones,
            low: b.vec3(16)?,
            size: b.vec3(28)?,
            theme: theme.collect::<Result<_>>()?,
            pictures: pictures.collect::<Result<_>>()?,
            figures,
            moves,
            stops,
            people,
            corners,
            indexes,
            looks,
            moments,
        })
    }
    /// How many moments there are in all.
    pub fn moments(&self) -> usize {
        self.moments.len() / (self.bones * 24)
    }
    /// How far a corner's place can be from the feet, for whoever asks whether somebody is in the picture.
    pub fn round(&self) -> f32 {
        self.low
            .abs()
            .max((self.low + self.size).abs())
            .max_element()
    }
}
