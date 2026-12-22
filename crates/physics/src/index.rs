//! Page bounds in two sets of strips. Intersect the masks before checking
//! exact bounds. Clamping outside the cell only adds false positives.
use crate::walk::Line;
use format::solid::{MAX_PAGES, SHAPES, SolidPage};

const N: usize = 16;
const WORDS: usize = MAX_PAGES / 64;
pub(crate) struct Index {
    strips: Box<[[u64; WORDS]]>,
    words: usize,
}

fn strip(x: f32) -> usize {
    (((x / format::GROUND_CELL + 0.5) * N as f32) as usize).min(N - 1)
}
impl Default for Index {
    fn default() -> Self {
        Self {
            strips: vec![[0; WORDS]; 2 * N].into_boxed_slice(),
            words: 0,
        }
    }
}
impl Index {
    pub fn build(&mut self, pages: &[SolidPage]) {
        self.strips.fill([0; WORDS]);
        self.words = pages.len().div_ceil(64);
        for (i, p) in pages.iter().enumerate() {
            if p.kind == SHAPES {
                continue;
            }
            for axis in [0, 2] {
                let start = axis / 2 * N;
                for j in strip(p.min[axis])..=strip(p.max[axis]) {
                    self.strips[start + j][i / 64] |= 1 << (i % 64);
                }
            }
        }
    }

    pub fn each(&self, line: &Line, mut visit: impl FnMut(usize)) {
        let end = line.from + line.way;
        let lo = line.from.min(end) - line.wide;
        let hi = line.from.max(end) + line.wide;
        let masks = |axis: usize, base: usize| {
            &self.strips[base + strip(lo[axis])..=base + strip(hi[axis])]
        };
        let x = masks(0, 0);
        let z = masks(2, N);
        for i in 0..self.words {
            let any = |s: &[[u64; WORDS]]| s.iter().fold(0, |a, row| a | row[i]);
            let mut bits = any(x) & any(z);
            while bits != 0 {
                visit(i * 64 + bits.trailing_zeros() as usize);
                bits &= bits - 1;
            }
        }
    }
}
