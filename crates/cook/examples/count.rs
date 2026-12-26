//! `count <zone file> <height> <ex ey ez ax ay az>..`: plants of each field in view by step, and triangles with all steps, with two, with two up to 60 m.
use format::zone::ZoneFile;
use format::{PAGE_SIZE, Page};
use glam::{Vec2, Vec3};

fn aligned(b: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; b.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..b.len()].copy_from_slice(b);
    words
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let bytes = std::fs::read(&args[0])?;
    let lines: f32 = args[1].parse()?;
    let v: Vec<f32> = args[2..].iter().map(|s| s.parse().unwrap()).collect();
    let words = aligned(&bytes);
    let z =
        ZoneFile::read(&bytemuck::cast_slice(&words)[..bytes.len()]).map_err(|e| e.to_string())?;
    let parts = z.parts().map_err(|e| e.to_string())?;
    let fw = aligned(&parts.fields);
    let f = format::field::Fields::parse(
        &bytemuck::cast_slice(&fw)[..parts.fields.len()],
        u32::MAX,
        u32::MAX,
    )?;
    let raw = f.unpack_pages(u32::MAX, u32::MAX)?;
    let pw = aligned(&raw);
    let pages: &[u8] = bytemuck::cast_slice(&pw);
    let tris: Vec<usize> = f
        .shapes
        .iter()
        .map(|w| {
            let p = Page::parse(&pages[w.page as usize * PAGE_SIZE..][..PAGE_SIZE]).unwrap();
            p.clusters
                .iter()
                .skip(w.first_cluster.into())
                .take(w.clusters.into())
                .map(|c| c.triangle_count as usize)
                .sum()
        })
        .collect();
    let z = 115.0 * lines / 800.0;
    for e in v.chunks_exact(6) {
        let (eye, at) = (Vec3::from_slice(e), Vec3::from_slice(&e[3..]));
        let fwd = (at - eye).normalize();
        let right = fwd.cross(Vec3::Y).normalize();
        let up = right.cross(fwd);
        let ty = 30f32.to_radians().tan();
        let tx = ty * 16.0 / 9.0;
        let mut sum = [0usize; 4];
        println!("eye {eye}, {lines} lines");
        for (n, r) in f.rows.iter().enumerate() {
            let map = f.unpack_map(n)?;
            let mut by = [0usize; 3];
            let mut t = [0usize; 3];
            let many = r.plants();
            let range = |p: f32| {
                ((p - r.reach) / 8.0).floor() as i32..=((p + r.reach) / 8.0).floor() as i32
            };
            for tile_z in range(eye.z) {
                for tile_x in range(eye.x) {
                    let start = r.start([tile_x, tile_z]);
                    for i in 0..many {
                        let p = r.plant(start, i, many);
                        let part = Vec2::new(p.at[0] as f32, p.at[1] as f32) * (8.0 / 4294967296.0);
                        let flat = Vec2::new(tile_x as f32, tile_z as f32) * 8.0 + part;
                        let on = (flat - Vec2::from(r.origin)) / r.step;
                        if on.x < 0.0
                            || on.y < 0.0
                            || on.x >= (r.w - 1) as f32
                            || on.y >= (r.h - 1) as f32
                        {
                            continue;
                        }
                        let (x, y) = (on.x as usize, on.y as usize);
                        let (a, b) = (on.x.fract(), on.y.fract());
                        let w = [(1.0 - a) * (1.0 - b), a * (1.0 - b), (1.0 - a) * b, a * b];
                        let s = [(0, 0), (1, 0), (0, 1), (1, 1)]
                            .map(|(i, j)| map[(y + j) * r.w as usize + x + i]);
                        let mix = |g: fn(&format::field::Sample) -> f32| {
                            s.iter().zip(w).map(|(s, w)| g(s) * w).sum::<f32>()
                        };
                        if p.chance >= mix(|s| s.density as f32 / 255.0) {
                            continue;
                        }
                        let h = r.height[0] + r.height[1] / 65535.0 * mix(|s| s.height as f32);
                        let d = Vec3::new(flat.x, h, flat.y) - eye;
                        let far = d.length();
                        if r.thin(far).grown(p.rank) <= 0.0 {
                            continue;
                        }
                        let (fz, fx, fy) = (d.dot(fwd), d.dot(right), d.dot(up));
                        if fz < -0.5 || fx.abs() > fz * tx + 1.0 || fy.abs() > fz * ty + 1.0 {
                            continue;
                        }
                        let tall = if r.flags & 1 != 0 {
                            mix(|s| s.tall as f32 / 255.0)
                        } else {
                            p.tall
                        };
                        let size = r.size[0] + (r.size[1] - r.size[0]) * tall;
                        let shape = (r.first_shape + p.shape * r.steps) as usize;
                        let pick = |most: usize| {
                            (1..most).fold(0, |c, s| {
                                if f.shapes[shape + s].error * size * z * (0.8 + 0.4 * p.tall) < far
                                {
                                    s
                                } else {
                                    c
                                }
                            })
                        };
                        let all = pick(r.steps as usize);
                        let two = if n < 5 { pick(2) } else { all };
                        let sixty = if n < 5 && far < 60.0 * (0.8 + 0.4 * p.tall) {
                            two
                        } else {
                            all
                        };
                        by[all] += 1;
                        for (t, s) in t.iter_mut().zip([all, two, sixty]) {
                            *t += tris[shape + s];
                        }
                    }
                }
            }
            let plants = by.iter().sum::<usize>();
            if plants > 0 {
                println!(
                    "  field {n:2}: whole to {:.0} m of {:.0}, plants by step {by:?}, triangles {t:?}",
                    r.reach / 8.0,
                    r.reach
                );
            }
            for k in 0..3 {
                sum[k] += t[k];
            }
            sum[3] += plants;
        }
        println!(
            "  all: {} plants, triangles today {}, second step {}, to 60 m {}",
            sum[3], sum[0], sum[1], sum[2]
        );
    }
    Ok(())
}
