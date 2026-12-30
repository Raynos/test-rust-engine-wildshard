//! Which zones' own shaders to fetch, compile and draw with, and by when.
//!
//! The brain only keeps the list. The renderer compiles, warms and reports back.

use crate::meta::{Placement, ZoneInfo};
use crate::pos::{V3, WorldPos, box_dist, len, path_dist};
use crate::wheel::NONE;

pub const KEPT: usize = 192;
pub const OWNERS: usize = 4;
pub const GROUPS: usize = 8;
pub const FETCH_AT: f32 = 1000.0;
pub const LIVE_AT: f32 = 240.0;
/// Error in metres of the first shapes that know only the painted look: `BAKED_STEP` in crates/cook, and
/// a little less.
pub(crate) const PAINTED: f32 = 0.24;
/// The painted look never comes nearer than this, in metres. It has no holes, so grass and ferns
/// on cards would stand there as dark boards. A change of look that shows is the lesser evil.
pub(crate) const PAINTED_FROM: f32 = 40.0;

/// More detail than this share takes zones' own shaders no further out. Some zones' own look is duller far off than
/// the painted one, so where detail is high it would show, and its near pages would take room and upload.
pub const OWN_LOOK: f32 = 0.7;

/// How far off zones' own shaders draw anything, when a metre of error may show from `reach` metres and
/// land and copies keep these shares of their distances. Coarser shapes than these have no near pages.
pub fn live_until(reach: f32, shares: [f32; 2]) -> f32 {
    live_with(reach, shares, OWN_LOOK)
}

/// The same with another share than [`OWN_LOOK`]. Where detail is chosen for fewer rows than the canvas has, `reach` is
/// shorter, and by [`own_look`] zones' own look still ends where it does with all of them.
pub(crate) fn live_with(reach: f32, [land, copies]: [f32; 2], own: f32) -> f32 {
    (PAINTED * reach * land.min(copies).min(own)).clamp(PAINTED_FROM, LIVE_AT)
}

/// `rows`: the share of the canvas's rows that detail is chosen for now. Never so far that shapes stand there that know no other look.
pub(crate) fn own_look(rows: f32) -> f32 {
    (OWN_LOOK / rows.max(OWN_LOOK)).clamp(OWN_LOOK, 1.0)
}

/// A zone lets go a little further out than it takes hold, so it can't flicker.
const LEAVE_AT: f32 = 250.0;
const LIST_RADIUS: f32 = 2900.0;
const LIST_STEP: f32 = 250.0;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Stage {
    Empty,
    Wanted,
    /// Being fetched, compiled or warmed.
    Busy,
    Ready,
    Failed,
}

#[derive(Clone, Copy, Debug)]
pub struct Group {
    pub content: u32,
    pub group: u8,
    pub stage: Stage,
    /// Changes whenever the place is reused, so a late answer can't hit the wrong shader.
    pub turn: u32,
    pub deadline: f64,
    wanted: u32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Wish {
    pub id: u32,
    pub turn: u32,
    pub content: u32,
    pub group: u8,
    /// Seconds until the camera could be 240 m away. Negative when overdue.
    pub due_in: f32,
}

/// A zone drawing its own shaders. `ready` bit g set: use `ids[g]`. Otherwise baked.
#[derive(Clone, Copy, Debug)]
pub struct Live {
    pub cell: u32,
    pub ready: u8,
    pub ids: [u8; GROUPS],
}

#[derive(Clone, Copy, Debug, Default)]
pub struct ShaderStats {
    pub late: u32,
    /// A fifth zone came within 240 m.
    pub refused: u32,
    /// All 192 places were busy or still wanted.
    pub full: u32,
    pub peak_kept: u32,
    pub peak_live: u32,
    pub peak_waiting: u32,
    pub evicted: u32,
}

pub struct Shaders {
    pub groups: [Group; KEPT],
    pub live: [Live; OWNERS],
    near: Vec<u32>,
    near_from: Option<WorldPos>,
    wishes: Vec<Wish>,
    pub stats: ShaderStats,
}

pub struct ShaderInput<'a> {
    pub frame: u32,
    pub now: f64,
    pub cam: WorldPos,
    pub path: V3,
    pub speed: f32,
    pub top_speed: f32,
    pub places: &'a [Placement],
    pub zones: &'a [ZoneInfo],
}

impl Shaders {
    pub fn new(places: usize) -> Self {
        let empty = Group { content: NONE, group: 0, stage: Stage::Empty, turn: 0, deadline: 0.0, wanted: 0 };
        Self {
            groups: [empty; KEPT],
            live: [Live { cell: NONE, ready: 0, ids: [0; GROUPS] }; OWNERS],
            near: Vec::with_capacity(places),
            near_from: None,
            wishes: Vec::with_capacity(KEPT),
            stats: ShaderStats::default(),
        }
    }

    /// Not started yet, soonest first.
    pub fn wishes(&self) -> &[Wish] {
        &self.wishes
    }
    pub fn started(&mut self, id: u32, turn: u32) {
        self.step(id, turn, Stage::Wanted, Stage::Busy);
    }
    pub fn ready(&mut self, id: u32, turn: u32) {
        self.step(id, turn, Stage::Busy, Stage::Ready);
    }
    /// A shader that fails stays baked until it falls out of the kept set.
    pub fn failed(&mut self, id: u32, turn: u32) {
        self.step(id, turn, Stage::Busy, Stage::Failed);
    }
    fn step(&mut self, id: u32, turn: u32, from: Stage, to: Stage) {
        let g = &mut self.groups[id as usize];
        if g.turn == turn && g.stage == from {
            g.stage = to;
        }
    }

    pub fn update(&mut self, i: &ShaderInput) {
        let dist = |cell: u32| {
            let p = &i.places[cell as usize];
            let b = &i.zones[p.content as usize].bounds;
            let at = i.cam.rel(&p.origin);
            (box_dist(at, b), path_dist(at, i.path, b))
        };
        for l in &mut self.live {
            if l.cell != NONE && dist(l.cell).0 > LEAVE_AT {
                l.cell = NONE;
            }
        }
        if self.near_from.is_none_or(|p| len(i.cam.rel(&p)) > LIST_STEP) {
            self.near_from = Some(i.cam);
            self.near.clear();
            self.near.extend((0..i.places.len() as u32).filter(|&c| {
                i.zones[i.places[c as usize].content as usize].shader_groups > 0 && dist(c).0 < LIST_RADIUS
            }));
        }
        for g in &mut self.groups {
            g.deadline = f64::MAX;
        }
        let length = len(i.path);
        for k in 0..self.near.len() {
            let cell = self.near[k];
            let (d, (dp, along)) = dist(cell);
            if d >= FETCH_AT && dp >= LIVE_AT {
                continue;
            }
            let mut due = f64::from((d - LIVE_AT) / i.top_speed);
            if dp < LIVE_AT {
                let back = (LIVE_AT * LIVE_AT - dp * dp).sqrt();
                due = due.min(f64::from(((along * length - back) / i.speed.max(1.0)).max(0.0)));
            }
            let content = i.places[cell as usize].content;
            let groups = i.zones[content as usize].shader_groups.min(GROUPS as u8);
            for g in 0..groups {
                if let Some(id) = self.keep(content, g, i.frame) {
                    let e = &mut self.groups[id];
                    e.deadline = e.deadline.min(i.now + due);
                }
            }
            if d < LIVE_AT {
                self.go_live(cell, content, groups);
            }
        }
        self.wishes.clear();
        let mut kept = 0;
        for (id, g) in self.groups.iter_mut().enumerate() {
            kept += u32::from(g.stage != Stage::Empty);
            if g.stage == Stage::Wanted {
                if g.wanted == i.frame {
                    let due_in = (g.deadline - i.now) as f32;
                    self.wishes.push(Wish { id: id as u32, turn: g.turn, content: g.content, group: g.group, due_in });
                } else {
                    g.stage = Stage::Empty; // no longer coming up, and never started
                }
            }
        }
        self.wishes.sort_unstable_by(|a, b| a.due_in.total_cmp(&b.due_in));
        self.stats.peak_kept = self.stats.peak_kept.max(kept);
        self.stats.peak_waiting = self.stats.peak_waiting.max(self.wishes.len() as u32);
    }

    fn find(&self, content: u32, group: u8) -> Option<usize> {
        self.groups.iter().position(|g| g.stage != Stage::Empty && g.content == content && g.group == group)
    }

    fn keep(&mut self, content: u32, group: u8, frame: u32) -> Option<usize> {
        if let Some(id) = self.find(content, group) {
            self.groups[id].wanted = frame;
            return Some(id);
        }
        // An empty place, else the finished one unwanted the longest. Never a busy one: the
        // browser can't stop a compile.
        let id = (0..KEPT)
            .filter(|&k| {
                let g = &self.groups[k];
                let done = matches!(g.stage, Stage::Ready | Stage::Failed);
                g.stage == Stage::Empty || (done && g.wanted + 1 < frame && !self.drawing(k))
            })
            .min_by_key(|&k| if self.groups[k].stage == Stage::Empty { 0 } else { self.groups[k].wanted.max(1) });
        let Some(id) = id else {
            self.stats.full += 1;
            return None;
        };
        let g = &mut self.groups[id];
        self.stats.evicted += u32::from(g.stage != Stage::Empty);
        *g = Group { content, group, stage: Stage::Wanted, turn: g.turn + 1, deadline: f64::MAX, wanted: frame };
        Some(id)
    }

    fn drawing(&self, id: usize) -> bool {
        self.live.iter().any(|l| l.cell != NONE && (0..GROUPS).any(|g| l.ready >> g & 1 == 1 && usize::from(l.ids[g]) == id))
    }

    /// Decided once, on the way in. Whatever isn't ready stays baked until the camera
    /// leaves and comes back, so nothing ever pops in.
    fn go_live(&mut self, cell: u32, content: u32, groups: u8) {
        if self.live.iter().any(|l| l.cell == cell) {
            return;
        }
        let Some(row) = self.live.iter().position(|l| l.cell == NONE) else {
            self.stats.refused += 1;
            return;
        };
        let mut l = Live { cell, ready: 0, ids: [0; GROUPS] };
        for g in 0..groups {
            match self.find(content, g) {
                Some(id) if self.groups[id].stage == Stage::Ready => {
                    l.ready |= 1 << g;
                    l.ids[usize::from(g)] = id as u8;
                }
                _ => self.stats.late += 1,
            }
        }
        self.live[row] = l;
        let live = self.live.iter().filter(|l| l.cell != NONE).map(|l| l.ready.count_ones()).sum();
        self.stats.peak_live = self.stats.peak_live.max(live);
    }
}
