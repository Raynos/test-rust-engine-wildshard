//! Which of the world's pages a picture shows. A few times a second the card goes through the clusters that nothing hides, notes
//! the pages they come from, and the notes come back some pictures later. Nobody waits for them.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use js_sys::Function;
use wasm_bindgen::prelude::*;
use web_sys::{GpuBuffer, GpuCommandEncoder};

use crate::cover::world_group;
use crate::device::Gpu;
use crate::gently::{Later, Making, Order, When};
use crate::js::{Answer, callback, list, obj};
use crate::layouts::Painter;
use crate::pools::{COPY_DST, COPY_SRC, Grounded, MAP_READ, Pools, STORAGE, buffer};
use crate::wgsl;

/// Pictures from one note to the next.
const EVERY: u64 = 12;
/// What comes back after more pictures than this says nothing about now.
const LATE: u64 = 30;
/// Pieces in one of the streamer's pages.
const PIECES: u32 = 8;

const FREE: u8 = 0;
const RECORDED: u8 = 1;
const WAITING: u8 = 2;
const MAPPED: u8 = 3;
/// Never touched again: it was under way when it failed, or when the page slept.
const LOST: u8 = 4;

pub(crate) struct Shown {
    step: (Later, Grounded),
    notes: GpuBuffer,
    back: GpuBuffer,
    state: Rc<Cell<u8>>,
    on_mapped: Function,
    on_failed: Function,
    frame: Cell<u64>,
    groups: u32,
    words: RefCell<Vec<u32>>,
}

impl Shown {
    pub(crate) const PIPELINES: usize = 1;

    pub(crate) fn fit(pools: &Pools) -> bool {
        pools.sizes.trials.shows > 0
    }

    pub(crate) async fn new(gpu: &Gpu, pools: &Pools, making: &mut Making, [before, all]: [usize; 2]) -> Result<Shown, String> {
        let words = pools.sizes.pages as usize * PIECES as usize;
        let bytes = words as u64 * 4;
        let notes = buffer(gpu, "pages shown", bytes, STORAGE | COPY_SRC | COPY_DST)?;
        let back = buffer(gpu, "pages shown, read back", bytes, MAP_READ | COPY_DST)?;
        let parts = [&pools.seen, &pools.lists, &notes];
        let (layout, group) = world_group(gpu, pools, &Painter::Shown.group("", pools.in_two(), 0), &parts);
        let (device, texts) = (gpu.device.clone(), gpu.texts());
        let make = move || {
            let module = crate::device::world_module(&device, texts, wgsl::shown().into());
            let layout = device.create_pipeline_layout(obj(&[("bindGroupLayouts", list(&[&layout]))]).unchecked_ref());
            let step = obj(&[("module", (&module).into())]);
            let d = obj(&[("layout", layout.into()), ("compute", step.into())]);
            (device.create_compute_pipeline_async(d.unchecked_ref()).unchecked_into(), module)
        };
        let orders = vec![(When::Rest, Order::new("pages shown", make))];
        let done = making.make(orders, before, all).await?;
        let step = done.into_iter().next().expect_throw("one pipeline");
        let state = Rc::new(Cell::new(FREE));
        let (ok, bad) = (state.clone(), state.clone());
        Ok(Shown {
            step: (step, group),
            notes,
            back,
            state,
            on_mapped: callback(move |_| ok.set(if ok.get() == WAITING { MAPPED } else { LOST })),
            on_failed: callback(move |_| bad.set(LOST)),
            frame: Cell::new(0),
            groups: pools.sizes.seen.div_ceil(64).min(65_535),
            words: RefCell::new(vec![0; words]),
        })
    }

    /// After the world's own cut, and before any other one writes over its lists.
    pub(crate) fn record(&self, encoder: &GpuCommandEncoder, frame: u64) {
        if self.state.get() != FREE || frame < self.frame.get() + EVERY {
            return;
        }
        let Some(step) = self.step.0.get() else { return };
        let bytes = self.words.borrow().len() as u32 * 4;
        encoder.clear_buffer_with_u32_and_u32(&self.notes, 0, bytes);
        let pass = encoder.begin_compute_pass();
        pass.set_pipeline(step);
        pass.set_bind_group(0, Some(&*self.step.1.now()));
        pass.dispatch_workgroups(self.groups);
        pass.end();
        let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(&self.notes, 0, &self.back, 0, bytes);
        self.frame.set(frame);
        self.state.set(RECORDED);
    }

    pub(crate) fn submitted(&self) {
        if self.state.get() == RECORDED {
            self.state.set(WAITING);
            let mapped: Answer = self.back.map_async(1).unchecked_into();
            mapped.tell(&self.on_mapped, &self.on_failed);
        }
    }

    /// The page was away. From then on nobody hears anything, and so nothing counts as hidden.
    pub(crate) fn lose(&self) {
        if self.state.get() != FREE {
            self.state.set(LOST);
        }
    }

    /// Hands on what has come back, if it isn't too old.
    pub(crate) fn take(&self, frame: u64, tell: impl FnOnce(&[u32])) {
        if self.state.get() != MAPPED {
            return;
        }
        let mut words = self.words.borrow_mut();
        let read = self.back.get_mapped_range().map(|range| js_sys::Uint32Array::new(&range).copy_to(&mut words));
        self.back.unmap();
        self.state.set(FREE);
        if read.is_ok() && frame <= self.frame.get() + LATE {
            tell(&words);
        }
    }

    pub(crate) fn destroy(&self) {
        self.notes.destroy();
        self.back.destroy();
    }
}
