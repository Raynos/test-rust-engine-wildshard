//! What people in the same world tell each other: the messages between a page and the server, and how a page
//! makes smooth movement of them again. Nothing here knows a browser, a socket or a clock, so that the server,
//! the page and the program that plays a crowd all run the same code.
//!
//! - [`State`] is one person at one moment, 18 bytes on the way and up to 35 ([`state`]).
//! - [`Mine`] goes to the server, [`News`] comes back ([`say`]).
//! - [`Company`] is everybody in sight, a little in the past ([`company`]).
//! - [`Fleet`] is the flying ships, also those that their owner has left ([`fleet`]).
//! - [`Things`] is where the crates of a cell lie that somebody has pushed ([`things`]).
//! - [`Called`] is what one is called, and [`Names`] what others are ([`name`]).
//! - [`heroes`] is whom one can be there.
//! - [`Ask`] and [`Answer`] make one clock for all, so that a ferry is at the same place for everybody ([`clock`]).

pub mod clock;
pub mod company;
pub mod fleet;
pub mod heroes;
pub mod name;
pub mod say;
pub mod state;
pub mod things;

pub use clock::{Follows, Shared};
pub use company::{Company, LATE_MS, Person};
pub use fleet::{Berth, Fleet, Left, SHIP, SHIPS, Ship, ship_of};
pub use name::{Called, IsBot, MOST_LETTERS, Name, Names};
pub use say::{Answer, Ask, Hello, Mine, News, Welcome, Why};
pub use state::{Deck, Id, Packed, Stance, State};
pub use things::{Lies, MOST_THINGS, Thing, Things, Yard};

/// Changes whenever a first word does, or the last one. All else is in [`RELEASE`].
pub const VERSION: u8 = 7;
/// Which messages and which rules of movement this was built with: `build.rs`. A page and a server with different
/// numbers have nothing to say to each other.
pub const RELEASE: u32 = match u32::from_str_radix(env!("RELEASE_PRINT"), 10) {
    Ok(n) => n,
    Err(_) => panic!("build.rs gives a number"),
};
/// People at once on one server: a number has ten bits.
pub const MOST_PEOPLE: usize = 1024;
/// Others that one page hears of at once.
pub const MOST_SEEN: usize = 200;
/// The server passes on what it knows so often, and a page says where it is as often.
pub const TICK_MS: u32 = 50;
/// Metres from one cell to the next: `format::GROUND_CELL`, which this small crate can't see. crates/client holds them against each other.
pub const PITCH: f32 = 562.5;
