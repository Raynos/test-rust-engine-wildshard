//! The pages round the camera, in slots of a fixed size, and what a body meets in them.

use crate::body::{Body, Hit, against, nearest, overlap, ray};
use crate::walk::{Line, Tri, copies, land};
use bytemuck::{cast_slice, cast_slice_mut};
use format::solid::{COPIES, LAND, MAX_PAGES, MAX_TABLES, SHAPES, SLOT, Solid, SolidView};
use glam::Vec3;
use std::cell::Cell;

/// Kinds of zone whose tables are kept at once: the own cell and the eight round it may all
/// be different.
pub const ZONES: usize = 9;
pub const TABLES: usize = MAX_TABLES / 4;
/// Together with the tables, 32 MB.
const SLOTS: usize = (32 * 1024 * 1024 / 4 - ZONES * TABLES) / SLOT;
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
    Asked,
    /// The zone has no solid shapes.
    Nothing,
    Here,
}

#[derive(Clone, Copy)]
struct Table {
    zone: u32,
    state: State,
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

const FEW: usize = 320;
/// The triangles in some small space.
pub(crate) struct Few {
    list: [Tri; FEW],
    count: usize,
    full: bool,
    low: Vec3,
    high: Vec3,
}

impl Few {
    const NONE: Self = Self {
        list: [([Vec3::ZERO; 3], false, 0); FEW],
        count: 0,
        full: false,
        low: Vec3::ZERO,
        high: Vec3::ZERO,
    };
    /// No sweep fits in it, so each looks for itself.
    pub const ELSEWHERE: Self = Self::NONE;
}

/// Puts a triangle into `best` if it is met sooner than that, and no less squarely than
/// `square`: 0 is along it, 1 is head on.
#[inline]
#[allow(clippy::too_many_arguments, reason = "the inner loop of every sweep")]
fn nearer(
    body: &Body,
    from: Vec3,
    way: Vec3,
    wide: Vec3,
    square: f32,
    (tri, double, kind): Tri,
    most: &mut f32,
    best: &mut Option<Hit>,
) {
    // A box holds eight triangles, and most of them are out of reach.
    let to = from + way * *most;
    let (low, high) = (from.min(to) - wide, from.max(to) + wide);
    let (min, max) = (tri[0].min(tri[1]).min(tri[2]), tri[0].max(tri[1]).max(tri[2]));
    if min.cmpgt(high).any() || max.cmplt(low).any() {
        return;
    }
    if let Some(h) = against(body, from, way, *most, tri, double, kind) {
        if square > 0.0 && -way.dot(h.normal) < square * way.length() {
            return;
        }
        // Of two at once, the one that is more in the way.
        let first = best.is_none_or(|b| {
            h.part < b.part || (h.part == b.part && way.dot(h.normal) < way.dot(b.normal))
        });
        if first {
            *most = h.part;
            *best = Some(h);
        }
    }
}


pub struct Touch {
    /// The tables of `ZONES` zones, then the slots.
    words: Box<[u32]>,
    tables: [Table; ZONES],
    /// For each table and page its slot, or what else is known of it.
    slot_of: Box<[u16]>,
    slots: Box<[Slot]>,
    used: usize,
    /// Goes up with each `plan`.
    clock: u32,
    short: u32,
    missed: Cell<u32>,
    /// Goes up with everything that comes.
    changes: u32,
}

/// Pages a body may meet on its next steps.
pub(crate) struct Close {
    list: [(u8, u8, u16); CLOSE],
    count: usize,
    /// There were more, so all have to be looked at each time.
    full: bool,
}

impl Default for Touch {
    fn default() -> Self {
        Self::new()
    }
}

impl Touch {
    /// Takes all the memory it will ever use.
    pub fn new() -> Self {
        let free = Table {
            zone: 0,
            state: State::Free,
            len: 0,
            min: Vec3::ZERO,
            max: Vec3::ZERO,
            used: 0,
        };
        Self {
            words: vec![0; ZONES * TABLES + SLOTS * SLOT].into_boxed_slice(),
            tables: [free; ZONES],
            slot_of: vec![NONE; ZONES * MAX_PAGES].into_boxed_slice(),
            slots: vec![Slot { table: 0, page: NONE, used: 0 }; SLOTS].into_boxed_slice(),
            used: 0,
            clock: 0,
            short: 0,
            missed: Cell::new(0),
            changes: 0,
        }
    }

    pub fn bytes(&self) -> usize {
        self.words.len() * 4 + self.slot_of.len() * 2 + size_of_val(&*self.slots)
    }

    pub fn stats(&self) -> Stats {
        let pages = self.slots[..self.used].iter().filter(|s| s.page != NONE).count() as u32;
        Stats { pages, short: self.short, missed: self.missed.get() }
    }

    /// As long as this stays the same, so does what a sweep meets.
    pub(crate) fn changes(&self) -> u32 {
        self.changes
    }

    fn find(&self, zone: u32) -> Option<usize> {
        self.tables.iter().position(|t| t.state != State::Free && t.zone == zone)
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
            } else if let Some(t) = self.make_room(near) {
                self.tables[t] =
                    Table { zone: n.zone, state: State::Asked, used: self.clock, ..self.tables[t] };
                out[0] = Ask::Tables { zone: n.zone };
                return 1;
            }
        }
        let n = near[self.clock as usize % near.len()];
        let Some(table) = self.find(n.zone).filter(|&t| self.tables[t].state == State::Here) else {
            return 0;
        };
        let from = from - n.at;
        let ahead = Line { from, way: velocity * AHEAD, wide: Vec3::splat(BESIDE) };
        // The nearest of those that are missing.
        let mut best = [(f32::INFINITY, 0u32); 16];
        let most = out.len().min(best.len());
        let best = &mut best[..most];
        let len = self.tables[table].len;
        let (tables, _) = self.words.split_at(ZONES * TABLES);
        let bytes = cast_slice(&tables[table * TABLES..table * TABLES + len]);
        let Ok(solid) = Solid::trusted(bytes) else { return 0 };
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
            let far = if on_the_way { far * 0.25 } else { far };
            for page in std::iter::once(i as u32).chain(solid.needs(p).iter().copied()) {
                match slot_of[page as usize] {
                    NONE => {
                        // Sorted in, unless it is there already.
                        if far >= best[most - 1].0 || best.iter().any(|b| b.0 < INF && b.1 == page) {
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

    /// A table nobody near needs, emptied.
    fn make_room(&mut self, near: &[Near]) -> Option<usize> {
        let t = (0..ZONES)
            .filter(|&t| {
                let t = &self.tables[t];
                t.state == State::Free || !near.iter().any(|n| n.zone == t.zone)
            })
            .min_by_key(|&t| (self.tables[t].state != State::Free, self.tables[t].used))?;
        if self.tables[t].state != State::Free {
            self.slot_of[t * MAX_PAGES..(t + 1) * MAX_PAGES].fill(NONE);
            for s in self.slots[..self.used].iter_mut().filter(|s| s.table as usize == t) {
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
        let Some(t) = self.find(zone).filter(|&t| self.tables[t].state == State::Asked) else {
            return;
        };
        self.tables[t].state = State::Nothing;
        self.changes = self.changes.wrapping_add(1);
        if len == 0 || len > MAX_TABLES || !len.is_multiple_of(4) {
            return;
        }
        let len = len / 4;
        fill(cast_slice_mut(&mut self.words[t * TABLES..t * TABLES + len]));
        self.tables[t].len = len;
        self.tables[t].state = State::Here;
        let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
        match self.solid(t) {
            Some(s) => {
                for p in s.pages.iter().filter(|p| p.kind != SHAPES) {
                    min = min.min(p.min.into());
                    max = max.max(p.max.into());
                }
            }
            None => self.tables[t].state = State::Nothing,
        }
        (self.tables[t].min, self.tables[t].max) = (min, max);
    }

    /// A page as `Solid::unpack` made it; `None` if it can't be had.
    pub fn put_page(&mut self, zone: u32, page: u32, words: Option<&[u32]>) {
        let words = words.filter(|w| w.len() == SLOT);
        self.fill_page(zone, page, words.map(|w| |to: &mut [u32]| to.copy_from_slice(w)));
    }

    /// The same with the `SLOT` words that `fill` writes straight to their place.
    pub fn fill_page(&mut self, zone: u32, page: u32, fill: Option<impl FnOnce(&mut [u32])>) {
        let Some(t) = self.find(zone) else { return };
        let at = t * MAX_PAGES + page as usize;
        if page as usize >= MAX_PAGES || self.slot_of[at] != ASKED {
            return;
        }
        let Some(fill) = fill else {
            self.slot_of[at] = BROKEN;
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
        self.slots[s] = Slot { table: t as u8, page: page as u16, used: self.clock };
        self.slot_of[at] = s as u16;
        self.changes = self.changes.wrapping_add(1);
    }

    /// Nothing that was asked for will come any more: it may be asked for again.
    pub fn forget_asked(&mut self) {
        self.slot_of.iter_mut().filter(|s| **s == ASKED).for_each(|s| *s = NONE);
        for t in self.tables.iter_mut().filter(|t| t.state == State::Asked) {
            t.state = State::Free;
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
        let mut c = Close { list: [(0, 0, 0); CLOSE], count: 0, full: false };
        self.each(near, line, 1.0, &mut |n, t, page| {
            if self.slot_of[t * MAX_PAGES + page as usize] >= BROKEN {
                self.missed.set(self.missed.get().wrapping_add(1));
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
            let own = Line { from: line.from - n.at, ..*line };
            let table = &self.tables[t];
            if table.state != State::Here || !own.meets(table.min, table.max, most) {
                continue;
            }
            let Some(solid) = self.solid(t) else { continue };
            for (k, p) in solid.pages.iter().enumerate() {
                if p.kind != SHAPES && own.meets(p.min.into(), p.max.into(), most) {
                    f(i, t, k as u32);
                }
            }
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
        let mut most = 1.0f32;
        let mut page = |n: usize, t: usize, page: u32| {
            let Some(v) = self.view(t, page) else { return };
            let at = near[n].at;
            let own = Line { from: line.from - at, ..*line };
            let mut moved = |(tri, double, kind): Tri, most: &mut f32| {
                f((tri.map(|p| p + at), double, kind), most);
            };
            if v.head.kind == LAND {
                land(&v, &own, &mut most, &mut moved);
            } else if v.head.kind == COPIES {
                let Some(solid) = self.solid(t) else { return };
                let mut shape = |s: u32| {
                    let s = solid.shapes.get(s as usize)?;
                    let page = self.view(t, s.page);
                    if page.is_none() {
                        self.missed.set(self.missed.get().wrapping_add(1));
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

    pub(crate) fn sweep_close(
        &self,
        near: &[Near],
        close: &Close,
        body: &Body,
        from: Vec3,
        way: Vec3,
        square: f32,
    ) -> Option<Hit> {
        let wide = body.half.abs() + Vec3::splat(body.radius + 0.01);
        let mut best: Option<Hit> = None;
        self.triangles(near, close, &Line { from, way, wide }, &mut |tri, most| {
            nearer(body, from, way, wide, square, tri, most, &mut best);
        });
        best
    }

    /// Moves `body` from `from` by `way`: what it meets first, if anything.
    pub fn sweep(&self, near: &[Near], body: &Body, from: Vec3, way: Vec3) -> Option<Hit> {
        let wide = body.half.abs() + Vec3::splat(body.radius + 0.01);
        let close = self.close(near, &Line { from, way, wide });
        self.sweep_close(near, &close, body, from, way, 0.0)
    }

    /// How `body` at `at` gets out of the surfaces that it is partly in: nothing if it is free.
    pub fn out_of(&self, near: &[Near], body: &Body, at: Vec3) -> Vec3 {
        let mut out = Vec3::ZERO;
        for _ in 0..8 {
            let from = at + out;
            let wide = body.half.abs() + Vec3::splat(body.radius);
            let line = Line { from, way: Vec3::ZERO, wide };
            let close = self.close(near, &line);
            let mut deepest: Option<(f32, Vec3)> = None;
            self.triangles(near, &close, &line, &mut |(tri, double, _), _| {
                if let Some((depth, normal)) = overlap(body, from, tri, double)
                    && deepest.is_none_or(|d| depth > d.0)
                {
                    deepest = Some((depth, normal));
                }
            });
            let Some((depth, normal)) = deepest else { break };
            out += normal * (depth + 0.002);
        }
        out
    }

    /// What there is between two corners, for several sweeps in there.
    pub(crate) fn few(&self, near: &[Near], low: Vec3, high: Vec3) -> Few {
        let mut few = Few { low, high, ..Few::NONE };
        let (from, wide) = ((low + high) * 0.5, (high - low) * 0.5);
        let line = Line { from, way: Vec3::ZERO, wide };
        let close = self.close(near, &line);
        self.triangles(near, &close, &line, &mut |tri, _| {
            let [a, b, c] = tri.0;
            if a.min(b).min(c).cmpgt(high).any() || a.max(b).max(c).cmplt(low).any() {
                return;
            }
            if few.count == FEW {
                few.full = true;
            } else {
                few.list[few.count] = tri;
                few.count += 1;
            }
        });
        few
    }

    /// `sweep` among those, if it stays there and they aren't too many. What is met less
    /// squarely than `square` doesn't count.
    pub(crate) fn sweep_few(
        &self,
        near: &[Near],
        few: &Few,
        body: &Body,
        from: Vec3,
        way: Vec3,
        square: f32,
    ) -> Option<Hit> {
        let wide = body.half.abs() + Vec3::splat(body.radius + 0.01);
        let (low, high) = (from.min(from + way) - wide, from.max(from + way) + wide);
        if few.full || low.cmplt(few.low).any() || high.cmpgt(few.high).any() {
            let close = self.close(near, &Line { from, way, wide });
            return self.sweep_close(near, &close, body, from, way, square);
        }
        let (mut best, mut most) = (None, 1.0);
        for &tri in &few.list[..few.count] {
            nearer(body, from, way, wide, square, tri, &mut most, &mut best);
        }
        best
    }

    /// Whether everything is here that a body at `at` may touch: `wide` metres round it and
    /// `down` metres below. False too while it isn't known what a zone has.
    pub fn ready(&self, near: &[Near], at: Vec3, wide: f32, down: f32) -> bool {
        let line = Line { from: at, way: Vec3::Y * -down, wide: Vec3::splat(wide) };
        let mut here = near.iter().all(|n| {
            // Zones further off can't matter: their pages are asked for later.
            (at - n.at).with_y(0.0).abs().max_element() > format::GROUND_CELL * 0.6
                || self.has_shapes(n.zone).is_some()
        });
        self.each(near, &line, 1.0, &mut |_, t, page| {
            let there = |p: u32| {
                // What is broken never comes: better to fall and be put back.
                let s = self.slot_of[t * MAX_PAGES + p as usize];
                s != NONE && s != ASKED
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

    /// How the most level of the surfaces at a place faces.
    pub(crate) fn flattest(&self, near: &[Near], at: Vec3) -> Option<Vec3> {
        const ROUND: f32 = 0.02;
        let line = Line { from: at, way: Vec3::ZERO, wide: Vec3::splat(ROUND) };
        let close = self.close(near, &line);
        let mut best: Option<Vec3> = None;
        self.triangles(near, &close, &line, &mut |(tri, double, _), _| {
            let n = (tri[1] - tri[0]).cross(tri[2] - tri[0]).normalize_or_zero();
            let n = if double && n.y < 0.0 { -n } else { n };
            if n.y > best.map_or(0.0, |b| b.y) && nearest(at, tri).distance(at) < ROUND {
                best = Some(n);
            }
        });
        best
    }

    /// Whether a place is inside something: most lines from it meet the back of a surface
    /// first.
    pub fn inside(&self, near: &[Near], at: Vec3) -> bool {
        const LONG: f32 = 150.0;
        let up = [[0.3, 1.0, 0.2], [-0.5, 1.0, 0.4], [0.1, 1.0, -0.6]];
        let level = [[1.0, 0.1, 0.2], [-0.3, 0.12, 1.0], [-1.0, 0.08, -0.25], [0.2, 0.15, -1.0]];
        let down = [[0.4, -1.0, 0.1], [-0.3, -1.0, 0.5], [-0.2, -1.0, -0.4]];
        let (mut backs, mut fronts) = (0, 0);
        for d in up.iter().chain(&level).chain(&down) {
            let way = Vec3::from(*d).normalize() * LONG;
            let line = Line { from: at, way, wide: Vec3::splat(0.001) };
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
