//! Smoke and flames are squares folded to a line, which only their shader opens. Nothing of them may get lost.

use ::cook::prove::Prover;
use ::cook::wspack::{Alpha, Far, IDENTITY, Kind, Material, PackBuilder, ShaderModule, SurfaceUse};
use ::cook::{Options, cook};
use format::types::page_kind;

/// Folded squares in a pack, and what became of them.
struct Found {
    /// Triangles of the material in the file, each with the error at which its group ends.
    ends: Vec<f32>,
    report: String,
}

/// `open` is how many metres wide and high the squares are at rest; at 0 each is folded to an upright line of 1 m.
fn cooked(alpha: Alpha, corners_differ: bool, open: f32, options: &Options) -> Found {
    let mut b = PackBuilder::new("puffs", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let n = 24u32;
    let (mut pos, mut tris) = (Vec::new(), Vec::new());
    for (x, z) in (0..=n).flat_map(|z| (0..=n).map(move |x| (x, z))) {
        let at = |v: u32| (v as f32 / n as f32 - 0.5) * 500.0;
        pos.push([at(x), ((x * 7 + z * 3) % 5) as f32 * 0.8, at(z)]);
        if x < n && z < n {
            let a = z * (n + 1) + x;
            tris.extend([[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]);
        }
    }
    let land = b.mesh("land", &pos, &tris, &vec![[0.3, 0.5, 0.2, 1.0]; pos.len()]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    b.json.shaders.push(ShaderModule {
        name: "puff".into(),
        wgsl: "fn move_puff(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(v.col.r - 0.5, 0.0, 0.0); }
fn surface_puff(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(p.col.rgb, 0.5, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }".into(),
        hash: "puff".into(),
        nodes: 10,
        textures: 0,
        max_offset: 1.0,
        uses_extra: vec![],
        kinds: None,
        animated: false,
    });
    let surface = Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] });
    let look = Material { name: "smoke".into(), alpha, standard: None, surface, ..b.json.materials[0].clone() };
    b.json.materials.push(look);
    let puffs = |b: &mut PackBuilder, name: &str, at: &[[f32; 3]]| {
        let (mut pos, mut tris, mut col) = (vec![], vec![], vec![]);
        for p in at {
            let first = pos.len() as u32;
            for (side, up) in [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)] {
                pos.push([p[0] + side * open, p[1] + if open > 0.0 { up * open } else { up }, p[2]]);
                col.push([if corners_differ { side } else { 0.5 }, 0.5, 0.5, 1.0]);
            }
            tris.extend([[first, first + 1, first + 2], [first, first + 2, first + 3]]);
        }
        b.mesh(name, &pos, &tris, &col)
    };
    // All over the zone in one shape, as copies that merge, and as copies that leave.
    let all: Vec<[f32; 3]> = (0..400).map(|i| [(i % 20) as f32 * 24.0 - 230.0, 6.0, (i / 20) as f32 * 24.0 - 230.0]).collect();
    let whole = puffs(&mut b, "whole", &all);
    b.place(whole, 1, Kind::Static, &[IDENTITY]);
    let few = puffs(&mut b, "few", &[[0.0, 0.0, 0.0], [0.3, 0.2, 0.0], [0.0, 0.4, 0.3]]);
    let at: Vec<[f32; 12]> = (0..60)
        .map(|i| [1., 0., 0., (i % 10) as f32 * 40.0 - 200.0, 0., 1., 0., 9.0, 0., 0., 1., (i / 10) as f32 * 40.0 - 100.0])
        .collect();
    b.place(few, 1, Kind::Rock, &at);
    let i = b.place(few, 1, Kind::Static, &at.iter().map(|t| { let mut t = *t; t[7] = 15.0; t }).collect::<Vec<_>>());
    (b.json.instances[i].far, b.json.instances[i].gone) = (Some(Far::None), Some(250.0));

    let out = cook(&b.finish(), options).expect("cook");
    Prover::new(&out.file).and_then(|mut p| p.run(20, 5)).expect("no crack");
    let shard = format::Shard::parse(&out.file).expect("file");
    let groups: Vec<format::Group> = shard.tables.groups.iter().copied().collect();
    let pages = shard.decode_all_pages().expect("pages");
    let mut ends = vec![];
    for (page, e) in pages.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(shard.tables.pages.iter()) {
        if e.kind != page_kind::GEOMETRY {
            continue;
        }
        let page = format::Page::parse(page).expect("page");
        for c in page.clusters.iter().filter(|c| c.material == 1) {
            let first = c.first_triangle as usize;
            for t in &page.triangles[first..][..c.triangle_count as usize] {
                let [p, q, r] = [t[0], t[1], t[2]].map(|v| page.points[c.first_point as usize + v as usize]);
                // The grid's step is 1/64 m or finer, so this leaves room for rounding only.
                let wide = [p, q, r].iter().map(|v| v.pos()[0].abs_diff(p.pos()[0])).max().unwrap_or(0) as f32;
                assert!(wide * 2f32.powi(-i32::from(c.grid_log2)) <= open * 1.5, "it is folded, not opened");
                assert!(t[0] != t[1] && t[1] != t[2] && t[2] != t[0], "corners of their own");
                ends.push(groups[c.group as usize].error);
            }
        }
    }
    Found { ends, report: out.report.text }
}

#[test]
fn folded_triangles_stay_until_no_shader_runs() {
    // The last ones are folded to 1 cm: they have some area at rest, and must close before they end.
    for (alpha, rounded, open) in [(Alpha::Blend, false, 0.0), (Alpha::Add, false, 0.0), (Alpha::Blend, true, 0.0), (Alpha::Blend, false, 0.01), (Alpha::Add, true, 0.01)] {
        let found = cooked(alpha, true, open, &Options { rounded, ..Default::default() });
        // Once in the file each: 800 in one shape, and 6 in each of two models. No step has fewer.
        assert_eq!(found.ends.len(), 800 + 6 + 6, "{alpha:?}, rounded {rounded}, {open} m open");
        // The engine runs shaders up to 240 m.
        assert!(found.ends.iter().all(|e| *e * format::lod::K_OVER_LIMIT > 240.0), "{:?}", found.ends);
        assert!(!found.report.contains("can't open them"), "{}", found.report);
    }
}

#[test]
fn elsewhere_they_still_go() {
    assert_eq!(cooked(Alpha::Opaque, true, 0.0, &Options::default()).ends.len(), 0);
}

#[test]
fn a_puff_that_nothing_can_open_is_named() {
    let found = cooked(Alpha::Blend, false, 0.0, &Options::default());
    assert!(found.ends.is_empty());
    assert!(found.report.lines().any(|w| w.contains("'smoke'") && w.contains("can't open them")), "{}", found.report);
}
