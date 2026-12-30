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
use crate::layouts::{Layout, Painter};
use crate::pools::{COPY_SRC, Grounded, INDIRECT, Pools, STORAGE, bind, buffer, in_order, layout};
use crate::timers::{Pass, Timers};
use crate::wgsl;

/// Points of a cluster with all its 96 triangles.
const POINTS: u32 = 288;
const LEVELS: u32 = 4;
/// To each pixel of the small depth picture, which is a quarter of the screen's. pyramid.wgsl counts on 4.
pub(crate) const SAMPLES: u32 = 4;
/// Radius as a share of half the screen's height: hardly worth it, large, and no limit.
const SIZES: [f64; 3] = [0.02, 0.08, 1e9];
/// The smallest for `Trials::lean`: a hill 3 km away is made of such, and hides all the land behind it.
const LEAST_LEAN: f64 = 0.008;
const DRAW_BYTES: u32 = 16;

// GPUTextureUsage values, from the WebGPU specification.
const TEXTURE_BINDING: u32 = 0x4;
const STORAGE_BINDING: u32 = 0x8;
const RENDER_ATTACHMENT: u32 = 0x10;
const TRANSIENT_ATTACHMENT: u32 = 0x20;

/// Whether the hiders draw their depth into the picture that the world's light goes into right after: a red of sixteen bits for each pixel
/// of the screen. That saves a depth picture as large as half of it, 31 MB at 3456 x 2234. The depth that they are tested by never
/// leaves the card's own small memory, so a card without such is left as it was. With two passes the world's depth is there anyway.
pub(crate) fn into_light(gpu: &Gpu, lean: bool) -> bool {
    lean && gpu.setup.transient && !gpu.setup.two_passes() && gpu.light_format == "rgba16float"
}

/// Where such a colour goes. `nearest`: without a depth to be tested by, the nearest stays.
pub(crate) fn hides_to(nearest: bool) -> Object {
    let target = obj(&[("format", "rgba16float".into()), ("writeMask", 1.into())]);
    if nearest {
        let most = obj(&[("operation", "max".into()), ("srcFactor", "one".into()), ("dstFactor", "one".into())]);
        set(&target, "blend", &obj(&[("color", (&most).into()), ("alpha", (&most).into())]));
    }
    target
}

pub(crate) struct Cover {
    /// For the large hiders, then for the rest.
    pick: ([Later; 2], Grounded),
    draw: (Later, Grounded),
    pyramid: (Later, GpuBindGroupLayout),
    /// The same from the depth of the world's first pass: `Setup::passes`.
    whole: Option<Later>,
    hiders: GpuBuffer,
    /// How many hiders there are is its second word.
    pub(crate) args: GpuBuffer,
    fresh: GpuBuffer,
    first_pass: Object,
    /// Squares of four pixels of the screen, not eight: `wgsl::pyramid_fine`.
    is_fine: bool,
    into_light: bool,
}

/// What depends on the size of the screen.
pub(crate) struct Screen {
    depth: GpuTexture,
    grid: GpuTexture,
    into_light: bool,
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

/// The frame, the pages and these buffers, for a painter that has only this group.
pub(crate) fn world_group(gpu: &Gpu, pools: &Pools, what: &Layout, parts: &[&GpuBuffer]) -> (GpuBindGroupLayout, Grounded) {
    let first = [&pools.frame, &pools.ground.mark];
    let all: Vec<_> = first.into_iter().chain(parts.iter().copied()).chain(&pools.pages_on).collect();
    let layout = layout(gpu, what);
    let group = pools.ground.bind(&layout, in_order(what, &all));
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
        let hiders = pools.sizes.room("hiders").make(gpu, STORAGE)?;
        let usage = STORAGE | INDIRECT | crate::pools::COPY_DST;
        let args = buffer(gpu, "hiders' draw", DRAW_BYTES as u64, usage | COPY_SRC)?;
        let usage = COPY_SRC | crate::pools::COPY_DST;
        let fresh = buffer(gpu, "fresh hiders' draw", DRAW_BYTES as u64, usage)?;
        pools.write(&fresh, 0, &[POINTS, 0, 0, 0]);

        let (device, texts) = (gpu.device.clone(), gpu.texts());
        let layout_of = |l: &GpuBindGroupLayout| {
            let d = obj(&[("bindGroupLayouts", list(&[l]))]);
            device.create_pipeline_layout(d.unchecked_ref())
        };
        let on = pools.in_two();
        let parts = [&pools.entries, &pools.tables, &hiders, &args];
        let (pick_layout, pick_group) = world_group(gpu, pools, &Painter::Cover.group("", on, 0), &parts);
        let parts = [&hiders, &pools.instances];
        let (draw_layout, draw_group) = world_group(gpu, pools, &Painter::CoverDraw.group("", on, 0), &parts);
        let lean = pools.sizes.trials.lean;
        let into_light = into_light(gpu, lean);
        let pyramid_layout = layout(gpu, &if into_light { Painter::LightPyramid } else { Painter::Pyramid }.group("", on, 0));

        let compute = |name: &str, code: fn() -> String, layout: &GpuBindGroupLayout, sizes: Option<&[f64]>| {
            let step = obj(&[]);
            if let Some(&[least, most]) = sizes {
                let sizes = obj(&[("LEAST", least.into()), ("MOST", most.into())]);
                set(&step, "constants", &sizes);
            }
            let (layout, device) = (layout_of(layout), device.clone());
            Order::new(name, move || -> (Promise, _) {
                let m = world_module(&device, texts, code().into());
                set(&step, "module", &m);
                let d = obj(&[("layout", layout.into()), ("compute", step.into())]);
                let p = device.create_compute_pipeline_async(d.unchecked_ref());
                (p.unchecked_into(), m)
            })
        };
        let (layout, card) = (layout_of(&draw_layout), device.clone());
        let draw = move || {
            let device = card;
            let code = wgsl::cover_draw() + if into_light { wgsl::HIDES } else { "" };
            let m = world_module(&device, texts, code.into());
            let d = obj(&[
                ("layout", layout.into()),
                ("vertex", obj(&[("module", (&m).into())]).into()),
                ("primitive", obj(&[("cullMode", "back".into())]).into()),
                ("multisample", obj(&[("count", if into_light { 1 } else { SAMPLES }.into())]).into()),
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
            if into_light {
                let targets = list(&[&hides_to(false)]);
                set(&d, "fragment", &obj(&[("module", (&m).into()), ("entryPoint", "fs_hides".into()), ("targets", targets)]));
            }
            let p = device.create_render_pipeline_async(d.unchecked_ref());
            (p.unchecked_into(), m)
        };
        let small = [if lean { LEAST_LEAN } else { SIZES[0] }, SIZES[1]];
        let steps = match (into_light, lean) {
            (true, _) => wgsl::pyramid_of_light,
            (_, true) => wgsl::pyramid_fine,
            _ => || wgsl::PYRAMID.into(),
        };
        let mut orders = vec![
            compute("large hiders", wgsl::cover, &pick_layout, Some(&SIZES[1..])),
            compute("small hiders", wgsl::cover, &pick_layout, Some(&small)),
            compute("depth in steps", steps, &pyramid_layout, None),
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
            is_fine: lean,
            into_light,
        })
    }

    pub(crate) fn screen(
        &self,
        gpu: &Gpu,
        asked: &GpuBindGroupLayout,
        light: &GpuTexture,
    ) -> Result<Screen, String> {
        let [width, height] = [light.width(), light.height()];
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
        let depth = match self.into_light {
            true => texture("hiders' own depth", "depth32float", [width, height], RENDER_ATTACHMENT | TRANSIENT_ATTACHMENT, [1, 1])?,
            false => texture("hiders' depth", "depth32float", half, RENDER_ATTACHMENT | TEXTURE_BINDING, [1, SAMPLES])?,
        };
        // Whole squares at every level: 32 pixels of the depth picture, or 16 where the squares are half as wide.
        let groups = half.map(|n| n.div_ceil(if self.is_fine { 16 } else { 32 }));
        let usage = STORAGE_BINDING | TEXTURE_BINDING;
        let size = groups.map(|n| n * 8);
        let grid = texture("hidden beyond", "r32float", size, usage, [LEVELS, 1])?;
        let view = |t: &GpuTexture| -> Result<JsValue, String> {
            Ok(t.create_view().map_err(|e| message(&e))?.into())
        };
        let mut parts = vec![(0, view(if self.into_light { light } else { &depth })?)];
        for level in 0..LEVELS {
            let d = obj(&[("baseMipLevel", level.into()), ("mipLevelCount", 1.into())]);
            let v = grid.create_view_with_descriptor(d.unchecked_ref());
            parts.push((level + 1, v.map_err(|e| message(&e))?.into()));
        }
        let pyramid = bind(gpu, &self.pyramid.1, &parts);
        let seen = bind(gpu, asked, &[(0, view(&grid)?)]);
        let attachment = obj(&[
            ("view", view(&depth)?),
            ("depthLoadOp", "clear".into()),
            ("depthStoreOp", if self.into_light { "discard" } else { "store" }.into()),
            ("depthClearValue", 0.into()),
        ]);
        let more = obj(&[
            ("view", view(&depth)?),
            ("depthLoadOp", "load".into()),
            ("depthStoreOp", "store".into()),
        ]);
        let color = |load: &str| -> Result<JsValue, String> {
            Ok(match self.into_light {
                true => list(&[&obj(&[("view", view(light)?), ("loadOp", load.into()), ("storeOp", "store".into())])]),
                false => Array::new().into(),
            })
        };
        let depth_pass = obj(&[("colorAttachments", color("clear")?), ("depthStencilAttachment", attachment.into())]);
        let more_pass = obj(&[("colorAttachments", color("load")?)]);
        if !self.into_light {
            set(&more_pass, "depthStencilAttachment", &more);
        }
        Ok(Screen {
            depth,
            grid,
            into_light: self.into_light,
            depth_pass,
            more_pass,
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
            parts: bind(gpu, &self.pyramid.1, &parts),
            groups,
            seen: bind(gpu, asked, &[(0, all.into())]),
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
        pass.set_bind_group(0, Some(&*self.pick.1.now()));
        for size in self.pick.0.iter().filter_map(Later::get) {
            pass.set_pipeline(size);
            pass.dispatch_workgroups(pages.div_ceil(64));
        }
        pass.end();
        if let (Ok(pass), Some(draw)) = (encoder.begin_render_pass(screen.depth_pass.unchecked_ref()), self.draw.0.get()) {
            pass.set_pipeline(draw);
            pass.set_bind_group(0, Some(&*self.draw.1.now()));
            let [wide, high] = screen.across(size);
            pass.set_viewport(0.0, 0.0, wide, high, 0.0, 1.0);
            pass.draw_indirect_with_u32(&self.args, 0);
            pass.end();
        }
        self.pyramid(encoder, screen);
    }

    /// Draws on top of the hiders, whatever `draws` does, and then finds out anew what all of it hides.
    pub(crate) fn add(&self, encoder: &GpuCommandEncoder, screen: &Screen, size: [u32; 2], draws: impl FnOnce(&web_sys::GpuRenderPassEncoder)) {
        if let Ok(pass) = encoder.begin_render_pass(screen.more_pass.unchecked_ref()) {
            let [wide, high] = screen.across(size);
            pass.set_viewport(0.0, 0.0, wide, high, 0.0, 1.0);
            draws(&pass);
            pass.end();
        }
        self.pyramid(encoder, screen);
    }

    /// Whoever draws without it draws what is hidden too.
    pub(crate) fn is_there(&self) -> bool {
        self.pick.0.iter().chain([&self.draw.0, &self.pyramid.0]).all(Later::is_there)
    }

    /// Whether the step is there that reads the depth of the world's first pass.
    pub(crate) fn sees_whole(&self) -> bool {
        self.whole.as_ref().is_some_and(Later::is_there)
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
    /// Pixels that hiders are drawn over, in a picture of this size.
    pub(crate) fn across(&self, size: [u32; 2]) -> [f32; 2] {
        size.map(|n| if self.into_light { n } else { n.div_ceil(2) } as f32)
    }

    /// What says after the world is drawn how far off things are: see `into_light`.
    pub(crate) fn tells(&self) -> &GpuTexture {
        if self.into_light { &self.grid } else { &self.depth }
    }

    pub(crate) fn destroy(&self) {
        self.depth.destroy();
        self.grid.destroy();
    }
}
