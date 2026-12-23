//! The camera behind somebody on foot. It turns as it is told, keeps its distance, and comes closer when
//! something solid is between. Only the player's own machine needs it.

use glam::{Quat, Vec3};

/// The camera is a ball of this radius, so that nothing comes nearer to the lens. The caller sweeps it.
pub const LENS: f32 = 0.25;
/// Metres from the aim, on a wide screen and on a tall one.
const FAR: [f32; 2] = [5.5, 6.3];
/// Top to bottom, in degrees, the same two.
const OPEN: [f32; 2] = [56.0, 72.0];
/// Under a roof: this part of the distance, and so many degrees more.
const ROOF_NEAR: f32 = 0.65;
const ROOF_OPEN: f32 = 4.0;
/// Height above the feet of what it looks at, in the open and under a roof, and of the chest, which is
/// always in free air.
const AIM: [f32; 2] = [1.5, 1.3];
const CHEST: f32 = 1.2;
/// It is under a roof if there is one within so many metres. It takes about so many seconds to believe it.
const ROOF: f32 = 8.0;
const BELIEVES: f32 = 0.8;
/// Metres a second at which it goes out again. It comes in at once.
const OUT: f32 = 3.0;
/// It looks so many seconds ahead, and comes in for what will be between then, about this fast.
const AHEAD: f32 = 0.6;
const EASES_IN: f32 = 0.25;
/// Seconds that it lags behind in height, and the most it does, in metres.
const HEIGHT: f32 = 0.09;
const MOST_LAG: f32 = 0.6;
/// Kept free in front of what it meets.
const SKIN: f32 = 0.02;
/// Nearer to the chest than the first, the body isn't drawn; from the second on, all of it is.
const SHOWS: [f32; 2] = [0.7, 1.2];

/// How somebody stands, and how the player looks at them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Look {
    /// The feet as they are shown: without the jerk of a step.
    pub feet: Vec3,
    pub velocity: Vec3,
    /// Which way the camera looks. Without a turn it looks to -z.
    pub turn: Quat,
    /// The picture's width by its height.
    pub aspect: f32,
}

/// Where the camera is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shot {
    pub eye: Vec3,
    /// Top to bottom, in radians.
    pub fov: f32,
    /// How much of the body to draw, 0 to 1: it fades when the camera is in its neck.
    pub shows: f32,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Follow {
    /// The height of the feet as the camera follows them. None before the first picture.
    level: Option<f32>,
    out: f32,
    roof: f32,
}

/// The part of the way there after `dt` seconds, if it takes about `takes`.
fn part(dt: f32, takes: f32) -> f32 {
    1.0 - (-dt / takes).exp()
}
fn mix([a, b]: [f32; 2], part: f32) -> f32 {
    a + (b - a) * part
}

impl Follow {
    /// Forgets where it was. Call it when somebody is put elsewhere.
    pub fn new() -> Self {
        Self::default()
    }

    /// 1 under a roof, 0 in the open, and between on the way.
    pub fn roof(&self) -> f32 {
        self.roof
    }

    /// Goes on for `dt` seconds. `free` says which part of a way, 0 to 1, a ball of radius `LENS` gets from
    /// a place. It is asked up to five times. The places may count from another point each time, but
    /// not in height.
    pub fn go(&mut self, look: Look, dt: f32, mut free: impl FnMut(Vec3, Vec3) -> f32) -> Shot {
        let dt = dt.max(0.0);
        let tall = 1.0 - ((look.aspect - 0.7) / 0.8).clamp(0.0, 1.0);
        let chest = look.feet + Vec3::Y * CHEST;
        // The way from a chest that is `ahead` of this one to where the camera would like to be.
        let mut gets = |from: Vec3, way: Vec3| {
            let long = way.length();
            if long < 1e-4 {
                return 0.0;
            }
            let got = free(from, way).clamp(0.0, 1.0);
            if got < 1.0 {
                (got * long - SKIN).max(0.0)
            } else {
                long
            }
        };

        let covered = gets(chest, Vec3::Y * ROOF) < ROOF;
        let first = self.level.is_none();
        let believes = if first { 1.0 } else { part(dt, BELIEVES) };
        self.roof += (covered as u8 as f32 - self.roof) * believes;
        // Its height follows a little later, so that rough ground doesn't shake the picture.
        let level = self.level.unwrap_or(look.feet.y);
        let level = level + (look.feet.y - level) * part(dt, HEIGHT);
        let lag = (level - look.feet.y).clamp(-MOST_LAG, MOST_LAG);
        self.level = Some(look.feet.y + lag);

        let rise = Vec3::Y * (mix(AIM, self.roof) - CHEST + lag);
        let aim = chest + rise.normalize_or_zero() * gets(chest, rise);
        let far = mix(FAR, tall) * mix([1.0, ROOF_NEAR], self.roof);
        let back = look.turn * Vec3::Z;
        let now = gets(aim, back * far);
        // The same from where they will be soon.
        let way = look.velocity.with_y(0.0) * AHEAD;
        let soon = if way.length_squared() > 1.0 {
            let there = aim + way.normalize() * gets(aim, way);
            gets(there, back * far)
        } else {
            far
        };

        let to = now.min(soon);
        self.out = if first || now < self.out && now <= soon {
            now
        } else if to < self.out {
            (self.out + (to - self.out) * part(dt, EASES_IN)).min(now)
        } else {
            (self.out + OUT * dt).min(to)
        };
        let eye = aim + back * self.out;
        let near = eye.distance(chest);
        Shot {
            eye,
            fov: (mix(OPEN, tall) + ROOF_OPEN * self.roof).to_radians(),
            shows: ((near - SHOWS[0]) / (SHOWS[1] - SHOWS[0])).clamp(0.0, 1.0),
        }
    }
}
