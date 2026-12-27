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

/// In flight only one thing counts: whether pictures come. A worker may answer, and get its frames, and draw nothing all the same, or it
/// may say nothing at all. After so many milliseconds without a picture it is asked to draw at once, the player is told, and the page
/// is loaded again.
const ASK_MS: f64 = 3_000.0;
pub const TELL_S: f64 = 5.0;
const ANEW_MS: f64 = 20_000.0;
/// If the card has finished a shader or a picture within so many milliseconds, it may still come right. But not for longer than this: a
/// phone without helpers needs 40 s for the first shaders, and draws nothing meanwhile.
const QUIET_MS: f64 = 10_000.0;
const BUSY_MS: f64 = 60_000.0;
/// The same for a card that was opened anew and hasn't drawn yet: it makes its shaders again. As long as opening it may take.
const REMADE_MS: f64 = 30_000.0;
/// It flies again once so many pictures have come. One alone may be the answer to being asked, and then it stands as before.
const GOES_ON: f64 = 5.0;
/// Of a longer time between two looks only this counts: the page itself had a pause.
const PAUSE_MS: f64 = 1_000.0;
/// A phone may put the drawing worker to sleep behind another program and never wake it: no timer, no message, no frame, and no error,
/// while the page goes on. An iPhone 13 did it in 2 of 32 returns on 2026-12-27. So whoever comes back asks at once and each second. If
/// nothing is heard and no picture comes for so long in view, only a new load helps.
const WAKE_MS: f64 = 5_000.0;
/// The same for a worker that may only be busy.
const WAKE_BUSY_MS: f64 = 20_000.0;
const EACH_MS: f64 = 1_000.0;
/// It may live on for a moment and hang only then, in its first call to a card that slept too. So all this time after a return counts, and
/// each sign of life only begins the wait anew.
const SOON_MS: f64 = 10_000.0;
/// So long without a look is a return too, if the browser didn't say that the page was hidden.
const AWAY_MS: f64 = 5_000.0;

/// What the page sees of a flight at one look.
#[derive(Clone, Copy, Debug, Default)]
pub struct Flight {
    /// The time of day in milliseconds.
    pub at: f64,
    /// Pictures that were really sent to the card. The browser's frames don't tell: each may be left out.
    pub drawn: f64,
    /// See [`Seen::signs`].
    pub signs: f64,
    /// Questions that the worker has heard.
    pub heard: f64,
    /// How often the page came back into view.
    pub returns: u32,
    /// Whatever only an awake worker changes: frames, finished work, bytes sent to the card.
    pub life: f64,
    /// It said last that a shader is under way: it may be waiting for that and hear nothing meanwhile.
    pub busy: bool,
    /// Somebody could fly already on this page. The first load does more at once than any flight.
    pub flew: bool,
    /// The card is being opened anew, or was and hasn't drawn since. That is a cure already under way, which nobody should cut short.
    pub remakes: bool,
    /// How often the worker has said that after a return neither the card nor a new device draws. Then nobody waits any longer.
    pub silent: u32,
    /// There is a worker that should hear.
    pub runs: bool,
    /// Somebody can fly, and the card isn't being opened again: that has a time of its own.
    pub flies: bool,
    pub hidden: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cure {
    Nothing,
    /// The worker should draw now, without waiting for the browser.
    Ask,
    /// The page has to load itself again.
    Anew,
    /// The same, because the worker didn't wake up after a return.
    Wake,
}

/// Whether pictures come in flight.
#[derive(Debug, Default)]
pub struct Pictures {
    last: Flight,
    /// Pictures there were when it was last well.
    well: f64,
    /// Milliseconds since the last picture, and since the last sign of the card.
    still: f64,
    quiet: f64,
    asked: bool,
    over: bool,
    /// Soon after a return: milliseconds in view without any sign, and the pictures, the questions heard and the signs of life until then.
    wakes: Option<(f64, [f64; 3])>,
    /// Milliseconds in view since the last return.
    back: Option<f64>,
    /// Milliseconds since the worker was last asked, and whether it is to be asked now.
    since: f64,
    asks: bool,
}

impl Pictures {
    /// Seconds without a picture, for the player. A card that comes back has a word of its own.
    pub fn stands(&self) -> f64 {
        if self.last.remakes { 0.0 } else { self.still / 1000.0 }
    }

    /// Whether the worker should be asked now whether it is there, and how the card does: `signs` else only changes with a picture.
    pub fn asks(&self) -> bool {
        self.asks
    }

    pub fn look(&mut self, now: Flight) -> Cure {
        let last = std::mem::replace(&mut self.last, now);
        let gap = now.at - last.at;
        let passed = gap.clamp(0.0, PAUSE_MS);
        let is_back = last.at > 0.0 && (now.returns != last.returns || last.hidden || gap >= AWAY_MS);
        // The first standstill begins with the last picture, so while they come each look finds more and nothing adds up.
        let goes_on = now.drawn - self.well >= if self.still == 0.0 { 1.0 } else { GOES_ON };
        if !now.flies || now.hidden || goes_on || is_back {
            *self = Pictures {
                last: now,
                well: now.drawn,
                wakes: self.wakes,
                since: self.since,
                back: self.back,
                // Behind the menu nothing else would remember that it is on its way already.
                over: self.over && !goes_on && !is_back,
                ..Default::default()
            };
        } else {
            self.still += passed;
            self.quiet = if now.signs == last.signs { self.quiet + passed } else { 0.0 };
        }
        self.since += passed;
        self.back = if is_back { Some(0.0) } else { self.back.map(|ms| ms + passed) };
        let is_silent = now.silent != last.silent && now.flew && self.back.is_some();
        let signs = [now.drawn, now.heard, now.life];
        self.wakes = if now.hidden || !now.runs {
            None
        } else if is_back {
            self.since = EACH_MS;
            Some((0.0, signs))
        } else {
            let is_soon = self.back.is_some_and(|ms| ms < SOON_MS);
            let next = self.wakes.map(|(ms, then)| if then == signs { (ms + passed, then) } else { (0.0, signs) });
            next.filter(|(ms, _)| *ms > 0.0 || is_soon)
        };
        self.asks = (self.wakes.is_some() || self.still >= ASK_MS) && self.since >= EACH_MS;
        if self.asks {
            self.since = 0.0;
        }
        if self.over {
            return Cure::Nothing;
        }
        let patience = if now.busy || now.remakes || !now.flew { WAKE_BUSY_MS } else { WAKE_MS };
        if self.wakes.is_some_and(|(ms, _)| ms >= patience) || is_silent && now.runs && !now.hidden {
            self.over = true;
            return Cure::Wake;
        }
        let limit = if now.remakes { REMADE_MS } else { ANEW_MS };
        if self.still >= limit && (self.quiet >= QUIET_MS || self.still >= BUSY_MS) {
            self.over = true;
            return Cure::Anew;
        }
        if self.still >= ASK_MS && !self.asked {
            self.asked = true;
            return Cure::Ask;
        }
        Cure::Nothing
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

    /// Looks at a flight in which `see` says what the page sees at each second. When came each cure, in seconds?
    fn cures(seconds: usize, mut see: impl FnMut(f64) -> Flight) -> Vec<(f64, Cure)> {
        let (mut pictures, mut came) = (Pictures::default(), Vec::new());
        for i in 0..seconds * A_SECOND {
            let s = i as f64 / A_SECOND as f64;
            let seen = see(s);
            let cure = pictures.look(Flight { at: s * 1000.0 + seen.at, ..seen });
            if cure != Cure::Nothing {
                came.push((s, cure));
            }
        }
        came
    }
    fn at_second(cures: &[(f64, Cure)]) -> Vec<(i32, Cure)> {
        cures.iter().map(|(s, c)| (s.round() as i32, *c)).collect()
    }
    /// It flew for 10 s, and from then on no picture comes.
    fn stopped(s: f64) -> Flight {
        Flight {
            at: 0.0,
            drawn: s.min(10.0) * 60.0,
            signs: s.min(10.0),
            flies: true,
            runs: true,
            flew: true,
            ..Default::default()
        }
    }

    #[test]
    fn a_flight_without_pictures_is_mended_whatever_the_worker_answers() {
        // That is how an iPhone 13 stood still on 2026-12-27: no error, no word, and the page itself went on.
        let all = cures(60, stopped);
        assert_eq!(at_second(&all), [(13, Cure::Ask), (30, Cure::Anew)]);
        // The rule before this one saw two of the three ways in which that can be, and said nothing: a worker that doesn't answer at all,
        // and one that gets its frames and leaves every picture out. The third, answers without frames, it knew, but not while loading.
        let before = |frames: bool, answers: bool, loading: bool| {
            let (mut watch, mut n) = (Watch::default(), 0.0);
            (0..50 * A_SECOND).any(|i| {
                let s = i as f64 / A_SECOND as f64;
                let beat = if frames || s < 10.0 { 60.0 * s + 1.0 } else { 600.0 };
                let next = watch.look(Seen { at: s * 1000.0, beat, answers: n, loading, ..Default::default() });
                n += (next == Next::Ask && answers) as u32 as f64;
                next == Next::Lost
            })
        };
        assert!(!before(false, false, false), "no answer");
        assert!(!before(true, true, false), "frames without pictures");
        assert!(!before(false, true, true), "answers without frames, while it still says that it is loading");
        assert!(before(false, true, false));
        // Busy for 10 s, and then it goes on.
        let busy = |s: f64| Flight { drawn: if s < 20.0 { stopped(s).drawn } else { 60.0 * s }, ..stopped(s) };
        assert_eq!(at_second(&cures(60, busy)), [(13, Cure::Ask)]);
        // Each time that is `Anew` only once: the page loads again, or says why it can't.
        assert_eq!(cures(60, |s| Flight { drawn: s * 2.0, ..stopped(s) }), []);
    }

    #[test]
    fn only_pictures_that_go_on_a_look_away_or_a_locked_phone_begin_it_anew() {
        let more = |n: f64| move |s: f64| Flight { drawn: stopped(s).drawn + if s < 18.0 { 0.0 } else { n }, ..stopped(s) };
        // One picture is what it was asked for. Then it stands as before.
        assert_eq!(at_second(&cures(60, more(1.0))), [(13, Cure::Ask), (30, Cure::Anew)]);
        assert_eq!(at_second(&cures(60, more(9.0))), [(13, Cure::Ask), (21, Cure::Ask), (38, Cure::Anew)]);
        // This worker is awake after a return: it hears what it is asked.
        let away = |s: f64| Flight { hidden: (12.0..40.0).contains(&s), heard: s, ..stopped(s) };
        assert_eq!(at_second(&cures(90, away)), [(43, Cure::Ask), (60, Cure::Anew)]);
        // Timers stand while a phone is locked: the pause between two looks isn't the worker's.
        let locked = |s: f64| Flight { at: if s < 12.0 { 0.0 } else { 600_000.0 }, heard: s, ..stopped(s) };
        assert_eq!(at_second(&cures(60, locked)), [(15, Cure::Ask), (32, Cure::Anew)]);
        assert_eq!(cures(60, |s| Flight { flies: false, ..stopped(s) }), []);
    }

    #[test]
    fn a_worker_that_never_wakes_after_a_return_is_given_five_seconds_in_view() {
        // Away for 28 s, once with the page asleep as well. From then on nothing is heard and nothing drawn, and the page doesn't know why.
        let asleep = |s: f64| Flight { returns: (s >= 12.0) as u32, ..stopped(s.min(9.0)) };
        let locked = |s: f64| Flight { at: if s < 12.0 { 0.0 } else { 28_000.0 }, returns: 0, ..asleep(s) };
        let behind = |s: f64| Flight { hidden: (4.0..12.0).contains(&s), ..asleep(s) };
        let in_menu = |s: f64| Flight { flies: false, ..asleep(s) };
        for (name, see) in [("returned", &asleep as &dyn Fn(f64) -> Flight), ("locked", &locked), ("behind", &behind), ("menu", &in_menu)] {
            let all: Vec<_> = at_second(&cures(60, see)).into_iter().filter(|(s, c)| *s >= 13 && *c != Cure::Ask).collect();
            assert_eq!(all, [(17, Cure::Wake)], "{name}");
        }
        // It hears what it is asked: awake, and then the other rule counts.
        let hears = |s: f64| Flight { heard: (s - 13.0).max(0.0).floor(), ..asleep(s) };
        assert!(!cures(60, hears).iter().any(|(_, c)| *c == Cure::Wake));
        assert_eq!(cures(60, hears).last().map(|c| (c.0.round() as i32, c.1)), Some((32, Cure::Anew)));
        let draws = |s: f64| Flight { drawn: 60.0 * (s - (s - 9.0).clamp(0.0, 7.0)), ..asleep(s) };
        assert!(!cures(60, draws).iter().any(|(_, c)| *c == Cure::Wake));
        // It hears nothing, but a shader is under way, or it is the first load: then it gets 20 s. And whatever it still does says that it's awake.
        let wakes = |more: &dyn Fn(f64) -> Flight| cures(60, more).iter().find(|c| c.1 == Cure::Wake).map(|c| c.0.round() as i32);
        assert_eq!(wakes(&|s| Flight { busy: true, ..asleep(s) }), Some(32));
        assert_eq!(wakes(&|s| Flight { flew: false, flies: false, ..asleep(s) }), Some(32));
        assert_eq!(wakes(&|s| Flight { life: s.min(14.0), ..asleep(s) }), Some(19));
        // It wakes up, but only to say that the card gives no answer: then at once, unless nobody could fly yet or nobody was away.
        let says = |at: f64| move |s: f64| Flight { heard: s, silent: (s >= at) as u32, returns: (s >= 12.0) as u32, ..stopped(s.max(1.0)) };
        assert_eq!(wakes(&says(14.0)), Some(14));
        assert_eq!(wakes(&says(25.0)), Some(25));
        assert_eq!(wakes(&|s| Flight { returns: 0, ..says(14.0)(s) }), None);
        assert_eq!(wakes(&|s| Flight { flew: false, ..says(14.0)(s) }), None);
        // It wakes up, draws or hears for a moment, and hangs then: that is a phone's card that never answers a call.
        assert_eq!(wakes(&|s| Flight { drawn: 540.0 + 60.0 * (s.clamp(12.0, 14.0) - 12.0), ..asleep(s) }), Some(19));
        assert_eq!(wakes(&|s| Flight { heard: (s >= 16.0) as u32 as f64, ..asleep(s) }), Some(21));
        // Later than that it is no matter of the return any more.
        assert_eq!(wakes(&|s| Flight { drawn: 540.0 + 60.0 * (s.clamp(12.0, 24.0) - 12.0), ..asleep(s) }), None);
        // Gone again before the five seconds are over: they begin anew at the next return.
        let twice = |s: f64| Flight { returns: (s >= 12.0) as u32 + (s >= 20.0) as u32, hidden: (15.0..20.0).contains(&s), ..asleep(s) };
        let all: Vec<_> = at_second(&cures(60, twice)).into_iter().filter(|c| c.1 == Cure::Wake).collect();
        assert_eq!(all, [(25, Cure::Wake)]);
        // Asked at once, and then each second.
        let (mut pictures, mut asked) = (Pictures::default(), Vec::new());
        for i in 0..17 * A_SECOND {
            let s = i as f64 / A_SECOND as f64;
            pictures.look(Flight { at: s * 1000.0, ..asleep(s) });
            if pictures.asks() && s >= 12.0 {
                asked.push(s);
            }
        }
        assert_eq!(asked, [12.0, 13.0, 14.0, 15.0, 16.0]);
        // The rule before this one waited for answers, so it waited for ever.
        let mut watch = Watch::default();
        assert!((0..300 * A_SECOND).all(|i| {
            let s = i as f64 / A_SECOND as f64;
            watch.look(Seen { at: s * 1000.0, beat: s.min(9.0) * 60.0 + 1.0, ..Default::default() }) != Next::Lost
        }));
    }

    #[test]
    fn a_card_that_is_opened_anew_after_a_return_is_left_to_it() {
        // Back at 12 s. The worker hears, but the card says nothing for 3 s. A new one is open at 19 s, and draws once its shaders are made.
        let anew = |draws: f64| move |s: f64| Flight {
            drawn: 540.0 + 60.0 * (s - draws).max(0.0),
            heard: s.floor(),
            returns: (s >= 12.0) as u32,
            flies: !(15.0..19.0).contains(&s),
            remakes: (15.0..draws + 0.1).contains(&s),
            ..stopped(9.0)
        };
        let after = |see: &dyn Fn(f64) -> Flight| at_second(&cures(90, see)).into_iter().filter(|c| c.0 > 14 && c.1 != Cure::Ask).collect::<Vec<_>>();
        assert_eq!(after(&anew(40.0)), []);
        assert_eq!(after(&anew(1e9)), [(49, Cure::Anew)], "but not for ever");
        // The new device draws nothing either, says the worker.
        assert_eq!(after(&|s| Flight { silent: (s >= 24.0) as u32, ..anew(1e9)(s) }), [(24, Cure::Wake)]);
        // The worker may be blocked for a while meanwhile. After 20 s without a sign it hangs in there.
        let blocked = |until: f64| move |s: f64| Flight { heard: if s < until { s.min(15.0).floor() } else { s.floor() }, ..anew(38.0)(s) };
        assert_eq!(after(&blocked(30.0)), []);
        assert_eq!(after(&blocked(1e9)), [(35, Cure::Wake)]);
        // The player isn't told of a standstill meanwhile.
        let mut pictures = Pictures::default();
        for i in 0..38 * A_SECOND {
            let s = i as f64 / A_SECOND as f64;
            pictures.look(Flight { at: s * 1000.0, ..anew(40.0)(s) });
            assert!(s < 15.0 || pictures.stands() == 0.0, "{s}");
        }
    }

    #[test]
    fn a_card_that_still_makes_something_gets_longer_but_not_for_ever() {
        let busy = |until: f64| move |s: f64| Flight { signs: (s.min(until) / 4.0).floor(), ..stopped(s) };
        assert_eq!(at_second(&cures(90, busy(24.0))), [(13, Cure::Ask), (34, Cure::Anew)]);
        assert_eq!(at_second(&cures(90, busy(1e9))), [(13, Cure::Ask), (70, Cure::Anew)]);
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
