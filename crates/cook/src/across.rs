//! Looks across a border where its two sides end at different heights. Heights alone can't say whether that is open: a
//! face further in may close it, or a slope that rises there.
//!
//! Faces are drawn from their front only. So a look that slips through a gap goes on under the ground, and meets faces
//! from behind or nothing at all. One that a face closes meets its front.

use crate::bvh::Bvh;
use crate::prove::{BEHIND_LINE, Drawn};
use glam::Vec3;

const FAR: f32 = 2000.0;
/// Metres before the line where someone stands, close up and further off, since something may stand between.
const STANDS: [f32; 4] = [0.05, 1.5, 4.0, 10.0];
/// How steeply up or down, and how far to one side, for each metre across.
const TILTS: [f32; 3] = [0.0, -0.35, 0.35];
/// Of one ray, how much further off than in the finest shape something may be and still count as the same.
const SAME: f32 = 1.0;

/// All that is drawn, ready to be looked at.
pub struct Sight {
    tree: Bvh,
    faces: Vec<(Vec3, bool)>,
}

pub(crate) enum Met {
    Front(f32),
    Back(f32),
    Nothing,
}

impl Sight {
    pub fn new(drawn: &[Drawn]) -> Self {
        let tris: Vec<[Vec3; 3]> = drawn.iter().map(|d| d.0).collect();
        let faces = drawn.iter().map(|(t, _, both)| ((t[1] - t[0]).cross(t[2] - t[0]), *both)).collect();
        Self { tree: Bvh::new(&tris), faces }
    }

    pub(crate) fn met(&self, from: Vec3, to: Vec3) -> Met {
        let Some((t, i)) = self.tree.hit(from, to, FAR) else { return Met::Nothing };
        let (normal, both) = self.faces[i as usize];
        if both || normal.dot(to) < 0.0 { Met::Front(t) } else { Met::Back(t) }
    }

    /// How far off a look first meets something, and which triangle, if that is a back that isn't drawn.
    pub(crate) fn first_back(&self, from: Vec3, to: Vec3) -> Option<(f32, u32)> {
        let (t, i) = self.tree.hit(from, to, FAR)?;
        let (normal, both) = self.faces[i as usize];
        (!both && normal.dot(to) >= 0.0).then_some((t, i))
    }

    /// Whether the first thing above is seen from behind: the place is under the ground, or inside something.
    pub(crate) fn under(&self, at: Vec3) -> bool {
        matches!(self.met(at, Vec3::Y), Met::Back(_))
    }

    /// Whether a look from `eye` along `to` slips through at `gap`, which is `r` metres off.
    pub(crate) fn through(&self, eye: Vec3, to: Vec3, r: f32, gap: Vec3, over: Vec3) -> bool {
        match self.met(eye, to) {
            // A back before the line: nobody can stand there.
            Met::Back(t) => t > r - 0.01,
            Met::Front(t) if t < r + BEHIND_LINE => false,
            _ => self.under(gap + over * 0.1),
        }
    }

    /// Metres of `heights` above `place` that are open for who looks towards `over`: the most that one direction from
    /// one stand shows. What is just as open in the `finest` shape doesn't count, nor what looks the same there.
    pub fn open(&self, place: Vec3, over: Vec3, heights: [f32; 2], most: f32, finest: Option<&Self>) -> f32 {
        let [low, high] = heights;
        let n = ((high - low) / most * 4.0).ceil().clamp(4.0, 120.0) as usize;
        let row = (high - low) / n as f32;
        let side = over.cross(Vec3::Y);
        let mut worst = 0;
        for r in STANDS {
            for (up, turn) in TILTS.iter().flat_map(|u| TILTS.map(|t| (*u, t))) {
                let to = (over + Vec3::Y * up + side * turn).normalize();
                let open = |i: &usize| {
                    let gap = place + Vec3::Y * (low + (*i as f32 + 0.5) * row);
                    let eye = gap - to * r;
                    if !self.through(eye, to, r, gap, over) {
                        return false;
                    }
                    // The finest shape can only answer where the eye isn't under its ground.
                    let Some(finest) = finest.filter(|f| !f.under(eye)) else { return true };
                    let same = match (self.met(eye, to), finest.met(eye, to)) {
                        (Met::Front(a), Met::Front(b)) => (a - b).abs() < SAME,
                        _ => false,
                    };
                    !same && !finest.through(eye, to, r, gap, over)
                };
                worst = worst.max((0..n).filter(open).count());
            }
        }
        worst as f32 * row
    }
}
