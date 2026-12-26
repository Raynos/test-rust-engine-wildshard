//! When a page has to load itself again because its drawing worker gets no frames any more.
//!
//! When its graphics process has died, Chrome may never give the worker a frame again, while the page and the
//! worker go on. Only a new page helps then. But a slow graphics card gives no frames either while it makes a
//! shader, 4 to 5 s for one where the processor draws. Whoever loads the page again then throws away what was made,
//! and comes to the same shader once more.

/// The page looks each time so many milliseconds have gone by.
pub const LOOK_MS: i32 = 250;
/// So many looks without a frame, and the worker is asked whether it's awake: 2.5 s. If it answers as many times,
/// one look after another, it is awake and gets no frames.
const LOOKS: u32 = 10;
/// While the page is loading it has to stand still for this long: 60 s.
const LOADING_LOOKS: u32 = 240;
/// Between two looks so many milliseconds apart the computer was asleep. Then the minute begins anew.
const SLEPT_MS: f64 = 30_000.0;

/// What the page sees at one look.
#[derive(Clone, Copy, Debug, Default)]
pub struct Seen {
    /// The time of day in milliseconds: other clocks may stand while the computer sleeps.
    pub at: f64,
    /// Frames the browser has given the worker.
    pub beat: f64,
    /// Goes up with each shader that is made and each picture that the card has finished, frames or not.
    pub signs: f64,
    /// How often the worker was awake when it was asked.
    pub answers: f64,
    /// Nobody can fly yet.
    pub loading: bool,
    /// Nobody sees the page, so it gets no frames.
    pub hidden: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Next {
    Nothing,
    /// Ask the worker whether it's awake.
    Ask,
    /// It gets no frames any more.
    Lost,
}

#[derive(Debug, Default)]
pub struct Watch {
    last: Seen,
    still: u32,
    /// Answers since it stands still.
    answered: f64,
    asked: bool,
    over: bool,
}

impl Watch {
    pub fn look(&mut self, now: Seen) -> Next {
        let last = std::mem::replace(&mut self.last, now);
        let moves = now.loading && (now.signs != last.signs || now.at - last.at > SLEPT_MS);
        if moves || now.beat != last.beat || now.beat == 0.0 || now.hidden {
            *self = Watch {
                last: now,
                ..Default::default()
            };
            return Next::Nothing;
        }
        self.still += 1;
        if self.still < LOOKS {
            return Next::Nothing;
        }
        let came = now.answers - last.answers;
        if now.loading {
            // One question at a time: a busy worker would answer all of them at once as soon as it is free.
            if self.asked && came == 0.0 {
                return Next::Nothing;
            }
            self.answered += self.asked as u32 as f64;
        } else {
            self.answered += came;
        }
        self.asked = true;
        let patience = if now.loading { LOADING_LOOKS } else { LOOKS };
        if self.answered >= LOOKS as f64 && self.still >= patience && !self.over {
            self.over = true;
            return Next::Lost;
        }
        Next::Ask
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const A_SECOND: usize = 1000 / LOOK_MS as usize;

    /// The rule of release 44, in flight and while loading.
    #[derive(Default)]
    struct Before {
        last: f64,
        still: u32,
        asleep: f64,
    }

    impl Before {
        fn look(&mut self, now: Seen) -> Next {
            let last = std::mem::replace(&mut self.last, now.beat);
            let stands = last == now.beat && now.beat > 0.0 && !now.hidden;
            self.still = if stands { self.still + 1 } else { 0 };
            if self.still < 10 {
                self.asleep = now.answers;
                return Next::Nothing;
            }
            if now.answers >= self.asleep + 10.0 {
                self.asleep = f64::INFINITY;
                return Next::Lost;
            }
            Next::Ask
        }
    }

    /// Looks for so many seconds, at a worker that is awake and answers by the next look. When was the page lost?
    fn lost_after(seconds: usize, mut see: impl FnMut(f64) -> Seen) -> Option<f64> {
        let (mut watch, mut answers) = (Watch::default(), 0.0);
        for i in 0..seconds * A_SECOND {
            let s = i as f64 / A_SECOND as f64;
            let seen = see(s);
            let at = seen.at + s * 1000.0;
            match watch.look(Seen {
                at,
                answers,
                ..seen
            }) {
                Next::Nothing => {}
                Next::Ask => answers += 1.0,
                Next::Lost => return Some(s),
            }
        }
        None
    }

    /// The card has said its last word.
    fn dead(loading: bool) -> Seen {
        Seen {
            beat: 9.0,
            signs: 4.0,
            loading,
            ..Default::default()
        }
    }

    #[test]
    fn a_slow_card_may_load_in_peace() {
        // A frame comes only when a shader is done.
        let slow = |s: f64, each: f64| Seen {
            beat: 1.0 + (s / each).floor(),
            ..dead(true)
        };
        assert_eq!(lost_after(300, |s| slow(s, 8.0)), None);
        // Shaders are signs of life, too, when there is no frame at all between them.
        assert_eq!(
            lost_after(300, |s| Seen {
                signs: (s / 40.0).floor(),
                ..dead(true)
            }),
            None
        );
    }

    #[test]
    fn a_dead_card_ends_the_loading_after_a_minute() {
        let s = lost_after(300, |_| dead(true));
        assert!(s.is_some_and(|s| (59.0..62.0).contains(&s)), "{s:?}");
    }

    #[test]
    fn in_flight_it_is_as_before() {
        let s = lost_after(300, |s| Seen {
            signs: s,
            ..dead(false)
        });
        assert!(s.is_some_and(|s| (4.5..5.5).contains(&s)), "{s:?}");
        // At every look the same as the old rule says, whatever happens.
        let (mut dice, mut lost) = (7_u64, 0);
        for _ in 0..2_000 {
            let (mut watch, mut before) = (Watch::default(), Before::default());
            let mut seen = Seen::default();
            for look in 0..200 {
                dice = dice
                    .wrapping_mul(6_364_136_223_846_793_005)
                    .wrapping_add(1_442_695_040_888_963_407);
                let roll = |at: u32, of: u64| (dice >> at).is_multiple_of(of);
                seen.at += 250.0 + if roll(20, 50) { 60_000.0 } else { 0.0 };
                seen.beat += roll(24, 30) as u8 as f64;
                seen.signs += roll(30, 5) as u8 as f64;
                seen.answers += if roll(34, 3) {
                    0.0
                } else {
                    ((dice >> 38) % 3) as f64
                };
                seen.hidden = roll(44, 60);
                let (new, old) = (watch.look(seen), before.look(seen));
                assert_eq!(new, old, "look {look}: {seen:?}");
                lost += (new == Next::Lost) as u32;
            }
        }
        assert!(lost > 1_000, "{lost}");
    }

    #[test]
    fn nobody_looks_or_the_computer_sleeps_or_nothing_was_drawn_yet() {
        assert_eq!(
            lost_after(300, |_| Seen {
                hidden: true,
                ..dead(true)
            }),
            None
        );
        // Seen again, the minute begins anew.
        let s = lost_after(300, |s| Seen {
            hidden: (50.0..51.0).contains(&s),
            ..dead(true)
        });
        assert!(s.is_some_and(|s| (110.0..113.0).contains(&s)), "{s:?}");
        // Asleep for an hour, and awake for 40 s each time.
        assert_eq!(
            lost_after(300, |s| Seen {
                at: (s / 40.0).floor() * 3.6e6,
                ..dead(true)
            }),
            None
        );
        assert_eq!(
            lost_after(300, |_| Seen {
                beat: 0.0,
                ..dead(true)
            }),
            None
        );
    }

    #[test]
    fn a_busy_worker_is_not_lost_when_it_answers_at_last() {
        let (mut watch, mut asked) = (Watch::default(), 0.0);
        for _ in 0..90 * A_SECOND {
            let next = watch.look(dead(true));
            assert_ne!(next, Next::Lost);
            asked += (next == Next::Ask) as u32 as f64;
        }
        // It is free: all answers come at once, and the next frame just after this look.
        assert_ne!(
            watch.look(Seen {
                answers: asked,
                ..dead(true)
            }),
            Next::Lost
        );
    }
}
