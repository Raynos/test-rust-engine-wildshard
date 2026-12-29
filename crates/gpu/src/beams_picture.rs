//! Sunbeams on the card: the two steps of `wgsl/beams.wgsl`, and the small picture between them. `shafts.rs` says when they are
//! made, as for the shafts of sun: where somebody first is in a zone that has them.

use js_sys::Array;
use wasm_bindgen::prelude::*;
use web_sys::{GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuTexture};

use crate::beams::Row;
use crate::device::{Gpu, world_module};
use crate::gently::{Later, Order, beside};
use crate::js::{list, message, obj};
use crate::layouts::Painter;
use crate::pipelines::blend_add;
use crate::pools::{COPY_DST, UNIFORM, buffer, layout};
use crate::renderer::{GlowPass, RENDER_ATTACHMENT, TEXTURE_BINDING, texture};
use crate::wgsl;

/// A share and a length for each pixel.
const MARCHED: &str = "rg16float";

pub(crate) struct Steps {
    pipelines: [Later; 2],
    layouts: [GpuBindGroupLayout; 2],
}

impl Steps {
    pub fn new(gpu: &Gpu) -> Result<Steps, String> {
        let layouts = ["march", "lay"].map(|entry| layout(gpu, &Painter::Beams.group(entry, false, 0)));
        let module = world_module(&gpu.device, gpu.texts(), wgsl::BEAMS.into());
        let steps = [("march", MARCHED, false), ("lay", gpu.small_format, true)];
        let mut made = steps.into_iter().zip(&layouts).map(|((entry, format, adds), layout)| {
            let d = obj(&[("bindGroupLayouts", list(&[layout]))]);
            let layout = gpu.device.create_pipeline_layout(d.unchecked_ref());
            let mut target = vec![("format", format.into())];
            if adds {
                let add = blend_add("one", "one");
                target.push(("blend", obj(&[("color", (&add).into()), ("alpha", (&add).into())]).into()));
            }
            let fragment = obj(&[("module", (&module).into()), ("entryPoint", entry.into()), ("targets", list(&[&obj(&target)]))]);
            let d = obj(&[
                ("layout", layout.into()),
                ("vertex", obj(&[("module", (&module).into()), ("entryPoint", "vs".into())]).into()),
                ("fragment", fragment.into()),
            ]);
            let (device, module) = (gpu.device.clone(), module.clone());
            beside(Order::new(format!("beams {entry}"), move || {
                (device.create_render_pipeline_async(d.unchecked_ref()).unchecked_into(), module)
            }))
        });
        let pipelines = [made.next().expect("two steps"), made.next().expect("two steps")];
        drop(made);
        Ok(Steps { pipelines, layouts })
    }

    pub fn are_there(&self) -> bool {
        self.pipelines.iter().all(Later::is_there)
    }
}

/// For one size of the window and one shadow picture.
pub(crate) struct Pictures {
    /// Beside those of the shafts, between the glow's way down and its way up.
    pub passes: [GlowPass; 2],
    pub marched: GpuTexture,
    pub row: GpuBuffer,
}

impl Pictures {
    /// `depth`: the world's, which is kept for them. `sun`: all strips of the shadow picture.
    pub fn new(gpu: &Gpu, steps: &Steps, depth: &GpuTexture, sun: &JsValue, glow: &GpuTexture, [width, height]: [u32; 2]) -> Result<Pictures, String> {
        let view = |t: &GpuTexture| -> Result<JsValue, String> {
            Ok(t.create_view().map_err(|e| message(&e))?.into())
        };
        let [w, h] = [width, height].map(|n| (n >> 2).max(1));
        let marched = texture(gpu, "beams", MARCHED, w, h, RENDER_ATTACHMENT | TEXTURE_BINDING)?;
        let row = buffer(gpu, "beams", size_of::<Row>() as u64, UNIFORM | COPY_DST)?;
        let d = obj(&[("compare", "greater-equal".into()), ("magFilter", "linear".into()), ("minFilter", "linear".into())]);
        let nearer = JsValue::from(gpu.device.create_sampler_with_descriptor(d.unchecked_ref()));
        let of = || JsValue::from(obj(&[("buffer", (&row).into())]));
        let pass = |k: usize, halved: u32, to: &GpuTexture, bound: GpuBindGroup| {
            let target = obj(&[
                ("view", view(to)?),
                ("loadOp", if k == 1 { "load" } else { "clear" }.into()),
                ("storeOp", "store".into()),
            ]);
            Ok::<_, String>(GlowPass {
                halved,
                wide: false,
                fixed: None,
                pass: obj(&[("colorAttachments", Array::of1(&target).into())]),
                pipeline: steps.pipelines[k].clone(),
                bind: bound,
            })
        };
        let march = crate::pools::bind(gpu, &steps.layouts[0], &[(0, view(depth)?), (1, of()), (2, sun.clone()), (3, nearer)]);
        let lay = crate::pools::bind(gpu, &steps.layouts[1], &[(0, view(depth)?), (1, of()), (4, view(&marched)?)]);
        let passes = [pass(0, 2, &marched, march)?, pass(1, 1, glow, lay)?];
        Ok(Pictures { passes, marched, row })
    }

    pub fn destroy(&self) {
        self.marched.destroy();
        self.row.destroy();
    }
}
