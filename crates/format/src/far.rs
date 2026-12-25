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
