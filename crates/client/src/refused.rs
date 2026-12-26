//! What the page does when the browser refuses a pipeline: see `gpu::refusals`.

use gpu::refusals::Refusal;

#[derive(Debug, PartialEq, Eq)]
pub enum Then {
    /// A trial ends here, or it would show and measure a picture that lacks something.
    Stop(String),
    /// Online one flies on without it, and we hear of it once.
    Report(String),
    /// The card may just have gone away. That has a way of its own.
    Warn(String),
}

/// A page without a release's name is a trial. The Mac app never has one and may be anybody's, so there our own trials say so themselves, with
/// `WILDSHARD_TRIAL=1`.
pub fn is_trial(made: &str) -> bool {
    if cfg!(target_arch = "wasm32") {
        return made.is_empty();
    }
    std::env::var_os("WILDSHARD_TRIAL").is_some_and(|v| v == "1")
}

pub fn then(r: &Refusal, trial: bool) -> Then {
    let text = |what| format!("{what}: {}: {}", r.name, r.why.trim());
    match (r.wrong, trial) {
        (false, _) => Then::Warn(text("A pipeline wasn't made")),
        (true, true) => Then::Stop(text("The browser refuses a pipeline")),
        (true, false) => Then::Report(text("The browser refuses a pipeline")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_trial_stops_and_a_release_reports() {
        let mut r = Refusal { name: "far trees".into(), why: "not in the binding visibility\n".into(), wrong: true };
        let says = "The browser refuses a pipeline: far trees: not in the binding visibility";
        assert_eq!(then(&r, true), Then::Stop(says.into()));
        assert_eq!(then(&r, false), Then::Report(says.into()));
        r.wrong = false;
        for trial in [true, false] {
            assert!(matches!(then(&r, trial), Then::Warn(_)), "a card that went away is no fault of a shader");
        }
    }
}
