//! Many bodies at once. All moments of all clips are worked out once, as matrices (`Library`), and whoever is in
//! the crowd is only a few of those moments, each with a weight (`Mix`). The card adds them up.
//!
//! Matrices are added up and not turns, so what lies far apart gets a little thinner while it mixes. Seen from
//! some metres on, for the tenth of a second that it takes, nobody can tell.

use crate::file::{Drive, Hero, MOST_BONES};
use crate::play::{Begins, MIDDLE, Motion, Recipe, Steps};
use crate::pose::{Matrix, Pose};
use glam::{Quat, Vec3};
use std::ops::Range;

/// Moments that make a body, and those of them that it slides out of.
pub const MOMENTS: usize = 16;
const BEFORE: usize = 8;
/// Of a clip in which time just goes by, every such sample does.
const THIN: u32 = 4;

/// Where a clip lies in the library.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Shelf {
    first: u32,
    many: u32,
    /// Samples of the clip from one moment to the next.
    each: u32,
    /// After the last it goes on from this one.
    from: Option<u32>,
}

/// Which moments there are.
#[derive(Clone, Debug)]
pub struct Library {
    /// By clip.
    shelves: Vec<Shelf>,
    /// The clip that an added one lies on here, by clip.
    under: Vec<Option<usize>>,
    len: u32,
}

impl Library {
    pub fn new(hero: &Hero) -> Self {
        let plain = |name: &str| hero.clip(name).filter(|&c| !hero.clips[c].added);
        let (idle, ride) = (plain("idle"), plain("ride"));
        let mut len = 0;
        let shelves = hero.clips.iter().map(|c| {
            // Whole moments all the way round, or the loop would limp.
            let thin = c.drive == Drive::Time && !c.added && c.from == Some(0);
            let each = if thin && c.samples.is_multiple_of(THIN) {
                THIN
            } else {
                1
            };
            let many = c.samples / each;
            let first = len;
            len += many;
            let from = c.from.map(|f| f / each);
            Shelf {
                first,
                many,
                each,
                from,
            }
        });
        let shelves = shelves.collect();
        let under = hero.clips.iter().map(|c| match c.added {
            true if c.name.starts_with("ride") => ride,
            true => idle,
            false => None,
        });
        Self {
            shelves,
            under: under.collect(),
            len,
        }
    }

    /// How many moments there are.
    pub fn len(&self) -> usize {
        self.len as usize
    }
    pub fn is_empty(&self) -> bool {
        self.len == 0
    }
    /// A moment's number means the same in both.
    pub fn same_moments(&self, other: &Library) -> bool {
        self.len == other.len && self.shelves == other.shelves && self.under == other.under
    }

    /// Works out some of them, `bones` matrices for each, one after another.
    pub fn fill(&self, hero: &Hero, which: Range<usize>, out: &mut Vec<Matrix>) {
        let mut all = [[[0.0; 4]; 3]; MOST_BONES];
        for i in which {
            let i = i as u32;
            let Some(clip) = self
                .shelves
                .iter()
                .position(|s| (s.first..s.first + s.many).contains(&i))
            else {
                return;
            };
            let shelf = self.shelves[clip];
            let sample = ((i - shelf.first) * shelf.each) as f32;
            let pose = if hero.clips[clip].added {
                let mut pose =
                    self.under[clip].map_or_else(|| Pose::new(hero), |c| Pose::at(hero, c, 0.0));
                pose.add(hero, clip, sample, 1.0);
                pose
            } else {
                Pose::at(hero, clip, sample)
            };
            pose.matrices(hero, &mut all);
            out.extend_from_slice(&all[..hero.bones.len()]);
        }
    }

    /// The two moments round a sample, and how far it is to the second.
    fn round(&self, clip: usize, sample: f32) -> (u32, u32, f32) {
        let s = self.shelves[clip];
        let at = (sample / s.each as f32).max(0.0);
        let a = (at as u32).min(s.many - 1);
        let b = if a + 1 < s.many {
            a + 1
        } else {
            s.from.unwrap_or(a)
        };
        (s.first + a, s.first + b, (at - a as f32).clamp(0.0, 1.0))
    }
}

/// A moment of the library and its weight. An added clip takes away what it lies on, so some are below 0; all of a
/// body's are 1 together.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Moment {
    pub which: u32,
    pub weight: f32,
}

/// What a body is made of. The lightest go if there are too many.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Mix<const N: usize> {
    list: [Moment; N],
    many: usize,
}
impl<const N: usize> Default for Mix<N> {
    fn default() -> Self {
        Self {
            list: [Moment::default(); N],
            many: 0,
        }
    }
}
impl<const N: usize> Mix<N> {
    pub fn list(&self) -> &[Moment] {
        &self.list[..self.many]
    }

    fn put(&mut self, which: u32, weight: f32) {
        if weight.abs() < 1e-4 {
            return;
        }
        if let Some(m) = self.list[..self.many].iter_mut().find(|m| m.which == which) {
            m.weight += weight;
        } else if self.many < N {
            self.list[self.many] = Moment { which, weight };
            self.many += 1;
        } else if let Some(least) = self
            .list
            .iter_mut()
            .min_by(|a, b| a.weight.abs().total_cmp(&b.weight.abs()))
            .filter(|m| m.weight.abs() < weight.abs())
        {
            *least = Moment { which, weight };
        }
    }
    /// What went missing goes to the heaviest.
    fn whole(&mut self) {
        let sum: f32 = self.list().iter().map(|m| m.weight).sum();
        if let Some(most) = self.list[..self.many]
            .iter_mut()
            .max_by(|a, b| a.weight.total_cmp(&b.weight))
        {
            most.weight += 1.0 - sum;
        }
    }
    fn part<const M: usize>(&mut self, of: &Mix<M>, part: f32) {
        for m in of.list() {
            self.put(m.which, m.weight * part);
        }
    }
    fn clip(&mut self, library: &Library, clip: usize, sample: f32, part: f32) {
        let (a, b, on) = library.round(clip, sample);
        self.put(a, part * (1.0 - on));
        self.put(b, part * on);
    }
    /// What the recipe says, without what was before.
    fn of(library: &Library, r: &Recipe) -> Self {
        let mut mix = Self::default();
        // Each takes its part of all that is there.
        let mut left = 1.0;
        for (i, t) in r.takes[..r.many].iter().enumerate().rev() {
            let part = if i == 0 { 1.0 } else { t.part };
            mix.clip(library, t.clip, t.sample, left * part);
            left *= 1.0 - part;
        }
        for t in &r.adds[..r.added] {
            if let Some(under) = library.under[t.clip] {
                mix.clip(library, t.clip, t.sample, t.part);
                mix.clip(library, under, 0.0, -t.part);
            }
        }
        mix
    }
}

/// One body in a crowd.
#[derive(Clone, Debug)]
pub struct Walker {
    pub steps: Steps,
    now: Mix<MOMENTS>,
    /// What it was made of when the last change began.
    before: Mix<BEFORE>,
    lean: f32,
    was_lean: f32,
    /// The board is still so much on its way, 1 to 0.
    comes: f32,
    turn: Quat,
    /// It turns round a point so many metres above its feet.
    high: f32,
    wheel: f32,
}

/// Of a lean into a turn, so much goes for the whole body.
const ALL_OF_IT: f32 = 0.8;

impl Walker {
    pub fn new(steps: Steps) -> Self {
        Self {
            steps,
            now: Mix::default(),
            before: Mix::default(),
            lean: 0.0,
            was_lean: 0.0,
            comes: 0.0,
            turn: Quat::IDENTITY,
            high: 0.0,
            wheel: 0.0,
        }
    }

    /// Goes on for `dt` seconds.
    pub fn go(&mut self, hero: &Hero, library: &Library, motion: Motion, dt: f32) -> Recipe {
        let r = self.steps.go(hero, motion, dt);
        self.show(library, &r);
        r
    }

    /// Goes on in another body, in the middle of the same step. If that one has other moments, a pose that was still
    /// sliding into the next ends there. `own` and `other`: the moments of both.
    pub fn becomes(&self, own: &Library, next: &Hero, other: &Library) -> Self {
        let steps = self.steps.becomes(next);
        if own.same_moments(other) {
            return Self {
                steps,
                ..self.clone()
            };
        }
        Self {
            now: Mix::default(),
            before: Mix::default(),
            steps,
            ..self.clone()
        }
    }

    fn show(&mut self, library: &Library, r: &Recipe) {
        if r.begins != Begins::No {
            self.before = Mix::default();
            self.before.part(&self.now, 1.0);
            self.before.whole();
            self.was_lean = self.lean;
            self.comes = (r.begins == Begins::Board) as u8 as f32;
        }
        let mut now = Mix::of(library, r);
        let mut lean = -r.lean;
        if let Some(tilt) = r.tilt {
            (lean, self.wheel) = (-tilt.bank, tilt.wheel);
        } else if let Some([to, _]) = r.swims {
            lean = -to;
        } else {
            lean = lean * ALL_OF_IT - r.flies;
        }
        let nose = match (r.tilt, r.swims) {
            (Some(t), _) => Quat::from_axis_angle(t.axis, t.angle * r.shows),
            (_, Some([_, bends])) => Quat::from_rotation_x(bends * r.shows),
            _ => Quat::IDENTITY,
        };
        self.high = r.swims.map_or(0.0, |_| MIDDLE);
        if r.shows < 1.0 && self.before.many > 0 {
            let new = now;
            now = Mix::default();
            now.part(&new, r.shows);
            now.part(&self.before, 1.0 - r.shows);
            lean = self.was_lean + (lean - self.was_lean) * r.shows;
        }
        now.whole();
        self.lean = lean;
        self.turn = nose * Quat::from_rotation_z(-lean);
        self.now = now;
        self.comes = self.comes.min(1.0 - r.shows);
    }

    pub fn mix(&self) -> &Mix<MOMENTS> {
        &self.now
    }
    /// How all of it is turned round its feet.
    pub fn turn(&self) -> Quat {
        self.turn
    }
    /// And how far it is from there then, before its yaw: a swimmer turns round their middle.
    pub fn moves(&self) -> Vec3 {
        let middle = Vec3::Y * self.high;
        middle - self.turn * middle
    }
    /// How far the board still has to come from behind, 1 to 0, and how far its wheel is round.
    pub fn board(&self) -> (f32, f32) {
        (self.comes, self.wheel)
    }
}
