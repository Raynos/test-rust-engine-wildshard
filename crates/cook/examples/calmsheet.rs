//! calmsheet <out folder> <small zone file>...: each zone's far record as it is, the new one in the zone's colour and in its own
//! colours, and the zone itself, from 600 m and from 2 km (three times as large).
#[path = "../src/calm.rs"]
#[allow(dead_code)]
mod calm;
use calm::{Seen, calm, cut};
use format::{point::{decode_channel, decode_normal}, world::{FarRecord, unpack_far_triangle}, zone::ZoneFile};
use glam::Vec3;
use rayon::prelude::*;
const W: usize = 640;
const H: usize = 300;
const F: usize = 3;

fn record(r: &FarRecord) -> Vec<Seen> {
    r.triangles().iter().map(|&t| {
        let q = unpack_far_triangle(t).0.map(|v| r.points()[v as usize]);
        Seen { at: q.map(|p| Vec3::from(r.position(&p))), color: q.map(|p| Vec3::from([0, 1, 2].map(|k| decode_channel(p.color()[k])))),
            light: [0, 1].map(|k| q.iter().map(|p| p.light()[k] as f32 / 255.0).sum::<f32>() / 3.0), ground: 0.0, moves: false, leaves: false }
    }).collect()
}
/// The picture, and which pixels aren't sky.
fn paint(all: &[Seen], smooth: Option<&FarRecord>, eye: Vec3, zoom: f32) -> (Vec<[u8; 3]>, Vec<bool>) {
    let front = (Vec3::new(0.0, eye.y, 0.0) - eye).normalize();
    let right = front.cross(Vec3::Y).normalize();
    let up = right.cross(front);
    let (w, h) = (W * F, H * F);
    let f = 0.866 * 720.0 * F as f32 * zoom * 0.62;
    let sun = Vec3::new(0.45, 0.7, 0.55).normalize();
    let (mut depth, mut color) = (vec![f32::MAX; w * h], vec![Vec3::new(0.36, 0.52, 0.74); w * h]);
    for (i, t) in all.iter().enumerate() {
        let q = t.at.map(|v| v - eye).map(|v| Vec3::new(v.dot(right), v.dot(up), v.dot(front)));
        if q.iter().any(|v| v.z < 1.0) { continue }
        let s = q.map(|v| [w as f32 / 2.0 + f * v.x / v.z, h as f32 * 0.62 - f * v.y / v.z]);
        let n = (t.at[1] - t.at[0]).cross(t.at[2] - t.at[0]).normalize_or(Vec3::Y);
        let area = (s[1][0] - s[0][0]) * (s[2][1] - s[0][1]) - (s[1][1] - s[0][1]) * (s[2][0] - s[0][0]);
        // The page shows a record's triangles from the front only.
        if area.abs() < 1e-6 || smooth.is_some() && area > 0.0 { continue }
        let ns = smooth.map(|r| unpack_far_triangle(r.triangles()[i]).0.map(|v| Vec3::from(decode_normal(r.points()[v as usize].normal()))));
        let lo = |k: usize| s.iter().map(|v| v[k]).fold(f32::MAX, f32::min).floor().max(0.0) as usize;
        let hi = |k: usize, most: usize| (s.iter().map(|v| v[k]).fold(f32::MIN, f32::max).ceil().max(0.0) as usize).min(most);
        for y in lo(1)..hi(1, h) { for x in lo(0)..hi(0, w) {
            let (px, py) = (x as f32 + 0.5, y as f32 + 0.5);
            let e = |a: usize, b: usize| ((s[b][0] - s[a][0]) * (py - s[a][1]) - (s[b][1] - s[a][1]) * (px - s[a][0])) / area;
            let l = [e(1, 2), e(2, 0), e(0, 1)];
            if l.iter().any(|l| *l < 0.0) { continue }
            let away = 1.0 / (0..3).map(|k| l[k] / q[k].z).sum::<f32>();
            if away < depth[y * w + x] {
                depth[y * w + x] = away;
                let mut m = ns.map_or(n, |ns| (ns[0] * l[0] + ns[1] * l[1] + ns[2] * l[2]).normalize_or(Vec3::Y));
                if ns.is_none() && m.dot(eye - t.at[0]) < 0.0 { m = -m }
                let c = t.color[0] * l[0] + t.color[1] * l[1] + t.color[2] * l[2];
                let lit = c * (Vec3::new(2.6, 2.4, 2.0) * t.light[0] * m.dot(sun).max(0.0) + Vec3::new(0.55, 0.65, 0.8) * (0.3 + 0.7 * t.light[1]) * (0.65 + 0.35 * m.y));
                let haze = 1.0 - (-away / 4500.0).exp();
                color[y * w + x] = lit.lerp(Vec3::new(0.42, 0.55, 0.72), haze);
            }
        } }
    }
    let out = (0..W * H).map(|i| {
        let (x, y) = (i % W * F, i / W * F);
        let c = (0..F * F).map(|j| color[(y + j / F) * w + x + j % F]).sum::<Vec3>() / (F * F) as f32;
        c.to_array().map(|v| (v.clamp(0.0, 1.0).powf(1.0 / 2.2) * 255.0) as u8)
    }).collect();
    (out, depth.iter().map(|d| *d < f32::MAX).collect())
}
fn save(name: String, p: &[[u8; 3]]) {
    let mut out = format!("P6 {W} {H} 255\n").into_bytes();
    out.extend(p.as_flattened());
    std::fs::write(name, out).unwrap();
}
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let cap: Option<usize> = std::env::var("MOST").ok().and_then(|v| v.parse().ok());
    let lines: Vec<String> = a[1..].par_iter().map(|path| {
        let name = std::path::Path::new(path).file_stem().unwrap().to_string_lossy().to_string();
        let file = std::fs::read(path).unwrap();
        let mut room = vec![0u128; file.len().div_ceil(16)];
        bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..file.len()].copy_from_slice(&file);
        let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&room)[..file.len()]).unwrap();
        let old = z.look.far;
        let most = cap.unwrap_or(old.header.triangle_count as usize);
        let start = std::time::Instant::now();
        let made = [false, true].map(|own| calm(&z, &old, most, own));
        let took = start.elapsed().as_secs_f32() / 2.0;
        let mut line = format!("{name}: was {} points {} triangles; ", old.header.point_count, old.header.triangle_count);
        let ground = z.look.far.points().iter().map(|p| Vec3::from(z.look.far.position(p))).filter(|p| p.x.abs().max(p.z.abs()) > 280.0).map(|p| p.y).fold(f32::MIN, f32::max);
        let real = [cut(&z, 0.35, true).unwrap(), cut(&z, 1.2, true).unwrap()];
        for (j, (away, zoom)) in [(600.0, 1.0f32), (2000.0, 3.0)].into_iter().enumerate() {
            let eye = Vec3::new(away * 0.5, ground + 45.0, away * 0.866);
            let (pic, there) = paint(&real[j], None, eye, zoom);
            save(format!("{}/{name}-{j}-real.ppm", a[0]), &pic);
            let mut told = vec![];
            for (k, r) in [Some(&old), made[0].as_ref().ok().map(|m| &m.0), made[1].as_ref().ok().map(|m| &m.0)].into_iter().enumerate() {
                let Some(r) = r else { continue };
                let (pic, is) = paint(&record(r), Some(r), eye, zoom);
                save(format!("{}/{name}-{j}-{}.ppm", a[0], ["old", "new", "own"][k]), &pic);
                let (over, less, n) = is.iter().zip(&there).fold((0, 0, 0), |s, (a, b)| (s.0 + (*a && !*b) as usize, s.1 + (!*a && *b) as usize, s.2 + *b as usize));
                told.push(format!("{} {:.1}% beyond, {:.1}% missing", ["old", "new", "own"][k], over as f64 / n as f64 * 100.0, less as f64 / n as f64 * 100.0));
            }
            line += &format!("\n   {away} m: {}", told[..told.len().min(2)].join("; "));
        }
        match &made[0] { Ok(m) => line += &format!("\n   {:?}, {took:.1} s", m.1), Err(e) => line += &format!("\n   NOT MADE: {e}") }
        line
    }).collect();
    lines.iter().for_each(|l| println!("{l}"));
}
