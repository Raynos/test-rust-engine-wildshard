//! Stands in for the browser, so that the engine runs as a program of its own.
//!
//! `gpu` and `client` talk to a browser through `js-sys`, `web-sys` and `wasm-bindgen`. This crate has
//! the part of them that those two use, under the same names, over wgpu, threads and files. So the same
//! source makes both: the browser's version never sees this crate, and nothing is written twice. Their
//! feature `native` puts it in the place of the three.
//!
//! - [`value`]: objects, lists, functions.
//! - [`bytes`]: buffers, memory that threads share, lists of numbers.
//! - [`promise`]: promises and the futures that wait for them.
//! - [`thread`]: workers and their messages, timers, the next picture.
//! - [`aside`](mod@aside): work that nobody should have to wait for, on threads of its own.
//! - [`files`]: `fetch` from a folder, and the browser's store as another folder.
//! - [`card`]: WebGPU and the canvas.
//! - [`brush`]: menus and lines of text over the picture.
//! - [`paper`]: writing on a canvas that nobody sees.
//!
//! Whoever starts the program says where its files are ([`use_folders`]), and gives a worker a
//! [`Canvas`]. Something that isn't here yet doesn't compile, so nothing is missing in silence.

mod aside;
mod brush;
mod bytes;
mod card;
mod files;
mod paper;
mod promise;
mod thread;
mod value;

pub use aside::{aside, give, take};
pub use brush::{Corner, Drawing, Glass, Image, Part};
pub use bytes::{
    ArrayBuffer, Atomics, Float32Array, Float64Array, Int32Array, SharedArrayBuffer, Uint8Array,
    Uint32Array,
};
pub use card::*;
pub use files::*;
pub use paper::{Clamped, ImageData, OffscreenCanvasRenderingContext2d, TextMetrics};
pub use promise::{JsFuture, Promise, future_to_promise, spawn_local};
pub use thread::{
    DedicatedWorkerGlobalScope, Event, Letterbox, Main, MessageChannel, MessageEvent, MessagePort,
    Parcel, Worker, WorkerLocation, WorkerOptions, global, hurry, live, now_ms, pump, ring_with,
    spawn, unix_ms, use_script,
};
pub use value::{
    Array, Closure, FromJs, Function, IntoCall, JsCast, JsString, JsValue, Object, Reflect,
    UnwrapThrowExt, throw_val,
};

/// For a window of its own kind.
pub use wgpu::{Surface, SurfaceTargetUnsafe};

/// What `use wasm_bindgen::prelude::*` brings.
pub mod prelude {
    pub use crate::{Closure, JsCast, JsValue, UnwrapThrowExt};
}

/// What `gpu::js` takes from the browser by hand.
pub mod hand {
    pub use crate::card::Load;
    pub use crate::card::queue::{Answer, FrameQueue};
    use crate::{Function, JsValue};

    pub use crate::thread::now_ms;
    thread_local! {
        /// When the clock read 0, in milliseconds since 1970.
        pub static CLOCK_START: f64 = crate::thread::clock_start();
    }
    /// From a worker to whoever started it.
    pub fn post(message: &JsValue) {
        crate::thread::post_to_starter(message);
    }
    /// `setTimeout`.
    pub fn call_after(f: &Function, ms: i32) {
        crate::thread::call_after(f, ms);
    }
}

pub mod console {
    use std::sync::{Mutex, PoisonError};

    use crate::JsValue;

    /// More than this nobody reads, and whoever doesn't ask for them needn't keep them.
    const MOST: usize = 256;
    static SAID: Mutex<Vec<String>> = Mutex::new(Vec::new());

    fn say(sort: &str, v: &JsValue) -> String {
        let text = v.as_string().unwrap_or_else(|| format!("{v:?}"));
        eprintln!("{sort}: {text}");
        text
    }
    pub fn error_1(v: &JsValue) {
        keep(say("error", v));
    }
    pub fn warn_1(v: &JsValue) {
        keep(say("warning", v));
    }
    fn keep(text: String) {
        let mut all = SAID.lock().unwrap_or_else(PoisonError::into_inner);
        if all.len() < MOST {
            all.push(text);
        }
    }
    /// The errors and warnings of all threads since this was last asked. In a page the player could open the console
    /// and read them.
    pub fn take_said() -> Vec<String> {
        std::mem::take(&mut *SAID.lock().unwrap_or_else(PoisonError::into_inner))
    }
    pub fn info_1(v: &JsValue) {
        let _ = say("info", v);
    }
    pub fn log_1(v: &JsValue) {
        let _ = say("info", v);
    }
    pub fn debug_1(v: &JsValue) {
        let _ = say("debug", v);
    }
}

pub struct Date;
impl Date {
    /// Milliseconds since 1970.
    pub fn now() -> f64 {
        thread::unix_ms()
    }
}

#[allow(non_snake_case)]
pub mod Math {
    /// From 0 to 1, without 1. For seeds of tests, not for secrets.
    pub fn random() -> f64 {
        use std::hash::{BuildHasher, RandomState};
        let n = RandomState::new().hash_one(0u8) >> 11;
        n as f64 / (1u64 << 53) as f64
    }
}

/// The memory of a card that has its own, as in the larger Intel MacBooks. They have a weak one beside it, which uses the
/// machine's.
#[cfg(target_os = "macos")]
fn card_gb() -> Option<f64> {
    use objc2_metal::{MTLCopyAllDevices, MTLDevice};
    let all = MTLCopyAllDevices();
    let own = all.iter().filter(|d| !d.hasUnifiedMemory());
    let bytes = own.map(|d| d.recommendedMaxWorkingSetSize()).max()?;
    // A card of 8 GB says a little less.
    Some((bytes as f64 / f64::from(1 << 30)).round())
}
#[cfg(not(target_os = "macos"))]
fn card_gb() -> Option<f64> {
    None
}

/// What the pictures have room in: the card's own memory, or else the machine's. A browser says no more than 32.
fn memory_gb() -> f64 {
    if let Some(gb) = card_gb() {
        return gb;
    }
    let asked = std::process::Command::new("/usr/sbin/sysctl")
        .args(["-n", "hw.memsize"])
        .output();
    let said = asked.ok().and_then(|o| String::from_utf8(o.stdout).ok());
    let bytes: Option<f64> = said.and_then(|s| s.trim().parse().ok());
    bytes.map_or(8.0, |b| b / f64::from(1 << 30))
}
fn cores() -> usize {
    std::thread::available_parallelism().map_or(4, usize::from)
}
