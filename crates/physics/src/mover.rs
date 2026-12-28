//! Where moving things are. Everybody works it out from the same clock, so nothing is sent.
//!
//! `moverMatrix` in packages/sdk/src/movers.ts is the reference for this file.

use std::f32::consts::TAU;

use format::{ClipKey, Mover};
use glam::{Mat3, Quat, Vec3};

pub(crate) const TRACK: u8 = 0;
const SMOOTH: u8 = 1;
/// Movers carried by movers carried by movers. More than this is a mistake in the file.
const DEEPEST: usize = 8;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pose {
    pub turn: Quat,
    pub pos: Vec3,
}

impl Pose {
    pub const NONE: Pose = Pose {
        turn: Quat::IDENTITY,
        pos: Vec3::ZERO,
    };

    /// `inner` is given in the frame of `self`.
    pub fn then(self, inner: Pose) -> Pose {
        Pose {
            turn: self.turn * inner.turn,
            pos: self.pos + self.turn * inner.pos,
        }
    }

    /// 3 x 4, row major.
    pub fn rows(self) -> [f32; 12] {
        let [a, b, c] = Mat3::from_quat(self.turn).transpose().to_cols_array_2d();
        let p = self.pos;
        [
            a[0], a[1], a[2], p.x, b[0], b[1], b[2], p.y, c[0], c[1], c[2], p.z,
        ]
    }
}

/// A mover's pose in zone metres, `seconds` after time 0. Switches and crafts stand still.
pub fn pose(movers: &[Mover], keys: &[ClipKey], index: usize, seconds: f64) -> Pose {
    let mut pose = Pose::NONE;
    let mut at = index as i32;
    for _ in 0..DEEPEST {
        let Some(m) = usize::try_from(at).ok().and_then(|i| movers.get(i)) else {
            break;
        };
        pose = own(m, keys, seconds).then(pose);
        at = m.parent;
    }
    pose
}

/// In the frame of whatever carries it.
fn own(m: &Mover, keys: &[ClipKey], seconds: f64) -> Pose {
    let first = m.first_key as usize;
    let Some(keys) = keys
        .get(first..first + m.key_count as usize)
        .filter(|k| !k.is_empty())
    else {
        return Pose::NONE;
    };
    let runs = m.kind == TRACK && m.period > 0.0;
    let t = if runs {
        (seconds / m.period as f64 + m.phase as f64).rem_euclid(1.0) as f32
    } else {
        0.0
    };
    let next = keys.partition_point(|k| k.time <= t).max(1);
    let (a, b) = (&keys[next - 1], &keys[next.min(keys.len() - 1)]);
    let span = b.time - a.time;
    let mut f = if span > 0.0 { (t - a.time) / span } else { 0.0 };
    if m.ease == SMOOTH {
        f = f * f * (3.0 - 2.0 * f);
    }
    let turn = |k: &ClipKey| Quat::from_array(k.rot);
    let mut pos = Vec3::from(a.pos).lerp(b.pos.into(), f);
    let mut rot = turn(a).slerp(turn(b), f);
    if runs {
        pos += Vec3::from(m.wave_axis) * (m.wave_metres * (TAU * m.wave_times * t).sin());
        if m.spin_turns != 0.0 {
            rot *= Quat::from_axis_angle(m.spin_axis.into(), TAU * m.spin_turns * t);
        }
    }
    Pose { turn: rot, pos }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(time: f32, x: f32) -> ClipKey {
        ClipKey {
            time,
            pos: [x, 0.0, 0.0],
            rot: [0.0, 0.0, 0.0, 1.0],
        }
    }
    fn track(key_count: u32) -> Mover {
        Mover {
            parent: -1,
            period: 10.0,
            key_count,
            ..Default::default()
        }
    }

    #[test]
    fn follows_its_keys_and_loops() {
        let keys = [key(0.0, 0.0), key(0.5, 10.0), key(1.0, 0.0)];
        let x = |s: f64| pose(&[track(3)], &keys, 0, s).pos.x;
        for (seconds, want) in [(0.0, 0.0), (2.5, 5.0), (5.0, 10.0), (7.5, 5.0), (12.5, 5.0)] {
            assert!(
                (x(seconds) - want).abs() < 1e-4,
                "{seconds}: {}",
                x(seconds)
            );
        }
        // Exact even after a day.
        assert!((x(86_400.0 + 2.5) - 5.0).abs() < 1e-3);
    }

    #[test]
    fn a_carried_mover_turns_with_its_carrier() {
        let carrier = Mover {
            spin_turns: 1.0,
            spin_axis: [0.0, 1.0, 0.0],
            ..track(1)
        };
        let rider = Mover {
            parent: 0,
            first_key: 1,
            kind: 2,
            ..track(1)
        };
        let keys = [key(0.0, 0.0), key(0.0, 3.0)];
        // A quarter turn anti-clockwise from above takes +x to -z.
        let p = pose(&[carrier, rider], &keys, 1, 2.5).pos;
        assert!((p - Vec3::new(0.0, 0.0, -3.0)).length() < 1e-4, "{p}");
    }

    #[test]
    fn switches_and_crafts_stand_still() {
        let parked = Mover {
            kind: 2,
            ..track(2)
        };
        let keys = [key(0.0, 1.0), key(1.0, 9.0)];
        assert_eq!(pose(&[parked], &keys, 0, 4.0).pos.x, 1.0);
        assert_eq!(pose(&[], &keys, 0, 4.0), Pose::NONE);
    }
}
