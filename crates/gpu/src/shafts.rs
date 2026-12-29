//! When it is made what a zone's shafts of sun need on the card: `wgsl/shafts.wgsl`. Hardly any zone has them, so nobody else
//! pays for them, not even at the start, and the glow never waits for them.

/// So long takes whatever comes after the first pictures until it is wholly in.
const COMES_MS: f64 = 1200.0;

/// How far something has come in, 0 to 1, that was there first at `from`.
pub fn come_in(from: f64, now: f64) -> f32 {
    let t = ((now - from) / COMES_MS).clamp(0.0, 1.0) as f32;
    t * t * (3.0 - 2.0 * t)
}

/// `S`, the steps, and `P`, the pictures that they draw on. Both are made where somebody first wants them, and then stay.
#[derive(Debug)]
pub struct Shafts<S, P> {
    steps: Option<S>,
    pictures: Option<P>,
    /// Since when all of it is there.
    since: Option<f64>,
    /// It can't be made here. The world does without, and nobody tries it again in each picture.
    fails: bool,
}

impl<S, P> Default for Shafts<S, P> {
    fn default() -> Self {
        Shafts { steps: None, pictures: None, since: None, fails: false }
    }
}

impl<S, P> Shafts<S, P> {
    /// Before each picture. `wanted`: the camera is where a zone has shafts, and nobody has switched them off. The steps are
    /// made first, beside everything else, and the pictures once those are there. Returns how far the shafts have come in,
    /// 0 to 1.
    pub fn at<E>(
        &mut self,
        wanted: bool,
        now: f64,
        steps: impl FnOnce() -> Result<S, E>,
        is_there: impl FnOnce(&S) -> bool,
        pictures: impl FnOnce(&S) -> Result<P, E>,
    ) -> f32 {
        if !wanted || self.fails {
            return 0.0;
        }
        if self.steps.is_none() {
            self.steps = steps().ok();
        }
        let Some(made) = &self.steps else {
            self.fails = true;
            return 0.0;
        };
        if self.pictures.is_none() {
            if !is_there(made) {
                return 0.0;
            }
            self.pictures = pictures(made).ok();
            if self.pictures.is_none() {
                self.fails = true;
                return 0.0;
            }
        }
        come_in(*self.since.get_or_insert(now), now)
    }

    pub fn steps(&self) -> Option<&S> {
        self.steps.as_ref()
    }

    pub fn pictures(&self) -> Option<&P> {
        self.pictures.as_ref()
    }

    /// The picture gets another size: they are made anew for it, and what was there is given back.
    pub fn forget(&mut self) -> Option<P> {
        self.pictures.take()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    /// What was made so far: steps and pictures.
    #[derive(Default)]
    struct Card {
        made: [Cell<u32>; 2],
        has_steps: Cell<bool>,
        breaks: bool,
    }
    impl Card {
        fn makes(&self, k: usize) -> Result<(), ()> {
            self.made[k].set(self.made[k].get() + 1);
            if self.breaks { Err(()) } else { Ok(()) }
        }
        fn at(&self, shafts: &mut Shafts<(), ()>, wanted: bool, now: f64) -> f32 {
            shafts.at(wanted, now, || self.makes(0), |()| self.has_steps.get(), |()| self.makes(1))
        }
        fn made(&self) -> [u32; 2] {
            [self.made[0].get(), self.made[1].get()]
        }
    }

    #[test]
    fn a_world_without_the_word_makes_nothing() {
        let (card, mut shafts) = (Card::default(), Shafts::default());
        card.has_steps.set(true);
        for i in 0..1000 {
            assert_eq!(card.at(&mut shafts, false, i as f64 * 16.0), 0.0);
        }
        assert_eq!(card.made(), [0, 0]);
        assert!(shafts.pictures().is_none());
    }

    #[test]
    fn they_come_in_softly_once_their_steps_are_there() {
        let (card, mut shafts) = (Card::default(), Shafts::default());
        // Nothing waits for the steps, and until they are there no picture is made.
        assert!((0..60).all(|i| card.at(&mut shafts, true, i as f64) == 0.0));
        assert_eq!(card.made(), [1, 0]);
        card.has_steps.set(true);
        let mut last = 0.0;
        for i in 0..=100 {
            let now = card.at(&mut shafts, true, 1000.0 + i as f64 * 16.0);
            assert!((0.0..0.03).contains(&(now - last)), "{i}: {last} {now}");
            last = now;
        }
        assert_eq!((last, card.made()), (1.0, [1, 1]));
        // Whoever comes back finds them there, and a window of another size has only the pictures made anew.
        assert_eq!([card.at(&mut shafts, false, 5000.0), card.at(&mut shafts, true, 5016.0)], [0.0, 1.0]);
        assert!(shafts.forget().is_some());
        assert_eq!((card.at(&mut shafts, true, 5032.0), card.made()), (1.0, [1, 2]));
    }

    #[test]
    fn what_cannot_be_made_is_tried_once() {
        let (card, mut shafts) = (Card { breaks: true, ..Card::default() }, Shafts::default());
        assert!((0..60).all(|i| card.at(&mut shafts, true, i as f64) == 0.0));
        assert_eq!(card.made(), [1, 0]);
    }

    /// Dark lines, sunbeams and a zone's eye sleep until a zone asks for them, also on a page that draws the world in two passes
    /// and so has the depth they need. There's no card in this test, so it reads the lines of the renderer that say so.
    #[test]
    fn two_passes_alone_wake_neither_dark_lines_nor_sunbeams_nor_an_eye() {
        let code = include_str!("renderer.rs");
        let body = |name: &str| {
            let from = code.split_once(&format!("\n    fn {name}(")).expect("the renderer has it").1;
            from.split_once("\n    }\n").expect("it ends").0
        };
        // What a zone asks for comes first, and all is made only where that is so.
        let (lines, beams) = (body("has_contact"), body("has_beams"));
        assert!(lines.contains("let wanted = view.contact > 0.0 && ") && lines.contains("self.contact.at(wanted, "));
        assert!(beams.contains("let wanted = view.beams.is_some() && ") && beams.contains("self.beams.at(wanted, "));
        let before = body("follow").split_once("EyeMeter::new(").expect("it is made there").0;
        assert!(before.contains("let Some(step) = step else {") && before.contains("\n            return;\n        };"));
        for made in ["contact::Step::new(", "beams_picture::Steps::new(", "EyeMeter::new("] {
            assert_eq!(code.matches(made).count(), 1, "{made}: in one place only");
        }
        // The depth of all samples is stored for whoever reads it, and for nobody else.
        assert_eq!(code.matches("self.keep_depth(").count(), 1);
        assert!(code.contains("self.keep_depth(contact || shafts || beams);"));
        // And what nobody wants makes no step, no picture and no buffer.
        let never = || -> Result<(), ()> { panic!("made, and no zone has asked") };
        let (mut asleep, mut eye) = (Shafts::<(), ()>::default(), crate::eye::Follows::default());
        for i in 0..100 {
            let now = i as f64 * 16.0;
            assert_eq!(asleep.at(false, now, never, |()| true, |()| never()), 0.0);
            assert!(eye.slowly(None, now).is_none() && eye.at_once(None, now).is_none());
        }
        assert!(asleep.steps().is_none() && asleep.pictures().is_none() && !eye.is_on());
    }
}
