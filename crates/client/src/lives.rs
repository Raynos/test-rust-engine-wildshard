//! Whether the workers that load still live.
//!
//! A browser short of memory may end a worker without a word, and what it was asked for would then
//! stay open for ever. So each one is asked now and then, and has to answer.

/// A worker that has been quiet for so many seconds is asked, and then again and again.
const ASK_S: f32 = 5.0;
/// One that says nothing for so long is dead. Unpacking a large piece takes less than a tenth of a
/// second. These are seconds of drawing, so a page that was asleep is not to blame.
const DEAD_S: f32 = 30.0;

#[derive(Clone, Default)]
struct Life {
    /// Seconds since it said anything.
    quiet: f32,
    /// It died, and `Lives::dead` has said so. Another one may be starting in its place.
    is_gone: bool,
    /// What to say about its death.
    why: Option<String>,
}

pub struct Lives(Vec<Life>);

impl Lives {
    pub fn new(workers: usize) -> Lives {
        Lives(vec![Life::default(); workers])
    }

    /// It lives. If it has broken it may still talk, and that stays what counts.
    pub fn heard(&mut self, worker: usize) {
        let life = &mut self.0[worker];
        (life.quiet, life.is_gone) = (0.0, false);
    }

    /// The first reason counts.
    pub fn broke(&mut self, worker: usize, why: &str) {
        let why = || format!("loader {worker} broke: {why}");
        self.0[worker].why.get_or_insert_with(why);
    }

    /// It ends because nobody needs it now.
    pub fn ended(&mut self, worker: usize) {
        self.0[worker] = Life {
            is_gone: true,
            ..Life::default()
        };
    }

    pub fn is_there(&self, worker: usize) -> bool {
        !self.0[worker].is_gone
    }

    /// Time passes. Returns whom to ask now.
    pub fn pass(&mut self, seconds: f32) -> Vec<usize> {
        let mut ask = Vec::new();
        for i in 0..self.0.len() {
            let life = &mut self.0[i];
            if life.is_gone {
                continue;
            }
            let before = life.quiet;
            life.quiet += seconds;
            let now = life.quiet;
            if (now / ASK_S).floor() > (before / ASK_S).floor() {
                ask.push(i);
            }
            if now > DEAD_S {
                self.broke(i, &format!("not a word for {DEAD_S} s"));
            }
        }
        ask
    }

    /// One that has died, and why. Says so once, until the next one in its place is heard.
    pub fn dead(&mut self) -> Option<(usize, String)> {
        let i = self.0.iter().position(|l| l.why.is_some())?;
        let why = self.0[i].why.take()?;
        self.0[i].is_gone = true;
        Some((i, why))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_that_answers_lives_and_a_silent_one_is_found_out() {
        let mut l = Lives::new(2);
        let mut asked = [0; 2];
        for second in 0..100 {
            for i in l.pass(1.0) {
                asked[i] += 1;
                if i == 0 {
                    l.heard(0);
                }
            }
            match (second, l.dead()) {
                (30, Some((1, why))) => assert!(why.starts_with("loader 1 broke"), "{why}"),
                (30, other) => panic!("{other:?}"),
                (_, other) => assert_eq!(other, None, "said once"),
            }
        }
        assert!(asked[0] >= 15, "{asked:?}");
    }

    #[test]
    fn those_that_break_are_named_at_once_and_each_for_itself() {
        let mut l = Lives::new(4);
        l.broke(3, "out of memory");
        l.broke(1, "it stopped");
        l.broke(3, "later");
        l.heard(3);
        assert_eq!(l.dead(), Some((1, "loader 1 broke: it stopped".into())));
        let last = "loader 3 broke: out of memory";
        assert_eq!(l.dead(), Some((3, last.into())));
        assert_eq!(l.dead(), None);
        assert!(!l.is_there(3) && l.is_there(0));
    }

    #[test]
    fn one_that_was_ended_isnt_dead() {
        let mut l = Lives::new(2);
        l.ended(1);
        for _ in 0..100 {
            assert!(!l.pass(1.0).contains(&1));
            l.heard(0);
            assert_eq!(l.dead(), None);
        }
        assert!(!l.is_there(1));
        l.heard(1);
        assert!(l.is_there(1), "it started again");
    }

    #[test]
    fn the_next_one_in_its_place_is_watched_like_the_first() {
        let mut l = Lives::new(2);
        l.broke(1, "out of memory");
        assert!(l.dead().is_some());
        // While it starts nobody counts its silence.
        for _ in 0..100 {
            assert_eq!(l.pass(1.0).iter().filter(|&&i| i == 1).count(), 0);
            l.heard(0);
        }
        assert_eq!(l.dead(), None);
        l.broke(1, "it didn't start");
        assert!(l.dead().is_some());
        l.heard(1);
        assert!(l.is_there(1));
        for _ in 0..40 {
            l.pass(1.0);
            l.heard(0);
        }
        assert!(l.dead().is_some());
    }
}
