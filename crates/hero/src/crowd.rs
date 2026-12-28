//! Many bodies at once. All moments of all clips are worked out once, as matrices (`Library`), and whoever is in
//! the crowd is only a few of those moments, each with a weight (`Mix`). The card adds them up.
//!
//! Matrices are added up and not turns, so what lies far apart gets a little thinner while it mixes. Seen from
//! some metres on, for the tenth of a second that it takes, nobody can tell.

use crate::file::{Drive, Hero, MOST_BONES};
use crate::play::{Begins, MIDDLE, Motion, Recipe, Steps};
use crate::pose::{Matrix, Pose};
use crate::sit::{SEAT, Saddle, sit};
use crate::wave::{Wave, wave};
use glam::{Affine3A, Mat3, Quat, Vec3};
use std::ops::Range;

/// Moments that make a body, and those of them that it slides out of.
pub const MOMENTS: usize = 16;
const BEFORE: usize = 8;
/// Of a clip in which time just goes by, every such sample does.
const THIN: u32 = 4;
/// A raised hand to the left and to the right.
const HANDS: [Wave; 2] = [
    Wave {
        up: 1.0,
        swing: -1.0,
    },
    Wave {
        up: 1.0,
        swing: 1.0,
    },
];
const UP: u32 = HANDS.len() as u32;
/// Kinds of mounts that a body can be seen on at the most, and how it sits on each: at rest and at full speed, and
/// then each of these with a raised hand.
pub const MOUNTS: usize = 30;
const SITS: u32 = 2 + 2 * UP;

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
    /// The clip that somebody stands in, and after all clips the two moments of it with a raised hand.
    idle: Option<usize>,
    len: u32,
    kinds: usize,
    /// By kind of mount: from its seat back to its feet, when the moments on it were worked out. The last moments of
    /// all are for these.
    saddles: [Option<Affine3A>; MOUNTS],
}

impl Library {
    /// `kinds`: so many kinds of mounts there are, `MOUNTS` at most.
    pub fn new(hero: &Hero, kinds: usize) -> Self {
        let kinds = kinds.min(MOUNTS);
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
            idle,
            len: len + UP + kinds as u32 * SITS,
            kinds,
            saddles: [None; MOUNTS],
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
                // Nobody sits before `seat`.
                let mut pose = Pose::idle(hero);
                if let Some(&hand) = i
                    .checked_sub(self.waves_at())
                    .and_then(|k| HANDS.get(k as usize))
                {
                    wave(hero, &mut pose, hand);
                }
                pose.matrices(hero, &mut all);
                out.extend_from_slice(&all[..hero.bones.len()]);
                continue;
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

    /// The first moment with a raised hand.
    fn waves_at(&self) -> u32 {
        self.sits_at(0) - UP
    }
    /// The first moment on a mount of this kind.
    fn sits_at(&self, kind: usize) -> u32 {
        self.len - (self.kinds - kind) as u32 * SITS
    }
    /// Works out how somebody sits on a mount of this kind, which stands like that. Returns the number of the first
    /// such moment. From then on a `Walker` can be seen on one.
    pub fn seat(
        &mut self,
        hero: &Hero,
        kind: usize,
        saddle: &Saddle,
        out: &mut Vec<Matrix>,
    ) -> usize {
        let mut all = [[[0.0; 4]; 3]; MOST_BONES];
        let sits = [0.0, 1.0].map(|fast| {
            let mut pose = Pose::idle(hero);
            sit(hero, &mut pose, &Saddle { fast, ..*saddle });
            pose
        });
        let mut put = |pose: &Pose| {
            pose.matrices(hero, &mut all);
            out.extend_from_slice(&all[..hero.bones.len()]);
        };
        sits.iter().for_each(&mut put);
        for (sits, hand) in sits.iter().flat_map(|s| HANDS.map(|h| (s, h))) {
            let mut pose = *sits;
            wave(hero, &mut pose, hand);
            put(&pose);
        }
        self.saddles[kind] = Some(saddle.seat.inverse());
        self.sits_at(kind) as usize
    }
    /// Whether `seat` was called for this kind.
    pub fn seated(&self, kind: usize) -> bool {
        self.saddles.get(kind).is_some_and(Option::is_some)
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
    /// A raised hand, between the two moments from `first` on.
    fn wave(&mut self, first: u32, part: f32, w: Wave) {
        for (i, side) in [(0, 1.0 - w.swing), (1, 1.0 + w.swing)] {
            self.put(first + i, part * w.up * side * 0.5);
        }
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

/// Where a mount's seat is in one moment, from its bones as `Library::fill` gives them. None: it is no mount.
pub fn seat_in(hero: &Hero, bones: &[Matrix]) -> Option<Affine3A> {
    let i = hero.bones.iter().position(|b| b.name == SEAT)?;
    let m = bones.get(i)?;
    let column = |c: usize| Vec3::new(m[0][c], m[1][c], m[2][c]);
    let moved = Mat3::from_cols(column(0), column(1), column(2));
    Some(Affine3A::from_mat3_translation(moved, column(3)) * hero.bones[i].inverse.inverse())
}

/// One body in a crowd.
#[derive(Clone, Debug)]
pub struct Walker {
    pub steps: Steps,
    /// The kind of mount that `Motion::sits` is about.
    pub on: Option<usize>,
    now: Mix<MOMENTS>,
    /// What it was made of when the last change began.
    before: Mix<BEFORE>,
    /// The board is still so much on its way, 1 to 0.
    comes: f32,
    turn: Quat,
    /// It turns round a point so many metres above its feet.
    high: f32,
    /// And then it is moved so far: a rider goes where their saddle goes.
    lift: Vec3,
    /// The same three when the last change began.
    was: (Quat, f32, Vec3),
    wheel: f32,
}

/// Of a lean into a turn, so much goes for the whole body.
const ALL_OF_IT: f32 = 0.8;

impl Walker {
    pub fn new(steps: Steps) -> Self {
        Self {
            steps,
            on: None,
            now: Mix::default(),
            before: Mix::default(),
            comes: 0.0,
            turn: Quat::IDENTITY,
            high: 0.0,
            lift: Vec3::ZERO,
            was: (Quat::IDENTITY, 0.0, Vec3::ZERO),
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
            self.was = (self.turn, self.high, self.lift);
            self.comes = (r.begins == Begins::Board) as u8 as f32;
        }
        let mut now = Mix::of(library, r);
        let mut lift = Vec3::ZERO;
        // All of it leans as a whole.
        let (mut turn, mut high) = match (r.tilt, r.swims) {
            (Some(tilt), _) => {
                self.wheel = tilt.wheel;
                (tilt.turn(), 0.0)
            }
            (_, Some([lean, bends])) => {
                let turn = Quat::from_rotation_z(lean) * Quat::from_rotation_x(bends);
                (turn, MIDDLE)
            }
            _ => (Quat::from_rotation_z(r.lean * ALL_OF_IT + r.flies), 0.0),
        };
        let saddle = r.sits.zip(self.on);
        if let Some((saddle, kind)) = saddle
            && let Some(back) = library.saddles.get(kind).copied().flatten()
        {
            let (first, fast) = (library.sits_at(kind), saddle.fast.clamp(0.0, 1.0));
            now = Mix::default();
            // As `sit` leans ahead.
            let leans = fast * fast;
            for (i, part) in [(0, 1.0 - leans), (1, leans)] {
                now.put(first + i, part * (1.0 - r.wave.up));
                now.wave(first + 2 + i * UP, part, r.wave);
            }
            (_, turn, lift) = (saddle.seat * back).to_scale_rotation_translation();
        } else if let Some(idle) = library.idle.filter(|_| r.wave.up > 0.0) {
            // What lifts the hand of one who stands lifts that of one who walks.
            now.wave(library.waves_at(), 1.0, r.wave);
            now.clip(library, idle, 0.0, -r.wave.up);
        }
        if r.shows < 1.0 && self.before.many > 0 {
            let new = now;
            now = Mix::default();
            now.part(&new, r.shows);
            now.part(&self.before, 1.0 - r.shows);
            turn = self.was.0.slerp(turn, r.shows);
            high = high.max(self.was.1);
            lift = self.was.2.lerp(lift, r.shows);
        }
        now.whole();
        (self.turn, self.high, self.lift) = (turn, high, lift);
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
    /// And how far it is from there then, before its yaw: a swimmer turns round their middle, and a rider goes with
    /// their saddle.
    pub fn moves(&self) -> Vec3 {
        let middle = Vec3::Y * self.high;
        middle - self.turn * middle + self.lift
    }
    /// The saddle of a mount in a crowd. `seats`: `seat_in` for each of its moments. The rest is as in
    /// `Player::saddle`, but it has no stirrups and no reins: it is only for those who are in a crowd themselves.
    pub fn saddle(&self, seats: &[Affine3A], tilt: Quat, yaw: f32, fast: f32) -> Option<Saddle> {
        let (mut turn, mut at) = (Mat3::ZERO, Vec3::ZERO);
        for m in self.now.list() {
            let seat = seats.get(m.which as usize)?;
            turn += Mat3::from(seat.matrix3) * m.weight;
            at += Vec3::from(seat.translation) * m.weight;
        }
        let up = turn.y_axis.normalize_or(Vec3::Y);
        let ahead = turn.z_axis.reject_from_normalized(up).normalize_or(Vec3::Z);
        let turn = Quat::from_mat3(&Mat3::from_cols(up.cross(ahead), up, ahead));
        Some(Saddle {
            seat: Affine3A::from_rotation_translation(tilt * turn, tilt * at),
            stirrups: [Vec3::ZERO; 2],
            soles: [Quat::IDENTITY; 2],
            reins: [Vec3::ZERO; 2],
            helm: false,
            yaw,
            fast,
        })
    }
    /// How far the board still has to come from behind, 1 to 0, and how far its wheel is round.
    pub fn board(&self) -> (f32, f32) {
        (self.comes, self.wheel)
    }
}
