//! Whoever reads a picture as numbers and forgot to mark it hears of it. Colours, normals and masks are left in peace.

use cook::numbers::{told, too_large};
use cook::wspack::{
    Alpha, IDENTITY, Kind, Material, Pack, PackBuilder, ShaderModule, SurfaceUse, Wrap,
};

/// A zone whose one shader reads `rd` from its first picture and `grain` from its second, which repeats.
fn says(helpers: &str, body: &str, exact: bool) -> Vec<String> {
    let mut b = PackBuilder::new("unmarked", [-50.0, 0.0, -50.0, 50.0, 10.0, 50.0]);
    let square = [
        [-50.0, 0.0, -50.0],
        [50.0, 0.0, -50.0],
        [50.0, 0.0, 50.0],
        [-50.0, 0.0, 50.0],
    ];
    let mesh = b.mesh(
        "land",
        &square,
        &[[0, 2, 1], [0, 3, 2]],
        &[[0.5, 0.5, 0.5, 1.0]; 4],
    );
    let textures = vec![
        b.texture("roads", 8, 8, &[[9, 9, 9, 255]; 64]),
        b.texture("grain", 8, 8, &[[9, 9, 9, 255]; 64]),
    ];
    for (i, wrap) in [(0, Wrap::Clamp), (1, Wrap::Repeat)] {
        b.json.textures[textures[i]].wrap = wrap;
    }
    (b.json.textures[textures[0]].exact, b.json.textures[textures[0]].srgb) = (exact, false);
    b.json.shaders.push(ShaderModule {
        name: "land".into(),
        wgsl: format!(
            "{helpers}
fn surface_land(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {{
  let rd = ws_tex(m, 0u, p.pos.xz, vec2f(0.0), vec2f(0.0));
  let grain = ws_tex(m, 1u, p.pos.xz, vec2f(0.0), vec2f(0.0));
  var c = vec3f(0.5);
  {body}
  return Surface(c, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0);
}}"
        ),
        hash: "land".into(),
        nodes: 10,
        textures: 2,
        max_offset: 0.0,
        uses_extra: vec![],
        kinds: None,
        animated: false,
    });
    let base = b.json.materials[0].clone();
    b.json.materials.push(Material {
        name: "land".into(),
        alpha: Alpha::Opaque,
        standard: None,
        surface: Some(SurfaceUse {
            shader: 0,
            params: vec![],
            textures,
        }),
        ..base
    });
    b.place(mesh, 1, Kind::Static, &[IDENTITY]);
    told(&Pack::read(&b.finish()).expect("pack"))
}

fn one(helpers: &str, body: &str, channels: &str, line: &str) {
    let said = says(helpers, body, false);
    assert_eq!(said.len(), 1, "{said:?}");
    assert!(
        said[0].contains(&format!("'roads' ({channels})")) && said[0].contains(line),
        "{}",
        said[0]
    );
}

#[test]
fn a_height_in_metres_that_is_held_against_the_ground() {
    let body = "c *= step(abs(p.pos.y - rd.g * 512.0), 8.0);";
    one("", body, "g", body);
    assert_eq!(says("", body, true), Vec::<String>::new(), "marked");
}

#[test]
fn a_distance_through_functions_and_variables() {
    let fall = "fn fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
fn rut(off: f32) -> f32 { return fall(0.15, 0.34, abs(off - 0.95)); }";
    one(
        fall,
        "var off = rd.b; off = (off - 0.5) * 12.0; off += grain.r * 0.1; c *= rut(off);",
        "b",
        "fn fall",
    );
}

#[test]
fn places_in_a_list() {
    one(
        "",
        "let at = round(rd.rg * 255.0) - 127.0; c *= at.x * at.y;",
        "rg",
        "let at = round",
    );
}

#[test]
fn what_was_large_only_on_one_way_through() {
    one(
        "",
        "var h = 0.0; if (p.pos.x > 3.0) { h = rd.r * 40.0; } if (h > p.pos.y) { c *= 0.5; }",
        "r",
        "if (h > p.pos.y)",
    );
}

#[test]
fn colours_normals_and_masks_are_no_numbers() {
    for body in [
        "c = rd.rgb;",
        "c *= smoothstep(0.02, 0.05, rd.r);",
        "if (rd.a > 0.0) { c = mix(c, vec3f(0.1), rd.a); }",
        "let n = normalize(rd.xyz * 2.0 - 1.0); c *= smoothstep(0.1, 0.15, n.y);",
        // A height that only tints, softly.
        "c *= smoothstep(20.0, 60.0, rd.g * 64.0);",
        // A grain may repeat a hundred times: nobody knows where it should be.
        "c *= step(p.pos.y, grain.g * 512.0);",
        // Is there any at all?
        "let wet = rd.g * 8.0; if (wet > 0.0) { c *= 1.0 - wet * 0.1; }",
    ] {
        assert_eq!(says("", body, false), Vec::<String>::new(), "{body}");
    }
}

/// A square whose four points have these values.
fn lost(values: [f32; 4]) -> Vec<String> {
    let mut b = PackBuilder::new("corners", [-50.0, 0.0, -50.0, 50.0, 10.0, 50.0]);
    let square = [[-50.0, 0.0, -50.0], [50.0, 0.0, -50.0], [50.0, 0.0, 50.0], [-50.0, 0.0, 50.0]];
    let mesh = b.mesh("glass", &square, &[[0, 2, 1], [0, 3, 2]], &[]);
    b.extra(mesh, "aPacked", &values);
    b.place(mesh, 0, Kind::Static, &[IDENTITY]);
    too_large(&Pack::read(&b.finish()).expect("pack")).expect("read")
}

#[test]
fn whole_numbers_that_a_half_float_cannot_hold() {
    let said = lost([3.0, 2048.0, 2049.0, 65535.0]);
    assert_eq!(said.len(), 1, "{said:?}");
    assert!(said[0].contains("zone 'corners'") && said[0].contains("'aPacked'[0]") && said[0].contains("2 of 4 points"), "{}", said[0]);
    // All that fit, some large ones too, and lengths, where a little off is nothing.
    for fine in [[0.0, 7.0, 1023.0, 2048.0], [0.0, 2050.0, 4096.0, 65504.0], [0.5, 2049.0, 3001.0, 7.0]] {
        assert_eq!(lost(fine), Vec::<String>::new(), "{fine:?}");
    }
}
