//! A made-up piece of world for the first tests: twelve zones of hills, trees, rocks and
//! towers. It is written in real geometry pages, so the renderer draws it exactly as it
//! will draw a shard file.

use bytemuck::Zeroable;
use format::point::{encode_channel, encode_glow, encode_normal};
use format::{Cluster, PAGE_SIZE, PageHeader, Point, page_kind};
use glam::{DVec2, Mat3, Vec3};
use gpu::rows::{CELL_METRES, InstanceRow, MaterialRow, NONE, PlacedRow, ZoneRow, number_clusters, whole_page};

use crate::shadergen::Rng;

/// Zones across (east) and along (south).
pub const ACROSS: usize = 4;
pub const ALONG: usize = 3;
pub const ZONES: usize = ACROSS * ALONG;
pub const FUNCTIONS: usize = 8;
const TEXTURES: usize = 8;

/// Every shape here is one bent sheet of 8 x 6 squares: 63 points and 96 triangles.
const U: usize = 8;
const V: usize = 6;
const GROUND_U: usize = 32;
const GROUND_V: usize = 42;

/// Where the scene goes: the graphics memory, or a list in a test.
pub trait Sink {
    fn page(&mut self, slot: u32, bytes: &[u8]);
    fn tile(&mut self, slot: u32, bytes: &[u8]);
    fn placed(&mut self, first: u32, rows: &[PlacedRow]);
    fn instances(&mut self, first: u32, rows: &[InstanceRow]);
    /// `sky_ground[3]` is the strength of the glow.
    fn spaces(&mut self, rows: &[ZoneRow]);
    fn materials(&mut self, rows: &[MaterialRow]);
    fn tex_table(&mut self, words: &[u32]);
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Summary {
    pub pages: u32,
    pub tiles: u32,
    pub placed: u32,
    /// Any cluster, for the hidden first draws of new shaders.
    pub warm: PlacedRow,
    /// Triangles each draw list could show.
    pub list_triangles: Vec<u32>,
}

impl Summary {
    pub fn triangles(&self) -> u32 {
        self.list_triangles.iter().sum()
    }
}

fn hash(x: i64, y: i64) -> f64 {
    let mut h = (x as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ (y as u64).rotate_left(32);
    h = (h ^ (h >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    h = (h ^ (h >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    ((h ^ (h >> 31)) >> 11) as f64 / (1u64 << 53) as f64
}

fn noise(p: DVec2) -> f64 {
    let c = p.floor();
    let f = p - c;
    let u = f * f * (3.0 - 2.0 * f);
    let (x, y) = (c.x as i64, c.y as i64);
    let row = |y| hash(x, y) + (hash(x + 1, y) - hash(x, y)) * u.x;
    row(y) + (row(y + 1) - row(y)) * u.y
}

/// Height of the ground, from metres east and south of the middle of cell (0, 0).
pub fn ground(east: f64, south: f64) -> f32 {
    let p = DVec2::new(east, south);
    let hills = noise(p / 260.0) * 62.0 + noise(p / 90.0 + 7.0) * 17.0;
    let bumps = noise(p / 23.0 + 31.0) * 3.2 + noise(p / 7.0 + 3.0) * 0.5;
    (hills + bumps - 38.0) as f32
}

/// Metres from a point to the nearest surface, near enough for the speed limit: the
/// height over the ground. Props are ignored.
pub fn height_above(cell: [i32; 2], pos: Vec3) -> f32 {
    let metres = CELL_METRES as f64;
    let east = cell[0] as f64 * metres + pos.x as f64;
    let south = cell[1] as f64 * metres + pos.z as f64;
    (pos.y - ground(east, south)).abs()
}

struct Vertex {
    pos: Vec3,
    nrm: Vec3,
    color: Vec3,
    glow: f32,
    uv: [f32; 2],
    sky: f32,
}

/// Fills pages one after another.
struct Pages<'a, S: Sink> {
    sink: &'a mut S,
    slot: u32,
    clusters: Vec<Cluster>,
    points: Vec<Point>,
    triangles: Vec<[u8; 4]>,
    /// Points per metre is 2^this, for the mesh being written.
    grid_log2: i8,
    origin: Vec3,
}

const UV_LOG2: i8 = 10;
const CLUSTERS_AT: usize = size_of::<PageHeader>();

impl<S: Sink> Pages<'_, S> {
    fn bytes(clusters: usize, points: usize, triangles: usize) -> usize {
        CLUSTERS_AT + clusters * 64 + points * 20 + triangles * 4
    }

    /// Adds one bent sheet. Returns the word where its cluster record will be.
    fn sheet(&mut self, shape: impl Fn(f32, f32) -> Vertex) -> u32 {
        let points = (U + 1) * (V + 1);
        let full = Self::bytes(
            self.clusters.len() + 1,
            self.points.len() + points,
            self.triangles.len() + U * V * 2,
        );
        if full > PAGE_SIZE {
            self.flush();
        }
        let vertices: Vec<Vertex> = (0..points)
            .map(|i| {
                shape(
                    (i % (U + 1)) as f32 / U as f32,
                    (i / (U + 1)) as f32 / V as f32,
                )
            })
            .collect();
        let first_point = self.points.len() as u16;
        let first_triangle = self.triangles.len() as u16;

        let steps = (self.grid_log2 as f32).exp2();
        let least_uv = vertices
            .iter()
            .fold([f32::MAX; 2], |m, v| [m[0].min(v.uv[0]), m[1].min(v.uv[1])]);
        for v in &vertices {
            let at = ((v.pos - self.origin) * steps)
                .round()
                .as_uvec3()
                .to_array();
            let mut p = Point::new(at, 0);
            let c = v.color.to_array().map(encode_channel);
            p.set_color([c[0], c[1], c[2], encode_glow(v.glow)]);
            p.set_normal(encode_normal(v.nrm.to_array()));
            p.set_light([255, (v.sky.clamp(0.0, 1.0) * 255.0) as u8]);
            let uv = [0, 1].map(|i| (v.uv[i] - least_uv[i]) * (UV_LOG2 as f32).exp2());
            p.set_uv(uv.map(|x| x.round() as u16));
            self.points.push(p);
        }

        let mut faces = Vec::new();
        for j in 0..V {
            for i in 0..U {
                let a = j * (U + 1) + i;
                let (b, c, d) = (a + 1, a + U + 2, a + U + 1);
                for mut t in [[a, b, c], [a, c, d]] {
                    let [p, q, r] = t.map(|k| vertices[k].pos);
                    let face = (q - p).cross(r - p);
                    let out: Vec3 = t.iter().map(|&k| vertices[k].nrm).sum();
                    if face.dot(out) < 0.0 {
                        t.swap(1, 2); // front faces are counter-clockwise
                    }
                    let n = (face * face.dot(out).signum()).normalize_or_zero();
                    if n != Vec3::ZERO {
                        faces.push(n);
                    }
                    self.triangles.push([t[0] as u8, t[1] as u8, t[2] as u8, 0]);
                }
            }
        }

        let low = vertices.iter().fold(Vec3::MAX, |m, v| m.min(v.pos));
        let high = vertices.iter().fold(Vec3::MIN, |m, v| m.max(v.pos));
        let center = (low + high) * 0.5;
        let radius = vertices
            .iter()
            .map(|v| v.pos.distance(center))
            .fold(0.0, f32::max);
        let index = self.clusters.len() as u32;
        self.clusters.push(Cluster {
            center: center.to_array(),
            radius: radius + 1.0 / steps,
            origin: self.origin.to_array(),
            grid_log2: self.grid_log2,
            uv_log2: [UV_LOG2; 2],
            uv_offset: least_uv,
            cone: cone(&faces),
            first_point,
            first_triangle,
            point_count: points as u8,
            triangle_count: (U * V * 2) as u8,
            source: NONE,
            ..Zeroable::zeroed()
        });
        PlacedRow::cluster_word(whole_page(self.slot), index)
    }

    fn flush(&mut self) {
        if self.clusters.is_empty() {
            return;
        }
        let points_at = CLUSTERS_AT + self.clusters.len() * 64;
        let triangles_at = points_at + self.points.len() * 20;
        let header = PageHeader {
            kind: page_kind::GEOMETRY,
            version: 1,
            page: self.slot,
            group_count: 1,
            cluster_count: self.clusters.len() as u16,
            cluster_offset: CLUSTERS_AT as u16,
            point_offset: points_at as u16,
            triangle_offset: triangles_at as u16,
            point_count: self.points.len() as u16,
            triangle_count: self.triangles.len() as u16,
            mover: -1,
            ..Zeroable::zeroed()
        };
        let mut page = [0u8; PAGE_SIZE];
        page[..CLUSTERS_AT].copy_from_slice(bytemuck::bytes_of(&header));
        let mut put = |at: usize, bytes: &[u8]| page[at..at + bytes.len()].copy_from_slice(bytes);
        put(CLUSTERS_AT, bytemuck::cast_slice(&self.clusters));
        put(points_at, bytemuck::cast_slice(&self.points));
        put(triangles_at, bytemuck::cast_slice(&self.triangles));
        number_clusters(bytemuck::cast_slice_mut(&mut page));
        self.sink.page(self.slot, &page);
        self.slot += 1;
        self.clusters.clear();
        self.points.clear();
        self.triangles.clear();
    }
}

/// The cone of directions a cluster faces, as docs/format.md section 3 defines it.
fn cone(faces: &[Vec3]) -> [i8; 4] {
    let axis = faces.iter().sum::<Vec3>().normalize_or_zero();
    let stored = (axis * 127.0).round();
    let axis = stored.normalize_or_zero();
    let spread = faces.iter().map(|n| n.dot(axis)).fold(1.0, f32::min);
    if spread <= 0.1 {
        return [0, 0, 0, 127];
    }
    let cut = ((1.0 - spread * spread).sqrt() * 127.0).ceil() as i32 + 2;
    [
        stored.x as i8,
        stored.y as i8,
        stored.z as i8,
        cut.min(127) as i8,
    ]
}

/// Where a prop's clusters are, and which of its zone's 32 shaders each one uses.
struct Prop {
    clusters: Vec<(u32, usize)>,
}

fn props<S: Sink>(pages: &mut Pages<S>) -> [Prop; 4] {
    pages.grid_log2 = 10;
    pages.origin = Vec3::splat(-64.0);
    let ball = |at: Vec3, size: Vec3, lumps: f64, color: Vec3| {
        move |u: f32, v: f32| {
            let (a, b) = (u * std::f32::consts::TAU, (v - 0.5) * std::f32::consts::PI);
            let n = Vec3::new(a.cos() * b.cos(), b.sin(), a.sin() * b.cos());
            // The seam must meet, so the lumps come from the direction, not from u.
            let wobble = noise(DVec2::new(
                n.x as f64 * 2.1 + 9.0,
                (n.z + n.y * 1.7) as f64 * 2.1,
            ));
            let r = 1.0 + lumps as f32 * (wobble as f32 - 0.5);
            Vertex {
                pos: at + n * size * r,
                nrm: (n / size).normalize(),
                color: color * (0.65 + 0.35 * n.y),
                glow: 0.0,
                uv: [u * 4.0, v * 2.0],
                sky: 0.6 + 0.4 * n.y,
            }
        }
    };
    let tube = |radius: [f32; 2], height: [f32; 2], corners: f32, color: Vec3, glow: f32| {
        move |u: f32, v: f32| {
            let a = u * std::f32::consts::TAU;
            // From a circle (0) towards a square (1).
            let square = 1.0 / a.cos().abs().max(a.sin().abs());
            let r = (radius[0] + (radius[1] - radius[0]) * v) * (1.0 + (square - 1.0) * corners);
            let lit = glow * ((v * 6.0) as u32 % 2) as f32;
            Vertex {
                pos: Vec3::new(
                    a.cos() * r,
                    height[0] + (height[1] - height[0]) * v,
                    a.sin() * r,
                ),
                nrm: Vec3::new(a.cos(), 0.05, a.sin()).normalize(),
                color,
                glow: lit,
                uv: [u * 6.0, v * 8.0],
                sky: 0.7,
            }
        }
    };
    let leaf = Vec3::new(0.16, 0.30, 0.07);
    let mut tree = vec![(
        pages.sheet(tube(
            [0.42, 0.16],
            [-1.0, 7.0],
            0.0,
            Vec3::new(0.17, 0.10, 0.05),
            0.0,
        )),
        8,
    )];
    for (i, (at, size)) in [
        (Vec3::new(0.0, 8.6, 0.0), Vec3::new(2.5, 2.1, 2.5)),
        (Vec3::new(1.5, 6.4, 0.6), Vec3::new(2.0, 1.5, 1.9)),
        (Vec3::new(-1.3, 6.0, 1.0), Vec3::new(1.9, 1.4, 2.0)),
        (Vec3::new(0.1, 5.7, -1.5), Vec3::new(2.1, 1.4, 1.8)),
    ]
    .into_iter()
    .enumerate()
    {
        let color = leaf * (1.0 + i as f32 * 0.12);
        tree.push((pages.sheet(ball(at, size, 0.55, color)), 9 + i));
    }
    let gray = Vec3::new(0.30, 0.27, 0.24);
    let rock = pages.sheet(ball(Vec3::ZERO, Vec3::new(1.5, 1.0, 1.2), 0.7, gray));
    let slab = pages.sheet(ball(Vec3::ZERO, Vec3::new(2.6, 0.7, 1.4), 0.5, gray * 1.2));
    let wall = Vec3::new(0.45, 0.38, 0.30);
    let tower = vec![
        (
            pages.sheet(tube([5.0, 4.2], [-3.0, 14.0], 1.0, wall, 0.0)),
            19,
        ),
        (
            pages.sheet(tube([3.4, 3.0], [14.0, 30.0], 0.8, wall * 1.2, 8.0)),
            20,
        ),
        (
            pages.sheet(tube(
                [4.0, 0.05],
                [30.0, 37.0],
                0.5,
                Vec3::new(0.4, 0.09, 0.05),
                0.0,
            )),
            21,
        ),
    ];
    pages.flush();
    [
        Prop { clusters: tree },
        Prop {
            clusters: vec![(rock, 14)],
        },
        Prop {
            clusters: vec![(slab, 15)],
        },
        Prop { clusters: tower },
    ]
}

/// Which cell zone `i` is in. The block sits round cell (0, 0).
pub fn cell_of(i: usize) -> [i32; 2] {
    [(i % ACROSS) as i32 - 2, (i / ACROSS) as i32 - 1]
}

/// The first and last cell of the block.
pub const CELLS: ([i32; 2], [i32; 2]) = ([-2, -1], [1, 1]);

/// The middle of the whole block, in metres from cell (0, 0).
pub const MIDDLE: [f32; 2] = [-0.5 * CELL_METRES, 0.0];

/// Builds everything and hands it to `sink`.
///
/// - `lists`: draw lists, shared evenly by the zones. Each list is one pipeline.
/// - `moves[list][function]`: which shaders move points.
/// - `props_per_zone`: clusters of trees, rocks and towers in each zone.
pub fn build(
    sink: &mut impl Sink,
    lists: usize,
    moves: &dyn Fn(usize, usize) -> bool,
    props_per_zone: usize,
    seed: u32,
) -> Summary {
    let mut r = Rng::new(seed);
    textures(sink, &mut r);
    spaces(sink, &mut r);
    materials(sink, &mut r);

    let mut pages = Pages {
        sink,
        slot: 0,
        clusters: Vec::new(),
        points: Vec::new(),
        triangles: Vec::new(),
        grid_log2: 0,
        origin: Vec3::ZERO,
    };
    let props = props(&mut pages);
    let warm = PlacedRow {
        cluster: props[1].clusters[0].0,
        material: PlacedRow::material(0),
        ..Default::default()
    };
    let mut placed: Vec<PlacedRow> = Vec::new();
    let mut instances = Vec::new();
    let mut list_triangles = vec![0; lists];

    let mut place = |zone: usize, instance: usize, cluster: u32, shader: usize| {
        // Each zone has 32 shaders over its share of the lists.
        let share = (lists / ZONES).max(1);
        let list = (zone * share + shader / FUNCTIONS % share) % lists;
        let function = shader % FUNCTIONS;
        list_triangles[list] += (U * V * 2) as u32;
        placed.push(PlacedRow {
            cluster,
            instance: instance as u32,
            material: PlacedRow::material((zone * 32 + shader % 32) as u32),
            bits: PlacedRow::bits(function as u32, moves(list, function), list as u32, 0),
        });
    };

    for zone in 0..ZONES {
        let cell = cell_of(zone);
        let row = |transform: [f32; 12], tint: [f32; 4], seed: f32| InstanceRow {
            transform,
            tint,
            cell: InstanceRow::cell(cell),
            space: InstanceRow::space(zone as u32 + 1, [255; 2]),
            seed,
        };
        let half = CELL_METRES / 2.0;
        let middle = [0, 1].map(|i| cell[i] as f64 * CELL_METRES as f64);
        let height = |x: f32, z: f32| ground(middle[0] + x as f64, middle[1] + z as f64);

        pages.grid_log2 = 7;
        pages.origin = Vec3::new(-512.0, -512.0, -512.0);
        let own = instances.len();
        instances.push(row(
            [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0],
            [1.0; 4],
            0.5,
        ));
        let palette = palette(zone);
        for j in 0..GROUND_V {
            for i in 0..GROUND_U {
                let cluster = pages.sheet(|u, v| {
                    // The same numbers on both sides of a border, so there is no crack.
                    let x = (i as f32 + u) / GROUND_U as f32 * CELL_METRES - half;
                    let z = (j as f32 + v) / GROUND_V as f32 * CELL_METRES - half;
                    let y = height(x, z);
                    let (dx, dz) = (height(x + 1.0, z) - y, height(x, z + 1.0) - y);
                    let nrm = Vec3::new(-dx, 1.0, -dz).normalize();
                    let steep = ((0.93 - nrm.y) * 8.0).clamp(0.0, 1.0);
                    let patch = noise(DVec2::new(x as f64, z as f64) / 14.0) as f32;
                    Vertex {
                        pos: Vec3::new(x, y, z),
                        nrm,
                        color: palette[0].lerp(palette[1], patch).lerp(palette[2], steep),
                        glow: 0.0,
                        uv: [(x + half) / 6.0, (z + half) / 6.0],
                        sky: 0.75 + (y / 160.0).clamp(-0.25, 0.25),
                    }
                });
                let region = noise(DVec2::new(i as f64 + zone as f64 * 40.0, j as f64) / 6.0);
                // Only shaders that keep their points still: a border between one that
                // moves and one that doesn't would tear the ground.
                let pick = ((region * 1.4 - 0.2).clamp(0.0, 0.999) * 20.0) as usize;
                place(zone, own, cluster, pick / 5 * FUNCTIONS + 3 + pick % 5);
            }
        }

        let mut left = props_per_zone;
        while left > 0 {
            let kind = match r.unit() {
                x if x < 0.52 => 0,
                x if x < 0.75 => 1,
                x if x < 0.95 => 2,
                _ => 3,
            };
            let (x, z) = (r.range(-half, half), r.range(-half, half));
            let size = if kind == 3 {
                r.range(0.6, 1.3)
            } else {
                r.range(0.6, 1.9)
            };
            let m = Mat3::from_rotation_y(r.range(0.0, std::f32::consts::TAU)) * size;
            let shade = r.range(0.7, 1.25);
            let tint = [
                shade,
                shade * r.range(0.85, 1.1),
                shade * r.range(0.8, 1.1),
                1.0,
            ];
            let own = instances.len();
            let [a, b, c] = m.transpose().to_cols_array_2d();
            instances.push(row(
                [
                    a[0],
                    a[1],
                    a[2],
                    x,
                    b[0],
                    b[1],
                    b[2],
                    height(x, z),
                    c[0],
                    c[1],
                    c[2],
                    z,
                ],
                tint,
                r.unit() as f32,
            ));
            for &(cluster, shader) in props[kind].clusters.iter().take(left) {
                place(zone, own, cluster, shader);
                left -= 1;
            }
        }
    }
    pages.flush();
    let slots = pages.slot;
    sink.placed(0, &placed);
    sink.instances(0, &instances);
    Summary {
        pages: slots,
        tiles: (TEXTURES * 6) as u32,
        placed: placed.len() as u32,
        warm,
        list_triangles,
    }
}

fn hue(h: f32) -> Vec3 {
    let part = |o: f32| (((h + o).fract() * 6.0 - 3.0).abs() - 1.0).clamp(0.0, 1.0);
    Vec3::new(part(0.0), part(2.0 / 3.0), part(1.0 / 3.0))
}

/// Two ground colours and a rock colour, different in each zone.
fn palette(zone: usize) -> [Vec3; 3] {
    let h = zone as f32 * 0.29 + 0.2;
    let soft = |c: Vec3, amount: f32| Vec3::splat(0.22).lerp(c, amount);
    [
        soft(hue(h), 0.35) * 0.9,
        soft(hue(h + 0.08), 0.3) * 0.6,
        soft(hue(h + 0.5), 0.1) * 1.1,
    ]
}

fn spaces(sink: &mut impl Sink, r: &mut Rng) {
    let w = |v: Vec3, w: f32| v.extend(w).into();
    // Space 0 is the neutral one, which the camera's sky uses.
    let rows: Vec<ZoneRow> = (0..=ZONES)
        .map(|i| {
            let own = if i == 0 { 0.0 } else { 0.35 };
            let warm = hue(r.range(0.0, 0.17)).lerp(Vec3::ONE, 0.75);
            let turn = 0.8 + own * r.range(-1.0, 1.0);
            let sun =
                Vec3::new(turn.cos(), 0.75 + own * r.range(-0.8, 0.5), turn.sin()).normalize();
            let air = Vec3::new(0.55, 0.68, 0.85).lerp(hue(r.unit() as f32), own * 0.5);
            ZoneRow {
                sun_dir: w(sun, 120.0),
                sun_col: w(warm * 4.2, 1.0),
                // Haze in the valleys of every third zone.
                sky_zenith: w(
                    Vec3::new(0.10, 0.25, 0.62),
                    if i % 3 == 2 { 0.012 } else { 0.0 },
                ),
                sky_horizon: w(Vec3::new(0.55, 0.68, 0.85), 9.0),
                // Each zone has its own glow strength.
                sky_ground: w(
                    Vec3::new(0.20, 0.20, 0.22),
                    if i == 0 {
                        0.0
                    } else {
                        0.1 + 0.05 * (i % 4) as f32
                    },
                ),
                amb_up: w(air * 1.7, 0.0),
                amb_down: w(Vec3::new(0.45, 0.38, 0.32), 0.0),
                fog: w(air, 0.000_35),
                box_min: ZoneRow::NO_EDGE.map(|v| -v),
                box_max: ZoneRow::NO_EDGE,
                sun_fog: [0.0; 4],
                light: [0.0; 4],
                air: [0.0; 4],
            }
        })
        .collect();
    sink.spaces(&rows);
}

fn materials(sink: &mut impl Sink, r: &mut Rng) {
    let rows: Vec<MaterialRow> = (0..ZONES * 32)
        .map(|_| MaterialRow {
            params: [[0.0; 4]; 8].map(|row| row.map(|_: f32| r.range(0.0, 2.0))),
            textures: [0; 16].map(|_| r.below(TEXTURES) as u32),
        })
        .collect();
    sink.materials(&rows);
}

/// Eight textures of 240 x 240 with three mips: four whole tiles, then one tile each.
fn textures(sink: &mut impl Sink, r: &mut Rng) {
    const MIPS: u32 = 3;
    let mips_at = TEXTURES as u32 * 4;
    let entries_at = mips_at + TEXTURES as u32 * MIPS * 4;
    let (mut rows, mut mips, mut entries) = (Vec::new(), Vec::new(), Vec::new());
    let mut tile = vec![0u8; PAGE_SIZE];
    for t in 0..TEXTURES as u32 {
        rows.extend([mips_at + t * MIPS * 4, MIPS, 1 | 2, 240 | 240 << 16]);
        let tint = hue(r.unit() as f32).lerp(Vec3::ONE, 0.7);
        let offset = DVec2::new(t as f64 * 40.0, 0.0);
        for mip in 0..MIPS {
            let size = 240u32 >> mip;
            let across = size.div_ceil(120);
            mips.extend([
                entries_at + entries.len() as u32,
                across,
                4 | 4 << 16,
                size | size << 16,
            ]);
            for ty in 0..across {
                for tx in 0..across {
                    // One flat colour for each 4 x 4 block is all this needs.
                    for (b, block) in tile.as_chunks_mut::<16>().0.iter_mut().enumerate() {
                        let texel = |i: usize, t: u32| {
                            let inside = (i * 4) as i32 - 4 + (t * 120) as i32;
                            inside.rem_euclid(size as i32) as f64 / size as f64
                        };
                        let at = DVec2::new(texel(b % 32, tx), texel(b / 32, ty));
                        let n = noise(at * 12.0 + offset) * 0.6 + noise(at * 40.0 + offset) * 0.4;
                        *block = flat_block(tint * (0.45 + 0.55 * n as f32));
                    }
                    let slot = entries.len() as u32;
                    sink.tile(slot, &tile);
                    entries.push(slot);
                }
            }
        }
    }
    rows.extend(mips);
    rows.extend(entries);
    sink.tex_table(&rows);
}

/// An ASTC block of one colour (the standard calls it a void-extent block).
fn flat_block(c: Vec3) -> [u8; 16] {
    let mut b = [0xff; 16];
    (b[0], b[1]) = (0xfc, 0xfd);
    for (i, v) in [c.x, c.y, c.z].into_iter().enumerate() {
        let v = (v.clamp(0.0, 1.0) * 65535.0) as u16;
        b[8 + i * 2..10 + i * 2].copy_from_slice(&v.to_le_bytes());
    }
    b
}

#[cfg(test)]
mod tests {
    use super::*;
    use format::Page;

    #[derive(Default)]
    struct Kept {
        pages: Vec<Vec<u8>>,
        tiles: usize,
        placed: Vec<PlacedRow>,
        instances: Vec<InstanceRow>,
        materials: usize,
        table: Vec<u32>,
    }
    impl Sink for Kept {
        fn page(&mut self, slot: u32, bytes: &[u8]) {
            assert_eq!(slot as usize, self.pages.len());
            self.pages.push(bytes.to_vec());
        }
        fn tile(&mut self, slot: u32, bytes: &[u8]) {
            assert_eq!((slot as usize, bytes.len()), (self.tiles, 16_384));
            self.tiles += 1;
        }
        fn placed(&mut self, _: u32, rows: &[PlacedRow]) {
            self.placed.extend(rows);
        }
        fn instances(&mut self, _: u32, rows: &[InstanceRow]) {
            self.instances.extend(rows);
        }
        fn spaces(&mut self, rows: &[ZoneRow]) {
            assert_eq!(rows.len(), ZONES + 1);
        }
        fn materials(&mut self, rows: &[MaterialRow]) {
            self.materials = rows.len();
        }
        fn tex_table(&mut self, words: &[u32]) {
            self.table = words.to_vec();
        }
    }

    #[test]
    fn the_scene_is_made_of_good_pages() {
        let mut k = Kept::default();
        let s = build(&mut k, 48, &|_, f| f == 2, 300, 1);
        assert_eq!(s.pages as usize, k.pages.len());
        assert_eq!(s.tiles as usize, k.tiles);
        let clusters = (ZONES * (GROUND_U * GROUND_V + 300)) as u32;
        assert_eq!(s.placed, clusters);
        assert_eq!(s.triangles(), clusters * 96);
        assert!(
            s.list_triangles.iter().all(|&t| t > 0),
            "every pipeline draws something"
        );
        for page in &k.pages {
            let words: Vec<u32> = bytemuck::pod_collect_to_vec(page);
            let p = Page::parse(bytemuck::cast_slice(&words)).unwrap();
            for c in p.clusters {
                let first = c.first_triangle as usize;
                for t in &p.triangles[first..first + c.triangle_count as usize] {
                    assert!(t[..3].iter().all(|&v| v < c.point_count));
                }
            }
        }
        for p in &k.placed {
            let (page, inside) = (p.cluster as usize / 4096, p.cluster as usize % 4096);
            assert!(page < k.pages.len() && inside >= 16 && (inside - 16) % 16 == 0);
            assert!((p.instance as usize) < k.instances.len());
            assert!((p.material as usize & 0xffff) < k.materials);
        }
    }

    #[test]
    fn a_cone_never_hides_a_triangle_that_faces_the_eye() {
        let faces: Vec<Vec3> = (0..40)
            .map(|i| {
                Vec3::new((i as f32).sin() * 0.5, 1.0, (i as f32 * 1.3).cos() * 0.5).normalize()
            })
            .collect();
        let c = cone(&faces).map(|v| v as f32 / 127.0);
        let axis = Vec3::new(c[0], c[1], c[2]).normalize();
        assert!(c[3] < 1.0);
        for i in 0..500 {
            let a = i as f32;
            let view = Vec3::new((a * 0.7).sin(), (a * 1.1).cos(), (a * 1.9).sin()).normalize();
            let hidden = view.dot(axis) >= c[3];
            let faces_eye = faces.iter().any(|n| n.dot(view) < 0.0);
            assert!(!(hidden && faces_eye));
        }
        assert_eq!(cone(&[Vec3::Y, Vec3::NEG_Y, Vec3::X])[3], 127);
    }

    #[test]
    fn the_block_of_cells_is_as_stated() {
        assert_eq!((cell_of(0), cell_of(ZONES - 1)), CELLS);
    }

    #[test]
    fn flat_blocks_follow_the_astc_standard() {
        let b = flat_block(Vec3::new(1.0, 0.0, 0.0));
        assert_eq!(
            b,
            [
                0xfc, 0xfd, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 0, 255, 255
            ]
        );
    }
}
