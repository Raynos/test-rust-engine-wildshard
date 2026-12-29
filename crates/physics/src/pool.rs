//! The pages round the camera, in slots of a fixed size, and what a body meets in them.

use crate::aboard::Ships;
use crate::walker::STANDS;
use crate::carry::{Carries, Moves};
use crate::ray;
use crate::scene::Scene;
use crate::tumble::Things;
use crate::walk::{Line, Tri, copies, land};
use crate::water::{Water, Waters};
use crate::wind::{Air, Door, Winds};
use bytemuck::{cast_slice, cast_slice_mut};
use format::solid::{
    COPIES, LAND, MAX_PAGES, MAX_TABLES, ON_FOOT, SHAPES, SLOT, Solid, SolidView,
};
use glam::Vec3;
use std::cell::RefCell;
use std::ops::{Deref, DerefMut};
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};

/// Kinds of zone whose tables are kept at once: the own cell and the eight round it may all
/// be different.
pub const ZONES: usize = 9;
pub const TABLES: usize = MAX_TABLES / 4;
/// Together with the tables, 31 MiB at most, leaving space for query scratch.
const SLOTS: usize = (31 * 1024 * 1024 / 4 - ZONES * TABLES) / SLOT;
/// Slots whose memory is taken together: 512 KiB.
const BLOCK: usize = 32;
/// Tables take memory in steps of 64 KiB. Ours have 70 to 130 KB, and the largest may have 512.
const HEAD: usize = 16 * 1024;
/// Metres round the camera in which pages are wanted, and seconds ahead of it.
pub const ROUND: f32 = 200.0;
const AHEAD: f32 = 2.0;
/// Metres to either side of the way ahead.
const BESIDE: f32 = 40.0;
/// Pages near a moving body that are looked up only once.
const CLOSE: usize = 256;

const NONE: u16 = u16::MAX;
const ASKED: u16 = u16::MAX - 1;
const BROKEN: u16 = u16::MAX - 2;

/// A zone near the camera: which kind, and where its middle is, seen from where the body's
/// own place is counted.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Near {
    pub zone: u32,
    pub at: Vec3,
}

/// Something to fetch.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ask {
    Tables { zone: u32 },
    Page { zone: u32, page: u32 },
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Stats {
    /// Pages here, and those that were wanted but found no slot, ever.
    pub pages: u32,
    pub short: u32,
    /// Pages that weren't here yet when something moved through their box, ever.
    pub missed: u32,
}

#[derive(Clone, Copy, PartialEq)]
enum State {
    Free,
    /// Given up once, and to be asked for again.
    Wanted,
    Asked,
    /// Couldn't be had.
    Broken,
    /// The zone has no solid shapes.
    Nothing,
    Here,
}

#[derive(Clone, Copy)]
struct Table {
    zone: u32,
    state: State,
    /// It couldn't be had, and hasn't come since.
    given_up: bool,
    /// In u32s.
    len: usize,
    min: Vec3,
    max: Vec3,
    used: u32,
}

#[derive(Clone, Copy)]
struct Slot {
    table: u8,
    page: u16,
    used: u32,
    /// Something in it holds only whoever is on foot.
    on_foot: bool,
}

/// All that is solid near the camera, and the last few triangles that a body met there.
pub struct Touch {
    pages: Pages,
    scene: RefCell<Scene>,
}

impl Default for Touch {
    fn default() -> Self {
        Self::new()
    }
}
impl Touch {
    /// Reserve the fixed page pool.
    pub fn new() -> Self {
        Self {
            pages: Pages::new(),
            scene: RefCell::default(),
        }
    }
    /// The pages alone, for many who each have a scene.
    pub fn into_pages(self) -> Pages {
        self.pages
    }
    pub(crate) fn here(&self) -> Here<'_> {
        self.pages.with(&self.scene)
    }
}
impl Deref for Touch {
    type Target = Pages;
    fn deref(&self) -> &Pages {
        &self.pages
    }
}
impl DerefMut for Touch {
    fn deref_mut(&mut self) -> &mut Pages {
        &mut self.pages
    }
}

/// What counts as solid.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Sees {
    All,
    /// Only what stands still, or only movers.
    Still,
    Movers,
}

/// The pages, which any number of threads may look at, with the scene of one body.
#[derive(Clone, Copy)]
pub(crate) struct Here<'a> {
    pub pages: &'a Pages,
    pub scene: &'a RefCell<Scene>,
    /// The time that movers have here, if there are any.
    pub moves: Option<Moves>,
    pub sees: Sees,
    /// Asks about bodies that the scene was gathered for.
    pub gathered: bool,
}
impl Deref for Here<'_> {
    type Target = Pages;
    fn deref(&self) -> &Pages {
        self.pages
    }
}

/// The solid pages in their slots.
pub struct Pages {
    indices: [crate::index::Index; ZONES],
    /// The tables of each zone, and the slots in blocks. Their memory is taken once something comes, and kept.
    heads: [Box<[u32]>; ZONES],
    blocks: Vec<Box<[u32]>>,
    tables: [Table; ZONES],
    /// For each table and page its slot, or what else is known of it.
    slot_of: Box<[u16]>,
    /// The same for whether it couldn't be had, and hasn't come since.
    given_up: Box<[bool]>,
    slots: Box<[Slot]>,
    used: usize,
    /// Something in any of them holds only whoever is on foot.
    on_foot: bool,
    /// No more slots than this are begun.
    most: usize,
    /// Goes up with each `plan` and `plan_tables`.
    clock: u32,
    short: u32,
    missed: AtomicU32,
    /// Goes up with everything that comes.
    changes: u32,
    /// The same for pages alone.
    came: u32,
    pub(crate) air: Air,
    pub(crate) things: Things,
    pub(crate) waters: Waters,
    pub(crate) carries: Vec<(u32, Carries)>,
    /// The zones that say themselves how steep one walks there, each with the cosine of it.
    steepest: Vec<(u32, f32)>,
    pub(crate) ships: Ships,
    pub(crate) moves: Option<Moves>,
}

fn below(at: Vec3, wide: f32, down: f32) -> Line {
    Line {
        from: at,
        way: Vec3::Y * -down,
        wide: Vec3::splat(wide),
    }
}

/// Zones further off can't matter: their pages are asked for later.
fn is_near(at: Vec3, n: &Near) -> bool {
    (at - n.at).with_y(0.0).abs().max_element() <= format::GROUND_CELL * 0.6
}

/// Pages a body may meet on its next steps.
pub(crate) struct Close {
    list: [(u8, u8, u16); CLOSE],
    count: usize,
    /// There were more, so all have to be looked at each time.
    full: bool,
}

impl Default for Pages {
    fn default() -> Self {
        Self::new()
    }
}

impl Pages {
    pub fn new() -> Self {
        let free = Table {
            zone: 0,
            state: State::Free,
            given_up: false,
            len: 0,
            min: Vec3::ZERO,
            max: Vec3::ZERO,
            used: 0,
        };
        Self {
            indices: std::array::from_fn(|_| Default::default()),
            heads: Default::default(),
            blocks: Vec::new(),
            tables: [free; ZONES],
            slot_of: vec![NONE; ZONES * MAX_PAGES].into_boxed_slice(),
            given_up: vec![false; ZONES * MAX_PAGES].into_boxed_slice(),
            slots: vec![
                Slot {
                    table: 0,
                    page: NONE,
                    used: 0,
                    on_foot: false,
                };
                SLOTS
            ]
            .into_boxed_slice(),
            used: 0,
            on_foot: false,
            most: SLOTS,
            clock: 0,
            short: 0,
            missed: AtomicU32::new(0),
            changes: 0,
            came: 0,
            air: Air::default(),
            things: Things::default(),
            waters: Waters::default(),
            carries: Vec::new(),
            steepest: Vec::new(),
            ships: Ships::default(),
            moves: None,
        }
    }

    pub(crate) fn with<'a>(&'a self, scene: &'a RefCell<Scene>) -> Here<'a> {
        let any = !self.carries.is_empty() || !self.ships.is_empty();
        let moves = self.moves.filter(|_| any).map(|m| Moves {
            ships: self.ships.version,
            ..m
        });
        Here {
            pages: self,
            scene,
            moves,
            sees: Sees::All,
            gathered: false,
        }
    }

    /// The steepest ground that one walks on in a zone, in degrees. It stays from then on.
    pub fn put_steepest(&mut self, zone: u32, degrees: f32) {
        let own = (zone, degrees.to_radians().cos());
        match self.steepest.iter_mut().find(|s| s.0 == zone) {
            Some(s) => *s = own,
            None => self.steepest.push(own),
        }
    }
    /// The least that ground may face up there to be walked on. At a border the zone counts whose middle is nearer, as with doors.
    pub(crate) fn stands(&self, near: &[Near], at: Vec3) -> f32 {
        if self.steepest.is_empty() {
            return STANDS;
        }
        let off = |n: &Near| (at - n.at).with_y(0.0).abs().max_element();
        let here = near.iter().min_by(|a, b| off(a).total_cmp(&off(b)));
        let own = here.and_then(|n| self.steepest.iter().find(|s| s.0 == n.zone));
        own.map_or(STANDS, |s| s.1)
    }

    /// The water of a zone, which stays from then on.
    pub fn put_water(&mut self, zone: u32, water: Water) {
        self.waters.put(zone, water);
    }

    /// Metres from a place up to the still water over it, if it is in water.
    pub fn under_water(&self, near: &[Near], at: Vec3) -> Option<f32> {
        Some(self.waters.over(near, at)? - at.y)
    }
    /// Where the water round a place ends below, and its top. None: the place isn't in water.
    pub fn water_round(&self, near: &[Near], at: Vec3) -> Option<[f32; 2]> {
        self.waters.over(near, at)?;
        self.waters.column(near, at)
    }
    /// The same for a place in the water, or over or under it.
    pub fn water_at(&self, near: &[Near], at: Vec3) -> Option<[f32; 2]> {
        self.waters.column(near, at)
    }
    /// The winds of a zone, which stay from then on.
    pub fn put_winds(&mut self, zone: u32, winds: Winds) {
        self.air.put(zone, winds);
    }

    /// The doors of the zone that a place is in, and where that zone's middle is.
    pub fn doors(&self, near: &[Near], at: Vec3) -> Option<(&[Door], Vec3)> {
        self.air.doors(near, at)
    }

    /// Whether a place lies in rock that a wind carries people through: there is nothing to see there.
    pub fn is_dark(&self, near: &[Near], at: Vec3) -> bool {
        self.air.is_dark(near, at)
    }

    /// The memory it has taken so far.
    pub fn bytes(&self) -> usize {
        ZONES * 32 * 1024
            + self.heads.iter().map(|b| size_of_val(&**b)).sum::<usize>()
            + self.blocks.iter().map(|b| size_of_val(&**b)).sum::<usize>()
            + self.slot_of.len() * 2
            + self.given_up.len()
            + size_of_val(&*self.slots)
    }

    pub(crate) fn has_pages(&self) -> bool {
        self.used != 0
    }

    pub fn stats(&self) -> Stats {
        let pages = self.slots[..self.used]
            .iter()
            .filter(|s| s.page != NONE)
            .count() as u32;
        Stats {
            pages,
            short: self.short,
            missed: self.missed.load(Relaxed),
        }
    }

    /// As long as this stays the same, so does what a sweep meets.
    pub(crate) fn pages_came(&self) -> u32 {
        self.came
    }
    /// Something solid is elsewhere now.
    pub(crate) fn changed(&mut self) {
        self.changes = self.changes.wrapping_add(1);
    }
    pub(crate) fn changes(&self) -> u32 {
        self.changes
    }

    fn find(&self, zone: u32) -> Option<usize> {
        self.tables
            .iter()
            .position(|t| t.state != State::Free && t.zone == zone)
    }

    /// Whether the zone has solid shapes; nothing if that isn't known yet.
    pub fn has_shapes(&self, zone: u32) -> Option<bool> {
        match self.tables[self.find(zone)?].state {
            State::Here => Some(true),
            State::Nothing => Some(false),
            _ => None,
        }
    }

    fn solid(&self, table: usize) -> Option<Solid<'_>> {
        let t = &self.tables[table];
        if t.state != State::Here {
            return None;
        }
        Solid::trusted(cast_slice(&self.heads[table][..t.len])).ok()
    }

    fn view(&self, table: usize, page: u32) -> Option<SolidView<'_>> {
        let slot = self.slot_of[table * MAX_PAGES + page as usize];
        let (block, first) = (slot as usize / BLOCK, slot as usize % BLOCK * SLOT);
        (slot < BROKEN).then(|| SolidView::new(&self.blocks[block][first..first + SLOT]))
    }

    /// What to fetch next, most urgent first; returns how many. Looks at one zone a call, so
    /// call it every frame. What it names counts as asked for until its answer comes.
    pub fn plan(&mut self, near: &[Near], from: Vec3, velocity: Vec3, out: &mut [Ask]) -> usize {
        self.plan_round(near, from, velocity, ROUND, out)
    }
    /// The same, with nothing that is further off than `round` metres and not on the way either.
    pub fn plan_round(
        &mut self,
        near: &[Near],
        from: Vec3,
        velocity: Vec3,
        round: f32,
        out: &mut [Ask],
    ) -> usize {
        if near.is_empty() || out.is_empty() {
            return 0;
        }
        self.clock = self.clock.wrapping_add(1);
        // Zones that nobody gets to by then have to wait.
        let reach = format::GROUND_CELL * 0.5 + round + velocity.length() * AHEAD;
        let comes = |n: &&Near| (from - n.at).with_y(0.0).abs().max_element() <= reach;
        for n in near.iter().filter(|n| round >= ROUND || comes(n)) {
            if let Some(t) = self.find(n.zone) {
                self.tables[t].used = self.clock;
                if self.tables[t].state == State::Wanted {
                    self.tables[t].state = State::Asked;
                    out[0] = Ask::Tables { zone: n.zone };
                    return 1;
                }
            } else if let Some(t) = self.make_room(near) {
                self.tables[t] = Table {
                    zone: n.zone,
                    state: State::Asked,
                    given_up: false,
                    used: self.clock,
                    ..self.tables[t]
                };
                out[0] = Ask::Tables { zone: n.zone };
                return 1;
            }
        }
        let n = near[self.clock as usize % near.len()];
        let Some(table) = self
            .find(n.zone)
            .filter(|&t| self.tables[t].state == State::Here)
        else {
            return 0;
        };
        let from = from - n.at;
        let ahead = Line {
            from,
            way: velocity * AHEAD,
            wide: Vec3::splat(BESIDE),
        };
        // At flight speed, prefetch the actual flight corridor before
        // the wider margins. The loader can only return six pages a frame.
        let path = Line {
            wide: Vec3::splat(2.),
            ..ahead
        };
        // The nearest of those that are missing.
        let mut best = [(f32::INFINITY, 0u32); 16];
        let most = out.len().min(best.len());
        let best = &mut best[..most];
        let len = self.tables[table].len;
        let bytes = cast_slice(&self.heads[table][..len]);
        let Ok(solid) = Solid::trusted(bytes) else {
            return 0;
        };
        let slot_of = &self.slot_of[table * MAX_PAGES..(table + 1) * MAX_PAGES];
        for (i, p) in solid.pages.iter().enumerate() {
            if p.kind == SHAPES {
                continue;
            }
            let (min, max) = (Vec3::from(p.min), Vec3::from(p.max));
            let far = from.distance(from.clamp(min, max));
            let on_the_way = ahead.meets(min, max, 1.0);
            if far > round && !on_the_way {
                continue;
            }
            let far = if on_the_way && path.meets(min, max, 1.) {
                far * 0.01
            } else if on_the_way {
                far * 0.25
            } else {
                far
            };
            for page in std::iter::once(i as u32).chain(solid.needs(p).iter().copied()) {
                match slot_of[page as usize] {
                    NONE => {
                        // Sorted in, unless it is there already.
                        if far >= best[most - 1].0 || best.iter().any(|b| b.0 < INF && b.1 == page)
                        {
                            continue;
                        }
                        let at = best.partition_point(|b| b.0 <= far);
                        best[at..].rotate_right(1);
                        best[at] = (far, page);
                    }
                    s if s < BROKEN => self.slots[s as usize].used = self.clock,
                    _ => {}
                }
            }
        }
        const INF: f32 = f32::INFINITY;
        let mut count = 0;
        for &(far, page) in best.iter() {
            if far == INF {
                break;
            }
            self.slot_of[table * MAX_PAGES + page as usize] = ASKED;
            out[count] = Ask::Page { zone: n.zone, page };
            count += 1;
        }
        count
    }

    /// The tables that `ready` misses there. They count as asked for too.
    pub fn plan_tables(&mut self, near: &[Near], at: Vec3, out: &mut [Ask]) -> usize {
        self.clock = self.clock.wrapping_add(1);
        let mut count = 0;
        for n in near.iter().filter(|n| is_near(at, n)) {
            if count == out.len() {
                break;
            }
            let t = match self.find(n.zone) {
                Some(t) if self.tables[t].state != State::Wanted => {
                    self.tables[t].used = self.clock;
                    continue;
                }
                Some(t) => t,
                None => match self.make_room(near) {
                    Some(t) => t,
                    None => break,
                },
            };
            self.tables[t] = Table {
                zone: n.zone,
                state: State::Asked,
                used: self.clock,
                ..self.tables[t]
            };
            out[count] = Ask::Tables { zone: n.zone };
            count += 1;
        }
        count
    }

    /// The pages that `ready` misses with the same numbers. Ask for these before what `plan`
    /// names. They count as asked for too.
    pub fn plan_here(
        &mut self,
        near: &[Near],
        at: Vec3,
        wide: f32,
        down: f32,
        out: &mut [Ask],
    ) -> usize {
        self.plan_line(near, &below(at, wide, down), out)
    }
    /// The same for what `has` asks about: a place, a way from there, and how far round it.
    pub fn plan_way(&mut self, near: &[Near], needs: [Vec3; 3], out: &mut [Ask]) -> usize {
        let [from, way, wide] = needs;
        self.plan_line(near, &Line { from, way, wide }, out)
    }
    fn plan_line(&mut self, near: &[Near], line: &Line, out: &mut [Ask]) -> usize {
        let mut found = [0; 16];
        let most = out.len().min(found.len());
        let (mut count, mut here) = (0, [0u16; 128]);
        let mut there = 0;
        self.each(near, line, 1.0, &mut |i, t, page| {
            let Some(s) = self.solid(t) else { return };
            let needs = s.needs(&s.pages[page as usize]);
            for p in std::iter::once(page).chain(needs.iter().copied()) {
                let k = t * MAX_PAGES + p as usize;
                if self.slot_of[k] < BROKEN && there < here.len() {
                    here[there] = self.slot_of[k];
                    there += 1;
                }
                if count < most && self.slot_of[k] == NONE && !found[..count].contains(&k) {
                    let zone = near[i].zone;
                    (found[count], out[count]) = (k, Ask::Page { zone, page: p });
                    count += 1;
                }
            }
        });
        for &s in &here[..there] {
            self.slots[s as usize].used = self.clock;
        }
        for &k in &found[..count] {
            self.slot_of[k] = ASKED;
        }
        count
    }

    /// What couldn't be had may be asked for again. Call it every few seconds.
    pub fn try_again(&mut self) {
        for s in self.slot_of.iter_mut().filter(|s| **s == BROKEN) {
            *s = NONE;
        }
        for t in self.tables.iter_mut().filter(|t| t.state == State::Broken) {
            t.state = State::Wanted;
        }
    }

    /// A table nobody near needs, emptied.
    fn make_room(&mut self, near: &[Near]) -> Option<usize> {
        let t = (0..ZONES)
            .filter(|&t| {
                let t = &self.tables[t];
                t.state == State::Free || !near.iter().any(|n| n.zone == t.zone)
            })
            .min_by_key(|&t| (self.tables[t].state != State::Free, self.tables[t].used))?;
        if self.tables[t].state != State::Free {
            self.changes = self.changes.wrapping_add(1);
            self.slot_of[t * MAX_PAGES..(t + 1) * MAX_PAGES].fill(NONE);
            self.given_up[t * MAX_PAGES..(t + 1) * MAX_PAGES].fill(false);
            for s in self.slots[..self.used]
                .iter_mut()
                .filter(|s| s.table as usize == t)
            {
                (s.page, s.used) = (NONE, 0);
            }
            self.tables[t].state = State::Free;
        }
        Some(t)
    }

    /// The zone's `SOLI` chunk, checked by `Solid::parse`; empty if it has none.
    pub fn put_tables(&mut self, zone: u32, bytes: &[u8]) {
        self.fill_tables(zone, bytes.len(), |to| to.copy_from_slice(bytes));
    }

    /// The same with `len` bytes that `fill` writes straight to their place.
    pub fn fill_tables(&mut self, zone: u32, len: usize, fill: impl FnOnce(&mut [u8])) {
        let Some(t) = self
            .find(zone)
            .filter(|&t| self.tables[t].state == State::Asked)
        else {
            return;
        };
        (self.tables[t].state, self.tables[t].given_up) = (State::Nothing, false);
        self.changes = self.changes.wrapping_add(1);
        if len == 0 || len > MAX_TABLES || !len.is_multiple_of(4) {
            return;
        }
        let len = len / 4;
        if self.heads[t].len() < len {
            self.heads[t] = Box::default();
            self.heads[t] = vec![0; len.next_multiple_of(HEAD).min(TABLES)].into_boxed_slice();
        }
        fill(cast_slice_mut(&mut self.heads[t][..len]));
        self.tables[t].len = len;
        self.tables[t].state = State::Here;
        let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
        match Solid::trusted(cast_slice(&self.heads[t][..len])).ok() {
            Some(s) => {
                self.indices[t].build(s.pages);
                for p in s.pages.iter().filter(|p| p.kind != SHAPES) {
                    min = min.min(p.min.into());
                    max = max.max(p.max.into());
                }
            }
            None => self.tables[t].state = State::Nothing,
        }
        (self.tables[t].min, self.tables[t].max) = (min, max);
    }

    /// They can't be had. That isn't the same as a zone without shapes.
    pub fn no_tables(&mut self, zone: u32) {
        let asked = |t: &&mut Table| t.zone == zone && t.state == State::Asked;
        if let Some(t) = self.tables.iter_mut().find(asked) {
            (t.state, t.given_up) = (State::Broken, true);
        }
    }

    /// A page as `Solid::unpack` made it; `None` if it can't be had.
    pub fn put_page(&mut self, zone: u32, page: u32, words: Option<&[u32]>) {
        let words = words.filter(|w| w.len() == SLOT);
        self.fill_page(
            zone,
            page,
            words.map(|w| |to: &mut [u32]| to.copy_from_slice(w)),
        );
    }

    /// The same with the `SLOT` words that `fill` writes straight to their place.
    pub fn fill_page(&mut self, zone: u32, page: u32, fill: Option<impl FnOnce(&mut [u32])>) {
        let Some(t) = self.find(zone) else { return };
        let at = t * MAX_PAGES + page as usize;
        if page as usize >= MAX_PAGES || self.slot_of[at] != ASKED {
            return;
        }
        let Some(fill) = fill else {
            (self.slot_of[at], self.given_up[at]) = (BROKEN, true);
            return;
        };
        let Some(s) = self.free_slot() else {
            // Asked for again once there is room.
            self.slot_of[at] = NONE;
            self.short += 1;
            return;
        };
        let (block, first) = (s / BLOCK, s % BLOCK * SLOT);
        while self.blocks.len() <= block {
            let new = vec![0; BLOCK * SLOT].into_boxed_slice();
            self.blocks.push(new);
        }
        fill(&mut self.blocks[block][first..first + SLOT]);
        self.slots[s] = Slot {
            table: t as u8,
            page: page as u16,
            used: self.clock,
            on_foot: false,
        };
        (self.slot_of[at], self.given_up[at]) = (s as u16, false);
        self.slots[s].on_foot = (self.view(t, page)).is_some_and(|v| v.kinds.iter().any(|k| k & ON_FOOT != 0));
        self.on_foot = self.slots[..self.used].iter().any(|s| s.on_foot);
        self.changed();
        self.came = self.came.wrapping_add(1);
    }

    /// Nothing that was asked for will come any more: it may be asked for again.
    pub fn forget_asked(&mut self) {
        self.slot_of
            .iter_mut()
            .filter(|s| **s == ASKED)
            .for_each(|s| *s = NONE);
        for t in self.tables.iter_mut().filter(|t| t.state == State::Asked) {
            t.state = if t.given_up {
                State::Wanted
            } else {
                State::Free
            };
        }
    }

    /// From now on it begins no more than `pages` slots, and puts new pages in the place of old ones.
    pub fn at_most(&mut self, pages: usize) {
        self.most = pages.min(SLOTS);
    }
    /// Whether one more page would find a slot.
    pub fn has_room(&self) -> bool {
        self.used < self.most || self.oldest().is_some()
    }
    /// The slot that wasn't used for longest, if that is long enough.
    fn oldest(&self) -> Option<usize> {
        let s = (0..self.used).min_by_key(|&s| self.slots[s].used)?;
        let old = &self.slots[s];
        // Each zone is looked at every few calls, so what was used just now stays.
        let long = self.clock.wrapping_sub(old.used) >= 2 * ZONES as u32;
        (old.page == NONE || long).then_some(s)
    }

    fn free_slot(&mut self) -> Option<usize> {
        if self.used < self.most {
            self.used += 1;
            return Some(self.used - 1);
        }
        let s = self.oldest()?;
        let old = self.slots[s];
        if old.page != NONE {
            self.slot_of[old.table as usize * MAX_PAGES + old.page as usize] = NONE;
        }
        Some(s)
    }

    /// Pages that something may meet that stays in reach of `line`.
    pub(crate) fn close(&self, near: &[Near], line: &Line) -> Close {
        let mut c = Close {
            list: [(0, 0, 0); CLOSE],
            count: 0,
            full: false,
        };
        self.each(near, line, 1.0, &mut |n, t, page| {
            if self.slot_of[t * MAX_PAGES + page as usize] >= BROKEN {
                self.missed.fetch_add(1, Relaxed);
            }
            if c.count == CLOSE {
                c.full = true;
            } else {
                c.list[c.count] = (n as u8, t as u8, page as u16);
                c.count += 1;
            }
        });
        c
    }

    fn each(&self, near: &[Near], line: &Line, most: f32, f: &mut dyn FnMut(usize, usize, u32)) {
        for (i, n) in near.iter().enumerate() {
            let Some(t) = self.find(n.zone) else { continue };
            let own = Line {
                from: line.from - n.at,
                ..*line
            };
            let table = &self.tables[t];
            if table.state != State::Here || !own.meets(table.min, table.max, most) {
                continue;
            }
            let Some(solid) = self.solid(t) else { continue };
            self.indices[t].each(&own, |k| {
                let p = &solid.pages[k];
                if own.meets(p.min.into(), p.max.into(), most) {
                    f(i, t, k as u32);
                }
            });
        }
    }

    /// Every triangle that `line` may meet, moved to where `line` counts from. Without those that hold only whoever is
    /// on foot.
    pub(crate) fn triangles(
        &self,
        near: &[Near],
        close: &Close,
        line: &Line,
        f: &mut dyn FnMut(Tri, &mut f32),
    ) {
        self.triangles_on_foot(near, close, line, &mut |t, most| {
            if t.2 & ON_FOOT == 0 {
                f(t, most);
            }
        });
    }
    /// The same with those.
    pub(crate) fn triangles_on_foot(
        &self,
        near: &[Near],
        close: &Close,
        line: &Line,
        f: &mut dyn FnMut(Tri, &mut f32),
    ) {
        self.still(near, close, line, f);
        self.moved_things(near, line, f);
    }
    /// Those of loose things alone that somebody has come close to.
    pub(crate) fn moved_things(&self, near: &[Near], line: &Line, f: &mut dyn FnMut(Tri, &mut f32)) {
        if self.things.is_quiet() {
            return;
        }
        let mut most = 1.0f32;
        for n in near {
            let own = Line {
                from: line.from - n.at,
                ..*line
            };
            let mut moved = |(tri, double, kind): Tri, most: &mut f32| {
                f((tri.map(|p| p + n.at), double, kind), most);
            };
            self.things.each(n.zone, &own, &mut most, &mut moved);
        }
    }

    /// What holds only whoever is on foot, and all else in the same pages. Nothing where no page has any.
    pub(crate) fn with_on_foot(&self, near: &[Near], line: &Line, f: &mut dyn FnMut(Tri, &mut f32)) {
        if self.on_foot {
            self.in_pages(near, &self.close(near, line), line, true, f);
        }
    }

    /// The same without loose things that somebody has come close to.
    pub(crate) fn still(
        &self,
        near: &[Near],
        close: &Close,
        line: &Line,
        f: &mut dyn FnMut(Tri, &mut f32),
    ) {
        self.in_pages(near, close, line, false, f);
    }
    fn in_pages(
        &self,
        near: &[Near],
        close: &Close,
        line: &Line,
        only_with_on_foot: bool,
        f: &mut dyn FnMut(Tri, &mut f32),
    ) {
        let counts = |t: usize, page: u32| {
            let slot = self.slot_of[t * MAX_PAGES + page as usize];
            !only_with_on_foot || slot < BROKEN && self.slots[slot as usize].on_foot
        };
        let mut most = 1.0f32;
        let mut page = |n: usize, t: usize, page: u32| {
            let Some(v) = self.view(t, page) else { return };
            let at = near[n].at;
            let own = Line {
                from: line.from - at,
                ..*line
            };
            let (quiet, zone) = (self.things.is_quiet(), near[n].zone);
            let mut moved = |(tri, double, kind): Tri, most: &mut f32| {
                if quiet || !self.things.is_gone(zone, &tri) {
                    f((tri.map(|p| p + at), double, kind), most);
                }
            };
            if v.head.kind == LAND {
                if counts(t, page) {
                    land(&v, &own, &mut most, &mut moved);
                }
            } else if v.head.kind == COPIES {
                let Some(solid) = self.solid(t) else { return };
                let mut shape = |s: u32| {
                    let s = solid.shapes.get(s as usize)?;
                    let page = self.view(t, s.page);
                    if !counts(t, s.page) {
                        return None;
                    }
                    if page.is_none() {
                        self.missed.fetch_add(1, Relaxed);
                    }
                    Some((s, page?))
                };
                copies(&v, &own, &mut most, &mut shape, &mut moved);
            }
        };
        if close.full {
            self.each(near, line, 1.0, &mut |n, t, p| page(n, t, p));
        } else {
            for &(n, t, p) in &close.list[..close.count] {
                page(n as usize, t as usize, p as u32);
            }
        }
    }

    /// Whether everything is here that a body at `at` may touch: `wide` metres round it and
    /// `down` metres below. False too while it isn't known what a zone has.
    pub fn ready(&self, near: &[Near], at: Vec3, wide: f32, down: f32) -> bool {
        self.here(near, &below(at, wide, down), false)
    }
    /// The same, but what couldn't be had doesn't count: it may never come.
    pub fn ready_or_given_up(&self, near: &[Near], at: Vec3, wide: f32, down: f32) -> bool {
        self.here(near, &below(at, wide, down), true)
    }

    /// Whether everything is here that a box of `wide` metres to each side of `at` may touch on `way`.
    pub fn has(&self, near: &[Near], at: Vec3, way: Vec3, wide: Vec3) -> bool {
        let line = Line {
            from: at,
            way,
            wide,
        };
        self.here(near, &line, false)
    }

    fn here(&self, near: &[Near], line: &Line, or_given_up: bool) -> bool {
        let mut here = near.iter().all(|n| {
            !is_near(line.from, n)
                || self.has_shapes(n.zone).is_some()
                || or_given_up && self.find(n.zone).is_some_and(|t| self.tables[t].given_up)
        });
        self.each(near, line, 1.0, &mut |_, t, page| {
            let there = |p: u32| {
                let k = t * MAX_PAGES + p as usize;
                self.slot_of[k] < BROKEN || or_given_up && self.given_up[k]
            };
            here &= there(page);
            if let Some(s) = self.solid(t) {
                here &= s.needs(&s.pages[page as usize]).iter().all(|&p| there(p));
            }
        });
        here
    }

    /// The lowest place of any solid thing near.
    pub fn lowest(&self, near: &[Near]) -> Option<f32> {
        near.iter()
            .filter_map(|n| {
                let t = &self.tables[self.find(n.zone)?];
                (t.state == State::Here).then_some(t.min.y + n.at.y)
            })
            .reduce(f32::min)
    }

    /// Whether a place is inside something: most lines from it meet the back of a surface
    /// first.
    pub fn inside(&self, near: &[Near], at: Vec3) -> bool {
        let mut lines = Lines::new(at);
        loop {
            if let Some(inside) = lines.next(self, near).0 {
                return inside;
            }
        }
    }
}

/// Lines from a place to all sides, one after the other, until it is known whether that is inside something.
#[derive(Clone, Copy)]
pub(crate) struct Lines {
    at: Vec3,
    done: usize,
    backs: usize,
    hits: usize,
}
impl Lines {
    const LONG: f32 = 150.0;
    const WAYS: [[f32; 3]; 10] = [
        // Up,
        [0.3, 1.0, 0.2],
        [-0.5, 1.0, 0.4],
        [0.1, 1.0, -0.6],
        // level,
        [1.0, 0.1, 0.2],
        [-0.3, 0.12, 1.0],
        [-1.0, 0.08, -0.25],
        [0.2, 0.15, -1.0],
        // and down. Under open land those meet nothing.
        [0.4, -1.0, 0.1],
        [-0.3, -1.0, 0.5],
        [-0.2, -1.0, -0.4],
    ];
    /// So many of them must meet a surface, and so many its back.
    const HITS: usize = 9;
    const BACKS: usize = 6;

    pub fn new(at: Vec3) -> Lines {
        Lines { at, done: 0, backs: 0, hits: 0 }
    }
    /// One line more. Whether it is inside, once that is known, and how many triangles it was near to.
    pub fn next(&mut self, pages: &Pages, near: &[Near]) -> (Option<bool>, u32) {
        let way = Vec3::from(Self::WAYS[self.done]).normalize() * Self::LONG;
        let line = Line { from: self.at, way, wide: Vec3::splat(0.001) };
        let close = pages.close(near, &line);
        let (mut back, mut many) = (None, 0);
        pages.triangles(near, &close, &line, &mut |(tri, ..), most| {
            many += 1;
            if let Some((t, b)) = ray(self.at, way, tri).filter(|h| h.0 < *most) {
                *most = t;
                back = Some(b);
            }
        });
        self.done += 1;
        self.hits += usize::from(back.is_some());
        self.backs += usize::from(back == Some(true));
        let left = Self::WAYS.len() - self.done;
        let known = if self.hits >= Self::HITS && self.backs >= Self::BACKS {
            Some(true)
        } else if self.hits + left < Self::HITS || self.backs + left < Self::BACKS {
            Some(false)
        } else {
            None
        };
        (known, many)
    }
}
