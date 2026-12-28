//! When the loaders but the first end, and when they start again.
//!
//! A worker's memory only grows, and what a zone takes while it opens stays taken for the whole visit. So once all is
//! loaded and nobody has asked for anything for a while, the others end, and their memory goes with them. The first one
//! does their work until there is more of it than one can do: whoever flies far finds all of them there again.
//!
//! This only says when. `Loaders` does it.

/// More open questions than this are too many for one loader.
const MANY: usize = 32;
/// So are questions that wait for so many seconds.
const LONG_S: f64 = 0.5;
/// So often the first loader is asked whether it could do without the others, in seconds.
const ASK_S: f64 = 2.0;
/// If one didn't start again, the next try is so many seconds later. After so many tries there is none.
const PAUSE_S: f64 = 60.0;
const TRIES: u32 = 3;

/// How things are in this frame.
#[derive(Clone, Copy, Default)]
pub struct Now {
    /// Questions without an answer, and how many seconds the oldest waits.
    pub open: usize,
    pub longest: f64,
    /// Something was asked since the last frame.
    pub asked: bool,
    /// The camera flies fast, or something is on its way over the line that the picture needs.
    pub hurry: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Turn {
    /// The first loader is to say whether it could do without the others: see `Rest::may`.
    Ask,
    End,
    Start,
}

pub struct Rest {
    /// So many quiet seconds, and they end. None: they never do.
    after: Option<f64>,
    quiet: f64,
    /// Seconds of quiet at which the first loader was asked last.
    asked_at: Option<f64>,
    may: bool,
    has_ended: bool,
    /// Seconds until one that didn't start may be tried again, and how often that was.
    pause: f64,
    tries: u32,
}

impl Rest {
    pub fn new(after: Option<f64>) -> Rest {
        Rest {
            after,
            quiet: 0.0,
            asked_at: None,
            may: false,
            has_ended: false,
            pause: 0.0,
            tries: 0,
        }
    }

    /// What the first loader says to `Turn::Ask`. It counts for the quiet in which it was asked.
    pub fn may(&mut self, may: bool) {
        self.may = may && self.asked_at.is_some();
    }

    /// One didn't start. All of them start at about the same time, and what stops one stops the others too, so
    /// however many say so, it is one try.
    pub fn failed(&mut self) {
        self.tries += (self.pause == 0.0) as u32;
        (self.has_ended, self.pause) = (true, PAUSE_S);
    }

    /// Whether they ever end.
    pub fn is_on(&self) -> bool {
        self.after.is_some()
    }

    /// `dt` seconds have passed.
    pub fn pass(&mut self, dt: f64, now: Now) -> Option<Turn> {
        let after = self.after?;
        self.pause = (self.pause - dt).max(0.0);
        if self.has_ended {
            let much = now.hurry || now.open >= MANY || now.longest >= LONG_S;
            let starts = much && self.pause == 0.0 && self.tries < TRIES;
            return starts.then(|| {
                *self = Rest {
                    tries: self.tries,
                    ..Rest::new(self.after)
                };
                Turn::Start
            });
        }
        if now.hurry || now.asked || now.open > 0 {
            (self.quiet, self.asked_at, self.may) = (0.0, None, false);
            return None;
        }
        self.quiet += dt;
        if self.quiet < after {
            return None;
        }
        if self.may {
            self.has_ended = true;
            return Some(Turn::End);
        }
        if self.asked_at.is_none_or(|at| self.quiet - at >= ASK_S) {
            self.asked_at = Some(self.quiet);
            return Some(Turn::Ask);
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const QUIET: Now = Now {
        open: 0,
        longest: 0.0,
        asked: false,
        hurry: false,
    };

    /// Lets so many seconds pass and gives what was said, and after how many.
    fn pass(r: &mut Rest, seconds: f64, now: Now) -> Vec<(f64, Turn)> {
        let frames = (seconds * 8.0) as u32;
        let said = (1..=frames).filter_map(|i| Some((i as f64 / 8.0, r.pass(0.125, now)?)));
        said.collect()
    }

    fn ended() -> Rest {
        let mut r = Rest::new(Some(10.0));
        assert_eq!(pass(&mut r, 10.0, QUIET), [(10.0, Turn::Ask)]);
        r.may(true);
        assert_eq!(pass(&mut r, 5.0, QUIET), [(0.125, Turn::End)]);
        r
    }

    #[test]
    fn they_end_after_a_quiet_time_if_the_first_can_do_without_them() {
        let mut r = Rest::new(Some(10.0));
        assert_eq!(pass(&mut r, 9.0, QUIET), []);
        let asked = Now {
            asked: true,
            ..QUIET
        };
        assert_eq!(r.pass(0.125, asked), None);
        assert_eq!(pass(&mut r, 9.0, QUIET), [], "the time begins anew");
        assert_eq!(pass(&mut r, 1.0, QUIET), [(1.0, Turn::Ask)]);
        r.may(false);
        assert_eq!(pass(&mut r, 4.0, QUIET), [(2.0, Turn::Ask), (4.0, Turn::Ask)]);
        r.may(true);
        assert_eq!(r.pass(0.125, QUIET), Some(Turn::End));
    }

    #[test]
    fn a_word_that_comes_too_late_doesnt_count() {
        let mut r = Rest::new(Some(10.0));
        pass(&mut r, 10.0, QUIET);
        let one = Now { open: 1, ..QUIET };
        assert_eq!(r.pass(0.125, one), None);
        r.may(true); // asked before that question
        assert_eq!(pass(&mut r, 9.5, QUIET), []);
        assert_eq!(pass(&mut r, 0.5, QUIET), [(0.5, Turn::Ask)], "it is asked again");
    }

    #[test]
    fn a_few_questions_are_for_one_and_many_for_all() {
        let few = Now {
            open: 5,
            longest: 0.1,
            asked: true,
            hurry: false,
        };
        for much in [Now { open: 40, ..few }, Now { longest: 0.6, ..few }, Now { hurry: true, ..few }] {
            let mut r = ended();
            assert_eq!(pass(&mut r, 100.0, few), []);
            assert_eq!(pass(&mut r, 9.0, much), [(0.125, Turn::Start)], "once");
            assert_eq!(pass(&mut r, 10.0, QUIET), [(10.0, Turn::Ask)], "and they may end again");
        }
    }

    #[test]
    fn who_doesnt_start_is_tried_a_few_times_more() {
        let mut r = ended();
        let much = Now {
            hurry: true,
            ..QUIET
        };
        let mut starts = 0;
        for _ in 0..1000 {
            if !pass(&mut r, 1.0, much).is_empty() {
                starts += 1;
                r.failed();
            }
        }
        assert_eq!(starts, TRIES);
    }

    #[test]
    fn three_that_dont_start_together_are_one_try() {
        let mut r = ended();
        let much = Now {
            hurry: true,
            ..QUIET
        };
        assert_eq!(pass(&mut r, 1.0, much), [(0.125, Turn::Start)]);
        for _ in 0..3 {
            r.failed();
            assert_eq!(pass(&mut r, 1.0, much), []);
        }
        let again = pass(&mut r, 70.0, much);
        assert_eq!(again.len(), 1, "a minute after the last of them");
        assert_eq!(again[0].1, Turn::Start);
    }

    #[test]
    fn without_a_time_they_never_end() {
        let mut r = Rest::new(None);
        assert_eq!(pass(&mut r, 1000.0, QUIET), []);
    }
}
