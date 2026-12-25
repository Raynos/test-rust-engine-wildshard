//! When a server says that this address asks too often (status 429, or 503 when it has too much to do), everybody
//! waits together. Then one single small request finds out whether it would answer again, and only then all go on.
//! If each loader tried by itself, the tries alone would keep the server refusing.

/// Seconds until the next try, if the server doesn't say. The last one stays.
const STEPS: [f64; 4] = [5.0, 10.0, 20.0, 40.0];
/// What the server asks for counts up to here.
const MOST: f64 = 600.0;
/// Seconds after a pause in which being refused again means that it was too short.
const CALM: f64 = 120.0;

/// Seconds until a file is asked for again after the line broke. The last one stays.
const BREAKS: [f64; 6] = [1.0, 2.0, 4.0, 8.0, 15.0, 30.0];

/// The line broke, or the server had a fault, `times` times in a row before this one. Seconds until the next try:
/// nobody gives up, since without the file something is missing for the whole visit.
pub fn after_break(times: usize, chance: f64) -> f64 {
    BREAKS[times.min(BREAKS.len() - 1)] * (0.8 + 0.4 * chance)
}

/// Does this answer mean that one has to ask less often?
pub fn is_refusal(status: u16) -> bool {
    matches!(status, 429 | 503)
}

/// Seconds from the header `Retry-After`. 0: it says nothing of use. GitHub Pages does send a 0.
pub fn asked_for(header: Option<&str>) -> f64 {
    let said = header.and_then(|h| h.trim().parse::<f64>().ok());
    said.filter(|s| (0.0..=1e9).contains(s)).unwrap_or(0.0)
}

#[derive(Default)]
pub struct Pause {
    on: bool,
    /// Tries in a row that were refused.
    times: usize,
    ended: f64,
}

impl Pause {
    /// The server has refused a request, at `now` seconds. Returns how many seconds everybody waits, or None if
    /// everybody waits already: what was under way together is refused together. `chance` is from 0 to 1, so that
    /// many pages don't come back all at once.
    pub fn begin(&mut self, now: f64, asked: f64, chance: f64) -> Option<f64> {
        if self.on {
            return None;
        }
        if now - self.ended > CALM {
            self.times = 0;
        }
        self.on = true;
        Some(self.again(asked, chance))
    }

    /// The single try was refused too. Returns how many seconds until the next one.
    pub fn again(&mut self, asked: f64, chance: f64) -> f64 {
        let step = STEPS[self.times.min(STEPS.len() - 1)];
        self.times += 1;
        match asked > 0.0 {
            true => asked.min(MOST) + chance,
            false => step * (0.8 + 0.4 * chance),
        }
    }

    /// The server answers again.
    pub fn end(&mut self, now: f64) {
        (self.on, self.ended) = (false, now);
    }

    pub fn is_on(&self) -> bool {
        self.on
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn many_refusals_at_once_make_one_pause() {
        let mut p = Pause::default();
        assert_eq!(p.begin(10.0, 0.0, 0.5), Some(5.0));
        assert!((0..30).all(|_| p.begin(10.1, 0.0, 0.5).is_none()));
        p.end(15.0);
        assert!(!p.is_on());
    }

    #[test]
    fn it_waits_longer_each_time_and_begins_anew_after_a_calm() {
        let mut p = Pause::default();
        let first = p.begin(0.0, 0.0, 0.5);
        let next = [0; 4].map(|_| p.again(0.0, 0.5));
        assert_eq!((first, next), (Some(5.0), [10.0, 20.0, 40.0, 40.0]));
        p.end(100.0);
        // Refused again at once: it was too short.
        assert_eq!(p.begin(101.0, 0.0, 0.5), Some(40.0));
        p.end(150.0);
        assert_eq!(p.begin(271.0, 0.0, 0.5), Some(5.0));
    }

    #[test]
    fn a_line_that_is_gone_for_a_while_is_tried_until_it_is_back() {
        // Three tries at once, as it was, are over before a line is back that is gone for five seconds.
        let tries = (0..4).map(|n| after_break(n, 0.0)).sum::<f64>();
        assert!(tries > 5.0, "{tries}");
        assert_eq!([0, 5, 1000].map(|n| after_break(n, 0.5)), [1.0, 30.0, 30.0]);
    }

    #[test]
    fn what_the_server_asks_for_counts_and_chance_never_makes_it_less() {
        let mut p = Pause::default();
        assert_eq!(p.begin(0.0, 30.0, 0.0), Some(30.0));
        assert_eq!(p.again(1e6, 0.0), MOST);
        let waits = [0.0, 1.0].map(|c| Pause::default().again(0.0, c));
        assert!((waits[0] - 4.0).abs() < 1e-9 && (waits[1] - 6.0).abs() < 1e-9);
        let says = ["0", " 12 ", "Wed, 21 Oct 2026 07:28:00 GMT", "-3", "inf"];
        assert_eq!(says.map(|h| asked_for(Some(h))), [0.0, 12.0, 0.0, 0.0, 0.0]);
        assert_eq!(asked_for(None), 0.0);
        assert!([429, 503].into_iter().all(is_refusal));
        assert!(![200, 206, 404, 500].into_iter().any(is_refusal));
    }
}
