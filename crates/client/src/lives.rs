//! Whether the workers that load still live.
//!
//! A browser short of memory may end a worker without a word, and what it was asked for would then
//! stay open for ever. So each one is asked now and then, and has to answer.

/// A worker that has been quiet for so many seconds is asked, and then again and again.
const ASK_S: f32 = 5.0;
/// One that says nothing for so long is dead. Unpacking a large piece takes less than a tenth of a
/// second. These are seconds of drawing, so a page that was asleep is not to blame.
const DEAD_S: f32 = 30.0;

#[derive(Default)]
pub struct Lives {
    /// By worker: seconds since it said anything.
    quiet: Vec<f32>,
    /// What to say about one that is dead, and whether that was said.
    why: Option<String>,
    told: bool,
}

impl Lives {
    pub fn new(workers: usize) -> Lives {
        Lives {
            quiet: vec![0.0; workers],
            ..Lives::default()
        }
    }

    pub fn heard(&mut self, worker: usize) {
        self.quiet[worker] = 0.0;
    }

    pub fn broke(&mut self, worker: usize, why: &str) {
        self.why
            .get_or_insert_with(|| format!("loader {worker} broke: {why}"));
    }

    /// Time passes. Returns whom to ask now.
    pub fn pass(&mut self, seconds: f32) -> Vec<usize> {
        let mut ask = Vec::new();
        for i in 0..self.quiet.len() {
            let before = self.quiet[i];
            let now = before + seconds;
            self.quiet[i] = now;
            if (now / ASK_S).floor() > (before / ASK_S).floor() {
                ask.push(i);
            }
            if now > DEAD_S {
                self.broke(i, &format!("not a word for {DEAD_S} s"));
            }
        }
        ask
    }

    /// Why loading can't go on. Says so once.
    pub fn dead(&mut self) -> Option<&str> {
        let new = self.why.is_some() && !std::mem::replace(&mut self.told, self.why.is_some());
        self.why.as_deref().filter(|_| new)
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
            match second {
                0..30 => assert_eq!(l.dead(), None),
                30 => assert!(l.dead().unwrap().starts_with("loader 1 broke")),
                _ => assert_eq!(l.dead(), None, "said once"),
            }
        }
        assert!(asked[0] >= 15, "{asked:?}");
    }

    #[test]
    fn one_that_breaks_is_named_at_once() {
        let mut l = Lives::new(4);
        l.broke(3, "out of memory");
        l.broke(1, "later");
        assert_eq!(l.dead(), Some("loader 3 broke: out of memory"));
        assert_eq!(l.dead(), None);
    }
}
