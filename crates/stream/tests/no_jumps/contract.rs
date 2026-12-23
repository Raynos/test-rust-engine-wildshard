//! Executable reference policy for one transaction between two complete cuts.
//! It bounds linear screen travel (width for a dropped leaf) and the resolved
//! display mix. Callers must include every overlapping change in the transaction.
//! It is a contract for a renderer, not a simulation of its shading.
const ONE: u32 = 1 << 24;
const COLOUR: u32 = ONE * 6 / 255;

#[derive(Default)]
struct Transition {
    phase: u32,
    last_use: [u32; 2],
}

impl Transition {
    // 'pixels' includes projection and the derivatives of every operation in
    // this transaction, rounded up. Infinite sensitivity holds the current cut.
    fn present(&mut self, frame: u32, goal: u32, pixels: u32, ready: [bool; 2]) {
        let step = COLOUR.min(2 * ONE / pixels.max(1));
        if goal > self.phase && ready[1] {
            self.phase = goal.min(self.phase + step);
        } else if goal < self.phase && ready[0] {
            self.phase = goal.max(self.phase.saturating_sub(step));
        }
        for (k, sampled) in [self.phase < ONE, self.phase > 0].into_iter().enumerate() {
            if sampled {
                assert!(ready[k], "retired a contributing endpoint");
                self.last_use[k] = frame;
            }
        }
    }

    fn can_drop(&self, k: usize, done: u32) -> bool {
        self.phase == [ONE, 0][k] && self.last_use[k] <= done
    }
}

fn mix(a: u32, b: u32, t: u32) -> u32 {
    ((u64::from(a) * u64::from(ONE - t) + u64::from(b) * u64::from(t) + u64::from(ONE / 2))
        / u64::from(ONE)) as u32
}

#[test]
fn every_display_code_pair_in_both_directions() {
    for a in 0..=255 {
        for b in 0..=255 {
            let mut prev = a;
            for k in 1..=43 {
                let next = mix(a, b, (k * COLOUR).min(ONE));
                assert!(prev.abs_diff(next) <= 6);
                prev = next;
            }
            assert_eq!(prev, b);
        }
    }
}

// Run for each placement and each group with a cooked envelope. Include a
// turn, a late arrival, a missed interval, and pressure during withdrawal.
pub(super) fn exercise(span: f32) {
    assert!(span.is_finite() && span >= 0.);
    let pixels = span.ceil() as u32;
    let mut t = Transition::default();
    t.present(1, ONE, pixels, [true, false]);
    assert_eq!(t.phase, 0);
    for (frame, goal) in [(2, ONE), (3, ONE), (45, 0), (46, ONE), (47, 0), (48, 0)] {
        let before = t.phase;
        t.present(frame, goal, pixels, [true; 2]);
        let dx = u64::from(before.abs_diff(t.phase)) * u64::from(pixels);
        assert!(dx <= u64::from(2 * ONE));
        assert!(mix(0, 255, before).abs_diff(mix(0, 255, t.phase)) <= 6);
        if frame < 48 {
            assert!(!t.can_drop(1, frame));
        }
    }
    assert_eq!(t.phase, 0);
    assert!(!t.can_drop(1, 46));
    assert!(t.can_drop(1, 47));
}

#[test]
fn finishes_and_reverses_under_a_new_projection() {
    let mut t = Transition::default();
    for frame in 1..=200 {
        t.present(frame, ONE, 320, [true; 2]);
    }
    assert_eq!(t.phase, ONE);
    assert!(t.can_drop(0, 200));
    t.present(201, 0, 5000, [false, true]);
    assert_eq!(t.phase, ONE);
    t.present(202, 0, 5000, [true, true]);
    assert!((ONE - t.phase) * 5000 <= 2 * ONE && t.phase < ONE);
    let old = t.phase;
    t.present(203, 0, u32::MAX, [true, true]);
    assert_eq!(t.phase, old);
}
