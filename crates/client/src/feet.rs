//! How the camera moves among solid things: through them, along them, or on foot. The
//! shapes come through the loader, after what the picture needs, and stay in `touch`.

use format::GROUND_CELL;
use format::solid::SLOT;
use glam::Vec3;
use touch::{Ask, Body, Near, Stats, Touch, Walker, Wish};

use crate::camera::WorldPos;
use crate::layout::Place;

/// The flying camera is a ball this large, in metres.
const BALL: Body = Body::ball(0.5);
/// The own cell and those around it.
const CELLS: usize = 9;
/// Answers under way at once: while the picture still loads, and when it is there.
const BUSY: u32 = 1;
const CALM: u32 = 6;

/// How the camera moves.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Way {
    #[default]
    Noclip,
    /// Flying, but not through anything.
    Solid,
    Walking,
}

/// What the page may say about the solid shapes here.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Known {
    #[default]
    Loading,
    /// This zone has none.
    Nothing,
    Here,
}

/// A request's ticket: the highest bit, the kind of zone, and a page + 1, or 0 for tables.
pub const TICKET: u32 = 1 << 31;

pub fn ticket(ask: Ask) -> u32 {
    let (zone, page) = match ask {
        Ask::Tables { zone } => (zone, 0),
        Ask::Page { zone, page } => (zone, page + 1),
    };
    TICKET | zone << 16 | page
}
fn ask_of(ticket: u32) -> Ask {
    let zone = (ticket & !TICKET) >> 16;
    match ticket & 0xffff {
        0 => Ask::Tables { zone },
        page => Ask::Page {
            zone,
            page: page - 1,
        },
    }
}

/// About two seconds.
const MOST_WAITS: u32 = 120;

#[derive(Default)]
pub struct Feet {
    /// 32 MB, made when it is first needed and kept from then on.
    touch: Option<Box<Touch>>,
    pub way: Way,
    walker: Option<Walker>,
    /// Zones round `cell`, whose middle all places count from.
    near: [Near; CELLS],
    count: usize,
    cell: Option<[i32; 2]>,
    /// Where it left the camera. Anywhere else, somebody has put it there.
    left_at: Option<WorldPos>,
    /// Whether everything round the camera had arrived the last time.
    ready: bool,
    /// It is inside something, and moves freely until it is out.
    free: bool,
    under_way: u32,
    /// Frames on end in which the flying camera waited for what is ahead of it.
    waits: u32,
    /// Times it was held for want of ground, and put back after a fall, on earlier walks.
    held: u32,
    rescued: u32,
}

impl Feet {
    /// Makes room for the shapes, unless they won't be used.
    pub fn set(&mut self, way: Way, eyes: WorldPos, velocity: Vec3) {
        if way == self.way {
            return;
        }
        self.way = way;
        self.left_at = None;
        if let Some(w) = self.walker.take() {
            self.held += w.counts.held;
            self.rescued += w.counts.rescued;
        }
        if way == Way::Noclip {
            return;
        }
        self.touch.get_or_insert_with(|| Box::new(Touch::new()));
        if way == Way::Walking {
            self.walker = Some(Walker::new(eyes.pos, velocity));
            self.cell = Some(eyes.cell);
            self.count = 0;
        }
    }

    pub fn stats(&self) -> Stats {
        self.touch
            .as_ref()
            .map_or_else(Stats::default, |t| t.stats())
    }
    /// Steps and frames held for want of ground, and falls ended by putting it back.
    pub fn counts(&self) -> [u32; 2] {
        let now = self.walker.map(|w| w.counts).unwrap_or_default();
        [self.held + now.held, self.rescued + now.rescued]
    }
    pub fn stands(&self) -> bool {
        self.walker.is_some_and(|w| w.stands_on().is_some())
    }

    /// What is known of the zone the camera is in.
    pub fn known(&self) -> Known {
        if self.count == 0 {
            // It hasn't looked round here yet.
            return Known::Loading;
        }
        let own = self.near[..self.count].iter().find(|n| n.at == Vec3::ZERO);
        let has = |n: &Near| self.touch.as_ref()?.has_shapes(n.zone);
        match own.map(has) {
            Some(None) => Known::Loading,
            Some(Some(true)) => Known::Here,
            Some(Some(false)) | None => Known::Nothing,
        }
    }

    fn look_round(&mut self, places: &[Place], at: WorldPos) {
        if self.cell == Some(at.cell) && self.count > 0 {
            return;
        }
        if let (Some(old), Some(w)) = (self.cell, &mut self.walker) {
            let by = [at.cell[0] - old[0], at.cell[1] - old[1]].map(|c| c as f32 * GROUND_CELL);
            w.shift(Vec3::new(by[0], 0.0, by[1]));
        }
        self.cell = Some(at.cell);
        self.count = 0;
        for p in places {
            let d = [p.cell[0] - at.cell[0], p.cell[1] - at.cell[1]];
            if d[0].abs() <= 1 && d[1].abs() <= 1 && self.count < CELLS {
                let at = Vec3::new(d[0] as f32, 0.0, d[1] as f32) * GROUND_CELL;
                self.near[self.count] = Near { zone: p.kind, at };
                self.count += 1;
            }
        }
        // Its own zone first, since that is asked for first.
        self.near[..self.count]
            .sort_unstable_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    }

    /// Call it every frame, before moving, with noclip off or on foot. Asks for what is
    /// missing through `send`; `calm` says that the picture is complete.
    pub fn load(
        &mut self,
        places: &[Place],
        at: WorldPos,
        velocity: Vec3,
        calm: bool,
        send: &mut dyn FnMut(Ask),
    ) {
        if self.way == Way::Noclip {
            return;
        }
        if self.left_at.is_none_or(|l| l != at) {
            (self.ready, self.free) = (false, true);
        }
        self.look_round(places, at);
        let Some(touch) = &mut self.touch else { return };
        let near = &self.near[..self.count];
        let mut asks = [Ask::Tables { zone: 0 }; CALM as usize];
        let room = if calm { CALM } else { BUSY }.saturating_sub(self.under_way) as usize;
        let n = touch.plan(near, at.pos, velocity, &mut asks[..room]);
        for a in &asks[..n] {
            self.under_way += 1;
            send(*a);
        }
        let ready = touch.ready(near, at.pos, 1.0, 0.0);
        if ready && (self.free || !self.ready) {
            // What has just arrived may be all round the camera.
            self.free = touch.inside(near, at.pos);
            if let Some(w) = self.walker.as_mut().filter(|_| !self.ready) {
                w.unstick(touch, near);
                self.free = false;
            }
        }
        self.ready = ready;
    }

    /// An answer of `len` bytes, or none if there is nothing. `fill` writes them where they
    /// belong.
    pub fn arrived(&mut self, ticket: u32, len: Option<usize>, fill: impl FnOnce(&mut [u8])) {
        self.under_way = self.under_way.saturating_sub(1);
        let Some(touch) = &mut self.touch else { return };
        match ask_of(ticket) {
            Ask::Tables { zone } => touch.fill_tables(zone, len.unwrap_or(0), fill),
            Ask::Page { zone, page } => {
                let whole = len == Some(4 * SLOT);
                let fill = |to: &mut [u32]| fill(bytemuck::cast_slice_mut(to));
                touch.fill_page(zone, page, whole.then_some(fill));
            }
        }
    }

    /// The loader started again: nothing that was asked for will come.
    pub fn forget(&mut self) {
        self.under_way = 0;
        if let Some(t) = &mut self.touch {
            t.forget_asked();
        }
    }

    /// How far the flying camera gets of the way it wants to go.
    pub fn fly(&mut self, at: WorldPos, way: Vec3) -> Vec3 {
        let mut by = way;
        if let (Way::Solid, false, Some(touch)) = (self.way, self.free, &self.touch) {
            let near = &self.near[..self.count];
            // At full speed it can be faster than the loader, and would fly through what isn't
            // there yet. An answer that never comes mustn't hold it for ever.
            let there = touch.ready(near, at.pos + way * 0.5, 1.0 + way.length() * 0.5, 0.0);
            if !there && self.waits < MOST_WAITS {
                self.waits += 1;
                self.held += 1;
                by = Vec3::ZERO;
            } else {
                if there {
                    self.waits = 0;
                }
                by = touch.slide(near, &BALL, at.pos, way).to - at.pos;
            }
        }
        self.left_at = Some(at.moved(by));
        by
    }

    /// Goes on foot for `dt` seconds; returns where the eyes are.
    pub fn walk(&mut self, at: WorldPos, wish: Wish, dt: f32) -> WorldPos {
        let (Some(w), Some(touch)) = (&mut self.walker, &self.touch) else {
            return at;
        };
        w.go(touch, &self.near[..self.count], wish, dt);
        let to = WorldPos::new(self.cell.unwrap_or(at.cell), w.eyes());
        self.left_at = Some(to);
        to
    }

    /// Metres a second, on foot.
    pub fn velocity(&self) -> Vec3 {
        self.walker.map_or(Vec3::ZERO, |w| w.velocity())
    }
}
