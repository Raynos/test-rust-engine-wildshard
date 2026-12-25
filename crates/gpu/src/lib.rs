//! WebGPU for Engine 2, through web-sys only.
//!
//! - [`scheduler`]: which zone shader group compiles next, and which ones are kept.
//! - [`wgsl`]: the shader code round a zone's own functions.
//! - [`rows`]: the fixed-size records and pools the shaders read.
//! - [`reports`]: which pictures the card has finished, and what to do when it says nothing.
//!
//! Those four have no browser in them and are tested natively. The rest only exists in
//! WebAssembly: the device, the pools, the pipeline manager, the timers and the renderer.

pub mod crowd;
pub mod hero;
pub mod names;
pub mod reports;
pub mod rows;
pub mod scheduler;
pub mod sun;
pub mod wgsl;

#[cfg(target_arch = "wasm32")]
pub(crate) mod cover;
#[cfg(target_arch = "wasm32")]
pub mod device;
#[cfg(target_arch = "wasm32")]
pub mod gently;
#[cfg(target_arch = "wasm32")]
pub(crate) mod heaves;
#[cfg(target_arch = "wasm32")]
pub mod js;
#[cfg(target_arch = "wasm32")]
pub(crate) mod machine;
#[cfg(target_arch = "wasm32")]
pub mod pipelines;
#[cfg(target_arch = "wasm32")]
pub mod pools;
#[cfg(target_arch = "wasm32")]
pub mod renderer;
#[cfg(target_arch = "wasm32")]
pub(crate) mod sun_picture;
#[cfg(target_arch = "wasm32")]
pub mod timers;
#[cfg(target_arch = "wasm32")]
pub(crate) mod open;
