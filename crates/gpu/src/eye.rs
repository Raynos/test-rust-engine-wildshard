//! An eye that gets used to dark and bright, for a zone that asks for one: it closes a little in glare and opens in the dark.
//! `wgsl/eye.wgsl` measures and follows, `eye_meter.rs` runs that on the card, and here stands what it goes by.
//!
//! It belongs to the camera. Its limits come out of nothing at the zone's own border, so a neighbour's picture stays as it is, and
//! whatever it is told, the light itself only ever goes a part of its way in a picture.

/// Pictures from one reading to the next. It follows in every one.
const EVERY: u32 = 8;
/// Whoever flies out of the zone faster than the eye follows takes the rest of its way along, for so many seconds at most.
const LEAVES: f64 = 4.0;
/// Longer than this no picture counts, or a page that nobody saw for a while would jump. In seconds.
const LONGEST: f32 = 0.25;
/// As log2 of a brightness: no picture is as bright, so this side never says anything of it.
const NEVER: f32 = 20.0;

/// One of its two ways to go, all in stops, that is log2.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Side {
    /// The picture's brightness from which on it goes that way.
    pub from: f32,
    /// The same for the brightest eighth of the picture.
    pub top: f32,
    /// How far it goes at most.
    pub to: f32,
}

impl Side {
    /// Out of what a zone says: brightness as it is, and `to` as times the light. A `top` of 0 is none.
    pub fn new([from, top, to]: [f32; 3]) -> Side {
        Side { from: from.log2(), top: if top > 0.0 { top.log2() } else { NEVER }, to: to.log2() }
    }

    fn mix(self, b: Side, t: f32) -> Side {
        let mix = |a: f32, b: f32| a * (1.0 - t) + b * t;
        Side { from: mix(self.from, b.from), top: mix(self.top, b.top), to: mix(self.to, b.to) }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Eye {
    pub bright: Side,
    pub dark: Side,
    /// Each second it covers 1 - e^-x of what is left of its way, opening and closing.
    pub speed: [f32; 2],
}

impl Eye {
    /// `share`: how much of it there is here, from 0 at the border to 1 inside. `halls`: the eye of the zone's halls, and how far
    /// in one of them the camera is.
    pub fn here(self, share: f32, halls: Option<([Side; 2], f32)>) -> Eye {
        let [mut bright, mut dark] = [self.bright, self.dark];
        if let Some((hall, t)) = halls {
            (bright, dark) = (bright.mix(hall[0], t), dark.mix(hall[1], t));
        }
        bright.to *= share;
        dark.to *= share;
        Eye { bright, dark, speed: self.speed }
    }
}

/// What the card is told of a picture.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Step {
    pub eye: Eye,
    /// How much of its way it goes, opening and closing.
    pub rates: [f32; 2],
    pub measures: bool,
}

impl Step {
    /// `Reading` in eye.wgsl. `lens`: the share of its way that a lens goes which takes over now, or 0.
    pub fn row(&self, part: [f32; 2], lens: f32) -> [f32; 12] {
        let (b, d, [up, down]) = (self.eye.bright, self.eye.dark, self.rates);
        [part[0], part[1], up, down, b.from, b.top, b.to, self.measures as u32 as f32, d.from, d.top, d.to, lens]
    }
}

/// When it measures, and how far it goes in each picture.
#[derive(Debug, Default)]
pub struct Follows {
    /// The eye of the last picture, and when the zone last had one.
    eye: Option<(Eye, f64)>,
    last: Option<f64>,
    since: u32,
}

impl Follows {
    /// The eye of this picture: the zone's, or the rest of one on its way out. `jumps`: the picture is from elsewhere than the last
    /// one, or one to compare, and nothing of the last counts in it.
    fn now(&mut self, eye: Option<Eye>, jumps: bool, now: f64) -> Option<Eye> {
        if let Some(eye) = eye {
            self.eye = Some((eye, now));
        } else if jumps || self.eye.is_some_and(|(_, at)| now - at > LEAVES * 1000.0) {
            *self = Follows::default();
        }
        eye.or_else(|| self.eye.map(|(e, _)| e.here(0.0, None)))
    }

    /// Before a picture is shown, only for one that jumps: it is measured, and the eye is there at once. Two such pictures of
    /// the same light are the same.
    pub fn at_once(&mut self, eye: Option<Eye>, now: f64) -> Option<Step> {
        let eye = self.now(eye, true, now)?;
        (self.last, self.since) = (Some(now), 0);
        Some(Step { eye, rates: [1.0; 2], measures: true })
    }

    /// At the end of every other picture, for the next one.
    pub fn slowly(&mut self, eye: Option<Eye>, now: f64) -> Option<Step> {
        let eye = self.now(eye, false, now)?;
        let is_first = self.last.is_none();
        let passed = self.last.replace(now).map_or(0.0, |last| ((now - last) / 1000.0) as f32).clamp(0.0, LONGEST);
        self.since += 1;
        let measures = is_first || self.since >= EVERY;
        if measures {
            self.since = 0;
        }
        Some(Step { eye, rates: eye.speed.map(|s| 1.0 - (-passed * s).exp()), measures })
    }

    /// Whether the light is still an eye's to say.
    pub fn is_on(&self) -> bool {
        self.eye.is_some()
    }

    /// Something else says it from now on. Gives the eye that said it until now.
    pub fn stop(&mut self) -> Option<Eye> {
        std::mem::take(self).eye.map(|(eye, _)| eye)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn eye() -> Eye {
        Eye { bright: Side::new([0.42, 0.0, 0.66]), dark: Side::new([0.16, 0.24, 1.7]), speed: [1.5, 3.0] }
    }

    #[test]
    fn a_zone_without_one_has_nothing_to_do() {
        let mut f = Follows::default();
        assert!((0..100).all(|i| f.slowly(None, i as f64 * 16.0).is_none() && f.at_once(None, i as f64 * 16.0).is_none()));
        assert!(!f.is_on() && f.stop().is_none());
    }

    #[test]
    fn it_comes_out_of_nothing_at_the_border_and_every_picture_is_a_small_step() {
        let at = |share| eye().here(share, None);
        assert_eq!((at(0.0).bright.to, at(0.0).dark.to), (0.0, 0.0));
        assert_eq!(at(1.0), eye());
        let mut f = Follows::default();
        for i in 0..600 {
            let s = f.slowly(Some(at((i as f32 / 300.0).min(1.0))), i as f64 * 16.0).unwrap();
            assert!(s.rates.iter().all(|r| *r < 0.05), "{s:?}");
            assert_eq!(s.measures, i % 8 == 0, "{i}");
        }
        // After a pause it goes on, and doesn't jump.
        assert!(f.slowly(Some(eye()), 1e7).unwrap().rates[0] < 0.32);
    }

    #[test]
    fn whoever_flies_out_takes_the_rest_along_and_then_it_is_over() {
        let mut f = Follows::default();
        f.slowly(Some(eye()), 0.0);
        let s = f.slowly(None, 100.0).unwrap();
        assert_eq!((s.eye.bright.to, s.eye.dark.to), (0.0, 0.0), "back to the light as it is");
        assert!(f.slowly(None, 3900.0).is_some() && f.slowly(None, 4100.0).is_none() && !f.is_on());
        f.slowly(Some(eye()), 5000.0);
        assert!(f.at_once(None, 5016.0).is_none() && !f.is_on(), "a picture from elsewhere has none of it");
    }

    #[test]
    fn a_picture_to_compare_takes_its_own_light_whole() {
        let mut f = Follows::default();
        f.slowly(Some(eye()), 0.0);
        let [a, b] = [16.0, 999.0].map(|now| f.at_once(Some(eye()), now).unwrap());
        assert_eq!(a, b);
        assert_eq!((a.rates, a.measures), ([1.0; 2], true));
    }

    #[test]
    fn a_hall_has_an_eye_of_its_own() {
        let halls = [Side::new([0.1, 0.0, 0.8]), Side::new([0.1, 0.0, 1.4])];
        let at = |t| eye().here(1.0, Some((halls, t)));
        assert_eq!((at(0.0), at(1.0).bright, at(1.0).dark), (eye(), halls[0], halls[1]));
        let ways: Vec<f32> = (0..=50).map(|i| at(i as f32 / 50.0).bright.from).collect();
        assert!(ways.windows(2).all(|w| w[0] > w[1] && w[0] - w[1] < 0.05));
    }
}
