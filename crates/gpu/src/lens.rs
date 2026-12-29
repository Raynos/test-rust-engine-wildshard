//! The lens opens in the dark and closes in the light, for zones whose original does: `rows::Lens`. One small step measures
//! the light picture, and what it finds stays on the card. In all other zones nothing of this is made or done.
//! It measures at the end of every eighth picture, for those that come after it. Between the light and the screen the card
//! would have to stop for it. Only a picture from elsewhere than the last one measures itself before it is shown, or it
//! would be white or black.

use std::cell::RefCell;
use std::rc::Rc;

use js_sys::Function;
use wasm_bindgen::prelude::*;
use web_sys::{GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuCommandEncoder, GpuComputePipeline, GpuSampler, GpuTexture};

use crate::device::Gpu;
use crate::layouts::Painter;
use crate::js::{Answer, callback, list, message, now_ms, obj};
use crate::pools::{COPY_DST, Pools, STORAGE, UNIFORM, bind, buffer, layout};
use crate::rows::{Lens, OPENING};
use crate::wgsl;

/// Pictures from one reading to the next.
const EVERY: u32 = 8;

pub(crate) struct Meter {
    layout: GpuBindGroupLayout,
    now: GpuBuffer,
    eye: GpuBuffer,
    pipeline: Rc<RefCell<Option<GpuComputePipeline>>>,
    /// For the light picture of this window's size.
    bind: Option<GpuBindGroup>,
    /// When it measured last. None: it takes the next reading whole.
    last: Option<f64>,
    /// Pictures since then.
    since: u32,
    /// While the card makes the pipeline.
    _done: [Function; 2],
}

impl Meter {
    pub fn new(gpu: &Gpu) -> Result<Meter, String> {
        let layout = layout(gpu, &Painter::Lens.group("", false, 0));
        let module = gpu.device.create_shader_module(obj(&[("code", wgsl::LENS.into())]).unchecked_ref());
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
        Ok(Meter {
            layout,
            now: buffer(gpu, "lens", size_of::<[[f32; 4]; 2]>() as u64, UNIFORM | COPY_DST)?,
            eye: buffer(gpu, "eye", 8, STORAGE | COPY_DST | 0x4)?, // COPY_SRC
            pipeline,
            bind: None,
            last: None,
            since: 0,
            _done: done,
        })
    }

    /// The light picture is another one.
    pub fn forget(&mut self) {
        self.bind = None;
    }

    /// The next reading is taken whole, and before the picture is shown.
    pub fn anew(&mut self) {
        self.last = None;
    }

    /// It goes on from what is written into the buffer that comes back, how far it is open: `eye.x` in lens.wgsl.
    pub fn goes_on(&mut self) -> &GpuBuffer {
        (self.last, self.since) = (Some(now_ms()), EVERY);
        &self.eye
    }

    /// Whether this picture is measured: before it is shown, and at its end.
    pub fn is_due(&mut self, at_end: bool) -> bool {
        if !at_end {
            return self.last.is_none();
        }
        self.since += 1;
        self.since >= EVERY
    }

    /// Measures the light picture, `part` of which is drawn on, and tells `looks` how far the lens is open.
    #[allow(clippy::too_many_arguments)]
    pub fn measure(
        &mut self,
        gpu: &Gpu,
        pools: &Pools,
        encoder: &GpuCommandEncoder,
        lens: Lens,
        light: &GpuTexture,
        part: [f32; 2],
        smooth: &GpuSampler,
        looks: &GpuBuffer,
    ) -> Result<(), String> {
        let pipeline = self.pipeline.borrow();
        let Some(pipeline) = pipeline.as_ref() else { return Ok(()) };
        if self.bind.is_none() {
            let of = |b: &GpuBuffer| obj(&[("buffer", b.into())]).into();
            let view = light.create_view().map_err(|e| message(&e))?;
            let parts = [(0, view.into()), (1, smooth.into()), (2, of(&self.now)), (3, of(&self.eye))];
            self.bind = Some(bind(gpu, &self.layout, &parts));
        }
        let now = now_ms();
        let pictures = std::mem::take(&mut self.since);
        let passed = self.last.replace(now).map(|last| ((now - last) / 1000.0) as f32);
        pools.write(&self.now, 0, &lens.row(part, passed, pictures));
        let pass = encoder.begin_compute_pass();
        pass.set_pipeline(pipeline);
        pass.set_bind_group(0, self.bind.as_ref());
        pass.dispatch_workgroups(1);
        pass.end();
        encoder
            .copy_buffer_to_buffer_with_u32_and_u32_and_u32(&self.eye, 4, looks, OPENING as u32 * 4, 4)
            .map_err(|e| message(&e))
    }
}
