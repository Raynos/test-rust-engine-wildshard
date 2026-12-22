//! Real zones on screen: the streamer decides, the loading worker delivers, and this file
//! carries it to the graphics card. It runs in the drawing worker, and allocates no Rust
//! memory once everything has been set up.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::rc::Rc;

use gpu::js::{get, message};
use gpu::renderer::{DrawList, Renderer};
use gpu::rows::{
    CELL_METRES, CellRow, EntryRow, InstanceRow, LampRow, PartRow, PlacedRow, ZoneRow,
};
use gpu::scheduler::{Handle, State};
use gpu::wgsl::{Alpha, Variant};
use js_sys::{Array, JsString, Uint8Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{MessageEvent, Worker};

use stream::meta::{ChildRef, Placement, Record, WorldSource, ZoneInfo};
use stream::{Brain, Config, DrawEntry, FrameInput};

use crate::camera::{Camera, WorldPos};
use crate::mover::pose;
use crate::spawn_worker;
use crate::zone::{Facts, MOST_KIDS, PAGES_AT, SKY, kid_from};

/// Tickets the streamer has: an answer's place is its number, modulo this.
const TICKETS: usize = 1024;
/// Entries this close together are sent in one go.
const GAP: u32 = 16;

struct Answer {
    turn: u32,
    ticket: u32,
    /// Empty if the page was damaged.
    bytes: Option<Uint8Array>,
}

type Inbox = Rc<RefCell<VecDeque<Answer>>>;

/// Copies of one zone, side by side.
struct Source {
    places: Vec<Placement>,
    info: ZoneInfo,
}

impl WorldSource for Source {
    fn placements(&self) -> &[Placement] {
        &self.places
    }
    fn contents(&self) -> u32 {
        1
    }
    fn zone(&self, _: u32) -> ZoneInfo {
        self.info
    }
}

pub struct World {
    pub facts: Facts,
    codes: Vec<JsString>,
    source: Source,
    brain: Brain,
    worker: Worker,
    inbox: Inbox,
    /// Goes up when the device is lost, so that old answers can't be taken for new ones.
    turn: u32,
    held: Vec<Option<(u32, Uint8Array)>>,
    jobs: Vec<Handle>,
    changed: Vec<u32>,
    rows: Vec<EntryRow>,
    poses: Vec<InstanceRow>,
    lamps: Vec<LampRow>,
    last_at: Option<WorldPos>,
    last_time: f64,
    _on_message: Closure<dyn FnMut(MessageEvent)>,
}

fn stream_pos(p: WorldPos) -> stream::WorldPos {
    stream::WorldPos {
        cell: p.cell,
        m: p.pos.into(),
    }
}

fn entry_row(e: &DrawEntry) -> EntryRow {
    EntryRow([
        e.slot as u32 | (e.morph as u32) << 16,
        e.cell as u32 | (e.space as u32) << 16 | (e.shader as u32) << 24,
        e.hidden,
        e.kind as u32 | (e.far_pages as u32) << 8,
    ])
}

impl World {
    /// Loads a zone and stands `side` x `side` copies of it round the middle of the world.
    pub async fn open(url: &str, side: i32, r: &mut Renderer) -> Result<World, String> {
        let worker = spawn_worker("zone", &[("url", url.into())], &Array::new());
        let worker = worker.map_err(|e| message(&e))?;
        let first = js_sys::Promise::new(&mut |done, _| worker.set_onmessage(Some(&done)));
        let first = JsFuture::from(first).await.map_err(|e| message(&e))?;
        let first = get(&first, "data");
        if let Some(e) = get(&first, "error").as_string() {
            return Err(e);
        }
        let bytes = get(&first, "facts").unchecked_into::<Uint8Array>().to_vec();
        let facts = Facts::from_bytes(&bytes).ok_or("the loader sent something odd")?;
        let codes: Array = get(&first, "codes").unchecked_into();

        let inbox: Inbox = Rc::new(RefCell::new(VecDeque::with_capacity(TICKETS)));
        let to = inbox.clone();
        let on_message = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
            let a: Array = e.data().unchecked_into();
            let n = |i| a.get(i).as_f64().unwrap_or(0.0) as u32;
            to.borrow_mut().push_back(Answer {
                turn: n(0),
                ticket: n(1),
                bytes: a.get(2).dyn_into().ok(),
            });
        });
        worker.set_onmessage(Some(on_message.as_ref().unchecked_ref()));

        let low = -(side / 2);
        let cells = (0..side * side).map(|i| [low + i % side, low + i / side]);
        let places: Vec<Placement> = cells
            .map(|cell| Placement {
                origin: stream::WorldPos { cell, m: [0.0; 3] },
                content: 0,
            })
            .collect();
        let source = Source {
            places,
            info: facts.head.info(),
        };
        let brain = new_brain(&source, r)?;
        let entries = brain.entries().len();
        let mut world = World {
            lamps: facts.lamps.clone(),
            poses: Vec::with_capacity(facts.movers.len() * source.places.len()),
            codes: codes.iter().map(|c| c.unchecked_into()).collect(),
            facts,
            source,
            brain,
            worker,
            inbox,
            turn: 0,
            held: vec![None; TICKETS],
            jobs: Vec::new(),
            changed: Vec::with_capacity(entries),
            rows: Vec::with_capacity(entries),
            last_at: None,
            last_time: 0.0,
            _on_message: on_message,
        };
        world.fill(r)?;
        Ok(world)
    }

    /// Starts again on a new device, with nothing loaded.
    pub fn refill(&mut self, r: &mut Renderer) -> Result<(), String> {
        self.turn += 1;
        self.held.fill(None);
        self.inbox.borrow_mut().clear();
        self.brain = new_brain(&self.source, r)?;
        self.last_at = None;
        self.fill(r)
    }

    fn record_slot(&self) -> u32 {
        self.brain.cfg.page_slots
    }

    /// Everything that doesn't change while flying.
    fn fill(&mut self, r: &mut Renderer) -> Result<(), String> {
        let f = &self.facts;
        let sizes = r.pools.sizes;
        let (places, movers) = (self.source.places.len(), f.movers.len());
        let parts = f.parts.len() * places;
        for (what, have, most) in [
            ("materials", f.materials.len(), sizes.materials),
            ("spaces", f.spaces.len(), sizes.spaces),
            ("lamps", f.lamps.len(), sizes.lamps),
            ("models", f.models.len(), sizes.models),
            ("parts of models", parts, sizes.parts),
            ("live values", f.live.len(), sizes.live),
            ("movers", places * (1 + movers), sizes.instances / 2),
        ] {
            if have > most as usize {
                return Err(format!("{have} {what}, and there is room for {most}"));
            }
        }
        let pools = &r.pools;
        let none = vec![gpu::rows::NONE; sizes.pages as usize];
        pools.write_near_pages(0, &none);
        let slot = self.record_slot();
        pools.write_page(slot, bytemuck::cast_slice(&f.record));
        let spaces = f.spaces.iter().zip(&f.skies).map(|(s, &sky)| {
            let bytes = &bytemuck::bytes_of(s)[..size_of::<ZoneRow>()];
            let mut row: ZoneRow = bytemuck::pod_read_unaligned(bytes);
            // Mirrors only know the first space's sky shader.
            let known = sky != gpu::rows::NONE && sky == f.skies[0];
            row.amb_down[3] = if known {
                s.sky_material as f32 + 1.0
            } else {
                0.0
            };
            row
        });
        pools.write_spaces(0, &spaces.collect::<Vec<_>>());
        pools.write_materials(0, &f.materials);
        pools.write_lamps(0, &f.lamps);
        pools.write_live(0, &f.live);
        pools.write_models(0, &f.models);
        for (i, place) in self.source.places.iter().enumerate() {
            let one = |n: usize| n as u32;
            pools.write_parts(one(i * f.parts.len()), &f.parts);
            let cell = CellRow {
                instance: one(i),
                parts: one(i * f.parts.len()),
                movers: one(places + i * movers),
                lamp_count: one(f.lamps.len()),
                record: slot,
                ..Default::default()
            };
            pools.write_cells(one(i), &[cell]);
            pools.write_instances(one(i), &[still(place.origin.cell)]);
        }
        let entries: Vec<EntryRow> = self.brain.entries().iter().map(entry_row).collect();
        pools.write_entries(0, &entries);

        // Shaders. All of a zone's groups start at once here; with many zones the streamer
        // will say which comes first.
        let due = gpu::js::now_ms() / 1000.0;
        self.jobs.clear();
        for (job, code) in f.jobs.iter().zip(&self.codes) {
            let hash = job.hash[0] as u64 | (job.hash[1] as u64) << 32;
            let handle = if job.kind == SKY {
                r.pipelines.request_sky(hash, code, due)
            } else {
                let variant = Variant::from_bits(job.kind as u8);
                r.pipelines.request(hash, variant, code, due)
            };
            self.jobs.push(handle.map_err(|e| format!("{e:?}"))?);
        }
        self.lists(r)
    }

    /// Solid things first, then what you can see through. In each half the engine's own
    /// baked looks come before the zone's shaders.
    fn lists(&self, r: &mut Renderer) -> Result<(), String> {
        let f = &self.facts;
        let mut lists = Vec::new();
        let mut baked = [0; 8];
        let mut of_job = vec![0; f.jobs.len()];
        for see_through in [false, true] {
            let here = |v: Variant| matches!(v.alpha, Alpha::Blend | Alpha::Add) == see_through;
            for bits in 0..8u8 {
                let variant = Variant::from_bits(bits);
                if here(variant) {
                    baked[bits as usize] = lists.len() as u32;
                    lists.push(DrawList {
                        group: None,
                        variant,
                    });
                }
            }
            for (i, job) in f.jobs.iter().enumerate().filter(|(_, j)| j.kind != SKY) {
                let variant = Variant::from_bits(job.kind as u8);
                if here(variant) {
                    of_job[i] = lists.len() as u32;
                    lists.push(DrawList {
                        group: Some(self.jobs[i]),
                        variant,
                    });
                }
            }
        }
        let bits = f.looks.iter().map(|l| {
            let list = of_job.get(l.job as usize);
            l.bits | list.unwrap_or(&baked[l.variant as usize & 7]) << 4
        });
        r.pools.write_material_bits(0, &bits.collect::<Vec<_>>());
        r.pools.write_baked_lists(&baked);
        let warm = PlacedRow {
            cluster: PlacedRow::cluster_word(self.record_slot(), 64, 0),
            material: PlacedRow::material(0),
            ..Default::default()
        };
        r.set_lists(&lists, warm)?;
        let copies = self.source.places.len() * (1 + f.movers.len());
        r.show_cut(self.brain.entries().len() as u32, copies as u32);
        r.set_sky(
            f.skies
                .first()
                .and_then(|&j| self.jobs.get(j as usize))
                .copied(),
        );
        Ok(())
    }

    /// Metres to the nearest surface, near enough for the camera's speed.
    pub fn surface(&self, at: WorldPos) -> f32 {
        (at.pos.y - self.facts.head.ground).abs().max(2.0)
    }

    /// The camera at the zone's own starting place.
    pub fn start(&self) -> Camera {
        let h = &self.facts.head;
        let at = glam::Vec3::from(h.spawn) + glam::Vec3::new(0.0, 1.7, 0.0);
        Camera::new(WorldPos::new([0, 0], at), h.facing, 0.0)
    }

    /// The first and last cell that hold a zone.
    pub fn cells(&self) -> ([i32; 2], [i32; 2]) {
        let p = &self.source.places;
        (p[0].origin.cell, p[p.len() - 1].origin.cell)
    }

    /// Metres of reach for each metre of error, for `View::reach`.
    pub fn reach(&self) -> f32 {
        self.brain.cfg.reach() * self.brain.stats.quality
    }

    pub fn sky_material(&self) -> u32 {
        let first = self.facts.spaces.first();
        first.map_or(0, |s| {
            s.sky_material.min(self.facts.materials.len() as u32 - 1)
        })
    }

    pub fn stats(&self) -> &stream::Stats {
        &self.brain.stats
    }

    /// True once nothing more is on its way for this view.
    pub fn settled(&self, r: &Renderer) -> bool {
        let s = &self.brain.stats;
        s.queued + s.in_flight + s.easing + s.cut_left + s.want_left == 0
            && self.brain.frame > 2
            && self
                .jobs
                .iter()
                .all(|&j| matches!(r.pipelines.state(j), State::Ready | State::Dropped))
    }

    /// Call it before each frame that will be drawn, and only then: the streamer counts its
    /// frames against the graphics card's.
    ///
    /// `now` is the real clock and `time` the world's, both in seconds.
    pub fn update(&mut self, r: &mut Renderer, at: WorldPos, now: f64, time: f64) {
        self.take_answers();
        let dt = (now - self.last_time) as f32;
        let step = self.last_at.map_or(glam::Vec3::ZERO, |l| at.from(l));
        // Further than any flight could take it: somebody has put the camera elsewhere.
        let jump = self.last_at.is_none() || step.length() > 2500.0 * dt.max(0.004);
        let vel = if jump || dt <= 0.0 {
            glam::Vec3::ZERO
        } else {
            step / dt
        };
        (self.last_at, self.last_time) = (Some(at), now);
        let done = self.brain.frame.saturating_sub(r.in_flight() as u32);
        self.brain.update(&FrameInput {
            cam: stream_pos(at),
            vel: vel.into(),
            surface: self.surface(at),
            now,
            gpu_done: done,
            pose_bytes: (self.poses.capacity() * size_of::<InstanceRow>()) as u32,
            jump,
        });
        for &t in self.brain.drops() {
            self.held[t as usize % TICKETS] = None;
        }
        for c in self.brain.copies().iter().filter(|c| !c.tiles) {
            let place = &mut self.held[c.ticket as usize % TICKETS];
            let Some((_, bytes)) = place.as_ref().filter(|h| h.0 == c.ticket) else {
                r.gpu
                    .errors
                    .borrow_mut()
                    .add("the streamer copied a page nobody holds".into());
                continue;
            };
            let from = PAGES_AT as u32 + c.part as u32 * gpu::rows::PAGE_BYTES;
            r.pools.write_page_from(c.slot as u32, bytes, from);
            if c.last {
                *place = None;
            }
        }
        self.send_entries(r);
        for a in self.brain.asks() {
            let ask = Array::of3(&self.turn.into(), &a.ticket.into(), &a.what.into());
            let _ = self.worker.post_message(&ask);
        }
        self.move_things(r, time);
    }

    fn take_answers(&mut self) {
        let mut inbox = self.inbox.borrow_mut();
        while let Some(a) = inbox.pop_front() {
            if a.turn != self.turn {
                continue;
            }
            let Some(bytes) = a.bytes else {
                self.brain.arrived(a.ticket, None);
                continue;
            };
            let mut head = [0u32; PAGES_AT / 4];
            bytes
                .subarray(0, PAGES_AT as u32)
                .copy_to(bytemuck::cast_slice_mut(&mut head));
            let mut kids = [ChildRef::default(); MOST_KIDS];
            let count = (head[0] as usize).min(MOST_KIDS);
            for (kid, words) in kids[..count].iter_mut().zip(head[4..].as_chunks::<8>().0) {
                *kid = kid_from(words);
            }
            self.held[a.ticket as usize % TICKETS] = Some((a.ticket, bytes));
            let record = Record {
                kids: &kids[..count],
                tex: &[],
            };
            self.brain.arrived(a.ticket, Some(record));
        }
    }

    /// Sends the entries that changed, neighbours together.
    fn send_entries(&mut self, r: &Renderer) {
        self.changed.clear();
        self.changed.extend_from_slice(self.brain.changed());
        self.changed.sort_unstable();
        let mut left = &self.changed[..];
        while let Some(&first) = left.first() {
            let mut n = 1;
            while n < left.len() && left[n] - left[n - 1] <= GAP {
                n += 1;
            }
            let range = first as usize..=left[n - 1] as usize;
            self.rows.clear();
            self.rows
                .extend(self.brain.entries()[range].iter().map(entry_row));
            r.pools.write_entries(first, &self.rows);
            left = &left[n..];
        }
    }

    /// Movers, and the lamps they carry.
    fn move_things(&mut self, r: &Renderer, seconds: f64) {
        let f = &self.facts;
        if f.movers.is_empty() {
            return;
        }
        self.poses.clear();
        for place in &self.source.places {
            for i in 0..f.movers.len() {
                self.poses.push(InstanceRow {
                    transform: pose(&f.movers, &f.keys, i, seconds).rows(),
                    ..still(place.origin.cell)
                });
            }
        }
        r.pools
            .write_instances(self.source.places.len() as u32, &self.poses);
        for (i, &m) in f.lamp_movers.iter().enumerate() {
            if let Ok(m) = usize::try_from(m) {
                let p = pose(&f.movers, &f.keys, m, seconds);
                let was = &f.lamps[i];
                self.lamps[i].pos = (p.pos + p.turn * glam::Vec3::from(was.pos)).into();
                self.lamps[i].dir = (p.turn * glam::Vec3::from(was.dir)).into();
                r.pools.write_lamps(i as u32, &self.lamps[i..=i]);
            }
        }
    }
}

fn new_brain(source: &Source, r: &Renderer) -> Result<Brain, String> {
    let sizes = r.pools.sizes;
    // One slot for the far record, which never leaves.
    let page_slots = sizes.pages - 1;
    let part = |n: u32| (n as f32 * 0.85) as u32;
    let laptop = Config::laptop();
    let config = Config {
        page_slots,
        page_limit: part(page_slots),
        tile_slots: sizes.tiles,
        tile_limit: part(sizes.tiles),
        ..laptop
    };
    let brain = Brain::new(config, source)?;
    if brain.entries().len() > sizes.entries as usize {
        return Err("more pages in the cut than the pools have room for".into());
    }
    Ok(brain)
}

/// Something in its zone's own metres.
fn still(cell: [i32; 2]) -> InstanceRow {
    InstanceRow {
        transform: [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0],
        tint: [1.0; 4],
        cell,
        space: InstanceRow::space(0, [255; 2]),
        seed: 0.5,
    }
}

// The streamer and the renderer must mean the same thing by a cell, and by a part's row.
const _: () = assert!(stream::pos::PITCH == CELL_METRES);
const _: () = assert!(size_of::<PartRow>() == 32);
