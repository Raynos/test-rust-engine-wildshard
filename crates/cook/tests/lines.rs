//! A shader draws lines far thinner than its surface has points. From afar one colour for each point stands for them.

use ::cook::wspack::{IDENTITY, Kind, Material, PackBuilder, ShaderModule, SurfaceUse};
use ::cook::{Options, cook};
use format::point::decode_channel;

/// Lines 12 cm wide, one every 2 m, on ground that has a point about every metre.
const LINES: &str = "fn surface_lines(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let off = abs(fract(p.pos.x * 0.5) - 0.5) * 2.0;
  return Surface(vec3f(select(0.1, 0.9, off < 0.06)), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0);
}";
const SHARE: f32 = 0.06;

/// Pine Hollow's floor has rings of glowing sap. A point that fell on one gave its whole light to all the triangles round
/// it, and those between the rings had none: pale patches, and no trace of rings.
#[test]
fn a_thin_line_doesnt_paint_all_that_is_round_a_point() {
    let mut b = PackBuilder::new("lines", [-100.0, 0.0, -100.0, 100.0, 40.0, 100.0]);
    b.json.shaders.push(ShaderModule {
        name: "lines".into(),
        wgsl: LINES.into(),
        hash: "lines".into(),
        nodes: 10,
        textures: 0,
        max_offset: 0.0,
        uses_extra: vec![],
        animated: false,
    });
    let look = Material {
        name: "lines".into(),
        standard: None,
        surface: Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] }),
        ..b.json.materials[0].clone()
    };
    b.json.materials.push(look);
    let n = 60u32;
    let (mut pos, mut tris) = (Vec::new(), Vec::new());
    for (x, z) in (0..=n).flat_map(|z| (0..=n).map(move |x| (x, z))) {
        // Points off the lines' own steps, and bumps, or the ground would be joined into a few faces.
        let off = |v: u32| ((v * 37 + 11) % 17) as f32 / 17.0 - 0.5;
        let at = |v: u32, by: f32| v as f32 - n as f32 / 2.0 + by * 0.6;
        pos.push([at(x, off(x + 5 * z)), off(3 * x + 7 * z) * 0.5, at(z, off(7 * x + z))]);
        if x < n && z < n {
            let a = z * (n + 1) + x;
            tris.extend([[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]);
        }
    }
    let ground = b.mesh("ground", &pos, &tris, &[]);
    b.place(ground, 1, Kind::Static, &[IDENTITY]);
    let file = cook(&b.finish(), &Options::default()).expect("cook").file;
    let shard = format::Shard::parse(&file).expect("file");
    let pages = shard.decode_all_pages().expect("pages");
    // In the finest step, which has the points of the mesh.
    let mut seen = Vec::new();
    for (page, e) in pages.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(shard.tables.pages.iter()) {
        if e.kind != format::page_kind::GEOMETRY {
            continue;
        }
        let page = format::Page::parse(page).expect("page");
        let own = page.clusters.iter().filter(|c| shard.materials.get(c.material as usize).is_some_and(|m| m.shader != format::NONE));
        seen.extend(own.flat_map(|c| &page.points[c.first_point as usize..][..c.point_count as usize]).map(|p| decode_channel(p.color()[0])));
    }
    let mean = seen.iter().sum::<f32>() / seen.len() as f32;
    let brightest = seen.iter().copied().fold(0.0, f32::max);
    let many = seen.iter().filter(|&&v| v > 0.5).count();
    println!("{} points: mean {mean:.3}, brightest {brightest:.3}, {many} over 0.5", seen.len());
    assert!(seen.len() > 3_000, "{} points", seen.len());
    assert!((mean - (0.1 + 0.8 * SHARE)).abs() < 0.03, "the mean is {mean}");
    assert!(many == 0, "{many} points are painted with a line, the brightest {brightest}");
}
