//! WebGPU for Engine 2, through web-sys only.
//!
//! - [`scheduler`]: which zone shader group compiles next, and which ones are kept.
//! - [`wgsl`]: the shader code round a zone's own functions.
//! - [`layouts`]: what each pipeline gets to read and write, and a test that it is all its shader reads.
//! - [`rows`]: the fixed-size records and pools the shaders read.
//! - [`late`]: a part of the pool that comes only when somebody needs it.
//! - [`reports`]: which pictures the card has finished, and what to do when it says nothing.
//!
//! Those six have no browser in them and are tested natively. The rest talks to the browser: the
//! device, the pools, the pipeline manager, the timers and the renderer. It exists in WebAssembly, and
//! with the feature `native`, where the crate `stand` takes the browser's place for a program of its own.

// `stand` has one sort of number and of future where the browser has several.
#![cfg_attr(feature = "native", allow(clippy::useless_conversion))]

#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
extern crate stand as js_sys;
#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
extern crate stand as wasm_bindgen;
#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
extern crate stand as wasm_bindgen_futures;
#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
extern crate stand as web_sys;

pub mod crowd;
pub mod beams;
pub mod bodies;
pub mod eye;
pub mod hero;
pub mod late;
pub mod layouts;
pub mod names;
pub mod parts;
pub mod reports;
pub mod rows;
pub mod scheduler;
pub mod shafts;
pub mod sun;
pub mod wgsl;

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod beams_picture;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod cover;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub mod device;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod eye_meter;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod floors;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod contact;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub mod gently;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod heaven;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod heaves;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub mod js;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod lens;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod machine;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub mod pipelines;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub mod pools;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub mod renderer;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod shafts_picture;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod sun_picture;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub mod timers;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod trunks;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) mod shown;
