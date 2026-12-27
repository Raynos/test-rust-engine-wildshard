//! Leaves out what near ground and buildings hide. The solid shapes that cover much of the
//! screen are drawn first into a small depth picture, and from that comes a coarse grid of the
//! farthest depths, which the cut asks before anything enters a list. All of it is made from the
//! same frame's own cut and camera, so nothing can be missing for a frame after a turn.

use js_sys::{Array, Object, Promise};
use wasm_bindgen::prelude::*;
use web_sys::{
    GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuCommandEncoder, GpuTexture,
};

use crate::device::{Gpu, world_module};
use crate::gently::{Later, Making, Order, When};
use crate::js::{list, message, obj, set};
use crate::pools::{COPY_SRC, INDIRECT, Pools, STORAGE, buffer};
use crate::rows::{PlacedRow, PoolSizes};
use crate::timers::{Pass, Timers};
use crate::wgsl::{self, PAGES_ON};

/// Clusters that may hide others. The nearest ones come from the first pages of the cut.
pub const HIDERS: u32 = 65_536;
/// The same on phones, which have less memory.
pub const FEW_HIDERS: u32 = 8_192;
/// Points of a cluster with all its 96 triangles.
const POINTS: u32 = 288;
const LEVELS: u32 = 4;
/// To each pixel of the small depth picture, which is a quarter of the screen's. pyramid.wgsl counts on 4.
pub(crate) const SAMPLES: u32 = 4;
/// Radius as a share of half the screen's height: hardly worth it, large, and no limit.
const SIZES: [f64; 3] = [0.02, 0.08, 1e9];
const DRAW_BYTES: u32 = 16;

// GPUShaderStage and GPUTextureUsage values, from the WebGPU specification.
const VERTEX: u32 = 1;
pub(crate) const COMPUTE: u32 = 4;
const TEXTURE_BINDING: u32 = 0x4;
const STORAGE_BINDING: u32 = 0x8;
const RENDER_ATTACHMENT: u32 = 0x10;

pub(crate) struct Cover {
    /// For the large hiders, then for the rest.
    pick: ([Later; 2], GpuBindGroup),
    draw: (Later, GpuBindGroup),
    pyramid: (Later, GpuBindGroupLayout),
    /// The same from the depth of the world's first pass: `Setup::passes`.
    whole: Option<Later>,
    hiders: GpuBuffer,
    /// How many hiders there are is its second word.
    pub(crate) args: GpuBuffer,
    fresh: GpuBuffer,
    first_pass: Object,
}

/// What depends on the size of the screen.
pub(crate) struct Screen {
    depth: GpuTexture,
    grid: GpuTexture,
    depth_pass: Object,
    /// Draws on top of what is there.
    pub(crate) more_pass: Object,
    pyramid: GpuBindGroup,
    groups: [u32; 2],
    /// For the steps of the cut that ask: see `asked`.
    pub(crate) seen: GpuBindGroup,
}

/// What the world's first pass hides, for the cut of the second.
pub(crate) struct Grid {
    texture: GpuTexture,
    pyramid: Later,
    parts: GpuBindGroup,
    groups: [u32; 2],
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
pub(crate) fn world_group(
    gpu: &Gpu,
    pools: &Pools,
    stage: u32,
    parts: &[(&GpuBuffer, &str)],
) -> (GpuBindGroupLayout, GpuBindGroup) {
    let ro = "read-only-storage";
    let all = [(&pools.frame, "uniform"), (&pools.pages, ro)];
    let numbers = [0, 1].into_iter().chain(3..);
    let on = pools.pages_on.as_ref().map(|b| (b, ro));
    let on = on.iter().map(|b| (PAGES_ON, b));
    let all: Vec<_> = numbers.zip(all.iter().chain(parts)).chain(on).collect();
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
    pub(crate) fn pipelines(gpu: &Gpu) -> usize {
        4 + gpu.setup.two_passes() as usize
    }

    /// `before` of the engine's own pipelines are there already.
    pub(crate) async fn new(
        gpu: &Gpu,
        pools: &Pools,
        timers: &Timers,
        making: &mut Making,
        [before, all]: [usize; 2],
    ) -> Result<Cover, String> {
        let (ro, rw) = ("read-only-storage", "storage");
        let room = if pools.sizes.pages < PoolSizes::LAPTOP.pages { FEW_HIDERS } else { HIDERS };
        let bytes = room as u64 * size_of::<PlacedRow>() as u64;
        let hiders = buffer(gpu, "hiders", bytes, STORAGE)?;
        let usage = STORAGE | INDIRECT | crate::pools::COPY_DST;
        let args = buffer(gpu, "hiders' draw", DRAW_BYTES as u64, usage | COPY_SRC)?;
        let usage = COPY_SRC | crate::pools::COPY_DST;
        let fresh = buffer(gpu, "fresh hiders' draw", DRAW_BYTES as u64, usage)?;
        pools.write(&fresh, 0, &[POINTS, 0, 0, 0]);

        let (device, in_two) = (gpu.device.clone(), gpu.in_two);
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

        let compute = |name: &str, code: fn() -> String, layout: &GpuBindGroupLayout, sizes: Option<&[f64]>| {
            let step = obj(&[]);
            if let Some(&[least, most]) = sizes {
                let sizes = obj(&[("LEAST", least.into()), ("MOST", most.into())]);
                set(&step, "constants", &sizes);
            }
            let (layout, device) = (layout_of(layout), device.clone());
            Order::new(name, move || -> (Promise, _) {
                let m = world_module(&device, in_two, code().into());
                set(&step, "module", &m);
                let d = obj(&[("layout", layout.into()), ("compute", step.into())]);
                let p = device.create_compute_pipeline_async(d.unchecked_ref());
                (p.unchecked_into(), m)
            })
        };
        let (layout, card) = (layout_of(&draw_layout), device.clone());
        let draw = move || {
            let device = card;
            let m = world_module(&device, in_two, wgsl::cover_draw().into());
            let d = obj(&[
                ("layout", layout.into()),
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
        let mut orders = vec![
            compute("large hiders", wgsl::cover, &pick_layout, Some(&SIZES[1..])),
            compute("small hiders", wgsl::cover, &pick_layout, Some(&SIZES[..2])),
            compute("depth in steps", || wgsl::PYRAMID.into(), &pyramid_layout, None),
            Order::new("hiders' depth", draw),
        ];
        if gpu.setup.two_passes() {
            orders.push(compute("whole depth in steps", wgsl::whole_pyramid, &pyramid_layout, None));
        }
        let orders = orders.into_iter().map(|o| (When::Rest, o)).collect();
        let done = making.make(orders, before, all).await?;
        // Timed together with the cut, which ends the time.
        let first_pass = obj(&[]);
        timers.time(&first_pass, Pass::Cull, true, false);
        let mut done = done.into_iter();
        let mut next = || done.next().expect_throw("four pipelines");
        let [large, small, pyramid, draw] = [next(), next(), next(), next()];
        Ok(Cover {
            pick: ([large, small], pick_group),
            draw: (draw, draw_group),
            pyramid: (pyramid, pyramid_layout),
            whole: done.next(),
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
        let more = obj(&[
            ("view", view(&depth)?),
            ("depthLoadOp", "load".into()),
            ("depthStoreOp", "store".into()),
        ]);
        Ok(Screen {
            depth,
            grid,
            depth_pass: obj(&[
                ("colorAttachments", Array::new().into()),
                ("depthStencilAttachment", attachment.into()),
            ]),
            more_pass: obj(&[
                ("colorAttachments", Array::new().into()),
                ("depthStencilAttachment", more.into()),
            ]),
            pyramid,
            groups,
            seen,
        })
    }

    /// With `Setup::passes`. `depth`: the world's own, with all its samples.
    pub(crate) fn grid(&self, gpu: &Gpu, asked: &GpuBindGroupLayout, depth: Option<&GpuTexture>, size: [u32; 2]) -> Result<Option<Grid>, String> {
        let (Some(pyramid), Some(depth)) = (&self.whole, depth) else { return Ok(None) };
        let groups = size.map(|n| n.div_ceil(64));
        let [width, height] = groups.map(|n| JsValue::from(n * 8));
        let d = obj(&[
            ("label", "hidden beyond the first pass".into()),
            ("size", Array::of2(&width, &height).into()),
            ("format", "r32float".into()),
            ("usage", (STORAGE_BINDING | TEXTURE_BINDING).into()),
            ("mipLevelCount", LEVELS.into()),
        ]);
        let texture = gpu.device.create_texture(d.unchecked_ref()).map_err(|e| message(&e))?;
        let mut parts = vec![(0, depth.create_view().map_err(|e| message(&e))?.into())];
        for level in 0..LEVELS {
            let d = obj(&[("baseMipLevel", level.into()), ("mipLevelCount", 1.into())]);
            let v = texture.create_view_with_descriptor(d.unchecked_ref());
            parts.push((level + 1, v.map_err(|e| message(&e))?.into()));
        }
        let all = texture.create_view().map_err(|e| message(&e))?;
        Ok(Some(Grid {
            pyramid: pyramid.clone(),
            parts: bind(gpu, &self.pyramid.1, parts),
            groups,
            seen: bind(gpu, asked, vec![(0, all.into())]),
            texture,
        }))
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
            DRAW_BYTES,
        );
        let pass = encoder.begin_compute_pass_with_descriptor(self.first_pass.unchecked_ref());
        pass.set_bind_group(0, Some(&self.pick.1));
        for size in self.pick.0.iter().filter_map(Later::get) {
            pass.set_pipeline(size);
            pass.dispatch_workgroups(pages.div_ceil(64));
        }
        pass.end();
        if let (Ok(pass), Some(draw)) = (encoder.begin_render_pass(screen.depth_pass.unchecked_ref()), self.draw.0.get()) {
            pass.set_pipeline(draw);
            pass.set_bind_group(0, Some(&self.draw.1));
            let half = size.map(|n| n.div_ceil(2) as f32);
            pass.set_viewport(0.0, 0.0, half[0], half[1], 0.0, 1.0);
            pass.draw_indirect_with_u32(&self.args, 0);
            pass.end();
        }
        self.pyramid(encoder, screen);
    }

    /// Whoever draws without it draws what is hidden too.
    pub(crate) fn is_there(&self) -> bool {
        self.pick.0.iter().chain([&self.draw.0, &self.pyramid.0]).all(Later::is_there)
    }

    /// From the depth picture as it is now.
    pub(crate) fn pyramid(&self, encoder: &GpuCommandEncoder, screen: &Screen) {
        let Some(pyramid) = self.pyramid.0.get() else { return };
        let pass = encoder.begin_compute_pass();
        pass.set_pipeline(pyramid);
        pass.set_bind_group(0, Some(&screen.pyramid));
        pass.dispatch_workgroups_with_workgroup_count_y(screen.groups[0], screen.groups[1]);
        pass.end();
    }

    pub(crate) fn destroy(&self) {
        for b in [&self.hiders, &self.args, &self.fresh] {
            b.destroy();
        }
    }
}

impl Grid {
    pub(crate) fn is_there(&self) -> bool {
        self.pyramid.is_there()
    }

    pub(crate) fn make(&self, encoder: &GpuCommandEncoder) {
        let Some(pyramid) = self.pyramid.get() else { return };
        let pass = encoder.begin_compute_pass();
        pass.set_pipeline(pyramid);
        pass.set_bind_group(0, Some(&self.parts));
        pass.dispatch_workgroups_with_workgroup_count_y(self.groups[0], self.groups[1]);
        pass.end();
    }

    pub(crate) fn destroy(&self) {
        self.texture.destroy();
    }
}

impl Screen {
    pub(crate) fn destroy(&self) {
        self.depth.destroy();
        self.grid.destroy();
    }
}
