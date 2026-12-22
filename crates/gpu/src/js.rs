//! Small helpers for talking to the browser. Descriptors are built once, at the start,
//! and reused, so per-frame code makes no Rust allocations.

use js_sys::{Array, Object, Reflect};
use wasm_bindgen::prelude::*;

/// A plain JavaScript object: `obj(&[("size", 16.into())])`.
pub fn obj(fields: &[(&str, JsValue)]) -> Object {
    let o = Object::new();
    for (name, value) in fields {
        set(&o, name, value);
    }
    o
}

pub fn set(target: &JsValue, name: &str, value: &JsValue) {
    Reflect::set(target, &JsValue::from_str(name), value).expect_throw("plain object");
}

pub fn get(target: &JsValue, name: &str) -> JsValue {
    Reflect::get(target, &JsValue::from_str(name)).unwrap_or(JsValue::UNDEFINED)
}

pub fn list(items: &[&JsValue]) -> JsValue {
    let a = Array::new();
    for i in items {
        a.push(i);
    }
    a.into()
}

/// From the drawing worker to the page's loading screen: this much of the start is done.
pub fn step(name: &str, value: JsValue) {
    post(&obj(&[("step", name.into()), ("value", value)]));
}

/// The same for one of many pieces: number `n` of `of`, counted from 1. `ms` is how long we waited.
pub fn piece(what: &str, name: &str, n: usize, of: usize, bytes: f64, ms: f64) {
    let value = obj(&[
        ("what", what.into()),
        ("name", name.into()),
        ("n", (n as f64).into()),
        ("of", (of as f64).into()),
        ("bytes", bytes.into()),
        ("ms", ms.into()),
    ]);
    step("piece", value.into());
}

/// Any thrown value as text.
pub fn message(e: &JsValue) -> String {
    let m = get(e, "message");
    m.as_string()
        .or_else(|| e.as_string())
        .unwrap_or_else(|| format!("{e:?}"))
}

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = performance, js_name = now)]
    pub fn now_ms() -> f64;
    /// When this thread's clock read 0, in milliseconds since 1970.
    #[wasm_bindgen(thread_local_v2, js_namespace = performance, js_name = timeOrigin)]
    pub static CLOCK_START: f64;

    /// From a worker to whoever started it.
    #[wasm_bindgen(js_name = postMessage)]
    pub(crate) fn post(message: &JsValue);

    /// The same queue, taking a reused array instead of a new one each frame.
    pub type FrameQueue;
    #[wasm_bindgen(method, js_name = submit)]
    pub fn submit_array(this: &FrameQueue, buffers: &Array);
    #[wasm_bindgen(method, js_name = onSubmittedWorkDone)]
    pub fn work_done(this: &FrameQueue) -> js_sys::Promise;
    #[wasm_bindgen(method, js_name = writeBuffer)]
    pub fn write_part(
        this: &FrameQueue,
        to: &web_sys::GpuBuffer,
        at: f64,
        from: &js_sys::Uint8Array,
        first: u32,
        size: u32,
    );
    #[wasm_bindgen(method, catch, js_name = writeTexture)]
    pub fn write_texture(
        this: &FrameQueue,
        to: &Object,
        from: &js_sys::Uint8Array,
        layout: &Object,
        size: &Object,
    ) -> Result<(), JsValue>;
    #[wasm_bindgen(method, catch, js_name = copyExternalImageToTexture)]
    pub fn copy_picture(
        this: &FrameQueue,
        from: &Object,
        to: &Object,
        size: &Array,
    ) -> Result<(), JsValue>;
}
