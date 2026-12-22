//! The one rule for detail, shared by the cook's proof, the streamer and the shaders.

/// `focal length in pixels / allowed error in pixels`: 1,964 rows at 60 degrees and 1.7
/// physical pixels. One metre of error is allowed from this many metres away.
pub const K_OVER_LIMIT: f32 = 1_000.5;

/// How much of the refinement band the morph uses. Below 1 so that a parent has fully
/// settled a little before its finer pages may start, whatever the rounding.
pub const BAND: f32 = 0.9;

/// Allowed error of tier `t`, in metres: 1/64 m, doubling.
pub const fn tier_error(tier: u8) -> f32 {
    (1u32 << tier) as f32 / 64.0
}

/// Distance from a camera to a group's sphere; zero inside it.
pub fn distance(sphere: [f32; 4], camera: [f32; 3]) -> f32 {
    let d = [sphere[0] - camera[0], sphere[1] - camera[1], sphere[2] - camera[2]];
    ((d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt() - sphere[3]).max(0.0)
}

/// Error on screen, in units of the limit, if the coarser version were shown.
pub fn screen_error(error: f32, distance: f32, k: f32) -> f32 {
    if error >= crate::NEVER { f32::INFINITY } else { error * k / distance.max(1e-6) }
}

/// Weight a group wants from distance alone: 0 is the coarser shape, 1 its own. A group
/// is drawn when this is above 0, all its pages are loaded, and every parent group is
/// drawn with weight 1. Otherwise its coarser form stays.
pub fn weight(screen_error: f32) -> f32 {
    ((screen_error - 1.0) / BAND).clamp(0.0, 1.0)
}
