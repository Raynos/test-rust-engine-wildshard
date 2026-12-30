//! What to do when the graphics card goes away: whom to blame, and what to say about it.

use gpu::scheduler::Blame;

/// We gave it back ourselves, so nothing was wrong.
pub fn on_purpose(reason: &str) -> bool {
    reason.starts_with("destroyed")
}

/// The same on the way to another place: trip.rs.
pub const ELSEWHERE: &str = "destroyed on the way to another place";

/// The card had too little memory. Metal says "Insufficient Memory" or "OutOfMemory".
pub fn no_memory(reason: &str) -> bool {
    reason.to_lowercase().contains("memory")
}

/// It answered nothing any more, and we gave it up: see `gpu::reports`.
pub fn silent(reason: &str) -> bool {
    reason.starts_with("silent")
}

/// The card hasn't answered since a phone's page came back. That is the sleep's doing and says nothing about the card.
pub const SLEPT: &str = "silent: it hasn't answered since the page came back";

/// So long after a return whatever happens to the card is the sleep's doing.
pub const AFTER_SLEEP_MS: f64 = 60_000.0;

/// So many losses within so many milliseconds are too many to go on.
pub const MANY_LOSSES: usize = 4;
const LOSSES_MS: f64 = 60_000.0;
/// And so many silences, each of which takes too long to count by the minute, unless the card has drawn for so many seconds after one.
const MANY_SILENCES: u32 = 3;
const FORGETS_S: f32 = 60.0;

/// What has been lost in this visit.
pub struct Losses {
    pub count: u32,
    silences: u32,
    at: [f64; MANY_LOSSES],
    /// Seconds of pictures since the last silence.
    drawn: f32,
}
impl Default for Losses {
    fn default() -> Self {
        Losses { count: 0, silences: 0, at: [f64::NEG_INFINITY; MANY_LOSSES], drawn: 0.0 }
    }
}

/// What follows from a loss.
#[derive(Debug, PartialEq, Eq)]
pub struct Follows {
    pub blame: Blame,
    /// A card that goes away by itself may be unable to bear all we take, so take less, if there is less.
    pub takes_less: bool,
    /// It has gone away too often, unless there is something to give up: that is tried first.
    pub gives_up: bool,
    /// Silent so often that nothing helps.
    pub silent: Option<u32>,
}

impl Losses {
    /// The card has drawn for so long.
    pub fn drew(&mut self, seconds: f32) {
        self.drawn += seconds;
        if self.drawn > FORGETS_S {
            self.silences = 0;
        }
    }

    /// One more. `switching`: we wanted it, for another way of drawing. `slept`: a phone's page came back less than `AFTER_SLEEP_MS`
    /// ago. On an iPhone 13 the card went away 0.8 s after a return, as if somebody had given it back.
    pub fn one_more(&mut self, reason: &str, switching: bool, slept: bool, loading: bool, now: f64) -> Follows {
        if (slept && !switching && !no_memory(reason)) || reason == SLEPT {
            return Follows { blame: Blame::Nobody, takes_less: false, gives_up: false, silent: None };
        }
        if silent(reason) {
            (self.silences, self.drawn) = (self.silences + 1, 0.0);
        }
        // The first silence may be the browser's own fault. It costs this player no shader and no sharpness.
        let excused = silent(reason) && self.silences == 1;
        let blame = if excused { Blame::Nobody } else { blame(reason, loading, self.count) };
        self.count += !switching as u32;
        let first = match switching {
            true => f64::NEG_INFINITY,
            false => std::mem::replace(&mut self.at[self.count as usize % MANY_LOSSES], now),
        };
        Follows {
            blame,
            takes_less: !on_purpose(reason) && !excused,
            gives_up: now - first < LOSSES_MS && !excused,
            silent: (self.silences > MANY_SILENCES).then_some(self.silences),
        }
    }
}

/// Which shaders stay switched off. `loading`: not everything is there yet, so every shader is
/// new and being new says nothing. `before`: losses before this one.
pub fn blame(reason: &str, loading: bool, before: u32) -> Blame {
    if on_purpose(reason) || no_memory(reason) || (loading && before == 0) {
        Blame::Nobody
    } else if loading {
        Blame::Warming
    } else {
        Blame::New
    }
}

/// What went to the card with one frame. A frame is one command buffer: it finds what is in view,
/// may draw a new shader for the first time, and draws the picture.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Sent {
    pub submit: u64,
    /// Written to the card since the frame before.
    pub bytes: f64,
    pub warmed: bool,
    /// As far as was known by then, a few frames late.
    pub triangles: u32,
}

/// The last few frames sent, the newest first. The card had finished `done` of all.
pub fn last_sent(sent: &[Sent], done: u64) -> String {
    let one = |s: &Sent| {
        format!(
            "frame {} with {:.1} MB written, {:.1} M triangles{}{}",
            s.submit,
            s.bytes / 1e6,
            s.triangles as f64 / 1e6,
            if s.warmed {
                ", a shader's first draw"
            } else {
                ""
            },
            if s.submit > done {
                ", not finished"
            } else {
                ""
            }
        )
    };
    let all: Vec<_> = sent.iter().filter(|s| s.submit > 0).map(one).collect();
    if all.is_empty() {
        "no frame was sent yet".into()
    } else {
        all.join("; ")
    }
}

/// For the loading screen and for the details that a player can copy.
pub fn says(reason: &str, number: u32, seconds: f64, doing: &str, busy: &[String]) -> String {
    let reason = if reason.is_empty() {
        "no reason given"
    } else {
        reason
    };
    let busy = if busy.is_empty() {
        "no shader was being made".into()
    } else {
        format!("shaders being made: {}", busy.join("; "))
    };
    format!("{reason} (loss {number}, after {seconds:.1} s, {doing}, {busy})")
}

#[cfg(test)]
mod tests {
    use super::*;

    const METAL: &str = "unknown: Command buffer failed: Insufficient Memory (00000008)";

    #[test]
    fn blames_only_with_a_reason_to() {
        for loading in [true, false] {
            assert_eq!(blame("destroyed: by us", loading, 3), Blame::Nobody);
            assert_eq!(blame(METAL, loading, 3), Blame::Nobody);
        }
        assert_eq!(blame("unknown: hang", true, 0), Blame::Nobody);
        assert_eq!(blame("unknown: hang", true, 1), Blame::Warming);
        assert_eq!(blame("unknown: hang", false, 0), Blame::New);
        assert!(silent("silent: 3 pictures sent") && !silent(METAL) && !on_purpose("silent: 3"));
    }

    /// A player who goes back and forth between apps: every return may find a silent card, seconds after the last.
    #[test]
    fn ten_silent_returns_cost_nothing() {
        let nothing = Follows { blame: Blame::Nobody, takes_less: false, gives_up: false, silent: None };
        let mut all = Losses::default();
        for (n, why) in [SLEPT, "destroyed: ", "unknown: "].into_iter().cycle().take(10).enumerate() {
            assert_eq!(all.one_more(why, false, true, n % 2 == 0, n as f64 * 5000.0), nothing, "return {n}");
        }
        assert_eq!(all.count, 0);
        // And they use up nothing of what a real silence is allowed.
        assert_eq!(all.one_more("silent: 3 pictures sent", false, false, false, 60_000.0), nothing);
        // Too little memory is the card's own word.
        assert!(all.one_more(METAL, false, true, false, 61_000.0).takes_less);
    }

    #[test]
    fn silences_are_counted_until_the_card_has_drawn_for_a_minute() {
        let mut all = Losses::default();
        let one = |all: &mut Losses, n: u32| all.one_more("silent: 3 pictures sent", false, false, false, n as f64 * 100_000.0);
        assert!(!one(&mut all, 0).takes_less);
        assert!(one(&mut all, 1).takes_less && one(&mut all, 2).silent.is_none());
        all.drew(59.0);
        assert_eq!(one(&mut all, 3).silent, Some(4));
        all.drew(59.0);
        all.drew(2.0);
        let again = one(&mut all, 4);
        assert!(!again.takes_less && again.silent.is_none(), "{again:?}");
    }

    #[test]
    fn four_losses_in_a_minute_are_too_many() {
        let gives_up = |every: f64| {
            let mut all = Losses::default();
            (0..6).map(|n| all.one_more("unknown: hang", false, false, false, n as f64 * every).gives_up).collect::<Vec<_>>()
        };
        assert_eq!(gives_up(10_000.0), [false, false, false, false, true, true]);
        assert_eq!(gives_up(20_000.0), [false; 6]);
        let mut all = Losses::default();
        assert!((0..9).all(|n| !all.one_more("destroyed: by us", true, false, false, n as f64).gives_up) && all.count == 0);
    }

    #[test]
    fn says_all_that_helps() {
        let text = says(
            METAL,
            2,
            12.24,
            "loading, pools middle",
            &["Glowfen".into()],
        );
        for part in [
            "Insufficient Memory",
            "loss 2",
            "12.2 s",
            "middle",
            "Glowfen",
        ] {
            assert!(text.contains(part), "{text}");
        }
        assert!(says("", 1, 0.0, "", &[]).starts_with("no reason given"));
        let sent = Sent {
            submit: 7,
            bytes: 8.4e6,
            warmed: true,
            triangles: 4_200_000,
        };
        let text = last_sent(&[sent, Sent::default()], 6);
        let whole =
            "frame 7 with 8.4 MB written, 4.2 M triangles, a shader's first draw, not finished";
        assert_eq!(text, whole);
        assert_eq!(last_sent(&[Sent::default()], 0), "no frame was sent yet");
    }
}
