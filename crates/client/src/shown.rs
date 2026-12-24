//! The clock that water, smoke, leaves and skies move by. Shaders get it as 32 bits, and the longer it runs, the
//! coarser its steps: a tenth of a millisecond after half an hour, two after four and a half hours, and then what
//! moves judders. So it is put back to 0 now and then. Whatever goes by sin(time) is somewhere else after that, so it
//! only happens when nobody can see it: after a while without a picture (another tab, a sleeping Mac), or at a jump
//! into another cell. Who never leaves the page for so long keeps the coarser steps, but never sees a jump.
//!
//! Only shaders go by it. Movers, inhabitants and whoever stands on them have the clock of the paths.

/// Seconds after which it may be put back. Its steps are half a millisecond then, a sixteenth of a fast screen's frame.
const LONG: f64 = 7200.0;
/// So many seconds without a picture, and nobody remembers where a cloud was.
const AWAY: f64 = 60.0;

#[derive(Debug, Default)]
pub struct Shown {
    /// What the flight's time was when this one was 0.
    from: f64,
}

impl Shown {
    /// Seconds for this picture. `time` is that of the flight, `gap` the seconds since the last picture, `jumped`
    /// whether this one is of another cell.
    pub fn go(&mut self, time: f64, gap: f64, jumped: bool) -> f64 {
        if time - self.from > LONG && (gap > AWAY || jumped) {
            self.from = time;
        }
        time - self.from
    }
}

/// `late` has, for each cell, from which part on its models came late, and when by this clock. If the clock was put
/// back they have grown in long ago, or they would do so once more when it gets there. Gives the cells that changed.
pub fn put_back(late: &mut [(u32, f32)], before: f32, now: f32) -> Vec<usize> {
    if now >= before {
        return Vec::new();
    }
    let grown = |(i, l): (usize, &mut (u32, f32))| (std::mem::take(l).0 > 0).then_some(i);
    late.iter_mut().enumerate().filter_map(grown).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Runs at 120 pictures a second would take long: steps of a second are enough here.
    fn run(s: &mut Shown, from: u32, to: u32) -> f64 {
        (from..=to).fold(0.0, |_, t| s.go(f64::from(t), 1.0, false))
    }

    #[test]
    fn a_page_left_open_over_night_has_a_fine_clock_again_at_the_next_look() {
        let (mut s, night) = (Shown::default(), 9 * 3600);
        assert_eq!(run(&mut s, 0, night), f64::from(night));
        let t = s.go(f64::from(night) + 0.1, 61.0, false) as f32;
        assert!(t.next_up() - t < 0.0005, "steps of {} s", t.next_up() - t);
        // And it goes on from there.
        let after = s.go(f64::from(night) + 1.1, 0.008, false);
        assert!((after - f64::from(t) - 1.0).abs() < 1e-6, "{after}");
    }

    #[test]
    fn a_jump_into_another_cell_does_it_too() {
        let mut s = Shown::default();
        run(&mut s, 0, 7300);
        assert_eq!(s.go(7300.0, 0.008, true), 0.0);
    }

    #[test]
    fn nobody_sees_it_jump() {
        let mut s = Shown::default();
        // However long, as long as there are pictures.
        assert_eq!(run(&mut s, 0, 100_000), 100_000.0);
        // Nor after a short look at another tab.
        assert_eq!(s.go(100_000.1, 20.0, false), 100_000.1);
        // And in the first two hours never.
        let mut s = Shown::default();
        run(&mut s, 0, 7000);
        assert_eq!(s.go(7000.1, 5000.0, true), 7000.1);
    }

    #[test]
    fn late_models_do_not_grow_in_twice() {
        let mut late = [(0, 0.0), (5, 7100.0), (0, 0.0), (1, 30.0)];
        assert!(put_back(&mut late, 7299.0, 7300.0).is_empty());
        assert_eq!(late[1], (5, 7100.0));
        assert_eq!(put_back(&mut late, 7300.0, 0.0), [1, 3]);
        assert!(late.iter().all(|l| l.0 == 0));
    }
}
