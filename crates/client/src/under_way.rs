//! What is on its way to a lean computer's card. The browser keeps a copy of all that is written until the card has it, so on
//! arriving in a new place more than a hundred megabytes lay there twice, in the same second in which the driver still held what the
//! old place was drawn with. Now the old place's pictures end first, and then never more than [`MOST`] is under way.

use std::collections::VecDeque;

/// Bytes.
const MOST: f64 = (16 << 20) as f64;
/// Sent without anything drawn in them after the old place's last picture, before anything new is written.
const EMPTY: u64 = 10;
/// Milliseconds that all of this waits at most.
const PATIENCE: f64 = 1_000.0;

#[derive(Default)]
pub struct UnderWay {
    /// What had been written altogether when somebody last asked, and how many submits there were.
    wrote: f64,
    sent: u64,
    /// Written since the last submit, and before: with which submit it went, and how much.
    unsent: f64,
    on_way: VecDeque<(u64, f64)>,
    /// After a jump: once so many submits are done something may come, or at this time.
    waits: Option<(u64, f64)>,
}

impl UnderWay {
    /// Somebody stands in another place, and nobody sees it yet.
    pub fn jumped(&mut self, sent: u64, now_ms: f64) {
        self.waits = Some((sent + EMPTY, now_ms + PATIENCE));
    }

    /// How many bytes may be written now. `wrote`: so far altogether. `sent` and `done`: submits.
    pub fn room(&mut self, wrote: f64, sent: u64, done: u64, now_ms: f64) -> u32 {
        self.unsent += wrote - self.wrote;
        if sent > self.sent && self.unsent > 0.0 {
            self.on_way.push_back((sent, self.unsent));
            self.unsent = 0.0;
        }
        (self.wrote, self.sent) = (wrote, sent);
        while self.on_way.front().is_some_and(|w| w.0 <= done) {
            self.on_way.pop_front();
        }
        if self.waits.is_some_and(|(until, latest)| done < until && now_ms < latest) {
            return 0;
        }
        self.waits = None;
        (MOST - self.unsent - self.on_way.iter().map(|w| w.1).sum::<f64>()).max(0.0) as u32
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MB: f64 = (1 << 20) as f64;

    #[test]
    fn only_so_much_is_under_way() {
        let mut u = UnderWay::default();
        assert_eq!(u.room(0.0, 5, 3, 0.0) as f64, MOST);
        assert_eq!(u.room(10.0 * MB, 5, 3, 0.0) as f64, 6.0 * MB, "written, and not sent yet");
        assert_eq!(u.room(10.0 * MB, 6, 3, 0.0) as f64, 6.0 * MB, "sent, and not done yet");
        assert_eq!(u.room(18.0 * MB, 7, 5, 0.0), 0, "more than fits isn't less than nothing");
        assert_eq!(u.room(18.0 * MB, 7, 6, 0.0) as f64, 8.0 * MB);
        assert_eq!(u.room(18.0 * MB, 7, 7, 0.0) as f64, MOST);
    }

    #[test]
    fn the_old_place_ends_before_the_new_one_comes() {
        let mut u = UnderWay::default();
        u.jumped(20, 1_000.0);
        assert_eq!(u.room(0.0, 25, 24, 1_200.0), 0);
        assert!(u.room(0.0, 31, 30, 1_300.0) > 0);
        assert!(u.room(0.0, 32, 20, 1_310.0) > 0, "it waits once");
        u.jumped(40, 2_000.0);
        assert_eq!(u.room(0.0, 41, 39, 2_900.0), 0);
        assert!(u.room(0.0, 41, 39, 3_000.0) > 0, "and never longer than its patience");
    }
}
