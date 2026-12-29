//! The eye on the card: `wgsl/eye.wgsl` at the end of each picture, for the next one. What it goes by is said in `eye.rs`. It is
//! made where the camera first is in a zone that asks for an eye, and nowhere else.

use std::cell::RefCell;
use std::rc::Rc;

use js_sys::Function;
use wasm_bindgen::prelude::*;
use web_sys::{GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuCommandEncoder, GpuComputePipeline, GpuSampler, GpuTexture};

use crate::device::Gpu;
use crate::eye::Step;
use crate::js::{Answer, callback, list, message, obj};
use crate::layouts::Painter;
use crate::pools::{COPY_DST, Pools, STORAGE, UNIFORM, bind, buffer, layout};
use crate::rows::OPENING;
use crate::wgsl;

const COPY_SRC: u32 = 0x4;
/// Where eye.wgsl keeps what the light is multiplied by, in bytes.
const FACTOR: u32 = 4;

pub(crate) struct EyeMeter {
    layout: GpuBindGroupLayout,
    now: GpuBuffer,
    eye: GpuBuffer,
    pipeline: Rc<RefCell<Option<GpuComputePipeline>>>,
    /// For the light picture of this window's size.
    bind: Option<GpuBindGroup>,
    /// It has run since something else said how much light there is. Until then it goes on from that.
    runs: bool,
    /// While the card makes the pipeline.
    _done: [Function; 2],
}

impl EyeMeter {
    pub fn new(gpu: &Gpu) -> Result<EyeMeter, String> {
        let layout = layout(gpu, &Painter::Lens.group("", false, 0));
        let module = gpu.device.create_shader_module(obj(&[("code", wgsl::EYE.into())]).unchecked_ref());
        let d = obj(&[("bindGroupLayouts", list(&[&layout]))]);
        let d = obj(&[
            ("layout", gpu.device.create_pipeline_layout(d.unchecked_ref()).into()),
            ("compute", obj(&[("module", module.into())]).into()),
        ]);
        let pipeline = Rc::new(RefCell::new(None));
        let to = pipeline.clone();
        // The device's own errors tell why one failed. Then the picture stays as it is.
        let done = [callback(move |p| *to.borrow_mut() = Some(p.unchecked_into())), callback(|_| ())];
        let answer: Answer = gpu.device.create_compute_pipeline_async(d.unchecked_ref()).unchecked_into();
        answer.tell(&done[0], &done[1]);
        Ok(EyeMeter {
            layout,
            now: buffer(gpu, "now of the eye", 48, UNIFORM | COPY_DST)?,
            eye: buffer(gpu, "eye", 16, STORAGE | COPY_SRC | COPY_DST)?,
            pipeline,
            bind: None,
            runs: false,
            _done: done,
        })
    }

    /// The light picture is another one.
    pub fn forget(&mut self) {
        self.bind = None;
    }

    /// Something else says how much light there is, or nothing does.
    pub fn stop(&mut self) {
        self.runs = false;
    }

    /// `to_lens`: a lens goes on from here, by the share of its way that it goes, and this is where it keeps how far it is.
    #[allow(clippy::too_many_arguments)]
    pub fn run(
        &mut self,
        gpu: &Gpu,
        pools: &Pools,
        encoder: &GpuCommandEncoder,
        step: &Step,
        light: &GpuTexture,
        part: [f32; 2],
        smooth: &GpuSampler,
        looks: &GpuBuffer,
        to_lens: Option<(f32, &GpuBuffer)>,
    ) -> Result<(), String> {
        let pipeline = self.pipeline.borrow();
        let Some(pipeline) = pipeline.as_ref() else { return Ok(()) };
        if self.bind.is_none() {
            let of = |b: &GpuBuffer| obj(&[("buffer", b.into())]).into();
            let view = light.create_view().map_err(|e| message(&e))?;
            let parts = [(0, view.into()), (1, smooth.into()), (2, of(&self.now)), (3, of(&self.eye))];
            self.bind = Some(bind(gpu, &self.layout, &parts));
        }
        let opening = OPENING as u32 * 4;
        let copy = |from: &GpuBuffer, at: u32, to: &GpuBuffer, there: u32| {
            encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(from, at, to, there, 4).map_err(|e| message(&e))
        };
        let is_first = !std::mem::replace(&mut self.runs, true);
        if is_first {
            copy(looks, opening, &self.eye, FACTOR)?;
        }
        // The first one measures in any case: before it there is no reading to go by.
        let step = Step { measures: step.measures || is_first, ..*step };
        pools.write(&self.now, 0, &step.row(part, to_lens.map_or(0.0, |l| l.0)));
        let pass = encoder.begin_compute_pass();
        pass.set_pipeline(pipeline);
        pass.set_bind_group(0, self.bind.as_ref());
        pass.dispatch_workgroups(1);
        pass.end();
        copy(&self.eye, FACTOR, looks, opening)?;
        to_lens.map_or(Ok(()), |(_, lens)| copy(&self.eye, 0, lens, 0))
    }
}
