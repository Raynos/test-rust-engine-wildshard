//! Which pictures the graphics card has reported as finished, and what to do when it says nothing.
//!
//! The next picture waits for these reports, so that work never piles up. A browser has been seen to lose one,
//! and then the picture stood still for good while all else went on. So each report counts for its own picture
//! and all before it, and whoever waits too long stops waiting.

use std::cell::Cell;

/// Pictures remembered; far more than can be waiting.
pub const KEPT: usize = 64;
/// If the card hasn't finished a picture after so many milliseconds, it gets no more until it has finished all.
/// Otherwise work would pile up in front of the browser's own window.
const SLOW_CARD: f64 = 250.0;
/// Seconds of drawing without a report after which one more picture goes out all the same, and how often in a row.
const QUIET_S: f32 = 3.0;
const LET_GO: u8 = 3;
/// And seconds without any sign of life, after which the card counts as lost: when nothing else is being made, and
/// while shaders are. A slow computer may need long for a single one.
const DEAD_S: [f32; 2] = [10.0, 25.0];
/// While pictures stay without a report, the browser is asked something that needs no card, so many seconds after the
/// last picture. If it answers, it is well and not just busy, and the reports are lost: then this is how long one more
/// picture waits, and how long it takes until the card counts as lost after all of them.
const ASK_S: f32 = 0.5;
const SURE_QUIET_S: f32 = 1.25;
const SURE_DEAD_S: f32 = 5.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Silence {
    /// It answers, or has nothing to answer.
    None,
    /// It has just been given one more picture without having reported the last ones.
    LetGo,
    /// Nothing came for so long that only a new device can help.
    Dead,
}

pub struct Reports {
    sent: Cell<u64>,
    done: Cell<u64>,
    /// Nobody waits for the pictures up to this one any more.
    let_go: Cell<u64>,
    /// How often that was said since the last report.
    times: Cell<u8>,
    sent_at: [Cell<f64>; KEPT],
    done_at: [Cell<f64>; KEPT],
    /// The card is slow: nothing more until it has answered.
    waits: Cell<bool>,
    /// `done` and the other signs of life when they last changed, and the seconds since then.
    heard: Cell<[u64; 2]>,
    quiet: Cell<[f32; 2]>,
    /// Questions to the browser: how many were asked, and the newest one answered.
    asked: Cell<u64>,
    answered: Cell<u64>,
    /// The newest question is about the silence since the last picture.
    is_asked: Cell<bool>,
    /// A card was given up in this visit already. If that was a mistake, it isn't made twice: only the long times count.
    patient: Cell<bool>,
}

impl Default for Reports {
    fn default() -> Self {
        Reports {
            sent: Cell::new(0),
            done: Cell::new(0),
            let_go: Cell::new(0),
            times: Cell::new(0),
            sent_at: [const { Cell::new(0.0) }; KEPT],
            done_at: [const { Cell::new(0.0) }; KEPT],
            waits: Cell::new(false),
            heard: Cell::new([0; 2]),
            quiet: Cell::new([0.0; 2]),
            asked: Cell::new(0),
            answered: Cell::new(0),
            is_asked: Cell::new(false),
            patient: Cell::new(false),
        }
    }
}

impl Reports {
    /// A picture goes to the card. Returns its number, from 1, and the place that its report has to name.
    pub fn send(&self, now: f64) -> (u64, usize) {
        let n = self.sent.get() + 1;
        self.sent.set(n);
        let place = n as usize % KEPT;
        self.sent_at[place].set(now);
        (n, place)
    }

    /// The report for the newest picture at this place. The browser answers in the order of the pictures, so all
    /// before it are finished too. Returns the longest that one of them took.
    pub fn finished(&self, place: usize, now: f64) -> f64 {
        let sent = self.sent.get();
        let n = sent.saturating_sub(((sent as usize + KEPT - place) % KEPT) as u64);
        let mut longest = 0.0f64;
        for k in self.done.get() + 1..=n {
            let slot = k as usize % KEPT;
            self.done_at[slot].set(now);
            longest = longest.max(now - self.sent_at[slot].get());
        }
        self.done.set(self.done.get().max(n));
        longest
    }

    pub fn done(&self) -> u64 {
        self.done.get()
    }

    /// Sent, and not reported yet.
    pub fn in_flight(&self) -> u64 {
        self.sent.get() - self.done.get()
    }

    /// May another picture go out, if so many may be under way?
    pub fn has_room(&self, most: u64) -> bool {
        // Beside those that nobody waits for any more only one, or they would pile up on a card that hangs.
        let most = if self.let_go.get() > self.done.get() { 1 } else { most };
        self.awaited() < most && !self.waits.get()
    }

    fn awaited(&self) -> u64 {
        self.sent.get() - self.done.get().max(self.let_go.get())
    }

    /// Once at the start of each frame. `seconds`: of drawing, so a page that nobody sees loses no time. `signs`: a
    /// number that grows with whatever else the card finishes. `makes`: it is making shaders, so it may only be busy.
    pub fn pass(&self, seconds: f32, signs: u64, makes: bool, now: f64) -> Silence {
        let (heard, mut quiet) = (self.heard.replace([self.done.get(), signs]), self.quiet.get());
        let said = heard[0] != self.done.get() || self.in_flight() == 0;
        quiet[0] = if said { 0.0 } else { quiet[0] + seconds };
        self.times.set(if said { 0 } else { self.times.get() });
        quiet[1] = if said || heard[1] != signs { 0.0 } else { quiet[1] + seconds };
        if said {
            self.is_asked.set(false);
        }
        // An answer to an older question says nothing about now.
        let sure = self.is_asked.get() && self.answered.get() == self.asked.get();
        let (rest, dead) = match sure {
            true if self.times.get() == LET_GO => (SURE_QUIET_S, SURE_DEAD_S),
            true => (SURE_QUIET_S, DEAD_S[makes as usize]),
            false => (QUIET_S, DEAD_S[makes as usize]),
        };
        let mut says = Silence::None;
        if quiet[1] >= dead {
            quiet = [0.0; 2];
            says = Silence::Dead;
        } else if quiet[0] >= rest && self.times.get() < LET_GO {
            quiet[0] = 0.0;
            self.is_asked.set(false);
            self.times.set(self.times.get() + 1);
            self.let_go.set(self.sent.get());
            says = Silence::LetGo;
        }
        self.quiet.set(quiet);
        let next = self.done.get().max(self.let_go.get()) + 1;
        let slow = || now - self.sent_at[next as usize % KEPT].get() > SLOW_CARD;
        self.waits.set(self.awaited() > 0 && (self.waits.get() || slow()));
        says
    }

    /// After `pass`: the number of a question that the browser should be asked now, if any.
    pub fn asks(&self) -> Option<u64> {
        if self.patient.get() || self.is_asked.get() || self.quiet.get()[0] < ASK_S {
            return None;
        }
        self.is_asked.set(true);
        self.asked.set(self.asked.get() + 1);
        Some(self.asked.get())
    }

    /// The browser has answered this question.
    pub fn answers(&self, question: u64) {
        self.answered.set(self.answered.get().max(question));
    }

    /// The page was away. What was under way may never be reported, so nobody waits for it, and the silence begins anew. The next
    /// report counts for all of them.
    pub fn forget(&self) {
        self.let_go.set(self.sent.get());
        self.times.set(0);
        self.quiet.set([0.0; 2]);
        self.is_asked.set(false);
        self.waits.set(false);
    }

    /// From now on only the long times count.
    pub fn be_patient(&self) {
        self.patient.set(true);
    }

    /// When we heard that a recent picture was finished, on the `performance.now()` clock.
    pub fn done_at(&self, n: u64) -> f64 {
        self.done_at[n as usize % KEPT].get()
    }

    pub fn sent_at(&self, n: u64) -> f64 {
        self.sent_at[n as usize % KEPT].get()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A card that takes `takes` frames for each picture and never reports those in `lost`. Returns the frames in
    /// which a picture went out, and what was said when.
    fn play(frames: u64, most: u64, takes: u64, lost: impl Fn(u64) -> bool, signs: impl Fn(u64) -> u64, makes: bool) -> (Vec<u64>, Vec<(u64, Silence)>) {
        asked(frames, most, takes, lost, signs, makes, |_| None)
    }

    /// The same with a browser that answers a question from this frame after so many frames, or never.
    fn asked(frames: u64, most: u64, takes: u64, lost: impl Fn(u64) -> bool, signs: impl Fn(u64) -> u64, makes: bool, answer: impl Fn(u64) -> Option<u64>) -> (Vec<u64>, Vec<(u64, Silence)>) {
        let mut open: Vec<(u64, u64)> = Vec::new();
        let (r, dt) = (Reports::default(), 1.0 / 60.0);
        let (mut due, mut out, mut said) = (Vec::new(), Vec::new(), Vec::new());
        for f in 0..frames {
            let now = f as f64 * dt * 1000.0;
            due.retain(|&(at, n, place)| {
                if at <= f && !lost(n) {
                    r.finished(place, now);
                    assert!(r.done() >= n);
                }
                at > f
            });
            open.retain(|&(at, question)| {
                if at <= f {
                    r.answers(question);
                }
                at > f
            });
            let s = r.pass(dt as f32, signs(f), makes, now);
            if let (Some(question), Some(wait)) = (r.asks(), answer(f)) {
                open.push((f + wait, question));
            }
            if s != Silence::None {
                said.push((f, s));
            }
            if s == Silence::Dead {
                break;
            }
            if r.has_room(most) {
                let (n, place) = r.send(now);
                due.push((f + takes, n, place));
                out.push(f);
            }
            assert!(r.in_flight() <= most + LET_GO as u64);
        }
        (out, said)
    }

    #[test]
    fn a_card_that_reports_is_never_doubted() {
        for (most, takes) in [(1, 1), (1, 9), (4, 1), (4, 6), (1, 170)] {
            let (out, said) = play(3000, most, takes, |_| false, |_| 0, false);
            assert!(said.is_empty(), "{most} {takes}: {said:?}");
            assert!(out.len() as u64 >= 3000 / (takes + 1), "{most} {takes}: {}", out.len());
        }
    }

    /// The one that was seen: the first picture's report never comes, and the card is well.
    #[test]
    fn a_lost_report_costs_three_seconds_and_no_more() {
        for (most, lost) in [(1, 1), (1, 40), (4, 1)] {
            let (out, said) = play(3000, most, 2, |n| n == lost, |_| 0, false);
            let longest = out.windows(2).map(|w| w[1] - w[0]).max().unwrap();
            // With four under way the next report speaks for the lost one, and nobody notices.
            assert!(if most == 1 { (180..185).contains(&longest) } else { longest < 5 }, "{most} {lost}: {longest}");
            assert_eq!(said.len(), usize::from(most == 1), "{said:?}");
            assert!(out.last().unwrap() + 5 > 3000, "it goes on to the end");
        }
    }

    #[test]
    fn a_dead_card_gets_three_more_pictures_and_is_given_up() {
        for (makes, frames) in [(false, 595..610), (true, 1495..1510)] {
            let (out, said) = play(3000, 1, 2, |n| n >= 5, |_| 0, makes);
            let (last, more) = said.split_last().unwrap();
            assert!(last.1 == Silence::Dead && more.iter().all(|s| s.1 == Silence::LetGo), "{said:?}");
            assert!(more.len() == 3 && more.iter().map(|s| s.0).eq(out[5..].iter().copied()), "{said:?} {out:?}");
            assert!(frames.contains(&(last.0 - out[4])), "{last:?}");
        }
    }

    /// The browser answers and the card doesn't, whether shaders are being made or not.
    #[test]
    fn a_browser_that_answers_makes_it_quick() {
        for (makes, wait) in [(false, 1), (true, 1), (true, 30)] {
            let (out, said) = asked(3000, 1, 2, |n| n >= 5, |_| 0, makes, |_| Some(wait));
            let (last, more) = said.split_last().unwrap();
            assert!(last.1 == Silence::Dead && more.len() == 3, "{said:?}");
            assert!((295..310).contains(&(last.0 - out[4])), "{said:?} {out:?}");
            // One lost report, and three in a row, on a card that is well.
            for row in 1..=3 {
                let (out, said) = asked(3000, 1, 2, |n| (5..5 + row).contains(&n), |_| 0, makes, |_| Some(wait));
                assert!(said.len() as u64 == row && said.iter().all(|s| s.1 == Silence::LetGo), "{said:?}");
                assert!(out.windows(2).all(|w| w[1] - w[0] < 80) && out.last().unwrap() + 5 > 3000);
            }
        }
    }

    /// The browser is as busy as the card: it answers late, or answered only before it got busy.
    #[test]
    fn a_browser_that_is_busy_too_gets_the_long_times() {
        for (makes, frames) in [(false, 595..610), (true, 1495..1510)] {
            for quiet_from in [0, 60, 150, 200] {
                let answer = |f| (f < quiet_from).then_some(1);
                let (out, said) = asked(3000, 1, 2, |n| n >= 5, |_| 0, makes, answer);
                assert!(frames.contains(&(said.last().unwrap().0 - out[4])), "{makes} {quiet_from}: {said:?}");
            }
        }
    }

    /// A weak card that needs 4 s for each picture is slow and not silent.
    #[test]
    fn a_slow_card_is_kept_though_the_browser_answers() {
        for takes in [60, 120, 240] {
            let (_, said) = asked(9000, 1, takes, |_| false, |_| 0, false, |_| Some(1));
            assert!(said.iter().all(|s| s.1 == Silence::LetGo), "{takes}: {said:?}");
        }
    }

    #[test]
    fn once_given_up_it_has_the_long_times() {
        let r = Reports::default();
        r.be_patient();
        r.send(0.0);
        let mut seconds = 0.0;
        while r.pass(0.1, 0, false, 5000.0) != Silence::Dead {
            assert_eq!(r.asks(), None);
            seconds += 0.1;
        }
        assert!((9.8..10.2).contains(&seconds), "{seconds}");
    }

    /// A slow computer makes one shader after the other, each for 20 s. Its card isn't taken away.
    #[test]
    fn a_busy_card_is_not_given_up() {
        let (_, said) = play(9000, 1, 2, |n| n >= 5, |f| f / 1200, true);
        assert_eq!(said.iter().map(|s| s.1).collect::<Vec<_>>(), [Silence::LetGo; 3], "{said:?}");
    }

    /// The page was away, and what was under way is never reported. The next picture goes out at once, while the world loads and only
    /// one may be under way, and in flight.
    #[test]
    fn after_a_sleep_nobody_waits_for_what_was_under_way() {
        for most in [1, 4] {
            let r = Reports::default();
            for _ in 0..most {
                r.send(0.0);
            }
            assert!(!r.has_room(most));
            r.pass(0.1, 0, false, 28_000.0);
            r.forget();
            assert_eq!(r.pass(0.016, 0, false, 28_016.0), Silence::None);
            assert!(r.has_room(most), "{most}");
            let (_, place) = r.send(28_016.0);
            r.finished(place, 28_030.0);
            assert!(r.in_flight() == 0 && r.has_room(most), "and its report counts for all before it");
        }
    }

    /// Two in a row, and three.
    #[test]
    fn a_card_that_draws_is_not_given_up_for_a_few_lost_reports() {
        for row in 2..=3 {
            let (out, said) = play(3000, 1, 2, |n| (5..5 + row).contains(&n), |_| 0, false);
            assert_eq!(said.len() as u64, row);
            assert!(said.iter().all(|s| s.1 == Silence::LetGo), "{said:?}");
            assert!(out.windows(2).all(|w| w[1] - w[0] < 185) && out.last().unwrap() + 5 > 3000);
        }
    }

    /// Cards of all kinds that work, with a report lost now and then: no gap is longer than 3 s.
    #[test]
    fn whatever_is_lost_the_pictures_go_on() {
        let mut seed = 1u64;
        let mut dice = |n: u64| {
            seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
            (seed >> 33) % n
        };
        for run in 0..2000 {
            let (most, takes, salt) = (1 + dice(4), 1 + dice(12), dice(1 << 20));
            // Never more than two in a row.
            let lost = |n: u64| (n + salt) % 37 == 5 || (n + salt) % 101 == 6;
            let (out, said) = play(3000, most, takes, lost, |_| 0, false);
            assert!(said.iter().all(|s| s.1 == Silence::LetGo), "{run}: {said:?}");
            assert!(out.windows(2).all(|w| w[1] - w[0] < 200), "{run}: {most} {takes}");
        }
    }

    /// The report that everybody had given up comes after all, late.
    #[test]
    fn a_late_report_counts_for_its_own_picture() {
        let r = Reports::default();
        let (_, first) = r.send(0.0);
        let mut said = Silence::None;
        while said == Silence::None {
            said = r.pass(0.1, 0, false, 5000.0);
        }
        assert!(said == Silence::LetGo && r.has_room(1) && r.in_flight() == 1);
        let (two, second) = r.send(5000.0);
        assert!(!r.has_room(1));
        assert_eq!(r.finished(first, 5010.0), 5010.0);
        assert!(r.done() == 1 && r.in_flight() == 1 && !r.has_room(1), "the second one is still under way");
        assert_eq!(r.finished(second, 5020.0), 20.0);
        assert!(r.done() == two && r.has_room(1));
        assert_eq!(r.finished(first, 5030.0), 0.0, "and once more changes nothing");
        assert_eq!((r.done(), r.done_at(2), r.sent_at(2)), (2, 5020.0, 5000.0));
        // And the other way round: a later one speaks for all before it.
        let (places, n) = ([0; 3].map(|_| r.send(6000.0).1), r.done() + 3);
        r.finished(places[2], 6010.0);
        assert!(r.done() == n && r.in_flight() == 0);
    }
}
