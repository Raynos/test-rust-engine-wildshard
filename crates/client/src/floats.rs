//! Whoever swims on top goes up and down with the waves. The solid world knows only still water, but the card says
//! some frames later how high the drawn one stands around the hero, so it is the body as drawn that follows.

/// Seconds in which it follows the waves, and in which it lets go of them under water or on the ground.
const FOLLOWS: f32 = 0.1;
const LETS_GO: f32 = 0.3;
/// Waves are no higher or lower than this. Anything beyond is other water, or a pane of glass.
const MOST: f32 = 2.5;

/// Metres that the drawn body is over the one that swims, after `dt` more seconds. `off`: how far the drawn water is
/// over the still one, while one is on top of it.
pub fn floats(now: f32, off: Option<f32>, dt: f32) -> f32 {
    let off = off.filter(|o| o.abs() < MOST);
    let (to, takes) = off.map_or((0.0, LETS_GO), |o| (o, FOLLOWS));
    let next = now + (to - now) * (1.0 - (-dt / takes).exp());
    if to == 0.0 && next.abs() < 1e-3 {
        0.0
    } else {
        next
    }
}

/// Seconds in which somebody else gets onto the waves, and off them again.
const FADES: f32 = 1.0;

/// The same for somebody else. Only for the few who are nearest does the card say how high their water is, so they come
/// onto the waves and leave them while one looks on: softly then, instead of with a jump as high as the wave.
#[derive(Clone, Copy, Debug, Default)]
pub struct Lift {
    /// How far the drawn water is over the still one, as last heard of, and how much of that lifts them.
    off: f32,
    part: f32,
    /// Metres a second by which the waves lift them now. Getting onto them doesn't count.
    pub climbs: f32,
}
impl Lift {
    /// Metres that they are over the still water, after `dt` more seconds. `off`: as in `floats`.
    pub fn go(&mut self, off: Option<f32>, dt: f32) -> f32 {
        let off = off.filter(|o| o.abs() < MOST);
        let was = self.off;
        self.off = match off {
            // Nothing of it was to be seen yet.
            Some(o) if self.part == 0.0 => o,
            Some(_) => floats(was, off, dt),
            None => was,
        };
        let part = self.part * self.part * (3.0 - 2.0 * self.part);
        let step = if off.is_some() { dt } else { -dt } / FADES;
        self.climbs = if self.part == 0.0 {
            0.0
        } else {
            (self.off - was) / dt.max(1e-3) * part
        };
        self.part = (self.part + step).clamp(0.0, 1.0);
        self.off * self.part * self.part * (3.0 - 2.0 * self.part)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const DT: f32 = 1.0 / 60.0;

    /// A long wave of the sea, 1.2 m from top to bottom in 6 s.
    fn wave(t: f32) -> f32 {
        0.6 * (t * std::f32::consts::TAU / 6.0).sin()
    }

    #[test]
    fn it_keeps_up_with_a_wave_that_is_seen_four_frames_late() {
        let (mut now, mut most) = (0.0, 0.0f32);
        for i in 0..1200 {
            let t = i as f32 * DT;
            now = floats(now, Some(wave(t - 4.0 * DT)), DT);
            if t > 1.0 {
                most = most.max((now - wave(t)).abs());
            }
        }
        assert!(most < 0.12, "{most}");
    }

    #[test]
    fn it_lets_go_without_a_jump_and_follows_nothing_else() {
        let mut now = 0.8;
        for off in [None, Some(4.0), None] {
            let next = floats(now, off, DT);
            assert!(next < now && now - next < 0.05);
            now = next;
        }
        for _ in 0..240 {
            now = floats(now, None, DT);
        }
        assert_eq!(now, 0.0);
    }
}
