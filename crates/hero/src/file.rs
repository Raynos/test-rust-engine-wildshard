//! Reads a `.wshero` file. All of it is checked here once, so that playing needs no checks.

use glam::{Affine3A, Mat3A, Quat, Vec3, Vec3A};
use std::ops::Range;

const MAGIC: u32 = 0x4f52_4548;
const VERSION: u32 = 1;
pub(crate) const HEAD: usize = 128;
/// Bytes of a corner.
pub const VERTEX: usize = 28;
const LEVEL: usize = 16;
const BONE: usize = 112;
const PAINT: usize = 16;
pub(crate) const CLIP: usize = 80;
const TRACK: usize = 8;
const NONE: u16 = 0xffff;
/// A body has no more bones than this.
pub const MOST_BONES: usize = 72;

/// The joints that every hero may name.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Joint {
    Hips,
    Spine,
    Chest,
    Neck,
    Head,
    UpperArmLeft,
    UpperArmRight,
    ForearmLeft,
    ForearmRight,
    HandLeft,
    HandRight,
    ThighLeft,
    ThighRight,
    ShinLeft,
    ShinRight,
    FootLeft,
    FootRight,
}
pub const JOINTS: usize = 17;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Error {
    NotAHero,
    Version(u32),
    CutShort,
    /// What doesn't fit together.
    Wrong(&'static str),
}
impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        match self {
            Self::NotAHero => write!(f, "this is not a hero file"),
            Self::Version(v) => write!(f, "this hero is of version {v}, and this reads {VERSION}"),
            Self::CutShort => write!(f, "this hero file is cut short"),
            Self::Wrong(what) => write!(f, "this hero file is damaged: {what}"),
        }
    }
}
impl std::error::Error for Error {}
type Result<T> = std::result::Result<T, Error>;

#[derive(Clone, Debug)]
pub struct Bone {
    pub name: String,
    /// It comes before this one.
    pub parent: Option<u16>,
    pub turn: Quat,
    pub step: Vec3,
    pub scale: Vec3,
    /// From the resting surface into the bone.
    pub inverse: Affine3A,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Paint {
    /// Linear, and may be above 1.
    pub colour: [f32; 3],
    /// Hair and cloth: leave out what is clear, and draw both sides.
    pub cut: bool,
    /// Part of a body of light, which is drawn in a way of its own: 1 skin, 2 cloth, 3 hair, 4 an eye, 5 brows.
    /// 0: of any other body.
    pub spirit: u8,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Level {
    pub indexes: Range<u32>,
    /// Metres that its surface is off.
    pub error: f32,
    /// It is of the board that the body can ride on, and not of the body.
    pub board: bool,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Drive {
    Time,
    Stride,
    Rise,
    Fall,
}
#[derive(Clone, Debug)]
pub struct Clip {
    pub name: String,
    pub drive: Drive,
    /// It goes on top of another pose.
    pub added: bool,
    pub samples: u32,
    /// After the last sample it goes on from this one.
    pub from: Option<u32>,
    pub seconds: f32,
    pub speed: f32,
    pub strides: f32,
    pub stride: f32,
    /// In parts of a stride: the left and right foot come down, the left and right foot lift.
    pub feet: [f32; 4],
    pub(crate) tracks: Range<usize>,
}
#[derive(Clone, Copy, Debug)]
pub(crate) struct Track {
    pub bone: u8,
    /// Else its bone moves.
    pub turns: bool,
    /// One sample holds for the whole clip.
    pub still: bool,
    /// The first of its samples, in `turns` or in `steps`.
    pub first: u32,
}

/// All of a hero but the surface and the picture, which stay in the file: `corners`, `indexes` and
/// `picture` say where they lie.
#[derive(Clone, Debug)]
pub struct Hero {
    pub name: String,
    pub tall: f32,
    pub bones: Vec<Bone>,
    pub joints: [Option<u16>; JOINTS],
    pub paints: Vec<Paint>,
    pub levels: Vec<Level>,
    pub clips: Vec<Clip>,
    /// Bytes of the file: `VERTEX` for each corner.
    pub corners: Range<usize>,
    /// Bytes of the file: two for each index.
    pub indexes: Range<usize>,
    /// Bytes of the file: a WebP.
    pub picture: Range<usize>,
    pub picture_size: [u16; 2],
    /// The corners' places are parts of this box: its lowest corner and its size.
    pub low: Vec3,
    pub size: Vec3,
    pub(crate) tracks: Vec<Track>,
    pub(crate) turns: Vec<[i16; 4]>,
    pub(crate) steps: Vec<Vec3>,
}

struct Bytes<'a>(&'a [u8]);
impl Bytes<'_> {
    /// Places are checked before they are read, so these can't fail.
    fn u16(&self, at: usize) -> u16 {
        u16::from_le_bytes([self.0[at], self.0[at + 1]])
    }
    fn u32(&self, at: usize) -> u32 {
        self.u16(at) as u32 | (self.u16(at + 2) as u32) << 16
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
    fn name(&self, at: usize) -> Result<String> {
        let b = &self.0[at..at + 16];
        let end = b.iter().position(|&c| c == 0).unwrap_or(16);
        String::from_utf8(b[..end].to_vec()).map_err(|_| Error::Wrong("a name"))
    }
    /// `count` records of `wide` bytes from `at`.
    fn part(&self, at: usize, count: usize, wide: usize) -> Result<Range<usize>> {
        let end = count.checked_mul(wide).and_then(|n| n.checked_add(at));
        end.filter(|&e| e <= self.0.len())
            .map(|e| at..e)
            .ok_or(Error::CutShort)
    }
}

/// Parts that a spirit has.
const SPIRITS: u32 = 5;
fn flag(v: u32) -> Result<bool> {
    match v {
        0 => Ok(false),
        1 => Ok(true),
        _ => Err(Error::Wrong("a mark")),
    }
}

impl Hero {
    pub fn read(file: &[u8]) -> Result<Self> {
        let b = Bytes(file);
        if file.len() < HEAD || b.u32(0) != MAGIC {
            return Err(Error::NotAHero);
        }
        if b.u32(4) != VERSION {
            return Err(Error::Version(b.u32(4)));
        }
        if b.u32(8) as usize != file.len() {
            return Err(Error::CutShort);
        }
        let count: [usize; 9] = std::array::from_fn(|i| b.u32(60 + i * 4) as usize);
        let at: [usize; 6] = std::array::from_fn(|i| b.u32(100 + i * 4) as usize);
        let [
            corners,
            indexes,
            levels,
            bones,
            paints,
            clips,
            tracks,
            samples,
            picture,
        ] = count;
        if bones == 0 || bones > MOST_BONES {
            return Err(Error::Wrong("how many bones it has"));
        }
        if paints == 0 || levels == 0 {
            return Err(Error::Wrong("it has no paint or no triangles"));
        }
        let corner_part = b.part(at[0], corners, VERTEX)?;
        let index_part = b.part(at[1], indexes, 2)?;
        let level_part = b.part(at[2], levels, LEVEL)?;
        let bone_part = b.part(at[3], bones, BONE)?;
        let paint_part = b.part(at[4], paints, PAINT)?;
        let clip_part = b.part(at[5], clips, CLIP)?;
        let track_part = b.part(clip_part.end.next_multiple_of(16), tracks, TRACK)?;
        let sample_part = b.part(track_part.end.next_multiple_of(16), samples, 1)?;
        let picture_part = b.part(sample_part.end.next_multiple_of(16), picture, 1)?;

        for c in corner_part.clone().step_by(VERTEX) {
            if b.u16(c + 6) as usize >= paints {
                return Err(Error::Wrong("a corner's paint"));
            }
            if (16..20).any(|k| file[c + k] as usize >= bones) {
                return Err(Error::Wrong("a corner's bone"));
            }
            if (20..24).map(|k| file[c + k] as u32).sum::<u32>() != 255 {
                return Err(Error::Wrong("a corner's weights"));
            }
        }
        if index_part
            .clone()
            .step_by(2)
            .any(|i| b.u16(i) as usize >= corners)
        {
            return Err(Error::Wrong("a triangle's corner"));
        }

        let levels = level_part.step_by(LEVEL).map(|l| {
            let (first, n) = (b.u32(l), b.u32(l + 4));
            let end = first
                .checked_add(n)
                .filter(|&e| e as usize <= indexes && n % 3 == 0);
            let end = end.ok_or(Error::Wrong("a level's triangles"))?;
            Ok(Level {
                indexes: first..end,
                error: b.f32(l + 8)?,
                board: flag(b.u32(l + 12))?,
            })
        });
        let mut joints = [None; JOINTS];
        let bones = bone_part.step_by(BONE).enumerate().map(|(i, o)| {
            let (parent, joint) = (b.u16(o + 16), b.u16(o + 18));
            if parent != NONE && parent as usize >= i {
                return Err(Error::Wrong("a bone comes before its parent"));
            }
            if joint != NONE {
                let slot = joints
                    .get_mut(joint as usize)
                    .ok_or(Error::Wrong("a joint"))?;
                *slot = Some(i as u16);
            }
            let turn = [
                b.f32(o + 32)?,
                b.f32(o + 36)?,
                b.f32(o + 40)?,
                b.f32(o + 44)?,
            ];
            let turn = Quat::from_array(turn);
            if (turn.length_squared() - 1.0).abs() > 1e-3 {
                return Err(Error::Wrong("a bone's turn"));
            }
            let mut rows = [[0.0; 4]; 3];
            for (k, v) in rows.as_flattened_mut().iter_mut().enumerate() {
                *v = b.f32(o + 60 + k * 4)?;
            }
            let column = |k: usize| Vec3A::new(rows[0][k], rows[1][k], rows[2][k]);
            Ok(Bone {
                name: b.name(o)?,
                parent: (parent != NONE).then_some(parent),
                turn: turn.normalize(),
                step: b.vec3(o + 20)?,
                scale: b.vec3(o + 48)?,
                inverse: Affine3A {
                    matrix3: Mat3A::from_cols(column(0), column(1), column(2)),
                    translation: column(3),
                },
            })
        });
        let bones = bones.collect::<Result<Vec<_>>>()?;
        let paints = paint_part.step_by(PAINT).map(|p| {
            let kind = b.u32(p + 12);
            let spirit = kind >> 8;
            if spirit > SPIRITS {
                return Err(Error::Wrong("a part of a spirit"));
            }
            Ok(Paint {
                colour: b.vec3(p)?.to_array(),
                cut: flag(kind & 255)?,
                spirit: spirit as u8,
            })
        });

        let mut hero = Hero {
            name: b.name(16)?,
            tall: b.f32(56)?,
            joints,
            paints: paints.collect::<Result<_>>()?,
            levels: levels.collect::<Result<_>>()?,
            clips: Vec::with_capacity(clips),
            corners: corner_part,
            indexes: index_part,
            picture: picture_part,
            picture_size: [b.u16(96), b.u16(98)],
            low: b.vec3(32)?,
            size: b.vec3(44)?,
            tracks: Vec::with_capacity(tracks),
            turns: Vec::new(),
            steps: Vec::new(),
            bones,
        };
        for c in clip_part.step_by(CLIP) {
            let n: [u32; 6] = std::array::from_fn(|k| b.u32(c + 16 + k * 4));
            let [drive, added, samples, from, first, many] = n;
            let mut f = [0.0; 8];
            for (k, v) in f.iter_mut().enumerate() {
                *v = b.f32(c + 40 + k * 4)?;
            }
            let [seconds, speed, strides, stride, feet @ ..] = f;
            let drive = match drive {
                0 => Drive::Time,
                1 => Drive::Stride,
                2 => Drive::Rise,
                3 => Drive::Fall,
                _ => return Err(Error::Wrong("what drives a clip")),
            };
            let from = (from != u32::MAX).then_some(from);
            let sound = samples > 0
                && seconds > 0.0
                && from.is_none_or(|f| f < samples)
                && (drive == Drive::Time || speed > 0.0)
                && (drive != Drive::Stride || (strides > 0.0 && stride > 0.0 && from == Some(0)))
                && (drive != Drive::Fall || from.is_some());
            let end = (first as usize)
                .checked_add(many as usize)
                .filter(|&e| e <= tracks);
            let Some(end) = end.filter(|_| sound) else {
                return Err(Error::Wrong("a clip"));
            };
            let start = hero.tracks.len();
            for t in track_part.start + first as usize * TRACK..track_part.start + end * TRACK {
                if !(t - track_part.start).is_multiple_of(TRACK) {
                    continue;
                }
                let (bone, kind) = (b.u16(t) as usize, b.u16(t + 2));
                if bone >= hero.bones.len() || kind > 3 {
                    return Err(Error::Wrong("a track"));
                }
                let (turns, still) = (kind & 1 == 0, kind & 2 != 0);
                let (wide, n) = (if turns { 8 } else { 12 }, if still { 1 } else { samples });
                let from = sample_part.start.saturating_add(b.u32(t + 4) as usize);
                let part = b.part(from, n as usize, wide)?;
                if part.end > sample_part.end {
                    return Err(Error::Wrong("a track's samples"));
                }
                let first = if turns {
                    let first = hero.turns.len();
                    for s in part.step_by(wide) {
                        let q: [i16; 4] = std::array::from_fn(|k| b.u16(s + k * 2) as i16);
                        // Short of 1 by the rounding at most: so a mix of neighbours is never 0.
                        let long = q.iter().map(|&v| (v as f32 / 32767.0).powi(2)).sum::<f32>();
                        if (long - 1.0).abs() > 1e-2 {
                            return Err(Error::Wrong("a turn"));
                        }
                        hero.turns.push(q);
                    }
                    first
                } else {
                    let first = hero.steps.len();
                    for s in part.step_by(wide) {
                        hero.steps.push(b.vec3(s)?);
                    }
                    first
                };
                hero.tracks.push(Track {
                    bone: bone as u8,
                    turns,
                    still,
                    first: first as u32,
                });
            }
            hero.clips.push(Clip {
                name: b.name(c)?,
                drive,
                added: flag(added)?,
                samples,
                from,
                seconds,
                speed,
                strides,
                stride,
                feet,
                tracks: start..hero.tracks.len(),
            });
        }
        Ok(hero)
    }

    pub fn clip(&self, name: &str) -> Option<usize> {
        self.clips.iter().position(|c| c.name == name)
    }
    /// The triangles of the body, or of its board if it has one: the finest, or simpler ones.
    pub fn level(&self, board: bool, simple: bool) -> Option<&Level> {
        let mut own = self.levels.iter().filter(|l| l.board == board);
        let first = own.next();
        if simple { own.next().or(first) } else { first }
    }
    /// The same by number, the finest first. If there are fewer, the last.
    pub fn nth_level(&self, board: bool, n: usize) -> Option<&Level> {
        let own = || self.levels.iter().filter(|l| l.board == board);
        own().nth(n).or_else(|| own().next_back())
    }
    /// What to say if the body, or the board that it has, comes in fewer levels than somebody wants. A heavier one
    /// is then drawn instead (`nth_level`), which nobody would see but by the time it takes.
    pub fn lacks_levels(&self, wanted: usize) -> Option<String> {
        let has = |board| self.levels.iter().filter(|l| l.board == board).count();
        let few = |(what, n): (&str, usize)| {
            (n > 0 && n < wanted).then(|| format!("{what} has {n} of {wanted} levels"))
        };
        let all: Vec<_> = [("body", has(false)), ("board", has(true))]
            .into_iter()
            .filter_map(few)
            .collect();
        (!all.is_empty()).then(|| {
            let (name, what) = (&self.name, all.join(", "));
            format!("{name} is heavier from afar than it should be: {what}")
        })
    }
    pub fn joint(&self, joint: Joint) -> Option<usize> {
        self.joints[joint as usize].map(|b| b as usize)
    }
}
