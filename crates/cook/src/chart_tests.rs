//! One neon sign and one lit wall, painted by made-up shaders, so no graphics card is needed.

use super::*;
use crate::wspack::PackBuilder;

const SIGN: u32 = 0;
const WALL: u32 = 1;
const PLAIN: u32 = 2;
const CLOTH: u32 = 3;
const GLASS: u32 = 4;

struct Fake {
    /// The sign's colour depends on where it stands.
    places: bool,
}

fn wave(v: f32) -> f32 {
    (v.fract() + 1.0).fract()
}

impl Paint for Fake {
    fn alpha(&self, material: u32) -> (Alpha, f32) {
        match material {
            CLOTH => (Alpha::Mask, 0.5),
            GLASS => (Alpha::Blend, 0.5),
            _ => (Alpha::Opaque, 0.5),
        }
    }
    fn unlit(&self, material: u32) -> bool {
        material != PLAIN
    }
    fn run(&self, spots: &[Texel]) -> Result<Vec<SpotOut>> {
        Ok(spots
            .iter()
            .map(|t| {
                let uv = t.spot.uv;
                let (color, alpha) = match t.material {
                    // Strokes 0.45 m wide, 0.9 m apart, brighter than white on nearly black.
                    SIGN => {
                        let on = wave(uv.x / 0.9) < 0.5 && uv.y > 0.4 && uv.y < 2.6;
                        let c = if on { Vec3::new(3.0, 0.3, 0.9) } else { Vec3::new(0.02, 0.01, 0.03) };
                        let moved = if self.places { t.spot.origin.x / 100.0 } else { 0.0 };
                        (c.lerp(Vec3::new(0.1, 2.0, 0.2), moved), 1.0)
                    }
                    // A window in each 2.4 x 3 m, one in three lit.
                    WALL => {
                        let cell = Vec2::new(uv.x / 2.4, uv.y / 3.0);
                        let lit = wave((cell.x.floor() * 0.37 + cell.y.floor() * 0.61).sin() * 91.7) < 0.33;
                        let (x, y) = (wave(cell.x), wave(cell.y));
                        let pane = x > 0.25 && x < 0.75 && y > 0.3 && y < 0.8;
                        (match (pane, lit) {
                            (true, true) => Vec3::new(1.2, 0.8, 0.35),
                            (true, false) => Vec3::new(0.02, 0.03, 0.06),
                            _ => Vec3::new(0.06, 0.05, 0.1),
                        }, 1.0)
                    }
                    CLOTH => (
                        if wave(uv.x / 4.0) < 0.5 { Vec3::X } else { Vec3::Y },
                        f32::from(wave(uv.y / 2.0) < 0.5),
                    ),
                    _ => (Vec3::splat(0.4), 1.0),
                };
                SpotOut { color: color.to_array(), lit: 1.0, glow: [0.0; 3], alpha }
            })
            .collect())
    }
}

#[derive(Default)]
struct Shape {
    points: Vec<Spot>,
    tris: Vec<[u32; 3]>,
    materials: Vec<u32>,
}

impl Shape {
    /// A rectangle of `nx` x `ny` pieces, with uv in metres.
    fn sheet(&mut self, material: u32, at: Vec3, x: Vec3, y: Vec3, [nx, ny]: [u32; 2]) {
        let first = self.points.len() as u32;
        for j in 0..=ny {
            for i in 0..=nx {
                let (u, v) = (i as f32 / nx as f32, j as f32 / ny as f32);
                self.points.push(Spot {
                    pos: at + x * u + y * v,
                    normal: x.cross(y).normalize(),
                    uv: Vec2::new(u * x.length(), v * y.length()),
                    uv_size: 1.0,
                    color: Vec4::ONE,
                    extra: Vec4::ZERO,
                    light: [1.0, 1.0],
                    space: 0,
                    size: 1.0,
                    origin: Vec3::ZERO,
                });
            }
        }
        for j in 0..ny {
            for i in 0..nx {
                let a = first + j * (nx + 1) + i;
                let (b, c, d) = (a + 1, a + nx + 1, a + nx + 2);
                self.tris.extend([[a, b, d], [a, d, c]]);
                self.materials.extend([material; 2]);
            }
        }
    }
    fn sign_and_wall() -> Self {
        let mut s = Self::default();
        s.sheet(SIGN, Vec3::new(5.0, 10.0, 0.0), Vec3::X * 8.0, Vec3::Y * 3.0, [1, 1]);
        s.sheet(WALL, Vec3::new(0.0, 0.0, -1.0), Vec3::X * 24.0, Vec3::Y * 40.0, [6, 10]);
        s.sheet(PLAIN, Vec3::ZERO, Vec3::Z * 50.0, Vec3::X * 50.0, [4, 4]);
        s
    }
    fn chart(&self, paint: &Fake, others: usize) -> Charts {
        self.chart_with(paint, others, &Options::default())
    }
    fn chart_with(&self, paint: &Fake, others: usize, o: &Options) -> Charts {
        let spots: Vec<Texel> = self
            .points
            .iter()
            .enumerate()
            .map(|(i, &spot)| {
                let t = self.tris.iter().position(|t| t.contains(&(i as u32))).expect("used");
                Texel {
                    material: self.materials[t],
                    spot,
                    ddx_uv: Vec2::X,
                    ddy_uv: Vec2::Y,
                    ddx_pos: Vec3::X,
                    ddy_pos: Vec3::Y,
                    view: spot.normal,
                    dist: 400.0,
                    time: 0.0,
                    seed: 0.5,
                }
            })
            .collect();
        let looks: Vec<Look> = paint
            .run(&spots)
            .expect("looks")
            .iter()
            .zip(&spots)
            .map(|(r, t)| r.look(paint.unlit(t.material)))
            .collect();
        let other = |k: usize| {
            let move_by = Vec3::X * (k + 1) as f32 * 10.0;
            self.points.iter().map(|&s| Spot { pos: s.pos + move_by, origin: move_by, ..s }).collect()
        };
        charts(
            &Input {
                points: &self.points,
                looks: &looks,
                tris: &self.tris,
                materials: &self.materials,
                others,
                other: &other,
            },
            paint,
            &zones(),
            o,
        )
        .expect("charts")
    }
}

fn zones() -> Vec<Space> {
    let mut zones = PackBuilder::new("charts", [0.0; 6]).json.spaces;
    assert!(!zones.is_empty(), "a new pack has a space");
    zones[0].fog.density = 0.0;
    zones[0].exposure = 1.0;
    zones
}

/// Reads a mip the way the graphics card does, through the file's own coordinates.
fn read(a: &Atlas, picture: usize, mip: usize, uv: Vec2) -> Vec3 {
    a.pictures[picture].bilinear(mip, 0, uv).truncate() * a.scale
}

/// Compares what an atlas shows with the shader, all over a chart. Returns the share of
/// places more than 25 of 255 off, and brightness over what it should be.
fn compare(s: &Shape, c: &Charts, paint: &Fake, material: u32, mip: usize, decoded: Option<&Picture>) -> (f32, f32) {
    let z = &zones()[0];
    let (mut bad, mut all, mut have, mut want) = (0, 0, 0.0, 0.0);
    for (i, t) in s.tris.iter().enumerate().filter(|(i, _)| s.materials[*i] == material) {
        let a = &c.atlases[c.atlas[i] as usize];
        let uv = c.uv[i].map(|v| Vec2::new(v[0] as f32, v[1] as f32) / 65535.0);
        let v = t.map(|v| s.points[v as usize]);
        for n in 0..400 {
            let (mut b, mut w) = ((n as f32 * 0.7549).fract(), (n as f32 * 0.5698).fract());
            if b + w > 1.0 {
                (b, w) = (1.0 - b, 1.0 - w);
            }
            let k = [1.0 - b - w, b, w];
            // Two pixels at 240 m are a quarter of a metre wide.
            let mut truth = Vec3::ZERO;
            for (x, y) in [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] {
                let mut spot = v[0];
                spot.uv = v[0].uv * k[0] + v[1].uv * k[1] + v[2].uv * k[2] + Vec2::new(x, y) * JUDGED / 4.0;
                let texel = Texel {
                    material,
                    spot,
                    ddx_uv: Vec2::ZERO,
                    ddy_uv: Vec2::ZERO,
                    ddx_pos: Vec3::ZERO,
                    ddy_pos: Vec3::ZERO,
                    view: Vec3::Z,
                    dist: 400.0,
                    time: 0.0,
                    seed: 0.5,
                };
                truth += Vec3::from(paint.run(&[texel]).expect("run")[0].color) / 4.0;
            }
            // How far the atlas moves in a metre of the surface.
            let (d, f) = (v[1].uv - v[0].uv, v[2].uv - v[0].uv);
            let (e, g) = (uv[1] - uv[0], uv[2] - uv[0]);
            let two = d.perp_dot(f);
            let (right, up) = ((e * f.y - g * d.y) / two, (g * d.x - e * f.x) / two);
            let at = uv[0] * k[0] + uv[1] * k[1] + uv[2] * k[2];
            let mut got = Vec3::ZERO;
            for (x, y) in [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] {
                let at = at + (right * x + up * y) * JUDGED / 4.0;
                got += match decoded {
                    Some(p) => p.bilinear(mip, 0, at).truncate() * a.scale,
                    None => read(a, 0, mip, at),
                } / 4.0;
            }
            bad += usize::from((shown(got, z) - shown(truth, z)).abs().max_element() > 25.0);
            all += 1;
            have += brightness(got);
            want += brightness(truth);
        }
    }
    (bad as f32 / all as f32, have / want)
}

#[test]
fn a_sign_and_a_wall_get_pictures_and_plain_ground_does_not() {
    let (s, paint) = (Shape::sign_and_wall(), Fake { places: false });
    let c = s.chart(&paint, 0);
    println!("{:#?}", c.report);
    for (i, &m) in s.materials.iter().enumerate() {
        let none = c.uv[i] == [[0; 2]; 3];
        assert_eq!(c.atlas[i] == NONE, m == PLAIN, "triangle {i} of material {m}");
        assert_eq!(none, m == PLAIN, "no chart, no coordinates");
        assert!(none || c.uv[i].iter().all(|v| *v != [0, 0]), "0, 0 means no chart");
    }
    assert!(c.report.before > 0.1, "points were wrong: {}", c.report.before);
    for m in [SIGN, WALL] {
        let (bad, bright) = compare(&s, &c, &paint, m, 0, None);
        println!("material {m}: {:.1} % off, brightness {bright:.3}", bad * 100.0);
        assert!((bright - 1.0).abs() < 0.02, "material {m}: brightness {bright}");
    }
    assert!((c.report.drift - 1.0).abs() < 0.03, "brightness {}", c.report.drift);
}

#[test]
fn finer_pictures_are_closer() {
    let (s, paint) = (Shape::sign_and_wall(), Fake { places: false });
    for m in [SIGN, WALL] {
        let mut last = 1.0;
        for size in [0.5, 0.25, 0.125] {
            let o = Options { sizes: vec![size], good: 1.0, ..Default::default() };
            let c = s.chart_with(&paint, 0, &o);
            if c.atlas[s.materials.iter().position(|&x| x == m).expect("there")] == NONE {
                println!("material {m} at {size}: refused");
                continue;
            }
            let (bad, bright) = compare(&s, &c, &paint, m, 0, None);
            println!("material {m} at {size}: {:.1} % off, brightness {bright:.3}", bad * 100.0);
            assert!(bad < last, "material {m} at {size}: {bad} after {last}");
            last = bad;
        }
    }
}

/// Each island is one plain colour. If a mip read anywhere in it shows another one, a
/// neighbour or the empty space leaks in.
#[test]
fn neighbours_never_leak_in() {
    struct Coats;
    impl Paint for Coats {
        fn alpha(&self, _: u32) -> (Alpha, f32) {
            (Alpha::Opaque, 0.5)
        }
        fn unlit(&self, _: u32) -> bool {
            true
        }
        fn run(&self, spots: &[Texel]) -> Result<Vec<SpotOut>> {
            Ok(spots
                .iter()
                .map(|t| SpotOut { color: coat(t.material).to_array(), lit: 1.0, ..Default::default() })
                .collect())
        }
    }
    fn coat(m: u32) -> Vec3 {
        Vec3::new((m % 3) as f32, (m % 5) as f32 / 2.0, (m % 7) as f32 / 3.0) + 0.05
    }
    let mut s = Shape::default();
    for m in 0..40u32 {
        let size = Vec2::new(1.3 + (m * 7 % 11) as f32, 1.1 + (m * 5 % 9) as f32);
        let turn = m as f32 * 0.7;
        let x = Vec3::new(turn.cos(), 0.0, turn.sin());
        s.sheet(m, Vec3::X * 30.0 * m as f32, x * size.x, Vec3::Y * size.y, [2, 1]);
    }
    let looks = vec![Look::default(); s.points.len()];
    let input = Input {
        points: &s.points,
        looks: &looks,
        tris: &s.tris,
        materials: &s.materials,
        others: 0,
        other: &|_| vec![],
    };
    let o = Options { sizes: vec![0.25], ..Default::default() };
    let c = charts(&input, &Coats, &zones(), &o).expect("charts");
    println!("{:?}", c.report);
    let mut islands = 0;
    for (i, uv) in c.uv.iter().enumerate() {
        let a = &c.atlases[c.atlas[i] as usize];
        let uv = uv.map(|v| Vec2::new(v[0] as f32, v[1] as f32) / 65535.0);
        for n in 0..=20 {
            for k in 0..=20 - n {
                let w = [n as f32 / 20.0, k as f32 / 20.0, (20 - n - k) as f32 / 20.0];
                let at = uv[0] * w[0] + uv[1] * w[1] + uv[2] * w[2];
                for mip in 0..MIPS {
                    let off = read(a, 0, mip, at) - coat(s.materials[i]);
                    assert!(off.abs().max_element() < 0.01, "triangle {i}, mip {mip}: off by {off}");
                }
            }
        }
        islands += 1;
    }
    assert_eq!(islands, 160);
}

#[test]
fn compressed_tiles_still_show_the_picture() {
    let (s, paint) = (Shape::sign_and_wall(), Fake { places: false });
    let c = s.chart(&paint, 0);
    assert_eq!(c.atlases.len(), 1);
    let from = &c.atlases[0].pictures[0].mips[0];
    assert!(from.w.is_multiple_of(4) && from.h.is_multiple_of(4));
    let mut texels = vec![Vec4::ZERO; from.w * from.h];
    for by in 0..from.h / 4 {
        for bx in 0..from.w / 4 {
            let block = std::array::from_fn(|i| {
                let t = from.texels[(by * 4 + i / 4) * from.w + bx * 4 + i % 4];
                [to_srgb(t.x), to_srgb(t.y), to_srgb(t.z), t.w].map(|v| (v.clamp(0.0, 1.0) * 255.0).round() as u8)
            });
            let four = astc_decode::Footprint::new(4, 4);
            astc_decode::astc_decode_block(&crate::astc::encode(&block), four, |x, y, c| {
                let v = c.map(|v| crate::texture::from_srgb(v as f32 / 255.0));
                texels[(by * 4 + y as usize) * from.w + bx * 4 + x as usize] = Vec4::new(v[0], v[1], v[2], c[3] as f32 / 255.0);
            });
        }
    }
    let mips = vec![Mip { w: from.w, h: from.h, texels }];
    let decoded = Picture { mips, repeat: false, srgb: true, layers: 1, exact: false, whole: false, placed: None };
    for m in [SIGN, WALL] {
        let (plain, _) = compare(&s, &c, &paint, m, 0, None);
        let (packed, bright) = compare(&s, &c, &paint, m, 0, Some(&decoded));
        println!("material {m}: {:.1} % off, compressed {:.1} %, brightness {bright:.3}", plain * 100.0, packed * 100.0);
        assert!(packed < plain + 0.02, "material {m}: {packed} after {plain}");
        assert!((bright - 1.0).abs() < 0.03, "material {m}: brightness {bright}");
    }
}

#[test]
fn a_mask_keeps_its_colour_and_its_holes() {
    let mut s = Shape::default();
    s.sheet(CLOTH, Vec3::ZERO, Vec3::X * 16.0, Vec3::Y * 8.0, [2, 2]);
    s.sheet(GLASS, Vec3::Z * 9.0, Vec3::X * 16.0, Vec3::Y * 8.0, [2, 2]);
    let o = Options { sizes: vec![0.25], ..Default::default() };
    let c = s.chart_with(&Fake { places: false }, 0, &o);
    let (mut holes, mut cloth) = (0, 0);
    for (i, uv) in c.uv.iter().enumerate() {
        assert_eq!(c.atlas[i] == NONE, s.materials[i] == GLASS, "see-through things keep their points");
        if c.atlas[i] == NONE {
            continue;
        }
        let a = &c.atlases[c.atlas[i] as usize];
        let uv = uv.map(|v| Vec2::new(v[0] as f32, v[1] as f32) / 65535.0);
        let v = s.tris[i].map(|v| s.points[v as usize].uv);
        // 0 in the middle of a stripe, a half where two meet.
        let edge = |v: f32, m: f32| ((v / m * 2.0).fract() - 0.5).abs();
        for n in 0..100 {
            let (b, w) = ((n / 10) as f32 / 20.0, (n % 10) as f32 / 20.0);
            let at = v[0] * (1.0 - b - w) + v[1] * b + v[2] * w;
            let t = a.pictures[0].bilinear(0, 0, uv[0] * (1.0 - b - w) + uv[1] * b + uv[2] * w);
            if edge(at.y, 2.0) < 0.1 {
                let want = f32::from(wave(at.y / 2.0) < 0.5);
                assert!((t.w - want).abs() < 0.01, "coverage {} for {want} at {at}", t.w);
                (holes, cloth) = (holes + usize::from(want == 0.0), cloth + usize::from(want == 1.0));
            }
            if edge(at.x, 4.0) < 0.3 {
                let c = t.truncate() * a.scale;
                assert!((c.x + c.y - 1.0).abs() < 0.02, "holes must not darken the cloth: {c}");
            }
        }
    }
    println!("{holes} holes, {cloth} places with cloth");
    assert!(holes > 20 && cloth > 20);
}

#[test]
fn placements_share_a_picture_only_if_they_look_alike() {
    let mut s = Shape::default();
    s.sheet(SIGN, Vec3::ZERO, Vec3::X * 8.0, Vec3::Y * 3.0, [1, 1]);
    let alike = s.chart(&Fake { places: false }, 20);
    assert_eq!(alike.atlases[0].pictures.len(), 1);
    let few = s.chart(&Fake { places: true }, 5);
    assert_eq!(few.atlases[0].pictures.len(), 6, "one for each");
    let green = few.atlases[0].pictures.iter().map(|p| p.average().y).collect::<Vec<_>>();
    assert!(green.windows(2).all(|w| w[0] < w[1]), "each its own: {green:?}");
    let many = s.chart(&Fake { places: true }, 20);
    assert!(many.atlases.is_empty() && many.atlas.iter().all(|&a| a == NONE));
    assert!(many.uv.iter().all(|u| *u == [[0; 2]; 3]));
    assert_eq!(many.report.notes.len(), 1);
}

/// A ramp that winds round twice lies on top of itself when it is laid flat.
#[test]
fn a_winding_ramp_is_cut_where_it_overlaps() {
    let mut s = Shape::default();
    let step = |k: u32| {
        let a = k as f32 * 0.2;
        let up = Vec3::Y * k as f32 * 0.2;
        (Vec3::new(a.cos(), 0.0, -a.sin()) * 6.0 + up, Vec3::new(a.cos(), 0.0, -a.sin()) * 9.0 + up)
    };
    for k in 0..64 {
        let ((a, b), (c, d)) = (step(k), step(k + 1));
        let first = s.points.len() as u32;
        s.sheet(SIGN, a, b - a, c - a, [1, 1]);
        s.points[first as usize + 2].pos = c;
        s.points[first as usize + 3].pos = d;
    }
    let looks = vec![Look::default(); s.points.len()];
    let input = Input {
        points: &s.points,
        looks: &looks,
        tris: &s.tris,
        materials: &s.materials,
        others: 0,
        other: &|_| vec![],
    };
    let list = islands(&input, &vec![true; s.tris.len()], &Options::default());
    let mut seen = vec![0; s.tris.len()];
    for i in &list {
        assert!(overlapping(&input, i).is_empty(), "an island on top of itself");
        i.tris.iter().for_each(|&t| seen[t as usize] += 1);
    }
    assert!(seen.iter().all(|&n| n == 1), "each triangle in one island");
    println!("{} islands of {} triangles", list.len(), s.tris.len());
    assert!(list.len() > 1 && list.len() <= 6, "{} islands", list.len());
}

#[test]
fn the_same_bytes_with_any_number_of_threads() {
    let s = Shape::sign_and_wall();
    let bytes = |threads: usize| {
        let pool = rayon::ThreadPoolBuilder::new().num_threads(threads).build().expect("pool");
        pool.install(|| {
            let c = s.chart(&Fake { places: false }, 0);
            let mut h = blake3::Hasher::new();
            h.update(bytemuck::cast_slice(&c.uv));
            h.update(bytemuck::cast_slice(&c.atlas));
            for m in c.atlases.iter().flat_map(|a| &a.pictures).flat_map(|p| &p.mips) {
                h.update(bytemuck::cast_slice(&m.texels));
            }
            (h.finalize(), c.report)
        })
    };
    assert_eq!(bytes(1), bytes(5));
}

#[test]
fn boxes_never_touch_and_never_stick_out() {
    let boxes: Vec<[usize; 2]> =
        (0..500).map(|i| [12 + i * 37 % 200 / 4 * 4, 12 + i * 53 % 90 / 4 * 4]).collect();
    let most = 600;
    let p = pack(&boxes, most);
    let mut taken: Vec<Vec<bool>> = p.sizes.iter().map(|s| vec![false; s[0] * s[1]]).collect();
    for (b, (atlas, at)) in boxes.iter().zip(&p.at) {
        let s = p.sizes[*atlas as usize];
        assert!(s[0] <= most && s[1] <= most);
        assert!(at[0] + b[0] <= s[0] && at[1] + b[1] <= s[1]);
        for y in at[1]..at[1] + b[1] {
            for x in at[0]..at[0] + b[0] {
                assert!(!std::mem::replace(&mut taken[*atlas as usize][y * s[0] + x], true));
            }
        }
    }
    let area: usize = boxes.iter().map(|b| b[0] * b[1]).sum();
    let all: usize = p.sizes.iter().map(|s| s[0] * s[1]).sum();
    println!("{} atlases, {:.0} % filled", p.sizes.len(), area as f32 / all as f32 * 100.0);
    assert!(area as f32 / all as f32 > 0.8);
}
