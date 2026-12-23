//! Which of many view directions can see a thing.
//!
//! Detail must not change at once when the camera turns. So the limit is checked against more
//! than the camera sees: a good way round its view, and the worst of many directions too, which
//! may go over by a part.

use crate::pos::{V3, dot, scale};

pub const VIEWS: usize = 48;
/// The last ones aren't fixed: the first of them is where the camera looks.
pub const FIXED: usize = 45;
pub const EYE: usize = FIXED;
/// The same with room all round, for turning.
pub const WIDE: usize = FIXED + 1;

/// One number for each direction.
pub type PerView = [f32; VIEWS];

pub struct Views {
    /// Four side planes for each direction, as x, y and z runs.
    planes: [[PerView; 3]; 4],
}

/// Forward, right and up for a yaw and pitch in radians.
pub fn axes(yaw: f32, pitch: f32) -> [V3; 3] {
    let ((sy, cy), (sp, cp)) = (yaw.sin_cos(), pitch.sin_cos());
    [
        [cp * sy, sp, cp * cy],
        [cy, 0.0, -sy],
        [-sp * sy, cp, -sp * cy],
    ]
}

/// The same for a direction.
pub fn axes_of(dir: V3) -> [V3; 3] {
    axes(
        dir[0].atan2(dir[2]),
        dir[1].atan2((dir[0] * dir[0] + dir[2] * dir[2]).sqrt()),
    )
}

/// The four side planes of a view, facing inwards.
pub fn planes(axes: [V3; 3], aspect: f32, fov_y: f32) -> [V3; 4] {
    let half_v = fov_y * 0.5;
    planes_of(axes, (half_v.tan() * aspect).atan(), half_v)
}

/// The same for half of the view's width and of its height, as angles.
fn planes_of([f, r, u]: [V3; 3], half_h: f32, half_v: f32) -> [V3; 4] {
    [
        (r, half_h),
        (scale(r, -1.0), half_h),
        (u, half_v),
        (scale(u, -1.0), half_v),
    ]
    .map(|(side, half)| std::array::from_fn(|k| f[k] * half.sin() - side[k] * half.cos()))
}

/// Does a ball at `c` touch the view?
pub fn sees(planes: &[V3; 4], c: V3, radius: f32) -> bool {
    planes.iter().all(|p| dot(*p, c) >= -radius)
}

impl Views {
    pub fn new(aspect: f32, fov_y: f32) -> Self {
        let mut all = [[[0.0; VIEWS]; 3]; 4];
        let mut v = 0;
        for (pitch, count) in [(-90.0f32, 1), (-55.0, 8), (-25.0, 12), (0.0, 16), (30.0, 8)] {
            for k in 0..count {
                let yaw = k as f32 / count as f32 * std::f32::consts::TAU;
                for (p, plane) in planes(axes(yaw, pitch.to_radians()), aspect, fov_y)
                    .iter()
                    .enumerate()
                {
                    for axis in 0..3 {
                        all[p][axis][v] = plane[axis];
                    }
                }
                v += 1;
            }
        }
        Self { planes: all }
    }

    /// Where the camera looks now, and how much room the wide view has on each side.
    pub fn look(&mut self, dir: V3, aspect: f32, fov_y: f32, room: f32) {
        self.point(EYE, dir, aspect, fov_y, 0.0);
        self.point(WIDE, dir, aspect, fov_y, room);
    }

    fn point(&mut self, slot: usize, dir: V3, aspect: f32, fov_y: f32, room: f32) {
        let half_v = fov_y * 0.5;
        let half_h = (half_v.tan() * aspect).atan();
        for (p, plane) in planes_of(
            axes_of(dir),
            (half_h + room).min(1.5),
            (half_v + room).min(1.5),
        )
        .iter()
        .enumerate()
        {
            for axis in 0..3 {
                self.planes[p][axis][slot] = plane[axis];
            }
        }
    }

    /// `tris` for each direction that a ball at `c` can be seen in, 0 for the others.
    #[inline]
    pub fn of(&self, c: V3, radius: f32, tris: f32) -> PerView {
        // One independent result per direction. Preserve x,y,z order and
        // combine plane tests before the store so SIMD needn't reload it.
        let mut inside = [0.0; VIEWS];
        for (v, i) in inside.iter_mut().enumerate() {
            let outside =
                |[x, y, z]: &[PerView; 3]| x[v] * c[0] + y[v] * c[1] + z[v] * c[2] < -radius;
            let [a, b, d, e] = &self.planes;
            let miss = outside(a) | outside(b) | outside(d) | outside(e);
            *i = if miss { 0.0 } else { tris };
        }
        inside
    }
}

/// Adds `more`, `by` times.
#[inline]
pub fn add_times(to: &mut PerView, more: &PerView, by: f32) {
    for (a, b) in to.iter_mut().zip(more) {
        *a += b * by;
    }
}

#[inline]
pub fn add(to: &mut PerView, more: &PerView) {
    for (a, b) in to.iter_mut().zip(more) {
        *a += b;
    }
}

pub fn worst(of: &PerView) -> f32 {
    of[..FIXED].iter().copied().fold(0.0, f32::max)
}

#[test]
fn fused_planes_keep_tangencies() {
    let views = Views::new(1.547, 1.2);
    for c in [[0.0; 3], [13.0, 4.0, -7.0], [-5555.5, 12.25, 410.0]] {
        for v in 0..VIEWS {
            let planes = views.planes.map(|[x, y, z]| [x[v], y[v], z[v]]);
            for p in planes {
                let radius = dot(p, c).abs();
                let expected = if sees(&planes, c, radius) { 73.0 } else { 0.0 };
                assert_eq!(views.of(c, radius, 73.0)[v], expected);
            }
        }
    }
}
