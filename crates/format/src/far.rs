//! How much a far point is of a look that keeps its picture (`material_flags::KEEPS`).
//!
//! Far points wear the painted look and have no use for the v of a texture. So their v says it, of two such looks at
//! once: 63rds of the first, and 64 times the 63rds of the second, as one whole number of 4096ths. In a pack these are
//! the first two numbers of `parts::LIT`, which are 0 without such a look: a zone that has none pays nothing, and to a
//! page that doesn't know of it, or in a file from before, nothing is there.
//!
//! The number must be taken apart before it is averaged or slid, never after.

/// All of it is this look.
pub const WHOLE: u8 = 63;

/// Whether a page draws a shape with these `cluster_flags` in the look that its points keep: `cull` in cull.wgsl. One
/// side or two is all the same, but the page has no such pipeline for what has holes or can be seen through.
pub fn worn(flags: u32) -> bool {
    use crate::types::cluster_flags::{ADD, BLEND, FAR_LOOK, LOOSE, MASK};
    flags & (FAR_LOOK | LOOSE | MASK | BLEND | ADD) == FAR_LOOK
}

/// Both shares as the one number.
pub fn join(shares: [u8; 2]) -> i32 {
    shares[0].min(WHOLE) as i32 | (shares[1].min(WHOLE) as i32) << 6
}

/// The other way round.
pub fn split(v: i32) -> [u8; 2] {
    [v & 63, v >> 6 & 63].map(|s| s as u8)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_sides_are_worn_and_holes_are_not() {
        use crate::types::cluster_flags::{BLEND, DOUBLE_SIDED, FAR_LOOK, FLAT, LOOSE, MASK};
        assert!([0, DOUBLE_SIDED, FLAT, DOUBLE_SIDED | FLAT].iter().all(|f| worn(FAR_LOOK | f)));
        assert!([MASK, BLEND, LOOSE].iter().all(|f| !worn(FAR_LOOK | f)));
        assert!(!worn(DOUBLE_SIDED), "it keeps no picture");
    }

    #[test]
    fn shares_come_back_and_fit_beside_the_ground() {
        for a in 0..=WHOLE {
            for b in 0..=WHOLE {
                let v = join([a, b]);
                assert!((0..4096).contains(&v));
                assert_eq!(split(v), [a, b]);
            }
        }
        assert_eq!(join([200, 0]), 63, "never into the other's share");
    }
}
