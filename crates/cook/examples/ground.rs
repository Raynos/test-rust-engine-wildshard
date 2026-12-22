//! A cooked zone from far away, with the points' own colours and with the picture of its ground:
//!   cargo run --release -p cook --example ground -- <file.wshard> <out folder> <top|low>:<km>...
//! `top` looks straight down on one zone, `low` over a grid of it from 2 km up. It draws the zone's own shape at
//! the detail that belongs to the distance, 16 samples a pixel, without fog. Copies of models are left out.
use format::point::{decode_channel, decode_glow, decode_normal};
use format::types::*;
use format::{BAKED, NONE, Page, Shard, lod};
use glam::{Mat3, Vec2, Vec3};
use rayon::prelude::*;

struct P { pos: Vec3, nrm: Vec3, color: Vec3, glow: f32, light: Vec2, ground: f32 }
struct C { baked: bool, tier: f32, group: u32, source: u32, flags: u32, space: u8, own: Vec<P>, to: Vec<P>, tris: Vec<[u8; 3]> }
type Mips = Vec<(usize, Vec<Vec3>)>;

fn mips(s: &Shard) -> Option<Mips> {
    let g = s.ground?;
    let (t, tiles) = (&s.textures[g.texture as usize], s.decode_all_tiles().expect("tiles"));
    Some((0..t.mips as usize).map(|k| {
        let m = &s.texture_mips[t.first_mip as usize + k];
        let n = m.width as usize;
        let mut out = vec![Vec3::ZERO; n * n];
        for tile in 0..(m.tiles_x * m.tiles_y) as usize {
            let bytes = &tiles[(m.first_tile as usize + tile) * format::PAGE_SIZE..][..format::PAGE_SIZE];
            for (b, block) in bytes.as_chunks::<16>().0.iter().enumerate() {
                astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                    let at = [b % 32 * 4 + x as usize, b / 32 * 4 + y as usize];
                    let useful = |v: usize, t: usize| (4..124).contains(&v).then(|| t * 120 + v - 4).filter(|v| *v < n);
                    if let (Some(x), Some(y)) = (useful(at[0], tile % m.tiles_x as usize), useful(at[1], tile / m.tiles_x as usize)) {
                        out[y * n + x] = Vec3::from([c[0], c[1], c[2]].map(|v| cook::texture::from_srgb(v as f32 / 255.0)));
                    }
                });
            }
        }
        (n, out)
    }).collect())
}

fn step(a: [f32; 2], d: f32) -> f32 { let t = ((d - a[0]) / (a[1] - a[0])).clamp(0.0, 1.0); t * t * (3.0 - 2.0 * t) }
fn sample(m: &Mips, x: f32, z: f32, d: f32) -> Vec3 {
    let at = |k: usize| cook::ground::smooth(&m[k].1, m[k].0, [x, z].map(|v| (v / GROUND_CELL + 0.5) * m[k].0 as f32));
    at(0).lerp(at(1), step(GROUND_BANDS[1], d)).lerp(at(2), step(GROUND_BANDS[2], d))
}

/// Straight from a pack, without cooking it: its picture, and what counts as ground in white.
fn pack(file: &[u8], out: &str) {
    use cook::{ground::Ground, look::Looks, scene, texture::Pictures, wspack::Pack};
    let pack = Pack::read(file).expect("pack");
    let pictures = Pictures::new(&pack).expect("pictures");
    let looks = Looks::new(&pack, &pictures).expect("looks");
    let (src, sets) = (scene::sources(&pack).expect("meshes"), scene::sets(&pack).expect("sets"));
    let start = std::time::Instant::now();
    let Some(g) = Ground::find(&pack, &src, &sets, &looks) else { return println!("{}: no picture, {:.2?}", pack.json.zone.slug, start.elapsed()) };
    let found = start.elapsed();
    let p = g.paint(&pack, &src, &sets, &looks).expect("painted");
    println!("{}: {:.1}% ground, found in {found:.2?}, painted by {:.2?}", pack.json.zone.slug, g.share * 100.0, start.elapsed());
    write(&format!("{out}/{}-ground.ppm", pack.json.zone.slug), 240, 240, p.mips[0].iter().map(|c| c.to_array().map(cook::texture::to_srgb)));
    write(&format!("{out}/{}-inside.ppm", pack.json.zone.slug), 960, 960, g.inside().iter().map(|v| [*v; 3]));
}
fn write(path: &str, w: usize, h: usize, texels: impl Iterator<Item = [f32; 3]>) {
    let mut ppm = format!("P6 {w} {h} 255\n").into_bytes();
    ppm.extend(texels.flatten().map(|v| (v * 255.0).round() as u8));
    std::fs::write(path, ppm).expect("written");
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&args[0]).expect("file");
    if args[0].ends_with(".wspack") { return pack(&file, &args[1]) }
    let s = Shard::parse(&file).expect("shard");
    let pages = s.decode_all_pages().expect("pages");
    let mut list = Vec::new();
    let (mut points, mut off, mut worst, mut grounds) = (0u64, 0u64, 0f32, 0u64);
    for (page, entry) in pages.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(s.tables.pages.iter()) {
        if entry.kind != page_kind::GEOMETRY || s.tables.groups.get(entry.first_group).expect("group").model != 0 { continue }
        let p = Page::parse(page).expect("page");
        for c in p.clusters {
            let baked = c.material == BAKED && c.flags & cluster_flags::HAS_UV == 0;
            let read = |q: &format::Point, at: [f32; 3]| {
                let col = q.color();
                P {
                    pos: Vec3::from([0, 1, 2].map(|k| c.origin[k] + at[k] * 2f32.powi(-(c.grid_log2 as i32)))),
                    nrm: Vec3::from(decode_normal(q.normal())),
                    color: Vec3::from([col[0], col[1], col[2]].map(decode_channel)),
                    glow: decode_glow(col[3]),
                    light: Vec2::from(q.light().map(|v| v as f32 / 255.0)),
                    ground: if baked { c.uv_offset[0] + q.uv()[0] as f32 * 2f32.powi(-(c.uv_log2[0] as i32)) } else { 0.0 },
                }
            };
            let own: Vec<_> = p.points[c.first_point as usize..][..c.point_count as usize].iter().collect();
            let to = own.iter().map(|q| { let t = &p.points[q.target() as usize]; read(t, t.pos().map(|v| v as f32)) }).collect();
            let tris = p.triangles[c.first_triangle as usize..][..c.triangle_count as usize].iter().map(|t| [t[0], t[1], t[2]]).collect();
            list.push(C { baked, tier: s.tables.groups.get(c.group).map_or(0.0, |g| g.error), group: c.group, source: c.source, flags: c.flags, space: c.space, own: own.iter().map(|q| read(q, q.pos().map(|v| v as f32))).collect(), to, tris });
        }
    }
    // At the end of a morph every point must weigh what a point of the coarser form weighs in that place.
    let mut coarse: std::collections::HashMap<(u32, [u32; 3]), Vec<f32>> = Default::default();
    for c in &list { if c.source != NONE { for p in &c.own { coarse.entry((c.source, p.pos.to_array().map(f32::to_bits))).or_default().push(p.ground) } } }
    for c in &list { for (p, t) in c.own.iter().zip(&c.to) {
        grounds += (p.ground > 0.0) as u64;
        let Some(l) = coarse.get(&(c.group, t.pos.to_array().map(f32::to_bits))) else { continue };
        let d = l.iter().map(|w| (w - t.ground).abs()).fold(f32::INFINITY, f32::min);
        points += 1; off += (d > 1.5 / 4096.0) as u64; worst = worst.max(d);
    } }
    println!("{points} points checked at the end of their morph: {off} weigh something else than the coarser form, by {worst:.3} at most; {grounds} points are ground");
    let (mut n, mut lost, mut most, mut area_off, mut area) = (0, 0, 0f32, 0f32, 0f32);
    for c in list.iter().filter(|c| c.baked) { for t in &c.tris {
        let q = t.map(|i| &c.to[i as usize]);
        let size = (q[1].pos - q[0].pos).cross(q[2].pos - q[0].pos).length() / 2.0;
        if size < 1e-4 { continue }
        for p in q {
            let Some(l) = coarse.get(&(c.group, p.pos.to_array().map(f32::to_bits))) else { continue };
            let d = l.iter().map(|w| (w - p.ground).abs()).fold(f32::INFINITY, f32::min);
            n += 1; area += size / 3.0; most = most.max(d);
            if d > 1.5 / 4096.0 { lost += 1; area_off += size / 3.0; if lost < 6 { println!("  {:?} {} against {l:?}, group {} error {}", p.pos, p.ground, c.group, c.tier) } }
        }
    } }
    println!("corners of baked triangles that keep an area: {n}, {lost} off by {most} at most, {:.4}% of the area", area_off / area * 100.0);
    let mut by: std::collections::BTreeMap<(bool, u32), (u64, u64, f32, f32)> = Default::default();
    for c in &list { for (p, t) in c.own.iter().zip(&c.to) {
        let e = by.entry((c.baked, if c.tier > 1e6 { 1e9f32 } else { 2f32.powf(c.tier.max(1e-3).log2().floor()) }.to_bits())).or_default();
        e.0 += 1; e.2 = e.2.max(p.ground).max(t.ground);
        let Some(l) = coarse.get(&(c.group, t.pos.to_array().map(f32::to_bits))) else { continue };
        let d = l.iter().map(|w| (w - t.ground).abs()).fold(f32::INFINITY, f32::min);
        if d > 1.5 / 4096.0 { e.1 += 1; e.3 = e.3.max(d) }
    } }
    for ((b, t), e) in by { println!("  baked {b}, error {:.3}: {} points, {} off by {:.3} at most, heaviest {:.3}", f32::from_bits(t), e.0, e.1, e.3, e.2) }
    let picture = mips(&s);
    println!("ground: {:?}", s.ground.map(|g| (g.share, g.average)));
    let groups: Vec<_> = s.tables.groups.iter().collect();
    for view in &args[2..] {
        let (kind, km) = view.split_once(':').expect("kind:km");
        let d = km.parse::<f32>().expect("km") * 1000.0;
        // As the engine sees it: 1,964 rows at 60 degrees.
        let focal = 1_700.9f32;
        let low = kind == "low";
        let (w, h, half) = if low { (1500usize, 520usize, 9i32) } else { let n = (focal * GROUND_CELL / d).ceil() as usize; (n, n, 0) };
        let eye = if low { let y = 2000f32.min(d * 0.5); Vec3::new(0.0, y, (d * d - y * y).sqrt()) } else { Vec3::new(0.0, d, 0.0) };
        let fwd = (-eye).normalize();
        let right = Vec3::X;
        let view = Mat3::from_cols(right, right.cross(fwd), fwd).transpose();
        const SS: usize = 4;
        let (sw, sh) = (w * SS, h * SS);
        let mut depth = vec![0f32; sw * sh];
        let mut out = [vec![Vec3::ZERO; sw * sh], vec![Vec3::ZERO; sw * sh]];
        let mut drawn = 0usize;
        for cell in (-half..=half).flat_map(|z| (-half..=half).map(move |x| Vec3::new(x as f32, 0.0, z as f32) * GROUND_CELL)) {
            if low && (cell - eye).dot(fwd) < 1000.0 { continue }
            let weight: Vec<f32> = groups.iter().map(|g| lod::weight(lod::screen_error(g.error, lod::distance(g.sphere, (eye - cell).to_array()), lod::K_OVER_LIMIT))).collect();
            let shown: Vec<&C> = list.iter().filter(|c| weight[c.group as usize] > 0.0 && (c.source == NONE || weight[c.source as usize] == 0.0) && c.flags & cluster_flags::ADD == 0).collect();
            // Rows of the picture in bands, so that bands can be drawn side by side.
            let sets: Vec<_> = shown.par_iter().map(|c| {
                let m = 1.0 - weight[c.group as usize];
                c.own.iter().zip(&c.to).map(|(a, b)| {
                    let pos = a.pos.lerp(b.pos, m);
                    let v = view * (pos + cell - eye);
                    let at = Vec2::new(v.x, -v.y) * (focal * SS as f32 / v.z) + Vec2::new(sw as f32, sh as f32) / 2.0;
                    (at, 1.0 / v.z, P { pos, nrm: a.nrm.lerp(b.nrm, m), color: a.color.lerp(b.color, m), glow: a.glow + (b.glow - a.glow) * m, light: a.light.lerp(b.light, m), ground: a.ground + (b.ground - a.ground) * m })
                }).collect::<Vec<_>>()
            }).collect();
            for (c, v) in shown.iter().zip(&sets) {
                let space = &s.spaces[c.space as usize];
                let sun = Vec3::from_slice(&space.sun_dir[..3]);
                for t in &c.tris {
                    let q = t.map(|i| &v[i as usize]);
                    let (a, b, e) = (q[0].0, q[1].0, q[2].0);
                    let whole = (b - a).perp_dot(e - a);
                    if whole == 0.0 || !whole.is_finite() || (whole < 0.0 && c.flags & cluster_flags::DOUBLE_SIDED == 0) { continue }
                    drawn += 1;
                    let (lo, hi) = (a.min(b).min(e).max(Vec2::ZERO), a.max(b).max(e).min(Vec2::new(sw as f32, sh as f32) - 1.0));
                    for y in lo.y.ceil() as i32..=hi.y.floor() as i32 { for x in lo.x.ceil() as i32..=hi.x.floor() as i32 {
                        let p = Vec2::new(x as f32, y as f32);
                        let (u, k) = ((p - a).perp_dot(e - a) / whole, (b - a).perp_dot(p - a) / whole);
                        if u < 0.0 || k < 0.0 || u + k > 1.0 { continue }
                        let iz = q[0].1 * (1.0 - u - k) + q[1].1 * u + q[2].1 * k;
                        let i = y as usize * sw + x as usize;
                        if iz <= depth[i] { continue }
                        depth[i] = iz;
                        let r = [(1.0 - u - k) * q[0].1 / iz, u * q[1].1 / iz, k * q[2].1 / iz];
                        let mix = |f: &dyn Fn(&P) -> Vec3| f(&q[0].2) * r[0] + f(&q[1].2) * r[1] + f(&q[2].2) * r[2];
                        let (color, pos, more) = (mix(&|p| p.color), mix(&|p| p.pos), mix(&|p| Vec3::new(p.light.x, p.light.y, p.ground)));
                        let glow = mix(&|p| Vec3::splat(p.glow)).x;
                        let mut n = mix(&|p| p.nrm).normalize_or(Vec3::Y);
                        if c.flags & cluster_flags::FLAT != 0 { n = (q[1].2.pos - q[0].2.pos).cross(q[2].2.pos - q[0].2.pos).normalize_or(Vec3::Y) }
                        if n.dot(eye - cell - pos) < 0.0 { n = -n }
                        let far = (eye - cell - pos).length();
                        for (mode, out) in out.iter_mut().enumerate() {
                            let unlit = c.flags & cluster_flags::UNLIT != 0;
                            let (mut c0, mut own) = (if unlit { Vec3::ZERO } else { color }, color * glow);
                            let mut lamp = Vec3::ZERO;
                            if mode == 1 && let Some(m) = &picture {
                                let share = more.z * step(GROUND_BANDS[0], far);
                                let g = sample(m, pos.x, pos.z, far);
                                if unlit { own *= 1.0 - share; lamp = g * share * Vec3::from(s.ground.expect("record").light) } else { c0 = c0.lerp(g, share) }
                            }
                            let v3 = |v: &[f32; 4]| Vec3::from_slice(&v[..3]);
                            let light = v3(&space.amb_down).lerp(v3(&space.amb_up), n.y * 0.5 + 0.5) * more.y + v3(&space.sun_col) * more.x * n.dot(sun).max(0.0);
                            let v = (c0 * light / std::f32::consts::PI + own + lamp) * space.sun_col[3];
                            out[i] = Vec3::ONE - (-v * 1.4).exp();
                        }
                    } }
                }
            }
        }
        println!("{kind} {km} km: {w} x {h}, {drawn} triangles");
        for (name, out) in ["points", "picture"].iter().zip(&out) {
            let mut ppm = format!("P6 {w} {h} 255\n").into_bytes();
            for i in 0..w * h {
                let sum: Vec3 = (0..SS * SS).map(|k| out[(i / w * SS + k / SS) * sw + i % w * SS + k % SS]).sum::<Vec3>() / (SS * SS) as f32;
                ppm.extend(sum.to_array().map(|v| (cook::texture::to_srgb(v) * 255.0).round() as u8));
            }
            std::fs::write(format!("{}/{kind}-{km}-{name}.ppm", args[1]), ppm).expect("written");
        }
    }
    if let Some(m) = &picture { for (n, t) in m {
        let mut ppm = format!("P6 {n} {n} 255\n").into_bytes();
        ppm.extend(t.iter().flat_map(|c| c.to_array()).map(|v| (cook::texture::to_srgb(v) * 255.0).round() as u8));
        std::fs::write(format!("{}/ground-{n}.ppm", args[1]), ppm).expect("written");
    } }
}
