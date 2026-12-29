//! Steers what a frame costs, so gently that nobody sees it.
//!
//! Only the picture's size goes by time. The shapes don't: how much detail fits is reckoned by the
//! streamer, with one number for land and copies of models. A late frame now and then is better
//! than a world that keeps changing its shapes.

/// The smallest the picture gets, as a part of the screen's width and height.
pub const SMALLEST: f32 = 0.7;
/// The most that its size changes at once, down and up. Once a second.
const SMALLER: f32 = 0.05;
const LARGER: f32 = 0.02;
/// A zone may let the picture get smaller than `SMALLEST` where that isn't enough: `Pace::may_go_to`. Then a frame may take so
/// much longer than the usual aim, 8.7 ms and not 6, which is 93 to 97 pictures a second on an M5 Max. It goes no further down than
/// that needs: with 8 ms a street that had 103 at `SMALLEST` lost sharpness and won nothing.
const SOFTER: f32 = 1.45;
/// Down there it changes by so much at once, since every dot is larger.
const FINE: f32 = 0.02;
/// Seconds between two such steps on the way back, for whoever has left that zone.
const BACK: f32 = 0.25;
/// Seconds that the smallest picture may take too long before the canvas itself gets smaller.
const STUCK: u32 = 3;
/// No canvas gets smaller than so many pixels because of time.
const FEWEST_PIXELS: f64 = 1_000_000.0;
/// The browser's word that a frame is done comes so many milliseconds late, at the quickest. On a
/// busy M5 Max it was 1.2 to 2.1 in every view, light and heavy.
const WORD: f32 = 1.5;
/// One beat of the screen in so many may go without a picture, or the card can't keep up.
const LEFT_OUT: f32 = 0.04;
/// Pictures under way at the card, and only so many for a second when each waited longer than so many beats there.
/// After a hitch the line would stay, since a card with little to spare goes only just fast enough.
const AHEAD: [u64; 2] = [3, 2];
const LONG: f32 = 1.6;
/// A picture this small has to take less than this part of the time that the whole one took. If not, its size isn't
/// what keeps the card busy, and the whole one is drawn again for so many seconds, at first and at the most.
const SMALL: f32 = 0.86;
const HELPS: f32 = 0.95;
const RESTS: [u32; 2] = [60, 960];
/// Seconds that it may go on so before the picture gives way.
const PATIENCE: u32 = 3;
/// Seconds that it keeps up before a larger picture is tried, at first and at the most.
const TRIES: [u32; 2] = [5, 160];
/// So many frames are judged together.
const FRAMES: u32 = 60;

/// Where so many pictures a second are to be held: the smallest and the first picture, how much it may give way in a second,
/// and the fewest frames that are judged together. A phone starts in the middle, for a whole picture may take it 140 ms.
const HELD_SMALLEST: f32 = 0.5;
const HELD_FIRST: f32 = 0.7;
/// Dots for each of the page's own, each way, that a sharper picture keeps in the slowest place. With 1.0 a town of lit windows had
/// 27 pictures a second in its worst second on an iPhone 13.
const HELD_DOTS: f32 = 0.8;
const HELD_SMALLER: f32 = 0.1;
const HELD_FRAMES: u32 = 8;
/// It is judged so often, in seconds. With less than this part of the pictures to be held (32 where it is 36) it falls at once and far,
/// else only after two such times in a row, and it rises one step after so many in which there was room.
const HELD_TIME: f32 = 0.5;
const HELD_LATE: f32 = 0.89;
const HELD_LARGER: f32 = 0.05;
const HELD_CALM: u32 = 6;
/// A picture that takes twice as long as it may gets this power of a half of its width: 0.5 if all of its time went by its size, more
/// since some of it never does. An iPhone 13 needed six seconds in a forest with 0.5 and small steps.
const HELD_POWER: f32 = 0.75;
/// This part of the time between two pictures is the card's. The rest is for a frame that takes longer than the others.
const HELD_SHARE: f64 = 0.85;

/// The window's size, or one of the same shape with at most so many pixels.
pub fn within((width, height): (u32, u32), pixels: f64) -> (u32, u32) {
    let part = (pixels / (width as f64 * height as f64)).sqrt();
    if part >= 1.0 {
        return (width, height);
    }
    let less = |n: u32| ((n as f64 * part) as u32).max(1);
    (less(width), less(height))
}

/// A beat of the screen comes this many milliseconds early or late.
const JITTER: f64 = 3.0;

/// Further than this from the engine's own clock, in milliseconds, a frame's time is wrong.
const ASTRAY: f64 = 250.0;

/// When this frame is, by the browser, or by our own clock if the browser's has gone astray, as it may after a phone slept. Ours
/// never goes back. Whatever counts by a frame's time would stand still until that is as late as before: the pictures, and also
/// the seconds after which a card that says nothing counts as lost.
pub fn frame_time(raf: f64, now: f64) -> f64 {
    if (raf - now).abs() > ASTRAY { now } else { raf }
}

/// Does this beat of the screen get a picture? `last`: when the last picture was drawn, both in milliseconds. `most`: so
/// many a second are enough, 0 for all there can be. A phone that draws 45 one second and 25 the next looks worse than
/// one that always draws 30, and it gets hot. A beat without room for a picture doesn't count, so the next one is due.
/// A clock that was put back, as after a phone slept, would leave out every picture until it is as late again: then too.
pub fn is_due(now: f64, last: f64, most: f64) -> bool {
    most <= 0.0 || now < last || now - last > 1000.0 / most - JITTER
}

/// Steers by the time that frames take on the card. Many are judged together, by the quickest:
/// other programs share the card, and a frame that waits for them says nothing about what we draw.
/// Between giving way and coming back lies a wide band where nothing changes.
pub struct Pace {
    /// Milliseconds; 0 for no limit.
    aim: f32,
    /// The picture's width and height, as a part of the screen's.
    pub part: f32,
    pub smallest: f32,
    /// How small it may get here.
    floor: f32,
    /// It holds so many pictures a second, see `held`, and doesn't just give way to what takes too long. The smallest it gets then.
    holds: Option<f32>,
    /// The times of the frames that are judged together, where the one in the middle counts.
    times: Vec<f32>,
    /// Seconds between the pictures that are judged together, where so many a second are held.
    gaps: Vec<f32>,
    quickest: f32,
    frames: u32,
    seconds: f32,
    /// Seconds in a row that the smallest picture took too long.
    stuck: u32,
    /// Frames numbered below this were drawn before the last change.
    since: u64,
    /// Beats of the screen in this second, and those that got no picture, for whoever goes by them: see `beat`.
    beats: Option<[u32; 2]>,
    /// So many pictures may be under way at the card, for whoever goes by beats.
    pub ahead: u64,
    /// Milliseconds from sending to done.
    waited: Vec<f32>,
    /// Beats that a whole picture took of the card when it began to give way.
    whole: f32,
    /// Seconds for which it stays whole, and how many it will be the next time.
    rest: [u32; 2],
    /// Seconds in a row that the card couldn't keep up, and that it could.
    slow: u32,
    calm: u32,
    /// So long it has to keep up before a larger picture is tried, and whether the last change was such a try.
    wait: u32,
    tried: bool,
}

impl Pace {
    /// The largest picture that lets the card draw so many a second. The quickest of many frames says what they cost at
    /// best, and on a phone that is far from what one gets. So here half of them have to be in time. `density`: pixels for one of
    /// the page's own in a whole picture. It never gets fewer than one for each, and begins there: more is sharper and no more than that.
    pub fn held(fps: f64, density: f32) -> Self {
        let sharp = density >= 1.0;
        let least = if sharp { (HELD_DOTS / density).max(HELD_SMALLEST) } else { HELD_SMALLEST };
        let first = if sharp { (1.0 / density).max(HELD_SMALLEST) } else { HELD_FIRST };
        Pace {
            part: first,
            smallest: first,
            holds: Some(least),
            ..Pace::new((1000.0 / fps * HELD_SHARE) as f32)
        }
    }

    pub fn new(aim: f32) -> Self {
        Pace {
            holds: None,
            times: Vec::new(),
            gaps: Vec::new(),
            aim,
            part: 1.0,
            smallest: 1.0,
            floor: SMALLEST,
            quickest: f32::INFINITY,
            frames: 0,
            seconds: 0.0,
            stuck: 0,
            since: 0,
            beats: None,
            ahead: AHEAD[0],
            waited: Vec::new(),
            whole: 0.0,
            rest: [0, RESTS[0]],
            slow: 0,
            calm: 0,
            wait: TRIES[0],
            tried: false,
        }
    }
    /// How small the picture may get in the zone that one is in, or None for as small as anywhere. A phone, which holds its
    /// pictures a second, has a floor of its own.
    pub fn may_go_to(&mut self, least: Option<f32>) {
        self.floor = least.map_or(SMALLEST, |l| l.clamp(HELD_SMALLEST, SMALLEST));
    }
    /// One is somewhere else at once, and sees another picture anyway.
    pub fn jumped(&mut self, next: u64) {
        if self.is_too_small() {
            self.part = self.floor;
            self.begins_anew(next);
        }
    }
    fn is_too_small(&self) -> bool {
        self.holds.is_none() && self.part < self.floor
    }
    fn begins_anew(&mut self, next: u64) {
        (self.since, self.quickest, self.frames, self.seconds) = (next, f32::INFINITY, 0, 0.0);
        self.beats = self.beats.map(|_| [0; 2]);
        (self.slow, self.calm, self.tried) = (0, 0, false);
    }
    /// For a program that hears each beat of its screen, once for each. `has_room`: the card is not so far
    /// behind that this one gets no picture.
    ///
    /// A card with little to do goes slower to save power: an M5 Max at 60 pictures a second took 6 ms for
    /// 0.8 million triangles and for 7, and hardly less for a picture of half the size. So its time doesn't
    /// say how much more it could do, but a beat without a picture does. Only when they are many, and it goes on
    /// so, the picture gives way, and only as long as that helps. Later a larger one is tried, less and less often
    /// if that was too much.
    #[cfg_attr(target_arch = "wasm32", allow(dead_code))]
    pub fn beat(&mut self, has_room: bool) {
        let [all, left_out] = self.beats.get_or_insert_default();
        *all += 1;
        *left_out += !has_room as u32;
    }
    /// So many milliseconds after it was sent, a picture was done.
    pub fn waited(&mut self, ms: f32) {
        if self.beats.is_some() && self.waited.len() < 256 {
            self.waited.push(ms);
        }
    }
    /// True if most of them waited too long, on a screen with such beats.
    fn has_line(&mut self, beat: f32) -> bool {
        let half = self.waited.len() / 2;
        let is_long =
            half > 0 && *self.waited.select_nth_unstable_by(half, f32::total_cmp).1 > beat * LONG;
        self.waited.clear();
        is_long
    }
    fn follow(&mut self, [all, left_out]: [u32; 2], next: u64) {
        let was = self.part;
        let left_out = left_out as f32 / all.max(1) as f32;
        let took = 1.0 / (1.0 - left_out).max(0.01);
        self.rest[0] = self.rest[0].saturating_sub(1);
        if self.rest[0] > 0 {
            (self.slow, self.calm, self.stuck) = (0, 0, 0);
        } else if left_out > LEFT_OUT {
            (self.slow, self.calm) = (self.slow + 1, 0);
            self.stuck = if was <= SMALLEST { self.stuck + 1 } else { 0 };
            if self.slow > PATIENCE || self.tried {
                if std::mem::take(&mut self.tried) {
                    self.wait = (self.wait * 2).min(TRIES[1]);
                }
                if was == 1.0 {
                    self.whole = took;
                }
                if was < SMALL && took > self.whole * HELPS {
                    (self.part, self.slow, self.stuck, self.wait) = (1.0, 0, 0, TRIES[0]);
                    self.rest = [self.rest[1], (self.rest[1] * 2).min(RESTS[1])];
                } else {
                    self.part = if was > SMALLEST { (was - SMALLER).max(SMALLEST) } else { (was - FINE).max(self.floor) };
                }
            }
        } else {
            (self.slow, self.stuck, self.calm) = (0, 0, self.calm + 1);
            if self.tried && self.calm > PATIENCE {
                // That one was all right, and so may the next be.
                (self.tried, self.wait) = (false, TRIES[0]);
            }
            if self.part < 1.0 && !self.tried && self.calm >= self.wait {
                (self.tried, self.calm) = (true, 0);
                self.part = if was < SMALLEST { (was + FINE).min(SMALLEST) } else { (was + SMALLER).min(1.0) };
            }
        }
        self.smallest = self.smallest.min(self.part);
        if was != self.part {
            self.since = next;
        }
    }

    /// Once for every frame, `seconds` after the last. `next` is the number of the next one drawn.
    pub fn passed(&mut self, seconds: f32, next: u64) {
        self.seconds += seconds;
        if self.is_too_small() {
            // It was let get so small only for the zone it comes from.
            if self.seconds >= BACK {
                self.part = (self.part + FINE).min(self.floor);
                self.begins_anew(next);
            }
            return;
        }
        if let Some(beats) = self.beats {
            if self.seconds >= 1.0 {
                let is_long = self.has_line(self.seconds * 1000.0 / beats[0].max(1) as f32);
                self.ahead = AHEAD[usize::from(is_long)];
                (self.seconds, self.beats) = (0.0, Some([0; 2]));
                self.follow(beats, next);
            }
            return;
        }
        if let Some(least) = self.holds {
            self.gaps.push(seconds);
            if self.seconds >= HELD_TIME && self.frames >= HELD_FRAMES {
                self.hold(least, next);
            }
            return;
        }
        if self.seconds < 1.0 || self.frames < FRAMES {
            return;
        }
        let over = self.quickest / self.aim;
        (self.quickest, self.frames, self.seconds) = (f32::INFINITY, 0, 0.0);
        let was = self.part;
        self.stuck = if over > 1.15 && was <= SMALLEST {
            self.stuck + 1
        } else {
            0
        };
        if was < SMALLEST || was == SMALLEST && over > 1.05 {
            let larger = (was + FINE).min(SMALLEST);
            if over > SOFTER * 1.03 {
                self.part = (was - FINE).max(self.floor);
            } else if over * larger / was < SOFTER * 0.98 {
                // Only about half of a frame's time there goes by the picture's size.
                self.part = larger;
            }
        } else if over > 1.05 {
            // Not every part of a frame shrinks with the picture, so this never goes too far.
            let fits = self.part * (1.0 / over).sqrt();
            self.part = fits.max(self.part - SMALLER).max(SMALLEST);
        } else if self.part < 1.0 {
            let next = (self.part + LARGER).min(1.0);
            if over * (next / self.part).powi(2) < 0.92 {
                self.part = next;
            }
        }
        self.smallest = self.smallest.min(self.part);
        if was != self.part {
            self.since = next;
        }
    }

    /// Falls quickly and rises slowly. How far goes by the card's time for the frame in the middle, so what holds up only the page,
    /// or a single frame, changes nothing.
    fn hold(&mut self, least: f32, next: u64) {
        let half = self.times.len() / 2;
        let over = *self.times.select_nth_unstable_by(half, f32::total_cmp).1 / self.aim;
        // The mean of all but the longest.
        let longest = self.gaps.iter().copied().fold(0.0, f32::max);
        let mean = (self.gaps.iter().sum::<f32>() - longest) / (self.gaps.len().max(2) - 1) as f32;
        let is_late = mean * 1000.0 * HELD_LATE > self.aim / HELD_SHARE as f32;
        self.times.clear();
        self.gaps.clear();
        (self.frames, self.seconds) = (0, 0.0);
        let was = self.part;
        let larger = (was + HELD_LARGER).min(1.0);
        if over > 1.05 {
            (self.slow, self.calm) = (self.slow + 1, 0);
            if is_late {
                self.part = (was * over.powf(-HELD_POWER)).max(least);
            } else if self.slow > 1 {
                self.part = (was * over.powf(-0.5)).max(was - HELD_SMALLER).max(least);
            }
        } else if was < 1.0 && over * (larger / was).powi(2) < 0.92 {
            (self.slow, self.calm) = (0, self.calm + 1);
            if self.calm >= HELD_CALM {
                self.part = larger;
            }
        } else {
            (self.slow, self.calm) = (0, 0);
        }
        self.smallest = self.smallest.min(self.part);
        if was != self.part {
            (self.since, self.slow, self.calm) = (next, 0, 0);
        }
    }

    /// The smallest picture still takes too long on a canvas of so many pixels: how many the canvas
    /// should have instead. That is as many as the picture has now, so nobody sees the change, and
    /// the picture can give way again. Call `starts_over` with the new canvas.
    pub fn canvas(&self, pixels: f64) -> Option<f64> {
        let fewer = pixels * (SMALLEST * SMALLEST) as f64;
        (self.holds.is_none() && self.stuck >= STUCK && fewer >= FEWEST_PIXELS).then_some(fewer)
    }

    /// All of a new canvas is drawn. `next` is the number of the first frame on it.
    pub fn starts_over(&mut self, next: u64) {
        (self.part, self.stuck, self.since) = (if self.holds.is_some() { self.part } else { 1.0 }, 0, next);
        self.times.clear();
        self.gaps.clear();
        (self.quickest, self.frames, self.seconds) = (f32::INFINITY, 0, 0.0);
        self.beats = self.beats.map(|_| [0; 2]);
        (self.slow, self.calm, self.tried) = (0, 0, false);
    }

    /// The same by our own clock, from a frame's start on the card to the word that it's done.
    pub fn answered(&mut self, frame: u64, ms: f32) {
        if self.beats.is_some() {
            return;
        }
        self.took(frame, (ms - WORD).max(0.1));
    }

    /// The card's time for a frame, in milliseconds.
    pub fn took(&mut self, frame: u64, ms: f32) {
        if self.aim > 0.0 && ms > 0.0 && frame >= self.since {
            self.quickest = self.quickest.min(ms);
            self.frames += 1;
            if self.holds.is_some() {
                self.times.push(ms);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A phone whose card takes `fixed` ms for each picture, and `whole` more for a whole one. Every fourth takes half as
    /// long again. The picture's part after so many seconds, and pictures in the last ten of them.
    fn on_a_phone(pace: &mut Pace, fixed: f32, whole: f32, seconds: f32) -> (f32, f32) {
        let (mut now, mut n, mut late) = (0.0, 1u64, 0);
        while now < seconds {
            let ms = (fixed + whole * pace.part * pace.part) * if n % 4 == 0 { 1.5 } else { 1.0 };
            pace.took(n, ms);
            pace.passed(ms / 1000.0, n + 1);
            (now, n) = (now + ms / 1000.0, n + 1);
            late += (now > seconds - 10.0) as u32;
        }
        (pace.part, late as f32 / 10.0)
    }

    /// Beats at 60 Hz for two seconds, while the browser's frame time jumps by `jump` after the first. Gives the pictures of the
    /// second after it, and the seconds that the engine counted in it, as it does in `App::frame`.
    fn after_a_jump(jump: impl Fn(f64) -> f64, most: f64) -> (u32, f64) {
        let (mut drawn, mut pictures, mut seconds) = (90_000.0, 0, 0.0);
        for beat in 0..120 {
            let now = 90_000.0 + beat as f64 * 1000.0 / 60.0;
            let raf = frame_time(if beat < 60 { now } else { jump(now) }, now);
            if !is_due(raf, drawn, most) {
                continue;
            }
            if beat >= 60 {
                pictures += 1;
                seconds += ((raf - drawn) / 1000.0).clamp(0.0, 0.1);
            }
            drawn = raf;
        }
        (pictures, seconds)
    }

    #[test]
    fn a_frame_clock_that_was_put_back_leaves_out_no_picture_and_no_time() {
        for most in [60.0, 0.0] {
            for back in [100.0, 1000.0, 60_000.0] {
                let (pictures, seconds) = after_a_jump(|now| now - back, most);
                assert!(pictures >= 58 && (0.9..1.1).contains(&seconds), "{back} ms at {most}: {pictures}, {seconds} s");
            }
            let (pictures, seconds) = after_a_jump(|_| 0.0, most);
            assert!(pictures >= 58 && (0.9..1.1).contains(&seconds), "to 0 at {most}: {pictures}, {seconds} s");
        }
        assert_eq!((frame_time(1000.0, 1009.0), frame_time(10.0, 5000.0)), (1000.0, 5000.0));
    }

    /// As it was staged with release 50: one frame said that it was 12 s later, all others were right, and Low stood still for 12 s.
    #[test]
    fn one_frame_with_a_time_far_ahead_holds_up_none_after_it() {
        for most in [60.0, 0.0] {
            let once = std::cell::Cell::new(true);
            let (pictures, seconds) = after_a_jump(|now| if once.replace(false) { now + 12_000.0 } else { now }, most);
            assert!(pictures >= 58 && (0.9..1.1).contains(&seconds), "at {most}: {pictures}, {seconds} s");
        }
    }

    /// A computer whose card takes `fixed` ms for each picture, and `whole` more for a whole one. All parts that the picture had.
    fn on_a_computer(pace: &mut Pace, fixed: f32, whole: f32, seconds: f32) -> Vec<f32> {
        let (mut now, mut n, mut all) = (0.0, pace.since + 1, vec![pace.part]);
        while now < seconds {
            let ms = fixed + whole * pace.part * pace.part;
            pace.took(n, ms);
            pace.passed((ms + 2.5) / 1000.0, n + 1);
            (now, n) = (now + (ms + 2.5) / 1000.0, n + 1);
            if *all.last().unwrap() != pace.part {
                all.push(pace.part);
            }
        }
        all
    }

    #[test]
    fn only_a_zone_that_lets_it_gets_a_picture_under_the_smallest() {
        // The Night Market's start: 10.2 ms at 0.70 and 8.0 at 0.55.
        let (fixed, whole) = (4.55, 11.5);
        let mut pace = Pace::new(6.0);
        assert_eq!(on_a_computer(&mut pace, fixed, whole, 60.0).last(), Some(&SMALLEST));
        pace.may_go_to(Some(0.55));
        let down = on_a_computer(&mut pace, fixed, whole, 60.0);
        assert!(down.windows(2).all(|w| w[1] < w[0] && w[0] - w[1] < FINE + 1e-4), "{down:?}");
        let at = *down.last().unwrap();
        assert!((0.59..0.64).contains(&at), "{at}");
        // It stays where it is.
        assert_eq!(on_a_computer(&mut pace, fixed, whole, 120.0), [at]);
        // Lighter by 1.5 ms, and it needs less.
        let up = on_a_computer(&mut pace, fixed - 1.5, whole, 60.0);
        assert!(*up.last().unwrap() > at + 0.02 && up.windows(2).all(|w| w[1] > w[0]), "{up:?}");
        // With room for the usual smallest it goes back to that, and with more beyond it.
        assert_eq!(on_a_computer(&mut pace, 1.0, 11.5, 60.0).last(), Some(&SMALLEST));
        assert_eq!(on_a_computer(&mut pace, 1.0, 3.0, 60.0).last(), Some(&1.0));
    }

    #[test]
    fn a_street_with_pictures_enough_keeps_the_usual_smallest_and_gets_it_back() {
        // 8.3 ms at 0.70, 103 pictures a second.
        let (fixed, whole) = (2.7, 11.5);
        let mut pace = Pace::new(6.0);
        pace.may_go_to(Some(0.55));
        assert_eq!(on_a_computer(&mut pace, fixed, whole, 60.0).last(), Some(&SMALLEST));
        assert_eq!(pace.smallest, SMALLEST);
        // And so it does for whoever comes from the fullest place.
        assert_eq!(on_a_computer(&mut pace, 20.0, 20.0, 30.0).last(), Some(&0.55));
        assert_eq!(on_a_computer(&mut pace, fixed, whole, 60.0).last(), Some(&SMALLEST));
        // Where a frame goes by the picture's size alone it doesn't swing either.
        for whole in [17.0, 19.0, 21.0, 23.0, 25.0, 27.0] {
            on_a_computer(&mut pace, 0.0, whole, 30.0);
            assert_eq!(on_a_computer(&mut pace, 0.0, whole, 60.0).len(), 1, "{whole}");
        }
    }

    #[test]
    fn whoever_leaves_that_zone_gets_the_usual_picture_back_however_heavy_it_is() {
        let mut pace = Pace::new(6.0);
        pace.may_go_to(Some(0.55));
        assert_eq!(on_a_computer(&mut pace, 20.0, 20.0, 60.0).last(), Some(&0.55));
        let mut jumps = Pace { part: 0.55, ..Pace::new(6.0) };
        pace.may_go_to(None);
        let back = on_a_computer(&mut pace, 20.0, 20.0, 2.6);
        assert!(back.last() == Some(&SMALLEST) && back.windows(2).all(|w| w[1] - w[0] < FINE + 1e-4), "{back:?}");
        jumps.jumped(7);
        assert_eq!((jumps.part, jumps.since), (SMALLEST, 7));
        // A phone's own floor stays, whatever the zone says.
        let mut phone = Pace::held(30.0, 0.0);
        phone.may_go_to(Some(0.55));
        let was = phone.part;
        phone.jumped(3);
        assert_eq!(phone.part, was);
    }

    #[test]
    fn a_program_that_counts_beats_keeps_to_the_same_floor() {
        for (least, floor) in [(None, SMALLEST), (Some(0.55), 0.55)] {
            let mut pace = Pace::new(6.0);
            pace.may_go_to(least);
            for n in 0..60 * 60 {
                // A smaller picture helps, and never enough.
                pace.beat(n % 10 > (4.0 * pace.part) as i32);
                pace.passed(1.0 / 60.0, n as u64);
            }
            assert_eq!(pace.smallest, floor);
        }
    }

    #[test]
    fn a_phone_gets_the_largest_picture_that_holds_thirty() {
        // The Village painted, as measured: whole pictures at 14 a second.
        let (part, fps) = on_a_phone(&mut Pace::held(30.0, 0.0), 5.0, 65.0, 60.0);
        assert!((0.54..0.64).contains(&part) && fps > 29.0, "{part}, {fps} a second");
        // One with little to do has a whole picture, and it takes no more than half a minute.
        let (part, _) = on_a_phone(&mut Pace::held(30.0, 0.0), 3.0, 12.0, 30.0);
        assert_eq!(part, 1.0);
        // Never under half, however long it takes, and there at once: at four a second that is no more than eight frames
        // for each step.
        let mut pace = Pace::held(30.0, 0.0);
        assert_eq!(on_a_phone(&mut pace, 150.0, 200.0, 8.0).0, HELD_SMALLEST);
        assert_eq!(pace.canvas(2_450_000.0), None, "the canvas stays, and with it the names' and the menu's sharpness");
        // Where it holds, it stays where it is.
        let mut pace = Pace::held(30.0, 0.0);
        on_a_phone(&mut pace, 5.0, 65.0, 60.0);
        let was = pace.part;
        on_a_phone(&mut pace, 5.0, 65.0, 30.0);
        assert!((pace.part - was).abs() < 0.03, "{was} and then {}", pace.part);
    }

    #[test]
    fn a_sharper_picture_gives_way_to_a_few_dots_less_than_the_pages_own() {
        let mut pace = Pace::held(36.0, 1.5);
        assert_eq!(pace.part, 1.0 / 1.5, "it begins as it always was");
        // The slowest place of a town falls a little under that, and one with room gets all of it.
        assert_eq!(on_a_phone(&mut pace, 25.0, 15.0, 20.0).0, HELD_DOTS / 1.5);
        assert_eq!(on_a_phone(&mut Pace::held(36.0, 1.5), 8.0, 7.0, 40.0).0, 1.0);
        // Coming into the slow one with a whole picture it gives way at once.
        let mut pace = Pace { part: 1.0, ..Pace::held(36.0, 1.5) };
        assert_eq!(on_a_phone(&mut pace, 25.0, 15.0, 6.0).0, HELD_DOTS / 1.5);
        assert_eq!(Pace::held(36.0, 4.0).smallest, HELD_SMALLEST);
        assert_eq!([Pace::held(36.0, 1.0).part, Pace::held(36.0, 0.0).part], [1.0, HELD_FIRST]);
    }

    /// The part after each of so many frames, and when it was, in seconds. The card's word on a frame comes three frames later, as on a phone.
    fn seen(pace: &mut Pace, frames: u64, ms: impl Fn(u64, f32) -> f32) -> Vec<(f32, f32)> {
        let (mut now, mut under_way, mut all) = (0.0, std::collections::VecDeque::new(), vec![]);
        for n in 1..=frames {
            let took = ms(n, pace.part);
            under_way.push_back((n, took));
            if under_way.len() > 3 {
                let (n, took) = under_way.pop_front().unwrap();
                pace.took(n, took);
            }
            pace.passed(took / 1000.0, n + 1);
            now += took / 1000.0;
            all.push((now, pace.part));
        }
        all
    }

    #[test]
    fn a_held_picture_falls_within_two_seconds() {
        // A town and a forest at 25 to 27 a second with a whole picture, and one where all goes by its size.
        for (fixed, whole) in [(25.0, 15.0), (18.0, 19.0), (0.0, 40.0)] {
            let mut pace = Pace { part: 1.0, ..Pace::held(36.0, 1.5) };
            let all = seen(&mut pace, 400, |_, part| fixed + whole * part * part);
            let last = all[all.len() - 1].1;
            // The last picture that took longer than at 32 a second.
            let late = all.iter().rfind(|(_, part)| fixed + whole * part * part > 1000.0 / 32.0).unwrap().0;
            assert!(late <= 2.0, "{fixed} and {whole}: late until {late} s");
            assert!(last == pace.holds.unwrap() || fixed + whole * last * last < 1000.0 / 36.0, "{fixed} and {whole}: {last}");
        }
    }

    #[test]
    fn a_held_picture_rises_slowly_and_never_swings() {
        let mut pace = Pace::held(36.0, 1.5);
        let all = seen(&mut pace, 3000, |_, part| 8.0 + 9.0 * part * part);
        let steps: Vec<_> = all.windows(2).filter(|w| w[0].1 != w[1].1).map(|w| (w[1].0, w[1].1 - w[0].1)).collect();
        assert!(steps.iter().all(|s| s.1 > 0.0 && s.1 < HELD_LARGER + 0.001) && pace.part == 1.0, "{steps:?}");
        assert!(steps.windows(2).all(|w| w[1].0 - w[0].0 >= 3.0) && steps[0].0 >= 3.0, "{steps:?}");
        // Where a whole one is too much, it finds its size and stays there.
        let mut pace = Pace { part: 1.0, ..Pace::held(36.0, 1.5) };
        let all = seen(&mut pace, 4000, |_, part| 10.0 + 26.0 * part * part);
        let at = all.iter().rposition(|(_, part)| *part != pace.part).unwrap();
        assert!(all[at].0 < 30.0 && all.windows(2).filter(|w| w[1].1 < w[0].1).count() <= 2, "{} until {} s", pace.part, all[at].0);
    }

    #[test]
    fn one_long_frame_is_no_slowness() {
        // While something loads, a frame now and then takes far longer than the others, on the card too.
        for long in [120.0, 400.0] {
            let mut pace = Pace { part: 1.0, ..Pace::held(36.0, 1.5) };
            let all = seen(&mut pace, 600, |n, _| if n % 40 == 20 { long } else { 22.0 });
            assert!(all.iter().all(|(_, part)| *part == 1.0), "{long} ms");
        }
        // And if the page itself is late but the card isn't, a smaller picture wouldn't help.
        let mut pace = Pace { part: 1.0, ..Pace::held(36.0, 1.5) };
        for n in 1..300 {
            pace.took(n, 12.0);
            pace.passed(0.045, n + 1);
        }
        assert_eq!(pace.part, 1.0);
    }

    #[test]
    fn thirty_a_second_on_every_screen() {
        let drawn = |beats: f64, most: f64| {
            let (mut last, mut n) = (-1e9, 0);
            for i in 0..(beats as u32 * 10) {
                // Beats are never quite on time.
                let now = i as f64 * 1000.0 / beats + [0.0, 1.2, -1.1][i as usize % 3];
                if is_due(now, last, most) {
                    (last, n) = (now, n + 1);
                }
            }
            n / 10
        };
        assert_eq!([60.0, 90.0, 120.0].map(|beats| drawn(beats, 30.0)), [30; 3]);
        assert_eq!(drawn(60.0, 0.0), 60);
        // A slower screen gets all it can show.
        assert_eq!(drawn(24.0, 30.0), 24);
    }

    const FRAME: f32 = 1.0 / 60.0;

    /// So many seconds at `fixed` ms and `pixels` ms for a full picture. Most frames wait for
    /// another program, some for long.
    fn paced(pace: &mut Pace, seconds: u64, fixed: f32, pixels: f32) -> Vec<f32> {
        let mut all = Vec::new();
        for n in 0..seconds * 60 {
            let waits = if n % 40 == 0 {
                0.0
            } else {
                3.0 + (n % 7) as f32
            };
            pace.took(n, fixed + pixels * pace.part * pace.part + waits);
            pace.passed(FRAME, n + 1);
            all.push(pace.part);
        }
        all
    }

    #[test]
    fn the_picture_gives_way_and_then_stays() {
        let mut pace = Pace::new(6.0);
        let all = paced(&mut pace, 60, 2.0, 5.5);
        let part = all[3599];
        let ms = 2.0 + 5.5 * part * part;
        assert!((5.3..=6.4).contains(&ms), "{ms}");
        assert!(all[1200..].iter().all(|&a| a == part));
        // No step that anybody would see, and never up on the way down.
        assert!(all.windows(2).all(|w| w[1] <= w[0] && w[1] > w[0] - 0.051));
    }

    #[test]
    fn a_scene_that_is_far_too_heavy_stops_at_the_smallest_and_comes_back() {
        let mut pace = Pace::new(6.0);
        paced(&mut pace, 60, 30.0, 10.0);
        assert_eq!(pace.part, SMALLEST);
        assert_eq!(paced(&mut pace, 90, 1.0, 2.0)[5399], 1.0);
        assert_eq!(pace.smallest, SMALLEST);
    }

    #[test]
    fn a_canvas_that_is_too_much_gets_as_small_as_its_picture() {
        let full = 2940.0 * 1912.0;
        let mut pace = Pace::new(6.0);
        assert_eq!(pace.canvas(full), None);
        paced(&mut pace, 30, 4.0, 12.0);
        let fewer = pace.canvas(full).unwrap();
        assert!((fewer / full - 0.49).abs() < 1e-3);
        pace.starts_over(1800);
        assert_eq!((pace.part, pace.canvas(full)), (1.0, None));
        // No canvas goes below a million pixels.
        let mut pace = Pace::new(6.0);
        paced(&mut pace, 30, 40.0, 1.0);
        assert_eq!(pace.canvas(1.5e6), None);
    }

    #[test]
    fn a_canvas_keeps_its_shape() {
        assert_eq!(within((1728, 1117), 4e6), (1728, 1117));
        let (w, h) = within((2940, 1912), 2.4e6);
        assert!(w * h <= 2_400_000 && w * h > 2_390_000);
        assert!((w as f32 / h as f32 - 2940.0 / 1912.0).abs() < 2e-3);
    }

    /// A screen with 120 pictures a second. `work` says what a picture of that size takes at the card. Gives the size
    /// and what each one waited, or 0 if a beat got none.
    fn followed(pace: &mut Pace, seconds: usize, work: impl Fn(f32) -> f32) -> Vec<[f32; 2]> {
        let (mut line, mut all) = (std::collections::VecDeque::new(), Vec::new());
        let mut free = 0.0f32;
        for n in 0..seconds * 120 {
            let now = n as f32 * 1000.0 / 120.0;
            while line.front().is_some_and(|&t| t <= now) {
                line.pop_front();
            }
            let has_room = (line.len() as u64) < pace.ahead;
            let mut waits = 0.0;
            if has_room {
                free = free.max(now) + work(pace.part);
                line.push_back(free);
                waits = free - now;
                pace.waited(waits);
            }
            pace.beat(has_room);
            pace.passed(1.0 / 120.0, n as u64 + 1);
            all.push([pace.part, waits]);
        }
        all
    }
    /// Not all of it goes with the size.
    fn sized(ms: f32) -> impl Fn(f32) -> f32 {
        move |part| ms * (0.3 + 0.7 * part * part)
    }

    #[test]
    fn whoever_keeps_up_with_the_screen_keeps_the_whole_picture() {
        let mut pace = Pace::new(6.0);
        for (seconds, ms) in [(60, 8.3), (2, 12.0), (60, 8.3)] {
            let all = followed(&mut pace, seconds, sized(ms));
            assert!(all.iter().all(|a| a[0] == 1.0), "{ms}");
        }
    }

    #[test]
    fn a_hitch_leaves_no_line_behind() {
        let mut pace = Pace::new(6.0);
        let sent = std::cell::Cell::new(0);
        // One picture takes 30 ms, and the card is only just fast enough for all others.
        let all = followed(&mut pace, 10, |_| {
            sent.set(sent.get() + 1);
            if sent.get() == 200 { 30.0 } else { 8.32 }
        });
        assert!(all[205..230].iter().any(|a| a[1] > 16.0));
        assert!(all[600..].iter().all(|a| a[1] < 2.0 * 8.34 && a[0] == 1.0));
    }

    #[test]
    fn whoever_falls_behind_draws_less_and_tries_more_later() {
        let mut pace = Pace::new(6.0);
        let all = followed(&mut pace, 600, sized(12.0));
        // Nearly all the time it keeps up, and a larger picture is tried ever more seldom.
        let late = all[2400..]
            .iter()
            .filter(|a| sized(12.0)(a[0]) > 8.7)
            .count();
        assert!(late * 20 < all.len(), "{late} of {} late", all.len());
        let changes = all[36_000..].windows(2);
        let changes = changes.filter(|w| w[0][0] != w[1][0]).count();
        assert!(changes <= 6, "{changes} in five minutes");
        assert!(all[36_000..].iter().all(|a| a[0] > 0.7));
        // With less to draw the whole picture comes back.
        let all = followed(&mut pace, 300, sized(6.0));
        assert_eq!(all.last().unwrap()[0], 1.0);
        assert_eq!(pace.canvas(1e7), None);
    }

    #[test]
    fn a_smaller_picture_that_helps_nothing_is_no_use() {
        let mut pace = Pace::new(6.0);
        let all = followed(&mut pace, 600, |_| 9.5);
        let whole = all.iter().filter(|a| a[0] == 1.0).count();
        assert!(whole * 10 > all.len() * 9, "{whole} of {}", all.len());
        // Far too slow is another thing: there it helps, down to the smallest.
        let mut pace = Pace::new(6.0);
        followed(&mut pace, 30, sized(30.0));
        assert_eq!(pace.part, SMALLEST);
        assert!(pace.canvas(1e7).is_some());
    }

    #[test]
    fn our_own_clock_steers_as_well() {
        let mut pace = Pace::new(6.0);
        for n in 0..3600 {
            let ms = 2.0 + 5.5 * pace.part * pace.part;
            pace.answered(n, ms + 1.7);
            pace.passed(FRAME, n + 1);
        }
        assert!((0.75..0.9).contains(&pace.part), "{}", pace.part);
    }

    #[test]
    fn waiting_for_other_programs_changes_nothing() {
        let mut pace = Pace::new(6.0);
        assert!(paced(&mut pace, 30, 2.0, 3.0).iter().all(|&a| a == 1.0));
    }

    #[test]
    fn without_an_aim_all_is_allowed() {
        let mut pace = Pace::new(0.0);
        paced(&mut pace, 10, 30.0, 10.0);
        assert_eq!(pace.part, 1.0);
    }
}
