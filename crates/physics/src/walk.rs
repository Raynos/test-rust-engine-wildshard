//! Goes through the boxes of a page to the triangles a moving thing may meet.

use format::solid::{COPY_LEAF, DOUBLE, LEAF, SolidShape, SolidView};
use glam::{Mat3, Vec3};

/// A triangle where it stands: its corners, whether it is solid from both sides, its kind, which may have `ON_FOOT` in it.
pub type Tri = ([Vec3; 3], bool, u8);

/// A line with some width, up to part `most` of it.
#[derive(Clone, Copy)]
pub struct Line {
    pub from: Vec3,
    pub way: Vec3,
    pub wide: Vec3,
}

impl Line {
    pub fn meets(&self, min: Vec3, max: Vec3, most: f32) -> bool {
        let (min, max) = (min - self.wide, max + self.wide);
        let (mut enter, mut leave) = (0.0f32, most);
        for i in 0..3 {
            let (o, d) = (self.from[i], self.way[i]);
            if d.abs() < 1e-9 {
                if o < min[i] || o > max[i] {
                    return false;
                }
                continue;
            }
            let (a, b) = ((min[i] - o) / d, (max[i] - o) / d);
            enter = enter.max(a.min(b));
            leave = leave.min(a.max(b));
        }
        enter <= leave
    }
}

/// Calls `leaf` with every leaf the line may touch. `most` may shrink meanwhile.
fn tree(
    v: &SolidView,
    first_box: usize,
    leaves: usize,
    line: &Line,
    most: &mut f32,
    leaf: &mut dyn FnMut(usize, &mut f32),
) {
    let wide = leaves.next_power_of_two();
    let mut stack = [0u16; 16];
    (stack[0], stack[1]) = (0, 1);
    let mut top = 2;
    while top > 1 {
        top -= 1;
        let i = stack[top] as usize;
        let b = v.boxes[first_box + i];
        if b.is_empty() || !line.meets(v.at(b.min).into(), v.at(b.max).into(), *most) {
            continue;
        }
        if i >= wide {
            leaf(i - wide, most);
        } else {
            stack[top] = 2 * i as u16;
            stack[top + 1] = 2 * i as u16 + 1;
            top += 2;
        }
    }
}

fn tri(v: &SolidView, k: usize) -> Option<Tri> {
    let t = v.tris[k];
    if t[0] == t[1] {
        return None;
    }
    let kind = v.kinds[k];
    Some((
        t.map(|p| Vec3::from(v.at(v.points[p as usize]))),
        kind & DOUBLE != 0,
        kind & !DOUBLE,
    ))
}

pub fn land(v: &SolidView, line: &Line, most: &mut f32, f: &mut dyn FnMut(Tri, &mut f32)) {
    let leaves = v.head.count as usize / LEAF;
    tree(v, 0, leaves, line, most, &mut |l, most| {
        for k in l * LEAF..(l + 1) * LEAF {
            if let Some(t) = tri(v, k) {
                f(t, most);
            }
        }
    });
}

/// `shape` finds a shape's record and page, if that page is there; else it counts it.
pub fn copies<'a>(
    v: &SolidView,
    line: &Line,
    most: &mut f32,
    shape: &mut dyn FnMut(u32) -> Option<(&'a SolidShape, SolidView<'a>)>,
    f: &mut dyn FnMut(Tri, &mut f32),
) {
    let leaves = (v.head.count as usize).div_ceil(COPY_LEAF);
    tree(v, 0, leaves, line, most, &mut |l, most| {
        for c in v.copies.iter().skip(l * COPY_LEAF).take(COPY_LEAF) {
            let m = &c.m;
            let turn =
                Mat3::from_cols_array(&[m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]]);
            let at = Vec3::new(m[3], m[7], m[11]);
            let back = turn.inverse();
            if !back.is_finite() {
                continue;
            }
            let Some((s, page)) = shape(c.shape) else {
                continue;
            };
            // The line in the model's own metres. A box round its width there.
            let wide = back.abs() * line.wide;
            let own = Line {
                from: back * (line.from - at),
                way: back * line.way,
                wide,
            };
            let mirrored = turn.determinant() < 0.0;
            tree(
                &page,
                s.first_box as usize,
                s.leaves as usize,
                &own,
                most,
                &mut |l, most| {
                    let first = (s.first_leaf as usize + l) * LEAF;
                    for k in first..first + LEAF {
                        if let Some((t, double, kind)) = tri(&page, k) {
                            let mut t = t.map(|p| turn * p + at);
                            if mirrored {
                                t.swap(1, 2);
                            }
                            f((t, double, kind), most);
                        }
                    }
                },
            );
        }
    });
}
