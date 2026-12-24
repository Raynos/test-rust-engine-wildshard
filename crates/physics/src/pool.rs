//! The pages round the camera, in slots of a fixed size, and what a body meets in them.

use crate::ray;
use crate::scene::Scene;
use crate::tumble::Things;
use crate::walk::{Line, Tri, copies, land};
use crate::wind::{Air, Winds};
use bytemuck::{cast_slice, cast_slice_mut};
use format::solid::{COPIES, LAND, MAX_PAGES, MAX_TABLES, SHAPES, SLOT, Solid, SolidView};
use glam::Vec3;
use std::cell::RefCell;
use std::ops::{Deref, DerefMut};
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};

/// Kinds of zone whose tables are kept at once: the own cell and the eight round it may all
/// be different.
pub const ZONES: usize = 9;
pub const TABLES: usize = MAX_TABLES / 4;
/// Together with the tables, 31 MiB, leaving space for query scratch.
const SLOTS: usize = (31 * 1024 * 1024 / 4 - ZONES * TABLES) / SLOT;
/// Metres round the camera in which pages are wanted, and seconds ahead of it.
const ROUND: f32 = 200.0;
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
        Self { pages: Pages::new(), scene: RefCell::default() }
    }
    /// The pages alone, for many who each have a scene.
    pub fn into_pages(self) -> Pages {
        self.pages
    }
    pub(crate) fn here(&self) -> Here<'_> {
        Here { pages: &self.pages, scene: &self.scene }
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

/// The pages, which any number of threads may look at, with the scene of one body.
#[derive(Clone, Copy)]
pub(crate) struct Here<'a> {
    pub pages: &'a Pages,
    pub scene: &'a RefCell<Scene>,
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
    /// The tables of `ZONES` zones, then the slots.
    words: Box<[u32]>,
    tables: [Table; ZONES],
    /// For each table and page its slot, or what else is known of it.
    slot_of: Box<[u16]>,
    /// The same for whether it couldn't be had, and hasn't come since.
    given_up: Box<[bool]>,
    slots: Box<[Slot]>,
    used: usize,
    /// Goes up with each `plan`.
    clock: u32,
    short: u32,
    missed: AtomicU32,
    /// Goes up with everything that comes.
    changes: u32,
    /// The same for pages alone.
    came: u32,
    pub(crate) air: Air,
    pub(crate) things: Things,
}

fn below(at: Vec3, wide: f32, down: f32) -> Line {
    Line {
        from: at,
        way: Vec3::Y * -down,
        wide: Vec3::splat(wide),
    }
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
            words: vec![0; ZONES * TABLES + SLOTS * SLOT].into_boxed_slice(),
            tables: [free; ZONES],
            slot_of: vec![NONE; ZONES * MAX_PAGES].into_boxed_slice(),
            given_up: vec![false; ZONES * MAX_PAGES].into_boxed_slice(),
            slots: vec![
                Slot {
                    table: 0,
                    page: NONE,
                    used: 0
                };
                SLOTS
            ]
            .into_boxed_slice(),
            used: 0,
            clock: 0,
            short: 0,
            missed: AtomicU32::new(0),
            changes: 0,
            came: 0,
            air: Air::default(),
            things: Things::default(),
        }
    }

    /// The winds of a zone, which stay from then on.
    pub fn put_winds(&mut self, zone: u32, winds: Winds) {
        self.air.put(zone, winds);
    }

    /// Whether a place lies in rock that a wind carries people through: there is nothing to see there.
    pub fn is_dark(&self, near: &[Near], at: Vec3) -> bool {
        self.air.is_dark(near, at)
    }

    pub fn bytes(&self) -> usize {
        ZONES * 32 * 1024
            + self.words.len() * 4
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
        let first = table * TABLES;
        Solid::trusted(cast_slice(&self.words[first..first + t.len])).ok()
    }

    fn view(&self, table: usize, page: u32) -> Option<SolidView<'_>> {
        let slot = self.slot_of[table * MAX_PAGES + page as usize];
        let first = ZONES * TABLES + slot as usize * SLOT;
        (slot < BROKEN).then(|| SolidView::new(&self.words[first..first + SLOT]))
    }

    /// What to fetch next, most urgent first; returns how many. Looks at one zone a call, so
    /// call it every frame. What it names counts as asked for until its answer comes.
    pub fn plan(&mut self, near: &[Near], from: Vec3, velocity: Vec3, out: &mut [Ask]) -> usize {
        if near.is_empty() || out.is_empty() {
            return 0;
        }
        self.clock = self.clock.wrapping_add(1);
        for n in near {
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
        let (tables, _) = self.words.split_at(ZONES * TABLES);
        let bytes = cast_slice(&tables[table * TABLES..table * TABLES + len]);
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
            if far > ROUND && !on_the_way {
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
        let mut count = 0;
        self.each(near, line, 1.0, &mut |i, t, page| {
            let Some(s) = self.solid(t) else { return };
            let needs = s.needs(&s.pages[page as usize]);
            for p in std::iter::once(page).chain(needs.iter().copied()) {
                let k = t * MAX_PAGES + p as usize;
                if count < most && self.slot_of[k] == NONE && !found[..count].contains(&k) {
                    let zone = near[i].zone;
                    (found[count], out[count]) = (k, Ask::Page { zone, page: p });
                    count += 1;
                }
            }
        });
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
        fill(cast_slice_mut(
            &mut self.words[t * TABLES..t * TABLES + len],
        ));
        self.tables[t].len = len;
        self.tables[t].state = State::Here;
        let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
        match Solid::trusted(cast_slice(&self.words[t * TABLES..t * TABLES + len])).ok() {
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
        let first = ZONES * TABLES + s * SLOT;
        fill(&mut self.words[first..first + SLOT]);
        self.slots[s] = Slot {
            table: t as u8,
            page: page as u16,
            used: self.clock,
        };
        (self.slot_of[at], self.given_up[at]) = (s as u16, false);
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

    fn free_slot(&mut self) -> Option<usize> {
        if self.used < SLOTS {
            self.used += 1;
            return Some(self.used - 1);
        }
        // Each zone is looked at every few calls, so what was used just now stays.
        let s = (0..SLOTS).min_by_key(|&s| self.slots[s].used)?;
        let old = self.slots[s];
        if old.page != NONE {
            if self.clock.wrapping_sub(old.used) < 2 * ZONES as u32 {
                return None;
            }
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

    /// Every triangle that `line` may meet, moved to where `line` counts from.
    pub(crate) fn triangles(
        &self,
        near: &[Near],
        close: &Close,
        line: &Line,
        f: &mut dyn FnMut(Tri, &mut f32),
    ) {
        self.still(near, close, line, f);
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

    /// The same without loose things that somebody has come close to.
    pub(crate) fn still(
        &self,
        near: &[Near],
        close: &Close,
        line: &Line,
        f: &mut dyn FnMut(Tri, &mut f32),
    ) {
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
                land(&v, &own, &mut most, &mut moved);
            } else if v.head.kind == COPIES {
                let Some(solid) = self.solid(t) else { return };
                let mut shape = |s: u32| {
                    let s = solid.shapes.get(s as usize)?;
                    let page = self.view(t, s.page);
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
            // Zones further off can't matter: their pages are asked for later.
            (line.from - n.at).with_y(0.0).abs().max_element() > format::GROUND_CELL * 0.6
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
        const LONG: f32 = 150.0;
        let up = [[0.3, 1.0, 0.2], [-0.5, 1.0, 0.4], [0.1, 1.0, -0.6]];
        let level = [
            [1.0, 0.1, 0.2],
            [-0.3, 0.12, 1.0],
            [-1.0, 0.08, -0.25],
            [0.2, 0.15, -1.0],
        ];
        let down = [[0.4, -1.0, 0.1], [-0.3, -1.0, 0.5], [-0.2, -1.0, -0.4]];
        let (mut backs, mut fronts) = (0, 0);
        for d in up.iter().chain(&level).chain(&down) {
            let way = Vec3::from(*d).normalize() * LONG;
            let line = Line {
                from: at,
                way,
                wide: Vec3::splat(0.001),
            };
            let close = self.close(near, &line);
            let mut back = None;
            self.triangles(near, &close, &line, &mut |(tri, ..), most| {
                if let Some((t, b)) = ray(at, way, tri).filter(|h| h.0 < *most) {
                    *most = t;
                    back = Some(b);
                }
            });
            match back {
                Some(true) => backs += 1,
                Some(false) => fronts += 1,
                None => {}
            }
        }
        // Under open land the lines downwards meet nothing.
        backs >= 6 && backs + fronts >= 9
    }
}
