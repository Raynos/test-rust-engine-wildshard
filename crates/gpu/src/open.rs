//! How much of the picture is open sky. Now and then a few pixels spread over it are drawn where the sky would be, and the
//! card says which of them showed. A small picture of the sky costs the same however little of it is seen, so in a
//! wood it doesn't pay: see `Renderer::small_sky_pays`.

use std::cell::Cell;
use std::rc::Rc;

use js_sys::{Function, Object};
use wasm_bindgen::{JsCast, JsValue};
use web_sys::{GpuBuffer, GpuCommandEncoder, GpuQuerySet, GpuRenderPassEncoder, GpuRenderPipeline};

use crate::device::Gpu;
use crate::js::{Answer, callback, message, obj, set};
use crate::pools::{COPY_DST, COPY_SRC, MAP_READ, QUERY_RESOLVE, buffer};

/// Pixels asked at once, and pictures from one time to the next.
const SPOTS: u32 = 64;
const EVERY: u64 = 12;
/// How much one answer counts beside those before.
const NEWEST: f32 = 0.35;

#[derive(Clone, Copy, PartialEq)]
enum State {
    Free,
    Asked,
    Mapped,
    Broken,
}

pub(crate) struct Open {
    queries: GpuQuerySet,
    resolved: GpuBuffer,
    back: GpuBuffer,
    state: Rc<Cell<State>>,
    on_mapped: Function,
    on_failed: Function,
    /// The spot that comes next.
    next: u32,
    asks: bool,
    /// 0 to 1, or nothing after a cut.
    share: Option<f32>,
}

impl Open {
    pub fn new(gpu: &Gpu) -> Result<Open, String> {
        let d = obj(&[("type", "occlusion".into()), ("count", SPOTS.into())]);
        let queries = gpu.device.create_query_set(d.unchecked_ref());
        let state = Rc::new(Cell::new(State::Free));
        let (ok, bad) = (state.clone(), state.clone());
        let bytes = SPOTS as u64 * 8;
        Ok(Open {
            queries: queries.map_err(|e| message(&e))?,
            resolved: buffer(gpu, "open sky", bytes, QUERY_RESOLVE | COPY_SRC)?,
            back: buffer(gpu, "open sky read", bytes, MAP_READ | COPY_DST)?,
            state,
            on_mapped: callback(move |_| ok.set(State::Mapped)),
            on_failed: callback(move |_| bad.set(State::Broken)),
            next: 0,
            asks: false,
            share: None,
        })
    }

    /// Reads an answer if one is there, and says whether this picture asks again.
    pub fn begin(&mut self, frame: u64, pass: &Object) {
        if self.state.get() == State::Mapped {
            if let Ok(all) = self.back.get_mapped_range() {
                let all = js_sys::Uint32Array::new(&all).to_vec();
                let seen = all.chunks(2).filter(|n| n[0] | n[1] != 0).count();
                let new = seen as f32 / SPOTS as f32;
                self.share = Some(self.share.map_or(new, |old| old + (new - old) * NEWEST));
            }
            self.back.unmap();
            self.state.set(State::Free);
        }
        let asks = frame.is_multiple_of(EVERY) && self.state.get() == State::Free;
        if asks != self.asks {
            let queries = if asks { self.queries.as_ref() } else { &JsValue::UNDEFINED };
            set(pass, "occlusionQuerySet", queries);
            self.asks = asks;
        }
    }

    /// After everything solid, before the sky.
    pub fn draw(&self, pass: &GpuRenderPassEncoder, pipeline: &GpuRenderPipeline) {
        if !self.asks {
            return;
        }
        pass.set_pipeline(pipeline);
        for i in 0..SPOTS {
            pass.begin_occlusion_query(i);
            pass.draw_with_instance_count_and_first_vertex_and_first_instance(3, 1, 0, self.next + i);
            pass.end_occlusion_query();
        }
    }

    pub fn record(&mut self, encoder: &GpuCommandEncoder) {
        if self.asks {
            encoder.resolve_query_set_with_u32(&self.queries, 0, SPOTS, &self.resolved, 0);
            let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(
                &self.resolved,
                0,
                &self.back,
                0,
                SPOTS * 8,
            );
            self.next = (self.next + SPOTS) % 4096;
        }
    }

    pub fn submitted(&self) {
        if self.asks {
            self.state.set(State::Asked);
            let mapped: Answer = self.back.map_async(1).unchecked_into();
            mapped.tell(&self.on_mapped, &self.on_failed);
        }
    }

    /// The main pass is a new one, which asks nothing yet.
    pub fn new_pass(&mut self) {
        self.asks = false;
    }

    /// As long as nobody knows, as if all of it were open.
    pub fn share(&self) -> f32 {
        self.share.unwrap_or(1.0)
    }
}
