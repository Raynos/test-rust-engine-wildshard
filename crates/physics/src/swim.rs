//! Swimming: on top of the water where it is too deep to stand, and under it for who dives. The numbers are
//! those of a game about divers.

use crate::walker::{STEP, Wish};
use glam::Vec3;

/// Water over the feet from which one swims, and less than which one stands again, in metres.
const DEEP: [f32; 2] = [1.25, 1.05];
/// The feet of who floats hang so far under the surface. A swimmer's clip lies as high above its feet.
pub const FLOATS: f32 = 1.35;
/// This much deeper one is under water, and this near to the top one is out of it again.
const UNDER: f32 = 1.2;
const TOP: f32 = 0.06;
/// Metres a second on top and under water, and in a hurry.
const ON_TOP: [f32; 2] = [4.2, 6.0];
const BELOW: [f32; 2] = [5.0, 7.5];
/// Per second: how soon the speed follows, how soon a fall into the water ends, and how the water lifts who floats.
const FOLLOWS: f32 = 5.6;
const LIFTS: f32 = 6.0;
/// Metres a second for each metre that one floats too high or low, and at most.
const BOBS: f32 = 4.0;
const BOBS_MOST: f32 = 4.0;
/// Metres a second upwards out of the water: onto what is 1.3 m above it.
const HOPS: f32 = 11.0;
/// Radians of a look up or down that still mean straight ahead: who looks at somebody from behind looks down.
const LEVEL: [f32; 2] = [-0.34, 0.02];
/// Who swims ahead on top and looks further down than this dives, as the sine of 0.6 radians.
const DIVES: f32 = -0.565;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) enum Swim {
    #[default]
    No,
    Top,
    Under {
        /// Fell in, and comes up without doing anything.
        rises: bool,
    },
}

/// The part of a gap that closes in one step, at so much each second.
fn part(each: f32) -> f32 {
    1.0 - (-each * STEP).exp()
}

/// The way of a stroke for where the eyes look: radians upwards.
pub(crate) fn pitch(look: Vec3) -> f32 {
    let up = look.normalize_or_zero().y.clamp(-1.0, 1.0).asin();
    (up - up.clamp(LEVEL[0], LEVEL[1])) * 1.3
}
/// The same as a slope.
fn slope(look: Vec3) -> f32 {
    pitch(look).clamp(-1.4, 1.4).tan()
}

impl Swim {
    /// Jump was pressed: out of the water, if it is on top. Whether it swims, so that nothing else jumps.
    pub fn hop(&mut self, velocity: &mut Vec3) -> bool {
        if *self == Swim::Top {
            *self = Swim::No;
            velocity.y = HOPS;
            return true;
        }
        *self != Swim::No
    }

    /// The speed after a step in the water whose surface is `deep` metres above the feet, if one swims there.
    pub fn swim(
        &mut self,
        deep: Option<f32>,
        stands: bool,
        velocity: Vec3,
        wish: &Wish,
    ) -> Option<Vec3> {
        let deep = deep.unwrap_or(0.0);
        let least = match self {
            // Whoever hops out isn't caught again on the way up.
            Swim::No if velocity.y > 0.5 => f32::INFINITY,
            Swim::No => DEEP[0],
            _ if stands => DEEP[1],
            _ => 0.3,
        };
        if deep < least {
            *self = Swim::No;
            return None;
        }
        if *self == Swim::No {
            // Whoever comes in at the top is on top of it. Whoever is put under water, or gets off something there, stays
            // as deep as they are.
            *self = if deep > FLOATS + UNDER {
                Swim::Under { rises: false }
            } else {
                Swim::Top
            };
        }
        if *self == Swim::Top {
            let ahead = wish.look.with_y(0.0).normalize_or_zero();
            let dives = wish.look.y < DIVES && wish.way.dot(ahead) > 0.5 && !wish.holds;
            if wish.up < -0.5 || dives {
                *self = Swim::Under { rises: false };
            } else if deep > FLOATS + UNDER {
                // On top nobody gets so deep but by a fall from high up.
                *self = Swim::Under { rises: true };
            }
        }
        let way = wish.way.with_y(0.0).clamp_length_max(1.0);
        let run = wish.run as usize;
        Some(match self {
            Swim::Under { rises } => {
                let up = if wish.holds { 1.0 } else { wish.up };
                let ahead = wish.look.with_y(0.0).normalize_or_zero();
                let to = (way + Vec3::Y * (way.dot(ahead) * slope(wish.look))).normalize_or_zero()
                    * way.length();
                *rises &= to == Vec3::ZERO && up == 0.0;
                let up = if *rises { 0.6 } else { up };
                let to = (to + Vec3::Y * up).clamp_length_max(1.0) * BELOW[run];
                let over = deep - FLOATS;
                if over < TOP && to.y >= 0.0 {
                    *self = Swim::Top;
                }
                let v = velocity + (to - velocity) * part(FOLLOWS);
                // Not out of the water.
                v.with_y(v.y.min(over.max(0.0) * BOBS + 0.2))
            }
            _ => {
                let level = velocity.with_y(0.0);
                let level = level + (way * ON_TOP[run] - level) * part(FOLLOWS);
                let up = ((deep - FLOATS) * BOBS).clamp(-BOBS_MOST, BOBS_MOST);
                level.with_y(velocity.y + (up - velocity.y) * part(LIFTS))
            }
        })
    }

    /// How somebody swims whom something carries, `deep` metres under the top.
    pub fn carried(deep: Option<f32>) -> Swim {
        match deep {
            Some(d) if d > FLOATS + UNDER => Swim::Under { rises: false },
            _ => Swim::No,
        }
    }

    /// None out of the water, else whether it is under it.
    pub fn is_under(&self) -> Option<bool> {
        match self {
            Swim::No => None,
            Swim::Top => Some(false),
            Swim::Under { .. } => Some(true),
        }
    }
}
