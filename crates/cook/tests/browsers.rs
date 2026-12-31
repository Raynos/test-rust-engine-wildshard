//! A shader that not every browser takes is refused before anything is cooked, with its name and its own line.

use cook::browsers::take;
use cook::wspack::{Alpha, IDENTITY, Kind, Material, Pack, PackBuilder, ShaderModule, SurfaceUse};

const HEAD: &str = "fn surface_NAME(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {";
const END: &str = "return Surface(c, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }";

/// A zone with these shaders, each worn by a material of its own.
fn zone(shaders: &[(&str, Alpha, String)]) -> PackBuilder {
    let mut b = PackBuilder::new("browsers", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let base = b.json.materials[0].clone();
    let ground = [[-250.0, 0.0, -250.0], [250.0, 0.0, -250.0], [250.0, 0.0, 250.0], [-250.0, 0.0, 250.0]];
    let mesh = b.mesh("ground", &ground, &[[0, 2, 1], [0, 3, 2]], &[[0.5, 0.5, 0.5, 1.0]; 4]);
    for (i, (name, alpha, text)) in shaders.iter().enumerate() {
        b.json.shaders.push(ShaderModule {
            name: name.to_string(),
            wgsl: text.replace("NAME", name),
            hash: name.to_string(),
            nodes: 10,
            textures: 0,
            max_offset: 0.0,
            uses_extra: vec![],
            kinds: None,
            animated: false,
        });
        b.json.materials.push(Material {
            name: name.to_string(),
            alpha: *alpha,
            standard: None,
            surface: Some(SurfaceUse { shader: i, params: vec![], textures: vec![] }),
            ..base.clone()
        });
        b.place(mesh, i + 1, Kind::Static, &[IDENTITY]);
    }
    b
}

fn said(b: PackBuilder) -> Result<(), String> {
    take(&Pack::read(&b.finish()).expect("pack"))
}

fn good() -> String {
    format!("{HEAD}\n  let c = p.col.rgb;\n  {END}")
}

#[test]
fn what_every_browser_takes_is_cooked() {
    let mut b = zone(&[
        ("sand", Alpha::Opaque, good()),
        ("leaf", Alpha::Mask, good()),
        ("water", Alpha::Blend, format!("{HEAD}\n  let c = ws_screen(p, vec2f(0.1, 0.0)).rgb;\n  {END}")),
        ("spark", Alpha::Add, good()),
        ("dusk", Alpha::Opaque, good()),
        ("cliff", Alpha::Opaque, "fn far_NAME(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far { return Far(vec3f(0.0), vec3f(1.0), 0.0); }\n".to_string() + &good()),
    ]);
    b.json.spaces[0].sky.material = Some(5);
    assert_eq!(said(b), Ok(()));
}

/// What only low graphics get is a comment to every reader, so a mistake in it would show first on a player's phone.
#[test]
fn what_low_graphics_get_is_read_too() {
    let two = |high: &str, low: &str| format!("{HEAD}\n  let a = 1.0;\n  let c = p.col.rgb * /*ws_high*/{high}/*ws_low {low}*/;\n  {END}");
    assert_eq!(said(zone(&[("leaf", Alpha::Mask, two("sin(a)", "a"))])), Ok(()));
    let e = said(zone(&[("leaf", Alpha::Mask, two("sin(a)", "twist(a)"))])).unwrap_err();
    assert!(e.contains("shader leaf, as it is in low graphics: ") && e.contains("line 3 of its WGSL: let c = p.col.rgb * twist(a);"), "{e}");
    let e = said(zone(&[("leaf", Alpha::Mask, two("twist(a)", "a"))])).unwrap_err();
    assert!(e.contains("shader leaf: ") && e.contains("line 3 of its WGSL: let c = p.col.rgb * twist(a);"), "{e}");
}

#[test]
fn a_wrong_shader_is_named_with_the_line_of_its_own_text() {
    let e = said(zone(&[
        ("sand", Alpha::Opaque, good()),
        ("rope", Alpha::Mask, format!("{HEAD}\n  let a = 1.0;\n  let c = p.col.rgb * twist(a);\n  {END}")),
        ("mist", Alpha::Blend, format!("// Two comments\n// come first.\n{HEAD}\n  let c = p.uv;\n  {END}")),
    ]))
    .unwrap_err();
    println!("{e}");
    assert!(!e.contains("shader sand"), "{e}");
    let (rope, mist) = e.split_once("\nshader mist: ").expect("both are named");
    assert!(rope.starts_with("shader rope: ") && rope.ends_with("line 3 of its WGSL: let c = p.col.rgb * twist(a);"), "{e}");
    // Where the wrong thing comes from, not where it's wanted.
    assert!(mist.ends_with("line 4 of its WGSL: let c = p.uv;"), "{e}");
}

/// Reading and checking alone find nothing here: the fault shows once naga has worked out the constant.
#[test]
fn what_only_a_pipeline_shows_is_found_as_well() {
    let turned = "  let w = vec2f(0.94, 0.342);\n  let c = vec3f(vec2f(w.y, w.x) * p.uv, select(0.0, 1.0, sand_on));";
    let e = said(zone(&[("sand", Alpha::Opaque, format!("override sand_on: bool = true;\n{HEAD}\n{turned}\n  {END}"))])).unwrap_err();
    println!("{e}");
    assert!(e.starts_with("shader sand: ") && e.ends_with("line 3 of its WGSL: let w = vec2f(0.94, 0.342);"), "{e}");
    let same = format!("const sand_on = true;\n{HEAD}\n{turned}\n  {END}");
    assert_eq!(said(zone(&[("sand", Alpha::Opaque, same)])), Ok(()));
}

/// See `gpu::wgsl::OWN_WORDS`.
#[test]
fn a_table_of_plain_numbers_is_free_and_any_other_big_array_is_refused() {
    let of = |one: &str| {
        let all = [one; 12].join(", ");
        format!("{HEAD}\n  let hues = array<vec3f, 12>({all});\n  let c = hues[u32(p.dist) % 12u];\n  {END}")
    };
    assert_eq!(said(zone(&[("sand", Alpha::Opaque, of("vec3f(0.1, 0.2, 0.3)"))])), Ok(()));
    let e = said(zone(&[("sand", Alpha::Opaque, of("vec3f(p.sun)"))])).unwrap_err();
    assert!(e.contains("shader sand: ") && e.contains("48 words") && e.contains("line 2 of its WGSL"), "{e}");
    // A table before the fault moves neither the line nor the place in a text with other than plain letters.
    let table: String = (0..9).map(|i| format!("  let few_{i} = array<u32, 2>(1u, 2u);\n")).collect();
    let e = said(zone(&[("rope", Alpha::Opaque, format!("{HEAD}\n{table}  let c = twist(1.0);\n  // ö\n  {END}"))])).unwrap_err();
    assert!(e.ends_with("line 11 of its WGSL: let c = twist(1.0);"), "{e}");
}

/// And the cook asks before it does anything else.
#[test]
fn the_cook_stops_at_such_a_shader() {
    let b = zone(&[("rope", Alpha::Opaque, format!("{HEAD}\n  let c = twist(1.0);\n  {END}"))]);
    let e = cook::cook(&b.finish(), &Default::default()).err().expect("refused");
    assert!(e.contains("shader rope: ") && e.contains("line 2 of its WGSL"), "{e}");
}

/// `PACKS="a.wspack b.wspack" cargo test -p cook --test browsers` takes real ones as well, without cooking them.
#[test]
fn real_packs_are_taken() {
    for path in std::env::var("PACKS").unwrap_or_default().split_whitespace() {
        let pack = Pack::read(&std::fs::read(path).expect("a file")).expect("a pack");
        println!("{path}: {} shaders", pack.json.shaders.len());
        take(&pack).unwrap_or_else(|e| panic!("{path}: {e}"));
    }
}
