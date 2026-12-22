//! When leaving out hidden things is worth its time. The picture is the same with and without, as
//! long as the card's lists have room for all of it. So it may come and go where they do.

/// Clusters it has to save, or it costs more than it gains.
const WORTH: u32 = 15_000;
/// With the fullest list fuller than this it is always on: what it saves may be all that keeps
/// the zone around the camera from falling off the end.
const FULL: f32 = 0.5;
/// While off, it tries a single frame in so many.
const TRY_EVERY: u64 = 30;
/// A copy or a plant has about so many clusters.
const OF_A_COPY: u32 = 2;

#[derive(Debug)]
pub struct Hiding {
    pays: bool,
    full: bool,
    /// One bit for each of the last 64 frames: was it on?
    was_on: u64,
}

impl Default for Hiding {
    fn default() -> Self {
        Hiding {
            pays: true,
            full: true,
            was_on: 0,
        }
    }
}

impl Hiding {
    /// The camera is somewhere else all at once, and nobody knows how much there is.
    pub fn jumped(&mut self) {
        (self.pays, self.was_on) = (true, 0);
    }

    /// Whether to leave hidden things out of this frame.
    pub fn now(&mut self, frame: u64) -> bool {
        let on = self.pays || self.full || frame.is_multiple_of(TRY_EVERY);
        let bit = 1 << (frame % 64);
        self.was_on = self.was_on & !bit | if on { bit } else { 0 };
        on
    }

    /// What the card counted in a frame, a few frames later. `full` is how much of its fullest
    /// list was in use.
    pub fn counted(&mut self, frame: u64, clusters: u32, copies: u32, full: f32) {
        self.full = full > FULL;
        if self.was_on >> (frame % 64) & 1 == 0 {
            return;
        }
        let saved = clusters + copies * OF_A_COPY;
        // A little less is enough to stay on, or it would come and go at the limit.
        self.pays = saved > if self.pays { WORTH * 3 / 4 } else { WORTH };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_stays_on_only_where_it_pays() {
        let mut h = Hiding::default();
        let mut on = 0;
        let mut fly = |h: &mut Hiding, frames: std::ops::Range<u64>, saved: u32| {
            on = 0;
            for f in frames {
                on += h.now(f) as u32;
                if f >= 3 {
                    h.counted(f - 3, saved, 0, 0.3);
                }
            }
            on
        };
        assert!(fly(&mut h, 1..601, 40_000) > 560);
        assert!(fly(&mut h, 601..1201, 100) < 30);
        assert!(
            fly(&mut h, 1201..1801, WORTH - 1) < 25,
            "just below the limit"
        );
        assert!(fly(&mut h, 1801..2401, 40_000) > 560);
    }

    #[test]
    fn it_is_on_from_the_first_frame_where_much_may_be_seen() {
        let mut h = Hiding::default();
        assert!(h.now(1));
        h.counted(1, 0, 0, 0.3);
        assert!(!h.now(2));
        h.counted(2, 0, 0, 0.6);
        assert!(h.now(3), "the lists fill up");
        h.counted(3, 0, 0, 0.3);
        assert!(!h.now(4));
        h.jumped();
        assert!(h.now(5));
        // This was drawn before the jump.
        h.counted(4, 0, 0, 0.3);
        assert!(h.now(6));
    }
}
