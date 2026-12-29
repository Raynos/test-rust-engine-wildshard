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

/// `Cluster::flags`: how rough the painted look is, a number of five bits. 0 as it always was, 0.9; [`MATT`] has no highlight at
/// all; anything else is so many 16ths. Not on loose leaves. These stand here and not with `cluster_flags`, since every change
/// of that file makes all players fetch all tables again.
pub const FINISH: u32 = 31 << FINISH_AT;
pub const FINISH_AT: u32 = 9;
pub const MATT: u32 = 31;
/// Loose leaves have their points per leaf in bits 8 to 13, and room for one bit more: matt or not.
pub const MATT_LEAVES: u32 = 1 << 14;

/// The number for a cluster with these flags.
pub fn finish(flags: u32) -> u32 {
    if flags & crate::types::cluster_flags::LOOSE == 0 {
        (flags & FINISH) >> FINISH_AT
    } else if flags & MATT_LEAVES != 0 {
        MATT
    } else {
        0
    }
}

/// How rough that is. What is matt has a number that only says so.
pub fn rough(finish: u32) -> f32 {
    match finish {
        0 => 0.9,
        MATT => 100.0,
        n => n as f32 / 16.0,
    }
}

/// What a shader without a highlight has in its own text: how its painted look is finished. The kit writes it, `wgsl({ matt })`,
/// and refuses an author's own names that begin with `ws_`.
pub fn matt_text(shader: &str, finish: u32) -> String {
    format!("const ws_matt_{shader} = {finish}u;")
}

/// Whether this text says so of the shader, and with which number.
pub fn matt_of(text: &str, shader: &str) -> Option<u32> {
    let start = format!("const ws_matt_{shader} = ");
    let rest = &text[text.find(&start)? + start.len()..];
    rest[..rest.find("u;")?].parse().ok().filter(|n| (1..=MATT).contains(n))
}

/// What a shader has in its own text whose `move_` brings its thing out of sight before its own look ends: past that nothing of
/// it is drawn. The kit writes it, `wgsl({ ends: 'own look' })`. To a page that doesn't know it, it is a constant that nobody asks.
pub fn ends_text(shader: &str) -> String {
    format!("const ws_ends_{shader} = 1u;")
}

/// Whether this text says so of the shader.
pub fn ends_of(text: &str, shader: &str) -> bool {
    text.contains(&ends_text(shader))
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

    #[test]
    fn the_finish_has_bits_of_its_own() {
        use crate::types::cluster_flags::*;
        let taken = DOUBLE_SIDED | FLAT | UNLIT | MASK | BLEND | ADD | HAS_UV | LOOSE | NO_SHADOW;
        assert_eq!((taken | FAR_LOOK) & FINISH, 0);
        assert_eq!((taken | 63 << 8 | 0xffff << 16) & MATT_LEAVES, 0, "leaves have their points and their width there");
        assert_eq!([taken & !LOOSE, LOOSE | 12 << 8, LOOSE | MATT_LEAVES | 4 << 8].map(finish), [0, 0, MATT]);
        assert_eq!(finish(19 << 9 | FAR_LOOK | NO_SHADOW), 19);
        assert_eq!([0, 19, MATT].map(rough), [0.9, 1.1875, 100.0]);
    }

    #[test]
    fn a_shader_says_it_in_its_own_text() {
        let text = [matt_text("sand_two", 19), matt_text("sand", MATT)].join("\n");
        assert_eq!(["sand", "sand_two", "san", "two"].map(|n| matt_of(&text, n)), [Some(MATT), Some(19), None, None]);
        assert_eq!([matt_text("a", 0), matt_text("a", 32), "const ws_matt_a = true;".into()].map(|t| matt_of(&t, "a")), [None; 3]);
    }
}
