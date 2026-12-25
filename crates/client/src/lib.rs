//! The page that flies through the world. One WebAssembly file plays three parts:
//!
//! - `page`: the page itself. Input, the overlay, and answers for scripts.
//! - `draw`: a worker that owns the canvas and draws every frame.
//! - `source`: a worker that supplies made-up shaders, for tests.
//! - `loader`: a worker that loads a zone. `world` takes it from there.
//!
//! `hero` shows somebody from behind on foot, for who asks for it.
//!
//! The modules above those have no browser in them and are tested natively.

pub mod board;
pub mod brief;
pub mod camera;
pub mod change;
pub mod closing;
pub mod crowd;
pub mod desk;
pub mod feet;
pub mod fit;
pub mod fits;
pub mod flight;
pub mod floats;
pub mod front;
pub mod grade;
pub mod held;
pub mod hiding;
pub mod layout;
pub mod links;
pub mod lists;
pub mod lives;
pub mod looks;
pub mod loss;
pub mod made_up;
pub mod maps;
pub mod names;
pub mod naps;
#[cfg(test)]
mod grows_test;
pub mod needs;
pub mod numbers;
pub mod openings;
pub mod order;
pub mod others;
pub mod packed;
pub mod params;
pub mod patches;
pub mod pause;
pub mod people;
pub mod pieces;
pub mod places;
pub mod plan;
pub mod plants;
pub mod pushed;
pub mod report;
pub mod rooms;
pub mod scene;
pub mod seat_rows;
pub mod shadergen;
pub mod share;
pub mod shelf;
pub mod shown;
pub mod skies;
pub mod steeds;
#[cfg(target_arch = "wasm32")]
pub mod stash;
pub mod steering;
pub mod steps;
#[cfg(target_arch = "wasm32")]
pub mod store;
pub mod tally;
pub mod texts;
pub mod under;
pub mod ups;
pub mod waiting;
pub mod who;
pub mod zone;
pub use touch::mover;

#[cfg(target_arch = "wasm32")]
mod alloc;
#[cfg(target_arch = "wasm32")]
mod company;
#[cfg(target_arch = "wasm32")]
mod draw;
#[cfg(target_arch = "wasm32")]
mod fetcher;
#[cfg(target_arch = "wasm32")]
mod hear;
#[cfg(target_arch = "wasm32")]
mod hero;
#[cfg(target_arch = "wasm32")]
mod jobs;
#[cfg(target_arch = "wasm32")]
mod kept;
#[cfg(target_arch = "wasm32")]
mod live;
#[cfg(target_arch = "wasm32")]
mod loader;
#[cfg(target_arch = "wasm32")]
mod loaders;
#[cfg(target_arch = "wasm32")]
mod moved;
#[cfg(target_arch = "wasm32")]
mod moves;
#[cfg(target_arch = "wasm32")]
mod page;
#[cfg(target_arch = "wasm32")]
mod shared;
#[cfg(target_arch = "wasm32")]
mod source;
#[cfg(target_arch = "wasm32")]
mod stable;
#[cfg(target_arch = "wasm32")]
#[cfg_attr(not(feature = "page"), allow(dead_code))]
mod start;
#[cfg(target_arch = "wasm32")]
mod world;
#[cfg(target_arch = "wasm32")]
use start::spawn_worker;
