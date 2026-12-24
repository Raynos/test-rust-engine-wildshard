//! Hands out the built page and the shard files on this computer, and lets those who have the page open see
//! each other. `main.rs` is the server, and `bin/walkers.rs` plays a crowd against it.

pub mod check;
pub mod door;
pub mod http;
pub mod live;
pub mod room;
pub mod throttle;
pub mod wire;
pub mod yards;

use std::path::PathBuf;

pub struct Site {
    /// Served at `/`.
    pub dir: PathBuf,
    /// Served at `/data/`: the `.wshard` and `.wsworld` files.
    pub data: PathBuf,
    pub throttle: throttle::Throttle,
    /// Where people see each other, if they may.
    pub live: Option<live::Live>,
    pub door: door::Door,
}
