//! Flies a recorded route, so two runs can be compared. `tools/flight/README.md` sets the
//! rules: straight lines between poses, by the clock and not by the frame.

use glam::DVec3;
use gpu::rows::CELL_METRES;

use crate::camera::{Camera, WorldPos};

/// Seconds, cell x, cell z, metres x, y, z inside the cell, yaw, pitch.
pub const POSE: usize = 8;
pub type Pose = [f64; POSE];

pub fn camera_at(pose: &Pose) -> Camera {
    let [_, cx, cz, x, y, z, yaw, pitch] = *pose;
    // Whole cells first, in 64 bits, so a pose far outside its cell stays exact.
    let metres = CELL_METRES as f64;
    let (dx, dz) = ((x / metres).round(), (z / metres).round());
    let at = DVec3::new(x - dx * metres, y, z - dz * metres).as_vec3();
    let cell = [(cx + dx) as i32, (cz + dz) as i32];
    Camera::new(WorldPos::new(cell, at), yaw as f32, pitch as f32)
}

pub struct Route {
    poses: Vec<Pose>,
    laps: u32,
    lap_seconds: f64,
    /// The pose last passed, so finding the next takes no search.
    near: usize,
}

impl Route {
    /// `poses` is one flat list. Their times must rise from 0.
    pub fn new(poses: &[f64], laps: u32, lap_seconds: f64) -> Result<Route, String> {
        let (poses, rest) = poses.as_chunks::<POSE>();
        if poses.len() < 2 || !rest.is_empty() || laps == 0 {
            return Err("a scenario needs two poses of 8 numbers, and one lap".into());
        }
        let good = |p: &Pose| p.iter().all(|v| v.is_finite());
        let rising = poses.windows(2).all(|w| w[0][0] < w[1][0]);
        let lap_ok = lap_seconds.is_finite() && lap_seconds > 0.0;
        if !poses.iter().all(good) || !rising || poses[0][0] != 0.0 || !lap_ok {
            return Err("a scenario's poses must be numbers, with times rising from 0".into());
        }
        Ok(Route {
            poses: poses.to_vec(),
            laps,
            lap_seconds,
            near: 0,
        })
    }

    pub fn seconds(&self) -> f64 {
        self.lap_seconds * self.laps as f64
    }

    /// From 1.
    pub fn lap(&self, t: f64) -> u32 {
        ((t / self.lap_seconds) as u32 + 1).min(self.laps)
    }

    /// The pose `t` seconds after the start. After the end it stays at the last pose.
    pub fn pose(&mut self, t: f64) -> Pose {
        let last = self.poses.len() - 1;
        if t >= self.seconds() {
            return self.poses[last];
        }
        let t = t.max(0.0) % self.lap_seconds;
        if self.poses[self.near][0] > t {
            self.near = 0; // a new lap
        }
        while self.near < last && self.poses[self.near + 1][0] <= t {
            self.near += 1;
        }
        if self.near == last {
            return self.poses[last];
        }
        let (a, b) = (&self.poses[self.near], &self.poses[self.near + 1]);
        let part = (t - a[0]) / (b[0] - a[0]);
        // Going into another cell is a move of whole cells in metres.
        let metres = CELL_METRES as f64;
        let mut out = *a;
        out[0] = t;
        out[3] += (b[3] - a[3] + (b[1] - a[1]) * metres) * part;
        out[5] += (b[5] - a[5] + (b[2] - a[2]) * metres) * part;
        for i in [4, 6, 7] {
            out[i] += (b[i] - a[i]) * part;
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use glam::Vec3;

    fn route(laps: u32) -> Route {
        #[rustfmt::skip]
        let poses = [
            0.0, 0.0, 0.0, 200.0, 50.0, 0.0, 0.0, 0.0,
            1.0, 1.0, 0.0, -262.5, 70.0, 0.0, 7.0, -1.0, // 100 m east, over a border
            3.0, 0.0, 0.0, 200.0, 50.0, 0.0, 0.0, 0.0,
        ];
        Route::new(&poses, laps, 3.0).unwrap()
    }

    #[test]
    fn crosses_a_border_in_a_straight_line() {
        let mut r = route(1);
        let start = camera_at(&r.pose(0.0)).at;
        for i in 0..=10 {
            let t = i as f64 / 10.0;
            let c = camera_at(&r.pose(t));
            let gone = c.at.from(start);
            assert!(
                gone.distance(Vec3::new(100.0, 20.0, 0.0) * t as f32) < 1e-3,
                "{gone}"
            );
            assert!(
                (c.yaw - 7.0 * t as f32).abs() < 1e-5,
                "yaw is never wrapped"
            );
        }
        assert_eq!(camera_at(&r.pose(0.9)).at.cell, [1, 0]);
    }

    #[test]
    fn laps_repeat_and_then_stop() {
        let mut r = route(3);
        assert_eq!(r.seconds(), 9.0);
        let first = r.pose(0.5);
        r.pose(2.9);
        assert_eq!(r.pose(3.5), first);
        assert_eq!((r.lap(0.0), r.lap(3.5), r.lap(99.0)), (1, 2, 3));
        assert_eq!(r.pose(100.0)[3], 200.0);
    }

    #[test]
    fn refuses_a_broken_scenario() {
        assert!(Route::new(&[0.0; 8], 1, 1.0).is_err());
        assert!(Route::new(&[0.0; 16], 1, 1.0).is_err(), "times must rise");
        assert!(Route::new(&[0.0; 15], 1, 1.0).is_err());
    }
}
