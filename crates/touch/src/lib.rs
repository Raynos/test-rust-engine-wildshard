//! What a moving body runs into. The shapes are the `SOLI` and `SOLD` chunks of a zone's
//! file, see `format::solid`. No browser code, and nothing allocates after [`Touch::new`].
//!
//! - [`Touch`] keeps the pages round the camera in slots of a fixed size.
//! - [`Touch::sweep`] moves a ball or a capsule along a line and says what it meets first.
//! - [`Touch::slide`] moves it as far as it goes, and on along what it meets.
//!
//! A triangle stops only what comes at its front, unless it is solid from both sides. That
//! is how it is drawn too, and whatever got behind a surface can always leave.

mod body;
mod pool;
mod slide;
mod walk;
mod walker;

pub use body::{Body, Hit, ray};
pub use pool::{Ask, Near, Stats, TABLES, Touch, ZONES};
pub use slide::Moved;
pub use walker::{Counts, EYES, TALL, Walker, Wish};
