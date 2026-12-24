//! What to do when the graphics card goes away: whom to blame, and what to say about it.

use gpu::scheduler::Blame;

/// We gave it back ourselves, so nothing was wrong.
pub fn on_purpose(reason: &str) -> bool {
    reason.starts_with("destroyed")
}

/// The card had too little memory. Metal says "Insufficient Memory" or "OutOfMemory".
pub fn no_memory(reason: &str) -> bool {
    reason.to_lowercase().contains("memory")
}

/// It answered nothing any more, and we gave it up: see `gpu::reports`.
pub fn silent(reason: &str) -> bool {
    reason.starts_with("silent")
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
