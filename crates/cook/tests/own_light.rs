//! A material whose shader works its light out by itself: nothing is stored for it, and no shadow cuts its faces.

use ::cook::wspack::{Far, IDENTITY, Kind, Material, PackBuilder, ShaderModule, SurfaceUse};
use ::cook::{Options, cook as cook_pack};
use format::{PAGE_SIZE, Page, Shard, page_kind};

/// A wide floor with walls on it that throw their shadows across. `lit`: what the shader says of its light, 1 if it is
/// finished. Gives the floor's triangles in the finest shape, and the sun and sky of its points.
fn floor(lit: f32, own: Option<bool>) -> Result<(usize, Vec<[u8; 2]>), String> {
    floor_of("vec3f(0.3)", lit, own, None)
}
/// The same with the shader's colour, and the metres by which the floor is gone.
fn floor_of(color: &str, lit: f32, own: Option<bool>, gone: Option<f32>) -> Result<(usize, Vec<[u8; 2]>), String> {
    let mut b = PackBuilder::new("own", [-100.0, -1.0, -100.0, 100.0, 40.0, 100.0]);
    b.json.shaders.push(ShaderModule {
        name: "plain".into(),
        wgsl: format!("fn surface_plain(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {{ return Surface({color}, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, {lit:?}); }}"),
        hash: "plain".into(),
        nodes: 5,
        textures: 0,
        max_offset: 0.0,
        uses_extra: vec![],
        kinds: None,
        animated: false,
    });
    let base = b.json.materials[0].clone();
    let surface = Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] });
    b.json.materials.push(Material { name: "floor".into(), standard: None, surface, own_light: own, ..base });
    let quad = |p: [[f32; 3]; 4]| (p.to_vec(), vec![[0u32, 2, 1], [0, 3, 2]]);
    // (one that leaves has to be small beside the distance)
    let w = if gone.is_some() { 20.0 } else { 100.0 };
    let (p, t) = quad([[-w, 0.0, -w], [w, 0.0, -w], [w, 0.0, w], [-w, 0.0, w]]);
    let floor = b.mesh("floor", &p, &t, &[]);
    let floor = b.place(floor, 1, Kind::Static, &[IDENTITY]);
    if gone.is_some() {
        (b.json.instances[floor].far, b.json.instances[floor].gone) = (Some(Far::None), gone);
    }
    for i in 0..6 {
        let x = i as f32 * 30.0 - 80.0;
        let (p, t) = quad([[x, 20.0, -60.0], [x + 8.0, 20.0, -60.0], [x + 8.0, 20.0, 60.0], [x, 20.0, 60.0]]);
        let roof = b.mesh("roof", &p, &t, &[]);
        b.place(roof, 0, Kind::Static, &[IDENTITY]);
    }
    // Hills beside it: what leaves needs a zone that stays for longer.
    let pos: Vec<_> = (0..31 * 31).map(|i| [i % 31, i / 31]).map(|[x, z]| [40.0 + x as f32 * 2.0, 12.0 + ((x * 7 + z * 11) % 13) as f32, 40.0 + z as f32 * 2.0]).collect();
    let tris: Vec<_> = (0..30 * 30u32).map(|i| i / 30 * 31 + i % 30).flat_map(|a| [[a, a + 31, a + 32], [a, a + 32, a + 1]]).collect();
    let hills = b.mesh("hills", &pos, &tris, &[]);
    b.place(hills, 0, Kind::Static, &[IDENTITY]);
    let file = cook_pack(&b.finish(), &Options::default())?.file;
    let s = Shard::parse(&file).expect("shard");
    let bytes = s.decode_all_pages().expect("pages");
    let (mut triangles, mut light) = (0, vec![]);
    for (page, e) in bytes.as_chunks::<PAGE_SIZE>().0.iter().zip(s.tables.pages.iter()) {
        if e.kind != page_kind::GEOMETRY {
            continue;
        }
        let p = Page::parse(page).expect("page");
        for c in p.clusters.iter().filter(|c| c.source == format::NONE) {
            let points = &p.points[c.first_point as usize..][..c.point_count as usize];
            let high = |q: &format::point::Point| c.origin[1] + q.pos()[1] as f32 * 2f32.powi(-(c.grid_log2 as i32));
            if points.iter().any(|q| high(q) > 1.0) {
                continue;
            }
            triangles += c.triangle_count as usize;
            light.extend(points.iter().map(|q| q.light()));
        }
    }
    Ok((triangles, light))
}

#[test]
fn a_shader_with_its_own_light_has_none_stored_and_no_cuts_for_shadows() {
    let (cut, shaded) = floor(1.0, None).expect("cook");
    assert!(shaded.iter().any(|l| l[0] < 100) && shaded.iter().any(|l| l[0] > 200), "the roofs throw no shadow: {shaded:?}");
    let (whole, full) = floor(1.0, Some(true)).expect("cook");
    assert!(full.iter().all(|l| *l == [255, 255]), "light is stored: {full:?}");
    assert!(whole == 2 && cut > 4 * whole, "{whole} triangles with its own light, {cut} without");
}

#[test]
fn only_finished_light_can_be_its_own() {
    let said = floor(0.0, Some(true)).expect_err("the shader leaves its light to the engine");
    assert!(said.contains("'floor'") && said.contains("finished light"), "{said}");
}

#[test]
fn what_is_gone_before_the_baked_look_is_not_cut_for_its_colours() {
    let stripes = "vec3f(step(0.5, fract(p.pos.x * 0.02)))";
    let triangles = |own, gone| floor_of(stripes, 1.0, own, Some(gone)).expect("cook").0;
    let [late, early, shaded] = [triangles(Some(true), 400.0), triangles(Some(true), 160.0), triangles(None, 160.0)];
    assert_eq!(early, 2, "its own light, and gone by 160 m");
    assert!(late > 8 && shaded > 8, "{late} gone by 400 m, {shaded} with the zone's light");
}

/// The painted look has the zone's shade, as the page's own shadows give it close by: else a wall would turn pale from afar.
#[test]
fn a_shader_with_its_own_light_is_painted_in_the_shade_it_stands_in() {
    let mut b = PackBuilder::new("own", [-100.0, -1.0, -100.0, 100.0, 40.0, 100.0]);
    b.json.shaders.push(ShaderModule {
        name: "sunny".into(),
        wgsl: "fn surface_sunny(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(0.05 + 0.5 * p.sun), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }".into(),
        hash: "sunny".into(),
        nodes: 5,
        textures: 0,
        max_offset: 0.0,
        uses_extra: vec![],
        kinds: None,
        animated: false,
    });
    let base = b.json.materials[0].clone();
    let surface = Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] });
    b.json.materials.push(Material { name: "floor".into(), standard: None, surface, own_light: Some(true), ..base });
    let quad = |x: f32, y: f32, w: f32| (vec![[x - w, y, -w], [x + w, y, -w], [x + w, y, w], [x - w, y, w]], vec![[0u32, 2, 1], [0, 3, 2]]);
    for (name, x, y, w, material) in [("under", -50.0, 0.0, 4.0, 1), ("open", 50.0, 0.0, 4.0, 1), ("roof", -50.0, 5.0, 40.0, 0)] {
        let (p, t) = quad(x, y, w);
        let mesh = b.mesh(name, &p, &t, &[]);
        b.place(mesh, material, Kind::Static, &[IDENTITY]);
    }
    let file = cook_pack(&b.finish(), &Options::default()).expect("cook").file;
    let s = Shard::parse(&file).expect("shard");
    let bytes = s.decode_all_pages().expect("pages");
    let mut seen = [vec![], vec![]];
    for (page, _) in bytes.as_chunks::<PAGE_SIZE>().0.iter().zip(s.tables.pages.iter()).filter(|(_, e)| e.kind == page_kind::GEOMETRY) {
        let p = Page::parse(page).expect("page");
        for c in p.clusters.iter().filter(|c| c.source == format::NONE) {
            for q in &p.points[c.first_point as usize..][..c.point_count as usize] {
                let at: [f32; 3] = std::array::from_fn(|k| c.origin[k] + q.pos()[k] as f32 * 2f32.powi(-(c.grid_log2 as i32)));
                if at[1] < 1.0 {
                    assert_eq!(q.light(), [255, 255], "light is stored");
                    let [r, _, _, glow] = q.color().map(|v| (v as f32 / 255.0).powi(2));
                    seen[usize::from(at[0] > 0.0)].push(r * glow * 16.0);
                }
            }
        }
    }
    let [under, open] = seen;
    assert!(under.len() >= 4 && under.iter().all(|l| (l - 0.05).abs() < 0.02), "under the roof: {under:?}");
    assert!(open.len() >= 4 && open.iter().all(|l| (l - 0.55).abs() < 0.05), "in the open: {open:?}");
}

/// A stand-in is painted where it stands, as the thing is whose place it takes: a shader may go by its place, as a city's does for its lamps.
#[test]
fn a_stand_in_with_its_own_light_is_painted_at_its_place() {
    let mut b = PackBuilder::new("own", [-100.0, -1.0, -100.0, 100.0, 40.0, 100.0]);
    b.json.shaders.push(ShaderModule {
        name: "east".into(),
        wgsl: "fn surface_east(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(0.05 + 0.5 * step(0.0, p.pos.x - 40.0)), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }".into(),
        hash: "east".into(),
        nodes: 5,
        textures: 0,
        max_offset: 0.0,
        uses_extra: vec![],
        kinds: None,
        animated: false,
    });
    let base = b.json.materials[0].clone();
    let surface = Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] });
    b.json.materials.push(Material { name: "house".into(), standard: None, surface, own_light: Some(true), ..base });
    let (pos, tris) = (vec![[-8.0, 0.0, -8.0], [8.0, 0.0, -8.0], [8.0, 0.0, 8.0], [-8.0, 0.0, 8.0]], vec![[0u32, 2, 1], [0, 3, 2]]);
    let stands = [1.0, 0.0, 0.0, 50.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0];
    for name in ["house", "plain house"] {
        let mesh = b.mesh(name, &pos, &tris, &[]);
        let i = b.place(mesh, 1, Kind::Static, &[stands]);
        if name == "house" {
            (b.json.instances[i].far, b.json.instances[i].thin, b.json.instances[i].gone) = (Some(Far::None), Some(180.0), Some(225.0));
        } else {
            // (from 187 m on what stands once is part of the land's shape)
            (b.json.instances[i].starts, b.json.instances[i].shade) = (Some(180.0), Some(false));
        }
    }
    let hills: Vec<_> = (0..31 * 31).map(|i| [i % 31, i / 31]).map(|[x, z]| [40.0 + x as f32 * 2.0, 12.0 + ((x * 7 + z * 11) % 13) as f32, 40.0 + z as f32 * 2.0]).collect();
    let of: Vec<_> = (0..30 * 30u32).map(|i| i / 30 * 31 + i % 30).flat_map(|a| [[a, a + 31, a + 32], [a, a + 32, a + 1]]).collect();
    let hills = b.mesh("hills", &hills, &of, &[]);
    b.place(hills, 0, Kind::Static, &[IDENTITY]);
    let file = cook_pack(&b.finish(), &Options::default()).expect("cook").file;
    let s = Shard::parse(&file).expect("shard");
    let bytes = s.decode_all_pages().expect("pages");
    let mut seen = std::collections::BTreeMap::<u32, Vec<f32>>::new();
    for (page, _) in bytes.as_chunks::<PAGE_SIZE>().0.iter().zip(s.tables.pages.iter()).filter(|(_, e)| e.kind == page_kind::GEOMETRY) {
        let p = Page::parse(page).expect("page");
        for c in p.clusters.iter().filter(|c| c.source == format::NONE) {
            let model = s.tables.groups.get(c.group).expect("a group").model as u32;
            for q in &p.points[c.first_point as usize..][..c.point_count as usize] {
                let [r, _, _, glow] = q.color().map(|v| (v as f32 / 255.0).powi(2));
                if model > 0 {
                    seen.entry(model).or_default().push(r * glow * 16.0);
                }
            }
        }
    }
    assert_eq!(seen.len(), 2, "the house and what stands in for it: {seen:?}");
    assert!(seen.values().flatten().all(|l| (l - 0.55).abs() < 0.05), "painted for another place: {seen:?}");
}
