//! The clock that the waves of a sea go by. It is one for everybody: a boat on a crest is on a crest in every page.
//! The truth is the server's clock. Until that has answered, and where there is none, the computer's own clock stands
//! in for it, which is seldom more than a second or two off. The server lays the start of its clock so that both mean
//! the same moment of the round (`ROUND`).
//!
//! The sea never jumps and never runs back while one looks on. A small difference is slid over. For a large one, like
//! that of a computer whose clock is set wrong, the waves lie down, and get up again as the right ones.

pub use net::ROUND;

/// Up to so many seconds are slid over, and by this part the waves run faster or slower for it at most.
const SLIDES: f64 = 4.0;
const BENDS: f64 = 0.5;
/// Of what is still missing so much is made up in a second, so it ends softly.
const ENDS: f64 = 1.5;
/// Seconds in which the waves lie down, and in which they get up again.
const RESTS: f64 = 1.5;
/// So many seconds without a picture, and nobody remembers where a wave was.
const AWAY: f64 = 5.0;

#[derive(Clone, Copy, Debug, Default)]
pub struct Tide {
    /// Where in the round it is, once there was a picture.
    at: Option<f64>,
    /// How far the server's clock is ahead of the computer's, as last heard: a lost line changes nothing.
    apart: f64,
    /// How much of the waves lies down, 0 to 1, and whether they are on their way down.
    calm: f64,
    sinks: bool,
}

/// The shorter way round from `from` to `to`.
fn between(from: f64, to: f64) -> f64 {
    (to - from + ROUND / 2.0).rem_euclid(ROUND) - ROUND / 2.0
}

impl Tide {
    /// Once a picture, `gap` seconds after the last. `own`: the computer's clock, in seconds since 1970; `server`: the
    /// server's, once it is known. Gives the seconds of the round, and how high the waves stand: 1 is all of it.
    pub fn go(&mut self, own: f64, server: Option<f64>, gap: f64) -> [f32; 2] {
        if let Some(s) = server {
            self.apart = between(own.rem_euclid(ROUND), s.rem_euclid(ROUND));
        }
        let gap = gap.max(0.0);
        let right = (own + self.apart).rem_euclid(ROUND);
        let was = self.at.filter(|_| gap < AWAY);
        let Some(on) = was.map(|at| at + gap) else {
            (self.calm, self.sinks) = (0.0, false);
            return self.is_at(right);
        };
        let off = between(on, right);
        self.sinks |= off.abs() > SLIDES;
        if self.sinks {
            self.calm = (self.calm + gap / RESTS).min(1.0);
            if self.calm < 1.0 {
                return self.is_at(on);
            }
            // Flat: nobody sees which wave is where.
            self.sinks = false;
            return self.is_at(right);
        }
        self.calm = (self.calm - gap / RESTS).max(0.0);
        let most = BENDS * gap;
        self.is_at(on + (off * (1.0 - (-gap * ENDS).exp())).clamp(-most, most))
    }

    fn is_at(&mut self, at: f64) -> [f32; 2] {
        let at = at.rem_euclid(ROUND);
        self.at = Some(at);
        let up = 1.0 - self.calm;
        // What is just short of the round would be all of it in 32 bits, which is as good.
        [at as f32, (up * up * (3.0 - 2.0 * up)) as f32]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const DT: f64 = 1.0 / 60.0;
    /// Some day in 2026.
    const NOW: f64 = 1_798_243_456.7;

    /// Runs for so long, and gives the least and the most that it ran in a second while waves stood, and where it ends.
    fn run(t: &mut Tide, from: f64, secs: f64, apart: Option<f64>) -> ([f64; 2], [f32; 2]) {
        let (mut ran, mut was) = ([f64::MAX, f64::MIN], None::<[f32; 2]>);
        for i in 0..(secs / DT) as u32 {
            let own = from + f64::from(i) * DT;
            let now = t.go(own, apart.map(|a| own + a), DT);
            if let Some(w) = was.filter(|_| now[1] > 0.0) {
                let r = between(w[0].into(), now[0].into()) / DT;
                ran = [ran[0].min(r), ran[1].max(r)];
            }
            was = Some(now);
        }
        (ran, was.unwrap())
    }
    fn off(now: [f32; 2], right: f64) -> f64 {
        between(now[0].into(), right.rem_euclid(ROUND)).abs()
    }

    #[test]
    fn alone_it_goes_by_the_computers_clock() {
        let (ran, now) = run(&mut Tide::default(), NOW, 60.0, None);
        assert!(ran[0] > 0.98 && ran[1] < 1.02, "{ran:?}");
        assert!(off(now, NOW + 60.0 - DT) < 0.001);
        assert_eq!(now[1], 1.0);
    }

    #[test]
    fn it_slides_to_the_servers_clock_within_seconds_and_never_runs_back() {
        for apart in [2.0, -2.0, 0.3] {
            let mut t = Tide::default();
            run(&mut t, NOW, 10.0, None);
            let (ran, now) = run(&mut t, NOW + 10.0, 8.0, Some(apart));
            assert!(ran[0] > 0.45 && ran[1] < 1.55, "{apart}: {ran:?}");
            assert!(off(now, NOW + 18.0 - DT + apart) < 0.01, "{apart}: {now:?}");
            assert_eq!(now[1], 1.0, "it never lay down");
        }
    }

    #[test]
    fn with_a_clock_that_is_set_wrong_the_waves_lie_down_first() {
        let mut t = Tide::default();
        run(&mut t, NOW, 10.0, None);
        // An hour off, and a third of the round.
        let (ran, now) = run(&mut t, NOW + 10.0, 5.0, Some(3600.0 + ROUND / 3.0));
        assert!(ran[0] > 0.45 && ran[1] < 1.55, "{ran:?}");
        assert!(off(now, NOW + 15.0 - DT + ROUND / 3.0) < 0.01);
        assert_eq!(now[1], 1.0, "and they stand again");
    }

    #[test]
    fn a_lost_line_changes_nothing_and_neither_does_the_end_of_the_round() {
        let mut t = Tide::default();
        let near = (NOW / ROUND).ceil() * ROUND - 30.0;
        run(&mut t, near - 20.0, 20.0, Some(1.7));
        let (ran, now) = run(&mut t, near, 60.0, None);
        assert!(ran[0] > 0.98 && ran[1] < 1.02, "{ran:?}");
        assert!(off(now, near + 60.0 - DT + 1.7) < 0.001);
    }

    #[test]
    fn two_pages_that_came_at_other_times_have_the_same_sea_after_ten_days() {
        // The clocks of their computers are a second and more apart; the server runs for ten days.
        let day = 86_400.0;
        let (mut a, mut b) = (Tide::default(), Tide::default());
        run(&mut a, NOW + 10.0 * day - 300.0, 300.0, Some(0.4));
        run(&mut b, NOW + 10.0 * day - 7.0 - 1.1, 7.0, Some(0.4 + 1.1));
        let own = NOW + 10.0 * day;
        let one = a.go(own, Some(own + 0.4), DT);
        let other = b.go(own - 1.1, Some(own + 0.4), DT);
        assert!((one[0] - other[0]).abs() < 0.005, "{one:?} {other:?}");
        // Steps far finer than a picture, so nothing judders.
        assert!(ROUND as f32 - (ROUND as f32).next_down() < 0.0002);
    }

    #[test]
    fn after_a_pause_it_is_where_it_should_be() {
        let mut t = Tide::default();
        run(&mut t, NOW, 10.0, Some(0.5));
        let now = t.go(NOW + 500.0, None, 490.0);
        assert!(off(now, NOW + 500.5) < 0.001);
        assert_eq!(now[1], 1.0);
    }
}
