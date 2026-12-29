//! Gives the browser a reason to tidy up. For trials: nobody has shown yet that the game needs it, so without a word it is off.
//!
//! Whatever a picture makes anew of WebGPU's objects holds memory in the browser's graphics process until the browser looks
//! through its own, and nobody can free it by hand. In Safari's engine a page that made eight new views for each picture went
//! from 239 to 276 MB in 30 s, and with this it fell to 233 and stayed there. The game makes one, the screen's: there such a
//! page stood still without it, and so did the game itself for 70 s.

/// Memory of a size that counts, let go of at once. Nobody touches it, so it takes no room itself.
#[cfg(target_arch = "wasm32")]
const PAGES: u32 = 2_048;

/// When the browser was last given a reason.
#[derive(Default)]
pub struct Tidy {
    last: f64,
}

impl Tidy {
    /// Whether it is time again at `now`, in ms, if it is to be every `every` seconds. 0: never.
    fn is_due(&mut self, now: f64, every: f64) -> bool {
        let due = every > 0.0 && now - self.last >= every * 1000.0;
        if due {
            self.last = now;
        }
        due
    }

    pub fn go(&mut self, now: f64, every: f64) {
        if self.is_due(now, every) {
            tidy_up();
        }
    }
}

/// The app has no browser around it.
#[cfg(not(target_arch = "wasm32"))]
fn tidy_up() {}

#[cfg(target_arch = "wasm32")]
fn tidy_up() {
    let size = js_sys::Object::new();
    for of in ["initial", "maximum"] {
        let _ = js_sys::Reflect::set(&size, &of.into(), &PAGES.into());
    }
    // Where there is no room for it, there is nothing to do.
    let _ = js_sys::WebAssembly::Memory::new(&size);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_is_due_every_few_seconds_and_never_with_nothing() {
        let (mut t, mut never) = (Tidy::default(), Tidy::default());
        let due: Vec<u32> = (1..=600).filter(|&i| t.is_due(i as f64 * 16.0, 3.0)).collect();
        assert_eq!(due, [188, 376, 564]);
        assert!((1..=600).all(|i| !never.is_due(i as f64 * 16.0, 0.0)));
    }
}
