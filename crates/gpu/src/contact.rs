//! Dark lines where things meet, for zones that ask for them: `wgsl/contact.wgsl`. They are drawn by the last step of the picture,
//! so there is one more of it, with the world's depth. It is made where the camera first is in such a zone, and
//! until then, and in all other zones, the plain one does the work: nobody else pays for it. `Shafts` says when it is made.

use wasm_bindgen::prelude::*;
use web_sys::{GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuRenderPassEncoder, GpuRenderPipeline, GpuTexture};

use crate::device::{Gpu, world_module};
use crate::gently::{Later, Order, beside};
use crate::js::{list, message, obj};
use crate::layouts::Painter;
use crate::pools::{COPY_DST, UNIFORM, buffer, layout};
use crate::renderer::bind;
use crate::wgsl;

pub(crate) struct Step {
    pipeline: Later,
    layout: GpuBindGroupLayout,
    /// `View::contact_row`.
    pub row: GpuBuffer,
}

impl Step {
    pub fn new(gpu: &Gpu) -> Result<Step, String> {
        let layout = layout(gpu, &Painter::Contact.group("", false, 0));
        let module = world_module(&gpu.device, gpu.texts(), wgsl::contact().into());
        let target = obj(&[("format", (&gpu.canvas_format).into())]);
        let of = |entry: &str| [("module", JsValue::from(&module)), ("entryPoint", entry.into())];
        let [name, entry] = of("fs");
        let d = obj(&[("bindGroupLayouts", list(&[&layout]))]);
        let d = obj(&[
            ("layout", gpu.device.create_pipeline_layout(d.unchecked_ref()).into()),
            ("vertex", obj(&of("vs")).into()),
            ("fragment", obj(&[name, entry, ("targets", list(&[&target]))]).into()),
        ]);
        let device = gpu.device.clone();
        let pipeline = beside(Order::new("dark lines", move || {
            (device.create_render_pipeline_async(d.unchecked_ref()).unchecked_into(), module)
        }));
        Ok(Step { pipeline, layout, row: buffer(gpu, "dark lines", 16, UNIFORM | COPY_DST)? })
    }

    pub fn is_there(&self) -> bool {
        self.pipeline.is_there()
    }

    /// `tone`: what the plain last step reads.
    pub fn bind(&self, gpu: &Gpu, tone: &[JsValue], depth: &GpuTexture) -> Result<GpuBindGroup, String> {
        let depth = depth.create_view().map_err(|e| message(&e))?;
        let mut parts = tone.to_vec();
        parts.extend([depth.into(), obj(&[("buffer", (&self.row).into())]).into()]);
        Ok(bind(gpu, &self.layout, &parts))
    }

    pub fn draw(&self, pass: &GpuRenderPassEncoder, bind: &GpuBindGroup) {
        let Some(pipeline) = self.pipeline.get::<GpuRenderPipeline>() else { return };
        pass.set_pipeline(pipeline);
        pass.set_bind_group(0, Some(bind));
        pass.draw(3);
    }
}
