//! Everything around the brain, imitated: the network, the unpacking worker, the shader
//! compiler, and a GPU that only knows what it was sent.

use super::model::{Lists, PICTURE_MIPS, World};
use crate::brain::{Brain, DrawEntry, FrameInput, NO_SLOT, PAGE, key};
use crate::layout::Rng;
use crate::meta::{ChildRef, NEAR};
use crate::seats::{FILE, RUNGS, Seat, TABLES};
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap, HashSet};

#[derive(Clone, Copy, Debug)]
pub struct Net {
    pub latency_s: f64,
    /// Up to this much more, at random, so answers come out of order.
    pub jitter_s: f64,
    /// On the wire.
    pub bytes_per_s: f64,
    pub unpack_per_s: f64,
    /// Neighbouring pages that are fetched and unpacked together.
    pub segment: u32,
    pub page_wire: f64,
    pub tile_wire: f64,
    /// Chance that an answer never comes, or comes damaged.
    pub lost: f32,
    pub broken: f32,
    pub gpu_delay: u32,
    pub compile_s: f64,
    pub compile_at_once: usize,
    pub shader_fetch_s: f64,
}

impl Net {
    /// The laptop's own server.
    pub fn local() -> Self {
        Self {
            latency_s: 0.004,
            jitter_s: 0.004,
            bytes_per_s: 400.0e6,
            unpack_per_s: 300.0e6,
            segment: 16,
            page_wire: 0.41,
            tile_wire: 0.6,
            lost: 0.0,
            broken: 0.0,
            gpu_delay: 2,
            compile_s: 1.1,
            compile_at_once: 16,
            shader_fetch_s: 0.25,
        }
    }
    /// 100 Mbit/s with 60 ms to answer.
    pub fn internet() -> Self {
        Self { latency_s: 0.06, jitter_s: 0.04, bytes_per_s: 12.5e6, ..Self::local() }
    }
}

#[derive(Clone, Copy, PartialEq)]
struct Time(f64);
impl Eq for Time {}
impl PartialOrd for Time {
    fn partial_cmp(&self, o: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(o))
    }
}
impl Ord for Time {
    fn cmp(&self, o: &Self) -> std::cmp::Ordering {
        self.0.total_cmp(&o.0)
    }
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct Answer {
    ticket: u32,
    content: u32,
    what: u32,
    tiles: bool,
    near: bool,
    good: bool,
    pages: u8,
}

/// What a page slot on the imitation GPU holds.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Held {
    pub content: u32,
    pub group: u32,
    pub part: u8,
    pub full: bool,
}

/// The GPU's side: a copy of the entries, kept only from `changed`, and what each slot holds.
pub struct Gpu {
    pub entries: Vec<DrawEntry>,
    pub slots: Vec<Held>,
    users: Vec<u16>,
    last_drawn: Vec<u32>,
    /// What each tile slot holds, and the table that shaders look tiles up in: file and tile.
    /// By slot of a geometry page: the slot of its near page.
    pub near: Vec<u16>,
    pub tile_slots: Vec<Option<(u32, u32)>>,
    pub tile_table: HashMap<(u32, u32), u16>,
    /// Slots overwritten while a frame on its way to the screen still used them.
    pub overwrites: u32,
    /// The file whose tables are in each seat, by rung, and the last frame that drew from it.
    pub seats: [Vec<(u32, u32)>; RUNGS],
    /// By file and rung: the seat its zones are told to draw from.
    pub seat_of: HashMap<(u32, u8), u16>,
}

/// The rung without which a tile has no place in its zone's list.
fn hangs_on(tile: u32) -> usize {
    if PICTURE_MIPS.iter().zip([4, 1, 1]).any(|(m, n)| (*m..m + n).contains(&tile)) { FILE } else { TABLES }
}

/// Bytes that an ask brings over the line.
pub type WireOf = Box<dyn FnMut(&crate::brain::Ask) -> f64>;

pub struct Host {
    pub net: Net,
    pub gpu: Gpu,
    rng: Rng,
    answers: BinaryHeap<Reverse<(Time, Answer)>>,
    /// By place in the ticket table: the full number, the file and the group.
    asked: Vec<[u32; 3]>,
    segments: HashMap<(u32, u32, bool), f64>,
    /// What came over the line once stays on disk.
    on_disk: HashSet<(u32, u32, bool)>,
    pub line_free: f64,
    unpack_free: f64,
    compiling: Vec<(f64, u32, u32)>,
    lists: Lists,
    ups: Vec<ChildRef>,
    /// Tables on their way.
    tables: Vec<(f64, Seat)>,
    /// By file: what comes with the full ones. May be left empty.
    pub costs: Vec<crate::Costs>,
    /// Bytes of them for each rung, and how many came.
    pub table_bytes: [f64; RUNGS],
    pub tables_came: u32,
    pub wire_bytes: f64,
    /// Those of texture tiles.
    pub tile_bytes: f64,
    /// By file and page: the number of its near page. Left empty, a group's near pages are taken
    /// to lie by themselves.
    pub near_pages: Vec<Vec<u32>>,
    pub segment_pages: u64,
    pub compiled: u32,
    /// Wraps each hand-over to the brain, so a test can watch it.
    pub watch_arrivals: Option<fn(&mut dyn FnMut())>,
    /// Nothing comes of this zone's file: no pages and tiles, and no tables either if the second says so.
    pub gone: Option<(u32, bool)>,
    /// Answers that it owed.
    pub in_vain: u32,
    /// Pages arrive packed, 3 to 16 KiB each.
    pub packed: bool,
    pub short: bool,
    /// What an ask brings over the line that didn't come before, in bytes.
    pub wire_of: Option<WireOf>,
    /// If there is a list, asks are only put into it: somebody else plays the line, and says [`Host::bring`].
    pub parked: Option<Vec<crate::brain::Ask>>,
}

impl Host {
    pub fn new(net: Net, brain: &Brain, seed: u64) -> Self {
        Self {
            net,
            gpu: Gpu {
                entries: brain.entries().to_vec(),
                slots: vec![Held::default(); brain.cfg.page_slots as usize],
                users: vec![0; brain.cfg.page_slots as usize],
                last_drawn: vec![0; brain.cfg.page_slots as usize],
                near: vec![NO_SLOT; brain.cfg.page_slots as usize],
                tile_slots: vec![None; brain.cfg.tile_slots as usize],
                tile_table: HashMap::new(),
                overwrites: 0,
                seats: brain.cfg.seats.map(|n| vec![(u32::MAX, 0); n as usize]),
                seat_of: HashMap::new(),
            },
            rng: Rng(seed),
            answers: BinaryHeap::new(),
            asked: vec![[u32::MAX; 3]; 1024],
            segments: HashMap::new(),
            on_disk: HashSet::new(),
            line_free: 0.0,
            unpack_free: 0.0,
            compiling: Vec::new(),
            lists: Lists::default(),
            ups: Vec::with_capacity(16),
            tables: Vec::new(),
            costs: Vec::new(),
            table_bytes: [150.0e3, 200.0e3, 100.0e3, 120.0e3, 30.0e3],
            tables_came: 0,
            wire_bytes: 0.0,
            tile_bytes: 0.0,
            near_pages: Vec::new(),
            segment_pages: 0,
            compiled: 0,
            watch_arrivals: None,
            gone: None,
            in_vain: 0,
            packed: false,
            short: false,
            wire_of: None,
            parked: None,
        }
    }

    /// Hands over whatever has arrived by `now`.
    pub fn deliver(&mut self, brain: &mut Brain, world: &World, now: f64) {
        while let Some(&Reverse((t, a))) = self.answers.peek()
            && t.0 <= now
        {
            self.answers.pop();
            self.ups.clear();
            let record = if a.tiles || a.near {
                Default::default()
            } else {
                world.ups(a.content, a.what, &mut self.ups);
                world.record(a.content, a.what, &mut self.lists)
            };
            let gone = self.gone.is_some_and(|g| g.0 == a.content);
            self.in_vain += u32::from(gone);
            let sizes: [u8; 16] = std::array::from_fn(|k| 3 + ((a.what as usize * 7 + k * 5 + a.content as usize) % 14) as u8);
            // Now and then an answer is a page short.
            let there = usize::from(a.pages) - usize::from(self.short && a.ticket % 29 == 0);
            let mut give = || {
                let record = (a.good && !gone).then_some(record);
                if self.packed && !a.tiles { brain.arrived_sized(a.ticket, record, &self.ups, &sizes[..there]); } else { brain.arrived_with(a.ticket, record, &self.ups) }
            };
            match self.watch_arrivals {
                Some(watch) => watch(&mut give),
                None => give(),
            }
        }
        let mut k = 0;
        while k < self.tables.len() {
            if self.tables[k].0 > now {
                k += 1;
                continue;
            }
            let (_, s) = self.tables.swap_remove(k);
            let gone = self.gone == Some((s.content, true));
            self.in_vain += u32::from(gone);
            let good = self.rng.unit() >= self.net.lost + self.net.broken && !gone;
            if good {
                let done = self.gpu_done(brain.frame + 1);
                let seat = &mut self.gpu.seats[usize::from(s.rung)][usize::from(s.seat)];
                self.gpu.overwrites += u32::from(seat.1 > done);
                seat.0 = s.content;
                self.gpu.seat_of.insert((s.content, s.rung), s.seat);
                self.tables_came += 1;
            }
            let costs = good.then(|| self.costs.get(s.content as usize).cloned().unwrap_or_default());
            match self.watch_arrivals {
                Some(watch) => {
                    let mut costs = Some(costs);
                    watch(&mut || brain.tables(s, costs.take().flatten()));
                }
                None => brain.tables(s, costs),
            }
        }
        let mut k = 0;
        while k < self.compiling.len() {
            if self.compiling[k].0 <= now {
                let (_, id, turn) = self.compiling.swap_remove(k);
                brain.shaders.ready(id, turn);
                self.compiled += 1;
            } else {
                k += 1;
            }
        }
    }

    /// All of a parked ask is there.
    pub fn bring(&mut self, a: &crate::brain::Ask, now: f64) {
        let answer = Answer { ticket: a.ticket, content: a.content, what: a.what, tiles: a.tiles, near: a.near, good: true, pages: a.pages };
        self.answers.push(Reverse((Time(now), answer)));
    }

    /// The last frame the GPU has finished when frame `frame` is being decided.
    pub fn gpu_done(&self, frame: u32) -> u32 {
        frame.saturating_sub(self.net.gpu_delay + 1)
    }

    /// Carries out what the brain decided, in the order the renderer must.
    pub fn obey(&mut self, brain: &mut Brain, input: &FrameInput) {
        let now = input.now;
        for s in brain.tables_gone() {
            self.tables.retain(|t| t.1 != *s);
            if self.gpu.seat_of.remove(&(s.content, s.rung)).is_some() {
                // Until now anything of that zone may have been drawn.
                self.gpu.seats[usize::from(s.rung)][usize::from(s.seat)].1 = brain.frame - 1;
                // The ground's picture hangs on the file, all other tiles on the tables.
                let rung = usize::from(s.rung);
                self.gpu.tile_table.retain(|t, _| t.0 != s.content || rung != hangs_on(t.1));
            }
        }
        for s in brain.table_asks() {
            let wire = self.table_bytes[usize::from(s.rung)];
            self.wire_bytes += wire;
            self.line_free = self.line_free.max(now) + wire / self.net.bytes_per_s;
            self.tables.push((self.line_free + self.net.latency_s + self.net.jitter_s * f64::from(self.rng.unit()), *s));
        }
        for c in brain.copies().iter().filter(|c| !c.tiles) {
            let s = usize::from(c.slot);
            let g = &mut self.gpu;
            // Whatever still points here was drawn last frame.
            let last = if g.users[s] > 0 { brain.frame - 1 } else { g.last_drawn[s] };
            g.overwrites += u32::from(last > input.gpu_done);
            let [number, content, group] = self.asked[c.ticket as usize % 1024];
            assert_eq!(number, c.ticket, "copying something nobody asked for");
            g.slots[s] = Held { content, group, part: c.part, full: true };
        }
        for c in brain.copies().iter().filter(|c| c.tiles) {
            let [number, content, block] = self.asked[c.ticket as usize % 1024];
            assert_eq!(number, c.ticket, "copying something nobody asked for");
            self.gpu.tile_slots[usize::from(c.slot)] = Some((content, block + u32::from(c.part)));
        }
        for c in brain.near_changes() {
            self.gpu.near[usize::from(c.slot)] = c.near;
        }
        for c in brain.tile_changes() {
            // Without its tables a zone has no list of tiles to write in. It comes whole later.
            let rung = hangs_on(c.first);
            if !self.gpu.seats[rung].is_empty() && !self.gpu.seat_of.contains_key(&(c.content, rung as u8)) {
                continue;
            }
            for (i, &slot) in c.slots[..usize::from(c.count)].iter().enumerate() {
                let tile = (c.content, c.first + i as u32);
                if c.loaded {
                    self.gpu.tile_table.insert(tile, slot);
                } else {
                    self.gpu.tile_table.remove(&tile);
                }
            }
        }
        for &e in brain.changed() {
            let new = brain.entries()[e as usize];
            let old = std::mem::replace(&mut self.gpu.entries[e as usize], new);
            for (x, step) in [(old, -1i32), (new, 1)] {
                if x.kind == PAGE && x.slot != NO_SLOT {
                    let s = usize::from(x.slot);
                    self.gpu.users[s] = (i32::from(self.gpu.users[s]) + step) as u16;
                    if step < 0 {
                        self.gpu.last_drawn[s] = brain.frame - 1;
                    }
                }
            }
        }
        for a in brain.asks() {
            let mut ready = 0.0f64;
            let n = self.net;
            if let Some(parked) = &mut self.parked {
                parked.push(*a);
                self.asked[a.ticket as usize % 1024] = [a.ticket, a.content, if a.near { NEAR | a.what } else { a.what }];
                continue;
            }
            if let Some(wire_of) = &mut self.wire_of {
                let wire = wire_of(a);
                self.wire_bytes += wire;
                self.line_free = self.line_free.max(now) + wire / n.bytes_per_s;
                let ready = if wire > 0.0 { self.line_free + n.latency_s } else { now + 0.005 };
                self.asked[a.ticket as usize % 1024] = [a.ticket, a.content, if a.near { NEAR | a.what } else { a.what }];
                let answer = Answer { ticket: a.ticket, content: a.content, what: a.what, tiles: a.tiles, near: a.near, good: true, pages: a.pages };
                self.answers.push(Reverse((Time(ready), answer)));
                continue;
            }
            // The file's segments that hold what was asked for.
            let mut near = Vec::new();
            if let (true, Some(file)) = (a.near, self.near_pages.get(a.content as usize)) {
                let shape = brain.pages.table.get(key(a.content, a.what)).expect("near pages without their shapes");
                let first = brain.pages.assets[shape as usize].first;
                near.extend((0..16).filter(|k| a.first_page >> k & 1 == 1).map(|k| file[(first + k) as usize] / n.segment));
                near.dedup();
            }
            let segments: Vec<u32> = match () {
                () if !near.is_empty() => near,
                () if a.near => vec![NEAR | a.what],
                () if a.tiles => vec![a.what],
                () => (a.first_page / n.segment..=(a.first_page + u32::from(a.pages) - 1) / n.segment).collect(),
            };
            for s in segments {
                let place = (a.content, s, a.tiles);
                let have = self.segments.get(&place).copied();
                let t = have.unwrap_or_else(|| {
                    let pages = if a.tiles { f64::from(a.pages) } else { f64::from(n.segment) };
                    let raw = pages * 16_384.0;
                    let wire = raw * if a.tiles { n.tile_wire } else { n.page_wire };
                    self.segment_pages += pages as u64;
                    let got = if self.on_disk.insert(place) {
                        self.wire_bytes += wire;
                        self.tile_bytes += if a.tiles { wire } else { 0.0 };
                        self.line_free = self.line_free.max(now) + wire / n.bytes_per_s;
                        self.line_free + n.latency_s + n.jitter_s * f64::from(self.rng.unit())
                    } else {
                        now
                    };
                    self.unpack_free = self.unpack_free.max(got) + raw / n.unpack_per_s;
                    self.unpack_free
                });
                self.segments.insert(place, t);
                ready = ready.max(t);
            }
            self.asked[a.ticket as usize % 1024] = [a.ticket, a.content, if a.near { NEAR | a.what } else { a.what }];
            if self.rng.unit() >= n.lost {
                let good = self.rng.unit() >= n.broken;
                let answer = Answer { ticket: a.ticket, content: a.content, what: a.what, tiles: a.tiles, near: a.near, good, pages: a.pages };
                self.answers.push(Reverse((Time(ready.max(now)), answer)));
            }
        }
        // Unpacked segments stay in memory for a second, then are gone.
        if brain.frame.is_multiple_of(60) {
            self.segments.retain(|_, t| *t + 1.0 > now);
        }
        // One compile starts each frame, soonest needed first.
        if self.compiling.len() < self.net.compile_at_once
            && let Some(w) = brain.shaders.wishes().first().copied()
        {
            brain.shaders.started(w.id, w.turn);
            let took = self.net.shader_fetch_s + self.net.compile_s * (0.8 + 0.4 * f64::from(self.rng.unit()));
            self.compiling.push((now + took, w.id, w.turn));
        }
    }
}
