//! The most triangles any view direction could show, kept up to date a little each frame.
//!
//! Detail must not depend on where the camera looks, or turning round would pop. So the
//! limit is checked against the worst of many directions, not the current one.

use crate::pos::{V3, dot, scale};

const VIEWS: usize = 45;

pub struct Views {
    /// Four side planes for each direction, as x, y and z runs.
    planes: [[[f32; VIEWS]; 3]; 4],
    sum: [f32; VIEWS],
    pub at: usize,
    pub worst: f32,
}

/// Forward, right and up for a yaw and pitch in radians.
pub fn axes(yaw: f32, pitch: f32) -> [V3; 3] {
    let ((sy, cy), (sp, cp)) = (yaw.sin_cos(), pitch.sin_cos());
    [[cp * sy, sp, cp * cy], [cy, 0.0, -sy], [-sp * sy, cp, -sp * cy]]
}

/// The four side planes of a view, facing inwards.
pub fn planes(axes: [V3; 3], aspect: f32, fov_y: f32) -> [V3; 4] {
    let [f, r, u] = axes;
    let half_v = fov_y * 0.5;
    let half_h = (half_v.tan() * aspect).atan();
    [(r, half_h), (scale(r, -1.0), half_h), (u, half_v), (scale(u, -1.0), half_v)]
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
                for (p, plane) in planes(axes(yaw, pitch.to_radians()), aspect, fov_y).iter().enumerate() {
                    for axis in 0..3 {
                        all[p][axis][v] = plane[axis];
                    }
                }
                v += 1;
            }
        }
        Self { planes: all, sum: [0.0; VIEWS], at: 0, worst: 0.0 }
    }

    #[inline]
    pub fn add(&mut self, c: V3, radius: f32, tris: f32) {
        let mut inside = [tris; VIEWS];
        for [x, y, z] in &self.planes {
            for (v, i) in inside.iter_mut().enumerate() {
                let d = x[v] * c[0] + y[v] * c[1] + z[v] * c[2];
                *i = if d < -radius { 0.0 } else { *i };
            }
        }
        for (s, i) in self.sum.iter_mut().zip(inside) {
            *s += i;
        }
    }

    /// Ends a sweep over everything drawn.
    pub fn finish(&mut self) {
        self.worst = self.sum.iter().copied().fold(0.0, f32::max);
        self.sum = [0.0; VIEWS];
        self.at = 0;
    }
}
