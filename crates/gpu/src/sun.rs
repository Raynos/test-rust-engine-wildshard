//! The shadow picture: how deep the world is, seen from the sun.
//!
//! It covers the land round the camera and is drawn with the same steps as the picture itself, only that the sun
//! looks and not the eye. The detail is still judged from the camera, so what throws a shadow has the shape that is
//! seen. The world stands still in it, without wind.
//!
//! All of it at once would cost up to 2 ms in a single picture. So it lies in strips side by side that keep their
//! place in the world, and at most one of them is drawn in a picture: one the camera comes to, one that it leaves to
//! the side, or one that lacks something loaded since. Each is a layer of its own, for a card has to fetch and store
//! the whole of what it draws on. Every strip lies as it was drawn, so an old one beside a new one is still right.
//! From high up less of it is read and it is drawn less often: `reach`.
//!
//! `ws_sun` in entry.wgsl reads it, for the zones that ask for it: `ZoneRow::light`. Outside of it the baked sun
//! goes on.

use glam::{DVec2, DVec3, Vec3};

use crate::rows::{CELL_METRES, FrameRow, View};

/// Metres from the middle of a strip to its ends.
const HALF: f64 = 90.0;
/// How many lie side by side: as many as whatever is read may touch, with the way that the camera goes meanwhile.
pub const STRIPS: usize = 11;
/// Metres across one.
const WIDE: f64 = 2.0 * HALF / 10.0;
/// Pixels on both sides of a strip that its neighbour has too, for the soft edge of a shadow.
pub const RIM: u32 = 4;
/// Metres from the camera towards the sun in which things throw a shadow, for a zone that says nothing: `View::sun_from`.
pub const ABOVE: f32 = 800.0;
/// Metres along the sun from one end of the picture's depth to the other. A zone that wants less of them towards the sun gets
/// them on the other side: so depth is as fine for all, and strips drawn for two zones lie side by side.
const DEEP: f64 = 1200.0;
/// Where a zone wants less, a strip is drawn for the camera's place along the sun in whole steps of so many metres, and anew when
/// that is more than one step off. Else it would depend on the way one came whether something far throws a shadow.
const STEP: f64 = 10.0;
/// How far to the side of the camera it is read, in metres, at most. The camera may go to the side of a strip's
/// middle as far as that leaves room, and then it is drawn again: `room`.
const REACH: f32 = 80.0;
/// So much less far for each metre that the camera is above the ground, from `LOW` metres on.
const LESS: f32 = 0.4;
const LOW: f32 = 10.0;
/// So much less far for each metre from one picture to the next, from the first one on, for all strips to keep up.
const HURRY: f32 = 6.0;
/// Metres at its edge that are never read, for the soft edge of a shadow.
const EDGE: f64 = 2.0;
/// Metres that the reach grows from one picture to the next, at most, and that it shrinks for being higher up.
const EASE: f32 = 2.0;
/// Pictures between two of the same strip, if only what is loaded has changed.
const REST: u64 = 45;
/// Whoever goes further from one picture to the next was put there.
const LEAP: f64 = 10.0;

/// How far it is to be read from a camera so high above the ground that goes so far from one picture to the next:
/// `Strips::pace`. `was`: how far it was read in the last picture.
///
/// Whoever flies is fast, and what is further off than `REACH` has the baked sun anyway. So it is of no use from high
/// up, and in between it may be read less far, to be drawn less often.
pub fn reach(high: f32, pace: f32, was: Option<f32>) -> f32 {
    let to = (REACH - LESS * (high - LOW).max(0.0) - HURRY * (pace - 1.0).max(0.0)).max(0.0);
    was.map_or(to, |was| to.clamp(was - EASE, was + EASE))
}

/// How far the camera may be to the side of a strip's middle.
fn room(reach: f32) -> f64 {
    HALF - EDGE - reach as f64
}

/// How many pixels a strip is wide, without its rims.
fn across(edge: u32) -> f64 {
    WIDE / (2.0 * HALF) * edge as f64
}

/// Pixels across a strip and along it. `edge`: pixels to `2.0 * HALF`.
pub fn size(edge: u32) -> [u32; 2] {
    [across(edge).ceil() as u32 + 2 * RIM, edge]
}

/// One that is drawn.
#[derive(Clone, Copy)]
struct Strip {
    /// Which of all that would lie side by side, across the whole world.
    number: i64,
    /// Its middle along `Strips::up` and to the sun, in metres of the whole world.
    along: f64,
    high: f64,
    /// Metres from there to the sun that are in it.
    above: f64,
    frame: u64,
    /// What was loaded then.
    changes: u64,
}

/// Where they are.
#[derive(Clone)]
pub struct Strips {
    pub to_sun: Vec3,
    right: DVec3,
    up: DVec3,
    sun: DVec3,
    /// Pixels to `2.0 * HALF`.
    edge: u32,
    drawn: [Option<Strip>; STRIPS],
    /// Where the camera was, and how far it goes from one picture to the next: to the right and up.
    was: Option<DVec3>,
    goes: DVec2,
}

impl Strips {
    pub fn new(to_sun: Vec3, edge: u32) -> Strips {
        let sun = to_sun.as_dvec3().normalize();
        let right = sun.any_orthonormal_vector();
        let up = sun.cross(right);
        Strips { to_sun, right, up, sun, edge, drawn: [None; STRIPS], was: None, goes: DVec2::ZERO }
    }

    /// Follows the camera. Once for each picture.
    pub fn follow(&mut self, view: &View) {
        let here = place(view);
        let went = here - self.was.unwrap_or(here);
        self.was = Some(here);
        let went = DVec2::new(self.right.dot(went), self.up.dot(went));
        self.goes = if went.length() > LEAP { DVec2::ZERO } else { self.goes.lerp(went, 0.25) };
    }

    /// Metres that the camera goes from one picture to the next.
    pub fn pace(&self) -> f32 {
        self.goes.length() as f32
    }

    fn at(&self, number: i64) -> Option<&Strip> {
        self.drawn[number.rem_euclid(STRIPS as i64) as usize].as_ref().filter(|s| s.number == number)
    }

    /// Which strip is to be drawn now, if any? The one that will be missed first. `always`: the oldest otherwise, to
    /// find out what it costs. It counts as drawn from then on; what comes back is its layer.
    pub fn due(&mut self, view: &View, reach: f32, frame: u64, changes: u64, always: bool) -> Option<usize> {
        let here = place(view);
        let (u, v) = (self.right.dot(here), self.up.dot(here));
        let (room, reads) = (room(reach), reach as f64 + EDGE);
        let (above, high) = (view.sun_from as f64, self.sun.dot(here));
        let less = above < ABOVE as f64;
        // Where the camera is when all of them have had their turn.
        let then = self.goes * STRIPS as f64;
        let aside = then.x.clamp(-2.0 * room, 2.0 * room);
        let first = ((u - reads + aside.min(0.0)) / WIDE).floor() as i64;
        let last = ((u + reads + aside.max(0.0)) / WIDE).floor() as i64;
        let mut best: Option<(f64, i64)> = None;
        for number in first..=last.min(first + STRIPS as i64 - 1) {
            let need = match self.at(number) {
                // Those round the camera first.
                None => 1e6 - gap(u, number),
                Some(s) => {
                    let off = (v + then.y - s.along).abs().max((v - s.along).abs()) / room;
                    let old = (frame - s.frame) as f64;
                    let rested = frame >= s.frame + REST;
                    let more = s.changes != changes && rested;
                    if off > 1.0 {
                        1e3 + off
                    } else if s.above != above {
                        // Of a zone with another word. It lies right until its turn comes.
                        1e2
                    } else if less && rested && (high - s.high).abs() > STEP {
                        1.0
                    } else if more || always {
                        old * 1e-6
                    } else {
                        continue;
                    }
                }
            };
            if best.is_none_or(|b| need > b.0) {
                best = Some((need, number));
            }
        }
        let (_, number) = best?;
        // Ahead of the camera as far as it does here too, and in whole pixels, so that the edge of a shadow stays
        // where it is from one to the next.
        let pixel = 2.0 * HALF / self.edge as f64;
        let along = ((v + then.y.clamp(-room, room)) / pixel).round() * pixel;
        let layer = number.rem_euclid(STRIPS as i64) as usize;
        let high = if less { (high / STEP).round() * STEP } else { high };
        self.drawn[layer] = Some(Strip { number, along, high, above, frame, changes });
        Some(layer)
    }

    /// How far to the side of the camera all is there, if it is to be read so far.
    pub fn there(&self, view: &View, reach: f32) -> f32 {
        let here = place(view);
        let (u, v) = (self.right.dot(here), self.up.dot(here));
        let reads = reach as f64 + EDGE;
        let [first, last] = [u - reads, u + reads].map(|u| (u / WIDE).floor() as i64);
        let ends = (first..=last).map(|number| match self.at(number) {
            Some(s) => HALF - EDGE - (v - s.along).abs(),
            None => gap(u, number) - EDGE,
        });
        ends.fold(reach as f64, f64::min).max(0.0) as f32
    }

    /// The record to draw one with, made from the eye's.
    pub fn row(&self, layer: usize, view: &View, eye: &FrameRow) -> Option<FrameRow> {
        let s = self.drawn[layer]?;
        let here = place(view);
        let mut row = *eye;
        let half = size(self.edge)[0] as f64 * HALF / self.edge as f64;
        // `off`: how far the camera is from the middle along `axis`.
        let off = [
            self.right.dot(here) - (s.number as f64 + 0.5) * WIDE,
            self.up.dot(here) - s.along,
            self.sun.dot(here) - s.high,
        ];
        let to = |axis: DVec3, off: f64, size: f64, zero: f64| {
            let a = axis / size;
            [a.x as f32, a.y as f32, a.z as f32, (off / size + zero) as f32]
        };
        let x = to(self.right, off[0], half, 0.0);
        let y = to(self.up, off[1], HALF, 0.0);
        let z = to(self.sun, off[2], DEEP, (DEEP - s.above) / DEEP);
        row.view_proj = std::array::from_fn(|c| [x[c], y[c], z[c], (c == 3) as u32 as f32]);
        let side = |axis: DVec3, sign: f64, off: f64, reach: f64| {
            let a = axis * sign;
            [a.x as f32, a.y as f32, a.z as f32, (reach + sign * off) as f32]
        };
        row.planes = [
            side(self.right, 1.0, off[0], half),
            side(self.right, -1.0, off[0], half),
            side(self.up, 1.0, off[1], HALF),
            side(self.up, -1.0, off[1], HALF),
            side(self.sun, -1.0, off[2], s.above),
        ];
        // The clock at 0: no wind. No fields of plants, and nothing is left out as hidden or turned away.
        row.cam_pos[3] = 0.0;
        row.soft[3] = -1.0;
        row.counts[0] |= 0x8000_0000;
        row.counts[3] = 0;
        // Nothing is read from the picture while it is drawn, so there is room for whose it is: `cut_pages.wgsl`.
        row.sun = [[0.0; 4]; 4];
        row.sun[0][0] = view.sun_number as f32;
        // And every shape that stands in for another, or shadows would come and go with what is loaded.
        row.copies = [0.0; 4];
        Some(row)
    }

    /// Where they lie, for the eye's record: `Frame::sun` and `Frame::strips` in world.wgsl.
    pub fn lie(&self, view: &View, row: &mut FrameRow) {
        let here = place(view);
        let (u, v, high) = (self.right.dot(here), self.up.dot(here), self.sun.dot(here));
        let first = (u / WIDE).floor() as i64 - STRIPS as i64 / 2;
        let pixel = 2.0 * HALF / self.edge as f64;
        // To its edge from that of its layer, which has whole pixels.
        let rim = (size(self.edge)[0] as f64 - across(self.edge)) / 2.0;
        row.sun = [
            self.right.as_vec3().extend((u - first as f64 * WIDE) as f32).into(),
            self.up.as_vec3().extend((WIDE / pixel) as f32).into(),
            [WIDE as f32, (HALF / pixel) as f32, (1.0 / DEEP) as f32, rim as f32],
            self.to_sun.extend(pixel as f32).into(),
        ];
        row.strips = std::array::from_fn(|i| {
            let number = first + i as i64;
            let layer = number.rem_euclid(STRIPS as i64) as f32;
            self.at(number).map_or([0.0; 4], |s| {
                [(v - s.along) as f32, ((high - s.high + (DEEP - s.above)) / DEEP) as f32, layer, view.sun_there]
            })
        });
    }
}

/// Metres from a place to one of the strips.
fn gap(u: f64, number: i64) -> f64 {
    let from = number as f64 * WIDE;
    (from - u).max(u - from - WIDE).max(0.0)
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

    /// As `ws_sun` in entry.wgsl does it: the layer, the pixel in it and how deep.
    fn at(r: &FrameRow, p: Vec3) -> Option<[f32; 4]> {
        let dot = |a: [f32; 4]| a[0] * p.x + a[1] * p.y + a[2] * p.z;
        let u = dot(r.sun[0]) + r.sun[0][3];
        let k = (u / r.sun[2][0]).floor().clamp(0.0, STRIPS as f32 - 1.0);
        let s = r.strips[k as usize];
        let x = (u - k * r.sun[2][0]) / r.sun[3][3] + r.sun[2][3];
        let y = r.sun[2][1] - (dot(r.sun[1]) + s[0]) / r.sun[3][3];
        (s[3] > 0.0).then(|| [s[2], x, y, dot(r.sun[3]) * r.sun[2][2] + s[1]])
    }

    /// All of them round a camera that stands.
    fn full(view: &View) -> Strips {
        let mut s = Strips::new(SUN.normalize(), view.sun_edge);
        (0..STRIPS as u64).for_each(|f| _ = s.due(view, REACH, f, 0, false));
        s
    }

    fn lies(s: &Strips, view: &View) -> FrameRow {
        let mut row = view.row(1600, 900);
        s.lie(view, &mut row);
        row
    }

    /// The camera goes on, into the next cell too, and the strips stay: a wall must still find its own place in them.
    #[test]
    fn a_wall_keeps_its_place_in_the_picture_as_the_camera_goes() {
        let a = view();
        let s = full(&a);
        let mut b = view();
        b.cell[0] += 1;
        b.pos += Vec3::new(-CELL_METRES + 3.0, 0.5, -4.0);
        let went = Vec3::new(3.0, 0.5, -4.0);
        for wall in [Vec3::new(20.0, 2.0, -31.0), Vec3::ZERO, Vec3::new(-50.0, 9.0, 40.0)] {
            let (one, two) = (at(&lies(&s, &a), wall).unwrap(), at(&lies(&s, &b), wall - went).unwrap());
            assert_eq!(one[0], two[0]);
            assert!((one[1] - two[1]).abs() < 0.01 && (one[2] - two[2]).abs() < 0.01, "{one:?} {two:?}");
            assert!((one[3] - two[3]).abs() < 1e-5 && (0.0..1.0).contains(&one[3]));
        }
    }

    #[test]
    fn all_strips_count_for_as_much_as_the_view_says() {
        let v = view();
        let s = full(&v);
        for there in [1.0, 0.4, 0.0] {
            let row = lies(&s, &View { sun_there: there, ..view() });
            assert!(row.strips.iter().filter(|s| s[3] == there).count() >= 8, "{there}");
            assert!(row.strips.iter().all(|s| s[3] == there || *s == [0.0; 4]), "{there}");
        }
    }

    /// Whoever stands has all of it after a few pictures and then none is drawn, until something else is loaded.
    #[test]
    fn at_rest_it_is_drawn_once() {
        let v = view();
        let mut s = Strips::new(SUN.normalize(), v.sun_edge);
        assert_eq!(s.there(&v, REACH), 0.0);
        let mut n = 0;
        while s.due(&v, REACH, n, 0, false).is_some() {
            n += 1;
        }
        assert!((8..=STRIPS as u64).contains(&n), "{n}");
        assert_eq!(s.there(&v, REACH), REACH);
        assert!(s.due(&v, REACH, 20, 1, false).is_none(), "too soon");
        let again = (0..60).filter(|f| s.due(&v, REACH, REST + n + f, 1, false).is_some()).count();
        assert_eq!(again as u64, n);
    }

    /// On foot, on the board and in flight, and wherever to: all that is read is there, and how many are drawn.
    #[test]
    fn it_keeps_up_with_the_camera() {
        for (speed, high, most) in [(5.0, 0.0, 0.1), (40.0, 1.0, 0.8), (100.0, 10.0, 1.0), (100.0, 60.0, 0.4)] {
            let far = reach(high, speed / 60.0, None);
            let (mut worst, mut shortest) = (0, REACH);
            for way in 0..16 {
                let way = Vec3::new((way as f32 * 0.39).cos(), 0.0, (way as f32 * 0.39).sin());
                let mut v = view();
                let mut s = full(&v);
                let (mut drawn, mut least) = (0, REACH);
                for f in 0..600 {
                    v.pos += way * (speed / 60.0);
                    s.follow(&v);
                    drawn += s.due(&v, far, 100 + f, 0, false).is_some() as u32;
                    if f > 60 {
                        least = least.min(s.there(&v, far));
                    }
                }
                (worst, shortest) = (worst.max(drawn), shortest.min(least));
            }
            println!("{speed} m/s, {high} m up: {worst} of 600 pictures draw one, read {shortest} of {far} m");
            assert!(shortest >= far - 6.0 && worst as f32 <= most * 600.0);
        }
    }

    /// The reach never jumps.
    #[test]
    fn from_high_up_it_is_read_less_far() {
        assert_eq!((reach(2.0, 0.7, None), reach(500.0, 0.0, None)), (REACH, 0.0));
        let mut was = REACH;
        for high in [0.0, 60.0, 300.0, 300.0, 0.0] {
            let now = reach(high, 0.0, Some(was));
            assert!((now - was).abs() <= EASE && now as f64 + room(now) < HALF);
            was = now;
        }
    }

    /// What stands between a point and the sun has to be nearer in the picture, at the same place.
    #[test]
    fn what_is_towards_the_sun_is_nearer() {
        let r = lies(&full(&view()), &view());
        let (low, high) = (at(&r, Vec3::ONE).unwrap(), at(&r, Vec3::ONE + SUN.normalize() * 50.0).unwrap());
        assert!((low[1] - high[1]).abs() < 0.01 && (low[2] - high[2]).abs() < 0.01 && low[0] == high[0]);
        assert!(high[3] > low[3]);
    }

    /// Whether something so far from the camera towards the sun is drawn: on each strip that it stands over.
    fn throws(s: &Strips, view: &View, metres: f64) -> bool {
        let p = (s.sun * metres).as_vec3().extend(1.0);
        let rows = (0..STRIPS).filter_map(|layer| s.row(layer, view, &view.row(1600, 900)));
        let drawn: Vec<bool> = rows
            .map(|r| (glam::Mat4::from_cols_array_2d(&r.view_proj) * p, r.planes))
            .filter(|(clip, _)| clip.x.abs() < 1.0 && clip.y.abs() < 1.0)
            .map(|(clip, planes)| {
                let inside = glam::Vec4::from(planes[4]).dot(p) > 0.0;
                assert_eq!(inside, clip.z < 1.0, "the plane and the picture end at the same place");
                inside
            })
            .collect();
        assert!(!drawn.is_empty() && drawn.iter().all(|d| *d == drawn[0]), "{drawn:?}");
        drawn[0]
    }

    #[test]
    fn a_zone_says_from_how_far_things_throw_a_shadow() {
        let far = view();
        let near = View { sun_from: 280.0, ..view() };
        let (all, less) = (full(&far), full(&near));
        assert_eq!([260.0, 296.0, 799.0, 801.0].map(|m| throws(&all, &far, m)), [true, true, true, false]);
        assert_eq!([260.0, 296.0, 799.0].map(|m| throws(&less, &near, m)), [true, false, false]);
        // What is near is where it was, and as fine.
        for p in [Vec3::ONE, SUN.normalize() * 200.0, Vec3::new(-40.0, -90.0, 30.0)] {
            let [a, b] = [(&all, &far), (&less, &near)].map(|(s, v)| at(&lies(s, v), p).unwrap());
            assert_eq!(a[..3], b[..3]);
            let deeper = b[3] - a[3];
            assert!((deeper as f64 - 520.0 / DEEP).abs() < 0.5 * STEP / DEEP + 1e-5, "{a:?} {b:?}");
        }
    }

    /// The numbers of before a zone could say it, written out. To the bit, or the pictures of all other zones would change.
    #[test]
    fn without_a_word_all_is_as_it_was() {
        const WAS: (f64, f64) = (800.0, 400.0);
        let mut v = view();
        assert_eq!(v.sun_from, 800.0);
        let mut s = full(&v);
        let mut drawn = Vec::new();
        for f in 0..900u64 {
            // Up, down and aside, with something loaded now and then.
            let t = f as f32 / 60.0;
            v.pos += Vec3::new(0.9 * (t * 0.7).sin(), 1.1 * t.cos(), 0.8 * (t * 0.4).cos());
            s.follow(&v);
            let before = s.clone();
            let due = s.due(&v, REACH, 100 + f, f / 200, false);
            // Which one it would have been.
            let here = place(&v);
            let (u, w) = (s.right.dot(here), s.up.dot(here));
            let then = s.goes * STRIPS as f64;
            let aside = then.x.clamp(-2.0 * room(REACH), 2.0 * room(REACH));
            let reads = REACH as f64 + EDGE;
            let first = ((u - reads + aside.min(0.0)) / WIDE).floor() as i64;
            let last = ((u + reads + aside.max(0.0)) / WIDE).floor() as i64;
            let mut best: Option<(f64, i64)> = None;
            for number in first..=last.min(first + STRIPS as i64 - 1) {
                let need = match before.at(number) {
                    None => 1e6 - gap(u, number),
                    Some(o) => {
                        let off = (w + then.y - o.along).abs().max((w - o.along).abs()) / room(REACH);
                        let more = o.changes != f / 200 && 100 + f >= o.frame + REST;
                        if off > 1.0 { 1e3 + off } else if more { (100 + f - o.frame) as f64 * 1e-6 } else { continue }
                    }
                };
                if best.is_none_or(|b| need > b.0) {
                    best = Some((need, number));
                }
            }
            assert_eq!(due, best.map(|b| b.1.rem_euclid(STRIPS as i64) as usize), "picture {f}");
            drawn.extend(due);
            if let Some(layer) = due {
                assert_eq!(s.drawn[layer].unwrap().high, s.sun.dot(here), "for just where the camera is");
            }
            let bits = |a: [f32; 4]| a.map(f32::to_bits);
            let eye = lies(&s, &v);
            assert_eq!(eye.sun[2][2].to_bits(), ((1.0 / (WAS.0 + WAS.1)) as f32).to_bits());
            for layer in 0..STRIPS {
                let (Some(o), Some(r)) = (s.drawn[layer], s.row(layer, &v, &v.row(1600, 900))) else { continue };
                let (deep, off, sun) = (WAS.0 + WAS.1, s.sun.dot(here) - o.high, s.sun);
                let z = [(sun / deep).x as f32, (sun / deep).y as f32, (sun / deep).z as f32, (off / deep + WAS.1 / deep) as f32];
                assert_eq!(bits(r.view_proj.map(|c| c[2])), bits(z));
                let back = sun * -1.0;
                assert_eq!(bits(r.planes[4]), bits([back.x as f32, back.y as f32, back.z as f32, (WAS.0 - off) as f32]));
                let read = eye.strips.iter().find(|e| e[3] > 0.0 && e[2] == layer as f32);
                if let Some(read) = read {
                    let was = ((s.sun.dot(here) - o.high + WAS.1) / deep) as f32;
                    assert_eq!(bits(*read), bits([(w - o.along) as f32, was, layer as f32, 1.0]));
                }
            }
        }
        assert!(drawn.len() > 100, "it was put to the test {} times", drawn.len());
    }

    /// Over a border between two zones with one sun and another word each: one strip a picture is drawn anew, each lies right
    /// all the while, and none is missing.
    #[test]
    fn strips_of_two_depths_lie_side_by_side() {
        let mut v = view();
        let mut s = full(&v);
        v.sun_from = 280.0;
        let wall = Vec3::new(20.0, 2.0, -31.0);
        let own = at(&lies(&s, &v), wall).unwrap();
        for f in 0..40 {
            let layer = s.due(&v, REACH, 20 + f, 0, false);
            assert_eq!(s.there(&v, REACH), REACH, "the reach never falls for it");
            for o in s.drawn.iter().flatten() {
                let p = (s.right * ((o.number as f64 + 0.5) * WIDE - s.right.dot(place(&v))) + s.sun * 20.0).as_vec3();
                let read = at(&lies(&s, &v), p).unwrap();
                let r = s.row(read[0] as usize, &v, &v.row(1600, 900)).unwrap();
                let clip = glam::Mat4::from_cols_array_2d(&r.view_proj) * p.extend(1.0);
                assert!((clip.z - read[3]).abs() < 1e-5, "drawn at {} and read at {}", clip.z, read[3]);
            }
            if layer.is_none() {
                assert!((8..=STRIPS as u64).contains(&f), "{f}");
                assert!(!throws(&s, &v, 296.0));
                let now = at(&lies(&s, &v), wall).unwrap();
                assert_eq!(own[..3], now[..3], "a shadow stays where it is");
                return;
            }
        }
        panic!("it never rests");
    }

    /// Whoever comes down to a place sees the same there as whoever comes up to it.
    #[test]
    fn what_is_far_does_not_depend_on_the_way_there() {
        for from in [-60.0, 60.0] {
            let mut v = View { sun_from: 280.0, ..view() };
            let to = v.pos;
            v.pos += SUN.normalize() * from;
            let mut s = full(&v);
            v.pos = to;
            let n = (0..400).filter(|f| s.due(&v, REACH, 100 + f, 0, false).is_some()).count();
            assert!((8..=STRIPS).contains(&n), "{n}, and then it rests");
            assert!(!throws(&s, &v, 291.0) && throws(&s, &v, 269.0), "from {from}");
        }
    }

    /// A strip is drawn where it is read, and its planes hold just what is on it.
    #[test]
    fn it_is_drawn_where_it_is_read() {
        let v = view();
        let s = full(&v);
        let r = lies(&s, &v);
        let [wide, long] = size(v.sun_edge).map(|n| n as f32);
        for (x, y) in [(0.0, 0.0), (78.0, -60.0), (-79.0, 79.0), (30.0, 11.0), (0.0, -80.0)] {
            let p = s.right.as_vec3() * x + s.up.as_vec3() * y + SUN.normalize() * 100.0;
            let read = at(&r, p).unwrap();
            for layer in 0..STRIPS {
                let Some(row) = s.row(layer, &v, &v.row(1600, 900)) else { continue };
                let clip = glam::Mat4::from_cols_array_2d(&row.view_proj) * p.extend(1.0);
                let inside = row.planes.iter().all(|q| glam::Vec4::from(*q).dot(p.extend(1.0)) > 0.0);
                assert_eq!(inside, clip.x.abs() < 1.0 && clip.y.abs() < 1.0, "{x} {y}");
                if layer as f32 == read[0] {
                    let [px, py] = [(clip.x * 0.5 + 0.5) * wide, (0.5 - clip.y * 0.5) * long];
                    assert!(inside && (px - read[1]).abs() < 0.02 && (py - read[2]).abs() < 0.02, "{px} {py} {read:?}");
                    assert!((clip.z - read[3]).abs() < 1e-5 && clip.w == 1.0);
                }
            }
        }
    }
}
