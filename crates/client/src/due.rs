//! When the people of a zone are asked for. They come after all that is nearer, but not after all there is: a phone in a heavy
//! zone, or anybody who walks on, may not have a single picture for half a minute in which nothing at all is waited for. Whoever
//! went on before that had seen nobody.

/// So many seconds in a zone, and its people don't wait any longer for what else is still to come.
const PATIENCE: f32 = 3.0;
/// Faster than this, in metres a second, one only flies past, and gets no file of some megabytes from every zone below. A
/// board does 40.
pub const HURRIES: f32 = 60.0;

/// The zone one is in, and since when.
#[derive(Debug, Default)]
pub struct Due {
    zone: String,
    seconds: f32,
}
impl Due {
    /// Once before each picture. `calm`: nothing at all is waited for. `speed`: metres a second. True: whoever lives in this zone may be asked for.
    pub fn is(&mut self, zone: &str, calm: bool, speed: f32, dt: f32) -> bool {
        if self.zone != zone {
            (self.zone, self.seconds) = (zone.to_owned(), 0.0);
        }
        if speed <= HURRIES {
            self.seconds += dt;
        }
        calm || self.seconds >= PATIENCE
    }
}

/// Nobody waits for the file of a zone that one has left, if somebody lives where one is now: else those would come only after a
/// whole load for nothing, and it would send away whoever is here already. `lives`: somebody lives in `zone`.
pub fn is_left(comes: &str, zone: &str, lives: bool) -> bool {
    lives && comes != zone
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::skies::{Own, Skies};
    use stream::brain::Stats;
    const DT: f32 = 1.0 / 30.0;

    fn waits(due: &mut Due, zone: &str, speed: f32, calm: impl Fn(f32) -> bool) -> Option<f32> {
        (0..750).map(|n| n as f32 * DT).find(|&t| due.is(zone, calm(t), speed, DT))
    }

    #[test]
    fn people_come_though_the_rest_is_never_all_there() {
        let mut due = Due::default();
        for zone in ["a", "b", "a", "b"] {
            let after = waits(&mut due, zone, 6.0, |_| false).expect("nobody in 25 s");
            assert!((2.5..3.5).contains(&after), "{zone}: after {after} s");
        }
    }
    /// What the streamer has left and what the sky lacks count together, as in `World::unsettled`.
    #[test]
    fn a_phone_whose_sky_or_ground_is_not_whole_gets_people_all_the_same() {
        let (old, new) = ([0, 0], [5, 5]);
        for (queued, own) in [(0, Own::NoClouds), (0, Own::Nothing), (1, Own::Whole), (1, Own::NoClouds)] {
            let mut skies = Skies::new(true);
            skies.step(old, [0.0; 2], |_| true, |_| Own::Whole, None);
            skies.jump();
            let stats = Stats { queued, ..Stats::default() };
            let mut due = Due::default();
            let asks = (0..300).map(|n| n as f32 * DT).find(|_| {
                skies.step(new, [0.0; 2], |_| true, |c| if c == old { Own::Whole } else { own }, Some(DT));
                let left = stats.unsettled() + skies.unsettled();
                assert!(left > 0, "{own:?}, {queued} to load: something has to be missing all the time");
                due.is("new", left == 0, 0.0, DT)
            });
            let after = asks.unwrap_or_else(|| panic!("{own:?}, {queued} to load: nobody was asked for in 10 s"));
            assert!((2.5..3.5).contains(&after), "{own:?}, {queued} to load: after {after} s");
        }
    }
    #[test]
    fn they_come_sooner_where_all_is_there() {
        let mut due = Due::default();
        assert_eq!(waits(&mut due, "a", 0.0, |_| true), Some(0.0));
        let after = waits(&mut due, "b", 0.0, |t| t > 1.0).unwrap();
        assert!((1.0..1.1).contains(&after), "after {after} s");
    }
    #[test]
    fn whoever_flies_past_asks_for_nobody() {
        let mut due = Due::default();
        assert_eq!(waits(&mut due, "a", 200.0, |_| false), None);
        assert!(waits(&mut due, "a", 5.0, |_| false).is_some());
    }
    #[test]
    fn whoever_has_left_a_zone_waits_no_more_for_its_people() {
        assert!(is_left("a", "b", true));
        assert!(!is_left("a", "a", true));
        // Nobody else is wanted, and one still sees them over the edge.
        assert!(!is_left("a", "b", false));
    }
}
