//! Which zones stand so near that shaders of their own may show. All others show the baked look, so
//! nobody asks the card for their draw lists. A list costs time even while it is empty, and on phones
//! the first use of a shader takes about 3 MB that never come back.

/// Metres a zone comes nearer than its shaders reach before it counts, so that shapes that stick out
/// of its box have them too.
const EARLY: f32 = 60.0;
/// Its shaders get their first hidden draw this many metres sooner, and as far ahead as one flies in
/// so many seconds. There is one such draw a frame, and a zone has up to about 20 shaders.
const SOONER: f32 = 200.0;
const SECONDS: f32 = 1.5;
/// One that was near stays so for this many metres more.
const LINGER: f32 = 60.0;
/// Shaders that reach further than this show everywhere: pictures for comparing ask for that.
const EVERYWHERE: f32 = 3000.0;

#[derive(Default)]
pub struct Near {
    /// Places whose own shaders may show, and those where they may soon.
    shows: Vec<u32>,
    soon: Vec<u32>,
    all: bool,
    /// Places that came into `shows` or left it in the last `update`.
    pub changed: Vec<u32>,
}

/// Metres from a point to a box. Both in the same metres.
pub fn away(bounds: [f32; 6], from: [f32; 3]) -> f32 {
    let out = |i: usize| (bounds[i] - from[i]).max(from[i] - bounds[i + 3]).max(0.0);
    [0, 1, 2]
        .map(|i| out(i) * out(i))
        .iter()
        .sum::<f32>()
        .sqrt()
}

impl Near {
    pub fn new() -> Self {
        let room = || Vec::with_capacity(64);
        Near {
            shows: room(),
            soon: room(),
            all: false,
            changed: Vec::with_capacity(128),
        }
    }

    /// Metres within which places matter to `update`.
    pub fn sight(reach: f32, speed: f32) -> f32 {
        reach + EARLY + LINGER + SOONER + SECONDS * speed
    }

    pub fn everywhere(reach: f32) -> bool {
        reach >= EVERYWHERE
    }

    /// `around` names all places within `sight`, and how far away their boxes are. True if anything
    /// is different now.
    pub fn update(
        &mut self,
        reach: f32,
        speed: f32,
        around: impl Iterator<Item = (u32, f32)>,
    ) -> bool {
        let all = Self::everywhere(reach);
        let mut different = all != self.all;
        self.all = all;
        self.changed.clear();
        let old = [self.shows.len(), self.soon.len()];
        for (place, metres) in around {
            let ahead = SOONER + SECONDS * speed;
            for (list, far, n) in [
                (&mut self.shows, reach + EARLY, old[0]),
                (&mut self.soon, reach + EARLY + ahead, old[1]),
            ] {
                let was = list[..n].contains(&place);
                if metres <= far + if was { LINGER } else { 0.0 } {
                    list.push(place);
                }
            }
        }
        // The old ones are still in front of the new ones.
        let (before, now) = self.shows.split_at(old[0]);
        let (gone, came) = (
            before.iter().filter(|p| !now.contains(p)),
            now.iter().filter(|p| !before.contains(p)),
        );
        self.changed.extend(gone.chain(came));
        let (before, now) = self.soon.split_at(old[1]);
        different |= !self.changed.is_empty()
            || before.len() != now.len()
            || now.iter().any(|p| !before.contains(p));
        self.shows.drain(..old[0]);
        self.soon.drain(..old[1]);
        different
    }

    pub fn shows(&self, place: u32) -> bool {
        self.all || self.shows.contains(&place)
    }

    /// Whether any place of the kind shows its own shaders, and whether any will soon.
    pub fn kind(&self, of: impl Fn(u32) -> bool) -> [bool; 2] {
        [&self.shows, &self.soon].map(|l| self.all || l.iter().any(|&p| of(p)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_box_is_away_by_its_nearest_point() {
        let b = [-10.0, 0.0, -10.0, 10.0, 5.0, 10.0];
        assert_eq!(away(b, [0.0, 2.0, 0.0]), 0.0);
        assert_eq!(away(b, [13.0, 9.0, 0.0]), 5.0);
        assert_eq!(away(b, [0.0, -3.0, -14.0]), 5.0);
    }

    #[test]
    fn a_zone_is_warm_before_it_shows_and_does_not_flicker() {
        let mut n = Near::new();
        let mut at = |metres: f32, speed: f32| {
            let near = Some((7, metres)).filter(|_| metres <= Near::sight(240.0, speed));
            let different = n.update(240.0, speed, near.into_iter());
            (
                n.shows(7),
                n.kind(|p| p == 7)[1],
                different,
                n.changed.len(),
            )
        };
        assert_eq!(at(900.0, 0.0), (false, false, false, 0));
        assert_eq!(at(499.0, 0.0), (false, true, true, 0));
        assert_eq!(at(301.0, 0.0), (false, true, false, 0));
        assert_eq!(at(299.0, 0.0), (true, true, true, 1));
        // Back and forth over the edge changes nothing.
        for metres in [301.0, 299.0, 355.0] {
            assert_eq!(at(metres, 0.0), (true, true, false, 0));
        }
        assert_eq!(at(361.0, 0.0), (false, true, true, 1));
        assert_eq!(at(561.0, 0.0), (false, false, true, 0));
        // At 200 m/s the shaders have over two seconds from their first draw until they may show.
        assert_eq!(at(799.0, 200.0), (false, true, true, 0));
    }

    #[test]
    fn pictures_for_comparing_have_all_of_them() {
        let mut n = Near::new();
        assert!(n.update(1e9, 0.0, std::iter::empty()));
        assert!(n.shows(3) && n.kind(|_| false) == [true; 2]);
        assert!(!n.update(1e9, 0.0, std::iter::empty()));
    }
}
