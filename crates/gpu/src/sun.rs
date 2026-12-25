//! The shadow picture: how deep the world is, seen from the sun.
//!
//! It covers a square round the camera and is drawn with the same steps as the picture itself, only that the
//! sun looks and not the eye. The detail is still judged from the camera, so what throws a shadow has the shape
//! that is seen. The world stands still in it, without wind. So it is drawn again only when the camera has gone
//! some way, or when something else is loaded. From high up less of it is read and it is drawn less often: `reach`.
//!
//! `ws_sun` in entry.wgsl reads it, for the zones that ask for it: `ZoneRow::light`. Outside of the square the
//! baked sun goes on.

use glam::{DVec3, Vec3};

use crate::rows::{CELL_METRES, FrameRow, View};

/// Metres from the middle to a side.
const HALF: f64 = 90.0;
/// Metres towards the sun, and away from it, in which things count.
const ABOVE: f64 = 800.0;
const BELOW: f64 = 400.0;
/// How far to the side of the camera it is read, in metres, at most. The camera may go from its middle as far as
/// that leaves room, and then it is drawn again: `room`.
const REACH: f32 = 80.0;
/// So much less far for each metre that the camera is above the ground, from `LOW` metres on.
const LESS: f32 = 0.4;
const LOW: f32 = 10.0;
/// Metres at its edge that are never read, for the soft edge of a shadow.
const EDGE: f64 = 2.0;
/// Metres that the reach changes from one picture to the next, at most.
const EASE: f32 = 2.0;
/// Pictures between two of them, if only what is loaded has changed.
const REST: u64 = 45;

/// How far it is to be read from a camera so high above the ground. `was`: how far it was read in the last picture.
///
/// Whoever flies is fast, and what is further off than `REACH` has the baked sun anyway. So it is of no use from high
/// up, and in between it may be read less far, to be drawn less often.
pub fn reach(high: f32, was: Option<f32>) -> f32 {
    let to = (REACH - LESS * (high - LOW).max(0.0)).max(0.0);
    was.map_or(to, |was| to.clamp(was - EASE, was + EASE))
}

/// How far the camera may be from its middle.
fn room(reach: f32) -> f64 {
    HALF - EDGE - reach as f64
}

/// Where the drawn one is.
#[derive(Clone, Copy)]
pub struct Stands {
    pub to_sun: Vec3,
    right: DVec3,
    up: DVec3,
    /// Its middle along `right`, `up` and to the sun, in metres of the whole world.
    middle: DVec3,
    /// Pixels each way.
    edge: u32,
    pub frame: u64,
    /// `Pools::changes` then.
    pub changes: u64,
}

impl Stands {
    /// Round the camera, in whole pixels, so the edge of a shadow stays where it is from one to the next.
    pub fn new(view: &View, to_sun: Vec3, frame: u64, changes: u64) -> Stands {
        let here = place(view);
        let sun = to_sun.as_dvec3().normalize();
        let right = sun.any_orthonormal_vector();
        let up = sun.cross(right);
        let pixel = 2.0 * HALF / view.sun_edge as f64;
        let whole = |v: f64| (v / pixel).round() * pixel;
        let middle = DVec3::new(whole(right.dot(here)), whole(up.dot(here)), sun.dot(here));
        Stands { to_sun, right, up, middle, edge: view.sun_edge, frame, changes }
    }

    /// Does it still do? `more`: there is something it doesn't have.
    pub fn stays(&self, view: &View, to_sun: Vec3, reach: f32, frame: u64, more: bool) -> bool {
        let here = place(view);
        let [x, y] = [self.right.dot(here) - self.middle.x, self.up.dot(here) - self.middle.y];
        self.to_sun == to_sun && x.hypot(y) < room(reach) && !(more && frame >= self.frame + REST)
    }

    /// The record to draw it with, made from the eye's.
    pub fn row(&self, view: &View, eye: &FrameRow) -> FrameRow {
        let here = place(view);
        let sun = self.to_sun.as_dvec3().normalize();
        let mut row = *eye;
        let [x, y, z] = self.lay(here);
        // From 0..1 to the card's -1..1, and up is up.
        let clip = |r: [f32; 4], by: f32| [r[0] * by, r[1] * by, r[2] * by, r[3] * by - by * 0.5];
        let (x, y) = (clip(x, 2.0), clip(y, -2.0));
        row.view_proj = std::array::from_fn(|c| [x[c], y[c], z[c], (c == 3) as u32 as f32]);
        // `off`: how far the camera is from the middle along `axis`.
        let side = |axis: DVec3, sign: f64, off: f64, reach: f64| {
            let a = axis * sign;
            [a.x as f32, a.y as f32, a.z as f32, (reach + sign * off) as f32]
        };
        let off = [self.right, self.up, sun].map(|a| a.dot(here));
        let off = [off[0] - self.middle.x, off[1] - self.middle.y, off[2] - self.middle.z];
        row.planes = [
            side(self.right, 1.0, off[0], HALF),
            side(self.right, -1.0, off[0], HALF),
            side(self.up, 1.0, off[1], HALF),
            side(self.up, -1.0, off[1], HALF),
            side(sun, -1.0, off[2], ABOVE),
        ];
        // The clock at 0: no wind. No fields of plants, and nothing is left out as hidden or turned away.
        row.cam_pos[3] = 0.0;
        row.soft[3] = -1.0;
        row.counts[0] |= 0x8000_0000;
        row.counts[3] = 0;
        row.sun = [[0.0; 4]; 4];
        row
    }

    /// Where it lies, for the eye's record: `Frame::sun` in world.wgsl.
    pub fn lies(&self, view: &View, to_sun: Vec3) -> [[f32; 4]; 4] {
        if self.to_sun != to_sun {
            return [[0.0; 4]; 4];
        }
        let [x, y, z] = self.lay(place(view));
        let pixel = (2.0 * HALF / self.edge as f64) as f32;
        [x, y, z, to_sun.extend(pixel).into()]
    }

    /// From metres relative to the camera to the picture: right and down from 0 to 1, then depth, 1 nearest to the sun.
    fn lay(&self, here: DVec3) -> [[f32; 4]; 3] {
        let sun = self.to_sun.as_dvec3().normalize();
        let row = |axis: DVec3, middle: f64, size: f64, zero: f64| {
            let a = axis / size;
            [a.x as f32, a.y as f32, a.z as f32, ((axis.dot(here) - middle) / size + zero) as f32]
        };
        [
            row(self.right, self.middle.x, 2.0 * HALF, 0.5),
            row(-self.up, -self.middle.y, 2.0 * HALF, 0.5),
            row(sun, self.middle.z, ABOVE + BELOW, BELOW / (ABOVE + BELOW)),
        ]
    }
}

/// The camera in metres of the whole world.
fn place(view: &View) -> DVec3 {
    let cell = |i: usize| view.cell[i] as f64 * CELL_METRES as f64;
    view.pos.as_dvec3() + DVec3::new(cell(0), 0.0, cell(1))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rows::tests::view;

    const SUN: Vec3 = Vec3::new(0.4, 0.7, -0.3);

    fn at(r: &[[f32; 4]], p: Vec3) -> [f32; 3] {
        std::array::from_fn(|i| r[i][0] * p.x + r[i][1] * p.y + r[i][2] * p.z + r[i][3])
    }

    /// The camera goes on, into the next cell too, and the picture stays: a wall must still find its own place in it.
    #[test]
    fn a_wall_keeps_its_place_in_the_picture_as_the_camera_goes() {
        let a = view();
        let s = Stands::new(&a, SUN, 0, 0);
        let mut b = view();
        b.cell[0] += 1;
        b.pos += Vec3::new(-CELL_METRES + 3.0, 0.5, -4.0);
        let went = Vec3::new(3.0, 0.5, -4.0);
        let wall = Vec3::new(20.0, 2.0, -31.0);
        let (one, two) = (at(&s.lies(&a, SUN), wall), at(&s.lies(&b, SUN), wall - went));
        for i in 0..3 {
            assert!((one[i] - two[i]).abs() < 1e-5, "{one:?} {two:?}");
            assert!((0.0..1.0).contains(&one[i]));
        }
        assert!(s.stays(&b, SUN, REACH, 1, false) && s.stays(&b, SUN, REACH, 1, true));
        assert!(!s.stays(&b, SUN, REACH, REST, true), "something new is loaded");
        b.pos.x += 30.0;
        assert!(!s.stays(&b, SUN, REACH, 1, false), "too far");
        assert!(s.stays(&b, SUN, reach(80.0, None), 1, false), "not from high up");
    }

    /// Whatever is read is on the picture, however high the camera is, and the reach never jumps.
    #[test]
    fn from_high_up_it_is_read_less_far() {
        assert_eq!((reach(2.0, None), reach(500.0, None)), (REACH, 0.0));
        let mut was = REACH;
        for high in [0.0, 60.0, 300.0, 300.0, 0.0] {
            let now = reach(high, Some(was));
            assert!((now - was).abs() <= EASE && now as f64 + room(now) < HALF);
            was = now;
        }
    }

    /// What stands between a point and the sun has to be nearer in the picture, at the same place.
    #[test]
    fn what_is_towards_the_sun_is_nearer() {
        let r = Stands::new(&view(), SUN, 0, 0).lies(&view(), SUN);
        let (low, high) = (at(&r, Vec3::ONE), at(&r, Vec3::ONE + SUN.normalize() * 50.0));
        assert!((low[0] - high[0]).abs() < 1e-5 && (low[1] - high[1]).abs() < 1e-5);
        assert!(high[2] > low[2]);
    }

    /// It is drawn where it is read, and its planes hold just what is on it.
    #[test]
    fn it_is_drawn_where_it_is_read() {
        let v = view();
        let s = Stands::new(&v, SUN, 0, 0);
        let row = s.row(&v, &v.row(1600, 900));
        let to = glam::Mat4::from_cols_array_2d(&row.view_proj);
        let sun = SUN.normalize();
        for (x, y) in [(0.0, 0.0), (80.0, -60.0), (-89.0, 89.0), (95.0, 0.0), (0.0, -95.0)] {
            let p = s.right.as_vec3() * x + s.up.as_vec3() * y + sun * 100.0;
            let clip = to * p.extend(1.0);
            let read = at(&s.lies(&v, SUN), p);
            assert!((clip.x * 0.5 + 0.5 - read[0]).abs() < 1e-5 && (0.5 - clip.y * 0.5 - read[1]).abs() < 1e-5);
            assert!((clip.z - read[2]).abs() < 1e-5 && clip.w == 1.0);
            let inside = row.planes.iter().all(|q| glam::Vec4::from(*q).dot(p.extend(1.0)) > 0.0);
            assert_eq!(inside, clip.x.abs() < 1.0 && clip.y.abs() < 1.0, "{x} {y}");
        }
    }
}
