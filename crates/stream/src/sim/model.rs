//! Zones made from measured statistics, worked out on demand, so 6,561 truly different ones
//! need no storage.
//!
//! A zone is a line from 0 to 1, folded over its ground (and its floors) by a Hilbert curve.
//! Step `t` of detail cuts the line into `pages[t]` equal groups. A coarser group is
//! replaced, piece by piece, by the finer groups it overlaps. Because the counts don't
//! divide evenly, finer groups straddle coarser ones and the result is a true DAG. And
//! because every piece is a stretch of a line, "covered exactly once" can be checked.

use crate::layout::{Grid, GridSpec, Rng, mix};
use crate::meta::{
    COPIES, ChildRef, MAX_KIDS, MAX_PAGES, MAX_PARENTS, MAX_TEX, Placement, Record, TexRef,
    WorldSource, ZoneInfo,
};
use crate::pos::{Box3, PITCH, WorldPos};
use crate::real::RealZone;
use crate::seats::{Needs, RUNGS};

pub const TIERS: usize = 10;
/// Up to this step, made-up zones are all copies of models, as far as their tables go.
pub const COPIES_TO: usize = 4;
/// Tier of the zone's always-loaded record, in the checks.
pub const RECORD_TIER: u8 = TIERS as u8;

/// Triangles left at each error step, finest first (3 cm, 6 cm, ... 8 m).
#[derive(Clone, Copy, Debug)]
pub struct Kind {
    pub label: &'static str,
    pub tris: [u32; TIERS],
    /// Floors or sheets of islands, `gap` metres apart, the lowest at `base`.
    pub layers: u32,
    pub gap: f32,
    pub base: f32,
    /// How tall things on each layer are.
    pub tall: f32,
    /// Half the footprint's width.
    pub half: f32,
    /// Pages of a better far shape.
    pub far_pages: u8,
    pub shaders: u8,
    /// 512 x 512 textures, or the same area in other sizes.
    pub textures: u32,
    /// Its fine groups have near pages.
    pub near: bool,
    /// It has a picture of its ground: see [`PICTURE_MIPS`].
    pub picture: bool,
    /// It has a field of plants with a texture of their own: see [`PLANTS`].
    pub plants: bool,
    /// Boxes that break promise 1 of [`ChildRef`]: each holds only a corner of its group.
    pub crooked: bool,
    /// See `seats.rs`.
    pub needs: Needs,
}

/// The made-up texture of plants: its first tile, and as far as the last plant stands.
pub const PLANTS: TexRef = TexRef {
    block: 1 << 22,
    reach: 130.0,
    tiles: 9,
};
/// First tiles of the made-up ground pictures' mips.
pub const PICTURE_MIPS: [u32; 3] = [1 << 21, (1 << 21) + 4, (1 << 21) + 5];

const HALF: f32 = PITCH / 2.0;
const PLAIN: Kind = Kind {
    label: "",
    tris: [0; TIERS],
    layers: 1,
    gap: 0.0,
    base: -5.0,
    tall: 60.0,
    half: HALF,
    far_pages: 0,
    shaders: 4,
    textures: 32,
    near: false,
    picture: false,
    plants: false,
    crooked: false,
    needs: [[0; 8]; RUNGS],
};

// Measured counts (docs/research/shard-format.md section 3.2).
const MARKET: [u32; 10] = [
    567_863, 237_119, 196_611, 156_578, 103_124, 51_621, 23_654, 11_699, 5_791, 1_777,
];
const MESA: [u32; 10] = [
    252_999, 115_713, 80_538, 53_949, 35_838, 21_189, 9_242, 4_263, 2_210, 770,
];
const MARSH: [u32; 10] = [
    227_466, 127_003, 79_080, 48_263, 32_611, 12_594, 4_864, 581, 68, 25,
];
const MEADOW: [u32; 10] = [
    273_034, 78_470, 35_850, 16_518, 7_626, 2_322, 668, 234, 95, 29,
];
const SHORE: [u32; 10] = [
    94_821, 40_605, 29_838, 19_527, 11_679, 6_879, 3_593, 1_351, 575, 58,
];
// The islands: the review's stress counts below 1 m, its fit to three measured meshes above.
const ISLANDS: [u32; 10] = [
    2_300_000, 1_600_000, 1_100_000, 850_000, 650_000, 500_000, 224_925, 65_664, 19_170, 6_413,
];
// Nine floors: 31,000 pages at full detail (zone-samples 5.2), thinning like the market, with
// nine times the far-tier triangle cap.
const FLOORS: [u32; 10] = [
    23_800_000, 9_940_000, 8_240_000, 6_560_000, 4_320_000, 2_160_000, 453_600, 113_400, 28_350,
    7_110,
];

pub const LIGHT: [Kind; 3] = [
    Kind {
        label: "marsh",
        tris: MARSH,
        textures: 24,
        ..PLAIN
    },
    Kind {
        label: "meadow",
        tris: MEADOW,
        textures: 16,
        shaders: 3,
        ..PLAIN
    },
    Kind {
        label: "shore",
        tris: SHORE,
        textures: 16,
        shaders: 3,
        ..PLAIN
    },
];
pub const MIDDLING: [Kind; 2] = [
    Kind {
        label: "market",
        tris: MARKET,
        tall: 120.0,
        textures: 48,
        shaders: 6,
        ..PLAIN
    },
    Kind {
        label: "mesa",
        tris: MESA,
        tall: 200.0,
        textures: 48,
        ..PLAIN
    },
];
/// The three heaviest rooms. 213 textures is 70 MB in tiles.
pub const FLOOR_STACK: Kind = Kind {
    label: "nine floors",
    tris: FLOORS,
    layers: 9,
    gap: 54.0,
    base: 0.0,
    tall: 40.0,
    half: 310.0,
    far_pages: 6,
    shaders: 8,
    textures: 120,
    near: false,
    picture: false,
    plants: false,
    crooked: false,
    needs: [[0; 8]; RUNGS],
};
pub const ISLAND_SET: Kind = Kind {
    label: "islands",
    tris: ISLANDS,
    layers: 4,
    gap: 110.0,
    base: 40.0,
    tall: 70.0,
    far_pages: 6,
    shaders: 8,
    ..PLAIN
};
pub const FOREST: Kind = Kind {
    label: "forest",
    tris: twice(MARKET),
    tall: 210.0,
    far_pages: 3,
    shaders: 8,
    textures: 213,
    ..PLAIN
};

const fn twice(mut t: [u32; 10]) -> [u32; 10] {
    let mut i = 0;
    while i < 10 {
        t[i] *= 2;
        i += 1;
    }
    t
}

/// One real zone: a kind, with its own seed.
#[derive(Clone, Copy, Debug)]
pub struct Zone {
    pub kind: Kind,
    pub seed: u64,
    /// Groups at each step. The coarsest step is a single group of `top_pages` pages.
    pub count: [u32; TIERS],
    /// Number of the first group at each step; 0 is the top group.
    first: [u32; TIERS],
    pub top_pages: u8,
    tris_per_page: u32,
    /// Taken from this cooked file instead.
    pub real: Option<u32>,
}

impl Zone {
    pub fn new(kind: Kind, seed: u64, spread: f32, tris_per_page: u32) -> Self {
        let mut rng = Rng(seed);
        let mut count = [1u32; TIERS];
        for t in 0..TIERS {
            let vary = 1.0 + spread * (rng.unit() * 2.0 - 1.0);
            count[t] = ((kind.tris[t] as f32 * vary / tris_per_page as f32).ceil() as u32).max(1);
        }
        let top_pages = count[TIERS - 1].min(MAX_PAGES as u32) as u8;
        count[TIERS - 1] = 1;
        // The top group lists at most 32 finer ones, and no step may be coarser than the next.
        count[TIERS - 2] = count[TIERS - 2].min(MAX_KIDS as u32);
        for t in (0..TIERS - 2).rev() {
            count[t] = count[t].max(count[t + 1]).min(count[t + 1] * 24);
        }
        Self::exact(kind, seed, count, top_pages, tris_per_page)
    }

    /// Any counts at all, for tests that want awkward ones.
    pub fn exact(
        kind: Kind,
        seed: u64,
        count: [u32; TIERS],
        top_pages: u8,
        tris_per_page: u32,
    ) -> Self {
        let mut first = [0; TIERS];
        for t in (0..TIERS - 1).rev() {
            first[t] = first[t + 1] + count[t + 1];
        }
        Self {
            kind,
            seed,
            count,
            first,
            top_pages,
            tris_per_page,
            real: None,
        }
    }

    pub fn pages(&self) -> u32 {
        self.count[..TIERS - 1].iter().sum::<u32>() + u32::from(self.top_pages)
    }

    pub fn place_of(&self, group: u32) -> (usize, u32) {
        let t = (0..TIERS)
            .find(|&t| group >= self.first[t])
            .unwrap_or(TIERS - 1);
        (t, group - self.first[t])
    }

    /// The stretch of the line that group `i` of step `t` covers. Equal fractions give equal
    /// numbers, so ends can be compared exactly.
    pub fn stretch(&self, t: usize, i: u32) -> (f64, f64) {
        let n = f64::from(self.count[t]);
        (f64::from(i) / n, f64::from(i + 1) / n)
    }

    /// Groups of step `other` that share some of the line with group `i` of step `t`.
    pub fn overlapping(&self, t: usize, i: u32, other: usize) -> std::ops::Range<u32> {
        let (n, m) = (u64::from(self.count[t]), u64::from(self.count[other]));
        let i = u64::from(i);
        ((i * m / n) as u32)..(((i + 1) * m).div_ceil(n) as u32)
    }

    /// A box that holds the group and everything finer that hangs from it.
    pub fn bounds(&self, t: usize, i: u32) -> Box3 {
        let (mut a, mut b) = (u64::from(i), u64::from(i) + 1);
        let mut n = u64::from(self.count[t]);
        for s in (0..t).rev() {
            let m = u64::from(self.count[s]);
            (a, b, n) = (a * m / n, (b * m).div_ceil(n), m);
        }
        self.fold(a as f64 / n as f64, b as f64 / n as f64)
    }

    fn fold(&self, lo: f64, hi: f64) -> Box3 {
        let k = &self.kind;
        let layers = f64::from(k.layers);
        let (la, lb) = ((lo * layers).floor(), (hi * layers).ceil().max(1.0));
        let y = |l: f64| k.base + l as f32 * k.gap;
        let half = k.half;
        if lb - la > 1.0 {
            return [-half, y(la), -half, half, y(lb - 1.0) + k.tall, half];
        }
        // Real zones crowd their detail: stretch the line so some ground gets several times
        // more groups than the rest.
        let warp = |v: f64| {
            let turns = 3.0 * std::f64::consts::TAU;
            v + 0.6 * ((v * turns + (self.seed % 7) as f64).sin() - ((self.seed % 7) as f64).sin())
                / turns
        };
        let (a, b) = (
            warp(lo * layers - la).clamp(0.0, 1.0),
            warp(hi * layers - la).clamp(0.0, 1.0),
        );
        let mut depth = 1;
        while depth < 10 && 0.25f64.powi(depth) > (b - a) * 0.25 {
            depth += 1;
        }
        let cells = 4f64.powi(depth);
        let (c0, c1) = (
            (a * cells).floor() as u32,
            ((b * cells).ceil() as u32).max((a * cells).floor() as u32 + 1),
        );
        let size = 2.0 * half / (1u32 << depth) as f32;
        let mut bx = [f32::MAX, y(la), f32::MAX, f32::MIN, 0.0, f32::MIN];
        for c in c0..c1.min(1 << (2 * depth)) {
            let (x, z) = hilbert(depth as u32, c);
            bx[0] = bx[0].min(x as f32 * size - half);
            bx[2] = bx[2].min(z as f32 * size - half);
            bx[3] = bx[3].max((x + 1) as f32 * size - half);
            bx[5] = bx[5].max((z + 1) as f32 * size - half);
        }
        let wide = (bx[3] - bx[0]).max(bx[5] - bx[2]);
        bx[4] = bx[1] + (wide * 0.7 + 3.0).min(k.tall);
        bx
    }

    fn describe(&self, t: usize, i: u32) -> ChildRef {
        let top = t == TIERS - 1;
        // Real groups differ a little in how far off their coarser version is.
        let vary = if top {
            1.0
        } else {
            0.87 + 0.13 * (mix(self.seed ^ u64::from(self.first[t] + i)) >> 40) as f32
                / (1 << 24) as f32
        };
        let parents = if top {
            1
        } else {
            self.overlapping(t, i, t + 1).len()
        };
        assert!(parents <= MAX_PARENTS);
        let pages = if top { self.top_pages } else { 1 };
        let left = if top {
            224.0 / (self.tris_per_page * u32::from(pages)) as f32
        } else {
            self.count[t + 1] as f32 / self.count[t] as f32
        };
        let mut bx = self.bounds(t, i);
        if self.kind.crooked && !top {
            let mut rng = Rng(mix(self.seed ^ u64::from(self.first[t] + i) << 8));
            for k in 0..3 {
                let wide = bx[k + 3] - bx[k];
                bx[k] += wide * 0.8 * rng.unit();
                bx[k + 3] = bx[k] + wide * 0.2;
            }
        }
        ChildRef {
            bounds: ChildRef::pack_bounds(&bx),
            group: self.first[t] + i,
            first_page: if top {
                0
            } else {
                u32::from(self.top_pages) + self.first[t] + i - 1
            },
            error: (1 << t) as f32 / 32.0 * vary,
            tris: (self.tris_per_page * u32::from(pages)) as u16,
            pages,
            parents: parents as u8,
            coarse: (left.min(1.0) * 255.0) as u8,
            space: 0,
            shader: (mix(self.seed + u64::from(i)) % u64::from(self.kind.shaders)) as u8,
            tier: t as u8 | if t <= COPIES_TO { COPIES } else { 0 },
        }
    }

    pub fn info(&self) -> ZoneInfo {
        let k = &self.kind;
        ZoneInfo {
            bounds: [
                -k.half,
                k.base,
                -k.half,
                k.half,
                k.base + (k.layers - 1) as f32 * k.gap + k.tall,
                k.half,
            ],
            top: self.describe(TIERS - 1, 0),
            far_pages: k.far_pages,
            shader_groups: k.shaders,
        }
    }

    pub fn record<'a>(&self, group: u32, out: &'a mut Lists) -> Record<'a> {
        let (t, i) = self.place_of(group);
        out.kids_n = 0;
        out.tex_n = 0;
        if t > 0 {
            for k in self.overlapping(t, i, t - 1) {
                out.kids[out.kids_n] = self.describe(t - 1, k);
                out.kids_n += 1;
            }
        }
        // One texture of its own patch of ground, and two that are used all over the zone.
        let n = self.kind.textures;
        let (a, b) = self.stretch(t, i);
        let mid = (a + b) * 0.5;
        let shared = (n * 2 / 5).max(1);
        let patch = (mid * 64.0) as u64;
        let used = [
            shared + (mid * f64::from(n - shared)) as u32,
            (mix(self.seed ^ patch) % u64::from(shared)) as u32,
            (mix(self.seed ^ patch ^ 0xFF00) % u64::from(shared)) as u32,
        ];
        // 8 mm a texel: the sharpest step shows within 27 m, the next within 54, then 109.
        let steps: &[(u32, u32)] = match t {
            0 => &[(0, 16), (1, 4)],
            1 => &[(1, 4), (2, 1)],
            2 => &[(2, 1)],
            _ => &[],
        };
        if self.kind.near && t <= 3 {
            out.tex_push(TexRef::near(group, 1, 0.0));
        }
        for &(step, tiles) in steps {
            for x in used {
                out.tex_push(TexRef {
                    block: x * 4 + step,
                    reach: 27.2 * (1 << step) as f32,
                    tiles,
                });
            }
        }
        if t == 4 {
            // The small sharpness steps of 48 textures fit in 16 tiles.
            for x in used {
                out.tex_push(TexRef {
                    block: 1 << 20 | (x / 48),
                    reach: 1.0e5,
                    tiles: 16,
                });
            }
        }
        if self.kind.plants && t == TIERS - 1 {
            out.tex_push(PLANTS);
        }
        if self.kind.picture && t == TIERS - 1 {
            for ((block, tiles), reach) in
                PICTURE_MIPS
                    .into_iter()
                    .zip([4, 1, 1])
                    .zip([12_000.0, 23_000.0, f32::MAX])
            {
                out.tex_push(TexRef {
                    block,
                    reach,
                    tiles: tiles | crate::meta::PICTURE,
                });
            }
        }
        Record {
            kids: &out.kids[..out.kids_n],
            tex: &out.tex[..out.tex_n],
        }
    }
}

/// Room for one record, reused.
pub struct Lists {
    kids: [ChildRef; MAX_KIDS],
    kids_n: usize,
    tex: [TexRef; MAX_TEX],
    tex_n: usize,
}

impl Default for Lists {
    fn default() -> Self {
        Self {
            kids: [ChildRef::default(); MAX_KIDS],
            kids_n: 0,
            tex: [TexRef::default(); MAX_TEX],
            tex_n: 0,
        }
    }
}

impl Lists {
    fn tex_push(&mut self, t: TexRef) {
        if self.tex[..self.tex_n].iter().all(|x| x.block != t.block) && self.tex_n < MAX_TEX {
            self.tex[self.tex_n] = t;
            self.tex_n += 1;
        }
    }
}

fn hilbert(depth: u32, mut d: u32) -> (u32, u32) {
    let (mut x, mut z) = (0, 0);
    let mut s = 1;
    while s < 1 << depth {
        let rx = 1 & (d / 2);
        let rz = 1 & (d ^ rx);
        if rz == 0 {
            if rx == 1 {
                (x, z) = (s - 1 - x, s - 1 - z);
            }
            (x, z) = (z, x);
        }
        x += s * rx;
        z += s * rz;
        d /= 4;
        s *= 2;
    }
    (x, z)
}

pub struct World {
    pub places: Vec<Placement>,
    pub zones: Vec<Zone>,
    pub real: Vec<RealZone>,
}

impl WorldSource for World {
    fn placements(&self) -> &[Placement] {
        &self.places
    }
    fn contents(&self) -> u32 {
        self.zones.len() as u32
    }
    fn zone(&self, content: u32) -> ZoneInfo {
        let z = &self.zones[content as usize];
        z.real
            .map_or_else(|| z.info(), |r| self.real[r as usize].info)
    }
    fn needs(&self, content: u32) -> Needs {
        self.zones[content as usize].kind.needs
    }
}

/// Three heavy kinds side by side in the middle. Nine-floor zones reach 310 m, so two of
/// them can't be neighbours.
pub const WORST_NINE: [[usize; 3]; 3] = [[0, 2, 0], [1, 2, 1], [0, 1, 0]];
const HEAVY: [Kind; 3] = [FLOOR_STACK, ISLAND_SET, FOREST];

impl World {
    /// Nine kinds and a centre, shuffled over 81 x 81. `shared`: copies are the same file.
    /// Otherwise every cell is a different file of that size.
    pub fn nine_kinds(half: i32, seed: u64, shared: bool, tris_per_page: u32) -> Self {
        let kinds = [
            FOREST,
            MIDDLING[0],
            MIDDLING[1],
            MIDDLING[1],
            ISLAND_SET,
            LIGHT[2],
            FOREST,
            MIDDLING[0],
            FLOOR_STACK,
            LIGHT[1],
        ];
        // The trailer's middle, by kind number; 9 is the centre.
        let mid = [[1, 0, 7], [2, 9, 6], [3, 4, 5]];
        let fixed: Vec<_> = (0..9)
            .map(|i| (i % 3 - 1, i / 3 - 1, mid[i as usize / 3][i as usize % 3]))
            .collect();
        let grid = (0..64).find_map(|s| {
            Grid::shuffle(
                &GridSpec {
                    half,
                    kinds: 9,
                    fixed: &fixed,
                },
                seed + s,
            )
        });
        let grid = grid.expect("one of 64 seeds works");
        Self::build(&grid, tris_per_page, |k, at| {
            (
                kinds[usize::from(k)],
                if shared { u32::from(k) } else { at },
            )
        })
    }

    /// Every cell different: 70% light, 25% middling, 5% heavy. The nine heaviest stand
    /// together in the middle.
    pub fn all_different(half: i32, seed: u64, tris_per_page: u32) -> Self {
        let mut rng = Rng(seed);
        let grid = Grid {
            half,
            kind: vec![0; ((half * 2 + 1) * (half * 2 + 1)) as usize],
        };
        let mut last_heavy = Vec::<(i32, i32)>::new();
        let mut kinds = Vec::new();
        for (x, z, _) in grid.cells() {
            let pick = rng.below(100);
            let which = rng.below(6) as usize;
            let floors_near = last_heavy
                .iter()
                .any(|&(a, b)| (a - x).abs() <= 1 && (b - z).abs() <= 1);
            let kind = if x.abs() <= 1 && z.abs() <= 1 {
                HEAVY[WORST_NINE[(z + 1) as usize][(x + 1) as usize]]
            } else if pick < 70 {
                LIGHT[which % 3]
            } else if pick < 95 {
                MIDDLING[which % 2]
            } else if which.is_multiple_of(3) && !floors_near && x.abs().max(z.abs()) > 2 {
                last_heavy.push((x, z));
                HEAVY[0]
            } else {
                HEAVY[1 + which % 2]
            };
            kinds.push(kind);
        }
        Self::build(&grid, tris_per_page, |_, at| (kinds[at as usize], at))
    }

    fn build(grid: &Grid, tris_per_page: u32, pick: impl Fn(u8, u32) -> (Kind, u32)) -> Self {
        let mut zones: Vec<Zone> = Vec::new();
        let mut places = Vec::new();
        for (at, (x, z, k)) in grid.cells().enumerate() {
            let (kind, content) = pick(k, at as u32);
            while zones.len() <= content as usize {
                let c = zones.len() as u32;
                let kind = if c == content {
                    kind
                } else {
                    grid.cells()
                        .nth(c as usize)
                        .map_or(kind, |(_, _, k)| pick(k, c).0)
                };
                zones.push(Zone::new(kind, mix(u64::from(c) + 1), 0.15, tris_per_page));
            }
            if zones[content as usize].kind.label != kind.label {
                zones[content as usize] =
                    Zone::new(kind, mix(u64::from(content) + 1), 0.15, tris_per_page);
            }
            places.push(Placement {
                origin: WorldPos::new(x, z, [0.0; 3]),
                content,
            });
        }
        Self {
            places,
            zones,
            real: Vec::new(),
        }
    }

    /// Cooked files, shuffled over the grid. Every cell counts as a different file, unless
    /// `shared`.
    pub fn from_files(half: i32, seed: u64, files: Vec<RealZone>, shared: bool) -> Self {
        let mut rng = Rng(seed);
        let (mut places, mut zones) = (Vec::new(), Vec::new());
        let zone = |r: u32| Self::cooked(&files, r);
        if shared {
            zones.extend((0..files.len() as u32).map(zone));
        }
        for z in -half..=half {
            for x in -half..=half {
                let r = rng.below(files.len() as u32);
                let content = if shared { r } else { zones.len() as u32 };
                if !shared {
                    zones.push(zone(r));
                }
                places.push(Placement {
                    origin: WorldPos::new(x, z, [0.0; 3]),
                    content,
                });
            }
        }
        Self {
            places,
            zones,
            real: files,
        }
    }

    /// Shared cooked files, laid out as a world file says: which file stands in each cell of
    /// a square grid, row by row.
    pub fn from_layout(files: Vec<RealZone>, cells: &[u32]) -> Self {
        let side = cells.len().isqrt() as i32;
        assert_eq!(
            (side * side) as usize,
            cells.len(),
            "the grid is not square"
        );
        let place = |(i, &content): (usize, &u32)| {
            let (x, z) = (i as i32 % side - side / 2, i as i32 / side - side / 2);
            Placement {
                origin: WorldPos::new(x, z, [0.0; 3]),
                content,
            }
        };
        let places = cells.iter().enumerate().map(place).collect();
        let zones = (0..files.len() as u32)
            .map(|r| Self::cooked(&files, r))
            .collect();
        Self {
            places,
            zones,
            real: files,
        }
    }

    fn cooked(files: &[RealZone], r: u32) -> Zone {
        let b = files[r as usize].info.bounds;
        let half = b[3].max(b[5]).max(-b[0]).max(-b[2]);
        let base = files[r as usize].ground;
        let kind = Kind {
            label: "real",
            half,
            base,
            tall: b[4] - base,
            ..PLAIN
        };
        Zone {
            real: Some(r),
            ..Zone::exact(kind, u64::from(r), [1; TIERS], 1, 650)
        }
    }

    /// Puts a cooked file wherever the made-up zones of one kind stood. Returns how many.
    pub fn swap_in(&mut self, label: &str, file: RealZone) -> usize {
        self.real.push(file);
        let r = self.real.len() as u32 - 1;
        let mut n = 0;
        for z in self.zones.iter_mut().filter(|z| z.kind.label == label) {
            *z = Self::cooked(&self.real, r);
            n += 1;
        }
        n
    }

    pub fn record<'a>(&'a self, content: u32, group: u32, out: &'a mut Lists) -> Record<'a> {
        let z = &self.zones[content as usize];
        match z.real {
            Some(r) => self.real[r as usize].record(group),
            None => z.record(group, out),
        }
    }

    /// The coarser groups of one, into `out`.
    pub fn ups(&self, content: u32, group: u32, out: &mut Vec<ChildRef>) {
        out.clear();
        let z = &self.zones[content as usize];
        if let Some(r) = z.real {
            out.extend(self.real[r as usize].ups(group));
            return;
        }
        let (t, i) = z.place_of(group);
        if t + 1 < TIERS {
            out.extend(z.overlapping(t, i, t + 1).map(|k| z.describe(t + 1, k)));
        }
    }

    pub fn pages(&self, z: &Zone) -> u32 {
        z.real
            .map_or_else(|| z.pages(), |r| self.real[r as usize].pages)
    }

    /// Metres from a camera to the nearest ground, floor or island.
    pub fn surface(&self, p: &WorldPos) -> f32 {
        let mut near = p.m[1].abs().max(2.0);
        let side = (self.places.len() as f64).sqrt() as i32;
        let half = side / 2;
        for (dx, dz) in (-1..=1).flat_map(|z| (-1..=1).map(move |x| (x, z))) {
            let (x, z) = (p.cell[0] + dx, p.cell[1] + dz);
            if x.abs() > half || z.abs() > half {
                continue;
            }
            let place = &self.places[((z + half) * side + x + half) as usize];
            let k = &self.zones[place.content as usize].kind;
            let at = p.rel(&place.origin);
            for l in 0..k.layers {
                let y = k.base + l as f32 * k.gap;
                let b = [-k.half, y - 4.0, -k.half, k.half, y + k.tall * 0.1, k.half];
                near = near.min(crate::pos::box_dist(at, &b).max(2.0));
            }
        }
        near
    }
}
