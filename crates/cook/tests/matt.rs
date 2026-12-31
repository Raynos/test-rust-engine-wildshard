//! A matt shader: the mark goes from the author's text to every cluster of it, near and far, of the zone's own shape, of
//! loose leaves and of a field's plants, and to nothing else.

use ::cook::wspack::{Field, IDENTITY, Kind, Leaves, Material, PackBuilder, ShaderModule, Side, SurfaceUse};
use ::cook::{Options, cook, levels};
use format::far::{MATT, MATT_LEAVES, finish, matt_text};
use format::{BAKED, PAGE_SIZE, Page, Shard, cluster_flags::LOOSE};

/// Hills in two strips along x, crowns of loose cards over them, and a field. Of the two shaders the first is finished as
/// `land` says, on the left, or as `leaves` says, on crowns and field. 0 for no word about it.
fn zone(land: u32, leaves: u32) -> Result<Vec<u8>, String> {
    cooked(land, leaves, true)
}

fn cooked(land: u32, leaves: u32, rounded: bool) -> Result<Vec<u8>, String> {
    let mut b = PackBuilder::new("matt", [-250.0, -40.0, -250.0, 250.0, 90.0, 250.0]);
    let base = b.json.materials[0].clone();
    for (i, name) in ["dull", "shiny", "leaf"].into_iter().enumerate() {
        let own = format!("fn surface_{name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {{ return Surface(p.col.rgb, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }}");
        let wgsl = match [land, 0, leaves][i] { 0 => own, n => format!("{own}\n{}", matt_text(name, n)) };
        b.json.shaders.push(ShaderModule { name: name.into(), wgsl, hash: name.into(), nodes: 10, textures: 0, max_offset: 0.0, uses_extra: vec![], kinds: None, animated: false });
        let surface = Some(SurfaceUse { shader: i, params: vec![], textures: vec![] });
        b.json.materials.push(Material { name: name.into(), standard: None, surface, side: Side::Double, ..base.clone() });
    }
    let n = 96u32;
    for half in 0..2u32 {
        let (mut pos, mut tris) = (vec![], vec![]);
        for (x, z) in (0..=n).flat_map(|z| (0..=n / 2).map(move |x| (x, z))) {
            let [px, pz] = [x + half * n / 2, z].map(|v| (v as f32 / n as f32 - 0.5) * 500.0);
            pos.push([px, 25.0 * ((px * 0.05).sin() + (pz * 0.041).cos()), pz]);
            if x < n / 2 && z < n {
                let (a, w) = (z * (n / 2 + 1) + x, n / 2 + 1);
                tris.extend([[a, a + w, a + w + 1], [a, a + w + 1, a + 1]]);
            }
        }
        let mesh = b.mesh("half", &pos, &tris, &vec![[0.5, 0.3, 0.2, 1.0]; pos.len()]);
        b.place(mesh, half as usize + 1, Kind::Static, &[IDENTITY]);
    }
    let (mut pos, mut tris) = (vec![], vec![]);
    for i in 0..480u32 {
        let at = |k: f32| ((i as f32) * k).sin() * 3.0;
        pos.extend([[-0.2, 0.0, 0.0], [0.0, 0.0, -0.2], [0.2, 0.0, 0.0], [0.0, 0.1, 0.2]].map(|p| [at(1.0) + p[0], 8.0 + at(1.7) + p[1], at(2.6) + p[2]]));
        tris.extend([[0, 1, 2], [0, 2, 3]].map(|t: [u32; 3]| t.map(|v| v + i * 4)));
    }
    let crown = b.mesh("crown", &pos, &tris, &vec![[0.1, 0.4, 0.05, 1.0]; pos.len()]);
    b.json.meshes[crown].leaves = Some(Leaves { each: 2, steps: vec![(480, 1.0), (240, 1.4), (120, 2.0)] });
    let places: Vec<[f32; 12]> = (0..30).map(|i| [1.0, 0.0, 0.0, (i % 6) as f32 * 60.0 - 150.0, 0.0, 1.0, 0.0, 60.0, 0.0, 0.0, 1.0, (i / 6) as f32 * 60.0 - 120.0]).collect();
    b.place(crown, 3, Kind::Tree, &places);
    let blade = b.mesh("blade", &[[-0.01, 0.0, 0.0], [0.01, 0.0, 0.0], [0.0, 1.0, 0.1]], &[[0, 1, 2]], &[[0.2, 0.5, 0.1, 1.0]; 3]);
    let height = b.floats(&[[60.0f32]; 16]);
    let mut density = b.texels(&[[255; 4]; 4]);
    density.n = 16;
    b.json.fields.push(Field { name: "grass".into(), meshes: vec![blade], material: 3, space: 0, origin: [0.0; 2], step: 1.0, w: 4, h: 4, height, density, tint: None, tall: None, per_m2: 12.0, size: [0.25, 1.3], upright: 0.0, reach: 110.0, casts: None });
    cook(&b.finish(), &Options { rounded, ..Default::default() }).map(|c| c.file).map_err(|e| e.to_string())
}

/// The flags of all clusters in these pages.
fn flags_in(pages: &[u8]) -> Vec<(u16, u32)> {
    let mut words = vec![0u128; pages.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(pages);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    let pages = bytes.as_chunks::<PAGE_SIZE>().0.iter().filter_map(|p| Page::parse(p).ok());
    pages.flat_map(|p| p.clusters.iter().map(|c| (c.material, c.flags)).collect::<Vec<_>>()).collect()
}

#[test]
fn every_cluster_says_how_its_shader_is_finished() {
    let file = zone(19, MATT).expect("cook");
    let (steps, _) = levels::read(&file).unwrap();
    let [mut dull, mut shiny, mut leaves] = [0; 3];
    for l in &steps {
        if l.flags & LOOSE != 0 {
            assert_eq!(finish(l.flags), MATT, "leaves up to {} m", l.to);
            leaves += 1;
        } else if l.model == 0 {
            let x = l.tris.iter().flatten().map(|p| p.x);
            let (lo, hi) = x.fold((f32::MAX, f32::MIN), |(l, h), x| (l.min(x), h.max(x)));
            // Crowns end in the zone's own shape, and have their own finish wherever they stand.
            let high = l.tris.iter().flatten().any(|p| p.y > 51.0);
            if high { continue; }
            assert!(hi < 8.0 || lo > -8.0, "one cluster holds both, from {lo} to {hi} m");
            // Which half it is of its middle says: a small one beside the border reaches less than 8 m to either side.
            let is_dull = lo + hi < 0.0;
            assert_eq!(finish(l.flags), if is_dull { 19 } else { 0 }, "{lo} to {hi} m, drawn from {} to {} m", l.from, l.to);
            if is_dull { dull += 1 } else { shiny += 1 }
        }
    }
    println!("{dull} dull clusters, {shiny} others, {leaves} of leaves");
    assert!(dull > 20 && shiny > 20 && leaves > 5);
    let s = Shard::parse(&file).unwrap();
    let (materials, spaces) = (s.materials.len() as u32, s.spaces.len() as u32);
    let field = flags_in(&format::field::Fields::parse(s.fields, materials, spaces).unwrap().unpack_pages(materials, spaces).unwrap());
    assert!(!field.is_empty() && field.iter().all(|c| finish(c.1) == MATT), "{field:x?}");
    let all = flags_in(&s.decode_all_pages().unwrap());
    assert!(all.iter().any(|c| c.0 == BAKED && finish(c.1) == 19) && all.iter().any(|c| c.0 != BAKED && finish(c.1) == 19));
    // And so in the form that goes over the line, and in the pages that a page makes of it.
    let (new, _) = ::cook::renew::renew(&file).expect("new form");
    let made = ::cook::back::back(&new).expect("pages");
    ::cook::back::same_pages(&file, &made).expect("the same pages");
    let count = |l: &[(u16, u32)]| l.iter().map(|c| finish(c.1)).sum::<u32>();
    assert_eq!(count(&flags_in(&Shard::parse(&made).unwrap().decode_all_pages().unwrap())), count(&all));
}

/// Leaves that turn into the next step one by one say how many points each has, and how much it grows. The mark is one bit
/// beside that. Cooked with fine places: in rounded ones no leaf grows evenly enough for it.
#[test]
fn leaves_slide_with_the_mark_as_without() {
    let of = |leaves: u32| {
        let (steps, _) = levels::read(&cooked(0, leaves, false).expect("cook")).unwrap();
        let mut flags: Vec<u32> = steps.iter().map(|l| l.flags).filter(|f| f & LOOSE != 0).collect();
        flags.sort_unstable();
        flags
    };
    let (bare, matt) = (of(0), of(MATT));
    let slide = bare.iter().filter(|&f| f >> 8 & 63 == 4 && f >> 16 > 4096).count();
    println!("{slide} of {} clusters slide", bare.len());
    assert!(slide > 5 && slide < bare.len());
    let mut marked: Vec<u32> = bare.iter().map(|f| f | MATT_LEAVES).collect();
    marked.sort_unstable();
    assert_eq!(matt, marked);
}

#[test]
fn without_the_word_nothing_is_matt() {
    let file = zone(0, 0).expect("cook");
    let s = Shard::parse(&file).unwrap();
    for (_, flags) in flags_in(&s.decode_all_pages().unwrap()) {
        assert_eq!(finish(flags), 0);
    }
}

#[test]
fn loose_leaves_are_matt_or_not() {
    let e = zone(0, 19).unwrap_err();
    assert!(e.contains("(leaf): loose leaves and what is cut out are matt or not"), "{e}");
}
