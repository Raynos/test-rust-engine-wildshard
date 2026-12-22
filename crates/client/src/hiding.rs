//! When leaving out hidden things is worth its time. The picture is the same with and without,
//! so it may come and go at any moment.

/// Clusters it has to save, or it costs more than it gains.
const WORTH: u32 = 15_000;
/// While off, it tries a single frame in so many.
const TRY_EVERY: u64 = 30;
/// A copy or a plant has about so many clusters.
const OF_A_COPY: u32 = 2;

#[derive(Debug, Default)]
pub struct Hiding {
    pays: bool,
    /// One bit for each of the last 64 frames: was it on?
    was_on: u64,
}

impl Hiding {
    /// Whether to leave hidden things out of this frame.
    pub fn now(&mut self, frame: u64) -> bool {
        let on = self.pays || frame.is_multiple_of(TRY_EVERY);
        let bit = 1 << (frame % 64);
        self.was_on = self.was_on & !bit | if on { bit } else { 0 };
        on
    }

    /// What the card counted in a frame, a few frames later.
    pub fn counted(&mut self, frame: u64, clusters: u32, copies: u32) {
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
                    h.counted(f - 3, saved, 0);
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
}
