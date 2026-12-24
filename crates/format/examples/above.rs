//! What one sees of a cooked zone from straight above, without light: the first half of the map's pictures.
//!   cargo run --release -p format --example above -- <out folder> <file.wshard>...
//! For each zone it writes `name.above` and `name.json`, which `tools/map/pictures.ts` lights and paints. Nothing here
//! needs a graphics card, and nothing is guessed: places, colours and light are the points' own.
//!
//! `name.above` is SIDE x SIDE columns, north to south and each row from west to east, in two layers: what is solid,
//! then what one sees through and lies above that, such as water. Twelve bytes a column:
//!   r, g, b (square roots of linear), glow; normal x and z (i8), light of the sky, flags (1 something is there,
//!   2 it is finished light); height, f32.
//! `name.json` has the routes and `tops`: the highest solid thing in each of 32 x 32 squares, or null. And `stands`:
//! where one can stand in each, low and level and under the open sky without leaves, as [height, place], or null. The place counts
//! 8 x 8 spots of the square, row by row.
use bytemuck::cast_slice;
use format::point::decode_normal;
use format::{Cluster, NONE, PAGE_SIZE, Page, Shard, cluster_flags as cf, group_flags, page_kind};

const SIDE: usize = 2048;
const CELL: f32 = format::GROUND_CELL;
/// Shapes may be this many metres wrong: well under what one column of the picture covers after it is made smaller.
const WRONG: f32 = 0.15;
const TOPS: usize = 32;

type V3 = [f32; 3];
type Rows = [[f32; 4]; 3];
const STILL: Rows = [
    [1.0, 0.0, 0.0, 0.0],
    [0.0, 1.0, 0.0, 0.0],
    [0.0, 0.0, 1.0, 0.0],
];

struct Copy {
    model: u16,
    rows: Rows,
    big: f32,
    tint: [f32; 3],
    sky: f32,
}

fn half(h: u16) -> f32 {
    let (sign, e, m) = (h >> 15, i32::from(h >> 10 & 31), f32::from(h & 1023));
    let v = if e == 0 {
        m * 2f32.powi(-24)
    } else {
        (1.0 + m / 1024.0) * 2f32.powi(e - 15)
    };
    if sign == 1 { -v } else { v }
}
fn carry(r: &Rows, p: V3, w: f32) -> V3 {
    std::array::from_fn(|k| r[k][0] * p[0] + r[k][1] * p[1] + r[k][2] * p[2] + r[k][3] * w)
}
fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
fn unit(v: V3) -> V3 {
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt().max(1e-12);
    v.map(|x| x / l)
}

#[derive(Clone, Copy)]
struct Seen {
    /// Square roots of linear, then glow, then normal x, y, z, then the sky's light: each 0 to 1 or -1 to 1.
    look: [f32; 8],
    y: f32,
    finished: bool,
}
const NOTHING: Seen = Seen {
    look: [0.0; 8],
    y: f32::NEG_INFINITY,
    finished: false,
};

struct Picture {
    solid: Vec<Seen>,
    clear: Vec<Seen>,
    /// As `solid`, without leaves, at one column for four.
    tops: Vec<f32>,
}

impl Picture {
    fn cluster(&mut self, page: &Page, c: &Cluster, copy: Option<&Copy>) {
        if c.flags & cf::ADD != 0 {
            return;
        }
        let rows = copy.map_or(&STILL, |c| &c.rows);
        let axes: [V3; 3] = std::array::from_fn(|k| [rows[0][k], rows[1][k], rows[2][k]]);
        let turned = cross(axes[0], axes[1]);
        let mirrored = (0..3).map(|k| turned[k] * axes[2][k]).sum::<f32>() < 0.0;
        let grid = 2f32.powi(-i32::from(c.grid_log2));
        let points: Vec<(V3, [f32; 8])> = page.points[usize::from(c.first_point)..]
            [..usize::from(c.point_count)]
            .iter()
            .map(|p| {
                let q = p.pos();
                let at = carry(
                    rows,
                    std::array::from_fn(|k| c.origin[k] + q[k] as f32 * grid),
                    1.0,
                );
                let n = unit(carry(rows, decode_normal(p.normal()), 0.0));
                let (rgbg, tint) = (
                    p.color().map(|v| f32::from(v) / 255.0),
                    copy.map_or([1.0; 3], |c| c.tint),
                );
                let sky = f32::from(p.light()[1]) / 255.0 * copy.map_or(1.0, |c| c.sky);
                (
                    at,
                    [
                        rgbg[0] * tint[0],
                        rgbg[1] * tint[1],
                        rgbg[2] * tint[2],
                        rgbg[3],
                        n[0],
                        n[1],
                        n[2],
                        sky,
                    ],
                )
            })
            .collect();
        let both = c.flags & (cf::DOUBLE_SIDED | cf::LOOSE | cf::MASK) != 0;
        for t in &page.triangles[usize::from(c.first_triangle)..][..usize::from(c.triangle_count)] {
            self.triangle(
                [0, 1, 2].map(|k| &points[usize::from(t[k])]),
                c.flags,
                both,
                mirrored,
            );
        }
    }

    fn triangle(&mut self, p: [&(V3, [f32; 8]); 3], flags: u32, both: bool, mirrored: bool) {
        let [a, b, c] = p.map(|p| p.0);
        let from = |q: V3| -> V3 { std::array::from_fn(|k| q[k] - a[k]) };
        let mut face = cross(from(b), from(c)).map(|v| if mirrored { -v } else { v });
        if face[1] <= 0.0 {
            if !both {
                return;
            }
            face = face.map(|v| -v);
        }
        let face = unit(face);
        let at = p.map(|q| [0, 2].map(|k| (q.0[k] / CELL + 0.5) * SIDE as f32 - 0.5));
        let whole = (at[1][0] - at[0][0]) * (at[2][1] - at[0][1])
            - (at[1][1] - at[0][1]) * (at[2][0] - at[0][0]);
        if whole.abs() < 1e-9 {
            return;
        }
        let low = |k: usize| at[0][k].min(at[1][k]).min(at[2][k]).ceil().max(0.0) as usize;
        let high = |k: usize| {
            at[0][k]
                .max(at[1][k])
                .max(at[2][k])
                .floor()
                .min(SIDE as f32 - 1.0) as i64
        };
        let (x0, y0, x1, y1) = (low(0), low(1), high(0), high(1));
        for y in y0 as i64..=y1 {
            for x in x0 as i64..=x1 {
                let e = |i: usize, j: usize| {
                    (at[i][0] - x as f32) * (at[j][1] - y as f32)
                        - (at[i][1] - y as f32) * (at[j][0] - x as f32)
                };
                let w = [e(1, 2) / whole, e(2, 0) / whole, e(0, 1) / whole];
                if w.iter().any(|v| *v < 0.0) {
                    continue;
                }
                let up = w[0] * a[1] + w[1] * b[1] + w[2] * c[1];
                let i = y as usize * SIDE + x as usize;
                let clear = flags & cf::BLEND != 0;
                if !clear && flags & cf::LOOSE == 0 {
                    let top = &mut self.tops[y as usize / 4 * (SIDE / 4) + x as usize / 4];
                    *top = top.max(up);
                }
                let into = if clear {
                    &mut self.clear[i]
                } else {
                    &mut self.solid[i]
                };
                if up <= into.y {
                    continue;
                }
                let mut look: [f32; 8] =
                    std::array::from_fn(|k| (0..3).map(|j| w[j] * p[j].1[k]).sum());
                if flags & cf::FLAT != 0 {
                    look[4..7].copy_from_slice(&face);
                } else if look[5] < 0.0 {
                    look[4..7].iter_mut().for_each(|v| *v = -*v);
                }
                *into = Seen {
                    look,
                    y: up,
                    finished: flags & cf::UNLIT != 0,
                };
            }
        }
    }
}

fn copies(shard: &Shard, pages: &[&[u8]]) -> Vec<Vec<Copy>> {
    let mut of: Vec<Vec<Copy>> = shard.tables.groups.iter().map(|_| vec![]).collect();
    for (page, entry) in pages.iter().zip(shard.tables.pages.iter()) {
        if entry.kind != page_kind::INSTANCES {
            continue;
        }
        let (runs, placed) = Page::parse_instances(page).expect("copies");
        for r in runs {
            for i in &placed[usize::from(r.first)..][..usize::from(r.count)] {
                let [x, y, z] = i.rot.map(|v| f32::from(v) / 32_767.0);
                let w = (1.0 - x * x - y * y - z * z).max(0.0).sqrt();
                let s = i.scale.map(half);
                let c = [
                    [
                        1.0 - 2.0 * (y * y + z * z),
                        2.0 * (x * y + w * z),
                        2.0 * (x * z - w * y),
                    ],
                    [
                        2.0 * (x * y - w * z),
                        1.0 - 2.0 * (x * x + z * z),
                        2.0 * (y * z + w * x),
                    ],
                    [
                        2.0 * (x * z + w * y),
                        2.0 * (y * z - w * x),
                        1.0 - 2.0 * (x * x + y * y),
                    ],
                ];
                of[entry.first_group as usize].push(Copy {
                    model: r.model,
                    rows: std::array::from_fn(|k| {
                        [c[0][k] * s[0], c[1][k] * s[1], c[2][k] * s[2], i.pos[k]]
                    }),
                    big: s.into_iter().fold(0.0, f32::max),
                    tint: [0, 1, 2].map(|k| f32::from(i.tint[k]) / 255.0),
                    sky: f32::from(i.light[1]) / 255.0,
                });
            }
        }
    }
    of
}

fn draw(shard: &Shard) -> Picture {
    let bytes = shard.decode_all_pages().expect("pages");
    // Pages are read as words.
    let mut words = vec![0u32; bytes.len() / 4];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words).copy_from_slice(&bytes);
    drop(bytes);
    let pages: Vec<&[u8]> = cast_slice::<u32, u8>(&words)
        .as_chunks::<PAGE_SIZE>()
        .0
        .iter()
        .map(|p| p.as_slice())
        .collect();
    let kinds: Vec<_> = shard.tables.pages.iter().map(|p| p.kind).collect();
    let (groups, copies) = (
        shard.tables.groups.iter().collect::<Vec<_>>(),
        copies(shard, &pages),
    );
    let mut out = Picture {
        solid: vec![NOTHING; SIDE * SIDE],
        clear: vec![NOTHING; SIDE * SIDE],
        tops: vec![f32::NEG_INFINITY; SIDE * SIDE / 16],
    };
    let on = |g: u32, big: f32| groups[g as usize].error * big > WRONG;
    let mut paint = |g: usize, copy: Option<&Copy>| {
        let big = copy.map_or(1.0, |c| c.big);
        let q = groups[g];
        for k in q.first_page..q.first_page + u32::from(q.page_count) {
            if kinds[k as usize] != page_kind::GEOMETRY {
                continue;
            }
            let page = Page::parse(pages[k as usize]).expect("page");
            for c in page.clusters {
                if c.group == g as u32 && (c.source == NONE || !on(c.source, big)) {
                    out.cluster(&page, c, copy);
                }
            }
        }
    };
    let mut of_model = vec![vec![]; shard.tables.models.len()];
    for (i, g) in groups.iter().enumerate() {
        of_model[usize::from(g.model)].push(i);
    }
    for &g in &of_model[0] {
        if !on(g as u32, 1.0) {
            continue;
        }
        if groups[g].flags & group_flags::BATCH == 0 {
            paint(g, None);
            continue;
        }
        for copy in &copies[g] {
            for &m in &of_model[usize::from(copy.model)] {
                if on(m as u32, copy.big) {
                    paint(m, Some(copy));
                }
            }
        }
    }
    out
}

fn bytes_of(layer: &[Seen]) -> impl Iterator<Item = u8> {
    layer.iter().flat_map(|s| {
        let there = s.y > f32::NEG_INFINITY;
        let share = |v: f32| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
        let n = unit([s.look[4], s.look[5], s.look[6]]);
        let side = |v: f32| ((v.clamp(-1.0, 1.0) * 127.0).round() as i8) as u8;
        let flags = u8::from(there) | u8::from(s.finished) << 1;
        let y = if there { s.y } else { 0.0 }.to_le_bytes();
        let [r, g, b, glow] = [0, 1, 2, 3].map(|k| share(s.look[k]));
        [
            r,
            g,
            b,
            glow,
            side(n[0]),
            side(n[2]),
            share(s.look[7]),
            flags,
            y[0],
            y[1],
            y[2],
            y[3],
        ]
    })
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (out, files) = args.split_first().expect("a folder, then files");
    for file in files {
        let raw = std::fs::read(file).expect("file");
        let mut words = vec![0u32; raw.len().div_ceil(4)];
        bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..raw.len()].copy_from_slice(&raw);
        let shard = Shard::parse(&cast_slice::<u32, u8>(&words)[..raw.len()]).expect("shard");
        let name = std::path::Path::new(file)
            .file_stem()
            .and_then(|n| n.to_str())
            .expect("a name");
        let picture = draw(&shard);
        let layers: Vec<u8> = bytes_of(&picture.solid)
            .chain(bytes_of(&picture.clear))
            .collect();
        std::fs::write(format!("{out}/{name}.above"), layers).expect("written");
        let (fine, wide) = (SIDE / 4, SIDE / 4 / TOPS);
        let tops: Vec<String> = (0..TOPS * TOPS)
            .map(|i| {
                let inside = (0..wide * wide).map(|k| {
                    picture.tops[(i / TOPS * wide + k / wide) * fine + i % TOPS * wide + k % wide]
                });
                let top = inside.fold(f32::NEG_INFINITY, f32::max);
                if top > f32::NEG_INFINITY {
                    format!("{top:.1}")
                } else {
                    "null".into()
                }
            })
            .collect();
        let at = |x: usize, z: usize| picture.tops[z.min(fine - 1) * fine + x.min(fine - 1)];
        let stands: Vec<String> = (0..TOPS * TOPS)
            .map(|i| {
                let best = (0..64)
                    .filter_map(|k| {
                        let (x, z) = (
                            i % TOPS * wide + k % 8 * 2 + 1,
                            i / TOPS * wide + k / 8 * 2 + 1,
                        );
                        let (mut low, mut high) = (f32::INFINITY, f32::NEG_INFINITY);
                        for n in 0..25 {
                            let y =
                                at((x + n % 5).saturating_sub(2), (z + n / 5).saturating_sub(2));
                            (low, high) = (low.min(y), high.max(y));
                        }
                        // Nobody arrives in a tree: there are leaves over it, or it isn't level for 5 m.
                        let leaves = (0..144).any(|n| {
                            let (px, pz) = ((x - 1) * 4 + n % 12, (z - 1) * 4 + n / 12);
                            let seen = picture.solid[pz.min(SIDE - 1) * SIDE + px.min(SIDE - 1)].y;
                            seen > at(px / 4, pz / 4) + 0.6
                        });
                        if low == f32::NEG_INFINITY || leaves || high - low > 1.6 {
                            return None;
                        }
                        // Not in the water, not on a slope or an edge, and rather in the middle.
                        let wet = picture.clear[(z * 4 + 2) * SIDE + x * 4 + 2].y > high;
                        let off = (k as f32 % 8.0 - 3.5).hypot(k as f32 / 8.0 - 3.5);
                        let steep = high - low;
                        Some((
                            high + steep + off * 0.2 + if wet { 6.0 } else { 0.0 },
                            high,
                            k,
                        ))
                    })
                    .min_by(|a, b| a.0.total_cmp(&b.0));
                best.map_or("null".into(), |(_, y, k)| format!("[{y:.1},{k}]"))
            })
            .collect();
        let routes: Vec<String> = shard
            .routes
            .iter()
            .map(|r| {
                let points: Vec<String> = shard.route_points[r.first_point as usize..]
                    [..r.point_count as usize]
                    .iter()
                    .map(|p| format!("[{:.1},{:.1}]", p.pos[0], p.pos[2]))
                    .collect();
                format!(
                    "{{\"width\":{},\"points\":[{}]}}",
                    r.width,
                    points.join(",")
                )
            })
            .collect();
        let [routes, tops, stands] = [routes, tops, stands].map(|v| v.join(","));
        let text = format!("{{\"routes\":[{routes}],\"tops\":[{tops}],\"stands\":[{stands}]}}\n");
        std::fs::write(format!("{out}/{name}.json"), text).expect("written");
        println!("{name}");
    }
}
