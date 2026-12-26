//! How high water is drawn that its own shader moves: the pipelines of heave.wgsl.
//!
//! There is one for each shader that somebody has stood in or sailed over, and none for anybody else. It is made while no
//! zone's shader is being made. Until then the water counts as calm.

use std::cell::RefCell;
use std::rc::Rc;

use js_sys::JsString;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuComputePipeline, GpuDevice};

use crate::device::Gpu;
use crate::hero::{heave_code, whole};
use crate::js::obj;
use crate::pools::{Pools, bind, layout};

const COMPUTE: u32 = 4;
/// More kinds of moving water than one meets in a while.
const KEPT: usize = 6;

enum Made {
    Coming,
    Here(GpuComputePipeline),
    /// The device's errors say why. That water stays calm.
    Failed,
}

struct Heave {
    /// Of the group that draws the water.
    content: u64,
    made: Rc<RefCell<Made>>,
}

pub(crate) struct Heaves {
    device: GpuDevice,
    in_two: bool,
    layout: JsValue,
    pub world: GpuBindGroup,
    all: Vec<Heave>,
}

/// Of a body: what `find` came upon, and where the body is.
fn own_layout(gpu: &Gpu) -> GpuBindGroupLayout {
    layout(gpu, &[(0, COMPUTE, "storage"), (1, COMPUTE, "uniform")])
}
pub(crate) fn own(gpu: &Gpu, found: &GpuBuffer, rows: &GpuBuffer) -> GpuBindGroup {
    bind(
        gpu,
        &own_layout(gpu),
        &[(0, whole(found)), (1, whole(rows))],
    )
}

impl Heaves {
    pub fn new(gpu: &Gpu, pools: &Pools) -> Self {
        // With `Found` that makes eight, and no card must have more. Pages in two buffers make nine.
        let parts = pools.vertex_parts();
        let kind = |n| {
            if n == 0 {
                "uniform"
            } else {
                "read-only-storage"
            }
        };
        let world = layout(gpu, &parts.iter().map(|&(n, _)| (n, COMPUTE, kind(n))).collect::<Vec<_>>());
        let both = [&world, &own_layout(gpu)].map(JsValue::from);
        let d = obj(&[("bindGroupLayouts", js_sys::Array::from_iter(both).into())]);
        Heaves {
            device: gpu.device.clone(),
            in_two: gpu.in_two,
            layout: gpu.device.create_pipeline_layout(d.unchecked_ref()).into(),
            world: bind(gpu, &world, &parts.iter().map(|&(n, b)| (n, whole(b))).collect::<Vec<_>>()),
            all: Vec::with_capacity(KEPT),
        }
    }

    pub fn find(&self, content: u64) -> Option<GpuComputePipeline> {
        let one = self.all.iter().find(|h| h.content == content)?;
        match &*one.made.borrow() {
            Made::Here(pipeline) => Some(pipeline.clone()),
            _ => None,
        }
    }

    /// Starts on it if nobody has and none is being made. `code`: the module of the group that draws the water.
    pub fn ask(&mut self, content: u64, code: &JsString) {
        let coming = |h: &Heave| matches!(*h.made.borrow(), Made::Coming);
        if self.all.iter().any(|h| h.content == content || coming(h)) {
            return;
        }
        if self.all.len() == KEPT {
            self.all.remove(0);
        }
        let code = heave_code(&code.as_string().unwrap_or_default());
        let module = crate::device::world_module(&self.device, self.in_two, code.into());
        let step = obj(&[("module", (&module).into()), ("entryPoint", "heave".into())]);
        let d = obj(&[("layout", self.layout.clone()), ("compute", step.into())]);
        let promise = self.device.create_compute_pipeline_async(d.unchecked_ref());
        let made = Rc::new(RefCell::new(Made::Coming));
        self.all.push(Heave {
            content,
            made: made.clone(),
        });
        spawn_local(async move {
            let done = match JsFuture::from(promise.unchecked_into::<js_sys::Promise>()).await {
                Ok(p) => Made::Here(p.unchecked_into()),
                Err(_) => Made::Failed,
            };
            *made.borrow_mut() = done;
        });
    }
}
