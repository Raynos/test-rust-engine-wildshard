//! What the graphics card is asked to draw in one frame, counted as the page's own shaders
//! count it: `cut_pages.wgsl` (land), `cut_copies.wgsl` (copies of models), `grow.wgsl`
//! (plants) and `cull.wgsl` (what is seen). Change them together. The brain itself counts a
//! model once however many copies stand; this counts every copy.
//!
//! Left out: movers stand at the start of their path, and nothing is hidden behind a hill,
//! which the page doesn't do either.

use crate::brain::{Brain, FIXED, NO_SLOT, ON, Softness, USED};
use crate::pos::{V3, WorldPos, dot, len};
use crate::real::half_to_f32;
use format::field::{FieldRow, Fields, Sample, ShapeRow, TILE};
use format::{BAKED, NEVER, NONE, PAGE_SIZE, Page, Shard, cluster_flags as cf, group_flags, page_kind};

/// `PoolSizes::LAPTOP`: clusters looked at, clusters seen, and copies with plants.
pub const PLACED: f32 = 262_144.0;
pub const SEEN: f32 = 262_140.0;
pub const INSTANCES: f32 = 262_144.0;
/// `AFFORDABLE` in timers.rs.
pub const AFFORDABLE: f32 = 11_000_000.0;
/// Rows for the parts of models, shared by the zones that show any.
const PARTS: usize = 1_310_720;
/// `PLANT_ERROR` in draw.rs.
const PLANT_ERROR: f32 = 6.0;
/// A shader may move a point this far.
const MOVE: f32 = 2.0;

struct Cluster {
    centre: V3,
    radius: f32,
    /// Axis and cutoff, as the shader unpacks them. A cutoff of 1 never hides it.
    cone: [f32; 4],
    source: u32,
    triangles: u32,
    moves: bool,
}

/// One copy of a model. Its turn and its size as rows, with its place last.
struct Copy {
    model: u32,
    rows: [[f32; 4]; 3],
    big: f32,
    rank: f32,
    thin_from: f32,
    gone_at: f32,
}

#[derive(Default)]
struct Group {
    sphere: [f32; 4],
    error: f32,
    model: u32,
    tier: u8,
    batch: bool,
    clusters: Vec<Cluster>,
    copies: Vec<Copy>,
    /// Holds all copies at full size, and the distance at which the last is gone.
    ball: [f32; 4],
    gone_at: f32,
}

/// A step of a plant's shape: its clusters, by triangles, its error and its radius.
struct Shape {
    row: ShapeRow,
    triangles: Vec<u32>,
}

struct Meadow {
    row: FieldRow,
    map: Vec<Sample>,
    shapes: Vec<Shape>,
}

/// One file, as far as counting needs it.
pub struct PageFile {
    groups: Vec<Group>,
    /// Ball and groups of each model.
    models: Vec<([f32; 4], Vec<u32>)>,
    record: Vec<Cluster>,
    meadows: Vec<Meadow>,
    /// Rows it needs for the parts of its models.
    pub parts: usize,
    /// The group of each part, in the page's order: model by model, a row for each page.
    part_groups: Vec<u32>,
    /// The first part of each group and of each model.
    first_part: Vec<u32>,
    model_part: Vec<u32>,
}

/// Where the camera is and what it sees.
#[derive(Clone, Copy, Debug)]
pub struct Eye {
    pub at: WorldPos,
    pub yaw: f32,
    pub pitch: f32,
    /// Width over height of the picture.
    pub aspect: f32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Drawn {
    /// Clusters on the list for `cull`: those of the land, of copies and of plants.
    pub land: u32,
    pub of_copies: u32,
    pub of_plants: u32,
    /// Clusters in view.
    pub seen: u32,
    /// Copies of models, and plants.
    pub copies: u32,
    pub plants: u32,
    pub triangles: u32,
    /// Those of plants.
    pub plant_triangles: u32,
    /// Zones that show models, and those that found no room for them.
    pub rooms: u32,
    pub short: u32,
}

impl Drawn {
    pub fn looked_at(&self) -> u32 {
        self.land + self.of_copies + self.of_plants
    }
    /// How much of the fullest list it asks for. Over 1 is too much.
    pub fn full(&self) -> (f32, &'static str) {
        let lists = [
            (self.looked_at() as f32 / PLACED, "clusters"),
            (self.seen as f32 / SEEN, "clusters seen"),
            ((self.copies + self.plants) as f32 / INSTANCES, "copies"),
            (self.triangles as f32 / AFFORDABLE, "triangles"),
        ];
        lists.into_iter().max_by(|a, b| a.0.total_cmp(&b.0)).expect("four lists")
    }
}

type Rows = [[f32; 4]; 3];
const STILL: Rows = [[1.0, 0.0, 0.0, 0.0], [0.0, 1.0, 0.0, 0.0], [0.0, 0.0, 1.0, 0.0]];

fn carry(r: &Rows, p: V3) -> V3 {
    std::array::from_fn(|k| r[k][0] * p[0] + r[k][1] * p[1] + r[k][2] * p[2] + r[k][3])
}

/// `a` after `b`.
fn chain(a: &Rows, b: &Rows) -> Rows {
    std::array::from_fn(|k| {
        std::array::from_fn(|c| (0..3).map(|i| a[k][i] * b[i][c]).sum::<f32>() + if c == 3 { a[k][3] } else { 0.0 })
    })
}

fn turned(q: [f32; 4], size: V3, pos: V3) -> Rows {
    let [x, y, z, w] = q;
    let columns = [
        [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y + w * z), 2.0 * (x * z - w * y)],
        [2.0 * (x * y - w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z + w * x)],
        [2.0 * (x * z + w * y), 2.0 * (y * z - w * x), 1.0 - 2.0 * (x * x + y * y)],
    ];
    std::array::from_fn(|k| [columns[0][k] * size[0], columns[1][k] * size[1], columns[2][k] * size[2], pos[k]])
}

fn cross(a: V3, b: V3) -> V3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

impl PageFile {
    pub fn read(file: &[u8]) -> Result<Self, String> {
        let bad = |e: format::Error| format!("{e:?}");
        let mut words = vec![0u32; file.len().div_ceil(4)];
        bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(file);
        let shard = Shard::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..file.len()]).map_err(bad)?;
        let t = &shard.tables;
        let moves: Vec<bool> = shard
            .materials
            .iter()
            .map(|m| shard.shader_functions.get(m.shader as usize).is_some_and(|f| f.flags & 1 != 0))
            .collect();
        let mut groups: Vec<Group> = t
            .groups
            .iter()
            .map(|g| Group {
                sphere: g.sphere,
                error: g.error,
                model: u32::from(g.model),
                tier: g.tier,
                batch: g.flags & group_flags::BATCH != 0,
                ..Group::default()
            })
            .collect();
        let mut models: Vec<_> = t.models.iter().map(|m| (m.sphere, Vec::new())).collect();
        for (i, g) in groups.iter().enumerate().filter(|(_, g)| g.model > 0) {
            models[g.model as usize].1.push(i as u32);
        }
        let (mut part_groups, mut first_part, mut model_part) = (Vec::new(), vec![NONE; groups.len()], Vec::new());
        for m in 0..models.len() {
            model_part.push(part_groups.len() as u32);
            for (i, g) in t.groups.iter().enumerate().filter(|(_, g)| m > 0 && usize::from(g.model) == m) {
                first_part[i] = part_groups.len() as u32;
                part_groups.extend((0..g.page_count).map(|_| i as u32));
            }
        }
        let parts = part_groups.len();

        // Movers stand where their path starts.
        let mut stands: Vec<Rows> = Vec::new();
        for m in shard.movers {
            let own = match shard.clip_keys.get(m.first_key as usize).filter(|_| m.key_count > 0) {
                Some(k) => turned(k.rot, [1.0; 3], k.pos),
                None => STILL,
            };
            let on = usize::try_from(m.parent).ok().and_then(|p| stands.get(p)).copied().unwrap_or(STILL);
            stands.push(chain(&on, &own));
        }

        let raw = shard.decode_all_pages().map_err(bad)?;
        let mut words = vec![0u32; raw.len() / 4];
        bytemuck::cast_slice_mut::<u32, u8>(&mut words).copy_from_slice(&raw);
        for (page, e) in bytemuck::cast_slice::<u32, u8>(&words).as_chunks::<PAGE_SIZE>().0.iter().zip(t.pages.iter()) {
            if e.kind == page_kind::GEOMETRY {
                for c in Page::parse(page).map_err(bad)?.clusters {
                    let cone = c.cone.map(|v| (f32::from(v) / 127.0).max(-1.0));
                    let open = c.flags & cf::DOUBLE_SIDED != 0;
                    groups[c.group as usize].clusters.push(Cluster {
                        centre: c.center,
                        radius: c.radius,
                        cone: if open { [0.0, 0.0, 0.0, 1.0] } else { cone },
                        source: c.source,
                        triangles: u32::from(c.triangle_count),
                        moves: c.material != BAKED && moves[usize::from(c.material)],
                    });
                }
            } else if e.kind == page_kind::INSTANCES {
                let on = usize::try_from(Page::header(page).map_err(bad)?.mover).ok().and_then(|m| stands.get(m)).copied();
                let (runs, placed) = Page::parse_instances(page).map_err(bad)?;
                for r in runs {
                    for i in &placed[usize::from(r.first)..][..usize::from(r.count)] {
                        let [x, y, z] = i.rot.map(|v| f32::from(v) / 32_767.0);
                        let w = (1.0 - x * x - y * y - z * z).max(0.0).sqrt();
                        let size = i.scale.map(half_to_f32);
                        groups[e.first_group as usize].copies.push(Copy {
                            model: u32::from(r.model),
                            rows: chain(&on.unwrap_or(STILL), &turned([x, y, z, w], size, i.pos)),
                            big: size.into_iter().fold(0.0, f32::max),
                            rank: f32::from(i.rank) / 65_535.0,
                            thin_from: r.thin_from,
                            gone_at: r.gone_at,
                        });
                    }
                }
            }
        }

        for g in groups.iter_mut().filter(|g| !g.copies.is_empty()) {
            let balls: Vec<(V3, f32)> = g
                .copies
                .iter()
                .map(|c| {
                    let b = models[c.model as usize].0;
                    (carry(&c.rows, [b[0], b[1], b[2]]), b[3] * c.big)
                })
                .collect();
            let middle: V3 = std::array::from_fn(|k| {
                let ends = balls.iter().fold((f32::MAX, f32::MIN), |a, b| (a.0.min(b.0[k]), a.1.max(b.0[k])));
                0.5 * (ends.0 + ends.1)
            });
            let away = |p: V3| len(std::array::from_fn(|k| p[k] - middle[k]));
            // Their places too, which thinning goes by.
            let own = |c: &Copy| away(std::array::from_fn(|k| c.rows[k][3]));
            let r = balls.iter().map(|b| away(b.0) + b.1).chain(g.copies.iter().map(own)).fold(0.0, f32::max);
            g.ball = [middle[0], middle[1], middle[2], r];
            g.gone_at = g.copies.iter().map(|c| if c.gone_at > 0.0 { c.gone_at } else { f32::MAX }).fold(0.0, f32::max);
        }

        let (materials, spaces) = (shard.materials.len() as u32, shard.spaces.len() as u32);
        let fields = Fields::parse(shard.fields, materials, spaces).map_err(bad)?;
        let mut meadows = Vec::new();
        if !fields.rows.is_empty() {
            let raw = fields.unpack_pages(materials, spaces).map_err(bad)?;
            let mut words = vec![0u32; raw.len() / 4];
            bytemuck::cast_slice_mut::<u32, u8>(&mut words).copy_from_slice(&raw);
            let pages = bytemuck::cast_slice::<u32, u8>(&words).as_chunks::<PAGE_SIZE>().0;
            for (i, &row) in fields.rows.iter().enumerate() {
                let own = &fields.shapes[row.first_shape as usize..][..(row.shapes * row.steps) as usize];
                let mut shapes = Vec::new();
                for &s in own {
                    let clusters = Page::parse(&pages[s.page as usize]).map_err(bad)?.clusters;
                    let own = &clusters[usize::from(s.first_cluster)..][..usize::from(s.clusters)];
                    shapes.push(Shape { row: s, triangles: own.iter().map(|c| u32::from(c.triangle_count)).collect() });
                }
                meadows.push(Meadow { row, map: fields.unpack_map(i).map_err(bad)?, shapes });
            }
        }
        Ok(Self { groups, models, record: far_clusters(shard.far), meadows, parts, part_groups, first_part, model_part })
    }
}

/// The always-loaded record, cut into clusters as `far_page` in crates/client/src/zone.rs does.
fn far_clusters(far: &format::world::FarRecord) -> Vec<Cluster> {
    let mut open: Vec<((u32, u32), Vec<u32>, u32)> = Vec::new();
    for &t in far.triangles() {
        let (points, space) = format::world::unpack_far_triangle(t);
        let key = (space, t >> 30);
        let fits = |o: &((u32, u32), Vec<u32>, u32)| {
            let new = points.iter().filter(|p| !o.1.contains(p)).count();
            o.0 == key && o.1.len() + new <= format::MAX_CLUSTER_POINTS && (o.2 as usize) < format::MAX_CLUSTER_TRIANGLES
        };
        let at = open.iter().position(fits).unwrap_or_else(|| {
            open.push((key, Vec::new(), 0));
            open.len() - 1
        });
        for p in points {
            if !open[at].1.contains(&p) {
                open[at].1.push(p);
            }
        }
        open[at].2 += 1;
    }
    let ball = |(_, used, triangles): ((u32, u32), Vec<u32>, u32)| {
        let at: Vec<V3> = used.iter().map(|&p| far.position(&far.points()[p as usize])).collect();
        let edge = |k: usize, f: fn(f32, f32) -> f32, from: f32| at.iter().map(|p| p[k]).fold(from, f);
        let centre: V3 = std::array::from_fn(|k| 0.5 * (edge(k, f32::min, f32::MAX) + edge(k, f32::max, f32::MIN)));
        let radius = at.iter().map(|p| len(std::array::from_fn(|k| p[k] - centre[k]))).fold(0.0, f32::max);
        Cluster { centre, radius, cone: [0.0, 0.0, 0.0, 1.0], source: NONE, triangles, moves: false }
    };
    open.into_iter().map(ball).collect()
}

/// The five planes of `View::row` in crates/gpu/src/rows.rs. All pass through the eye.
fn planes(eye: &Eye) -> [V3; 5] {
    let ((sy, cy), (sp, cp)) = (eye.yaw.sin_cos(), eye.pitch.sin_cos());
    // Turn about y, then about x. The camera looks along -z.
    let right = [cy, 0.0, -sy];
    let up = [sy * sp, cp, cy * sp];
    let ahead = [-sy * cp, sp, -cy * cp];
    let f = 1.0 / (30f32.to_radians()).tan();
    let side = |v: V3, by: f32| -> V3 {
        let p: V3 = std::array::from_fn(|k| ahead[k] + by * v[k]);
        let l = len(p);
        p.map(|x| x / l)
    };
    [side(right, f / eye.aspect), side(right, -f / eye.aspect), side(up, f), side(up, -f), ahead]
}

fn in_view(planes: &[V3; 5], from_eye: V3, radius: f32) -> bool {
    planes.iter().all(|p| dot(*p, from_eye) > -radius)
}

/// The weight a copy wants from a group: `ws_wanted`. More than 0 is enough to be drawn.
fn wanted(g: &Group, rows: &Rows, stands: V3, big: f32, reach: f32, soft: &Softness) -> bool {
    if g.error >= NEVER {
        return true;
    }
    let full = g.error * big * reach;
    let reach = full * soft.all * (-soft.far.min(0.5 * (full / soft.start).max(1.0).log2())).exp2();
    let c = carry(rows, [g.sphere[0], g.sphere[1], g.sphere[2]]);
    let far = (len(std::array::from_fn(|k| c[k] + stands[k])) - g.sphere[3] * big).max(0.0);
    reach > far
}

/// Is a cluster on the list seen? `cull`.
fn seen(c: &Cluster, rows: &Rows, stands: V3, planes: &[V3; 5]) -> bool {
    let p = carry(rows, c.centre);
    let at: V3 = std::array::from_fn(|k| p[k] + stands[k]);
    let column = |k: usize| [rows[0][k], rows[1][k], rows[2][k]];
    let grow = (0..3).map(|k| len(column(k))).fold(0.0, f32::max);
    let radius = c.radius * grow + if c.moves { MOVE } else { 0.0 };
    if !in_view(planes, at, radius) {
        return false;
    }
    if c.cone[3] < 1.0 && !c.moves {
        let axis = [c.cone[0], c.cone[1], c.cone[2]];
        let row = |k: usize| -> V3 { [rows[k][0], rows[k][1], rows[k][2]] };
        let a = [dot(cross(row(1), row(2)), axis), dot(cross(row(2), row(0)), axis), dot(cross(row(0), row(1)), axis)];
        let l = len(a).max(1e-12);
        if dot(at, a) / l >= c.cone[3] * len(at) + radius {
            return false;
        }
    }
    true
}

/// Something on the list for `cull`, all of it from one group.
#[derive(Clone, Copy, Debug)]
pub struct Item {
    pub file: u32,
    /// Step of the land, or [`Item::RECORD`] or [`Item::COPIES`].
    pub step: usize,
    /// Metres from the eye to the middle of its zone.
    pub away: f32,
    pub clusters: u32,
    /// Of those that are seen.
    pub triangles: u32,
}

impl Item {
    pub const RECORD: usize = 12;
    pub const COPIES: usize = 13;
}

/// Which groups are drawn now, in a form that is quick to ask. Kept between frames.
#[derive(Default)]
pub struct Counter {
    on: Vec<u64>,
    first: Vec<usize>,
    batches: Vec<(u32, u32, f32)>,
    room: Vec<bool>,
    /// Asks the wrong group whether a finer shape stands, as `cut_copies.wgsl` did until
    /// 22 December 2026: it added the model's first part twice. To compare with old reports.
    pub old_index: bool,
    /// How many of those questions went past the zone's own parts, and how many there were.
    pub strayed: [u32; 2],
}

impl Counter {
    /// Counts one frame. `detail` is how far copies keep their detail, of what they should
    /// (`Fit::detail`). `each` is told of everything on the list.
    pub fn count(&mut self, b: &Brain, files: &[PageFile], eye: &Eye, detail: f32, each: &mut dyn FnMut(Item)) -> Drawn {
        let mut d = Drawn::default();
        let planes = planes(eye);
        let reach = b.cfg.reach();
        let soft = b.softness();
        if self.first.len() != b.places.len() {
            let mut at = 0;
            self.first = b
                .places
                .iter()
                .map(|p| {
                    let from = at;
                    at += files[p.content as usize].groups.len();
                    from
                })
                .collect();
            self.on = vec![0; at.div_ceil(64)];
        }
        self.on.fill(0);
        self.batches.clear();
        self.room.clear();
        self.room.resize(b.places.len(), false);
        let shown = |n: &&crate::brain::Node| n.is(USED) && n.is(ON) && !n.is(FIXED);
        for n in b.nodes.iter().filter(shown) {
            let i = self.first[n.cell as usize] + n.group as usize;
            self.on[i / 64] |= 1 << (i % 64);
        }
        let on = |cell: u32, group: u32| {
            let i = self.first[cell as usize] + group as usize;
            self.on[i / 64] >> (i % 64) & 1 != 0
        };
        // From the eye to the zone's middle.
        let stand = |cell: u32| -> V3 { b.places[cell as usize].origin.rel(&eye.at) };
        // The land.
        for n in b.nodes.iter().filter(shown) {
            let file = b.places[n.cell as usize].content;
            let g = &files[file as usize].groups[n.group as usize];
            if g.model > 0 || g.batch {
                self.room[n.cell as usize] = true;
                if g.batch {
                    self.batches.push((n.cell, n.group, n.w));
                }
                continue;
            }
            let stands = stand(n.cell);
            let (mut own, before) = (0, d.triangles);
            for c in g.clusters.iter().filter(|c| c.source == NONE || !on(n.cell, c.source)) {
                let at = std::array::from_fn(|k| c.centre[k] + stands[k]);
                if in_view(&planes, at, c.radius + MOVE) {
                    own += 1;
                    if seen(c, &STILL, stands, &planes) {
                        d.seen += 1;
                        d.triangles += c.triangles;
                    }
                }
            }
            d.land += own;
            each(Item { file, step: usize::from(g.tier.min(11)), away: len(stands), clusters: own, triangles: d.triangles - before });
        }
        let first_entry = (b.supers + b.blocks) as usize;
        for (cell, p) in b.places.iter().enumerate().filter(|(c, _)| b.entries[first_entry + c].slot != NO_SLOT) {
            let stands = stand(cell as u32);
            let (mut own, before) = (0, d.triangles);
            for c in &files[p.content as usize].record {
                let at = std::array::from_fn(|k| c.centre[k] + stands[k]);
                if in_view(&planes, at, c.radius + MOVE) {
                    own += 1;
                    if seen(c, &STILL, stands, &planes) {
                        d.seen += 1;
                        d.triangles += c.triangles;
                    }
                }
            }
            d.land += own;
            each(Item { file: p.content, step: Item::RECORD, away: len(stands), clusters: own, triangles: d.triangles - before });
        }
        // Zones get room for their models by distance, until there is none left.
        let cells_away = |c: usize| {
            let p = &b.places[c].origin.cell;
            (p[0] - eye.at.cell[0]).abs().max((p[1] - eye.at.cell[1]).abs())
        };
        let mut wants: Vec<usize> = (0..b.places.len()).filter(|&c| self.room[c]).collect();
        wants.sort_by_key(|&c| cells_away(c));
        let mut left = PARTS;
        d.rooms = wants.len() as u32;
        for c in wants {
            let need = files[b.places[c].content as usize].parts;
            if need > left {
                self.room[c] = false;
                d.short += 1;
            } else {
                left -= need;
            }
        }
        // Copies of models.
        for &(cell, group, w) in self.batches.iter().filter(|b| self.room[b.0 as usize]) {
            let content = b.places[cell as usize].content;
            let file = &files[content as usize];
            let stands = stand(cell);
            let (mut all, before) = (0, d.triangles);
            let batch = &file.groups[group as usize];
            // All of it at once, where that's enough: the ball holds every copy.
            let [x, y, z, r] = batch.ball;
            let middle = [x + stands[0], y + stands[1], z + stands[2]];
            if !in_view(&planes, middle, r + MOVE) || len(middle) - r > batch.gone_at {
                continue;
            }
            for i in &batch.copies {
                let mut grow = 1.0;
                if i.gone_at > 0.0 {
                    let far = len(std::array::from_fn(|k| i.rows[k][3] + stands[k]));
                    let share = ((i.gone_at - far) / (i.gone_at - i.thin_from).max(1e-3)).min(w);
                    grow = ((share * 1.1 - i.rank) * 10.0).clamp(0.0, 1.0);
                    if grow <= 0.0 {
                        continue;
                    }
                }
                let (ball, parts) = &file.models[i.model as usize];
                let c = carry(&i.rows, [ball[0], ball[1], ball[2]]);
                if !in_view(&planes, std::array::from_fn(|k| c[k] + stands[k]), ball[3] * i.big + MOVE) {
                    continue;
                }
                d.copies += 1;
                let small: Rows = i.rows.map(|r| [r[0] * grow, r[1] * grow, r[2] * grow, r[3]]);
                let wants = |g: u32| on(cell, g) && wanted(&file.groups[g as usize], &i.rows, stands, i.big, reach * detail, &soft);
                for &g in parts.iter().filter(|&&g| wants(g)) {
                    for c in &file.groups[g as usize].clusters {
                        if self.old_index && c.source != NONE && on(cell, c.source) {
                            let wrong = (file.model_part[i.model as usize] + file.first_part[c.source as usize]) as usize;
                            self.strayed[1] += 1;
                            self.strayed[0] += u32::from(wrong >= file.parts);
                            // Past the end are the parts of whichever zone has the next room.
                            let other = &file.groups[file.part_groups[wrong % file.parts] as usize];
                            if wanted(other, &i.rows, stands, i.big, reach * detail, &soft) {
                                continue;
                            }
                        } else if c.source != NONE && wants(c.source) {
                            continue;
                        }
                        all += 1;
                        if seen(c, &small, stands, &planes) {
                            d.seen += 1;
                            d.triangles += c.triangles;
                        }
                    }
                }
            }
            d.of_copies += all;
            each(Item { file: content, step: Item::COPIES, away: len(stands), clusters: all, triangles: d.triangles - before });
        }
        // No field reaches further than a zone.
        for (cell, p) in b.places.iter().enumerate().filter(|(c, _)| cells_away(*c) <= 1) {
            let stands = stand(cell as u32);
            for m in &files[p.content as usize].meadows {
                m.grow(stands, &planes, reach / PLANT_ERROR, &mut d);
            }
        }
        d
    }
}

impl Meadow {
    /// Every plant in view: `grow.wgsl`.
    fn grow(&self, stands: V3, planes: &[V3; 5], reach: f32, d: &mut Drawn) {
        let f = &self.row;
        let n = f.plants();
        let eye = [-stands[0], -stands[2]];
        let range = |i: usize, samples: u32| {
            let first = (f.origin[i] / TILE).floor() as i32;
            let last = ((f.origin[i] + (samples - 1) as f32 * f.step) / TILE).ceil() as i32;
            let at = |side: f32| ((eye[i] + side * f.reach) / TILE).floor() as i32;
            at(-1.0).max(first)..(at(1.0) + 1).min(last)
        };
        let widest = format::field::WIDEST * self.shapes.iter().map(|s| s.row.radius).fold(1.0, f32::max);
        for z in range(1, f.h) {
            for x in range(0, f.w) {
                // The whole tile, whatever the height of its ground.
                let middle = [(x as f32 + 0.5) * TILE + stands[0], f.height[0] + 0.5 * f.height[1] + stands[1], (z as f32 + 0.5) * TILE + stands[2]];
                let around = 0.75 * TILE + 0.5 * f.height[1].abs() + 2.0 * f.size[1] * widest + 1.0;
                let side = (middle[0].abs() - 0.5 * TILE).max(0.0).hypot((middle[2].abs() - 0.5 * TILE).max(0.0));
                let standing = ((f.thin(side).keep * 1.1 * n as f32).ceil() as u32 + 1).min(n);
                if side >= f.reach || !in_view(planes, middle, around) {
                    continue;
                }
                let start = f.start([x, z]);
                for i in 0..standing {
                    let p = f.plant(start, i, n);
                    let flat = [(x, p.at[0]), (z, p.at[1])].map(|(t, at)| t as f32 * TILE + at as f32 * (TILE / 4_294_967_296.0));
                    let on: [f32; 2] = std::array::from_fn(|k| (flat[k] - f.origin[k]) / f.step);
                    if on[0] < 0.0 || on[1] < 0.0 || on[0] >= (f.w - 1) as f32 || on[1] >= (f.h - 1) as f32 {
                        continue;
                    }
                    let (col, row) = (on[0] as usize, on[1] as usize);
                    let part = [on[0] - col as f32, on[1] - row as f32];
                    let first = row * f.w as usize + col;
                    let near = [first, first + 1, first + f.w as usize, first + f.w as usize + 1].map(|i| self.map[i]);
                    let (a, b) = (1.0 - part[0], 1.0 - part[1]);
                    let mix = |v: [f32; 4]| v[0] * a * b + v[1] * part[0] * b + v[2] * a * part[1] + v[3] * part[0] * part[1];
                    if p.chance >= mix(near.map(|s| f32::from(s.density))) / 255.0 {
                        continue;
                    }
                    let high = mix(near.map(|s| f.height[0] + f.height[1] / 65_535.0 * f32::from(s.height)));
                    let from_eye = [flat[0] + stands[0], high + stands[1], flat[1] + stands[2]];
                    let far = len(from_eye);
                    let thin = f.thin(far);
                    if thin.grown(p.rank) <= 0.0 {
                        continue;
                    }
                    let tall = if f.flags & format::field::TALL != 0 { mix(near.map(|s| f32::from(s.tall))) / 255.0 } else { p.tall };
                    let size = f.size[0] + (f.size[1] - f.size[0]) * tall;
                    let steps = &self.shapes[(p.shape * f.steps) as usize..][..f.steps as usize];
                    let far_enough = |s: &&Shape| s.row.error * size * reach * (0.8 + 0.4 * p.tall) < far;
                    let chosen = steps[1..].iter().rfind(far_enough).unwrap_or(&steps[0]);
                    if in_view(planes, from_eye, chosen.row.radius * size * p.width().max(1.0) + 0.5) {
                        d.plants += 1;
                        d.of_plants += chosen.triangles.len() as u32;
                        // All of a plant is about as near the edge of the picture.
                        d.seen += chosen.triangles.len() as u32;
                        d.triangles += chosen.triangles.iter().sum::<u32>();
                        d.plant_triangles += chosen.triangles.iter().sum::<u32>();
                    }
                }
            }
        }
    }
}

/// `Fit` of crates/client/src/fit.rs: copies get coarser first, then the land.
pub struct Fit {
    pub detail: f32,
    pub ground: f32,
    since: u64,
}

/// The loop between the lists and the detail, as `Draw::frame` and `World::counted` close it:
/// the answer to a frame comes back three frames later.
#[derive(Default)]
pub struct Loop {
    pub fit: Fit,
    pub counter: Counter,
    /// The last frame counted.
    pub last: Drawn,
    asked: Option<(u64, f32)>,
    quality: f32,
    since: f64,
}

impl Loop {
    /// Counts one frame in `every`, and gives the brain the room that is left for the land.
    pub fn frame(&mut self, b: &mut Brain, files: &[PageFile], eye: &Eye, now: f64, number: u64, every: u64) {
        // World::counted: only once it has stood still for a while.
        const STEADY: f64 = 0.5;
        const STILL_EASING: u32 = 64;
        if (b.stats.quality / self.quality.max(1e-6) - 1.0).abs() > 0.02 {
            (self.quality, self.since) = (b.stats.quality, now);
        }
        if let Some((frame, full)) = self.asked.filter(|a| number >= a.0 + 3) {
            self.asked = None;
            let steady = now - self.since > STEADY && b.stats.easing < STILL_EASING;
            let counted = steady.then_some(b.stats.view_tris);
            // The page hears about every frame.
            for _ in 0..every {
                self.fit.measured(frame, number + 1, full, counted);
            }
            b.cfg.view_tris = self.fit.ground;
        }
        if number.is_multiple_of(every) && self.asked.is_none() {
            self.last = self.counter.count(b, files, eye, self.fit.detail, &mut |_| ());
            // A list that is too full hides how much there was.
            self.asked = Some((number, self.last.full().0));
        }
    }

    /// The direction, of 45, in which most is drawn.
    pub fn worst(&mut self, b: &Brain, files: &[PageFile], at: WorldPos, aspect: f32) -> Eye {
        let mut best = (0.0, Eye { at, yaw: 0.0, pitch: 0.0, aspect });
        for (pitch, count) in [(-90.0f32, 1), (-55.0, 8), (-25.0, 12), (0.0, 16), (30.0, 8)] {
            for k in 0..count {
                let yaw = k as f32 / count as f32 * std::f32::consts::TAU;
                let eye = Eye { yaw, pitch: pitch.to_radians(), ..best.1 };
                let full = self.counter.count(b, files, &eye, self.fit.detail, &mut |_| ()).full().0;
                if full > best.0 {
                    best = (full, eye);
                }
            }
        }
        best.1
    }
}

const GROUND_MOST: f32 = 96.0 * SEEN;

impl Default for Fit {
    fn default() -> Self {
        Self { detail: 1.0, ground: GROUND_MOST, since: 0 }
    }
}

impl Fit {
    pub fn measured(&mut self, frame: u64, next: u64, full: f32, counted: Option<f32>) {
        const ROOMY: f32 = 0.75;
        // Copies coarser than the first of these need the land's room too. Finer than the second
        // they make way for land that once gave some up, so that the way there doesn't matter.
        const GROUND_NEXT: f32 = 0.5;
        const GROUND_BACK: f32 = 0.6;
        if let Some(counted) = counted {
            let ground = if self.detail < GROUND_NEXT {
                counted * 0.7 / full.max(0.01)
            } else {
                let mut fits = counted * ROOMY / full.max(0.01);
                if self.detail > GROUND_BACK && full <= GOAL {
                    fits = fits.max(counted * 1.05);
                }
                (self.ground * 1.01).min(fits).max(self.ground)
            };
            self.ground = ground.clamp(GROUND_MOST / 16.0, GROUND_MOST);
        }
        if frame < self.since {
            return;
        }
        let step = if full > GOAL {
            (GOAL / full).max(0.5)
        } else if full < ROOMY && self.detail < 1.0 {
            1.03
        } else {
            return;
        };
        self.detail = (self.detail * step).clamp(0.02, 1.0);
        if step < 1.0 {
            self.since = next;
        }
    }
}

/// What one whole zone costs from one distance, whichever way the camera looks.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Cost {
    /// Clusters of its own shape, and of standing copies.
    pub land: f32,
    pub copies: f32,
    pub triangles: f32,
}

impl Cost {
    pub fn clusters(&self) -> f32 {
        self.land + self.copies
    }
}

impl PageFile {
    /// All of the zone at full quality, for an eye so many metres above its middle. Plants in
    /// fields are left out: they only grow near the eye.
    pub fn cost(&self, metres: f32) -> Cost {
        use format::lod::K_OVER_LIMIT;
        let stands = [0.0, -metres, 0.0];
        let soft = Softness { all: 1.0, far: 0.0, start: 1.0 };
        let on: Vec<bool> = self
            .groups
            .iter()
            .map(|g| g.model > 0 || g.error >= NEVER || format::lod::distance(g.sphere, [0.0, metres, 0.0]) < g.error * K_OVER_LIMIT)
            .collect();
        let mut c = Cost::default();
        for g in self.groups.iter().zip(&on).filter(|(g, on)| **on && g.model == 0).map(|(g, _)| g) {
            for k in g.clusters.iter().filter(|k| k.source == NONE || !on[k.source as usize]) {
                c.land += 1.0;
                c.triangles += k.triangles as f32;
            }
            for i in &g.copies {
                let far = len(std::array::from_fn(|k| i.rows[k][3] + stands[k]));
                let share = if i.gone_at > 0.0 { ((i.gone_at - far) / (i.gone_at - i.thin_from).max(1e-3)).min(1.0) } else { 1.0 };
                if i.gone_at > 0.0 && share * 1.1 <= i.rank {
                    continue;
                }
                let wants = |g: u32| wanted(&self.groups[g as usize], &i.rows, stands, i.big, K_OVER_LIMIT, &soft);
                for &g in self.models[i.model as usize].1.iter().filter(|&&g| wants(g)) {
                    for k in self.groups[g as usize].clusters.iter().filter(|k| k.source == NONE || !wants(k.source)) {
                        c.copies += 1.0;
                        c.triangles += k.triangles as f32;
                    }
                }
            }
        }
        if c.land == 0.0 {
            c.land = self.record.len() as f32;
            c.triangles += self.record.iter().map(|k| k.triangles as f32).sum::<f32>();
        }
        c
    }
}

impl PageFile {
    /// Which groups of the zone's own shape are on from there, and clusters and triangles of standing copies by model.
    pub fn drawn_from(&self, metres: f32) -> (Vec<bool>, std::collections::HashMap<u32, (u32, u32)>) {
        use format::lod::K_OVER_LIMIT;
        let stands = [0.0, -metres, 0.0];
        let soft = Softness { all: 1.0, far: 0.0, start: 1.0 };
        let on: Vec<bool> = self.groups.iter().map(|g| g.model == 0 && (g.error >= NEVER || format::lod::distance(g.sphere, [0.0, metres, 0.0]) < g.error * K_OVER_LIMIT)).collect();
        let mut out = std::collections::HashMap::<u32, (u32, u32)>::new();
        for g in self.groups.iter().zip(&on).filter(|(_, on)| **on).map(|(g, _)| g) {
            for i in &g.copies {
                let far = len(std::array::from_fn(|k| i.rows[k][3] + stands[k]));
                let share = if i.gone_at > 0.0 { ((i.gone_at - far) / (i.gone_at - i.thin_from).max(1e-3)).min(1.0) } else { 1.0 };
                if i.gone_at > 0.0 && share * 1.1 <= i.rank { continue; }
                let wants = |g: u32| wanted(&self.groups[g as usize], &i.rows, stands, i.big, K_OVER_LIMIT, &soft);
                for &g in self.models[i.model as usize].1.iter().filter(|&&g| wants(g)) {
                    for k in self.groups[g as usize].clusters.iter().filter(|k| k.source == NONE || !wants(k.source)) {
                        let s = out.entry(i.model).or_default();
                        *s = (s.0 + 1, s.1 + k.triangles);
                    }
                }
            }
        }
        (on, out)
    }
}

/// What the page aims to fill of its fullest list: `GOAL` in fit.rs. Past it, detail goes.
pub const GOAL: f32 = 0.85;
/// Plants round an eye on the ground, counted in one zone with many: clusters and triangles.
pub const PLANTS: [f32; 2] = [56_026.0, 470_901.0];

/// About what one zone may cost: metres above its middle, clusters, triangles. A grid of zones
/// that all cost this much, and fall evenly between these distances, just fits (see the test).
/// They show where a zone is heavy; whether it is too heavy is for [`against_limits`] to say.
pub const LIMITS: [(f32, f32, f32); 6] = [
    (500.0, 19_500.0, 680_000.0),
    (1000.0, 8600.0, 295_000.0),
    (2000.0, 2950.0, 117_000.0),
    (4000.0, 1100.0, 55_000.0),
    (8000.0, 200.0, 12_000.0),
    (16_000.0, 35.0, 2400.0),
];

/// What a zone costs from anywhere: clusters and triangles, worked out at a few distances.
#[derive(Clone, Copy, Debug, Default)]
pub struct Costs {
    near: [[f32; 2]; Costs::STEPS],
    record: [f32; 2],
}

impl Costs {
    const STEPS: usize = 15;
    const FIRST: f32 = 125.0;

    pub fn of(zone: &PageFile) -> Self {
        let at = |metres: f32| {
            let c = zone.cost(metres);
            [c.clusters(), c.triangles]
        };
        // Each distance is 1.41 times the last, up to 16 km.
        Self { near: std::array::from_fn(|i| at(Self::FIRST * (i as f32 * 0.5).exp2())), record: at(30_000.0) }
    }

    /// The average of several kinds.
    pub fn mean(all: &[Self]) -> Self {
        let mean = |of: &dyn Fn(&Self) -> f32| all.iter().map(of).sum::<f32>() / all.len().max(1) as f32;
        Self {
            near: std::array::from_fn(|i| std::array::from_fn(|k| mean(&|c| c.near[i][k]))),
            record: std::array::from_fn(|k| mean(&|c| c.record[k])),
        }
    }

    /// Clusters (0) or triangles (1), by powers between the distances that were worked out.
    pub fn at(&self, metres: f32, k: usize) -> f32 {
        if metres > 16_000.0 {
            return self.record[k];
        }
        let at = ((metres / Self::FIRST).max(1.0).log2() * 2.0).min(13.999);
        let (i, part) = (at as usize, at.fract());
        (self.near[i][k].max(0.1).ln() * (1.0 - part) + self.near[i + 1][k].max(0.1).ln() * part).exp()
    }

    /// What an 81 x 81 grid of these asks of the page, looking the worst way from `high` metres
    /// up at this share of full detail: clusters and triangles, of all there is room for.
    pub fn grid(&self, high: f32, quality: f32) -> [f32; 2] {
        let plants = if high < 20.0 { PLANTS } else { [0.0; 2] };
        let room = [PLACED, AFFORDABLE];
        std::array::from_fn(|k| (over_grid(high, 3456.0 / 2234.0, &|d| self.at(d / quality, k)) + plants[k]) / room[k])
    }
}

/// A sphere cuts the vertical camera path in one interval. Find its *actual* first
/// and last active f32, including grazing hits and cameras below a high deck.
fn interval((lo, hi): (u32, u32), y: f32, active: impl Fn(f32) -> bool) -> (u32, u32) {
    if lo >= hi { return (lo, lo); }
    let mid = y.clamp(f32::from_bits(lo), f32::from_bits(hi - 1)).to_bits();
    if !active(f32::from_bits(mid)) { return (lo, lo); }
    let edge = |mut a: u32, mut b: u32, left| {
        while a < b {
            let m = a + (b - a) / 2;
            if active(f32::from_bits(m)) == left { b = m; } else { a = m + 1; }
        }
        a
    };
    (edge(lo, mid, true), edge(mid + 1, hi, false))
}

impl PageFile {
    /// Count a cluster from the moment its group is on and its source is off.
    /// Sweep the changes together. Recounting a forest for each copy's switch
    /// would be quadratic. Distances here are positive, so bits sort in order.
    fn sweep(&self, mut sample: impl FnMut(f32, Cost)) {
        use format::lod::K_OVER_LIMIT;
        let low = LIMITS[0].0;
        let high = LIMITS[LIMITS.len() - 1].0;
        let span = (low.to_bits(), high.to_bits() + 1);
        let soft = Softness { all: 1.0, far: 0.0, start: 1.0 };
        let mut spans = vec![span; self.groups.len()];
        for (g, s) in self.groups.iter().zip(&mut spans) {
            if g.model == 0 && g.error < NEVER {
                *s = interval(span, g.sphere[1], |d|
                    format::lod::distance(g.sphere, [0.0, d, 0.0]) < g.error * K_OVER_LIMIT);
            }
        }
        let mut events = std::collections::BTreeMap::<u32, [i64; 3]>::new();
        for d in (low as u32..=high as u32).step_by(250) {
            events.entry((d as f32).to_bits()).or_default();
        }
        let mut add = |id: usize, spans: &[(u32, u32)]| {
            let g = &self.groups[id];
            let (a, b) = spans[id];
            if a >= b { return; }
            let mut change = |start: u32, end: u32, n: i64, tris: u32| {
                if start >= end { return; }
                for (d, sign) in [(start, n), (end, -n)] {
                    let delta = events.entry(d).or_default();
                    delta[usize::from(g.model != 0)] += sign;
                    delta[2] += sign * i64::from(tris);
                }
            };
            for k in &g.clusters {
                change(a, b, 1, k.triangles);
                if k.source != NONE {
                    let (x, y) = spans[k.source as usize];
                    change(a.max(x), b.min(y), -1, k.triangles);
                }
            }
        };
        for (id, g) in self.groups.iter().enumerate().filter(|(_, g)| g.model == 0) {
            add(id, &spans);
            for i in &g.copies {
                let mut span = spans[id];
                if i.gone_at > 0.0 {
                    span = interval(span, i.rows[1][3], |d| {
                        let far = len([i.rows[0][3], i.rows[1][3] - d, i.rows[2][3]]);
                        ((i.gone_at - far) / (i.gone_at - i.thin_from).max(1e-3)).min(1.0) * 1.1 > i.rank
                    });
                }
                if span.0 >= span.1 { continue; }
                let parts = &self.models[i.model as usize].1;
                for &q in parts {
                    let g = &self.groups[q as usize];
                    let y = carry(&i.rows, [g.sphere[0], g.sphere[1], g.sphere[2]])[1];
                    spans[q as usize] = interval(span, y, |d|
                        wanted(g, &i.rows, [0.0, -d, 0.0], i.big, K_OVER_LIMIT, &soft));
                }
                for &q in parts { add(q as usize, &spans); }
            }
        }
        let record = self.record.iter().map(|k| k.triangles as f32).sum::<f32>();
        let mut at = |d, [land, copies, tris]: [i64; 3]| {
            let mut c = Cost { land: land as f32, copies: copies as f32, triangles: tris as f32 };
            if land == 0 { c.land = self.record.len() as f32; c.triangles += record; }
            sample(f32::from_bits(d), c);
        };
        let mut total = [0; 3];
        for (d, delta) in events {
            if d > span.0 { at(d - 1, total); }
            for k in 0..3 { total[k] += delta[k]; }
            if d < span.1 { at(d, total); }
        }
    }
}


/// What a file costs, for `cook check`: lines to print, the first of them the sentence an
/// author needs, and whether a grid of 81 x 81 zones
/// like it keeps full detail from 400 m up and 0.8 of it on the ground.
pub fn against_limits(file: &[u8]) -> Result<(Vec<String>, bool), String> {
    let zone = PageFile::read(file)?;
    let (mut lines, mut good) = (Vec::new(), true);
    let costs = Costs::of(&zone);
    for (name, high, quality) in [("400 m up, at full detail", 400.0, 1.0), ("the ground, at 0.8 of it", 2.0, 0.8)] {
        let [clusters, triangles] = costs.grid(high, quality);
        let share = clusters.max(triangles) / GOAL;
        good &= share <= 1.0;
        let verdict = if share <= 1.0 { "fits".to_owned() } else { format!("{share:.2} times too heavy") };
        lines.push(format!("a grid of zones like this from {name}: {:.0}% of the clusters, {:.0}% of the triangles, 85% is the goal: {verdict}", clusters * 100.0, triangles * 100.0));
    }
    // The guide falls by a constant factor per doubling within each band.
    // Between switches cost is constant, so the largest ratio is at an end.
    let mut peaks = [(0.0f32, 0.0f32, ""); LIMITS.len()-1];
    zone.sweep(|d, c| {
        for (peak, band) in peaks.iter_mut().zip(LIMITS.windows(2)) {
            let (a, ca, ta) = band[0];
            let (b, cb, tb) = band[1];
            if !(a..=b).contains(&d) { continue; }
            let t = (d/a).log2()/(b/a).log2();
            let guide = |x: f32, y: f32| x * (y/x).powf(t);
            let clusters = c.clusters()/guide(ca, cb);
            let triangles = c.triangles/guide(ta, tb);
            if clusters.max(triangles) > peak.0 {
                *peak = (clusters.max(triangles), d, if clusters > triangles { "clusters" } else { "triangles" });
            }
        }
    });
    for (index, (metres, clusters, triangles)) in LIMITS.into_iter().enumerate() {
        let c = zone.cost(metres);
        let (by_clusters, by_triangles) = (c.clusters() / clusters, c.triangles / triangles);
        let over = by_clusters.max(by_triangles);
        lines.push(format!(
            "{:4} km: clusters {:6.0} ({:.0} of them copies), guide {clusters:5.0}; thousand triangles {:6.1}, guide {:5.1}; {:.1} times the guide",
            metres / 1000.0,
            c.clusters(),
            c.copies,
            c.triangles / 1000.0,
            triangles / 1000.0,
            over
        ));
        if let Some(&(ratio, d, what)) = peaks.get(index) {
            let end = LIMITS[index+1].0;
            lines.push(format!("  {metres} to {end} m: worst {ratio:.2} times the guide in {what} at {d} m"));
        }
    }
    let (over, metres, what) = peaks.into_iter().max_by(|a,b| a.0.total_cmp(&b.0)).unwrap();
    lines.insert(0, if good {
        format!("light enough for a full grid; it weighs most at {metres} m, {over:.2} times the guide in {what}")
    } else {
        format!("TOO HEAVY for a full grid, most of all at {metres} m: {over:.2} times the guide in {what}")
    });
    Ok((lines, good))
}

/// How many whole zones of an 81 x 81 grid an eye `high` metres up sees, by distance, looking
/// the way where `cost` adds up to the most: the sum of `cost(metres)` over them.
pub fn over_grid(high: f32, aspect: f32, cost: &dyn Fn(f32) -> f32) -> f32 {
    const PARTS: i32 = 5;
    let pitch = crate::pos::PITCH;
    let mut spots = Vec::new();
    for x in -40 * PARTS - 2..=40 * PARTS + 2 {
        for z in -40 * PARTS - 2..=40 * PARTS + 2 {
            let at = [x as f32 * pitch / PARTS as f32, -high, z as f32 * pitch / PARTS as f32];
            // A zone's cost goes by the distance to its middle.
            let middle = |v: i32| (v as f32 / PARTS as f32).round() * pitch;
            let away = len([middle(x), high, middle(z)]);
            spots.push((at, cost(away.max(100.0)) / (PARTS * PARTS) as f32));
        }
    }
    let mut most = 0.0f32;
    for (down, count) in [(-90.0f32, 1), (-55.0, 8), (-25.0, 12), (0.0, 16), (30.0, 8)] {
        for k in 0..count {
            let yaw = k as f32 / count as f32 * std::f32::consts::TAU;
            let eye = Eye { at: WorldPos::new(0, 0, [0.0; 3]), yaw, pitch: down.to_radians(), aspect };
            let planes = planes(&eye);
            // A part is a ball that reaches a little past its square: clusters do too.
            most = most.max(spots.iter().filter(|s| in_view(&planes, s.0, pitch / PARTS as f32 * 0.7)).map(|s| s.1).sum());
        }
    }
    most
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::view;

#[test]
    fn range_counts_both_sides_of_each_switch() {
        let cluster = |source, triangles| Cluster {
            centre: [0.0; 3], radius: 0.0, cone: [0.0; 4], source, triangles, moves: false,
        };
        let copy = |rank| Copy {
            model: 1, rows: STILL, big: 1.0, rank, thin_from: 1200.0, gone_at: 1700.0,
        };
        let file = PageFile {
            groups: vec![
                Group { error: 2.0, copies: vec![copy(0.0), copy(0.7)], ..Group::default() },
                Group { error: 8.0, sphere: [40.0, 64.0, 0.0, 220.0],
                    clusters: vec![cluster(0, 17)], ..Group::default() },
                Group { model: 1, error: 0.19, sphere: [0.0, 870.0, 0.0, 0.0],
                    clusters: vec![cluster(NONE, 23)], ..Group::default() },
                Group { model: 1, error: NEVER, clusters: vec![cluster(2, 9)], ..Group::default() },
            ],
            models: vec![([0.0; 4], vec![0, 1]), ([0.0; 4], vec![2, 3])],
            record: vec![cluster(NONE, 3)], meadows: vec![], parts: 0, part_groups: vec![],
            first_part: vec![], model_part: vec![],
        };
        let mut sampled = vec![];
        file.sweep(|d, c| {
            assert_eq!(c, file.cost(d), "at {d} m");
            sampled.push(d);
        });
        for d in [679.905, 1060.095, 1381.82, 1700.0, 2001.0, 8287.9] {
            assert!(sampled.windows(2).any(|w| (w[0]-d).abs() < 0.02
                && w[1] == w[0].next_up() && file.cost(w[0]) != file.cost(w[1])), "missing {d}");
        }
    }


    fn eye(yaw: f32, pitch: f32) -> Eye {
        Eye { at: WorldPos::new(0, 0, [0.0; 3]), yaw, pitch, aspect: 1.547 }
    }

    /// The page's planes and the streamer's say the same of any point, but for their names of
    /// directions: the page looks along -z at yaw 0.
    #[test]
    fn both_kinds_of_planes_agree() {
        for (yaw, pitch) in [(0.0, 0.0), (0.7, -0.4), (2.9, 0.5), (5.4978, -1.2)] {
            let ours = planes(&eye(yaw, pitch));
            let theirs = view::planes(view::axes(yaw + std::f32::consts::PI, pitch), 1.547, 60f32.to_radians());
            for i in 0..4000u32 {
                let of = |k: u32| (format::field::unit(format::field::pcg(i * 3 + k)) - 0.5) * 200.0;
                let p = [of(0), of(1), of(2)];
                let near_edge = theirs.iter().any(|t| dot(*t, p).abs() < 0.01);
                assert!(near_edge || in_view(&ours, p, 0.0) == view::sees(&theirs, p, 0.0), "{p:?} at {yaw}, {pitch}");
            }
        }
    }

    #[test]
    fn a_copy_is_turned_then_moved() {
        // A quarter turn about y takes x to -z.
        let h = std::f32::consts::FRAC_1_SQRT_2;
        let r = turned([0.0, h, 0.0, h], [2.0, 1.0, 1.0], [10.0, 0.0, 0.0]);
        let p = carry(&r, [1.0, 0.0, 0.0]);
        assert!(len([p[0] - 10.0, p[1], p[2] + 2.0]) < 1e-5, "{p:?}");
        let twice = carry(&chain(&r, &r), [1.0, 2.0, 3.0]);
        let one_by_one = carry(&r, carry(&r, [1.0, 2.0, 3.0]));
        assert!(len(std::array::from_fn(|k| twice[k] - one_by_one[k])) < 1e-4);
    }

    /// Copies give way first. The land follows only when copies are down to half.
    #[test]
    fn copies_give_way_before_the_land() {
        let mut f = Fit::default();
        f.measured(1, 5, 1.2, Some(1e7));
        assert!(f.detail < 0.75 && f.ground == GROUND_MOST);
        // Frames from before the change say nothing.
        let before = f.detail;
        f.measured(4, 6, 1.2, Some(1e7));
        assert_eq!(f.detail, before);
        for n in 5..12 {
            f.measured(n, n + 1, 1.2, Some(1e7));
        }
        assert!(f.detail < 0.5 && f.ground < GROUND_MOST);
    }

    /// Where the page's rule ends must not depend on how it got there: the test of fit.rs, so
    /// that a change of the rule there which isn't made here shows.
    #[test]
    fn the_way_there_does_not_matter() {
        let settle = |mut fit: Fit, mut land: f32, wants: f32, copies: f32| {
            let (mut still, mut last) = (0, (0.0, 0.0));
            for n in 0..20_000 {
                let was = land;
                land += (wants.min(fit.ground) - land).clamp(-0.02 * wants, 0.02 * wants);
                still = if (land / was - 1.0).abs() < 1e-3 { still + 1 } else { 0 };
                let full = land / GROUND_MOST + copies * fit.detail * fit.detail;
                fit.measured(n, n + 1, full, (still > 30).then_some(land));
                if n == 15_000 {
                    last = (fit.detail, land);
                }
            }
            assert_eq!(last, (fit.detail, land), "still moving after four minutes");
            last
        };
        for (land, copies) in [(0.5, 0.45), (0.7, 0.3), (0.65, 0.9), (0.4, 0.2)] {
            let wants = land * GROUND_MOST;
            let fresh = settle(Fit::default(), 1e4, wants, copies);
            for (detail, ground) in [(0.3, 0.3), (1.0, 0.4), (0.55, 0.2), (0.05, 1.0)] {
                let ground = ground * GROUND_MOST;
                let end = settle(Fit { detail, ground, since: 0 }, ground.min(wants), wants, copies);
                assert!((end.1 / fresh.1 - 1.0).abs() < 0.12, "{end:?} {fresh:?}");
                assert!(end.1 > 0.95 * wants || end.0 < 0.65, "copies give way first: {end:?} of {wants}");
            }
        }
    }

    /// Zones that all cost exactly the limits fill the lists to the goal and no further.
    #[test]
    fn a_grid_at_the_limits_fits() {
        let between = |metres: f32, of: fn(&(f32, f32, f32)) -> f32| {
            if metres > 16_000.0 {
                return 0.0;
            }
            let i = LIMITS.iter().rposition(|l| l.0 <= metres).unwrap_or(0).min(LIMITS.len() - 2);
            let (a, b) = (&LIMITS[i], &LIMITS[i + 1]);
            let part = (metres / a.0).log2() / (b.0 / a.0).log2();
            (of(a).ln() * (1.0 - part) + of(b).ln() * part).exp()
        };
        let mut most = [0.0f32; 2];
        // Metres up, the share of detail to keep, and what plants take near the ground.
        for (high, quality, plants) in [(2.0, 0.8, PLANTS), (400.0, 1.0, [0.0; 2]), (1000.0, 1.0, [0.0; 2]), (2000.0, 1.0, [0.0; 2]), (8000.0, 1.0, [0.0; 2])] {
            let clusters = (over_grid(high, 1.547, &|d| between(d / quality, |l| l.1)) + plants[0]) / PLACED;
            let triangles = (over_grid(high, 1.547, &|d| between(d / quality, |l| l.2)) + plants[1]) / AFFORDABLE;
            println!("{high} m: {clusters:.3} and {triangles:.3}");
            most = [most[0].max(clusters), most[1].max(triangles)];
        }
        // To the goal, and leaving little unused.
        assert!(most.iter().all(|m| (0.75..0.86).contains(m)), "{most:?}");
    }

    #[test]
    fn a_grid_of_equal_zones_adds_up() {
        let one = |_: f32| 1.0;
        // Straight down from high up nearly all that is seen is seen whole; no way of looking
        // shows more than there is.
        let all = over_grid(16_000.0, 1.547, &one);
        assert!(all > 800.0 && all <= 6561.0 * 1.02, "{all}");
        assert!(over_grid(2000.0, 1.547, &|d| if d < 3000.0 { 1.0 } else { 0.0 }) < 60.0);
    }
}
