//! Cell-plus-metres positions, box distances and the camera's speed law.

pub const PITCH: f32 = 562.5;
pub type V3 = [f32; 3];
/// min xyz, max xyz
pub type Box3 = [f32; 6];

#[inline]
pub fn add(a: V3, b: V3) -> V3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
#[inline]
pub fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
#[inline]
pub fn scale(a: V3, s: f32) -> V3 {
    [a[0] * s, a[1] * s, a[2] * s]
}
#[inline]
pub fn dot(a: V3, b: V3) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
#[inline]
pub fn len(a: V3) -> f32 {
    dot(a, a).sqrt()
}

/// A place in the world. `m` is measured from the centre of the cell.
#[derive(Clone, Copy, Debug, PartialEq, Default)]
#[repr(C)]
pub struct WorldPos {
    pub cell: [i32; 2],
    pub m: V3,
}

impl WorldPos {
    pub const fn new(cx: i32, cz: i32, m: V3) -> Self {
        Self { cell: [cx, cz], m }
    }

    pub fn from_metres(p: [f64; 3]) -> Self {
        let pitch = f64::from(PITCH);
        let c = [(p[0] / pitch).round(), (p[2] / pitch).round()];
        Self {
            cell: [c[0] as i32, c[1] as i32],
            m: [
                (p[0] - c[0] * pitch) as f32,
                p[1] as f32,
                (p[2] - c[1] * pitch) as f32,
            ],
        }
    }

    pub fn metres(&self) -> [f64; 3] {
        let pitch = f64::from(PITCH);
        [
            f64::from(self.cell[0]) * pitch + f64::from(self.m[0]),
            f64::from(self.m[1]),
            f64::from(self.cell[1]) * pitch + f64::from(self.m[2]),
        ]
    }

    /// `self - origin` in metres. The cell step is exact, so nearby things keep full
    /// precision anywhere in the world.
    #[inline]
    pub fn rel(&self, origin: &WorldPos) -> V3 {
        let dx = (self.cell[0] - origin.cell[0]) as f32 * PITCH;
        let dz = (self.cell[1] - origin.cell[1]) as f32 * PITCH;
        [
            dx + (self.m[0] - origin.m[0]),
            self.m[1] - origin.m[1],
            dz + (self.m[2] - origin.m[2]),
        ]
    }

    pub fn moved(&self, by: V3) -> Self {
        let mut p = Self {
            cell: self.cell,
            m: add(self.m, by),
        };
        for (axis, c) in [(0, 0), (2, 1)] {
            let step = (p.m[axis] / PITCH).round();
            p.cell[c] += step as i32;
            p.m[axis] -= step * PITCH;
        }
        p
    }
}

/// Distance from a point to a box. A box inside another is never nearer than it, which is
/// what keeps the cut in order.
#[inline]
pub fn box_dist(p: V3, b: &Box3) -> f32 {
    let dx = (b[0] - p[0]).max(p[0] - b[3]).max(0.0);
    let dy = (b[1] - p[1]).max(p[1] - b[4]).max(0.0);
    let dz = (b[2] - p[2]).max(p[2] - b[5]).max(0.0);
    (dx * dx + dy * dy + dz * dz).sqrt()
}

/// Distance from a box to the path `p .. p + d`, and how far along the path (0 to 1) it is
/// nearest. Never less than the true distance; exact for small boxes.
#[inline]
pub fn path_dist(p: V3, d: V3, b: &Box3) -> (f32, f32) {
    let l2 = dot(d, d);
    let end = box_dist(add(p, d), b);
    if l2 < 1.0 {
        return (end, 1.0);
    }
    let c = [
        (b[0] + b[3]) * 0.5,
        (b[1] + b[4]) * 0.5,
        (b[2] + b[5]) * 0.5,
    ];
    let t = (dot(sub(c, p), d) / l2).clamp(0.0, 1.0);
    let mid = box_dist(add(p, scale(d, t)), b);
    if mid <= end { (mid, t) } else { (end, 1.0) }
}

pub const SPEED_MIN: f32 = 100.0;
pub const SPEED_MAX: f32 = 2000.0;
pub const SPEED_PER_METRE: f32 = 0.3;

/// Top speed for a camera whose nearest surface is `surface` metres away.
#[inline]
pub fn top_speed(surface: f32) -> f32 {
    (surface * SPEED_PER_METRE).clamp(SPEED_MIN, SPEED_MAX)
}

/// How far the camera travels in `seconds`, when it holds the same share of its top speed
/// and closes on the nearest surface by `closing` metres per metre flown.
pub fn travel(surface: f32, share: f32, closing: f32, seconds: f32) -> f32 {
    const STEPS: u32 = 12;
    let dt = seconds / STEPS as f32;
    let (mut h, mut s) = (surface, 0.0);
    for _ in 0..STEPS {
        // Never look past the surface.
        let step = (top_speed(h) * share * dt).min(if closing > 0.05 {
            h / closing
        } else {
            f32::MAX
        });
        s += step;
        h = (h - closing * step).max(0.0);
    }
    s
}
