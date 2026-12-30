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

// The crate that page and server share is small and knows no other, so it has the size of a cell once more.
const _: () = assert!(net::PITCH == format::GROUND_CELL);

pub mod asleep;
pub mod board;
pub mod breath;
pub mod brief;
pub mod budget;
pub mod came;
pub mod calls;
pub mod camera;
pub mod canvas;
pub mod change;
pub mod closing;
pub mod crowd;
pub mod desk;
pub mod doors;
pub mod feet;
pub mod fit;
pub mod fits;
pub mod flight;
pub mod floats;
pub mod floors;
pub mod front;
pub mod grade;
pub mod hands;
pub mod held;
pub mod ends;
pub mod fewer;
pub mod hiding;
pub mod thin;
pub mod layout;
pub mod links;
pub mod lifts;
pub mod lists;
pub mod lives;
pub mod looks;
pub mod loss;
pub mod made_up;
pub mod maps;
pub mod names;
pub mod needs;
pub mod numbers;
pub mod small;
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
pub mod ready;
pub mod reach;
pub mod reads;
pub mod report;
#[cfg(target_arch = "wasm32")]
mod right_pages;
pub mod rooms;
pub mod scene;
pub mod seat_rows;
pub mod due;
pub mod seats;
pub mod shadergen;
pub mod share;
pub mod shelf;
pub mod shown;
pub mod rest;
pub mod rests;
pub mod heaven;
pub mod skies;
pub mod slim;
pub mod spots;
pub mod steeds;
#[cfg(target_arch = "wasm32")]
pub mod stash;
pub mod stays;
pub mod steering;
pub mod steps;
pub mod strict;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub mod store;
pub mod tally;
pub mod actors;
pub mod traits;
pub mod trip;
pub mod under;
pub mod under_way;
pub mod ups;
pub mod waiting;
pub mod who;
pub mod zone;
pub use touch::mover;

#[cfg(target_arch = "wasm32")]
mod alloc;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod carries;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod company;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod draw;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod fetcher;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod hero;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod jobs;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod kept;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod live;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod loader;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod loaders;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod moved;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod moves;
#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
pub mod native;
#[cfg(target_arch = "wasm32")]
mod page;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod shared;
#[cfg(target_arch = "wasm32")]
mod opens;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod source;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod stable;
#[cfg(target_arch = "wasm32")]
#[cfg_attr(not(feature = "page"), allow(dead_code))]
mod start;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod cast;
pub mod reused;
pub mod tidy;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod voices;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod winds;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod world;
#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
use native::{alloc, spawn_worker, stash};
#[cfg(target_arch = "wasm32")]
use start::spawn_worker;
