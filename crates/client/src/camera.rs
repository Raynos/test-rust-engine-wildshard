//! The God camera: fly anywhere, as fast as the height allows.

use glam::{Quat, Vec3};
use gpu::rows::CELL_METRES;

/// A place in the world: a cell, and metres from that cell's centre. Plain 32-bit metres
/// would lose precision 22 km from the middle of the world.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct WorldPos {
    pub cell: [i32; 2],
    pub pos: Vec3,
}

impl WorldPos {
    pub fn new(cell: [i32; 2], pos: Vec3) -> Self {
        WorldPos { cell, pos }.settled()
    }

    /// Moves whole cells out of the metres, so `x` and `z` stay within half a cell.
    fn settled(mut self) -> Self {
        let whole = |v: f32| (v / CELL_METRES).round();
        let (x, z) = (whole(self.pos.x), whole(self.pos.z));
        self.cell[0] += x as i32;
        self.cell[1] += z as i32;
        self.pos.x -= x * CELL_METRES;
        self.pos.z -= z * CELL_METRES;
        self
    }

    pub fn moved(self, by: Vec3) -> Self {
        WorldPos {
            pos: self.pos + by,
            ..self
        }
        .settled()
    }

    /// Metres from `other` to here.
    pub fn from(self, other: WorldPos) -> Vec3 {
        let cells = |i: usize| (self.cell[i] - other.cell[i]) as f32 * CELL_METRES;
        Vec3::new(cells(0), 0.0, cells(1)) + (self.pos - other.pos)
    }
}

/// Held keys, as bits. The page and the drawing worker share them.
pub mod keys {
    pub const FORWARD: i32 = 1;
    pub const BACK: i32 = 2;
    pub const LEFT: i32 = 4;
    pub const RIGHT: i32 = 8;
    pub const DOWN: i32 = 16;
    pub const UP: i32 = 32;
}

/// What the player did since the last frame.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Input {
    pub keys: i32,
    /// Mouse movement in pixels.
    pub look: [f32; 2],
    /// Wheel steps; up is faster.
    pub wheel: f32,
}

const RADIANS_PER_PIXEL: f32 = 0.0022;
const STEEPEST: f32 = 1.55;
const SLOWEST_SHARE: f32 = 0.01;
/// How quickly the camera reaches a new speed, in seconds.
const EASE: f32 = 0.08;

/// The most the camera may do, in metres a second. `height` is the distance to the nearest
/// surface, in any direction.
pub fn top_speed(height: f32) -> f32 {
    (0.3 * height).clamp(100.0, 2000.0)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Camera {
    pub at: WorldPos,
    /// Turns to the left as it grows; 0 looks north (-z).
    pub yaw: f32,
    pub pitch: f32,
    /// The wheel picks a share of the top speed, up to all of it.
    pub share: f32,
    velocity: Vec3,
}

impl Camera {
    pub fn new(at: WorldPos, yaw: f32, pitch: f32) -> Self {
        Camera {
            at,
            yaw,
            pitch,
            share: 1.0,
            velocity: Vec3::ZERO,
        }
    }

    pub fn rotation(&self) -> Quat {
        Quat::from_rotation_y(self.yaw) * Quat::from_rotation_x(self.pitch)
    }

    pub fn speed(&self) -> f32 {
        self.velocity.length()
    }

    pub fn step(&mut self, input: Input, dt: f32, height: f32) {
        use std::f32::consts::TAU;
        self.yaw = (self.yaw - input.look[0] * RADIANS_PER_PIXEL).rem_euclid(TAU);
        self.pitch = (self.pitch - input.look[1] * RADIANS_PER_PIXEL).clamp(-STEEPEST, STEEPEST);
        self.share = (self.share * 1.25f32.powf(input.wheel)).clamp(SLOWEST_SHARE, 1.0);

        let axis = |plus: i32, minus: i32| {
            (input.keys & plus != 0) as i32 as f32 - (input.keys & minus != 0) as i32 as f32
        };
        let ahead = Vec3::new(
            axis(keys::RIGHT, keys::LEFT),
            0.0,
            axis(keys::BACK, keys::FORWARD),
        );
        let push = self.rotation() * ahead + Vec3::Y * axis(keys::UP, keys::DOWN);
        let top = top_speed(height);
        let wanted = push.normalize_or_zero() * top * self.share;
        let keep = (-dt / EASE).exp();
        // Coming down fast, the limit drops faster than the easing would.
        self.velocity = (wanted + (self.velocity - wanted) * keep).clamp_length_max(top);
        self.at = self.at.moved(self.velocity * dt);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fly(c: &mut Camera, held: i32, seconds: f32, height: f32) {
        for _ in 0..(seconds * 120.0) as i32 {
            c.step(
                Input {
                    keys: held,
                    ..Default::default()
                },
                1.0 / 120.0,
                height,
            );
        }
    }

    #[test]
    fn speed_follows_height() {
        assert_eq!(top_speed(0.0), 100.0);
        assert_eq!(top_speed(1000.0), 300.0);
        assert_eq!(top_speed(50_000.0), 2000.0);
    }

    #[test]
    fn crossing_a_border_changes_the_cell_and_not_the_place() {
        let a = WorldPos::new([39, -40], Vec3::new(280.0, 5.0, -280.0));
        let b = a.moved(Vec3::new(3.0, 0.0, -3.0));
        assert_eq!(b.cell, [40, -41]);
        assert!((b.from(a) - Vec3::new(3.0, 0.0, -3.0)).length() < 1e-3);
        assert!(b.pos.x.abs() <= CELL_METRES / 2.0 && b.pos.z.abs() <= CELL_METRES / 2.0);
    }

    #[test]
    fn small_steps_far_from_the_centre_are_not_lost() {
        let start = WorldPos::new([40, 40], Vec3::ZERO);
        let mut p = start;
        for _ in 0..12_000 {
            p = p.moved(Vec3::new(0.001, 0.0, 0.0));
        }
        assert!((p.from(start).x - 12.0).abs() < 0.02, "{}", p.from(start).x);
    }

    #[test]
    fn keys_move_the_way_they_say() {
        let new = || Camera::new(WorldPos::default(), 0.0, 0.0);
        let went = |held| {
            let mut c = new();
            fly(&mut c, held, 1.0, 0.0);
            c.at.from(WorldPos::default())
        };
        assert!(went(keys::FORWARD).z < -80.0, "north is -z");
        assert!(went(keys::RIGHT).x > 80.0);
        assert!(went(keys::UP).y > 80.0 && went(keys::DOWN).y < -80.0);
        assert!(went(keys::UP | keys::DOWN).length() < 1e-3);
        let both = went(keys::FORWARD | keys::RIGHT).length();
        assert!(
            (both - went(keys::FORWARD).length()).abs() < 0.5,
            "no faster on a diagonal"
        );
    }

    #[test]
    fn never_faster_than_the_limit() {
        let mut c = Camera::new(WorldPos::default(), 0.0, -0.5);
        fly(&mut c, keys::FORWARD, 2.0, 10_000.0);
        assert!((c.speed() - 2000.0).abs() < 1.0);
        c.step(
            Input {
                keys: keys::FORWARD,
                ..Default::default()
            },
            1.0 / 120.0,
            100.0,
        );
        assert!(c.speed() <= 100.01);
        c.step(
            Input {
                wheel: 500.0,
                ..Default::default()
            },
            1.0 / 120.0,
            100.0,
        );
        assert_eq!(c.share, 1.0);
        c.step(
            Input {
                wheel: -500.0,
                ..Default::default()
            },
            1.0 / 120.0,
            100.0,
        );
        assert_eq!(c.share, SLOWEST_SHARE);
    }

    #[test]
    fn looking_is_limited_straight_up_and_down() {
        let mut c = Camera::new(WorldPos::default(), 0.0, 0.0);
        c.step(
            Input {
                look: [100.0, 1e6],
                ..Default::default()
            },
            0.01,
            0.0,
        );
        assert_eq!(c.pitch, -STEEPEST);
        let ahead = c.rotation() * Vec3::NEG_Z;
        assert!(ahead.y < -0.99);
        c.step(
            Input {
                look: [100.0, 0.0],
                ..Default::default()
            },
            0.01,
            0.0,
        );
        c.pitch = 0.0;
        assert!(
            (c.rotation() * Vec3::NEG_Z).x > 0.0,
            "mouse right looks right"
        );
    }
}
