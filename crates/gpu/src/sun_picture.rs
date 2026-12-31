//! The shadow picture on the card: see `sun.rs`. A layer for each strip.

use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

use glam::Vec3;
use js_sys::{Function, JsString, Object};
use wasm_bindgen::prelude::*;
use web_sys::{GpuBuffer, GpuPipelineLayout, GpuRenderPipeline, GpuTexture};

use crate::device::Gpu;
use crate::js::{Answer, callback, list, message, obj, with_halves};
use crate::pools::buffer;
use crate::rows::{FrameRow, View};
use crate::sun::{self, STRIPS, Strips};
use crate::wgsl::{self, Alpha};

const FORMAT: &str = "depth16unorm";

type Inbox = Rc<RefCell<Option<Option<GpuRenderPipeline>>>>;

/// What only draws depth: solid things, whatever they look like, and one for each group that cuts out holes.
pub(crate) struct Shapes {
    made: HashMap<u64, Option<GpuRenderPipeline>>,
    busy: Option<u64>,
    inbox: Inbox,
    good: Function,
    bad: Function,
    /// One more is there since the last picture.
    fresh: bool,
    /// For the small depth picture of what hides other things, seen by the eye and not by the sun.
    screen: bool,
    /// And for the same drawn into the light: `cover::into_light`.
    into_light: bool,
}

/// Their names in `Shapes`; groups have their hashes.
pub(crate) const SOLID: u64 = 0;
pub(crate) const HOLES: u64 = 1;

pub(crate) struct SunPicture {
    texture: GpuTexture,
    /// Pixels each way.
    pub edge: u32,
    /// All its strips, to read.
    pub view: JsValue,
    /// One of them, to draw.
    pub pass: Object,
    depth: Object,
    layers: Vec<JsValue>,
    /// The frame's record for the sun, and the one for the eye that comes back after it.
    pub rows: [GpuBuffer; 2],
    pub shapes: Shapes,
    strips: Option<Strips>,
    /// How often `Shapes::fresh` was true. What is drawn may then lack something, as when a page is loaded.
    more: u64,
    /// How far to the side of the camera it is read, in metres.
    reach: Option<f32>,
}

impl SunPicture {
    pub fn new(gpu: &Gpu, edge: u32) -> Result<SunPicture, String> {
        let texture = depth_texture(gpu, sun::size(edge), STRIPS as u32)?;
        let view = all_strips(&texture)?;
        let layers = (0..STRIPS).map(|i| strips(&texture, "2d", i as u32)).collect::<Result<Vec<_>, _>>()?;
        let depth = obj(&[
            ("view", layers[0].clone()),
            ("depthLoadOp", "clear".into()),
            ("depthStoreOp", "store".into()),
            ("depthClearValue", 0.into()),
        ]);
        let pass = obj(&[
            ("colorAttachments", list(&[])),
            ("depthStencilAttachment", (&depth).into()),
        ]);
        let row = || buffer(gpu, "frame of the sun", size_of::<FrameRow>() as u64, 0x4 | 0x8); // COPY_SRC | COPY_DST
        Ok(SunPicture {
            texture,
            edge,
            view,
            pass,
            depth,
            layers,
            rows: [row()?, row()?],
            shapes: Shapes::new(false),
            strips: None,
            more: 0,
            reach: None,
        })
    }

    pub fn destroy(&self) {
        self.texture.destroy();
        self.rows.iter().for_each(GpuBuffer::destroy);
    }

    /// Is a strip due? Then this is its record, made from the eye's. `always`: one in every picture, to find out what
    /// it costs.
    pub fn due(&mut self, view: &View, to_sun: Vec3, eye: &FrameRow, frame: u64, changes: u64, always: bool) -> Option<FrameRow> {
        self.shapes.get(SOLID)?;
        let strips = match &mut self.strips {
            Some(s) if s.to_sun == to_sun => s,
            other => {
                self.reach = None;
                other.insert(Strips::new(to_sun, self.edge))
            }
        };
        strips.follow(view);
        self.more += std::mem::take(&mut self.shapes.fresh) as u64;
        let reach = sun::reach(view.high, strips.pace(), self.reach);
        let due = (reach > 0.0).then(|| strips.due(view, reach, frame, changes + self.more, always)).flatten();
        // At first all of it comes at once, when it is there.
        let there = strips.there(view, reach);
        self.reach = (self.reach.is_some() || there == reach).then_some(there);
        let layer = due?;
        crate::js::set(&self.depth, "view", &self.layers[layer]);
        strips.row(layer, view, eye)
    }

    /// How far it is read, in metres. 0: not at all.
    pub fn reach(&self) -> f32 {
        self.reach.unwrap_or(0.0)
    }

    /// Whose sun it is drawn for, if it is read at all.
    pub fn reads(&self) -> Option<Vec3> {
        self.strips.as_ref().filter(|_| self.reach() > 0.0).map(|s| s.to_sun)
    }

    /// Tells the eye's record where they lie.
    pub fn lie(&self, view: &View, row: &mut FrameRow) {
        if let Some(s) = &self.strips {
            s.lie(view, row);
        }
    }
}

impl Shapes {
    /// `into_light`: see `cover::into_light`.
    pub fn of_the_screen(into_light: bool) -> Shapes {
        Shapes { into_light, ..Shapes::new(true) }
    }

    fn new(screen: bool) -> Shapes {
        let inbox = Inbox::default();
        let (good, bad) = (inbox.clone(), inbox.clone());
        Shapes {
            made: HashMap::new(),
            busy: None,
            inbox,
            good: callback(move |p| *good.borrow_mut() = Some(Some(p.unchecked_into()))),
            bad: callback(move |_| *bad.borrow_mut() = Some(None)),
            fresh: false,
            screen,
            into_light: false,
        }
    }

    pub fn get(&self, name: u64) -> Option<&GpuRenderPipeline> {
        self.made.get(&name)?.as_ref()
    }

    /// Takes in what is finished.
    pub fn look(&mut self) {
        let Some(done) = self.inbox.borrow_mut().take() else { return };
        if let Some(name) = self.busy.take() {
            self.fresh |= done.is_some();
            self.made.insert(name, done);
        }
    }

    /// Makes one, if none is being made and this one isn't there. One that failed is not tried again.
    pub fn want(&mut self, gpu: &Gpu, layout: &GpuPipelineLayout, name: u64, code: impl FnOnce() -> JsString) {
        if self.busy.is_some() || self.made.contains_key(&name) {
            return;
        }
        let mut texts = gpu.texts();
        texts.thin = 0;
        let code = if self.into_light { code().concat(&wgsl::HIDES.into()) } else { code() };
        // What holds nothing but depth has one stage.
        let has_holes = name != SOLID && !self.screen;
        let pixels = if self.into_light { "fs_hides" } else if has_holes { "fs_sun" } else { "vs" };
        let [corners, module] = crate::device::world_stages(&gpu.device, texts, with_halves(gpu.has_f16, code).into(), ["vs", pixels]);
        let vertex = obj(&[("module", (&corners).into()), ("entryPoint", "vs".into())]);
        let shape = obj(&[("topology", "triangle-list".into()), ("cullMode", if self.screen { "back" } else { "none" }.into())]);
        let depth = obj(&[
            ("format", FORMAT.into()),
            ("depthWriteEnabled", true.into()),
            ("depthCompare", "greater".into()),
            // A little away from the sun, more where it only grazes: or a surface would lie in its own shadow.
            ("depthBias", (-2).into()),
            ("depthBiasSlopeScale", (-1.5).into()),
        ]);
        let d = obj(&[
            ("layout", layout.into()),
            ("vertex", vertex.into()),
            ("primitive", shape.into()),
        ]);
        if self.into_light {
            // The depth of the first round is gone, and of the light the nearest stays.
            let targets = list(&[&crate::cover::hides_to(true)]);
            crate::js::set(&d, "fragment", &obj(&[("module", (&module).into()), ("entryPoint", "fs_hides".into()), ("targets", targets)]));
        } else {
            crate::js::set(&d, "depthStencil", &depth);
        }
        if self.screen && !self.into_light {
            crate::js::set(&d, "depthStencil", &crate::pipelines::depth_state(true, "greater"));
            crate::js::set(&d, "multisample", &obj(&[("count", crate::cover::SAMPLES.into())]));
        }
        if has_holes {
            let holes = obj(&[
                ("module", (&module).into()),
                ("entryPoint", "fs_sun".into()),
                ("targets", list(&[])),
            ]);
            crate::js::set(&d, "fragment", &holes);
        }
        let answer: Answer = gpu.device.create_render_pipeline_async(d.unchecked_ref()).unchecked_into();
        answer.tell(&self.good, &self.bad);
        self.busy = Some(name);
    }
}

/// The code of `SOLID` and `HOLES`.
pub(crate) fn code(name: u64) -> JsString {
    let alpha = if name == SOLID { Alpha::Solid } else { Alpha::Mask };
    wgsl::group(&[], alpha).into()
}

/// Some layers of a picture to look at: all from the first one on, or one.
fn strips(texture: &GpuTexture, how: &str, from: u32) -> Result<JsValue, String> {
    let d = obj(&[("dimension", how.into()), ("baseArrayLayer", from.into())]);
    if how == "2d" {
        crate::js::set(&d, "arrayLayerCount", &1.into());
    }
    texture.create_view_with_descriptor(d.unchecked_ref()).map(Into::into).map_err(|e| message(&e))
}

pub(crate) fn all_strips(texture: &GpuTexture) -> Result<JsValue, String> {
    strips(texture, "2d-array", 0)
}

/// A picture of depth that shaders can read. With one pixel it stands for none.
pub(crate) fn depth_texture(gpu: &Gpu, [wide, high]: [u32; 2], layers: u32) -> Result<GpuTexture, String> {
    let d = obj(&[
        ("label", "sun's depth".into()),
        ("size", js_sys::Array::of3(&wide.into(), &high.into(), &layers.into()).into()),
        ("format", FORMAT.into()),
        ("usage", (0x10 | 0x4).into()), // RENDER_ATTACHMENT | TEXTURE_BINDING
    ]);
    gpu.device.create_texture(d.unchecked_ref()).map_err(|e| message(&e))
}
