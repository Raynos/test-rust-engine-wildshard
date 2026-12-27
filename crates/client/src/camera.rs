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

/// Where a camera will be that goes on as it went from `was` to `is`, this many `times` as far. One that was put elsewhere,
/// or thrown around, goes nowhere from there.
pub fn further(was: (WorldPos, Quat), is: (WorldPos, Quat), times: f32) -> (WorldPos, Quat) {
    let (step, turn) = (is.0.from(was.0), is.1 * was.1.inverse());
    if step.length() > 3.0 || turn.w.abs() < 0.99 || !times.is_finite() {
        return is;
    }
    (is.0.moved(step * times), (Quat::IDENTITY.slerp(turn, times) * is.1).normalize())
}

/// How high a picture has to look, in radians, that is shown from up to this far beside where it was drawn: radians across
/// and up. It is `aspect` times as wide as high. At most a quarter more, or it would get too soft.
pub fn wider(fov_y: f32, aspect: f32, [across, up]: [f32; 2]) -> f32 {
    let high = (fov_y / 2.0).tan();
    let need = |half: f32, by: f32| (half.atan() + by.min(0.3)).tan() / half;
    2.0 * (high * need(high * aspect, across).max(need(high, up)).min(1.25)).atan()
}

/// Held keys, as bits. The page and the drawing worker share them.
pub mod keys {
    pub const FORWARD: i32 = 1;
    pub const BACK: i32 = 2;
    pub const LEFT: i32 = 4;
    pub const RIGHT: i32 = 8;
    pub const DOWN: i32 = 16;
    pub const UP: i32 = 32;
    /// Only on foot.
    pub const RUN: i32 = 64;
    /// Held in the air it opens a glide. That it was pressed is counted apart.
    pub const JUMP: i32 = 128;
}

impl Input {
    /// Where it wants to go as seen by the eye: right, up and back. Never longer than 1, and shorter
    /// where a thumb pushes only a little.
    pub fn way(&self) -> Vec3 {
        let axis = |plus: i32, minus: i32| {
            (self.keys & plus != 0) as i32 as f32 - (self.keys & minus != 0) as i32 as f32
        };
        let [right, ahead] = self.push;
        Vec3::new(
            axis(keys::RIGHT, keys::LEFT) + right,
            axis(keys::UP, keys::DOWN) + self.rise,
            axis(keys::BACK, keys::FORWARD) - ahead,
        )
    }
}

/// What the player did since the last frame.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Input {
    pub keys: i32,
    /// A thumb's push to the right and ahead, each from -1 to 1.
    pub push: [f32; 2],
    /// How much a thumb on a button wants to go up, from -1 to 1.
    pub rise: f32,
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

/// The border of the world, for whoever flies: outwards the camera slows down before it and stops. Along it and back in
/// it is as fast as anywhere, and nothing turns the view.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Edge {
    /// The first and the last cell that have a zone, each way.
    cells: [[i32; 2]; 2],
}

/// Metres before the border at which nobody gets on.
const STOPS: f32 = 4.0;
/// At most so many metres before that it begins to slow down, and later for whoever is slow: this many seconds of
/// their flight.
const SOFT: f32 = 296.0;
const SOFT_S: f32 = 3.0;
/// A world of fewer cells each way is one zone to look at from all sides, and has no border.
const LEAST: i32 = 3;

impl Edge {
    pub fn of(cells: impl Iterator<Item = [i32; 2]>) -> Option<Edge> {
        let mut all = [[i32::MAX; 2], [i32::MIN; 2]];
        for c in cells {
            for i in 0..2 {
                all[0][i] = all[0][i].min(c[i]);
                all[1][i] = all[1][i].max(c[i]);
            }
        }
        let wide = |i: usize| i64::from(all[1][i]) - i64::from(all[0][i]) + 1;
        let least = i64::from(LEAST);
        (wide(0) >= least && wide(1) >= least).then_some(Edge { cells: all })
    }

    /// Metres that are left to where it ends, on the side to which `way` leads: in x, then in z.
    fn left(&self, at: WorldPos, way: Vec3) -> [f32; 2] {
        [(0, at.pos.x, way.x), (1, at.pos.z, way.z)].map(|(i, pos, way)| {
            let out = if way < 0.0 { -1.0 } else { 1.0 };
            let last = self.cells[(way >= 0.0) as usize][i];
            let border = (last - at.cell[i]) as f32 * CELL_METRES + out * CELL_METRES * 0.5;
            (border - pos) * out - STOPS
        })
    }

    /// As fast as somebody may go who wants to go with `speed`.
    fn slows(&self, at: WorldPos, speed: Vec3) -> Vec3 {
        let [x, z] = self.left(at, speed);
        let part = |speed: f32, left: f32| {
            let soft = (speed.abs() * SOFT_S).min(SOFT);
            // Beyond the stop `left` is below 0, and who wants nothing has no way to slow down on.
            if speed == 0.0 || left >= soft {
                speed
            } else {
                speed * left.max(0.0) / soft
            }
        };
        Vec3::new(part(speed.x, x), speed.y, part(speed.z, z))
    }

    /// As far as somebody gets who would go `way` in one picture, however long that takes.
    fn holds(&self, at: WorldPos, way: Vec3) -> Vec3 {
        let [x, z] = self.left(at, way).map(|left| left.max(0.0));
        Vec3::new(way.x.clamp(-x, x), way.y, way.z.clamp(-z, z))
    }

    /// Whether somebody who wants to go with `speed` is held up here so much that they wonder.
    pub fn is_felt(&self, at: WorldPos, speed: Vec3) -> bool {
        let slower = self.slows(at, speed);
        [0, 2]
            .iter()
            .any(|&i| slower[i].abs() < speed[i].abs() * 0.5)
    }
}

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

    /// The cell in the middle of the picture: where that line meets sea level, or 600 m ahead
    /// if it doesn't within 20 km.
    pub fn looks_at(&self) -> [i32; 2] {
        let ahead = self.rotation() * Vec3::NEG_Z;
        let far = -self.at.pos.y / ahead.y;
        let far = if (0.0..20_000.0).contains(&far) {
            far
        } else {
            600.0
        };
        self.at.moved(ahead * far).cell
    }

    /// Turns by what the mouse did, and lets the wheel pick the speed.
    pub fn look(&mut self, input: Input) {
        use std::f32::consts::TAU;
        self.yaw = (self.yaw - input.look[0] * RADIANS_PER_PIXEL).rem_euclid(TAU);
        self.pitch = (self.pitch - input.look[1] * RADIANS_PER_PIXEL).clamp(-STEEPEST, STEEPEST);
        self.share = (self.share * 1.25f32.powf(input.wheel)).clamp(SLOWEST_SHARE, 1.0);
    }

    pub fn velocity(&self) -> Vec3 {
        self.velocity
    }
    /// It goes on from here with this speed.
    pub fn moving(&mut self, velocity: Vec3) {
        self.velocity = velocity;
    }

    /// In a world without a border.
    pub fn step(&mut self, input: Input, dt: f32, height: f32) {
        self.step_by(input, dt, height, None, |_, way| way);
    }

    /// `goes` says how far it gets from a place on the way it wants to go. Returns whether the end of the world
    /// holds it up.
    pub fn step_by(
        &mut self,
        input: Input,
        dt: f32,
        height: f32,
        edge: Option<Edge>,
        goes: impl FnOnce(WorldPos, Vec3) -> Vec3,
    ) -> bool {
        self.look(input);
        let way = input.way();
        let push = self.rotation() * way.with_y(0.0) + Vec3::Y * way.y;
        let top = top_speed(height);
        let push = if input.push == [0.0; 2] && input.rise == 0.0 {
            push.normalize_or_zero()
        } else {
            push.clamp_length_max(1.0)
        };
        let wishes = push * top * self.share;
        let wanted = edge.map_or(wishes, |e| e.slows(self.at, wishes));
        let keep = (-dt / EASE).exp();
        // Coming down fast, the limit drops faster than the easing would.
        self.velocity = (wanted + (self.velocity - wanted) * keep).clamp_length_max(top);
        let way = self.velocity * dt;
        let by = goes(self.at, way);
        let by = edge.map_or(by, |e| e.holds(self.at, by));
        let felt = edge.is_some_and(|e| e.is_felt(self.at, wishes));
        self.at = self.at.moved(by);
        if by != way && dt > 0.0 {
            // What it ran into takes the speed that led there.
            self.velocity = (by / dt).clamp_length_max(top);
        }
        felt
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_picture_that_is_shown_from_beside_looks_further() {
        let fov = 60f32.to_radians();
        assert!((wider(fov, 0.56, [0.0; 2]) - fov).abs() < 1e-6);
        // An upright phone sees 35.8 degrees across. Two more on each side are 39.8.
        let more = wider(fov, 0.56, [2f32.to_radians(), 0.0]);
        let across = 2.0 * ((more / 2.0).tan() * 0.56).atan();
        assert!((across.to_degrees() - 39.8).abs() < 0.1, "{}", across.to_degrees());
        let up = wider(fov, 1.6, [0.0, 2f32.to_radians()]);
        assert!((up.to_degrees() - 64.0).abs() < 0.1);
        assert!(wider(fov, 0.56, [1.0, 0.0]) < 1.21 * fov);
    }

    #[test]
    fn a_camera_goes_on_as_it_went() {
        let at = |x: f32, yaw: f32| (WorldPos::new([0, 0], Vec3::new(x, 2.0, 5.0)), Quat::from_rotation_y(yaw));
        let (pos, turn) = further(at(1.0, 0.1), at(1.5, 0.14), 1.5);
        assert!((pos.pos.x - 2.25).abs() < 1e-5 && turn.angle_between(at(0.0, 0.2).1) < 2e-3);
        // Over the border of a cell too.
        let edge = CELL_METRES / 2.0;
        let (pos, _) = further(at(edge - 0.7, 0.0), at(edge - 0.2, 0.0), 1.0);
        assert!(pos.cell == [1, 0] && (pos.pos.x - (0.3 - edge)).abs() < 1e-3);
        // Put elsewhere, thrown around, or no time between the two.
        for (was, times) in [(at(9.0, 0.14), 1.5), (at(1.5, 1.0), 1.5), (at(1.0, 0.1), f32::INFINITY)] {
            assert_eq!(further(was, at(1.5, 0.14), times), at(1.5, 0.14));
        }
    }

    use super::*;

    #[test]
    fn a_thumb_pushes_as_far_as_it_is_moved() {
        let speed = |push, keys| {
            let mut c = Camera::new(WorldPos::default(), 0.4, -0.2);
            for _ in 0..600 {
                let input = Input {
                    push,
                    keys,
                    ..Input::default()
                };
                c.step(input, 1.0 / 120.0, 100.0);
            }
            c.velocity
        };
        let whole = speed([0.0, 0.0], keys::FORWARD);
        assert!(speed([0.0, 1.0], 0).distance(whole) < 0.01 * whole.length());
        assert!(speed([0.0, 0.5], 0).distance(whole * 0.5) < 0.01 * whole.length());
        // Not faster aslant, nor with a key as well.
        assert!(speed([1.0, 1.0], 0).length() < 1.01 * whole.length());
        assert!(speed([0.0, 1.0], keys::FORWARD).distance(whole) < 0.01 * whole.length());
        // A button's up is as gentle, alone and beside the stick.
        for push in [[0.0; 2], [0.0, 0.2]] {
            let input = Input { push, rise: 0.3, ..Input::default() };
            let mut c = Camera::new(WorldPos::default(), 0.4, 0.0);
            for _ in 0..600 {
                c.step(input, 1.0 / 120.0, 100.0);
            }
            assert!((c.velocity.y - 0.3 * whole.length()).abs() < 0.01 * whole.length());
        }
    }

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

    /// The camera as it was before anything could stop it.
    fn step_before(c: &mut Camera, input: Input, dt: f32, height: f32) {
        use std::f32::consts::TAU;
        c.yaw = (c.yaw - input.look[0] * RADIANS_PER_PIXEL).rem_euclid(TAU);
        c.pitch = (c.pitch - input.look[1] * RADIANS_PER_PIXEL).clamp(-STEEPEST, STEEPEST);
        c.share = (c.share * 1.25f32.powf(input.wheel)).clamp(SLOWEST_SHARE, 1.0);
        let axis = |plus: i32, minus: i32| {
            (input.keys & plus != 0) as i32 as f32 - (input.keys & minus != 0) as i32 as f32
        };
        let (x, z) = (
            axis(keys::RIGHT, keys::LEFT),
            axis(keys::BACK, keys::FORWARD),
        );
        let push = c.rotation() * Vec3::new(x, 0.0, z) + Vec3::Y * axis(keys::UP, keys::DOWN);
        let top = top_speed(height);
        let wanted = push.normalize_or_zero() * top * c.share;
        let keep = (-dt / EASE).exp();
        c.velocity = (wanted + (c.velocity - wanted) * keep).clamp_length_max(top);
        c.at = c.at.moved(c.velocity * dt);
    }

    #[test]
    fn with_noclip_on_nothing_changes_to_the_bit() {
        let mut rng = crate::shadergen::Rng::new(9);
        let mut one = Camera::new(
            WorldPos::new([3, -2], Vec3::new(40.0, 90.0, 7.0)),
            0.4,
            -0.2,
        );
        let mut two = one;
        for _ in 0..20_000 {
            let mut some = |n: usize| rng.below(n) as f32;
            let input = Input {
                keys: some(64) as i32,
                push: [0.0; 2],
                rise: 0.0,
                look: [some(41) - 20.0, some(41) - 20.0],
                wheel: (some(9) - 4.0) * 0.25,
            };
            let (dt, height) = (some(400) / 10_000.0, some(9000));
            one.step(input, dt, height);
            step_before(&mut two, input, dt, height);
            assert_eq!(one, two);
        }
    }

    #[test]
    fn a_wall_takes_the_speed_that_led_into_it() {
        let mut c = Camera::new(WorldPos::default(), 0.0, 0.0);
        fly(&mut c, keys::FORWARD | keys::RIGHT, 1.0, 100.0);
        let ahead = Input {
            keys: keys::FORWARD | keys::RIGHT,
            ..Default::default()
        };
        c.step_by(ahead, 0.01, 100.0, None, |_, way| way.with_x(0.0));
        assert!(c.velocity.x == 0.0 && c.velocity.z < -60.0);
    }

    #[test]
    fn it_knows_the_cell_in_the_middle_of_the_picture() {
        let at = |y, pitch| {
            let pos = Vec3::new(0.0, y, 0.0);
            Camera::new(WorldPos { cell: [2, 1], pos }, 0.0, pitch).looks_at()
        };
        assert_eq!(at(400.0, -1.5), [2, 1], "nearly straight down");
        assert_eq!(at(1000.0, -0.785), [2, -1], "1 km north");
        assert_eq!(at(2.0, 0.0), [2, 0], "level: 600 m ahead");
        assert_eq!(at(2.0, 0.5), [2, 0], "upwards: 600 m ahead");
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

    /// The world as it is: 81 x 81 cells.
    fn world() -> Option<Edge> {
        Edge::of((-40..=40).flat_map(|x| (-40..=40).map(move |z| [x, z])))
    }
    /// Metres from the middle of the world to its border.
    const BORDER: f32 = 40.5 * CELL_METRES;
    /// Holds these keys. Returns how far from the middle it came on the way, in x and in z.
    fn out(c: &mut Camera, held: i32, seconds: f32, dt: f32, height: f32) -> [f32; 2] {
        let mut most = [0.0_f32; 2];
        for _ in 0..(seconds / dt).round() as i32 {
            let input = Input {
                keys: held,
                ..Default::default()
            };
            c.step_by(input, dt, height, world(), |_, way| way);
            let at = c.at.from(WorldPos::default());
            most = [most[0].max(at.x.abs()), most[1].max(at.z.abs())];
        }
        most
    }

    #[test]
    fn nobody_flies_out_of_the_world() {
        // Straight out on each side and over the corners, slowly and at the highest speed, also where a picture
        // takes long.
        for eighth in 0..8 {
            for (height, dt) in [
                (0.0, 1.0 / 120.0),
                (10_000.0, 1.0 / 120.0),
                (10_000.0, 0.25),
            ] {
                let yaw = eighth as f32 * std::f32::consts::FRAC_PI_4;
                let near = Quat::from_rotation_y(yaw) * Vec3::NEG_Z * (39.0 * CELL_METRES);
                let mut c = Camera::new(WorldPos::default().moved(near), yaw, 0.0);
                let most = out(&mut c, keys::FORWARD, 200.0, dt, height);
                let far = most[0].max(most[1]);
                assert!(
                    far <= BORDER - STOPS + 0.1,
                    "{eighth} {height} {dt}: {most:?}"
                );
                assert!(
                    far > BORDER - STOPS - 6.0,
                    "{eighth} {height} {dt}: {most:?}"
                );
            }
        }
    }

    #[test]
    fn it_slows_down_softly_before_the_border() {
        let mut c = Camera::new(WorldPos::new([39, 0], Vec3::ZERO), 0.0, 0.0);
        let (mut before, mut hardest, mut at_500) = (0.0, 0.0_f32, 0.0);
        for i in 0..3600 {
            out(&mut c, keys::RIGHT, 0.0084, 1.0 / 120.0, 0.0);
            let (speed, left) = (c.speed(), BORDER - c.at.from(WorldPos::default()).x);
            if left > 500.0 {
                at_500 = speed;
            }
            if i > 120 {
                hardest = hardest.max((before - speed) * 120.0);
            }
            before = speed;
        }
        assert!(
            (at_500 - 100.0).abs() < 0.1,
            "nothing holds it before that: {at_500}"
        );
        assert!(before < 1.0, "it stands: {before}");
        assert!(hardest < 45.0, "{hardest} metres a second, each second");
    }

    #[test]
    fn along_the_border_and_back_in_it_is_as_fast_as_anywhere() {
        // Right at the end of the way out, on the eastern side.
        let place = WorldPos::new([40, 0], Vec3::X * (CELL_METRES * 0.5 - STOPS));
        for held in [keys::FORWARD, keys::BACK, keys::LEFT, keys::UP] {
            let (mut one, mut two) = (Camera::new(place, 0.0, 0.0), Camera::new(place, 0.0, 0.0));
            out(&mut one, held, 2.0, 1.0 / 120.0, 0.0);
            fly(&mut two, held, 2.0, 0.0);
            assert_eq!(one, two, "{held}");
        }
        // Aslant into it, it goes on along it.
        let mut c = Camera::new(place, 0.0, 0.0);
        out(&mut c, keys::FORWARD | keys::RIGHT, 2.0, 1.0 / 120.0, 0.0);
        let went = c.at.from(place);
        assert!(went.z < -130.0 && went.x.abs() < 0.1, "{went}");
    }

    #[test]
    fn whoever_was_put_outside_flies_back_in() {
        let place = WorldPos::new([-50, 45], Vec3::ZERO);
        let mut c = Camera::new(place, 0.0, 0.0);
        out(&mut c, keys::LEFT | keys::BACK, 5.0, 1.0 / 120.0, 0.0);
        assert!(
            c.at.from(place).length() < 0.1,
            "no further out: {:?}",
            c.at
        );
        let [x, z] = {
            out(&mut c, keys::RIGHT | keys::FORWARD, 120.0, 1.0 / 120.0, 0.0);
            c.at.cell
        };
        assert!(x > -40 && z < 40, "{x} {z}");
        // And who comes by the map stands a metre inside at most, and stays there.
        let mut c = Camera::new(
            WorldPos::new([40, 40], Vec3::new(280.25, 50.0, 280.25)),
            0.0,
            0.0,
        );
        out(&mut c, keys::RIGHT | keys::BACK, 5.0, 1.0 / 120.0, 0.0);
        assert_eq!(
            (c.at.cell, c.at.pos),
            ([40, 40], Vec3::new(280.25, 50.0, 280.25))
        );
    }

    #[test]
    fn whoever_does_nothing_beyond_the_stop_stays_there() {
        // A click on the map may put somebody a metre from the border, and a script outside.
        for x in [CELL_METRES * 0.5 - STOPS, 280.25, 2000.0] {
            for held in [0, keys::UP, keys::FORWARD] {
                let place = WorldPos::new([40, 0], Vec3::new(x, 50.0, 0.0));
                let mut c = Camera::new(place, 0.0, 0.0);
                out(&mut c, held, 1.0, 1.0 / 120.0, 0.0);
                let went = c.at.from(place);
                assert!(went.is_finite() && went.x == 0.0, "{x} {held}: {went}");
            }
        }
    }

    #[test]
    fn it_is_felt_only_by_who_wants_out() {
        let e = world().unwrap();
        let at = WorldPos::new([40, 0], Vec3::X * 260.0);
        assert!(e.is_felt(at, Vec3::X * 100.0));
        assert!(!e.is_felt(at, Vec3::NEG_X * 100.0) && !e.is_felt(at, Vec3::Z * 100.0));
        assert!(!e.is_felt(at, Vec3::ZERO));
        assert!(!e.is_felt(WorldPos::default(), Vec3::X * 2000.0));
    }

    #[test]
    fn a_zone_alone_has_no_border() {
        assert_eq!(Edge::of([[0, 0]].into_iter()), None);
        assert_eq!(Edge::of(std::iter::empty()), None);
        assert!(Edge::of((0..9).map(|i| [i % 3, i / 3])).is_some());
    }
}
