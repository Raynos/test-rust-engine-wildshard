//! Which zone stands where. The grid is one layout among many: the result is plain data.

use crate::pos::{Box3, WorldPos};

/// Small, fast and the same everywhere. (SplitMix64.)
#[derive(Clone)]
pub struct Rng(pub u64);

impl Rng {
    pub fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        mix(self.0)
    }
    pub fn below(&mut self, n: u32) -> u32 {
        (((self.next_u64() >> 32) * u64::from(n)) >> 32) as u32
    }
    /// 0 up to, not including, 1.
    pub fn unit(&mut self) -> f32 {
        (self.next_u64() >> 40) as f32 / (1u64 << 24) as f32
    }
}

pub fn mix(mut z: u64) -> u64 {
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

pub struct GridSpec<'a> {
    /// Cells from the centre to the edge; 40 gives 81 x 81.
    pub half: i32,
    /// Kinds 0 to `kinds - 1` are shuffled.
    pub kinds: u8,
    /// Cells that are given. They may use kinds past `kinds`, which appear nowhere else.
    pub fixed: &'a [(i32, i32, u8)],
}

/// Row by row from (-half, -half): the kind in each cell.
pub struct Grid {
    pub half: i32,
    pub kind: Vec<u8>,
}

const EMPTY: u8 = 255;
const AROUND: [(i32, i32); 8] = [
    (-1, -1),
    (0, -1),
    (1, -1),
    (-1, 0),
    (1, 0),
    (-1, 1),
    (0, 1),
    (1, 1),
];

impl Grid {
    pub fn side(&self) -> i32 {
        self.half * 2 + 1
    }
    pub fn at(&self, x: i32, z: i32) -> Option<u8> {
        let h = self.half;
        ((-h..=h).contains(&x) && (-h..=h).contains(&z))
            .then(|| self.kind[((z + h) * self.side() + x + h) as usize])
            .filter(|&k| k != EMPTY)
    }

    /// Ring by ring from the middle, always filling the cell with the fewest choices left
    /// and taking one of the least used kinds. `None` if this seed gets stuck.
    pub fn shuffle(spec: &GridSpec, seed: u64) -> Option<Grid> {
        let side = spec.half * 2 + 1;
        let mut g = Grid {
            half: spec.half,
            kind: vec![EMPTY; (side * side) as usize],
        };
        let mut rng = Rng(seed);
        let mut count = [0u32; 256];
        for &(x, z, k) in spec.fixed {
            g.set(x, z, k);
            count[usize::from(k)] += 1;
        }
        for ring in 0..=spec.half {
            let mut left: Vec<(i32, i32)> = (-ring..=ring)
                .flat_map(|z| (-ring..=ring).map(move |x| (x, z)))
                .filter(|&(x, z)| x.abs().max(z.abs()) == ring && g.at(x, z).is_none())
                .collect();
            while !left.is_empty() {
                let mut best = (u32::MAX, 0, 0u32);
                for (i, &(x, z)) in left.iter().enumerate() {
                    let free = g.free(x, z, spec.kinds);
                    let rank = (free.count_ones() << 16) | rng.below(1 << 16);
                    if rank < best.0 {
                        best = (rank, i, free);
                    }
                }
                let (x, z) = left.swap_remove(best.1);
                let options = (0..spec.kinds).filter(|k| best.2 >> k & 1 == 1);
                let low = options.clone().map(|k| count[usize::from(k)]).min()?;
                let pick: Vec<u8> = options
                    .filter(|&k| count[usize::from(k)] <= low + 1)
                    .collect();
                let k = pick[rng.below(pick.len() as u32) as usize];
                g.set(x, z, k);
                count[usize::from(k)] += 1;
            }
        }
        Some(g)
    }

    fn set(&mut self, x: i32, z: i32, k: u8) {
        let i = ((z + self.half) * self.side() + x + self.half) as usize;
        self.kind[i] = k;
    }

    fn free(&self, x: i32, z: i32, kinds: u8) -> u32 {
        let mut free = (1u32 << kinds) - 1;
        for (dx, dz) in AROUND {
            if let Some(k) = self.at(x + dx, z + dz).filter(|&k| k < kinds) {
                free &= !(1 << k);
            }
        }
        free
    }

    /// Pairs of neighbouring cells, corners included, that hold the same kind.
    pub fn touching(&self) -> usize {
        let h = self.half;
        (-h..=h)
            .flat_map(|z| (-h..=h).map(move |x| (x, z)))
            .map(|(x, z)| {
                AROUND
                    .iter()
                    .filter(|(dx, dz)| self.at(x + dx, z + dz) == self.at(x, z))
                    .count()
            })
            .sum::<usize>()
            / 2
    }

    pub fn cells(&self) -> impl Iterator<Item = (i32, i32, u8)> + '_ {
        let (h, side) = (self.half, self.side());
        self.kind
            .iter()
            .enumerate()
            .map(move |(i, &k)| (i as i32 % side - h, i as i32 / side - h, k))
    }
}

#[derive(Debug, PartialEq, Clone, Copy)]
pub struct Overlap {
    pub a: usize,
    pub b: usize,
    /// Metres they share along the axis where they overlap least.
    pub metres: f32,
}

/// Finds two zones that run into each other, by their real bounds. Heights count: one zone
/// may stand above another.
pub fn overlap(zones: &[(WorldPos, Box3)]) -> Option<Overlap> {
    let min_x = |i: usize| zones[i].0.metres()[0] + f64::from(zones[i].1[0]);
    let mut order: Vec<usize> = (0..zones.len()).collect();
    order.sort_by(|&a, &b| min_x(a).total_cmp(&min_x(b)));
    let widest = zones
        .iter()
        .map(|z| f64::from(z.1[3] - z.1[0]))
        .fold(0.0, f64::max);
    for (i, &a) in order.iter().enumerate() {
        for &b in &order[i + 1..] {
            if min_x(b) > min_x(a) + widest {
                break;
            }
            let shift = zones[b].0.rel(&zones[a].0);
            let shared = (0..3)
                .map(|k| {
                    let (p, q) = (&zones[a].1, &zones[b].1);
                    p[k + 3].min(q[k + 3] + shift[k]) - p[k].max(q[k] + shift[k])
                })
                .fold(f32::MAX, f32::min);
            if shared > 0.0 {
                return Some(Overlap {
                    a: a.min(b),
                    b: a.max(b),
                    metres: shared,
                });
            }
        }
    }
    None
}
