//! Bots: test players that walk about in the same world as people do, so that it is never empty, and so that
//! something always tries whether one gets stuck in it. `main.rs` plays them over real connections to the server
//! on this computer, by the messages that a page sends too.
//!
//! - `data`: the solid shapes of the zones, and what there is to do in each
//! - `paths`: ways over the ground, found a step at a time and remembered
//! - `finder`: the thread that looks for them
//! - `body`: somebody on foot or riding, by the page's own walker
//! - `crates`: what they push about
//! - `bot`: what one of them is up to
//! - `ways`: the same ways worked out beforehand, for a page without a server
//! - `known`: answers by them what bots ask for
//! - `line`: what they and the server say to each other, over the network or within a page
//! - `crowd`: a moment of all of them
//! - `life`: a page without a server: the server's room and the bots in one, without files, threads or a clock
//! - `day`: where it goes, and what it wants to do there

pub mod body;
pub mod bot;
pub mod crates;
pub mod crowd;
pub mod data;
pub mod day;
pub mod finder;
pub mod known;
pub mod life;
pub mod line;
pub mod paths;
pub mod ways;

/// The same numbers every time.
#[derive(Clone, Debug)]
pub struct Rng(pub u32);
impl Rng {
    /// From 0 to 1.
    pub fn roll(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.0 >> 8) as f32 / (1 << 24) as f32
    }
    pub fn upto(&mut self, a: f32, b: f32) -> f32 {
        a + (b - a) * self.roll()
    }
    pub fn one<'a, T>(&mut self, of: &'a [T]) -> Option<&'a T> {
        of.get((self.roll() * of.len() as f32) as usize)
    }
}
