//! Whether pictures keep coming late, so that whatever can wait makes room for them. A phone gets hot while it loads, and then
//! has half its power or less: nothing at the start of a visit tells that beforehand.

/// A picture that takes so many times what it should is late.
const LATE: f32 = 1.5;
/// Seconds that it remembers.
const REMEMBERS: f32 = 1.5;
/// The late share of its time from which on it is strained, and below which it isn't any more.
const SHARE: [f32; 2] = [0.1, 0.25];

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Strain {
    late: f32,
    is: bool,
}

impl Strain {
    /// A picture came `gap` seconds after the one before, where `due` would have been right. Counted by time and not by
    /// pictures, or a few long waits would hide among many short ones. Whoever was away for a second wasn't late.
    pub fn took(&mut self, gap: f32, due: f32) -> bool {
        if gap > 0.0 && gap < 1.0 {
            let late = (gap > due * LATE) as u8 as f32;
            self.late += (late - self.late) * (gap / REMEMBERS).min(1.0);
            self.is = self.late > SHARE[!self.is as usize];
        }
        self.is
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const DUE: f32 = 1.0 / 60.0;

    fn after(s: &mut Strain, seconds: f32, gaps: &[f32]) -> bool {
        let (mut t, mut is) = (0.0, s.is);
        for &g in gaps.iter().cycle() {
            is = s.took(g, DUE);
            t += g;
            if t >= seconds {
                break;
            }
        }
        is
    }

    #[test]
    fn one_late_picture_is_no_strain_and_many_are() {
        let mut s = Strain::default();
        assert!(!after(&mut s, 5.0, &[DUE]));
        assert!(!s.took(0.2, DUE), "a hiccup of 0.2 s");
        assert!(!after(&mut s, 5.0, &[DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, 2.0 * DUE]));
        assert!(after(&mut s, 2.0, &[4.0 * DUE]), "15 pictures a second");
    }

    #[test]
    fn it_ends_when_pictures_are_in_time_again_and_does_not_flicker() {
        let mut s = Strain::default();
        assert!(after(&mut s, 3.0, &[3.0 * DUE]));
        // A sixth of its time is late: it stays what it was.
        let some = [DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, DUE, 2.0 * DUE];
        assert!(after(&mut s, 6.0, &some));
        assert!(!after(&mut s, 6.0, &[DUE]));
        assert!(!after(&mut s, 6.0, &some));
    }

    #[test]
    fn a_page_that_was_away_was_not_late() {
        let mut s = Strain::default();
        assert!(!s.took(30.0, DUE) && !s.took(f32::NAN, DUE) && !s.took(-1.0, DUE));
        assert_eq!(s, Strain::default());
    }
}
