//! How long the graphics card takes, and how much it drew. Results come back a few frames
//! later through a small ring of buffers, so nothing ever waits for them.

use std::cell::{Cell, RefCell};
use std::mem::offset_of;
use std::rc::Rc;

use js_sys::{Function, Object};
use wasm_bindgen::prelude::*;
use web_sys::{GpuBuffer, GpuCommandEncoder, GpuQuerySet};

use crate::device::Gpu;
use crate::js::{Answer, callback, message, obj, set};
use crate::pools::{COPY_DST, COPY_SRC, MAP_READ, QUERY_RESOLVE, buffer};
use crate::rows::{DrawArgs, NOTES, PoolSizes, drawn};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Pass {
    Cull = 0,
    Main = 1,
    Bloom = 2,
    Tone = 3,
    Warm = 4,
    /// The shadow picture, in the frames that draw one. It counts in the total.
    Sun = 5,
}
const PASSES: usize = 6;
const SLOTS: usize = 8;
const TIME_BYTES: u32 = 256; // copies out of a query start on a multiple of 256
const MAX_LISTS: usize = 256;

/// Which passes a frame had, of those that not every frame has.
#[derive(Clone, Copy, Default)]
pub(crate) struct Ran {
    pub warm: bool,
    pub bloom: bool,
    pub sun: bool,
}

/// One frame, measured by the graphics card, in milliseconds. All times are -1 while its clock
/// isn't running.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct GpuSample {
    pub frame: u64,
    pub total: f32,
    pub cull: f32,
    pub main: f32,
    pub bloom: f32,
    pub tone: f32,
    pub warm: f32,
    pub triangles: u32,
    /// Of these on a lean computer: plants of fields, then copies of models, then the land and houses of zones next door. The rest is
    /// one's own zone. To 2,048 each, and 0 on all others.
    pub made_of: [u32; 3],
    /// Copies over 6.4 dots there on a lean computer, trees and then all others: what the coarsest forms are reckoned by.
    pub large: [u32; 2],
    /// Of these in the painted look of solid things.
    pub painted: u32,
    /// Clusters in view, and clusters looked at, whether or not there was room for them.
    pub seen: u32,
    pub looked_at: u32,
    /// Copies of models in view, and copies looked at.
    pub copies: u32,
    pub copies_looked_at: u32,
    /// Portions of their parts, also of those that had to go because not all found room.
    pub portions: u32,
    /// Of `looked_at`, the clusters of copies of models. Plants aren't counted.
    pub of_copies: u32,
    /// Clusters of ground and buildings, and whole copies and plants, left out because
    /// something hides them.
    pub hidden: u32,
    pub hidden_copies: u32,
    /// Clusters of all kinds that passed those tests and turned out hidden by their own ball, and their triangles.
    pub hidden_in_cull: u32,
    pub hidden_triangles: u32,
    /// Clusters that may hide others: see `rows::HIDERS`.
    pub hiders: u32,
    /// Clusters, copies or triangles left out because a list was full. Always 0 in a good run.
    pub lost: u32,
    /// Of these the triangles of leaves on large copies, on a lean computer: a crown that isn't whole. To 2,048, and never 0 if there is one.
    pub lost_leaves: u32,
    /// 0 if all found room. Otherwise the first rank left out (see `ws_rank` in cut.wgsl): from
    /// there on zones show only their far shapes.
    pub short: u32,
}

impl GpuSample {
    /// How far off zones begin to go without their copies, or without their ground, in metres.
    /// 0 if none has to.
    pub fn short_from(&self) -> f32 {
        let step = self.short / 2;
        if self.short == 0 {
            0.0
        } else {
            ((step as f32 / 4.0).exp2() - 1.0).max(0.01) * 100.0
        }
    }

    /// How much of the fullest list this frame asked for, or of the triangles it may draw: over 1
    /// is too much. The list of copies to look at doesn't count, since coarser copies are no
    /// fewer.
    pub fn full(&self, sizes: &PoolSizes, triangles: u32) -> f32 {
        let part = |n: u32, room: u32| n as f32 / room as f32;
        // On a lean computer copies fill a list that went short, so that says nothing. What large ones lost is in `lost`.
        let filled = sizes.trials.lean && self.short > 0;
        let most = part(self.looked_at, sizes.placed)
            .max(part(self.seen, sizes.seen))
            .max(part(self.copies, sizes.instances))
            // Plants of fields have a share of their own where they are counted by themselves, or trees would give way for grass.
            .max(if filled { 0.0 } else { part(self.triangles.saturating_sub(self.made_of[0]), triangles) });
        // A full list, or one that had to go short, hides how much there was. Where the list of triangles went short on a lean computer, far
        // copies are coarser already, and the smallest are gone: there no distance has to shrink. With them at a fifth, firs near by
        // had no branches, and gardens hardly a plant.
        if self.lost > 0 || self.short > 0 && !sizes.trials.lean {
            most.max(1.25)
        } else {
            most
        }
    }
}

const FREE: u8 = 0;
const WAITING: u8 = 1;
const MAPPED: u8 = 2;
const BROKEN: u8 = 3;
/// Its buffer was under way when the phone slept. Whatever is asked of that one may never return, so nobody touches it again.
const LOST: u8 = 4;

impl Slot {
    fn new(gpu: &Gpu, lists: usize) -> Result<Slot, String> {
        let bytes = TIME_BYTES as u64 + (lists * size_of::<DrawArgs>()) as u64;
        let state = Rc::new(Cell::new(FREE));
        let (ok, bad) = (state.clone(), state.clone());
        Ok(Slot {
            buffer: buffer(gpu, "readback", bytes, MAP_READ | COPY_DST)?,
            state,
            frame: 0,
            ran: Ran::default(),
            timed: false,
            on_mapped: callback(move |_| ok.set(MAPPED)),
            on_failed: callback(move |_| bad.set(BROKEN)),
        })
    }
}

struct Slot {
    buffer: GpuBuffer,
    state: Rc<Cell<u8>>,
    frame: u64,
    ran: Ran,
    timed: bool,
    on_mapped: Function,
    on_failed: Function,
}

/// A pass that is timed while the clock runs.
struct Timed {
    which: Pass,
    pass: Object,
    writes: Object,
}

pub struct Timers {
    /// Only if the device was opened with a clock.
    queries: Option<GpuQuerySet>,
    timed: RefCell<Vec<Timed>>,
    running: Cell<bool>,
    resolved: GpuBuffer,
    slots: Vec<Slot>,
    current: Option<usize>,
    lists: usize,
}

impl Timers {
    pub fn new(gpu: &Gpu, lists: u32) -> Result<Timers, String> {
        let lists = lists as usize;
        assert!(lists <= MAX_LISTS);
        let queries = if gpu.has_timestamps {
            let d = obj(&[
                ("type", "timestamp".into()),
                ("count", (PASSES as u32 * 2).into()),
            ]);
            Some(
                gpu.device
                    .create_query_set(d.unchecked_ref())
                    .map_err(|e| message(&e))?,
            )
        } else {
            None
        };
        let resolved = buffer(gpu, "times", TIME_BYTES as u64, QUERY_RESOLVE | COPY_SRC)?;
        let slots = (0..SLOTS).map(|_| Slot::new(gpu, lists)).collect::<Result<Vec<_>, _>>()?;
        Ok(Timers {
            queries,
            timed: RefCell::default(),
            running: Cell::new(false),
            resolved,
            slots,
            current: None,
            lists,
        })
    }

    /// Times this pass from now on, whenever the clock runs. `first` and `last`: whether the time
    /// begins and ends with it, where several passes are timed as one.
    pub(crate) fn time(&self, pass: &Object, which: Pass, first: bool, last: bool) {
        let Some(q) = &self.queries else { return };
        if !first && !last {
            return;
        }
        let writes = obj(&[("querySet", q.into())]);
        if first {
            let at = which as u32 * 2;
            set(&writes, "beginningOfPassWriteIndex", &at.into());
        }
        if last {
            let at = which as u32 * 2 + 1;
            set(&writes, "endOfPassWriteIndex", &at.into());
        }
        if self.running.get() {
            set(pass, "timestampWrites", &writes);
        }
        self.timed.borrow_mut().push(Timed {
            which,
            pass: pass.clone(),
            writes,
        });
    }

    /// These passes are made anew.
    pub(crate) fn forget(&self, passes: &[Pass]) {
        self.timed
            .borrow_mut()
            .retain(|t| !passes.contains(&t.which));
    }

    /// These single passes are gone.
    pub(crate) fn forget_these(&self, passes: &[&Object]) {
        // Two of them are equal only if they are the same one, in the browser as in `stand`.
        let same = |a: &JsValue, b: &JsValue| a == b;
        self.timed.borrow_mut().retain(|t| !passes.iter().any(|p| same(p.as_ref(), t.pass.as_ref())));
    }

    /// Starts or stops the card's clock. Some Macs lose the card when passes are timed, so it
    /// stands still unless somebody wants to know.
    pub(crate) fn run(&self, on: bool) {
        if self.queries.is_none() || self.running.replace(on) == on {
            return;
        }
        for t in self.timed.borrow().iter() {
            let writes = if on {
                t.writes.as_ref()
            } else {
                &JsValue::UNDEFINED
            };
            set(&t.pass, "timestampWrites", writes);
        }
    }

    /// Adds the copies to the end of the frame's commands.
    pub(crate) fn record(
        &mut self,
        encoder: &GpuCommandEncoder,
        args: &GpuBuffer,
        hiders: Option<(&GpuBuffer, u32)>,
        first: Option<(&GpuBuffer, u32)>,
        frame: u64,
        ran: Ran,
    ) {
        self.current = self.slots.iter().position(|s| s.state.get() == FREE);
        let Some(i) = self.current else { return };
        let slot = &mut self.slots[i];
        slot.frame = frame;
        slot.ran = ran;
        slot.timed = self.running.get();
        if let (true, Some(q)) = (slot.timed, &self.queries) {
            encoder.resolve_query_set_with_u32(q, 0, PASSES as u32 * 2, &self.resolved, 0);
            let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(
                &self.resolved,
                0,
                &slot.buffer,
                0,
                PASSES as u32 * 16,
            );
        }
        let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(
            args,
            0,
            &slot.buffer,
            TIME_BYTES,
            (self.lists * size_of::<DrawArgs>()) as u32,
        );
        // What the world's first pass drew goes where the last note has nothing.
        for (note, from, bytes) in [(0, hiders, 4), (2, first, 8)] {
            let Some((buffer, from)) = from else { continue };
            let at = (self.lists - NOTES + note) * size_of::<DrawArgs>() + offset_of!(DrawArgs, base);
            let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(
                buffer,
                from,
                &slot.buffer,
                TIME_BYTES + at as u32,
                bytes,
            );
        }
    }

    pub(crate) fn submitted(&mut self) {
        let Some(i) = self.current.take() else { return };
        let slot = &self.slots[i];
        slot.state.set(WAITING);
        let mapped: Answer = slot.buffer.map_async(1).unchecked_into();
        mapped.tell(&slot.on_mapped, &slot.on_failed);
    }

    /// The page was away. What was under way, or had come and wasn't read, is given up. Should an answer still come, it reaches nobody.
    pub(crate) fn lose(&mut self) {
        for slot in self.slots.iter_mut().filter(|s| s.state.get() != FREE) {
            slot.state = Rc::new(Cell::new(LOST));
        }
    }

    /// What is lost gets a new buffer. The old one is left to the browser: an iPhone stood still for good in `getMappedRange` and in
    /// `unmap` of such a buffer, and `destroy` would unmap it too.
    pub(crate) fn renew(&mut self, gpu: &Gpu) {
        for slot in self.slots.iter_mut().filter(|s| s.state.get() == LOST) {
            if let Ok(new) = Slot::new(gpu, self.lists) {
                *slot = new;
            }
        }
    }

    /// The oldest finished sample, if there is one. `painted`: `Pools::painted`. `lean`: `Trials::lean`, where the last word of
    /// the notes says how many copies look large, and not what a first pass drew.
    pub fn take(&mut self, painted: [u32; 2], lean: bool) -> Option<GpuSample> {
        let slot = self
            .slots
            .iter()
            .filter(|s| s.state.get() == MAPPED)
            .min_by_key(|s| s.frame)?;
        let mut times = [0u64; PASSES * 2];
        let mut args = [DrawArgs::default(); MAX_LISTS];
        let args = &mut args[..self.lists];
        if let Ok(range) = slot.buffer.get_mapped_range() {
            let bytes = js_sys::Uint8Array::new(&range);
            bytes
                .subarray(0, PASSES as u32 * 16)
                .copy_to(bytemuck::cast_slice_mut(&mut times));
            bytes
                .subarray(TIME_BYTES, TIME_BYTES + size_of_val(args) as u32)
                .copy_to(bytemuck::cast_slice_mut(args));
        }
        slot.buffer.unmap();
        slot.state.set(FREE);
        let span = |p: Pass| {
            let (a, b) = (times[p as usize * 2], times[p as usize * 2 + 1]);
            b.saturating_sub(a) as f32 / 1e6
        };
        // A pass that didn't run leaves nothing, or an old time.
        let ran = |p: usize| {
            (p != Pass::Warm as usize || slot.ran.warm)
                && (p != Pass::Bloom as usize || slot.ran.bloom)
                && (p != Pass::Sun as usize || slot.ran.sun)
        };
        let times_of = |i: usize| (0..PASSES).filter(|p| ran(*p)).map(move |p| p * 2 + i);
        let first = times_of(0).map(|i| times[i]).min().unwrap_or(0);
        let last = times_of(1).map(|i| times[i]).max().unwrap_or(0);
        let some = |p: Pass| if ran(p as usize) { span(p) } else { 0.0 };
        let timed = |ms: f32| if slot.timed { ms } else { -1.0 };
        let word = args[self.lists - NOTES + 2].first_instance;
        Some(GpuSample {
            frame: slot.frame,
            total: timed(last.saturating_sub(first) as f32 / 1e6),
            cull: timed(span(Pass::Cull)),
            main: timed(span(Pass::Main)),
            bloom: timed(some(Pass::Bloom)),
            tone: timed(span(Pass::Tone)),
            warm: timed(some(Pass::Warm)),
            triangles: drawn(args, lean),
            // The last rows are notes from share.wgsl.
            of_copies: args[self.lists - NOTES].count,
            hidden: args[self.lists - NOTES].instances,
            hidden_copies: args[self.lists - NOTES].first,
            hidden_in_cull: args[self.lists - NOTES + 2].count,
            hidden_triangles: args[self.lists - NOTES + 2].instances,
            portions: args[self.lists - NOTES + 2].first,
            hiders: args[self.lists - NOTES].base as u32,
            short: args[self.lists - NOTES].first_instance,
            copies_looked_at: args[self.lists - NOTES + 1].count,
            // In two passes those of the first are in it: `already` in wgsl/cut.wgsl.
            seen: args[self.lists - NOTES + 1].instances,
            painted: painted.iter().filter_map(|&l| args[..self.lists - NOTES].get(l as usize)).map(|a| a.count / 3).sum(),
            made_of: [0, 10, 20].map(|at| (args[self.lists - NOTES + 2].base as u32 >> at & 1023) * 2_048),
            large: [0, 16].map(|at| if lean { word >> at & 0xffff } else { 0 }),
            lost: args[self.lists - NOTES + 1].first & if lean { 0x3f_ffff } else { u32::MAX },
            lost_leaves: if lean { (args[self.lists - NOTES + 1].first >> 22) * 2_048 } else { 0 },
            looked_at: args[self.lists - NOTES + 1].base as u32,
            copies: args[self.lists - NOTES + 1].first_instance,
        })
    }
}
