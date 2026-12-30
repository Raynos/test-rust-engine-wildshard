//! Shafts of sun on the card: the three steps of `wgsl/shafts.wgsl`, and the two small pictures between them. `shafts.rs` says
//! when they are made.

use js_sys::Array;
use wasm_bindgen::prelude::*;
use web_sys::{GpuBindGroupLayout, GpuBuffer, GpuTexture};

use crate::device::{Gpu, world_module};
use crate::gently::{Later, Order, beside};
use crate::js::{list, message, obj};
use crate::layouts::Painter;
use crate::pipelines::blend_add;
use crate::pools::{COPY_DST, UNIFORM, buffer, layout};
use crate::renderer::{GlowPass, RENDER_ATTACHMENT, TEXTURE_BINDING, bind, texture};
use crate::wgsl;

/// The layout of the first two steps and that of the last, which reads the world's depth.
pub(crate) struct Steps {
    pipelines: [Later; 3],
    layouts: [GpuBindGroupLayout; 2],
}

impl Steps {
    /// `by_hiders`: the depth they read is that of `cover::Screen`. `by_grid`: only its grid is left by then.
    pub fn new(gpu: &Gpu, by_hiders: bool, by_grid: bool) -> Result<Steps, String> {
        let last = match by_hiders || gpu.setup.two_passes() {
            true if by_grid => "lay_far",
            true => "lay",
            false => "lay_blind",
        };
        let layouts = ["rays", last].map(|entry| layout(gpu, &Painter::Shafts.group(entry, false, 0)));
        let code = match by_hiders {
            true if by_grid => wgsl::shafts_by_grid(),
            true => wgsl::shafts_by_hiders(),
            false => wgsl::SHAFTS.into(),
        };
        let module = world_module(&gpu.device, gpu.texts(), code.into());
        let [plain, deep] = &layouts;
        let pipelines = [("bright", plain), ("rays", plain), (last, deep)].map(|(entry, layout)| {
            let d = obj(&[("bindGroupLayouts", list(&[layout]))]);
            let layout = gpu.device.create_pipeline_layout(d.unchecked_ref());
            let mut target = vec![("format", gpu.small_format.into())];
            if entry == last {
                let add = blend_add("one", "one");
                target.push(("blend", obj(&[("color", (&add).into()), ("alpha", (&add).into())]).into()));
            }
            let fragment = obj(&[
                ("module", (&module).into()),
                ("entryPoint", entry.into()),
                ("targets", list(&[&obj(&target)])),
            ]);
            let d = obj(&[
                ("layout", layout.into()),
                ("vertex", obj(&[("module", (&module).into()), ("entryPoint", "vs".into())]).into()),
                ("fragment", fragment.into()),
            ]);
            let (device, module) = (gpu.device.clone(), module.clone());
            beside(Order::new(format!("shafts {entry}"), move || {
                (device.create_render_pipeline_async(d.unchecked_ref()).unchecked_into(), module)
            }))
        });
        Ok(Steps { pipelines, layouts })
    }

    pub fn are_there(&self) -> bool {
        self.pipelines.iter().all(Later::is_there)
    }
}

/// For one size of the window.
pub(crate) struct Pictures {
    /// Between the glow's way down and its way up. The last of them adds to the glow's largest picture.
    pub passes: [GlowPass; 3],
    pub textures: [GpuTexture; 2],
    /// `View::shafts_row`.
    pub row: GpuBuffer,
}

impl Pictures {
    /// `depth`: the world's, where it is kept for them.
    pub fn new(
        gpu: &Gpu,
        steps: &Steps,
        light: &GpuTexture,
        depth: Option<&GpuTexture>,
        glow: &GpuTexture,
        [width, height]: [u32; 2],
    ) -> Result<Pictures, String> {
        let view = |t: &GpuTexture| -> Result<JsValue, String> {
            Ok(t.create_view().map_err(|e| message(&e))?.into())
        };
        let small = |by: u32| {
            let usage = RENDER_ATTACHMENT | TEXTURE_BINDING;
            texture(gpu, "shafts", gpu.small_format, (width >> by).max(1), (height >> by).max(1), usage)
        };
        let textures = [small(3)?, small(2)?];
        let row = buffer(gpu, "shafts", 32, UNIFORM | COPY_DST)?;
        let d = obj(&[("magFilter", "linear".into()), ("minFilter", "linear".into())]);
        let smooth = JsValue::from(gpu.device.create_sampler_with_descriptor(d.unchecked_ref()));
        let parts = |from: &GpuTexture| -> Result<Vec<JsValue>, String> {
            Ok(vec![view(from)?, smooth.clone(), obj(&[("buffer", (&row).into())]).into()])
        };
        let mut last = parts(&textures[1])?;
        if let Some(depth) = depth {
            last.push(view(depth)?);
        }
        let pass = |k: usize, halved: u32, to: &GpuTexture, layout: &GpuBindGroupLayout, parts: &[JsValue]| {
            let target = obj(&[
                ("view", view(to)?),
                ("loadOp", if k == 2 { "load" } else { "clear" }.into()),
                ("storeOp", "store".into()),
            ]);
            Ok::<_, String>(GlowPass {
                halved,
                wide: false,
                fixed: None,
                pass: obj(&[("colorAttachments", Array::of1(&target).into())]),
                pipeline: steps.pipelines[k].clone(),
                bind: bind(gpu, layout, parts),
            })
        };
        let [plain, deep] = &steps.layouts;
        let passes = [
            pass(0, 3, &textures[0], plain, &parts(light)?)?,
            pass(1, 2, &textures[1], plain, &parts(&textures[0])?)?,
            pass(2, 1, glow, deep, &last)?,
        ];
        Ok(Pictures { passes, textures, row })
    }

    pub fn destroy(&self) {
        self.textures.iter().for_each(GpuTexture::destroy);
        self.row.destroy();
    }
}
