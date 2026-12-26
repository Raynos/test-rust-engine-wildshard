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

/// `made`: the name of the release, from the page. A page without one is a trial.
pub fn then(r: &Refusal, made: &str) -> Then {
    let text = |what| format!("{what}: {}: {}", r.name, r.why.trim());
    match (r.wrong, made) {
        (false, _) => Then::Warn(text("A pipeline wasn't made")),
        (true, "") => Then::Stop(text("The browser refuses a pipeline")),
        (true, _) => Then::Report(text("The browser refuses a pipeline")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_trial_stops_and_a_release_reports() {
        let mut r = Refusal { name: "far trees".into(), why: "not in the binding visibility\n".into(), wrong: true };
        let says = "The browser refuses a pipeline: far trees: not in the binding visibility";
        assert_eq!(then(&r, ""), Then::Stop(says.into()));
        assert_eq!(then(&r, "-46"), Then::Report(says.into()));
        r.wrong = false;
        for made in ["", "-46"] {
            assert!(matches!(then(&r, made), Then::Warn(_)), "a card that went away is no fault of a shader");
        }
    }
}
