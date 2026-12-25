//! What follows when the engine can't go on: a new one takes its place, or the player reads why not.

use std::time::{Duration, Instant};

use client::report::Now;

use crate::play::Heard;
use client::native::Engine;

/// `Now::State`: the card was lost, and comes back.
pub const RESTARTING: f64 = 4.0;
/// More losses of the card than this in such a time, and it isn't tried again by itself.
const MANY: usize = 3;
const MANY_IN: Duration = Duration::from_secs(60);
/// A card that isn't open again after so long won't be. Only a new engine helps then.
const REOPENS: Duration = Duration::from_secs(30);
/// The same as `MANY_IN` for these, which take their time.
const MANY_SLOW_IN: Duration = Duration::from_secs(600);

#[derive(Default)]
pub struct Losses {
    /// When the card was lost and a new engine began.
    lost: Vec<Instant>,
    /// Since when the engine waits for a new card.
    reopens: Option<Instant>,
}
#[derive(Debug, PartialEq)]
pub enum Verdict {
    /// Another engine has to take its place, because of this.
    Anew(String),
    /// It can't go on.
    Failed(String),
}

impl Losses {
    /// What went wrong, if anything did.
    pub fn judge(&mut self, heard: &mut Heard, engine: &Engine, is_seen: bool) -> Option<Verdict> {
        heard.listen();
        let waits = is_seen && engine.now(Now::State) == RESTARTING;
        self.judge_at(Instant::now(), heard, waits)
    }
    fn judge_at(&mut self, now: Instant, heard: &mut Heard, waits: bool) -> Option<Verdict> {
        let again = heard.again.take();
        if let Some(e) = &heard.error {
            return Some(Verdict::Failed(e.clone()));
        }
        let (says, within) = match again {
            Some(says) => (says, MANY_IN),
            None if self.waits_too_long(now, waits) => {
                let says = "it went away and doesn't come back";
                (says.into(), MANY_SLOW_IN)
            }
            None => return None,
        };
        self.lost.retain(|t| now - *t < MANY_SLOW_IN);
        let times = self.lost.iter().filter(|t| now - **t < within).count();
        if times < MANY {
            self.lost.push(now);
            return Some(Verdict::Anew(says));
        }
        let times = times + 1;
        let why = format!("The graphics card was lost {times} times: {says}.");
        Some(Verdict::Failed(why))
    }
    /// The engine asked for a new card, and none comes.
    fn waits_too_long(&mut self, now: Instant, waits: bool) -> bool {
        if !waits {
            self.reopens = None;
            return false;
        }
        let is_long = now - *self.reopens.get_or_insert(now) > REOPENS;
        if is_long {
            self.reopens = None;
        }
        is_long
    }
}

/// The options without those that have a test lose the card: `lose`, `lose_at` and `lose_why`.
pub fn without_losses(query: &str) -> String {
    let all = query.split('&').filter(|o| !o.starts_with("lose"));
    all.collect::<Vec<_>>().join("&")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_engine_loses_no_card_on_purpose() {
        let q = "world=world&lose_at=9,12&seed=1&lose_why=unknown";
        assert_eq!(without_losses(q), "world=world&seed=1");
    }

    #[test]
    fn after_many_losses_the_player_reads_why() {
        let began = Instant::now();
        let at = |s| began + Duration::from_secs(s);
        let lost = || Heard {
            again: Some("gone".into()),
            ..Heard::default()
        };
        let mut l = Losses::default();
        for s in [1, 2, 3] {
            let anew = Some(Verdict::Anew("gone".into()));
            assert_eq!(l.judge_at(at(s), &mut lost(), false), anew);
            assert_eq!(l.judge_at(at(s), &mut Heard::default(), false), None);
        }
        let why = "The graphics card was lost 4 times: gone.".into();
        let failed = Some(Verdict::Failed(why));
        assert_eq!(l.judge_at(at(4), &mut lost(), false), failed);
        // A minute later those before don't count any more.
        let later = l.judge_at(at(70), &mut lost(), false);
        assert!(matches!(later, Some(Verdict::Anew(_))));
    }

    #[test]
    fn a_card_that_stays_away_needs_a_new_engine() {
        let began = Instant::now();
        let mut l = Losses::default();
        let mut after = |s, waits| {
            let now = began + Duration::from_secs(s);
            l.judge_at(now, &mut Heard::default(), waits)
        };
        assert_eq!(after(0, true), None);
        assert_eq!(after(20, false), None);
        assert_eq!(after(25, true), None);
        assert_eq!(after(50, true), None);
        assert!(matches!(after(56, true), Some(Verdict::Anew(_))));
    }
}
