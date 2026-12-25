//! Leaves out what near ground and buildings hide. The solid shapes that cover much of the
//! screen are drawn first into a small depth picture, and from that comes a coarse grid of the
//! farthest depths, which the cut asks before anything enters a list. All of it is made from the
//! same frame's own cut and camera, so nothing can be missing for a frame after a turn.

use js_sys::{Array, Object, Promise};
use wasm_bindgen::prelude::*;
use web_sys::{
    GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuCommandEncoder, GpuComputePipeline,
    GpuRenderPipeline, GpuTexture,
};

use crate::device::Gpu;
use crate::gently::{Order, compile};
use crate::js::{list, message, obj, set};
use crate::pools::{COPY_SRC, INDIRECT, Pools, STORAGE, buffer};
use crate::rows::PlacedRow;
use crate::timers::{Pass, Timers};
use crate::wgsl;

/// Points of a cluster with all its 96 triangles.
const POINTS: u32 = 288;
const LEVELS: u32 = 4;
/// To each pixel of the small depth picture, which is a quarter of the screen's. pyramid.wgsl counts on 4.
const SAMPLES: u32 = 4;
/// `Hide` in wgsl/cover_steps.wgsl: the draw, how many there are, and how many of each size.
const HIDE_WORDS: usize = 6 + 256;

// GPUShaderStage and GPUTextureUsage values, from the WebGPU specification.
const VERTEX: u32 = 1;
const COMPUTE: u32 = 4;
const TEXTURE_BINDING: u32 = 0x4;
const STORAGE_BINDING: u32 = 0x8;
const RENDER_ATTACHMENT: u32 = 0x10;

pub(crate) struct Cover {
    /// For all hiders, and for the largest if there is no room for all.
    pick: ([GpuComputePipeline; 2], GpuBindGroup),
    /// Whether there is, and how often the second has to run: never, or once for each page.
    room: (GpuComputePipeline, GpuBindGroup),
    again: GpuBuffer,
    draw: (GpuRenderPipeline, GpuBindGroup),
    pyramid: (GpuComputePipeline, GpuBindGroupLayout),
    hiders: GpuBuffer,
    /// Its second word is how many hiders are drawn, and its fifth how many there are.
    pub(crate) args: GpuBuffer,
    fresh: GpuBuffer,
    first_pass: Object,
}

/// What depends on the size of the screen.
pub(crate) struct Screen {
    depth: GpuTexture,
    grid: GpuTexture,
    depth_pass: Object,
    pyramid: GpuBindGroup,
    groups: [u32; 2],
    /// For the steps of the cut that ask: see `asked`.
    pub(crate) seen: GpuBindGroup,
}

/// The second bind group of those steps of the cut that ask what is hidden.
pub(crate) fn asked(gpu: &Gpu) -> GpuBindGroupLayout {
    let texture = obj(&[("sampleType", "unfilterable-float".into())]);
    layout(gpu, &[(COMPUTE, "texture", texture.into())])
}

fn layout(gpu: &Gpu, parts: &[(u32, &str, JsValue)]) -> GpuBindGroupLayout {
    let entries = Array::new();
    for (binding, (stage, kind, what)) in parts.iter().enumerate() {
        entries.push(&obj(&[
            // Bindings 0 and 1 are the frame and the pages in every world shader, and 2 is
            // only for drawing.
            ("binding", (binding as u32).into()),
            ("visibility", (*stage).into()),
            (kind, what.clone()),
        ]));
    }
    let d = obj(&[("entries", entries.into())]);
    gpu.device
        .create_bind_group_layout(d.unchecked_ref())
        .expect_throw("bind group layout")
}

fn bind(gpu: &Gpu, layout: &GpuBindGroupLayout, parts: Vec<(u32, JsValue)>) -> GpuBindGroup {
    let entries = Array::new();
    for (binding, resource) in parts {
        entries.push(&obj(&[("binding", binding.into()), ("resource", resource)]));
    }
    let d = obj(&[("layout", layout.into()), ("entries", entries.into())]);
    gpu.device.create_bind_group(d.unchecked_ref())
}

/// Frame and pages at 0 and 1, then these buffers from 3 on, as in the steps of the cut.
fn world_group(
    gpu: &Gpu,
    pools: &Pools,
    stage: u32,
    parts: &[(&GpuBuffer, &str)],
) -> (GpuBindGroupLayout, GpuBindGroup) {
    let ro = "read-only-storage";
    let all = [(&pools.frame, "uniform"), (&pools.pages, ro)];
    let numbers = [0, 1].into_iter().chain(3..);
    let all: Vec<_> = numbers.zip(all.iter().chain(parts)).collect();
    let entries = Array::new();
    for (binding, (_, kind)) in &all {
        entries.push(&obj(&[
            ("binding", (*binding).into()),
            ("visibility", stage.into()),
            ("buffer", obj(&[("type", (*kind).into())]).into()),
        ]));
    }
    let d = obj(&[("entries", entries.into())]);
    let layout = gpu
        .device
        .create_bind_group_layout(d.unchecked_ref())
        .expect_throw("bind group layout");
    let whole = |b: &GpuBuffer| JsValue::from(obj(&[("buffer", b.into())]));
    let parts = all.iter().map(|(n, (b, _))| (*n, whole(b))).collect();
    let group = bind(gpu, &layout, parts);
    (layout, group)
}

impl Cover {
    pub(crate) const PIPELINES: usize = 5;

    /// `before` of the engine's own pipelines are there already.
    pub(crate) async fn new(
        gpu: &Gpu,
        pools: &Pools,
        timers: &Timers,
        before: usize,
    ) -> Result<Cover, String> {
        let (ro, rw) = ("read-only-storage", "storage");
        let bytes = pools.sizes.hiders as u64 * size_of::<PlacedRow>() as u64;
        let hiders = buffer(gpu, "hiders", bytes, STORAGE)?;
        let usage = STORAGE | INDIRECT | crate::pools::COPY_DST;
        let words = HIDE_WORDS as u64 * 4;
        let args = buffer(gpu, "hiders' draw", words, usage | COPY_SRC)?;
        let again = buffer(gpu, "hiders again", 12, STORAGE | INDIRECT)?;
        let usage = COPY_SRC | crate::pools::COPY_DST;
        let fresh = buffer(gpu, "fresh hiders' draw", words, usage)?;
        let mut none = [0; HIDE_WORDS];
        none[0] = POINTS;
        pools.write(&fresh, 0, &none);

        let device = &gpu.device;
        let module = |code: String| {
            device.create_shader_module(obj(&[("code", code.into())]).unchecked_ref())
        };
        let layout_of = |l: &GpuBindGroupLayout| {
            let d = obj(&[("bindGroupLayouts", list(&[l]))]);
            device.create_pipeline_layout(d.unchecked_ref())
        };
        let parts = [
            (&pools.entries, ro),
            (&pools.tables, ro),
            (&hiders, rw),
            (&args, rw),
        ];
        let (pick_layout, pick_group) = world_group(gpu, pools, COMPUTE, &parts);
        let parts = [(&hiders, ro), (&args, rw), (&again, rw)];
        let (room_layout, room_group) = world_group(gpu, pools, COMPUTE, &parts);
        let parts = [(&hiders, ro), (&pools.instances, ro)];
        let (draw_layout, draw_group) = world_group(gpu, pools, VERTEX, &parts);

        let depth = obj(&[
            ("sampleType", "depth".into()),
            ("multisampled", true.into()),
        ]);
        let mut parts = vec![(COMPUTE, "texture", depth.into())];
        for _ in 0..LEVELS {
            let d = obj(&[
                ("access", "write-only".into()),
                ("format", "r32float".into()),
            ]);
            parts.push((COMPUTE, "storageTexture", d.into()));
        }
        let pyramid_layout = layout(gpu, &parts);

        let compute =
            |code: String, layout: &GpuBindGroupLayout, again: Option<bool>| -> (Promise, _) {
                let m = module(code);
                let step = obj(&[("module", (&m).into())]);
                if let Some(again) = again {
                    let again = obj(&[("AGAIN", f64::from(u8::from(again)).into())]);
                    set(&step, "constants", &again);
                }
                let d = obj(&[
                    ("layout", layout_of(layout).into()),
                    ("compute", step.into()),
                ]);
                let p = device.create_compute_pipeline_async(d.unchecked_ref());
                (p.unchecked_into(), m)
            };
        let draw = || {
            let m = module(wgsl::cover_draw());
            let d = obj(&[
                ("layout", layout_of(&draw_layout).into()),
                ("vertex", obj(&[("module", (&m).into())]).into()),
                ("primitive", obj(&[("cullMode", "back".into())]).into()),
                ("multisample", obj(&[("count", SAMPLES.into())]).into()),
                (
                    "depthStencil",
                    obj(&[
                        ("format", "depth32float".into()),
                        ("depthWriteEnabled", true.into()),
                        ("depthCompare", "greater".into()),
                    ])
                    .into(),
                ),
            ]);
            let p = device.create_render_pipeline_async(d.unchecked_ref());
            (p.unchecked_into(), m)
        };
        let pick = |again| compute(wgsl::cover(), &pick_layout, Some(again));
        let orders = vec![
            Order::new("hiders", || pick(false)),
            Order::new("largest hiders", || pick(true)),
            Order::new("room for hiders", || {
                compute(wgsl::cover_room(), &room_layout, None)
            }),
            Order::new("depth in steps", || {
                compute(wgsl::PYRAMID.into(), &pyramid_layout, None)
            }),
            Order::new("hiders' depth", draw),
        ];
        let done = compile(orders, before, before + Self::PIPELINES).await?;
        // Timed together with the cut, which ends the time.
        let first_pass = obj(&[]);
        timers.time(&first_pass, Pass::Cull, true, false);
        let mut done = done.into_iter();
        let mut next = || done.next().expect_throw("five pipelines");
        let [all, largest, room, pyramid] =
            [next(), next(), next(), next()].map(|p| p.unchecked_into());
        let draw = next().unchecked_into();
        Ok(Cover {
            pick: ([all, largest], pick_group),
            room: (room, room_group),
            again,
            draw: (draw, draw_group),
            pyramid: (pyramid, pyramid_layout),
            hiders,
            args,
            fresh,
            first_pass,
        })
    }

    pub(crate) fn screen(
        &self,
        gpu: &Gpu,
        asked: &GpuBindGroupLayout,
        width: u32,
        height: u32,
    ) -> Result<Screen, String> {
        let texture =
            |label: &str, format: &str, size: [u32; 2], usage: u32, [levels, samples]: [u32; 2]| {
                let d = obj(&[
                    ("label", label.into()),
                    ("size", Array::of2(&size[0].into(), &size[1].into()).into()),
                    ("format", format.into()),
                    ("usage", usage.into()),
                    ("mipLevelCount", levels.into()),
                    ("sampleCount", samples.into()),
                ]);
                let t = gpu.device.create_texture(d.unchecked_ref());
                t.map_err(|e| message(&e))
            };
        let half = [width.div_ceil(2), height.div_ceil(2)];
        let usage = RENDER_ATTACHMENT | TEXTURE_BINDING;
        let depth = texture("hiders' depth", "depth32float", half, usage, [1, SAMPLES])?;
        // Whole squares at every level: 32 pixels of the depth picture.
        let groups = half.map(|n| n.div_ceil(32));
        let usage = STORAGE_BINDING | TEXTURE_BINDING;
        let size = groups.map(|n| n * 8);
        let grid = texture("hidden beyond", "r32float", size, usage, [LEVELS, 1])?;
        let view = |t: &GpuTexture| -> Result<JsValue, String> {
            Ok(t.create_view().map_err(|e| message(&e))?.into())
        };
        let mut parts = vec![(0, view(&depth)?)];
        for level in 0..LEVELS {
            let d = obj(&[("baseMipLevel", level.into()), ("mipLevelCount", 1.into())]);
            let v = grid.create_view_with_descriptor(d.unchecked_ref());
            parts.push((level + 1, v.map_err(|e| message(&e))?.into()));
        }
        let pyramid = bind(gpu, &self.pyramid.1, parts);
        let seen = bind(gpu, asked, vec![(0, view(&grid)?)]);
        let attachment = obj(&[
            ("view", view(&depth)?),
            ("depthLoadOp", "clear".into()),
            ("depthStoreOp", "store".into()),
            ("depthClearValue", 0.into()),
        ]);
        Ok(Screen {
            depth,
            grid,
            depth_pass: obj(&[
                ("colorAttachments", Array::new().into()),
                ("depthStencilAttachment", attachment.into()),
            ]),
            pyramid,
            groups,
            seen,
        })
    }

    /// Everything up to the grid. `pages` is the number of pages in the cut, `size` that of the
    /// picture, which may be smaller than the screen.
    pub(crate) fn draw(
        &self,
        encoder: &GpuCommandEncoder,
        screen: &Screen,
        size: [u32; 2],
        pages: u32,
    ) {
        let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(
            &self.fresh,
            0,
            &self.args,
            0,
            HIDE_WORDS as u32 * 4,
        );
        let pass = encoder.begin_compute_pass_with_descriptor(self.first_pass.unchecked_ref());
        let ([all, largest], hiders) = &self.pick;
        pass.set_bind_group(0, Some(hiders));
        pass.set_pipeline(all);
        pass.dispatch_workgroups(pages.div_ceil(64));
        pass.set_bind_group(0, Some(&self.room.1));
        pass.set_pipeline(&self.room.0);
        pass.dispatch_workgroups(1);
        pass.set_bind_group(0, Some(hiders));
        pass.set_pipeline(largest);
        pass.dispatch_workgroups_indirect_with_u32(&self.again, 0);
        pass.end();
        if let Ok(pass) = encoder.begin_render_pass(screen.depth_pass.unchecked_ref()) {
            pass.set_pipeline(&self.draw.0);
            pass.set_bind_group(0, Some(&self.draw.1));
            let half = size.map(|n| n.div_ceil(2) as f32);
            pass.set_viewport(0.0, 0.0, half[0], half[1], 0.0, 1.0);
            pass.draw_indirect_with_u32(&self.args, 0);
            pass.end();
        }
        let pass = encoder.begin_compute_pass();
        pass.set_pipeline(&self.pyramid.0);
        pass.set_bind_group(0, Some(&screen.pyramid));
        pass.dispatch_workgroups_with_workgroup_count_y(screen.groups[0], screen.groups[1]);
        pass.end();
    }

    pub(crate) fn destroy(&self) {
        for b in [&self.hiders, &self.args, &self.again, &self.fresh] {
            b.destroy();
        }
    }
}

impl Screen {
    pub(crate) fn destroy(&self) {
        self.depth.destroy();
        self.grid.destroy();
    }
}
