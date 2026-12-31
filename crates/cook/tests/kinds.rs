//! A shader may choose its picture by a number that each point carries. If the zone names that number, no triangle of any step
//! joins two of them, from the word in the pack to the pages of the finished file.

use ::cook::wspack::{IDENTITY, Kind, Material, PackBuilder, ShaderModule, SurfaceUse};
use ::cook::{Options, cook};
use format::zone::half;
use format::{NONE, PAGE_SIZE, Page, Shard, page_kind};

const SLABS: u32 = 96;
/// So many slabs in a row are of one kind, both ways: something inside a kind has to be left to simplify, or there is no
/// coarser step at all.
const FIELD: u32 = 6;

/// A floor of slabs of 1 m in one colour, of which every third field is of another kind. The second of a point's two numbers says so.
/// The first says something else and is the same everywhere. How many triangles there are and how many of them join two kinds,
/// in the finest step and in all coarser ones.
fn floor(kinds: Option<Vec<String>>) -> [[usize; 2]; 2] {
    let half_of = SLABS as f32 / 2.0;
    let mut b = PackBuilder::new("kinds", [-half_of, -5.0, -half_of, half_of, 30.0, half_of]);
    b.json.shaders.push(ShaderModule {
        name: "slabs".into(),
        wgsl: "fn surface_slabs(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(0.3 + 0.01 * p.extra.y), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }".into(),
        hash: "slabs".into(),
        nodes: 5,
        textures: 0,
        max_offset: 0.0,
        uses_extra: vec!["aFoot".into(), "aCode".into()],
        kinds,
        animated: false,
    });
    let base = b.json.materials[0].clone();
    let surface = Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] });
    b.json.materials.push(Material { name: "slabs".into(), standard: None, surface, own_light: Some(true), ..base });
    let (mut pos, mut tris, mut code) = (vec![], vec![], vec![]);
    for (x, z) in (0..SLABS).flat_map(|z| (0..SLABS).map(move |x| (x, z))) {
        let n = pos.len() as u32;
        // Each has corners of its own, so where two of a kind meet they are the same and elsewhere they aren't.
        pos.extend([[0, 0], [1, 0], [0, 1], [1, 1]].map(|[i, k]| [(x + i) as f32 - half_of, 0.0, (z + k) as f32 - half_of]));
        tris.extend([[n, n + 2, n + 3], [n, n + 3, n + 1]]);
        code.extend([if (x / FIELD + z / FIELD).is_multiple_of(3) { 9.0 } else { 3.0 }; 4]);
    }
    let mesh = b.mesh("floor", &pos, &tris, &[]);
    b.extra(mesh, "aFoot", &vec![1.0; pos.len()]);
    b.extra(mesh, "aCode", &code);
    b.place(mesh, 1, Kind::Static, &[IDENTITY]);
    let file = cook(&b.finish(), &Options::default()).expect("cooks").file;
    let shard = Shard::parse(&file).expect("shard");
    let pages = shard.decode_all_pages().expect("pages");
    let mut words = vec![0u128; pages.len() / 16];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words).copy_from_slice(&pages);
    let page = |i: usize| &bytemuck::cast_slice::<u128, u8>(&words)[i * PAGE_SIZE..][..PAGE_SIZE];
    let mut out = [[0; 2]; 2];
    for (i, e) in shard.tables.pages.iter().enumerate().filter(|(_, e)| e.kind == page_kind::GEOMETRY && e.near_page != NONE) {
        let p = Page::parse(page(i)).expect("page");
        let near = Page::parse_near(page(e.near_page as usize)).expect("near page");
        for c in p.clusters.iter().filter(|c| c.material != format::BAKED) {
            let step = &mut out[usize::from(c.source != NONE)];
            for t in &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                let says = [t[0], t[1], t[2]].map(|v| half::decode(near[c.first_point as usize + v as usize].extra[1]));
                assert!(says.iter().all(|v| [3.0, 9.0].contains(v)), "a point says {says:?}");
                step[0] += 1;
                step[1] += usize::from(says.iter().any(|v| *v != says[0]));
            }
        }
    }
    out
}

#[test]
fn no_step_of_a_zone_joins_two_kinds_that_its_shader_names() {
    let (silent, named) = (floor(None), floor(Some(vec!["aCode".into()])));
    println!("triangles and how many join two kinds, finest step and coarser ones: {silent:?} if nobody names them, {named:?} if the shader does");
    assert!(silent[1][1] > 0, "no coarser step joins any before either, so this tests nothing: {silent:?}");
    assert!(named[1][0] > 0, "there is no coarser step to look at: {named:?}");
    assert_eq!([named[0][1], named[1][1]], [0, 0], "triangles join two kinds: {named:?}");
}
