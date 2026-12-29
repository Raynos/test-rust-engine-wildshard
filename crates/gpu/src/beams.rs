//! Sunbeams through the air, for a zone that asks for them: `wgsl/beams.wgsl`, and `beams_picture.rs` on the card. Unlike the
//! shafts of `shafts.rs`, which draw out what is bright on the screen, they are there whether one sees the sky or not: under a
//! closed roof of leaves with a few gaps, and with the sun at one's side.

use bytemuck::{Pod, Zeroable};

use crate::rows::FrameRow;
use crate::sun::STRIPS;

/// Nothing this near the eye shines: one would walk through a veil. In metres.
const FROM: f32 = 4.0;
/// Light that a metre of sunny air gives, as a part of white, with a strength of 1: from any side, and so many times that on top
/// straight towards the sun. A wood that was built before has these.
const METRE: f32 = 0.00059;
const TOWARDS: f32 = 0.00286 / METRE;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Beams {
    /// 1 is plain. The zone's exposure counts too, as for all its light.
    pub strength: f32,
    pub colour: [f32; 3],
    /// How much of the light goes to the sides, 0 to 1. With little they are seen only towards the sun.
    pub aside: f32,
    /// Metres from the eye.
    pub reach: f32,
    /// Heights in the zone's metres: above the first there is less in the air, above the second nothing. Over the crowns all air
    /// is sunny, and that would be a veil and no beam.
    pub high: [f32; 2],
}

/// `Air` in beams.wgsl.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct Row {
    right: [f32; 4],
    up: [f32; 4],
    ahead: [f32; 4],
    sun: [[f32; 4]; 4],
    strips: [[f32; 4]; STRIPS],
    light: [f32; 4],
    reach: [f32; 4],
    high: [f32; 4],
}

impl Beams {
    /// For a picture, whose record knows where the shadow picture lies and how far it is read. None: nothing would be seen of them.
    /// From high up that is read less far, and they go with it.
    pub fn row(&self, frame: &FrameRow, [width, height]: [u32; 2], share: f32) -> Option<Row> {
        let read = frame.blend[3];
        let t = ((read / self.reach - 0.25) / 0.75).clamp(0.0, 1.0);
        let strength = METRE * self.strength * share * t * t * (3.0 - 2.0 * t);
        if strength.is_nan() || strength <= 0.0 || frame.sun[3][3] == 0.0 {
            return None;
        }
        let with = |v: [f32; 4], w: f32| [v[0], v[1], v[2], w];
        let aside = self.aside.clamp(0.01, 1.0);
        let [r, g, b] = self.colour.map(|c| c * strength * aside);
        Some(Row {
            right: with(frame.right, width as f32),
            up: with(frame.up, height as f32),
            ahead: frame.forward,
            sun: frame.sun,
            strips: frame.strips,
            light: [r, g, b, TOWARDS / aside],
            reach: [FROM, self.reach.min(read), frame.cam_pos[1], self.high[0]],
            high: [self.high[1].max(self.high[0] + 0.1), 0.0, 0.0, 0.0],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rows::tests::view;

    #[test]
    fn they_go_softly_with_the_shadow_picture_and_are_none_without_it() {
        let beams = Beams { strength: 1.0, colour: [1.0, 0.8, 0.5], aside: 1.0, reach: 44.0, high: [14.0, 34.0] };
        let mut frame = view().row(1600, 900);
        assert!(beams.row(&frame, [1600, 900], 1.0).is_none(), "no zone in view has live shadows");
        frame.sun[3] = [0.0, 1.0, 0.0, 0.04];
        let at = |read: f32| {
            let mut f = frame;
            f.blend[3] = read;
            beams.row(&f, [1600, 900], 1.0).map_or(0.0, |r| r.light[0])
        };
        assert_eq!((at(0.0), at(11.0), at(80.0)), (0.0, 0.0, METRE));
        let all: Vec<f32> = (0..=80).map(|m| at(m as f32) / METRE).collect();
        assert!(all.windows(2).all(|w| w[1] >= w[0] && w[1] - w[0] < 0.05));
        frame.blend[3] = 30.0;
        assert_eq!(beams.row(&frame, [1600, 900], 1.0).unwrap().reach[1], 30.0, "never past what the picture knows");
        assert!(beams.row(&frame, [1600, 900], 0.0).is_none());
    }

    /// A phone never draws the shadow picture, and without one no step of theirs is made and nothing bound. There's no card in
    /// this test, so it reads the few lines of the renderer that say so.
    #[test]
    fn without_a_shadow_picture_nothing_of_them_is_made() {
        let code = include_str!("renderer.rs");
        let body = |name: &str| {
            let from = code.split_once(&format!("\n    fn {name}(")).expect("the renderer has it").1;
            from.split_once("\n    }\n").expect("it ends").0
        };
        let has = body("has_beams");
        assert!(has.contains("let both = depth.zip(self.sun.as_ref().map(|s| &s.view));"));
        assert!(has.contains("let wanted = view.beams.is_some() && both.is_some() && "));
        assert!(has.contains("self.beams.at(wanted, now_ms(), || beams_picture::Steps::new(gpu), "));
        // Only there they are made, and only here a shadow picture is.
        assert_eq!([code.matches("beams_picture::Steps::new(").count(), code.matches("self.sun = Some(").count()], [1, 1]);
        let (before, after) = body("sun_due").split_once("self.sun = Some(").expect("it is made there");
        assert!(before.contains("view.sun.filter(|_| self.entries > 0 && !self.gpu.setup.sunless);") && before.contains("let to_sun = to_sun?;"));
        assert!(before.contains("self.beams.forget()") && !after.contains("self.beams"), "they never keep one that is gone");
        // And what isn't wanted makes nothing.
        let mut made = crate::shafts::Shafts::<(), ()>::default();
        let never = || -> Result<(), ()> { panic!("made without a shadow picture") };
        assert!((0..100).all(|i| made.at(false, i as f64 * 16.0, never, |()| true, |()| never()) == 0.0));
        assert!(made.steps().is_none() && made.pictures().is_none());
    }
}
