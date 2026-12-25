//! The shadow picture on the card: see `sun.rs`.

use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

use glam::Vec3;
use js_sys::{Function, JsString, Object};
use wasm_bindgen::prelude::*;
use web_sys::{GpuBuffer, GpuPipelineLayout, GpuRenderPipeline, GpuTexture};

use crate::device::Gpu;
use crate::js::{Answer, callback, list, message, obj};
use crate::pools::buffer;
use crate::rows::{FrameRow, View};
use crate::sun::{self, Stands};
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
}

/// Their names in `Shapes`; groups have their hashes.
pub(crate) const SOLID: u64 = 0;
pub(crate) const HOLES: u64 = 1;

pub(crate) struct SunPicture {
    texture: GpuTexture,
    /// Pixels each way.
    pub edge: u32,
    pub view: JsValue,
    pub pass: Object,
    /// The frame's record for the sun, and the one for the eye that comes back after it.
    pub rows: [GpuBuffer; 2],
    pub shapes: Shapes,
    stands: Option<Stands>,
    /// How far to the side of the camera it is read, in metres.
    reach: Option<f32>,
}

impl SunPicture {
    pub fn new(gpu: &Gpu, edge: u32) -> Result<SunPicture, String> {
        let texture = depth_texture(gpu, edge)?;
        let view = JsValue::from(texture.create_view().map_err(|e| message(&e))?);
        let depth = obj(&[
            ("view", view.clone()),
            ("depthLoadOp", "clear".into()),
            ("depthStoreOp", "store".into()),
            ("depthClearValue", 0.into()),
        ]);
        let pass = obj(&[
            ("colorAttachments", list(&[])),
            ("depthStencilAttachment", depth.into()),
        ]);
        let row = || buffer(gpu, "frame of the sun", size_of::<FrameRow>() as u64, 0x4 | 0x8); // COPY_SRC | COPY_DST
        let inbox = Inbox::default();
        let (good, bad) = (inbox.clone(), inbox.clone());
        Ok(SunPicture {
            texture,
            edge,
            view,
            pass,
            rows: [row()?, row()?],
            shapes: Shapes {
                made: HashMap::new(),
                busy: None,
                inbox,
                good: callback(move |p| *good.borrow_mut() = Some(Some(p.unchecked_into()))),
                bad: callback(move |_| *bad.borrow_mut() = Some(None)),
                fresh: false,
            },
            stands: None,
            reach: None,
        })
    }

    pub fn destroy(&self) {
        self.texture.destroy();
        self.rows.iter().for_each(GpuBuffer::destroy);
    }

    /// Is a new one due? Then this is its record, made from the eye's. `always`: in every picture, to find out what
    /// it costs.
    pub fn due(&mut self, view: &View, to_sun: Vec3, eye: &FrameRow, frame: u64, changes: u64, always: bool) -> Option<FrameRow> {
        self.shapes.get(SOLID)?;
        let reach = sun::reach(view.high, self.reach);
        self.reach = Some(reach);
        if reach == 0.0 {
            return None;
        }
        let fresh = self.shapes.fresh;
        let stays = |s: Stands| s.stays(view, to_sun, reach, frame, fresh || s.changes != changes);
        if self.stands.is_some_and(stays) && !always {
            return None;
        }
        self.shapes.fresh = false;
        let s = Stands::new(view, to_sun, frame, changes);
        self.stands = Some(s);
        Some(s.row(view, eye))
    }

    /// How far it is read, in metres. 0: not at all.
    pub fn reach(&self) -> f32 {
        self.stands.and(self.reach).unwrap_or(0.0)
    }

    pub fn lies(&self, view: &View, to_sun: Vec3) -> [[f32; 4]; 4] {
        self.stands.map_or([[0.0; 4]; 4], |s| s.lies(view, to_sun))
    }
}

impl Shapes {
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
        let module = gpu.device.create_shader_module(obj(&[("code", code().into())]).unchecked_ref());
        let vertex = obj(&[("module", (&module).into()), ("entryPoint", "vs".into())]);
        let shape = obj(&[("topology", "triangle-list".into()), ("cullMode", "none".into())]);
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
            ("depthStencil", depth.into()),
        ]);
        if name != SOLID {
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

/// A picture of depth that shaders can read. With an edge of 1 it stands for none.
pub(crate) fn depth_texture(gpu: &Gpu, edge: u32) -> Result<GpuTexture, String> {
    let d = obj(&[
        ("label", "sun's depth".into()),
        ("size", js_sys::Array::of2(&edge.into(), &edge.into()).into()),
        ("format", FORMAT.into()),
        ("usage", (0x10 | 0x4).into()), // RENDER_ATTACHMENT | TEXTURE_BINDING
    ]);
    gpu.device.create_texture(d.unchecked_ref()).map_err(|e| message(&e))
}
