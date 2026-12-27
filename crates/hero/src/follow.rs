//! The camera behind somebody on foot. It turns as it is told, keeps its distance, and comes closer when
//! something solid is between. Only the player's own machine needs it.

use glam::{Quat, Vec3};

/// The camera is a ball of this radius, so that nothing comes nearer to the lens. The caller sweeps it.
pub const LENS: f32 = 0.25;
/// Metres from the aim, on a wide screen and on a tall one.
const FAR: [f32; 2] = [4.6, 5.4];
/// Top to bottom, in degrees, the same two.
const OPEN: [f32; 2] = [52.0, 64.0];
/// It stands so many metres to the right, so that they don't hide where they go. Less the nearer it is.
const SIDE: [f32; 2] = [0.45, 0.2];
/// Under a roof: this part of the distance, and so many degrees more.
const ROOF_NEAR: f32 = 0.65;
const ROOF_OPEN: f32 = 4.0;
/// On a board at full speed: so many metres further off and so many degrees more, eased in about so many
/// seconds.
const FAST_FAR: f32 = 2.2;
const FAST_OPEN: f32 = 11.0;
const FAST_EASES: f32 = 0.9;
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
const MOST_AHEAD: f32 = 9.0;
const EASES_IN: f32 = 0.25;
/// Seconds that it lags behind in height, and the most it does, in metres.
const HEIGHT: f32 = 0.09;
const MOST_LAG: f32 = 0.6;
/// After a fall it sinks and comes up again, deepest after so many seconds: so many metres for each metre
/// a second above the first number, which a jump doesn't reach, and no more than the last.
const GIVES: f32 = 0.09;
const HARD: [f32; 3] = [8.0, 0.016, 0.4];
/// It looks past what is narrower than about this, a trunk or a post, instead of coming in.
const PAST: f32 = 0.6;
/// Kept free in front of what it meets.
const SKIN: f32 = 0.02;
/// It stays so far above water. If it suddenly must, it rises and sinks at so many metres a second.
const DRY: f32 = 0.35;
const RISES: f32 = 5.0;
const SINKS: f32 = 1.5;
/// With somebody under water it stays so far from its lower end, and from its still top at least the second and at most the
/// third: a zone's waves go up to 2 m lower than that, and through one the sky would flash up. In between it is half the
/// water's depth, for where it is shallow the waves are low. Whoever goes under takes it along this fast.
const WET: [f32; 3] = [0.4, 1.0, 2.1];
const DIVES: f32 = 6.0;
/// Nearer to the chest than the first, the body isn't drawn; from the second on, all of it is.
const SHOWS: [f32; 2] = [0.8, 1.3];
/// But who stands still always sees at least so much of themselves. It takes about so many seconds.
const STANDS: f32 = 0.5;
const SETTLES: f32 = 0.3;
/// With a wall or a slope behind them it rises and looks down on them, instead of coming in to their neck: just
/// so far that it gets this many metres away, but never steeper than this. It tries every so many radians. From
/// `BOWS` on it only goes up: it looks down no more, and they are lower in the picture.
const ENOUGH: f32 = 1.7;
const STEEP: f32 = 1.45;
const BOWS: f32 = 1.24;
/// The higher it rises, the nearer it stays, down to this, and the more it comes over them: so many metres ahead
/// of where it hangs from otherwise, for whoever has their back flat against a wall.
const ABOVE: f32 = 2.1;
const OVER: f32 = 0.3;
const TRIES: f32 = 0.2;
/// Where that is never enough it takes the best, unless it is less than the first distance, or the gain less than
/// the second. From there on it takes another so many metres until it rises all the way.
const WORTH: [f32; 2] = [0.8, 0.2];
const WHOLE: f32 = 0.3;
/// Whoever looks up more than this wants to see the sky, and it stays low behind them.
const UPWARDS: f32 = 0.25;
/// About so many seconds up, and down again.
const TILTS: [f32; 2] = [0.2, 0.5];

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
    /// The height of the water that they stand in.
    pub water: Option<f32>,
    /// They are under water: where that ends below, and its top. The camera stays in it with them.
    pub within: Option<[f32; 2]>,
    /// On a board, the part of its greatest speed. 0 on foot.
    pub fast: f32,
}

/// Where the camera is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shot {
    pub eye: Vec3,
    /// Which way it looks: as the player does, or more from above.
    pub turn: Quat,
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
    /// Metres that it is lifted to stay dry.
    lift: f32,
    fast: f32,
    /// Radians that it looks down more than the player does.
    tilt: f32,
    /// 1 for somebody who stands still, 0 on the way, and between.
    still: f32,
    /// Metres a second downwards in the last picture.
    falls: f32,
    /// How deep it sinks after a fall, and the seconds since then.
    sinks: [f32; 2],
}

/// The part of the way there after `dt` seconds, if it takes about `takes`.
fn part(dt: f32, takes: f32) -> f32 {
    1.0 - (-dt / takes).exp()
}
fn mix([a, b]: [f32; 2], part: f32) -> f32 {
    a + (b - a) * part
}

/// How far down it looks, in radians.
fn downwards(turn: Quat) -> f32 {
    -(turn * Vec3::NEG_Z).y.clamp(-1.0, 1.0).asin()
}
/// How far to rise, in radians, if it gets `straight` metres away without. `gets` says how far it gets then, up to
/// `ENOUGH`.
fn above(turn: Quat, straight: f32, mut gets: impl FnMut(f32) -> f32) -> f32 {
    let down = downwards(turn);
    let wants = (1.0 + down / UPWARDS).clamp(0.0, 1.0);
    if straight >= ENOUGH || wants == 0.0 {
        return 0.0;
    }
    let (mut most, mut best) = (straight, 0.0);
    let mut low = 0.0;
    while down + low < STEEP {
        let mut tilt = (low + TRIES).min(STEEP - down);
        let far = gets(tilt);
        if far > most {
            (most, best) = (far, tilt);
        }
        if far >= ENOUGH {
            for _ in 0..3 {
                let half = (low + tilt) * 0.5;
                if gets(half) >= ENOUGH {
                    tilt = half;
                } else {
                    low = half;
                }
            }
            // It begins at 0, when it is just not enough without.
            return tilt * wants;
        }
        low = tilt;
    }
    let worth = |over: f32| (over / WHOLE).clamp(0.0, 1.0);
    best * wants * worth(most - WORTH[0]) * worth(most - straight - WORTH[1])
}

impl Follow {
    /// Forgets where it was. Call it when somebody is put elsewhere.
    pub fn new() -> Self {
        Self::default()
    }

    /// They were carried upwards by so many metres: the camera goes along at once.
    pub fn rise(&mut self, by: f32) {
        self.level = self.level.map(|l| l + by);
    }

    /// 1 under a roof, 0 in the open, and between on the way.
    pub fn roof(&self) -> f32 {
        self.roof
    }

    /// Goes on for `dt` seconds. `free` says which part of a way, 0 to 1, a ball of radius `LENS` gets from
    /// a place. It is asked up to six times, up to eleven more for each of four ways if something is in them,
    /// up to twelve times for a better place above, now and where they will be soon, and once more in water. The places may count from another point
    /// each time, but not in height.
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

        // The same, but past narrow things: from so far to the left to so far to the right the way is blocked,
        // and that is not much. The lens must also be free where it ends, which it is if it can get there
        // from the side.
        let side = look.turn * Vec3::X;
        let most = PAST + 2.0 * LENS;
        let looks = |gets: &mut dyn FnMut(Vec3, Vec3) -> f32, from: Vec3, way: Vec3| {
            let long = way.length();
            let got = gets(from, way);
            if got >= long {
                return got;
            }
            let mut free = |from: Vec3, way: Vec3| gets(from, way) >= way.length();
            let mut edge = |side: Vec3| {
                let (mut blocked, mut clear) = (0.0, most);
                if !free(from, side * most) || !free(from + side * most, way) {
                    return most;
                }
                for _ in 0..3 {
                    let half = (blocked + clear) * 0.5;
                    if free(from + side * half, way) {
                        clear = half;
                    } else {
                        blocked = half;
                    }
                }
                (blocked + clear) * 0.5
            };
            let right = edge(side);
            if right < most
                && right + edge(-side) < most
                && free(from + side * most + way, -side * most)
            {
                long
            } else {
                got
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
        let falls = -look.velocity.y;
        self.sinks[1] += dt;
        if self.falls > HARD[0] && falls < self.falls * 0.2 {
            self.sinks = [((self.falls - HARD[0]) * HARD[1]).min(HARD[2]), 0.0];
        }
        self.falls = falls;
        let late = self.sinks[1] / GIVES;
        let lag = lag - self.sinks[0] * late * (1.0 - late).exp();

        let rise = Vec3::Y * (mix(AIM, self.roof) - CHEST + lag);
        let aim = chest + rise.normalize_or_zero() * gets(chest, rise);
        self.fast += (look.fast - self.fast) * part(dt, FAST_EASES);
        let far = (mix(FAR, tall) + FAST_FAR * self.fast) * mix([1.0, ROOF_NEAR], self.roof);
        // Straight back from the aim and a little to the side, in one line.
        let turn = |tilt: f32| look.turn * Quat::from_rotation_x(-tilt);
        let line = Vec3::new(mix(SIDE, tall) / mix(FAR, tall), 0.0, 1.0).normalize();
        let straight = looks(&mut gets, aim, turn(0.0) * line * far);
        let ahead = (look.turn * Vec3::NEG_Z).with_y(0.0).normalize_or_zero();
        // Where they will be soon: whoever runs back towards a wall sees it rise before they are there.
        let way = (look.velocity.with_y(0.0) * AHEAD).clamp_length_max(MOST_AHEAD);
        let step = if way.length_squared() > 1.0 {
            way.normalize() * gets(aim, way)
        } else {
            Vec3::ZERO
        };
        let straight_soon = if step == Vec3::ZERO {
            far
        } else {
            looks(&mut gets, aim + step, turn(0.0) * line * far)
        };
        let over = if straight.min(straight_soon) < ENOUGH || self.tilt > 0.0 {
            gets(aim, ahead * OVER)
        } else {
            0.0
        };
        let hangs = |tilt: f32| aim + ahead * over * (tilt / STEEP).clamp(0.0, 1.0);
        let wants = above(look.turn, straight, |tilt| {
            gets(hangs(tilt), turn(tilt) * line * ENOUGH)
        });
        let wants = wants.max(above(look.turn, straight_soon, |tilt| {
            gets(hangs(tilt) + step, turn(tilt) * line * ENOUGH)
        }));
        let takes = TILTS[(wants < self.tilt) as usize];
        self.tilt += (wants - self.tilt) * if first { 1.0 } else { part(dt, takes) };
        if self.tilt < 1e-3 {
            self.tilt = 0.0;
        }
        let back = turn(self.tilt) * line;
        let turn = turn(self.tilt.min((BOWS - downwards(look.turn)).max(0.0)));
        let far = mix([far, far.min(ABOVE)], (self.tilt * 2.0).min(1.0));
        let aim = hangs(self.tilt);
        let now = if self.tilt == 0.0 {
            straight
        } else {
            looks(&mut gets, aim, back * far)
        };
        // The same from where they will be soon.
        let soon = if step != Vec3::ZERO {
            looks(&mut gets, aim + step, back * far)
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
        let (lift, sinks) = match look.within {
            // Where the water is too low for that, the top counts.
            Some([low, high]) => {
                let under = ((high - low) * 0.5).clamp(WET[1], WET[2]);
                (eye.y.max(low + WET[0]).min(high - under) - eye.y, DIVES)
            }
            None => {
                let dry = look.water.map_or(0.0, |w| (w + DRY - eye.y).max(0.0));
                (dry, if self.lift < 0.0 { RISES } else { SINKS })
            }
        };
        self.lift = if first {
            lift
        } else {
            lift.clamp(self.lift - sinks * dt, self.lift + RISES.max(sinks) * dt)
        };
        let up = Vec3::Y * self.lift;
        let eye = eye + up.normalize_or_zero() * gets(eye, up);
        let near = eye.distance(chest);
        let still = look.velocity.length_squared() < 0.1;
        self.still +=
            (still as u8 as f32 - self.still) * if first { 1.0 } else { part(dt, SETTLES) };
        Shot {
            eye,
            turn,
            fov: (mix(OPEN, tall) + ROOF_OPEN * self.roof + FAST_OPEN * self.fast).to_radians(),
            shows: ((near - SHOWS[0]) / (SHOWS[1] - SHOWS[0])).clamp(STANDS * self.still, 1.0),
        }
    }
}
