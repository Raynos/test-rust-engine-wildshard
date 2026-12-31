//! Puts a zone's own functions inside the engine's shader code.
//!
//! A zone ships only `surface_<name>` and maybe `move_<name>`. Up to eight of them share
//! one pipeline, and a flat number picks the right one for each cluster.

use std::fmt::Write;
use std::ops::Range;

use crate::layouts::Painter;

/// What every text about the world begins with: its records, and how points lie in a page.
pub const WORLD: &str = concat!(include_str!("wgsl/world.wgsl"), include_str!("wgsl/points.wgsl"));
/// How points and triangles lie in a page, plain and as `format::tight` packs them: the only text that differs.
pub const POINTS: [&str; 2] = [include_str!("wgsl/points.wgsl"), include_str!("wgsl/points_tight.wgsl")];
const SHADE: &str = include_str!("wgsl/shade.wgsl");
const SCREEN: &str = include_str!("wgsl/screen.wgsl");
const WHOLE: &str = include_str!("wgsl/whole.wgsl");
const ONCE: &str = include_str!("wgsl/once.wgsl");
const ENTRY: &str = include_str!("wgsl/entry.wgsl");
/// Noise and hashes. The shader tools run this same file, so their pictures match ours.
const HELPERS: &str = include_str!("../../../packages/shader/prelude/helpers.wgsl");
const SKY: &str = include_str!("wgsl/sky.wgsl");
const SMALL_SKY: &str = include_str!("wgsl/small_sky.wgsl");
const HEAVEN: &str = include_str!("wgsl/heaven.wgsl");
const FLOOR: &str = include_str!("wgsl/floor.wgsl");
const ROAD: &str = include_str!("wgsl/road.wgsl");
const CUT: &str = include_str!("wgsl/cut.wgsl");
const CELL_TABLE: &str = include_str!("wgsl/cells.wgsl");
const OFFER: &str = include_str!("wgsl/offer.wgsl");
const CUT_PAGES: &str = include_str!("wgsl/cut_pages.wgsl");
const CUT_COPIES: &str = include_str!("wgsl/cut_copies.wgsl");
const CUT_PARTS: &str = include_str!("wgsl/cut_parts.wgsl");
const HIDDEN: &str = include_str!("wgsl/hidden.wgsl");
const HIDDEN_POINTS: &str = include_str!("wgsl/hidden_points.wgsl");
const HIDES_NOTHING: &str = include_str!("wgsl/hides_nothing.wgsl");
const HIDES_NO_POINTS: &str = include_str!("wgsl/hides_no_points.wgsl");
const PASSES: &str = include_str!("wgsl/passes.wgsl");
const COVER: &str = include_str!("wgsl/cover.wgsl");
const TRUNKS: &str = include_str!("wgsl/trunks.wgsl");
const SHOWN: &str = include_str!("wgsl/shown.wgsl");
const COVER_DRAW: &str = include_str!("wgsl/cover_draw.wgsl");
pub const PYRAMID: &str = include_str!("wgsl/pyramid.wgsl");
const PLANT: &str = include_str!("wgsl/plant.wgsl");
const GROW: &str = include_str!("wgsl/grow.wgsl");
const CULL: &str = include_str!("wgsl/cull.wgsl");
const CROWD: &str = include_str!("wgsl/crowd.wgsl");
const SHARE: &str = include_str!("wgsl/share.wgsl");
const IN_ORDER: &str = include_str!("wgsl/sheets.wgsl");
const FILL: &str = include_str!("wgsl/fill.wgsl");
const BUCKETS: &str = include_str!("wgsl/buckets.wgsl");
const ORDER: &str = include_str!("wgsl/order.wgsl");
const SUMS: &str = include_str!("wgsl/sums.wgsl");
pub const TONE: &str = concat!(
    include_str!("wgsl/looks.wgsl"),
    include_str!("wgsl/tone.wgsl")
);
pub const LENS: &str = include_str!("wgsl/lens.wgsl");
/// The same for a zone's eye: `Painter::Lens` too.
pub const EYE: &str = include_str!("wgsl/eye.wgsl");
/// Of `TONE` only what a picture needs that is as large as the screen and has no test tool in it: a phone makes it sooner.
/// Until the whole one is there. In such a picture both give the same colours. `samples` of a pixel: with one there is no edge where
/// two spaces are mixed, so each pixel says its own look, and nobody asks those beside it.
pub fn first_tone(samples: u32) -> String {
    let (mut out, mut is_out) = (String::with_capacity(TONE.len()), false);
    for line in TONE.split_inclusive('\n') {
        match line.trim() {
            "//@LATER" => is_out = true,
            "//@SAMPLES" => is_out = samples == 1,
            "//@FIRST" => is_out = false,
            _ if is_out => {}
            _ => out.push_str(line),
        }
    }
    out
}
/// `TONE` with dark lines where things meet: `Painter::Contact`.
pub fn contact() -> String {
    TONE.replacen("//@contact\n", "  light *= ws_contact(vec2i(p), light);\n", 1) + include_str!("wgsl/contact.wgsl")
}
pub const WARP: &str = include_str!("wgsl/warp.wgsl");
pub const BLOOM: &str = concat!(
    include_str!("wgsl/looks.wgsl"),
    include_str!("wgsl/bloom.wgsl")
);

/// Sunbeams through the air: `Painter::Beams`.
pub const BEAMS: &str = include_str!("wgsl/beams.wgsl");
/// The steps that draw out shafts of sun: `Painter::Shafts`.
pub const SHAFTS: &str = include_str!("wgsl/shafts.wgsl");
/// The same where the world's own depth isn't kept, `Trials::lean`: the last step goes by the small picture of what hides, which
/// is made anyway and is half as large each way, as that step is.
pub fn shafts_by_hiders() -> String {
    let whole = "min(vec2u(at.xy) * 2u, vec2u(ws_sun[1].xy) - 1u)";
    SHAFTS.replacen(whole, "min(vec2u(at.xy), (vec2u(ws_sun[1].xy) + 1u) / 2u - 1u)", 1)
}

/// The same where what hides was drawn into the light, which is the world's own by then: `cover::into_light`. The coarse grid stays, and
/// has the farthest depth of each four pixels of the picture.
pub fn shafts_by_grid() -> String {
    let load = "textureLoad(ws_depth, min(vec2u(at.xy) * 2u, vec2u(ws_sun[1].xy) - 1u), 0)";
    let grid = "textureLoad(ws_depth, min(vec2u(at.xy) / 2u, textureDimensions(ws_depth) - 1u), 0).r";
    SHAFTS.replacen(load, grid, 1).replacen("texture_depth_multisampled_2d", "texture_2d<f32>", 1).replacen("fn lay(", "fn lay_far(", 1)
}

/// Shaders in one group.
pub const GROUP_SIZE: usize = 8;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Alpha {
    Solid,
    Mask,
    Blend,
    Add,
}

/// The fixed state a pipeline is made with. A group holds functions of one variant.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Variant {
    pub alpha: Alpha,
    pub double_sided: bool,
}

impl Variant {
    pub const SOLID: Variant = Variant {
        alpha: Alpha::Solid,
        double_sided: false,
    };

    pub fn bits(self) -> u8 {
        self.alpha as u8 | (self.double_sided as u8) << 2
    }

    pub fn from_bits(bits: u8) -> Variant {
        let alpha = match bits & 3 {
            0 => Alpha::Solid,
            1 => Alpha::Mask,
            2 => Alpha::Blend,
            _ => Alpha::Add,
        };
        Variant {
            alpha,
            double_sided: bits & 4 != 0,
        }
    }
}

/// What a zone's shaders use of the engine's code. The rest is switched off in the text just before a group's module is
/// made, so there is one module and one pipeline for each group as before.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Uses {
    /// Some of its textures hold numbers and not colours.
    pub numbers: bool,
    /// Some of its small pictures may lie on the card whole, and the page puts them there.
    pub small: bool,
    /// It has some of the world's air, and the page draws that. Asked for each pixel, code that does nothing cost one zone 2 %.
    pub air: bool,
}

impl Uses {
    pub const ALL: Uses = Uses { numbers: true, small: true, air: true };
    /// How many there are of `bits`.
    pub const ALL_BITS: usize = 8;

    pub fn bits(self) -> u8 {
        self.numbers as u8 | (self.small as u8) << 1 | (self.air as u8) << 2
    }

    pub fn from_bits(bits: u8) -> Uses {
        Uses {
            numbers: bits & 1 != 0,
            small: bits & 2 != 0,
            air: bits & 4 != 0,
        }
    }

    /// The words of shade.wgsl to replace, each with what stands there instead. As it is written a module has all.
    pub fn changes(self) -> impl Iterator<Item = (&'static str, &'static str)> {
        let numbers = (
            "const ws_has_numbers: bool = true;",
            "const ws_has_numbers: bool = false;",
        );
        let small = (
            "const ws_has_small: bool = true;",
            "const ws_has_small: bool = false;",
        );
        let air = (
            "const ws_has_air: bool = true;",
            "const ws_has_air: bool = false;",
        );
        [(self.numbers, numbers), (self.small, small), (self.air, air)]
            .into_iter()
            .filter(|c| !c.0)
            .map(|c| c.1)
    }

    /// The code of a group for a zone that uses no more than this. The page does the same with its own strings.
    pub fn code(self, code: &str) -> String {
        let all = code.to_string();
        self.changes()
            .fold(all, |code, (from, to)| code.replacen(from, to, 1))
    }
}

/// One of a zone's shaders.
#[derive(Clone, Debug)]
pub struct ZoneShader {
    pub name: String,
    /// `surface_<name>`, `move_<name>` if `moves`, and private helpers.
    pub wgsl: String,
    pub moves: bool,
}

/// The painted look of a zone that has looks which keep their picture far away. `looks`: the shader of each, whose text
/// also has `far_<name>`; one that has come in another's text already brings none.
pub fn far(looks: &[ZoneShader]) -> String {
    far_under(None, looks, false)
}

/// The same for a zone whose sky has a haze of its own (`hazes`): then every far shape of the zone is drawn with this, and
/// `looks` may be empty. `veiled`: the zone has a space with a veil, `ZoneRow::sun_fog`. What such a look gives has that in it already, as its
/// own shader does, so the painted look's veil spares it. Other zones keep their text, and no phone makes theirs anew.
pub fn far_under(sky: Option<&ZoneShader>, looks: &[ZoneShader], veiled: bool) -> String {
    assert!(looks.len() <= 2, "a zone has two such looks at most");
    if looks.is_empty() {
        return assemble(sky, &[], &[], Alpha::Solid, "");
    }
    let mut wear = String::from(
        "  let kept = v.extra.yz * (1.0 - smoothstep(FAR_LOOK_ENDS.x, FAR_LOOK_ENDS.y, p.dist));\n",
    );
    for (look, x) in looks.iter().zip(["x", "y"]) {
        let row = if x == "x" { "z" } else { "w" };
        writeln!(
            wear,
            "  if (kept.{x} > 0.004 && z.light.{row} > 0.0) {{ \
             ws_wear(far_{}(p, ws_materials[u32(z.light.{row}) - 1u], z), kept.{x}, p, z); }}",
            look.name
        )
        .unwrap();
    }
    if !veiled {
        return assemble(sky, &[], looks, Alpha::Solid, &wear);
    }
    wear.push_str("\n  let worn = min(kept.x * step(1e-9, z.light.z) + kept.y * step(1e-9, z.light.w), 1.0);");
    let code = assemble(sky, &[], looks, Alpha::Solid, &wear);
    debug_assert_eq!(code.matches(VEIL).count(), 1);
    code.replacen(VEIL, &VEIL.replacen("exp(z.sun_fog.w * p.air)", "mix(exp(z.sun_fog.w * p.air), 1.0, worn)", 1), 1)
}

/// How much a point is of each look. It slides as all else does, but each by itself.
const KEPT: &str = "  if (c.material == BAKED && (c.flags & HAS_UV) == 0u) {
    var kept = ws_kept(raw.uv >> 16u);
    if (weight != 65535u) {
      kept = mix(kept, ws_kept(ws_raw_of(c, tail, raw.end).uv >> 16u), 1.0 - f32(weight) / 65535.0);
    }
    o.extra.y = kept.x; o.extra.z = kept.y;
  } else if (c.material != BAKED) {   // it still has its own material, and that says it for all its points
    o.extra.y = f32((placed.bits >> 28u) & 1u); o.extra.z = f32((placed.bits >> 29u) & 1u);
  }
";

/// Only the painted look lays it: a zone's own shaders have a veil of their own. See `ZoneRow::sun_fog`.
const VEIL: &str = "  if (z.sun_fog.w < 0.0 && (v.ids.z & NO_FOG) == 0u) { light = mix(z.sun_fog.rgb, light, exp(z.sun_fog.w * p.air)); }\n";

/// Which of these shaders say that they have no highlight.
fn matt(shaders: &[ZoneShader]) -> Vec<usize> {
    let says = |s: &ZoneShader| shaders.iter().any(|t| format::far::matt_of(&t.wgsl, &s.name).is_some());
    shaders.iter().enumerate().filter(|(_, s)| says(s)).map(|(i, _)| i).collect()
}

/// Which of them say that their thing ends where its own look does.
fn ending(shaders: &[ZoneShader]) -> Vec<usize> {
    let says = |s: &ZoneShader| s.moves && shaders.iter().any(|t| format::far::ends_of(&t.wgsl, &s.name));
    shaders.iter().enumerate().filter(|(_, s)| says(s)).map(|(i, _)| i).collect()
}

/// How much of a move is left where the own look gives way. What ends there stays where its move has brought it.
const KEEP_MOVE: &str = "let keep = select(1.0 - smoothstep(ws_frame.blend.x, ws_frame.blend.y, length(v.pos + base)), 0.0, bare);";
const HOLD_MOVE: &str = "let keep = select(select(1.0 - smoothstep(ws_frame.blend.x, ws_frame.blend.y, length(v.pos + base)), 1.0, held), 0.0, bare);";

/// Only a zone that asks for it has this in its text.
const OWN_LOOK: &str = include_str!("wgsl/own_look.wgsl");

/// The whole module for a group. With no shaders it is the baked look.
pub fn group(shaders: &[ZoneShader], alpha: Alpha) -> String {
    group_under(None, shaders, alpha)
}

/// The painted look of solid things, whose floors take their colours from a picture: `Setup::floors`.
pub fn floored() -> String {
    let plain = "ws_baked(v.baked, ";
    let code = group(&[], Alpha::Solid);
    debug_assert_eq!(code.matches(plain).count(), 1);
    code.replace(plain, "ws_baked(ws_floor(v, p, unlit), ") + FLOOR
}

/// The painted look of the ring road, with its lines: `Setup::road`. A text of its own, so no other pixel asks whether it is road.
pub fn road() -> String {
    let plain = "ws_baked(v.baked, ";
    let code = group(&[], Alpha::Solid);
    debug_assert_eq!(code.matches(plain).count(), 1);
    code.replace(plain, "ws_baked(ws_road(v, p, live), ") + ROAD
}

/// A group whose mirrors show `sky`, the sky shader of its zone.
pub fn group_under(sky: Option<&ZoneShader>, shaders: &[ZoneShader], alpha: Alpha) -> String {
    assemble(sky, shaders, &[], alpha, "")
}

/// A sky's shader may have `haze_<name>`: what the air of its zone does to finished light, instead of `ws_fog`. All that
/// the zone draws with its own pipelines has it; what the engine draws there by itself, as people, keeps `ws_fog`.
fn hazes(sky: Option<&ZoneShader>, shaders: &[ZoneShader]) -> bool {
    sky.is_some_and(|s| {
        let haze = format!("fn haze_{}(", s.name);
        s.wgsl.contains(&haze) || shaders.iter().any(|t| t.wgsl.contains(&haze))
    })
}

/// `text`: shaders whose text goes in, though the painted look draws. `wear`: what that look does before it draws.
fn assemble(
    sky: Option<&ZoneShader>,
    shaders: &[ZoneShader],
    text: &[ZoneShader],
    alpha: Alpha,
    wear: &str,
) -> String {
    assert!(
        shaders.len() <= GROUP_SIZE,
        "a group holds up to {GROUP_SIZE} shaders"
    );
    let mut moves = String::new();
    let mut surfaces = String::new();
    let matt = matt(shaders);
    let ending = ending(shaders);
    if shaders.is_empty() {
        surfaces.push_str("  let baked = ws_baked(v.baked, v.col.a, unlit, ws_finish(v.ids), p);\n  light = ws_shade(baked, p, z);\n");
        surfaces.push_str("  alpha = baked.alpha;\n");
        surfaces.push_str(VEIL);
    } else {
        // What keeps its picture far away has it in the blend as well, or it would lose it there and get it back.
        // What has holes near by stays with its own shader past the blend too, so there it needs it most.
        let mut wear = String::new();
        for (i, s) in shaders.iter().enumerate() {
            let far = format!("far_{}(", s.name);
            if matches!(alpha, Alpha::Solid | Alpha::Mask) && shaders.iter().any(|t| t.wgsl.contains(&format!("fn {far}"))) {
                writeln!(wear, "      case {i}u: {{ ws_wear({far}p, ws_materials[v.ids.y], z), 1.0, p, z); }}").unwrap();
            }
        }
        surfaces.push_str("  if (keep < 1.0) {\n");
        if !wear.is_empty() {
            write!(surfaces, "    if ((v.ids.z & 0xc0u) != 0u) {{ switch (v.ids.z & 7u) {{\n{wear}      default: {{}}\n    }} }}\n").unwrap();
        }
        surfaces.push_str(
            "    let baked = ws_baked(v.baked, v.col.a, unlit, ws_finish(v.ids), p);\n    \
             light = ws_shade(baked, p, z);\n    alpha = baked.alpha;\n  }\n  \
             if (keep > 0.0) {\n    let m = ws_materials[v.ids.y];\n    var s: Surface;\n    \
             switch (v.ids.z & 7u) {\n",
        );
        for (i, s) in shaders.iter().enumerate() {
            writeln!(
                surfaces,
                "      case {i}u: {{ s = surface_{}(p, m, z);{} }}",
                s.name,
                if matt.contains(&i) { " s.rough = 100.0; s.metal = 0.0;" } else { "" }
            )
            .unwrap();
            if s.moves {
                writeln!(
                    moves,
                    "      case {i}u: {{ offset = move_{}(v, m, z);{} }}",
                    s.name,
                    if ending.contains(&i) { " held = true;" } else { "" }
                )
                .unwrap();
            }
        }
        surfaces.push_str(
            "      default: { s = ws_baked(v.baked, v.col.a, unlit, ws_finish(v.ids), p); }\n    }\n    \
             light = mix(light, ws_shade(s, p, z), keep);\n    \
             alpha = mix(alpha, s.alpha, keep);\n  }\n",
        );
    }
    let [cut, look, mist] = ends(alpha);
    let holes = if alpha == Alpha::Mask {
        hole(shaders)
    } else {
        String::new()
    };
    let screen = if uses_screen(shaders) {
        "  ws_space = v.ids.x;\n  ws_mirrors = (v.ids.z & 0x8000u) != 0u;\n"
    } else {
        ""
    };
    let entry = ENTRY
        .replace("//@SCREEN\n", screen)
        .replace("//@MOVES\n", &moves)
        .replace("//@HOLE\n", &holes)
        .replace("//@SURFACES\n", &surfaces)
        .replace("//@FAR\n", wear)
        .replace("//@KEPT\n", if wear.is_empty() { "" } else { KEPT })
        .replace("//@ALPHA\n", cut)
        .replace("//@LOOK\n", look)
        .replace("//@MIST\n", mist);
    let mut entry = entry;
    if !ending.is_empty() {
        debug_assert_eq!(entry.matches(KEEP_MOVE).count(), 1);
        entry = entry.replacen("    var offset = vec3f(0.0);\n", "    var offset = vec3f(0.0);\n    var held = false;\n", 1).replacen(KEEP_MOVE, HOLD_MOVE, 1);
    }
    let texts = if text.is_empty() { shaders } else { text };
    if let Some(s) = sky.filter(|_| hazes(sky, texts)) {
        entry = entry.replacen("light = ws_fog(light, p, z);", "light = ws_zone_fog(light, p, z);", 1);
        entry = format!(
            "// Of a seat that is just given or taken there is no material yet, or no more.\n\
             fn ws_zone_fog(light: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {{\n  let sky = ws_own(z).y;\n  \
             if (sky == 0u) {{ return ws_fog(light, p, z); }}\n  \
             return haze_{}(light, p, ws_materials[sky - 1u], z);\n}}\n{entry}",
            s.name
        );
    }
    if alpha == Alpha::Mask {
        // For the shadow picture: nothing but the holes, so that leaves throw the shadows of leaves.
        entry.push_str(&SUN_HOLES.replace("//@HOLE\n", &hole(shaders).replace("return vec4f(0.0);", "return;")));
    }
    join(texts, sky, &entry)
}

/// What a pixel does with its opacity, before the haze and after it, and what mist does to it.
fn ends(alpha: Alpha) -> [&'static str; 3] {
    match alpha {
        Alpha::Solid | Alpha::Mask => [
            "",
            // A solid pixel has no use for alpha, so it carries `Looks::code`.
            "  alpha = ws_look_here(v.clip.xy, z);\n",
            // Two looks can't be mixed in one pixel, so each pixel has one of them.
            "      let sky = ws_sky_behind(v.clip.xy);\n      \
             light = mix(sky.rgb, mix(ws_fog_color(p.view, z) * z.sun_col.w, light, clear), clear);\n      \
             if (ws_grain(v.clip.xy) >= clear) { alpha = sky.a; }\n",
        ],
        Alpha::Blend => ["", "", "      alpha *= clear;\n"],
        Alpha::Add => ["  ws_adds = true;\n", "", "      alpha *= clear;\n"],
    }
}

/// The painted look of what is cut out, for where a zone's own shader isn't there yet, or never comes. In nearly every zone
/// the holes are where a material's first picture is clear, so this look can cut them too. Far away a small copy of the
/// picture is mostly half clear, and a leaf would be gone: zones' own shaders ask for less there, and so does this.
/// Whoever says `u` below 0 has no picture there. A picture that repeats is no leaf's, but one such as of leaves strewn on a
/// street or the foam in a whirlpool, which only their own shaders know how to cut. Those stay away until then: whole, the
/// leaves would be red slabs all over the street and the foam dark shards. Below both is something. Where that is wrong the
/// material says so itself, `MaterialRow::MEANWHILE`: a fence with a picture that repeats stands there whole.
const PICTURE: &str = "
fn ws_cut_by_picture(material: u32, p: PixelIn) -> f32 {
  if (material == BAKED || p.uv.x < 0.0) { return 1.0; }
  let m = ws_materials[material];
  let says = m.tex[15] >> 16u;
  if (says == 0xfffeu) { return 0.0; }
  if (says == 0xfffdu || m.tex[0] == NONE) { return 1.0; }
  let row = ws_tex_table[m.tex[0]];
  if ((row.z & 2u) != 0u) { return 0.0; }
  let across = max(length(p.ddx_uv), length(p.ddy_uv)) * f32(max(row.w & 0xffffu, row.w >> 16u));
  return ws_tex(m, 0u, p.uv, p.ddx_uv, p.ddy_uv).a * (1.0 + 0.16 * clamp(log2(max(across, 1.0)), 0.0, 6.0));
}
";
const PICTURE_HOLE: &str =
    "  if (ws_cut_by_picture(v.ids.y, p) < f32((v.ids.z >> 16u) & 255u) / 255.0) { discard; return vec4f(0.0); }\n";

/// Leaves and fronds are thin, and light comes through them. A wood's own shaders light its plants as the ground under
/// them; by the way that it faces, the underside of a fern would be black. So here an underside gets the light of its top.
const BOTH_SIDES: &str = "  p.nrm.y = abs(p.nrm.y);\n";
const LIT: &str = "  p = ws_in_light(v, p);\n";
/// Where the haze is laid.
const FOGGED: &str = "  if ((v.ids.z & NO_FOG) == 0u) { light = ws_fog(";
/// And under a tree a plant gets as much of the sky's light back as its zone's own shader gives it: `ZoneRow::light`.
/// What glows has that in its paint already.
const SKY_BACK: &str = "  p.sky = mix(p.sky, 1.0, select(0.0, clamp(z.light.x, 0.0, 1.0), v.baked.a <= 0.0));\n";

/// How far a material's own shader has come in, which `MaterialRow::comes` has written where its last picture would be.
const COMES: &str = "
fn ws_comes(material: u32) -> f32 {
  if (material == BAKED) { return 1.0; }
  let last = ws_materials[material].tex[15];
  return select(1.0, f32(last & 0xffffu) / 65535.0, last >= 0xfffd0000u);
}
";

/// Where `there` is asked: the pixel is a hole.
const IF_HOLE: &str = "  if (there < f32((v.ids.z >> 16u) & 255u) / 255.0) { discard; return vec4f(0.0); }\n";

/// What to change in the text of what is cut out, each with what stands there instead, so that it comes softly over the
/// painted look that stood there before: its colours, its holes and how it moves. The page does it with its own strings.
pub fn comes_softly() -> [(&'static str, String); 4] {
    const FAR: &str = "length(v.pos + base)), 0.0, bare);\n";
    const NEAR: &str = "let keep = select(live, 0.0, bare);\n";
    const HOLE: &str = IF_HOLE;
    const START: &str = "@fragment fn fs(packed: Packed";
    let soft = "  let comes = ws_comes(v.ids.y);\n  if (comes < 1.0) { there = mix(ws_cut_by_picture(v.ids.y, p), there, comes); }\n";
    [
        (FAR, FAR.replace(";", " * ws_comes(material);")),
        (NEAR, NEAR.replace(";", " * ws_comes(v.ids.y);")),
        (HOLE, format!("{soft}{HOLE}")),
        (START, format!("{PICTURE}{COMES}{START}")),
    ]
}

/// The painted look of what is cut out by its picture.
pub fn cut_by_picture() -> String {
    let code = group(&[], Alpha::Mask);
    let whole = hole(&[]);
    debug_assert_eq!(code.matches(LIT).count(), 1);
    // The first of the two: the other is the shadow picture's.
    code.replacen(&whole, PICTURE_HOLE, 1).replacen(LIT, &format!("{BOTH_SIDES}{LIT}{SKY_BACK}"), 1) + PICTURE
}

/// Does a material's first picture say where its holes are? One that repeats doesn't: see [`PICTURE`]. Nor does one that is
/// nowhere laid out: a far wood whose crowns are only shapes has the same place of the picture at all its points. And what shows
/// nothing until its own shader is there would never show here.
const IS_CUT: &str = "
fn ws_is_cut(material: u32, p: PixelIn) -> bool {
  if (material == BAKED || p.uv.x < 0.0) { return false; }
  if (max(dot(p.ddx_uv, p.ddx_uv), dot(p.ddy_uv, p.ddy_uv)) < 1e-14) { return false; }
  let m = ws_materials[material];
  let first = m.tex[0];
  if (first == NONE || (m.tex[15] >> 16u) == 0xfffeu) { return false; }
  return (ws_tex_table[first].z & 2u) == 0u;
}
";

/// The same where a zone has no seat for its own shaders: `stream::seats`. Its trees stand far off, and as whole squares they
/// looked otherwise on arrival than after a visit. Here nothing else is coming, so what this look can't cut stays whole and as
/// it was: gone would be worse than square.
pub fn cut_where_it_can() -> String {
    let code = group(&[], Alpha::Mask);
    let whole = hole(&[]);
    debug_assert_eq!((code.matches(LIT).count(), code.matches(&whole).count(), whole.matches(IF_HOLE).count()), (1, 1, 1));
    let cut = whole.replacen(IF_HOLE, &format!("  let cuts = ws_is_cut(v.ids.y, p);\n  if (cuts) {{ there = ws_cut_by_picture(v.ids.y, p); }}\n{IF_HOLE}"), 1);
    let lit = format!("  if (cuts) {{\n{BOTH_SIDES}  }}\n{LIT}  if (cuts) {{\n{SKY_BACK}  }}\n");
    code.replacen(&whole, &cut, 1).replacen(LIT, &lit, 1) + PICTURE + IS_CUT
}

/// One text for all that the painted look draws, solid, cut out or see-through: which one a cluster is its flags say. The
/// same picture as from the three texts for one of them each. The card takes longer to draw with it, since anything might
/// have a hole, but a phone makes it in the time that one of those takes, so the first pictures wear it.
pub fn every_look() -> String {
    // `cluster_flags` MASK, and BLEND and ADD.
    let (cut_out, through) = ("((v.ids.z >> 24u) & 8u) != 0u", "((v.ids.z >> 24u) & 48u) != 0u");
    let ([_, solid, thick], [_, _, thin]) = (ends(Alpha::Solid), ends(Alpha::Blend));
    let code = floored();
    let once = |code: String, was: &str, is: &str| {
        debug_assert_eq!(code.matches(was).count(), 1, "{was}");
        code.replacen(was, is, 1)
    };
    let code = once(code, solid, &format!("  if (!({through})) {{\n  {solid}  }}\n"));
    let code = once(code, thick, &format!("      if ({through}) {{\n  {thin}      }} else {{\n{thick}      }}\n"));
    // Light that is only added says so before the haze, as `ends` has it for a text of its own.
    let code = once(code, FOGGED, &format!("  ws_adds = ((v.ids.z >> 24u) & {}u) != 0u;\n{FOGGED}", format::cluster_flags::ADD));
    // What is cut out has its level where a floor has the number of its picture.
    let code = once(code, "if (layer == 0u) {", &format!("if (layer == 0u || {cut_out}) {{"));
    let hole = format!("  if ({cut_out}) {{\n{PICTURE_HOLE}{BOTH_SIDES}  }}\n");
    once(code, LIT, &format!("{hole}{LIT}  if ({cut_out}) {{\n{SKY_BACK}  }}\n")) + PICTURE
}

const SUN_HOLES: &str = include_str!("wgsl/sun_holes.wgsl");

/// What a zone's shader cuts out by a picture it cuts at any distance, and without its near page too, though
/// there the painted look gives the colours: that knows no picture, and a fir on a square would stand there as a
/// whole square. Of such a square most is hole. So a pixel first asks only how opaque it is, for which the
/// compiler keeps little more than a look at the picture, and a hole ends there, before colour, light and haze.
fn hole(shaders: &[ZoneShader]) -> String {
    let baked = "ws_baked(v.baked, v.col.a, unlit, ws_finish(v.ids), p).alpha";
    let mut out = String::from("  var there = 1.0;\n");
    if shaders.is_empty() {
        writeln!(out, "  there = {baked};").unwrap();
    } else {
        out.push_str("  {\n    let m = ws_materials[v.ids.y];\n    switch (v.ids.z & 7u) {\n");
        for (i, s) in shaders.iter().enumerate() {
            writeln!(
                out,
                "      case {i}u: {{ there = surface_{}(p, m, z).alpha; }}",
                s.name
            )
            .unwrap();
        }
        writeln!(out, "      default: {{ there = {baked}; }}\n    }}\n  }}").unwrap();
    }
    out.push_str(
        "  if (there < f32((v.ids.z >> 16u) & 255u) / 255.0) { discard; return vec4f(0.0); }\n",
    );
    out
}

/// The world's one sky, or what a zone's own shader still paints over it: all below the horizon, or, in a space like the sea, everything.
/// There the pixel has the look of that space, as far as its sky covers the world's: `ws_look_here` in shade.wgsl says how that is written.
pub fn sky(shader: Option<&ZoneShader>) -> String {
    let body = match shader {
        None => "  let shown = vec4f(ws_heaven(d, length(across) + length(down)), ws_frame.blend.z);\n".to_string(),
        Some(s) => format!(
            "  let part = ws_frame.heaven[9][v.which & 3u];\n  \
             let over = select(smoothstep(0.03, -0.02, d.y), 1.0, part < 0.0);\n  \
             let world = ws_heaven(d, length(across) + length(down));\n  \
             if (over <= 0.0) {{ return vec4f(world, ws_frame.blend.z); }}\n  \
             let m = ws_materials[u32(own.y)];\n  \
             let eye = ws_frame.cam_pos.xyz - vec3f(own.z, 0.0, own.w);\n  \
             let p = PixelIn(eye, d, vec2f(0.0), vec4f(1.0), vec4f(0.0), -d, 1e6, 1.0, 1.0, \
             ws_frame.cam_pos.w, 0.0, vec2f(0.0), vec2f(0.0), \
             across, down, vec3f(0.0), true, v.clip.xy, 1e6);\n  \
             let s = surface_{}(p, m, z);\n  \
             ws_gone = 1.0 - over * abs(part);\n  \
             let shown = vec4f(mix(world, (s.color + s.glow) * z.sun_col.w, over), ws_look_here(v.clip.xy, z));\n",
            s.name
        ),
    };
    join(
        shader.map_or(&[][..], std::slice::from_ref),
        None,
        &SKY.replace("//@SKY\n", &body),
    )
}

/// The sky out of a small picture that was drawn before: `Setup::sky_smaller`.
pub fn small_sky() -> String {
    join(&[], None, SMALL_SKY)
}

/// How many workgroups of `fill` go in one row, since they may be more than fit.
pub(crate) const FILL_ROW: &str = "const FILL_ROW = 4096u;\n";

/// The steps from the streamer's list of pages to the draws, in order. Each is one small
/// compute shader: pages, copies of models, their parts, plants, clusters, what to do if not all
/// fits, sizes of the draw lists, the order in them, indices. The first five may run twice.
pub fn cut_steps(sizes: &crate::rows::PoolSizes) -> [(&'static str, String); 11] {
    if !sizes.trials.lean {
        return steps(sizes, [HIDDEN, HIDDEN_POINTS]);
    }
    let mut all = steps(sizes, [&hidden_fine(), HIDDEN_POINTS]);
    all[4].1 = all[4].1.replacen("  //@first\n", TOO_SMALL, 1);
    all
}

/// What `pyramid_fine` made, in squares of half the side. As far as with the usual ones it looks at up to 16 of the largest each way.
fn hidden_fine() -> String {
    HIDDEN.replacen("ws_frame.screen.xy / 8.0;", "ws_frame.screen.xy / 4.0;", 1).replacen("if (count.x * count.y > 64)", "if (count.x * count.y > 256)", 1)
}

/// The same picture of what hides for a computer whose list is short. All far land lies in a few rows of the picture, and a square of
/// eight pixels there nearly always reaches over the edge of the hill in front.
pub fn pyramid_fine() -> String {
    PYRAMID.replacen("const SQUARE = 4;", "const SQUARE = 2;", 1)
}

/// And from the light, where the hiders' depth lies in one number a pixel: `HIDES`. A sample for each pixel of the screen, as with four
/// in a picture of half the size, and squares as large as in `pyramid_fine`.
pub fn pyramid_of_light() -> String {
    let (from, to) = PYRAMID.split_once("  return min(\n").expect("four samples are read");
    let (_, to) = to.split_once("  );\n").expect("and no more");
    format!("{from}  return textureLoad(ws_depth, at, 0).r;\n{to}").replacen("texture_depth_multisampled_2d", "texture_2d<f32>", 1)
}

/// For whatever hides, behind its own `vs`: its depth as a colour of sixteen bits. It is a thousandth farther than it stands, more than
/// those bits are ever off, so nothing is taken for hidden that isn't.
pub const HIDES: &str = "
@fragment fn fs_hides(@builtin(position) at: vec4f) -> @location(0) vec4f {
  return vec4f(max(at.z * 0.9990234375 - 5.9604645e-8, 0.0), 0.0, 0.0, 0.0);
}
";

/// A cluster of a copy that is smaller than half a pixel shows nowhere. The land's own go on: many small ones side by side may be a hill.
const TOO_SMALL: &str = "  if (placed.bits == FROM_TABLE && placed.instance != ws_cell_row(placed.material & 0x1fffu).instance && ws_frame.soft.w >= 0.0
      && radius * ws_frame.screen.y < 0.5 * length(ws_frame.up.xyz) * length(at)) { return; }
";

/// Those of `cut_steps` that ask what is hidden and without which there is no picture, each with its place there, but without that
/// question: what answers it isn't made yet when the first pictures are drawn. A phone makes them in half the time. They read and
/// write the same as the whole ones, and where `Frame::soft` says that nothing is hidden, what they do is the same too.
pub fn first_steps(sizes: &crate::rows::PoolSizes) -> [(usize, &'static str, String); 3] {
    let mut all = steps(sizes, [HIDES_NOTHING, HIDES_NO_POINTS]).map(Some);
    [0, 1, 4].map(|at| all[at].take().map(|(name, code)| (at, name, code)).expect("each once"))
}

/// `hides`: the texts that say what is hidden, for balls and for the points of a cluster.
fn steps(sizes: &crate::rows::PoolSizes, [hidden, points]: [&str; 2]) -> [(&'static str, String); 11] {
    let lean = sizes.trials.lean;
    let sizes = format!(
        "const INDICES = {}u;\nconst SEEN = {}u;\nconst PLACED = {}u;\n\
         const SPOTS = {}u;\nconst CHORES = {}u;\n{FILL_ROW}",
        sizes.indices, sizes.seen, sizes.placed, sizes.spots, sizes.chores
    );
    [
        (
            "main",
            format!("{WORLD}{CUT}{hidden}{CELL_TABLE}{OFFER}{CUT_PAGES}"),
        ),
        (
            "place",
            format!("{WORLD}{HELPERS}{CUT}{hidden}{CELL_TABLE}{CUT_COPIES}"),
        ),
        (
            "choose",
            format!("{WORLD}{CUT}{CELL_TABLE}{OFFER}{CUT_PARTS}"),
        ),
        (
            "grow",
            format!("{WORLD}{HELPERS}{CUT}{hidden}{CELL_TABLE}{OFFER}{PLANT}{GROW}"),
        ),
        ("cull", format!("{WORLD}{CUT}{hidden}{points}{CELL_TABLE}{CULL}")),
        ("crowd", format!("{sizes}{WORLD}{CUT}{CROWD}")),
        ("share", format!("{sizes}{WORLD}{CUT}{SHARE}")),
        ("sheets", format!("{WORLD}{CUT}{IN_ORDER}")),
        ("order", format!("{sizes}{WORLD}{CUT}{ORDER}{BUCKETS}")),
        ("sums", format!("{WORLD}{CUT}{SUMS}")),
        ("fill", format!("{sizes}{WORLD}{CUT}{FILL}{BUCKETS}")),
    ]
    .map(|(name, code)| (name, if lean { with_coarse_way_out(name, code) } else { code }))
}

/// How small a copy looks, as a rank: by how many times its ball's radius it is away. `ws_rank` goes by the distance of the zone, and
/// to that all of one's own zone is near, and a giant tree on the skyline as far as the grass at its foot.
const RANK_NEAR: &str = "fn ws_rank_near(far: f32, radius: f32) -> u32 { return min(u32(4.0 * log2(1.0 + max(far, 0.0) / max(10.0 * radius, 1e-3))), RANKS / 2u - 1u) * 2u + 1u; }\n";
/// `main` asks before it knows how a copy is turned, so it takes a rank that is never above that of `place`.
const RANK_FIRST: &str = "var<private> ws_lies: u32;\nvar<private> ws_limit: u32;\nvar<private> ws_tree: bool;\n";

/// A copy that finds no room is drawn as if it were so many times as far away. In its very last form a fir is a bare trunk, since its
/// crown ends before that: the next forms still have one.
/// And metres from which on trees get coarser sooner than all else. Half of a picture's triangles were leaves of trees farther off than
/// that. One `d` metres away has the detail of `d * (d / CROWNS_FROM) ^ CROWNS_BY`, and never less than one three times as far. A coarser
/// form has fewer leaves that are wider, so its crown stays as full. But that is for trees that look small, going over between `CROWNS_DOTS`:
/// giant firs 300 m away are hundreds of pixels wide, and their twigs were plates.
/// The very last form of many crowns is a box, or nothing but a trunk, and the one before it can be the same. Such a form is off by over
/// `BOX_ERROR` of the tree's ball. A tree whose ball is over `BOX` pixels wide never shows these two, however full the list is: what it
/// `wants` then grows until the form before them is wholly there. In between the one goes over into the other.
const COARSER: &str = "const COARSER = 4.0;\nconst CROWNS_FROM = 60.0;\nconst CROWNS_BY = 1.0;\nconst CROWNS_DOTS = vec2f(60.0, 150.0);\nconst BOX = vec2f(12.0, 18.0);\nconst BOX_ERROR = 0.045;
fn ws_no_box(wants: f32, cell: Cell, first: u32, parts: u32, radius: f32, at: vec3f, round: f32, coarse: bool) -> f32 {
  let middle = length(at - ws_frame.detail.xyz);
  let dots = round / max(middle, 1e-3) * ws_frame.screen.y / length(ws_frame.up.xyz);
  if (dots <= BOX.x) { return wants; }
  var k = 0u;
  while (k < parts && ws_part_error(cell, first + k) > 1e30) { k++; }
  if (k >= parts) { return wants; }
  let last = ws_part_error(cell, first + k);
  if (last < BOX_ERROR * 2.0 * radius) { return wants; }
  // A step's error is at most half of the one before it.
  while (k + 1u < parts && ws_part_error(cell, first + k) > 0.55 * last) { k++; }
  let error = max(ws_part_error(cell, first + k), 0.03 * 2.0 * radius);
  let far = select(middle + round, max(middle + round, COARSER * max(middle - round, round)), coarse);
  // Its reach is just so much longer that the slide of `choose` is over, by the same band as there, and the next form begins no sooner. Softened,
  // half the error still has 0.71 of the reach: with 1.85 times the distance that form came too, with several times the triangles.
  let band = min(0.445, 1.0 - 0.5 * exp2(min(0.5, ws_frame.soft.y)));
  let needs = 0.995 / (1.0 - band) * far * smoothstep(BOX.x, BOX.y, dots);
  let more = needs / max(ws_reach(error, wants), 1e-6);
  if (more <= 1.0) { return wants; }
  // Softened, the reach grows only with the root.
  return wants * select(more, more * more, ws_reach(error, wants * more) < 0.999 * needs);
}
";

/// When the lists are full, all distances at which copies leave shrink by one number. A tree gets thin by that, down to its trunk, and a fir
/// 40 m away stood there as a bare pole. So here it is only what looks small that goes: a copy counts as farther off by as much as it is
/// farther than `LARGE` times its ball's radius, up to that number. And a tree's distance never shrinks: its crown would go before its
/// trunk. If the list of triangles is short, `crowd` makes whole trees coarser instead. `ws_starts_at` is the same the other way round, for a shape that stands
/// in for such a copy. It begins a little nearer, for its ball may be larger than that of what it stands for.
const THINS: &str = "const LARGE = 12.0;\nfn ws_thins(far: f32, radius: f32) -> f32 { return far * clamp(far / (LARGE * max(radius, 1e-3)), 1.0, ws_frame.right.w); }\nfn ws_starts_at(far: f32, starts: f32, radius: f32) -> f32 {\n  let at = min(max(starts / ws_frame.right.w, min(starts, sqrt(starts * 0.8 * LARGE * radius))), ws_frame.copies.x);\n  return clamp((far - at) / STARTS_IN + 1.0, 0.0, 1.0);\n}\n";

/// For `Trials::lean`, whose list of triangles is short: what of the steps is written otherwise, step by step. If the list is full,
/// copies count by how small they look, and those that find no room are drawn in a coarser shape, down to a quarter of the
/// size of the last whole ones. Only what is smaller still is left out. As it was, a full list took away all copies of one's own zone.
const COARSE_WAY_OUT: [(&str, &str, &str); 46] = [
    // Where the short list lets a meadow stand less far out, those that stay get wider. But only from where the first ones go: nearer than that
    // all are there, and wheat had ears like flat flakes right before the eye.
    ("grow", "clamp(1.0 / max(ws_frame.cut.y, 0.01), 1.0, 1.75)",
     "clamp(min(1.0 / max(ws_frame.cut.y, 0.01), far / max(reach / 8.0 * ws_frame.cut.y * select(1.0, own, own > 0.0), 0.1)), 1.0, 1.75)"),
    ("main", "@compute @workgroup_size(64)\n", THINS),
    ("place", "@compute @workgroup_size(64)\n", THINS),
    // How large its copies are isn't known there, so whatever none of them can be is all that goes.
    ("main", "(page_far - ROUNDED) * ws_frame.right.w > some.gone_at", "page_far - ROUNDED > some.gone_at"),
    ("main", "  let far = (length(at - ws_frame.detail.xyz) - ROUNDED) * ws_frame.right.w;\n  if (run.gone_at > 0.0 && far >= run.gone_at) { return false; }\n",
     "  let off = length(at - ws_frame.detail.xyz) - ROUNDED;\n  if (run.gone_at > 0.0 && off >= run.gone_at) { return false; }\n"),
    ("main", "  if (!ws_ball_in_view(at, run.reach * big + 2.0 + ROUNDED)) { return false; }\n",
     "  let far = select(ws_thins(off, run.ball * big), off, ws_tree);\n  if (run.gone_at > 0.0 && far >= run.gone_at) { return false; }\n  if (!ws_ball_in_view(at, run.reach * big + 2.0 + ROUNDED)) { return false; }\n"),
    ("main", "ws_starts(length(at - ws_frame.detail.xyz) + ROUNDED, run.thin_from)", "ws_starts_at(length(at - ws_frame.detail.xyz) + ROUNDED, run.thin_from, run.ball * big)"),
    ("place", "    let far = length(ws_from_eye(carrier, pos) - ws_frame.detail.xyz) * ws_frame.right.w;\n",
     "    let off = length(ws_from_eye(carrier, pos) - ws_frame.detail.xyz);\n    let far = select(ws_thins(off, big * ball.w), off, tree);\n"),
    ("place", "ws_starts(length(ws_from_eye(carrier, pos) - ws_frame.detail.xyz), thin_from)", "ws_starts_at(length(ws_from_eye(carrier, pos) - ws_frame.detail.xyz), thin_from, big * ball.w)"),
    ("main", "  if (end != 0u && rank + 1u >= end) { return; }   // copies rank right after their land\n",
     "  ws_lies = rank + 1u;\n  ws_limit = select(0xffffffffu, end + (atomicLoad(&ws_spots_next.instances) & 255u), end != 0u);\n"),
    ("main", "  let carrier = select(cell.instance,", "  if (!stands && ws_lies >= ws_limit) { return; }\n  let carrier = select(cell.instance,"),
    ("main", "    var listed = 0u;\n",
     "    var listed = 0u;\n    ws_tree = stands && ws_tables[MODELS_AT + (cell.models + (ws_pages[run] & 0xffffu)) * 8u + 2u] != 0u;\n    if (stands) { ws_lies = RANKS - 1u; }\n"),
    ("main", "  // Less than half of one of the 255 steps is nothing in `place`",
     "  let lies = ws_rank_near(length(at) - run.reach * big - ROUNDED, run.ball * big);\n  if (lies >= ws_limit) { return false; }\n  ws_lies = min(ws_lies, lies);\n  // Less than half of one of the 255 steps is nothing in `place`"),
    ("main", "ws_spots_next.wanted[rank + 1u]", "ws_spots_next.wanted[ws_lies]"),
    ("place", "  // Shrinking away doesn't change which detail it asks for",
     "  let lies = ws_rank_near(length(at) - ball.w * big, ball.w * big);\n  let coarse = ws_spots_done[6] != 0u && lies >= ws_spots_done[6];\n  if (coarse && lies >= ws_spots_done[6] + (ws_spots_done[4] & 255u)) { return; }\n  if (!tree && ws_dots(at, ball.w * big) < LEAST_DOTS) { return; }\n  atomicAdd(&ws_chores_next.wanted[RANKS + select(RANKS / 2u, 0u, tree) + (lies >> 1u)], 1u);\n  // Shrinking away doesn't change which detail it asks for"),
    // Its rank goes along in the last five bits of its size, and both steps reckon with the size that comes of it.
    ("place", "  var few = 0u;\n", "  if (coarse) { away = max(away, unpack2x16float(pack2x16float(vec2f(min(COARSER * max(nearest, ball.w * big), 60000.0), 0.0))).x); nearest = away; }\n  let marked = bitcast<f32>((bitcast<u32>(wants) & ~31u) | (lies >> 1u));\n  var few = 0u;\n"),
    ("place", " * big * ws_frame.cut.x >= nearest", " * marked * ws_frame.cut.x >= nearest"),
    // Crowns get coarser sooner, the whole copy by one number: so it has no hole and nothing twice.
    ("place", "  var nearest = ", "  let sooner = clamp(CROWNS_BY * log2(max(length(at - ws_frame.detail.xyz), 1.0) / CROWNS_FROM), 0.0, 1.5);\n  var wants = big * select(1.0, exp2(-sooner * (1.0 - smoothstep(CROWNS_DOTS.x, CROWNS_DOTS.y, ws_dots(at, ball.w * big)))), tree);\n  if (tree && (!coarse || lies < (ws_spots_done[4] >> 9u))) { wants = ws_no_box(wants, cell, first_part, parts, ball.w, at, ball.w * big, coarse); }\n  var nearest = "),
    ("place", "ws_reach(ws_part_error(cell, first_part + top), big)", "ws_reach(ws_part_error(cell, first_part + top), wants)"),
    ("place", "@compute @workgroup_size(64)\n", COARSER),
    ("place", "@compute @workgroup_size(64)\n", DOTS),
    ("place", "| leaves, shrunk, big);", "| leaves, shrunk, marked);"),
    ("place", "ws_chores_next.wanted[ws_rank(cell.cell, true)]", "ws_chores_next.wanted[lies]"),
    ("choose", "  let rank = ws_rank(cell.cell, true);", "  let rank = (bitcast<u32>(chore.big) & 31u) * 2u + 1u;"),
    // A cluster goes along with whether its copy is a large one, in a bit that the number of its zone's row never has. So what finds no
    // room is a whole small copy, and never the trunk of a large one, whose clusters are narrow.
    ("choose", "@compute @workgroup_size(64)\n", LARGE_COPIES),
    ("choose", "ws_offer(c, chore.instance, row, ", "ws_offer(c, chore.instance, row | select(0u, OF_LARGE, (bitcast<u32>(chore.big) & 31u) < ws_large_ranks()), "),
    ("cull", "    let cell = ws_cell_row(material);\n", "    material &= 0x1fffu;\n    let cell = ws_cell_row(material);\n"),
    // Plants of fields have no rank, so what they take is off the room before all others share it. The rest is for coarse copies.
    ("crowd", "f32(room / 3u) * 0.9", "max(f32(room / 3u) - plants, f32(room / 3u) * 0.4) * 0.8"),
    ("crowd", "  let drawn = f32(indices) / 3.0 * ", "  let plants = f32(atomicLoad(&ws_lists.steps[1021]));\n  let drawn = max(f32(indices) / 3.0 - plants, 0.0) * "),
    // All land comes before all copies, and stays. As it was, a full list left a zone 850 m away as its far shape: a tower was a spike.
    ("crowd", "  var end = 0u;\n",
     "  let dropped = atomicLoad(&ws_spots_next.lost) + atomicLoad(&ws_chores_next.lost);
  var land = vec2f(0.0);
  for (var i = 0u; i < RANKS; i += 2u) {
    land += vec2f(f32(atomicLoad(&ws_clusters_next.wanted[i])), f32(atomicLoad(&ws_clusters_next.wanted[RANKS + i])) * share);
  }
  // Counted, not reckoned: what of the list is neither plants nor copies.
  let own = f32(indices) / 3.0 - plants - f32(atomicLoad(&ws_lists.steps[1022]));
  land.y = max(land.y * 0.5, own * f32(clusters) / f32(max(had, 1u)) * f32(seen) / f32(clamp(seen, 1u, SEEN - WARM_CLUSTERS)));
  let rest = max(f32(room / 3u) - plants, 0.0) * 0.98;
  let stays = land.y <= rest && sum.x + land.x <= most.x;
  // Ranks go by how large a thing looks: up to this one all are over `LARGE_DOTS`.
  let large = ws_large_ranks();
  // Up to this one all are over `BOXED_DOTS`.
  let near = min(u32(4.0 * log2(1.0 + ws_frame.screen.y / length(ws_frame.up.xyz) / (10.0 * BOXED_DOTS))) + 1u, large);
  var trees = 0u;
  var things = 0u;
  var held = 0u;
  for (var i = 0u; i < large; i++) {
    held = select(held, trees, i == near);
    trees += atomicLoad(&ws_chores_next.wanted[RANKS + i]);
    things += atomicLoad(&ws_chores_next.wanted[RANKS + RANKS / 2u + i]);
  }
  held = select(held, trees, near == large);
  let coarsest = f32(trees) * BOX_TRIANGLES + f32(things) * THING_TRIANGLES;
  let better = max(rest - land.y - coarsest, 0.0);
  var bounds = most;
  if (stays) {
    sum += vec4f(land, 0.0, 0.0);
    // Coarse copies have clusters too.
    bounds.x = max(bounds.x * 0.8, sum.x);
    // Trees that may never be a box come before the best forms of others.
    bounds.y = sum.y + better * 0.5 - clamp(f32(held) * CROWN_TRIANGLES - better * 0.5, 0.0, better * 0.5);
  }
  var end = 0u;\n"),
    // Many that are looked at face away, and then the shorter list of those that are seen holds what is left.
    ("crowd", "vec4f(f32(min(PLACED, SEEN) - FAR_SHAPES),", "vec4f(min(f32(PLACED - FAR_SHAPES), f32(SEEN - FAR_SHAPES) * f32(had) / f32(clamp(seen, 1u, had + 1u))),"),
    ("crowd", "any(sum > most)", "any(sum > bounds)"),
    ("crowd", "@compute @workgroup_size(256)\n", FORMS),
    ("crowd", "@compute @workgroup_size(256)\n", LARGE_COPIES),
    // The largest crowns that find no room for their best form still get the one before the box: those over `BOXED_DOTS` out of all that is left,
    // and smaller ones out of half of it. Behind a hill whole trees stood as green boxes 58 dots wide.
    ("crowd", "  end = max(end, 1u);\n", "  end = max(end, 1u);
  var crowns = end / 2u;
  var left = better * select(0.0, 0.5, stays);
  for (; crowns < large; crowns++) {
    left -= f32(atomicLoad(&ws_chores_next.wanted[RANKS + crowns])) * CROWN_TRIANGLES;
    // Large ones may take the other half too. What all of it isn't enough for gets its last form: a box is whole, and a crown out of a full list isn't.
    if (left < select(better * select(0.0, -0.5, stays), 0.0, crowns >= near)) { break; }
  }\n"),
    ("crowd", "    let grow = select(1.0, more,", "    let grow = select(select(1.0, 0.0, stays), more,"),
    ("main", "  let instead = end != 0u &&", "  let instead = end != 0u && (atomicLoad(&ws_spots_next.instances) & 256u) == 0u &&"),
    // Clusters and triangles are fewer that way. A list of copies or parts that is full is as full with coarse ones.
    ("crowd", "  atomicStore(&ws_spots_next.instances, 0u);", "  atomicStore(&ws_spots_next.instances, select(0u, max(16u, large * 2u - min(end, large * 2u)), dropped == 0u) | select(0u, 256u, stays) | ((crowns * 2u) << 9u));"),
    ("crowd", "  atomicStore(&ws_lists.seen, ws_lists.already);\n", "  atomicStore(&ws_lists.seen, ws_lists.already);\n  atomicStore(&ws_lists.steps[1019], min(trees, 0xffffu) | (min(things, 0xffffu) << 16u));\n  atomicStore(&ws_lists.steps[1020], max(u32(select(0.15 * rest, rest - min(land.y, rest), stays)), 1u));\n"),
    ("main", "@compute @workgroup_size(64)\n", RANK_NEAR),
    ("main", "@compute @workgroup_size(64)\n", RANK_FIRST),
    ("place", "@compute @workgroup_size(64)\n", RANK_NEAR),
    // What the list is made of, in the last three words of `steps`, which no list has: `GpuSample::made_of`.
    ("cull", "  atomicAdd(&ws_lists.rows[list], triangles * 3u);\n",
     "  atomicAdd(&ws_lists.rows[list], triangles * 3u);\n  let made = select(select(select(3u, 2u, any(ws_home(inst) != ws_frame.cam_cell.xy)), 1u, placed.instance >= ws_frame.counts.z), 0u, (inst.space & GROWN) != 0u);\n  if (made < 3u) { atomicAdd(&ws_lists.steps[1021u + made], triangles); }\n"),
    // Whatever was reckoned wrong, copies only get what land and plants leave, and small ones less of it: so never the ground has a hole.
    // What a large one loses by that is told, and detail gives way until nothing is lost.
    ("cull", "  //@drawn\n",
     "  let left = atomicLoad(&ws_lists.steps[1020]);\n  if (left != 0u && placed.instance >= ws_frame.counts.z && (inst.space & GROWN) == 0u) {\n    let large = placed.bits == FROM_TABLE && (placed.material & 0x8000u) != 0u;\n    if (atomicAdd(&ws_lists.steps[1018], triangles) + triangles > select(left - left / 4u, left, large)) {\n      if (large) { atomicAdd(&ws_lists.lost, triangles); }\n      if (large && (c.flags & LOOSE) != 0u) { atomicAdd(&ws_lists.steps[1017], triangles); }\n      return;\n    }\n  }\n  //@drawn\n"),
    // How much of that were leaves goes in the last ten bits: `GpuSample::lost_leaves`.
    ("share", "ws_lists.seen), lost, ws_clusters_done[3]",
     "ws_lists.seen), min(lost, 0x3fffffu) | (min((atomicLoad(&ws_lists.steps[1017]) + 2047u) / 2048u, 1023u) << 22u), ws_clusters_done[3]"),
    ("share", "max(ws_chores_done[3], ws_chores_done[6]), 0u, 0u);",
     "max(ws_chores_done[3], ws_chores_done[6]), min(atomicLoad(&ws_lists.steps[1021]) / 2048u, 1023u) | (min(atomicLoad(&ws_lists.steps[1022]) / 2048u, 1023u) << 10u) | (min(atomicLoad(&ws_lists.steps[1023]) / 2048u, 1023u) << 20u), atomicLoad(&ws_lists.steps[1019]));"),
];

/// If not all fits: land first, then plants, which have a share of their own, then the coarsest form of every copy over so many dots, and
/// what is left goes to better forms, the largest first. Half of it to the best, half to crowns that would be a box. Triangles that a
/// form has: counted in the trees' files, and reckoned for all other things.
const FORMS: &str = "const BOX_TRIANGLES = 15.0;\nconst THING_TRIANGLES = 60.0;\nconst CROWN_TRIANGLES = 400.0;\nconst BOXED_DOTS = 45.0;\n";
/// Ranks go by how large a thing looks: in the first so many all copies are over `LARGE_DOTS`. `stream` has the same: `Brain::look_for_left`.
const LARGE_COPIES: &str = "const LARGE_DOTS = 6.4;\nconst OF_LARGE = 0x8000u;\nfn ws_large_ranks() -> u32 { return min(u32(4.0 * log2(1.0 + ws_frame.screen.y / length(ws_frame.up.xyz) / (10.0 * LARGE_DOTS))) + 1u, RANKS / 2u); }\n";
/// Dots from one side of a ball to the other. Whatever isn't a tree ends below `LEAST_DOTS`.
const DOTS: &str = "const LEAST_DOTS = 1.5;\nfn ws_dots(at: vec3f, radius: f32) -> f32 { return radius * ws_frame.screen.y / (length(ws_frame.up.xyz) * max(length(at), 1e-3)); }\n";

/// A lean computer's, for whoever goes through all texts.
fn lean_sizes() -> crate::rows::PoolSizes {
    let trials = crate::rows::Trials { lean: true, tight: true, ..Default::default() };
    crate::rows::PoolSizes { trials, ..crate::rows::PoolSizes::LAPTOP }.lean()
}

fn with_coarse_way_out(name: &str, code: String) -> String {
    COARSE_WAY_OUT.iter().filter(|w| w.0 == name).fold(code, |code, &(_, from, to)| {
        if [RANK_NEAR, RANK_FIRST, COARSER, FORMS, LARGE_COPIES, DOTS, THINS].contains(&to) { code.replacen(from, &format!("{to}{from}"), 1) } else { code.replacen(from, to, 1) }
    })
}

/// The step `cull` for a world drawn in two passes, see passes.wgsl: for what showed in the last world, and for all others.
/// `once`: the first lists only what is solid and large on the screen, for its depth alone, and the second all that shows: `Setup::once`.
pub fn cull_in_two(sizes: &crate::rows::PoolSizes, once: u32) -> [String; 2] {
    let key = "  let name = ws_key(placed.cluster, inst);\n";
    let first = format!("{key}  if ((c.flags & SEE_THROUGH) != 0u || !ws_has(ws_showed(), name)) {{ return; }}\n");
    let second = "  ws_put(ws_shows_now(), name);\n  if ((c.flags & SEE_THROUGH) == 0u && ws_has(DRAWN, name)) { return; }\n";
    let whole = format!("const INDICES = {}u;\n{WORLD}{CUT}{HIDDEN}{HIDDEN_POINTS}{CELL_TABLE}{PASSES}{CULL}", sizes.indices).replacen("  //@names\n", "  names: array<atomic<u32>>,\n", 1);
    if once > 0 {
        // What has holes would need its own shader for each pixel.
        let least = f64::from(once) / 1000.0;
        let large = format!("  if ((c.flags & CUT_OUT) != 0u || radius < {least:?} * length(ws_frame.up.xyz) * max(dot(at, ws_frame.forward.xyz), 1e-3)) {{ return; }}\n");
        return [
            whole.replacen("const ASKS = true;", "const ASKS = false;", 1).replacen("  //@first\n", &format!("{first}{large}"), 1).replacen("  //@drawn\n", "  if (!ws_fits(triangles)) { return; }\n", 1),
            whole.replacen("  //@first\n", key, 1).replacen("  //@second\n", "  ws_put(ws_shows_now(), name);\n", 1),
        ];
    }
    [
        whole
            .replacen("const ASKS = true;", "const ASKS = false;", 1)
            .replacen("  //@first\n", &first, 1)
            .replacen("  //@drawn\n", "  if (!ws_fits(triangles)) { return; }\n  ws_put(DRAWN, name);\n", 1),
        whole
            .replacen("  //@begin\n", "  if (id.x == 0u) { ws_lists.already = atomicLoad(&ws_lists.names[FIRST]); }\n", 1)
            .replacen("  //@first\n", key, 1)
            .replacen("  //@second\n", second, 1),
    ]
}

/// The picture of what hides, from the depth of the world's first pass, which has a sample for each of its own.
pub fn whole_pyramid() -> String {
    PYRAMID.replacen("const SQUARE = 4;", "const SQUARE = 8;", 1)
}

/// Which steps of the cut ask what is hidden, and so have a second bind group.
pub const ASKS: [bool; 11] = [
    true, true, false, true, true, false, false, false, false, false, false,
];

/// Picks what hides other things.
pub fn cover() -> String {
    format!("{WORLD}{CUT}{CELL_TABLE}{COVER}")
}

/// Draws it.
pub fn cover_draw() -> String {
    format!("{WORLD}{COVER_DRAW}")
}

/// Picks near trunks, rocks and houses for the second round: `trunks.rs`.
pub fn trunks() -> String {
    let sizes = format!("const HIDE_DRAWS = {}u;\nconst HIDE_ROOM = {}u;\n", crate::rows::HIDE_SLOTS * 2, crate::rows::HIDE_ROOM);
    format!("{sizes}{WORLD}{CUT}{CELL_TABLE}{TRUNKS}")
}

/// The same on a lean computer, whose cut has a bit of its own above the number of the zone's row.
pub fn trunks_lean() -> String {
    trunks().replacen("ws_cell_row(placed.material & 0xffffu)", "ws_cell_row(placed.material & 0x1fffu)", 1)
}

/// Notes which pages a picture shows: `shown.rs`.
pub fn shown() -> String {
    format!("const SEEN_AT = {}u;\n{WORLD}{SHOWN}", crate::rows::SEEN_AT)
}

/// The rule for where plants stand, for a test that compares it with the cook's.
pub fn plant_rule() -> String {
    format!("{HELPERS}{PLANT}")
}

fn uses_screen(shaders: &[ZoneShader]) -> bool {
    shaders.iter().any(|s| s.wgsl.contains("ws_screen"))
}

/// What a mirror shows where it has no picture: the world's sky, or in a space without one its gradient.
fn far_sky(sky: Option<&ZoneShader>) -> String {
    let mut far = "fn ws_far_sky(d: vec3f, z: ZoneRow) -> vec3f {\n".to_string();
    if sky.is_some() {
        // A mirror is rough anyway, so a fixed size does. Whoever shows it multiplies by the exposure of its own zone.
        far.push_str("  if (ws_own(z).y > 0u) { return ws_heaven(d, 0.004) / max(z.sun_col.w, 1e-6); }\n");
    }
    far.push_str("  return ws_space_sky(d, z);\n}\n");
    far
}

/// How many words an array may have that a shader keeps for itself. The card's driver sets room aside for the largest one in
/// all shaders, times all the pixels it can work on at once: a table of 224 words cost 150 MB. docs/memory.md.
pub const OWN_WORDS: u32 = 32;

/// A shader's text with each table of plain numbers as a `const` instead of a `let`. The numbers are the same, but a `const`
/// lies in the shader itself, and a `let` in every pixel's own memory.
pub fn tables(code: &str) -> String {
    let mut out = String::with_capacity(code.len() + 64);
    let mut rest = code;
    while let Some(at) = rest.find("let ") {
        let (before, from) = rest.split_at(at);
        let value = from.split(';').next().and_then(|line| line.split_once('='));
        let word = !before.ends_with(|c: char| c.is_ascii_alphanumeric() || c == '_');
        let table = word && value.is_some_and(|(_, v)| v.trim_start().starts_with("array<") && plain(v));
        out.push_str(before);
        out.push_str(if table { "const " } else { "let " });
        rest = &from["let ".len()..];
    }
    out + rest
}

/// Whether nothing stands in it but numbers, and arrays and vectors of them.
fn plain(value: &str) -> bool {
    let kind = |w: &str| {
        let vector = w.strip_prefix("vec").is_some_and(|v| v.len() <= 2 && v.starts_with(['2', '3', '4']));
        vector || matches!(w, "array" | "f32" | "u32" | "i32")
    };
    let mut words = value.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '.'));
    words.all(|w| w.is_empty() || w.starts_with(|c: char| c.is_ascii_digit() || c == '.') || kind(w))
}

fn join(shaders: &[ZoneShader], sky: Option<&ZoneShader>, entry: &str) -> String {
    let zone: usize = shaders.iter().map(|s| s.wgsl.len() + 1).sum();
    let ours = WORLD.len() + HELPERS.len() + SHADE.len() + WHOLE.len() + ONCE.len() + SCREEN.len() + entry.len();
    let mut out = String::with_capacity(ours + zone);
    out.push_str(WORLD);
    out.push_str(HELPERS);
    out.push_str(SHADE);
    let screen = uses_screen(shaders);
    // A sky's text comes in with its haze, so it counts too.
    for (name, text) in [("ws_whole", WHOLE), ("ws_once", ONCE), ("ws_own_look", OWN_LOOK)] {
        let reads = |s: &ZoneShader| s.wgsl.contains(name);
        if shaders.iter().any(reads) || hazes(sky, shaders) && sky.is_some_and(reads) {
            out.push_str(text);
        }
    }
    if screen {
        out.push_str(SCREEN);
    }
    if let Some(s) = sky.filter(|_| hazes(sky, shaders)) {
        // It comes with all of its group, and every pipeline of the zone takes it: so only what it needs. The marks of low
        // graphics are comments, which `needed` leaves out, so a text that has any goes in whole.
        let roots = [format!("haze_{}", s.name)];
        let text = tables(&s.wgsl);
        out.push_str(&if text.contains(MARKS[0]) { text } else { crate::parts::needed(&text, &roots).join("\n") });
    }
    if screen || entry.contains("ws_heaven(") {
        out.push_str(HEAVEN);
    }
    if screen {
        out.push('\n');
        out.push_str(&far_sky(sky));
    }
    for s in shaders {
        out.push_str(&tables(&s.wgsl));
        out.push('\n');
    }
    out.push_str(entry);
    out
}

/// The same shader for packed pages of shapes. Before `in_two`, which changes how it reads. Doing it twice does no harm.
pub fn tight(code: &str) -> String {
    code.replacen(POINTS[0], POINTS[1], 1)
}

/// What `thin` changes: a corner hands on how far away it is, and no longer the whole way to the eye, 4 bytes for 12, for millions of
/// triangles. The pixel works the way out from its own place. With the distance that the card itself gives a pixel, joints between
/// paving stones frayed (2026-12-30). Not for the sun's picture: nothing in it gets smaller with the distance. The last word stands
/// for a number of `Half4`'s kind.
pub const THIN: [(&str, &str); 4] = [
    ("  @location(0) @interpolate(perspective, centroid) to_eye: vec4f,   // and baked sky\n", "  @location(7) far: f32,   // along the way one looks, in metres\n  @location(0) @interpolate(perspective, centroid) sky: HALF,   // baked\n"),
    ("  return Packed(v.clip, vec4f(v.to_eye, v.light.y), ", "  return Packed(v.clip, v.clip.w, HALF(v.light.y), "),
    (
        "fn ws_unpack(p: Packed) -> Varying {\n",
        "// Frame.right and Frame.up reach the edges of the picture.\n\
         fn ws_to_eye(at: vec2f, far: f32) -> vec3f {\n  \
           let n = at * ws_frame.screen.zw * 2.0 - 1.0;\n  \
           return -(ws_frame.forward.xyz + ws_frame.right.xyz * n.x - ws_frame.up.xyz * n.y) * far;\n}\n\
         fn ws_unpack(p: Packed) -> Varying {\n  let to_eye = ws_to_eye(p.clip.xy, p.far);\n",
    ),
    (
        "-p.to_eye.xyz - ws_base(inst), p.to_eye.xyz, vec3f(p.nrm.xyz), p.uv, vec4f(p.col), vec4f(p.extra), vec4f(p.baked),\n                 vec2f(f32(p.nrm.w), p.to_eye.w)",
        "-to_eye - ws_base(inst), to_eye, vec3f(p.nrm.xyz), p.uv, vec4f(p.col), vec4f(p.extra), vec4f(p.baked),\n                 vec2f(f32(p.nrm.w), f32(p.sky))",
    ),
];
/// With `thin` 2, after `THIN`: its row, its flags and which room of its copy it belongs to go in one whole number. The flags are those that
/// a pixel asks for: TWO_SIDED, FLAT, UNLIT and LOOSE. For up to `THIN_ROWS` rows.
const THIN_ID: [(&str, &str); 6] = [
    ("  @location(6) @interpolate(flat) ids: vec2u,   // its row in `ws_seen`; space | cluster flags << 16 | PACKED_BARE | PACKED_GROUND\n",
     "  @location(6) @interpolate(flat) id: u32,   // its row in `ws_seen` | PACKED_GROUND | PACKED_BARE | flags << 19 | room << 23\n"),
    ("const PACKED_BARE = 0x1000000u;\nconst PACKED_GROUND = 0x2000000u;", "const PACKED_BARE = 0x40000u;\nconst PACKED_GROUND = 0x20000u;"),
    ("  let ids = v.ids.x | ((v.ids.z >> 24u) << 16u) | ", "  let room = v.ids.x - (ws_instances[v.ids.w].space & 0x7fffu);\n  let id = row | (((v.ids.z >> 24u) & 7u) << 19u) | ((v.ids.z >> 31u) << 22u) | (room << 23u) | "),
    ("vec2u(row, ids));\n}\n", "id);\n}\n"),
    ("  let seen = ws_seen[p.ids.x];\n", "  let seen = ws_seen[p.id & 0x1ffffu];\n"),
    ("  let look = select(seen.material & 0xffffu, BAKED, (p.ids.y & PACKED_GROUND) != 0u);\n  let bits = ws_bits(seen.bits, (p.ids.y & PACKED_BARE) != 0u) | ((p.ids.y & 0xff0000u) << 8u);\n",
     "  let look = select(seen.material & 0xffffu, BAKED, (p.id & PACKED_GROUND) != 0u);\n  let bits = ws_bits(seen.bits, (p.id & PACKED_BARE) != 0u) | (((p.id >> 19u) & 7u) << 24u) | (((p.id >> 22u) & 1u) << 31u);\n"),
];
const THIN_SPACE: (&str, &str) = ("vec4u(p.ids.y & 0xffffu, look, bits, seen.instance)", "vec4u((inst.space & 0x7fffu) + (p.id >> 23u), look, bits, seen.instance)");
pub const THIN_ROWS: u32 = 1 << 17;
/// And the painted look of what is solid hands on no more than it reads: 44 bytes. Its colour's fourth number is the copy's own there, and the
/// place in the picture of the ground follows from where the pixel lies.
const THIN_PAINTED: [(&str, &str); 7] = [
    ("  @location(0) @interpolate(perspective, centroid) sky: HALF,   // baked\n  @location(1) @interpolate(perspective, centroid) uv: vec2f,\n",
     "  @location(0) @interpolate(perspective, centroid) more: vec2<HALF>,   // baked sky, how much of it is ground\n"),
    ("  @location(3) @interpolate(perspective, centroid) col: Half4,\n  @location(4) @interpolate(perspective, centroid) extra: Half4,\n", ""),
    ("  return Packed(v.clip, v.clip.w, HALF(v.light.y), v.uv, ", "  return Packed(v.clip, v.clip.w, vec2<HALF>(vec2f(v.light.y, v.extra.x)), "),
    ("Half4(v.col), Half4(v.extra), Half4(v.baked)", "Half4(v.baked)"),
    ("  return Varying(p.clip, -to_eye - ws_base(inst), to_eye, vec3f(p.nrm.xyz), p.uv, vec4f(p.col), vec4f(p.extra), vec4f(p.baked),\n",
     "  let pos = -to_eye - ws_base(inst);\n  let off = pos - vec3f(inst.r0.w, inst.r1.w, inst.r2.w);\n  \
      let east = vec3f(inst.r0.x, inst.r1.x, inst.r2.x);\n  let south = vec3f(inst.r0.z, inst.r1.z, inst.r2.z);\n  \
      let uv = vec2f(dot(off, east) / dot(east, east), dot(off, south) / dot(south, south)) / CELL + 0.5;\n  \
      return Varying(p.clip, pos, to_eye, vec3f(p.nrm.xyz), uv, vec4f(vec3f(p.baked.rgb), inst.tint.a), vec4f(f32(p.more.y), 0.0, 0.0, 0.0), vec4f(p.baked),\n"),
    ("f32(p.sky))", "f32(p.more.x))"),
    THIN_SPACE,
];
/// What only the painted look of solid things has, and what of it has more to say than that.
const PAINTED: &str = "  light = ws_shade(baked, p, z);\n  alpha = baked.alpha;\n";
const SAYS_MORE: [&str; 3] = ["ws_kept(raw.uv", "  var there = 1.0;\n", "ws_floor(v, p"];

/// All that comes after `THIN`. `has`: whether the shader's text has this in it.
pub fn thinner(thin: u32, has: impl Fn(&str) -> bool) -> impl Iterator<Item = &'static (&'static str, &'static str)> {
    let painted = has(PAINTED) && has("  alpha = ws_look_here(v.clip.xy, z);\n") && !SAYS_MORE.iter().any(|s| has(s));
    let last: &[_] = if painted { &THIN_PAINTED } else { const { &[THIN_SPACE] } };
    let all: [&[_]; 2] = if thin > 1 { [&THIN_ID, last] } else { [&[], &[]] };
    all.into_iter().flatten()
}

/// Only a text with one of these is worth a look by `signs`.
pub const FAR_LOOKS: [&str; 3] = [LIVE, MOVES, NEAR_PAGE];
/// In every entry: which page has the zone's own colours.
const NEAR_PAGE: &str = "  var near = ws_near_page(page);\n";
/// For a page with `rows::STAYS`, in the entry, in what goes on to the pixels, and in the step `cull`: what these say instead.
const STAYING: [(&str, &str); 6] = [
    ("  return select(near, near * PIECE_WORDS, near < MISSING);", "  return select(near, (near & 0xfffffffu) * PIECE_WORDS, near < MISSING);"),
    (NEAR_PAGE, "  let stays = ((ws_pages[page + 14u] - 1u) >> 28u) == 1u;\n  var near = ws_near_page(page);\n"),
    ("ws_bits(placed.bits, bare) | (c.flags << 24u)", "ws_bits(placed.bits, bare) | select(0u, 0x2000u, stays) | (c.flags << 24u)"),
    ("select(0u, PACKED_GROUND, v.ids.y == BAKED);", "select(0u, PACKED_GROUND, v.ids.y == BAKED) | select(0u, 0x4000000u, (v.ids.z & 0x2000u) != 0u);"),
    ("((p.ids.y & 0xff0000u) << 8u);", "((p.ids.y & 0xff0000u) << 8u) | ((p.ids.y & 0x4000000u) >> 13u);"),
    (
        "  if (placed.bits == FROM_TABLE && !baked && !by_near && length(at) - radius > ws_frame.blend.y &&",
        "  let own_page = ws_page_of(placed.cluster);\n  let stays = ((ws_pages[own_page + 14u] - 1u) >> 28u) == 1u;\n  \
         if (placed.bits == FROM_TABLE && !baked && !by_near && length(at) - radius > select(ws_frame.blend.y, 240.0, stays) &&",
    ),
];
/// A coarse shape of smoke has no shader of its own any more, and its painted tube stood there as a shard. So what is round and one sees through
/// gets clearer towards its outline. Water and glass are flat, and stay as they are.
const SOFT: &str = "  let bent = fwidth(v.nrm);
  let soft = mix(1.0, 0.6 * smoothstep(0.2, 1.0, abs(dot(p.nrm, p.view))), smoothstep(0.004, 0.02, bent.x + bent.y + bent.z));\n";
/// In the step `cull`: what a shader still moves.
const MOVES: &str = "  let moves = (bits & 8u) != 0u && length(at) - c.radius * grow < ws_frame.blend.y;\n";
/// Only what one doesn't see through has it: `ends`.
const SOLID: &str = "  alpha = ws_look_here(v.clip.xy, z);\n";

const LIVE: &str = "  let live = 1.0 - smoothstep(ws_frame.blend.x, ws_frame.blend.y, p.dist);\n";

/// On a computer with a short list zones' own look ends near by, and a sign past that is a blank board. So what is cut out by a picture, has one
/// side and nothing that says it from afar keeps its look as far as anywhere else, where `View::signs_far` says so. The streamer goes by the
/// same: `load::READ_ON_SIGNS`. Nothing for a text without such shaders.
///
/// And what one sees through, smoke or spray, keeps its own in every zone: painted it's a slab. So do the pages that `STAYING` is about, trains.
/// Both are what `Brain::keeps_look` marks.
pub fn signs(code: &str) -> Option<String> {
    if !FAR_LOOKS.iter().any(|t| code.contains(t)) {
        return None;
    }
    let code = STAYING.iter().fold(code.to_string(), |code, (was, is)| code.replacen(was, is, 1));
    if code.contains(MOVES) {
        return Some(code.replacen(MOVES, &MOVES.replace("ws_frame.blend.y", "select(ws_frame.blend.y, 240.0, (c.flags & SEE_THROUGH) != 0u)"), 1));
    }
    if !code.contains(LIVE) {
        return Some(code);
    }
    if !code.contains(SOLID) {
        let far = |text: &str| text.replace("ws_frame.blend.x, ws_frame.blend.y", "160.0, 240.0");
        let live = format!("{}{SOFT}", far(LIVE));
        let code = code.replacen(LIVE, &live, 1).replacen("alpha = baked.alpha;", "alpha = baked.alpha * soft;", 1);
        return Some(code.replacen(KEEP_MOVE, &far(KEEP_MOVE), 1).replacen(HOLD_MOVE, &far(HOLD_MOVE), 1));
    }
    let mut which = 0u32;
    for i in 0..GROUP_SIZE {
        let Some((_, rest)) = code.split_once(&format!("      case {i}u: {{ s = surface_")) else { continue };
        let Some((name, _)) = rest.split_once('(') else { continue };
        let says_more = code.contains(&format!("fn far_{name}(")) || format::far::ends_of(&code, name);
        which |= u32::from(!says_more) << i;
    }
    let sign = format!("(ws_frame.cam_cell.w & 8) != 0 && ((v.ids.z >> 24u) & TWO_SIDED) == 0u && (({which}u >> (v.ids.z & 7u)) & 1u) != 0u");
    let sign = if which != 0 && code.contains("fn fs_sun(") { sign } else { "false".into() };
    let live = format!(
        "  var until = ws_frame.blend.xy;\n  \
         if ((v.ids.z & 0x2000u) != 0u || ({sign})) {{ until = max(until, vec2f(160.0, 240.0)); }}\n  \
         let live = 1.0 - smoothstep(until.x, until.y, p.dist);\n"
    );
    Some(code.replacen(LIVE, &live, 1))
}

/// The word in `THIN` that is one of these, whole floats or half ones as in `HALVES`.
pub const HALF: [&str; 3] = ["HALF", "f32", "f16"];

/// Where a shader finds the second of two buffers with pages: `PoolSizes::first_piece`.
pub const PAGES_ON: u32 = 18;

/// The same shader where the pages lie in two buffers, `first` of them in the first one: on a card that binds too little at once,
/// or where some come late. Only there: each word of a page costs a comparison more. What it was made of doesn't change, and doing it twice does no harm.
pub fn in_two(code: &str, first: u32) -> String {
    const ONE: &str = "@group(0) @binding(1) var<storage, read> ws_pages: array<u32>;\n";
    const READ: &str = "ws_pages[";
    let two = format!(
        "@group(0) @binding(1) var<storage, read> ws_pages_1: array<u32>;\n\
         @group(0) @binding({PAGES_ON}) var<storage, read> ws_pages_2: array<u32>;\n\
         fn ws_page_word(at: u32) -> u32 {{\n  \
           if (at < {0}u) {{ return ws_pages_1[at]; }}\n  \
           return ws_pages_2[at - {0}u];\n}}\n",
        first * (crate::rows::PAGE_BYTES / 4)
    );
    let code = code.replacen(ONE, &two, 1);
    let mut out = String::with_capacity(code.len() + 4096);
    let mut rest = code.as_str();
    // For each bracket that is open: whether it was one of ours.
    let mut open = Vec::new();
    while let Some(at) = rest.find(['[', ']']) {
        let ours = rest[..=at].ends_with(READ);
        if rest.as_bytes()[at] == b'[' {
            open.push(ours);
            out.push_str(if ours { &rest[..=at - READ.len()] } else { &rest[..=at] });
            out.push_str(if ours { "ws_page_word(" } else { "" });
        } else {
            out.push_str(&rest[..at]);
            out.push(if open.pop() == Some(true) { ')' } else { ']' });
        }
        rest = &rest[at + 1..];
    }
    out + rest
}

/// A shader of the engine's own.
pub struct Own {
    pub name: String,
    pub code: String,
    /// Who runs it, and so what it gets to read.
    pub painter: Painter,
    /// Values for the constants that the page works out from the card.
    pub given: &'static [(&'static str, f64)],
}

/// Every text that the engine makes a module of by itself. A check that asks all browsers asks for these. What makes a new
/// module belongs in here.
pub fn own() -> Vec<Own> {
    use crate::rows::PoolSizes;
    let mut all = Vec::new();
    let mut put = |name, code, painter| all.push(Own { name, code, painter, given: &[] });
    for bits in 0..Uses::ALL_BITS as u8 {
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            put(format!("painted look, {alpha:?}, uses {bits}"), Uses::from_bits(bits).code(&group(&[], alpha)), Painter::World);
        }
    }
    // As the page makes them: with the world's air, or without it where no zone has any.
    for (air, of) in [(true, ""), (false, ", without air")] {
        let shared = |code: String| Uses { air, ..Uses::ALL }.code(&code);
        put(format!("painted look with floors{of}"), shared(floored()), Painter::Floors);
        put(format!("painted look of the ring road{of}"), shared(road()), Painter::World);
        put(format!("painted look, cut out by its picture{of}"), shared(cut_by_picture()), Painter::Floors);
        put(format!("painted look, cut out where a picture says so{of}"), shared(cut_where_it_can()), Painter::World);
        put(format!("painted look of everything{of}"), shared(every_look()), Painter::Floors);
    }
    put("sky".into(), sky(None), Painter::World);
    put("sky out of a small picture".into(), small_sky(), Painter::World);
    put("the last picture, moved".into(), WARP.into(), Painter::Warp);
    put("heroes".into(), crate::hero::code(), Painter::Hero);
    put("light of a hero".into(), crate::hero::light_code(), Painter::HeroLight);
    put("a hero's picture, halved".into(), crate::hero::HALVE.into(), Painter::Halve);
    put("crowd".into(), crate::crowd::code(), Painter::Crowd);
    put("bodies".into(), crate::bodies::code(crate::bodies::PLAIN), Painter::Bodies);
    let whole = format!("const BODY_HOLES = 32u;\nconst BODY_LIT = true;\n{}", crate::bodies::PLAIN);
    put("bodies without holes".into(), crate::bodies::code(&whole), Painter::Bodies);
    put("shadows of bodies".into(), crate::bodies::code(crate::bodies::PLAIN), Painter::BodiesShade);
    put("under the shadows of bodies".into(), crate::bodies::falls_code(), Painter::BodiesFalls);
    put("steps of the crowd".into(), crate::crowd::steps_code(), Painter::CrowdSteps);
    put("steps of bodies".into(), crate::bodies::tight_steps_code(), Painter::CrowdSteps);
    put("steps of bodies on phones".into(), crate::bodies::few_steps_code(), Painter::CrowdSteps);
    put("names".into(), crate::names::code(), Painter::Names);
    put("what hides".into(), cover_draw(), Painter::CoverDraw);
    put("trunks that hide".into(), trunks(), Painter::Trunks);
    put("trunks that hide on a lean computer".into(), trunks_lean(), Painter::Trunks);
    put("pages shown".into(), shown(), Painter::Shown);
    put("pyramid".into(), PYRAMID.into(), Painter::Pyramid);
    put("fine pyramid".into(), pyramid_fine(), Painter::Pyramid);
    put("pyramid of the light".into(), pyramid_of_light(), Painter::LightPyramid);
    put("what hides, into the light".into(), cover_draw() + HIDES, Painter::CoverDraw);
    put("bloom".into(), BLOOM.into(), Painter::Glow);
    put("shafts of sun".into(), SHAFTS.into(), Painter::Shafts);
    put("shafts of sun by what hides".into(), shafts_by_hiders(), Painter::Shafts);
    put("shafts of sun by the grid".into(), shafts_by_grid(), Painter::Shafts);
    put("sunbeams".into(), BEAMS.into(), Painter::Beams);
    put("tone".into(), TONE.into(), Painter::Tone);
    put("tone with dark lines".into(), contact(), Painter::Contact);
    put("lens".into(), LENS.into(), Painter::Lens);
    put("eye".into(), EYE.into(), Painter::Lens);
    put("tone of the first pictures".into(), first_tone(4), Painter::Tone);
    put("tone of the first pictures, one sample a pixel".into(), first_tone(1), Painter::Tone);
    for (pools, sizes) in [
        ("large", PoolSizes::LAPTOP),
        ("lean", lean_sizes()),
        ("middle", PoolSizes::MIDDLE),
        ("small", PoolSizes::SMALL),
        ("phone", PoolSizes::PHONE),
        ("iphone", PoolSizes::IPHONE),
        ("tiny", PoolSizes::TINY),
    ] {
        for (step, code) in cut_steps(&sizes) {
            put(format!("{step}, {pools} pools"), code, Painter::Cut);
        }
        for (_, step, code) in first_steps(&sizes) {
            put(format!("{step} of the first pictures, {pools} pools"), code, Painter::Cut);
        }
    }
    let [first, second] = cull_in_two(&PoolSizes::LAPTOP, 0);
    let [depth, once] = cull_in_two(&PoolSizes::LAPTOP, 20);
    let own = |name: &str, code: String, painter| Own { name: name.into(), code, painter, given: &[] };
    all.extend([own("cull, first pass", first, Painter::Cut), own("cull, second pass", second, Painter::Cut), own("cull, depth first", depth, Painter::Cut), own("cull, all at once", once, Painter::Cut), own("whole pyramid", whole_pyramid(), Painter::Pyramid)]);
    all.push(Own { name: "cover".into(), code: cover(), painter: Painter::Cover, given: &[("LEAST", 0.05), ("MOST", 9.0)] });
    // And as a card gets them that needs the pages in two buffers, which only phones' sizes ever have.
    let two = all.iter().filter(|o| o.code.contains("ws_pages[") && !["large", "lean", "middle", "small"].iter().any(|n| o.name.ends_with(&format!(", {n} pools"))));
    let two = two.map(|o| Own { name: format!("{}, pages in two", o.name), code: in_two(&o.code, crate::rows::PAGES_A_PIECE), painter: o.painter, given: o.given });
    let two: Vec<_> = two.collect();
    all.extend(two);
    all
}

/// `ws_sun` of entry.wgsl with what it names, for the texts that lay a body's shadow on the ground: they take away the sun that
/// the ground's own pixel has there. It is cut out of there, so there is only one, and the world's own texts stay as they are.
/// And how much light is left without it.
pub(crate) fn sun_read() -> String {
    SUN_PARTS.iter().map(|part| cut_out(part).expect("entry.wgsl has it")).chain([include_str!("wgsl/ground_sky.wgsl")]).collect()
}
const SUN_PARTS: [[&str; 2]; 3] = [
    ["@group(0) @binding(15) var ws_sun_picture", "\n// What a corner hands on"],
    ["const TWO_SIDED = ", "const BARE = "],
    ["fn ws_sun(", "\n// `dx` and `dy` are how far"],
];
fn cut_out([from, to]: &[&str; 2]) -> Option<&'static str> {
    let rest = &ENTRY[ENTRY.find(from)?..];
    Some(&rest[..rest.find(to)?])
}

/// Lines that are there for the shadow picture, each with what stands there for a page that never draws one: `Setup::sunless`.
/// `ws_sun` in entry.wgsl begins to read it at the first and ends at the second, and all between becomes a comment. By the third
/// the step `fill` would list triangles for it. The lines have no mark of their own, so what a zone's cook has made stays as it is.
pub const SUN_READ: [(&str, &str); 3] = [
    (
        "  if (to_sun.w == 0.0 || (u32(look) & 1u) == 0u || distance(own_sun, to_sun.xyz) > 1e-4) { return baked; }\n",
        "  return baked;   /*\n",
    ),
    ("  return mix(sun / 16.0, baked, part);\n", "  */\n"),
    ("  let any_order = ws_frame.soft.w < 0.0;\n", "  let any_order = false;\n"),
];

/// The same text without a shadow picture. The page does it with its own strings.
pub fn without_sun(code: &str) -> String {
    SUN_READ.iter().fold(code.to_string(), |code, (from, to)| code.replacen(from, to, 1))
}

/// The lines round `ws_beyond` in shade.wgsl, each with what stands there in low graphics: `Setup::low`. The cheap one of
/// cheap_haze.wgsl comes in, and all between becomes a comment. Whoever asks for it asks for the cheap one then.
pub const HAZE_READ: [(&str, &str); 2] = [
    ("fn ws_beyond(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {\n", concat!(include_str!("wgsl/cheap_haze.wgsl"), "/*\n")),
    ("  return color * (1.0 - ws_gone) + (hazy + shown) / max(z.sun_col.w, 1e-6);\n}\n", "*/\n"),
];

/// The same text with the cheap haze. The page does it with its own strings.
pub fn with_cheap_haze(code: &str) -> String {
    HAZE_READ.iter().fold(code.to_string(), |code, (from, to)| code.replacen(from, to, 1))
}

/// The end of `ws_tex` in shade.wgsl, and what stands there in low graphics: only the mip that is nearer, and no mixing. Each
/// mip is three reads of a table that wait for each other, before the picture itself.
pub const TEX_READ: (&str, &str) = (
    concat!(
        "  if (ws_has_small && (flags & 24u) == 16u) { return textureSampleLevel(ws_small, ws_round, at * size.x / 512.0, flags >> 5u, lod); }\n",
        "  let low = u32(lod);\n  let a = ws_tile(first_mip, mips, flags, at, low);\n  let between = fract(lod);\n",
        "  if (between < 0.02) { return a; }\n  return mix(a, ws_tile(first_mip, mips, flags, at, low + 1u), between);\n"
    ),
    "  if (ws_has_small && (flags & 24u) == 16u) { return textureSampleLevel(ws_small, ws_round, at * size.x / 512.0, flags >> 5u, floor(lod + 0.5)); }\n  return ws_tile(first_mip, mips, flags, at, u32(lod + 0.5));\n",
);

/// The same text with one mip instead of two. The page does it with its own strings.
pub fn with_one_mip(code: &str) -> String {
    code.replacen(TEX_READ.0, TEX_READ.1, 1)
}

/// The marks round what a zone's shader does in high graphics alone, and what it does in low ones instead. `high()` of
/// packages/sdk/src/graphics.ts writes them: `/*ws_high*/ this /*ws_low or that*/`, with nothing between them and the text.
/// To whoever doesn't know them, the cook's own reader and older pages, they are comments, and it is the high text.
pub const MARKS: [&str; 3] = ["/*ws_high*/", "/*ws_low ", "*/"];

/// What stays of a text in high or in low graphics, from where to where, one after another. None: all of it, for it has no
/// mark. `find` says where a word next stands from there on, and `all` how long the text is, both in the same units.
pub(crate) fn stays(low: bool, all: usize, find: impl Fn(&str, usize) -> Option<usize>) -> Option<Vec<Range<usize>>> {
    let (mut parts, mut at) = (Vec::new(), 0);
    let next = |mark: &str, from: usize| find(mark, from).map(|i| i..i + mark.len());
    while let Some(high) = next(MARKS[0], at) {
        let Some(other) = next(MARKS[1], high.end) else { break };
        let Some(end) = next(MARKS[2], other.end) else { break };
        parts.push(at..high.start);
        parts.push(if low { other.end..end.start } else { high.end..other.start });
        at = end.end;
    }
    if parts.is_empty() {
        return None;
    }
    parts.push(at..all);
    Some(parts)
}

/// A text as the card gets it in high or in low graphics. In high ones no byte of the marks is left, so a zone that begins to
/// use them has the same shaders there as before, and nobody makes them anew. The page does it with its own strings.
pub fn for_graphics(code: &str, low: bool) -> String {
    match stays(low, code.len(), |word, from| code[from..].find(word).map(|i| from + i)) {
        Some(parts) => parts.into_iter().map(|p| &code[p]).collect(),
        None => code.to_string(),
    }
}

/// What is wrong with the marks in a zone's shader, if anything is.
pub fn wrong_marks(code: &str) -> Option<&'static str> {
    let both = [false, true].map(|low| for_graphics(code, low));
    if both.iter().any(|c| c.contains("/*ws_high") || c.contains("/*ws_low")) {
        return Some("a mark of high() without its other half, or one inside another");
    }
    // `tables` comes first, so it has to see a table as it will be.
    if [false, true].into_iter().zip(&both).any(|(low, c)| for_graphics(&tables(code), low) != tables(c)) {
        return Some("a table of numbers that begins or ends inside high(). It has to stand in there whole, from its `let` to its `;`");
    }
    None
}

/// What stands in front of a module with half floats, and the line of entry.wgsl that they change.
pub const HALVES: [&str; 3] = ["enable f16;\n", "alias Half4 = vec4f;", "alias Half4 = vec4<f16>;"];

/// Names a group by its code (FNV-1a, 64 bits). The cook may supply a stronger hash.
pub fn content_hash(wgsl: &str) -> u64 {
    wgsl.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ b as u64).wrapping_mul(0x0000_0100_0000_01b3)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn module_info(module: &naga::Module) -> naga::valid::ModuleInfo {
        naga::valid::Validator::new(
            naga::valid::ValidationFlags::all(),
            naga::valid::Capabilities::all(),
        )
        .validate(module)
        .unwrap()
    }

    fn check(code: &str) -> naga::Module {
        let module = naga::front::wgsl::parse_str(code)
            .unwrap_or_else(|e| panic!("{}", e.emit_to_string(code)));
        naga::valid::Validator::new(
            naga::valid::ValidationFlags::all(),
            naga::valid::Capabilities::all(),
        )
        .validate(&module)
        .unwrap_or_else(|e| panic!("{}", e.emit_to_string(code)));
        module
    }

    /// A body's shadow on the ground asks for the sun with the very text that the ground asks with, once.
    #[test]
    fn whoever_lays_a_shadow_asks_for_the_sun_as_the_ground_does() {
        let ground = group(&[], Alpha::Solid);
        let read = sun_read();
        assert_eq!((read.matches("\nfn ").count() + read.starts_with("fn ") as usize, read.matches("@binding").count()), (2, 2), "{read}");
        for part in SUN_PARTS {
            assert!(ground.contains(cut_out(&part).unwrap()), "{part:?}");
        }
        for code in [crate::hero::code(), crate::crowd::code(), crate::bodies::code(crate::bodies::PLAIN)] {
            assert!(code.contains(&read) && code.matches("fn ws_sun(").count() == 1);
            // Without it both get what the cook stored, as before: on phones and in low graphics.
            assert!(!without_sun(&code).split("fn ws_sun(").nth(1).unwrap().split("/*").next().unwrap().contains("ws_sun_picture"));
        }
    }

    /// Whatever a phone draws the world with does without the shadow picture, a zone's own shaders too.
    #[test]
    fn a_phone_reads_no_shadow_picture() {
        let zone = [shader("sea", true), shader("wood", false)];
        let alphas = [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add];
        let zones = alphas.iter().map(|&a| (format!("a zone's group, {a:?}"), group(&zone, a)));
        let more = [("a zone's sky".to_string(), sky(Some(&zone[1])))];
        let mut had = 0;
        // Sunbeams are made of the shadow picture: where none is drawn the renderer makes none of their steps (`has_beams`).
        let own = own().into_iter().filter(|o| !matches!(o.painter, Painter::Beams));
        for (name, code) in own.map(|o| (o.name, o.code)).chain(zones).chain(more) {
            let less = without_sun(&code);
            let (reads, lists) = (code.contains("(ws_sun_picture, "), code.contains("\nfn fill("));
            assert_eq!(SUN_READ.map(|(from, _)| code.matches(from).count()), [reads, reads, lists].map(usize::from), "{name}");
            if less == code {
                continue;
            }
            had += 1;
            let module = check(&less);
            let info = module_info(&module);
            for (h, v) in module.global_variables.iter() {
                let is_suns = v.name.as_ref().is_some_and(|n| n.starts_with("ws_sun_"));
                let used = (0..module.entry_points.len()).any(|i| !info.get_entry_point(i)[h].is_empty());
                assert!(!is_suns || !used, "{name} still reads {:?}", v.name);
            }
        }
        assert!(had > 12, "{had}");
        // What a leaf gets of the sun stands before it, and stays.
        assert!(without_sun(&group(&[], Alpha::Solid)).split("/*").next().unwrap().contains("if (ws_in_crown) { baked = min("));
    }

    /// In low graphics every text that asks for the haze of a zone past its border gets the cheap one, once. A text that
    /// doesn't ask stays as it is.
    #[test]
    fn low_graphics_have_a_cheap_haze_past_a_border() {
        let zone = [shader("sea", true), shader("wood", false)];
        let alphas = [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add];
        let zones = alphas.iter().map(|&a| (format!("a zone's group, {a:?}"), group(&zone, a)));
        let more = [("a zone's sky".to_string(), sky(Some(&zone[1]))), ("a zone's look from afar".to_string(), super::far(&[]))];
        let cheap = HAZE_READ[0].1;
        // The page's own strings take a dollar for something else.
        assert!(!cheap.contains('$') && cheap.matches("/*").count() == 1);
        let said = |code: &str| code.lines().map(|l| l.split("//").next().unwrap()).collect::<Vec<_>>().join("\n");
        assert!(!said(cheap).contains("pow("));
        // The sky is asked for only where a number of the frame says so.
        let (before, asks) = cheap.split_once("    if (here.w > 0.0 && left < 0.015) {\n").unwrap();
        assert!(!said(before).contains("ws_sky_behind") && asks.split_once("\n    }\n").unwrap().0.contains("ws_sky_behind("));
        let mut had = 0;
        for (name, code) in own().into_iter().map(|o| (o.name, o.code)).chain(zones).chain(more) {
            let less = with_cheap_haze(&code);
            let has = code.contains("fn ws_beyond(") as usize;
            // Each line stands in a text once, or the page would leave the second.
            assert_eq!(HAZE_READ.map(|(from, _)| code.matches(from).count()), [has; 2], "{name}");
            if has == 0 {
                assert_eq!(less, code, "{name}");
                assert!(!said(&code).contains("ws_beyond("), "{name} asks for what it hasn't");
                continue;
            }
            had += 1;
            check(&less);
            let (before, rest) = less.split_once(cheap).unwrap();
            let (gone, after) = rest.split_once("*/\n").unwrap();
            assert!(gone.starts_with("  if (ws_frame.up.w == 0.0) { return color; }\n") && !gone.contains("\nfn "), "{name}");
            // All else is as in high graphics, so whoever asked still does.
            assert_eq!(format!("{before}{}{gone}{}{after}", HAZE_READ[0].0, HAZE_READ[1].0), code, "{name}");
        }
        assert!(had > 12, "{had}");
    }

    /// In low graphics whoever reads a texture through `ws_tex` reads one mip of it, and nothing else of the text changes.
    #[test]
    fn low_graphics_read_one_mip() {
        let zone = [shader("sea", true), shader("wood", false)];
        let alphas = [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add];
        let zones = alphas.iter().map(|&a| (format!("a zone's group, {a:?}"), group(&zone, a)));
        let more = [("a zone's sky".to_string(), sky(Some(&zone[1]))), ("a zone's look from afar".to_string(), super::far(&[]))];
        let mut had = 0;
        for (name, code) in own().into_iter().map(|o| (o.name, o.code)).chain(zones).chain(more) {
            let has = code.contains("fn ws_tex(") as usize;
            assert_eq!(code.matches(TEX_READ.0).count(), has, "{name}");
            let less = with_one_mip(&code);
            assert_eq!(less.replacen(TEX_READ.1, TEX_READ.0, 1), code, "{name}");
            if has == 1 {
                had += 1;
                check(&less);
                let body = less.split_once("fn ws_tex(").unwrap().1.split_once("\n}\n").unwrap().0;
                assert!(body.matches("ws_tile(").count() == 1 && !body.contains("mix("), "{name}");
            }
        }
        assert!(had > 5, "{had}");
    }

    /// A zone's shader says what it does in high graphics alone. There its text is the one without any mark, to the byte, in
    /// every way it is drawn, and in low ones it is what it would be if the zone had written only the cheap one.
    #[test]
    fn a_shader_may_do_less_in_low_graphics() {
        const DEAR: &str = " * ws_fbm2(p.uv * 3.0, 4)";
        const CHEAP: &str = " * 0.5";
        // One in the middle of a line, and a helper with a table that only the first one needs.
        let write = |helper: &str, factor: &str| {
            let mut s = shader("leaf", true);
            s.wgsl = format!("{helper}{}", s.wgsl.replacen("+ ws_live(0u)", &format!("{factor} + ws_live(0u)"), 1));
            s
        };
        let table = "fn leaf_dear(i: u32) -> f32 {\n  let t = array<f32, 3>(0.1, 0.2, 0.3); return t[i % 3u]; }\n";
        let dear = format!("{DEAR} * leaf_dear(u32(p.px.x))");
        let mark = |high: &str, low: &str| format!("/*ws_high*/{high}/*ws_low {low}*/");
        let (high, low) = (write(table, &dear), write("", CHEAP));
        let marked = write(&mark(table, ""), &mark(&dear, CHEAP));
        assert_eq!(wrong_marks(&marked.wgsl), None);
        assert!(marked.wgsl.len() > high.wgsl.len() && low.wgsl.len() < high.wgsl.len());
        let other = shader("sea", false);
        let ways = |s: &ZoneShader| {
            let two = [s.clone(), other.clone()];
            let groups = [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add].map(|a| group(&two, a));
            groups.into_iter().chain([sky(Some(s)), group_under(Some(s), std::slice::from_ref(&other), Alpha::Solid)]).collect::<Vec<_>>()
        };
        for ((marked, high), low) in ways(&marked).iter().zip(ways(&high)).zip(ways(&low)) {
            check(marked);
            assert!(for_graphics(marked, false) == high && for_graphics(marked, true) == low);
            check(&high);
            check(&low);
            // Whoever has none keeps every byte, in both.
            assert!([false, true].iter().all(|&l| for_graphics(&high, l) == high && for_graphics(&low, l) == low));
        }
        for own in own() {
            assert_eq!(stays(true, own.code.len(), |word, from| own.code[from..].find(word).map(|i| from + i)), None, "{}", own.name);
        }
    }

    #[test]
    fn half_a_mark_is_told() {
        for (code, right) in [
            ("a", true),
            ("/*ws_high*/a/*ws_low b*/ /*ws_high*/c/*ws_low */", true),
            ("/* other */ /*ws_high*/a // so\n/*ws_low b*/", true),
            ("/*ws_high*/a", false),
            ("a/*ws_low b*/", false),
            ("/*ws_high*/a/*ws_high*/b/*ws_low c*//*ws_low d*/", false),
            ("/*ws_high*/let t = array<f32, 2>(1.0, 2.0);/*ws_low let t = array<f32, 2>(0.0, 1.0);*/", true),
            ("let t = /*ws_high*/array<f32, 2>(1.0, 2.0)/*ws_low array<f32, 2>(0.0, 1.0)*/;", false),
        ] {
            assert_eq!(wrong_marks(code).is_none(), right, "{code}");
        }
        assert_eq!(for_graphics("x/*ws_high*/a/*ws_low b*/y/*ws_high*/c/*ws_low */z", false), "xaycz");
        assert_eq!(for_graphics("x/*ws_high*/a/*ws_low b*/y/*ws_high*/c/*ws_low */z", true), "xbyz");
    }

    /// A look that keeps its picture, and the painted look without one, which must not pay for it.
    #[test]
    fn far_looks_build_and_others_keep_their_code() {
        let far = |name: &str, text: bool| {
            let mut s = shader(name, false);
            let own = format!(
                "\nfn far_{name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {{
                   let t = ws_tex(m, 0u, p.pos.xz, p.ddx_pos.xz, p.ddy_pos.xz);
                   return Far(t.rgb - 0.5, t.bbb * 2.0, 0.75); }}"
            );
            s.wgsl.push_str(&own);
            if !text {
                s.wgsl.clear();
            }
            s
        };
        let one = [far("rock", true)];
        for looks in [&one[..], &[far("rock", true), far("land", true)], &[far("rock", true), far("rock", false)]] {
            let code = super::far(looks);
            check(&code);
            assert!(!code.contains("//@"));
            assert_eq!(code.matches("ws_wear(far_").count(), looks.len());
            // What still has its own material says by its bits which look it is.
            assert!(code.contains("(placed.bits >> 28u) & 1u"));
            // Where there is a veil it spares them, and nowhere else is the text another one.
            let veiled = far_under(None, looks, true);
            check(&veiled);
            assert!(veiled.contains("1.0, worn)") && !veiled.contains(VEIL) && !code.contains("worn"));
        }
        assert_eq!(far_under(None, &[], true), far_under(None, &[], false));
        // The zone's own group has it as well, for the blend, and only for those that have a far function.
        let own = group(&[far("rock", true), shader("leaf", false)], Alpha::Solid);
        check(&own);
        assert_eq!(own.matches("ws_wear(far_").count(), 1);
        assert!(own.contains("case 0u: { ws_wear(far_rock(") && own.find("ws_wear(far_rock(") < own.find("let baked = ws_baked("));
        // So has what is cut out near by: the culling never sends that to the list of the painted look.
        let cut = group(&[far("rock", true), shader("leaf", false)], Alpha::Mask);
        check(&cut);
        assert!(cut.contains("case 0u: { ws_wear(far_rock(") && cut.find("ws_wear(far_rock(") < cut.find("let baked = ws_baked("));
        assert!(!group(&[shader("leaf", false)], Alpha::Solid).contains("ws_wear(far_"));
        let plain = group(&[], Alpha::Solid);
        assert!(!plain.contains("//@") && !plain.contains("ws_wear(far_") && !plain.contains("ws_kept(raw"));
    }

    /// A matt shader's highlight is off near, and no other zone's own shader changes.
    #[test]
    fn matt_looks_say_so_and_others_keep_their_code() {
        let marked = |name: &str, finish: u32| {
            let mut s = shader(name, false);
            s.wgsl += &format!("\n{}", format::far::matt_text(name, finish));
            s
        };
        for alpha in [Alpha::Solid, Alpha::Mask] {
            assert!(!group(&[shader("rock", false), shader("leaf", true)], alpha).contains("s.rough = 100.0"));
            let code = group(&[shader("rock", false), marked("leaf", 31), marked("sand", 19)], alpha);
            check(&code);
            for own in ["leaf", "sand"] {
                assert!(code.contains(&format!("s = surface_{own}(p, m, z); s.rough = 100.0; s.metal = 0.0; }}")));
            }
            assert!(code.contains("s = surface_rock(p, m, z); }"));
        }
        // Its neighbour's name begins alike.
        assert_eq!(super::matt(&[marked("leaf", 31), shader("leaf_two", false), shader("lea", false)]), [0]);
        // The formula's roots are of less than 0 for so rough a thing seen straight on, so it must end before them.
        let light = &SHADE[SHADE.find("fn ws_light_from(").unwrap()..];
        let ends = light.find("if (s.rough > 50.0) { return strength * ndl * s.color * (1.0 - s.metal) / PI; }").unwrap();
        assert!(ends < light.find("sqrt(").unwrap());
    }

    /// What ends with its own look stays sunk past it, and a zone without such a shader has the text it always had.
    #[test]
    fn what_ends_with_its_own_look_is_held_and_others_keep_their_code() {
        assert!(ENTRY.contains(KEEP_MOVE));
        let mut bars = shader("bars", true);
        bars.wgsl = bars.wgsl.replace("v.time + v.seed", "v.time + v.seed + ws_own_look()") + "\n" + &format::far::ends_text("bars");
        for alpha in [Alpha::Solid, Alpha::Mask] {
            let before = group(&[shader("rock", false), shader("leaf", true)], alpha);
            assert!(!before.contains("var held") && !before.contains("ws_own_look") && before.contains(KEEP_MOVE));
            let code = group(&[shader("leaf", true), bars.clone()], alpha);
            check(&code);
            assert!(code.contains("offset = move_leaf(v, m, z); }") && code.contains("offset = move_bars(v, m, z); held = true; }"));
            assert!(code.contains(HOLD_MOVE) && !code.contains(KEEP_MOVE));
        }
        // What nothing moves can't be out of sight, so the word alone does nothing. Nor does a neighbour's.
        assert_eq!(super::ending(&[ZoneShader { moves: false, ..bars.clone() }, shader("bar", true), bars]), [2]);
        use crate::rows::PlacedRow;
        // The three steps that choose what is drawn read the mark out of the table, and none hands it on.
        for (name, code) in [("cull", include_str!("wgsl/cull.wgsl")), ("cover", include_str!("wgsl/cover.wgsl")), ("trunks", include_str!("wgsl/trunks.wgsl"))] {
            assert!(code.contains(&format!("const ENDS = {:#x}u;", PlacedRow::ENDS)), "{name}");
            assert_eq!(code.matches("bits &= ~ENDS;").count(), (name != "cover") as usize, "{name}");
        }
        let others = PlacedRow::bits(7, true, 255, 255) | PlacedRow::NO_FOG | PlacedRow::MIRROR | PlacedRow::STANDARD | PlacedRow::KEEPS[0] | PlacedRow::KEEPS[1];
        assert_eq!(others & PlacedRow::ENDS, 0);
    }

    /// The finish goes from a cluster's flags to its pixels, past all else that goes the same way: the layer of a floor and
    /// the level of a cut-out lie in bits 16 to 23.
    #[test]
    fn the_finish_reaches_the_pixel_in_bits_of_its_own() {
        use crate::rows::PlacedRow;
        use format::far::{FINISH_AT, MATT, MATT_LEAVES};
        let cull = include_str!("wgsl/cull.wgsl");
        let of = format!("select((flags >> {FINISH_AT}u) & 31u, select(0u, {MATT}u, (flags & {MATT_LEAVES:#x}u) != 0u), (flags & LOOSE) != 0u)");
        assert!(cull.contains(&of));
        assert!(SHADE.contains(&format!("select(f32(finish) / 16.0, 100.0, finish == {MATT}u)")));
        // In the row, and what else is there.
        let row = |n: u32| (n & 7) << 24 | (n >> 3) << 30;
        assert!(cull.contains("bits |= ((finish & 7u) << 24u) | ((finish >> 3u) << 30u);"));
        // After all that writes the row anew, as a far look does: what has both keeps its number.
        let marks = cull.find("bits |= ((finish").unwrap();
        assert!(cull.contains("bits = (bits & select(KEEPS, ~0x3ff0u, hazed)) | (far_list << 4u);"));
        assert!(cull.match_indices("bits = ").chain(cull.match_indices("bits |= ws_list_step")).all(|(at, _)| at < marks));
        assert!(marks < cull.find("ws_seen[mine] = SeenRow(").unwrap());
        let others = PlacedRow::bits(7, true, 255, 255) | 3 << 12 | PlacedRow::NO_FOG | PlacedRow::MIRROR | PlacedRow::STANDARD | PlacedRow::KEEPS[0] | PlacedRow::KEEPS[1];
        assert_eq!(others & row(MATT), 0);
        // And in what the pixel gets of it: `ws_bits`, without the draw list.
        assert!(ENTRY.contains("return (placed & 0xffc00fu) |") && ENTRY.contains("| ((placed & KEEPS) >> 22u)\n    | (((placed >> 24u) & 7u) << 8u) | ((placed >> 30u) << 11u);"));
        for n in 0..=MATT {
            let bits = others | row(n);
            let z = bits & 0xffc00f | 16 | 32 | (bits & 0x3000_0000) >> 22 | (bits >> 24 & 7) << 8 | (bits >> 30) << 11;
            assert_eq!([z >> 8 & 31, z & !(31 << 8)], [n, others & 0xffc00f | 0xf0]);
        }
        for code in [group(&[], Alpha::Solid), group(&[], Alpha::Blend), floored(), cut_by_picture(), every_look(), super::far(&[])] {
            check(&code);
            assert!(code.contains("ws_finish(v.ids)"));
        }
    }

    fn shader(name: &str, moves: bool) -> ZoneShader {
        let mut wgsl = format!(
            "fn surface_{name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {{
               let t = ws_tex(m, 0u, p.uv, p.ddx_uv, p.ddy_uv).rgb * ws_noise3(p.pos - p.origin)
                 + p.ddx_pos + p.ddy_pos + fract(p.px.x);
               return Surface(t * ws_fbm2(p.uv, 4) + ws_live(0u), 1.0, p.nrm, 0.5, vec3f(0.0), 0.0, 0.0); }}"
        );
        if moves {
            wgsl += &format!(
                "\nfn move_{name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {{
                   return vec3f(0.0, sin(v.time + v.seed + distance(v.eye, v.origin)) * m.p[0].x * ws_noise2(v.pos.xz), 0.0); }}"
            );
        }
        ZoneShader {
            name: name.into(),
            wgsl,
            moves,
        }
    }

    /// Every text of the engine, and a zone's, also reads pages that lie in two buffers.
    #[test]
    fn pages_may_lie_in_two_buffers() {
        let heave = crate::hero::heave_code(&in_two(&group(&[shader("sea", true)], Alpha::Solid), 12_848));
        let zone = [shader("rock", false), shader("leaf", true)];
        let all = own().into_iter().filter(|o| !o.name.ends_with("pages in two")).map(|o| o.code);
        let mut read = 0;
        for code in all.chain([heave, group(&zone, Alpha::Mask), super::far(&[])]) {
            let two = in_two(&code, 12_848);
            check(&two);
            assert!(!two.contains("ws_pages[") && !two.contains("ws_pages:"));
            assert_eq!(in_two(&two, 12_848), two);
            assert_eq!(two == code, !code.contains("ws_pages["));
            read += two.matches("ws_page_word(").count();
        }
        assert!(read > 100, "{read}");
    }

    /// Every text of the engine that reads points has them from one place, and it also works for packed pages, in one buffer and in two.
    #[test]
    fn points_may_be_packed() {
        let heave = crate::hero::heave_code(&group(&[shader("sea", true)], Alpha::Solid));
        let zone = [shader("rock", false), shader("leaf", true)];
        let all = own().into_iter().filter(|o| !o.name.ends_with("pages in two")).map(|o| o.code);
        let mut read = 0;
        for code in all.chain([heave, group(&zone, Alpha::Mask), super::far(&[])]) {
            let packed = tight(&code);
            assert_eq!(packed != code, code.contains("fn ws_cluster("));
            let others = code.replacen(POINTS[0], "", 1);
            assert!(!others.contains(".points_at") && !others.contains(".triangles_at"), "somebody reads points by himself");
            assert_eq!(tight(&packed), packed);
            check(&packed);
            check(&in_two(&packed, 12_848));
            read += usize::from(packed != code);
        }
        assert!(read > 40, "{read}");
    }

    /// As `js::with_halves` does it.
    fn halved(code: &str) -> String {
        let [first, whole, half] = HALVES;
        assert_eq!(code.matches(whole).count(), 1);
        [first, &code.replace(whole, half)].concat()
    }

    /// Its spot lies nowhere: `p.pos` is the eye and `p.dist` a million metres. So the haze of a night zone, which goes by both,
    /// must never be asked for there, nor the look of what that haze has turned into sky.
    #[test]
    fn the_sky_has_no_haze() {
        let own = shader("dusk", false);
        for code in [sky(None), sky(Some(&own)), small_sky()] {
            let drawn = &code[code.find("@fragment fn fs(").unwrap()..];
            assert!(["ws_fog(", "ws_beyond("].iter().all(|f| !drawn.contains(f)), "{drawn}");
            // What a zone has of its own there goes over into the world's sky, and says itself how much of it is gone.
            let gone = drawn.find("ws_gone = ");
            assert!(drawn.find("ws_look_here(").is_none_or(|look| gone.is_some_and(|gone| gone < look)), "{drawn}");
            assert!(gone.is_none() || code.contains("surface_dusk("));
        }
        // The land asks once with the zone's fog and once without.
        let land = group(&[], Alpha::Solid);
        let drawn = &land[land.find("@fragment fn fs(").unwrap()..];
        assert_eq!(["ws_fog(", "ws_beyond(", "ws_look_here("].map(|f| drawn.matches(f).count()), [1; 3]);
    }

    /// Everything a corner hands on lies in the card's memory for millions of triangles, so nobody adds to it unseen.
    #[test]
    fn a_corner_hands_on_little() {
        let solid = group(&[], Alpha::Solid);
        // As `device::world_module` does it.
        let thin = |code: &str, half: &str| {
            THIN.iter().fold(code.to_string(), |code, (from, to)| {
                assert_eq!(code.matches(from).count(), 1, "{from}");
                code.replace(from, &to.replace(HALF[0], half))
            })
        };
        let thinner_yet = |code: &str| {
            let code = halved(code);
            thinner(2, |text| code.contains(text)).fold(thin(&code, HALF[2]), |code, (from, to)| {
                let from = from.replace(HALF[0], HALF[2]);
                assert_eq!(code.matches(&from).count(), 1, "{from}");
                code.replace(&from, &to.replace(HALF[0], HALF[2]))
            })
        };
        assert_eq!(thinner(1, |_| true).count(), 0);
        // Signs are read from afar, and what has a far look of its own or isn't cut out goes on as it did.
        let far = |i: usize| format!("(({i}u >> (v.ids.z & 7u)) & 1u) != 0u");
        let sign = group(&[shader("sign", false), shader("leaf", true)], Alpha::Mask);
        let read = signs(&sign).unwrap();
        assert!(read.contains(&far(3)) && !read.contains(LIVE));
        check(&read);
        let says_more = format!("{sign}\nfn far_leaf(x: f32) -> f32 {{ return x; }}\n");
        assert!(signs(&says_more).unwrap().contains(&far(1)));
        // A train wears what is solid. Every text hands on the mark of its page, and the word for the near page is read without it.
        assert_eq!(crate::rows::STAYS, 1 << 28);
        for code in [solid.clone(), group(&[], Alpha::Solid), group(&[], Alpha::Mask), group(&[], Alpha::Blend), sign] {
            let stays = signs(&code).unwrap();
            assert!(STAYING[..5].iter().all(|(was, is)| code.matches(was).count() == 1 && stays.contains(is)));
            assert!(!stays.contains(LIVE) && !stays.contains(&far(3)) | stays.contains("fn fs_sun("));
            check(&stays);
        }
        // Smoke in every zone, and the cut knows for how long it moves.
        for alpha in [Alpha::Blend, Alpha::Add] {
            let smoke = signs(&group(&[shader("smoke", true)], alpha)).unwrap();
            assert!(!smoke.contains(LIVE) && !smoke.contains(KEEP_MOVE) && smoke.matches("smoothstep(160.0, 240.0, ").count() == 2);
            check(&smoke);
            // Its coarse shape gets clearer towards the outline.
            assert!(signs(&group(&[], alpha)).unwrap().contains("alpha = baked.alpha * soft;"));
        }
        for cull in cull_in_two(&crate::rows::PoolSizes::LAPTOP, 0) {
            let far = signs(&cull).unwrap();
            assert!(far.contains("select(ws_frame.blend.y, 240.0, (c.flags") && far.contains(STAYING[5].1) && far.contains(STAYING[0].1));
            check(&far);
        }
        let trials = crate::rows::Trials { thin: 2, ..lean_sizes().trials };
        let seen = crate::rows::PoolSizes { trials, ..crate::rows::PoolSizes::LAPTOP }.lean().seen;
        assert!(seen <= THIN_ROWS, "{seen}");
        for (code, bytes) in [
            (thin(&solid, HALF[1]), 104),
            (thin(&halved(&solid), HALF[2]), 70),
            (thin(&halved(&group(&[shader("rock", false), shader("leaf", true)], Alpha::Mask)), HALF[2]), 70),
            (halved(&solid), 80),
            (thinner_yet(&solid), 44),
            (thinner_yet(&group(&[shader("rock", false), shader("leaf", true)], Alpha::Solid)), 66),
            (thinner_yet(&group(&[], Alpha::Mask)), 66),
            (thinner_yet(&group(&[], Alpha::Blend)), 66),
            (solid.clone(), 112),
        ] {
            let module = check(&code);
            let (_, packed) = module.types.iter().find(|(_, t)| t.name.as_deref() == Some("Packed")).unwrap();
            let naga::TypeInner::Struct { members, .. } = &packed.inner else { panic!("Packed is no struct") };
            let size = |m: &naga::StructMember| module.types[m.ty].inner.size(module.to_ctx());
            assert_eq!(members.iter().map(size).sum::<u32>(), bytes);
        }
    }

    #[test]
    fn a_table_lies_in_the_shader() {
        let as_is = "let q = array<f32, 2>(p.dist, 1.0); let a = 1.0; let s = array<vec2f, 2>(vec2f(a), vec2f(0.0)); outlet = array<u32, 1>(1u);";
        assert_eq!(tables(as_is), as_is);
        let table = "{ let t = array<vec3f, 2>(vec3f(-.5, 1e-3, 2.0),\n vec3f(0.1)); let n: array<u32, 2> = array<u32, 2>(1u, 0x2u); }";
        assert_eq!(tables(table), table.replace("let ", "const "));
        assert_eq!(tables(&tables(table)), tables(table));
        let mut s = shader("rock", false);
        s.wgsl = s.wgsl.replacen("{\n", "{\n  let hues = array<vec3f, 3>(vec3f(1.0), vec3f(0.5), vec3f(.1, .2, .3)); let hue = hues[u32(p.dist) % 3u];\n", 1);
        let code = group(&[s], Alpha::Solid);
        assert!(code.contains("const hues = array"));
        check(&code);
    }

    /// The road's own shader is in every zone's file, and the engine's is a second copy of it. If they drift apart, a line jumps
    /// where a zone with its own shaders meets one without.
    #[test]
    fn the_painted_road_has_the_lines_of_its_own_shader() {
        let kit = include_str!("../../../zones/roads/parts/shaders.ts");
        let cut = |text: &str, from: &str, to: &str| -> Vec<String> {
            let (_, rest) = text.split_once(from).unwrap_or_else(|| panic!("no '{from}'"));
            let (body, _) = rest.split_once(to).unwrap_or_else(|| panic!("no '{to}' after '{from}'"));
            body.lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect()
        };
        // The two helpers, with nothing changed.
        let helpers = |text: &str, to: &str| cut(text, "fn road_tar_line(", to);
        assert_eq!(helpers(ROAD, "fn ws_road_tar("), helpers(kit, "fn surface_road_tar("));
        // The rest, but for the grain of the tar and what it gives back.
        let theirs = cut(kit, "fn surface_road_tar(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {", "return Surface(c, ");
        let mut grain = 0;
        let theirs: Vec<String> = theirs
            .into_iter()
            .filter_map(|l| match l.as_str() {
                "let near = 1.0 - smoothstep(10.0, 60.0, p.dist);" => {
                    grain += 1;
                    None
                }
                "let n1 = ws_fbm2(q * 0.31, 3); let n4 = mix(0.5, ws_noise2(q * 41.0), near);" => {
                    grain += 1;
                    Some("let n1 = 0.5; let n4 = 0.5;".into())
                }
                "return Surface(grey, 1.0, p.nrm, 0.9, vec3f(0.0), 0.0, 0.0);" => {
                    grain += 1;
                    Some("return grey;".into())
                }
                _ => Some(l.replace("$round", "is_round")),
            })
            .collect();
        assert_eq!(grain, 3, "the kit's shader has changed: look at road.wgsl too");
        assert_eq!(cut(ROAD, "fn ws_road_tar(p: PixelIn, is_round: f32) -> vec3f {", "return c;"), theirs);
    }

    /// Nobody else pays for the road.
    #[test]
    fn only_the_roads_program_knows_the_road() {
        check(&halved(&road()));
        assert_eq!(check(&road()).entry_points.iter().filter(|e| e.name == "fs").count(), 1);
        assert_eq!(road().matches("ws_road(v, p, live)").count(), 1);
        for code in [group(&[], Alpha::Solid), super::floored(), cut_by_picture(), cut_where_it_can(), every_look()] {
            assert!(!code.contains("ws_road"));
        }
    }

    #[test]
    fn engine_shaders_are_valid() {
        let floored = super::floored();
        check(&floored);
        assert_eq!(floored.matches("ws_floor(v, p, unlit)").count(), 1);
        for code in [cut_by_picture(), cut_where_it_can(), every_look()] {
            check(&halved(&code));
            assert_eq!(check(&code).entry_points.iter().filter(|e| e.name == "fs").count(), 1);
            assert_eq!(code.matches("ws_cut_by_picture(v.ids.y, p)").count(), 1);
        }
        assert!(!every_look().contains("var there"));
        // In the one text for all, added light says so before the haze, and only a solid pixel gets its look after it.
        let every = every_look();
        let at = |what: &str| (every.matches(what).count() == 1).then(|| every.find(what).unwrap()).expect(what);
        let (adds, haze, look) = (at("ws_adds = ((v.ids.z >> 24u) & 32u) != 0u;"), at("light = ws_fog(light, p, z);"), at("alpha = ws_look_here("));
        assert!(adds < haze && haze < look);
        // A zone's leaf that comes softly: each of the four places is there once, whatever moves and mirrors.
        for moves in [false, true] {
            let code = group(&[shader("leaf", moves), shader("fern", false)], Alpha::Mask);
            let soft = comes_softly().into_iter().fold(code, |code, (from, to)| {
                assert_eq!(code.matches(from).count(), 1, "{from}");
                code.replacen(from, &to, 1)
            });
            check(&soft);
            check(&halved(&soft));
        }
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            check(&group(&[], alpha));
            check(&halved(&group(&[], alpha)));
        }
        check(&sky(None));
        check(&small_sky());
        check(&sky(Some(&shader("dusk", false))));
        for (entry, code) in cut_steps(&crate::rows::PoolSizes::LAPTOP) {
            let module = check(&code);
            assert_eq!(module.entry_points[0].name, entry);
            let stores = module
                .global_variables
                .iter()
                .filter(|(i, v)| {
                    matches!(v.space, naga::AddressSpace::Storage { .. })
                        && !module_info(&module).get_entry_point(0)[*i].is_empty()
                })
                .count();
            assert!(stores <= 8, "{entry} has {stores} storage buffers");
        }
        // Every place where a lean computer's steps are written otherwise is still there, and they are sound.
        let plain = cut_steps(&crate::rows::PoolSizes::LAPTOP);
        for (step, from, _) in COARSE_WAY_OUT {
            let code = &plain.iter().find(|s| s.0 == step).expect("a step").1;
            assert_eq!(code.matches(from).count(), 1, "{step}: {from}");
        }
        assert!(!plain.iter().any(|s| s.1.contains("ws_rank_near")));
        // How long a form slides: the rule against boxes reckons with it as the step `choose` does. And whatever the softness, the form with
        // half the error begins no sooner than where the copy stands.
        let band = "min(0.445, 1.0 - 0.5 * exp2(min(0.5, ws_frame.soft.y)))";
        assert!(COARSER.contains(band) && plain.iter().any(|s| s.0 == "choose" && s.1.contains(band)));
        for soft in [0.0f32, 0.1, 0.25, 0.5, 1.0, 3.0] {
            let needs = 0.995 / (1.0 - (1.0 - 0.5 * soft.min(0.5).exp2()).min(0.445));
            let next = needs * 0.5 * soft.min(0.5).exp2();
            assert!(needs > 1.0 && next < 1.0, "{soft}: {needs} and {next}");
        }
        for (_, code) in cut_steps(&lean_sizes()) {
            check(&code);
        }
        for ((entry, code), asks) in cut_steps(&crate::rows::PoolSizes::LAPTOP)
            .into_iter()
            .zip(ASKS)
        {
            assert_eq!(code.contains("fn ws_hidden("), asks, "{entry}");
        }
        let whole = cut_steps(&crate::rows::PoolSizes::IPHONE);
        for (at, name, code) in first_steps(&crate::rows::PoolSizes::IPHONE) {
            // The first pictures' own are the same step, need the same, and never look at what hides.
            assert_eq!((whole[at].0, ASKS[at]), (name, true));
            let ([first, all], used) = ([&code, &whole[at].1].map(|c| check(c)), |module: &naga::Module| {
                let info = module_info(module);
                let used = |h: naga::Handle<naga::GlobalVariable>| !info.get_entry_point(0)[h].is_empty();
                let of = |v: &naga::GlobalVariable| v.binding.as_ref().map(|b| (b.group, b.binding));
                module.global_variables.iter().filter(|(h, _)| used(*h)).filter_map(|(_, v)| of(v)).collect::<std::collections::BTreeSet<_>>()
            });
            let mut all = used(&all);
            assert!(all.remove(&(1, 0)), "{name} asks the picture of what hides");
            assert_eq!(used(&first), all, "{name}");
            assert_eq!(first.entry_points[0].name, name);
        }
        assert_ne!(trunks(), trunks_lean());
        for code in [cover(), cover_draw(), trunks(), trunks_lean(), PYRAMID.into()] {
            check(&code);
        }
        check(TONE);
        for samples in [1, 4] {
            let first = first_tone(samples);
            check(&first);
            assert!(!first.contains("ws_scaled") && first.contains("ws_edged"));
            // Neither asks the pixels beside its own for their look but where edges are mixed.
            assert_eq!(first.contains("const beside"), samples > 1);
            assert_eq!(first.contains("ws_nearest_look(here)"), samples > 1);
        }
        check(BLOOM);
        check(&contact());
        assert!(contact().contains("light *= ws_contact(") && !TONE.contains("ws_contact"));
        // All others have a line there that says nothing.
        assert_eq!(TONE.lines().filter(|l| l.contains("@contact")).collect::<Vec<_>>(), ["//@contact"]);
        check(LENS);
        check(EYE);
        check(SHAFTS);
        check(BEAMS);
    }

    #[test]
    fn a_full_group_is_valid_and_calls_every_function() {
        let mut shaders: Vec<_> = (0..8)
            .map(|i| shader(&format!("s{i}"), i % 3 == 0))
            .collect();
        // One of them calls everything the engine supplies, so a helper that is renamed or
        // written twice (some live in packages/shader/prelude) fails here, not in a browser.
        shaders[1].wgsl = "fn surface_s1(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
            let n = ws_hash2(p.uv) + ws_hash3(p.pos) + ws_noise2(p.uv) + ws_noise3(p.pos)
              + ws_fbm2(p.uv, 4) + ws_live(0u) + ws_tex(m, 0u, p.uv, p.ddx_uv, p.ddy_uv).x;
            let sky = ws_sky(z.sky_zenith.rgb, z.sky_horizon.rgb, z.sky_ground.rgb, p.nrm);
            return Surface(sky * n + ws_screen(p, p.uv), 1.0, p.nrm, 0.5, vec3f(0.0), 0.0, 0.0); }"
            .into();
        let code = group(&shaders, Alpha::Mask);
        check(&code);
        check(&halved(&code));
        for (i, s) in shaders.iter().enumerate() {
            assert!(code.contains(&format!("case {i}u: {{ s = surface_{}(", s.name)));
            assert_eq!(
                code.contains(&format!("offset = move_{}(", s.name)),
                s.moves
            );
        }
        assert!(!code.contains("//@"), "every marker is filled in");
        // A hole ends before anything is lit, and only what has holes asks.
        let (pixels, shadows) = code[code.find("fn fs(").unwrap()..].split_once("fn fs_sun(").unwrap();
        let (before, after) = pixels.split_once("{ discard; return").expect("no holes");
        assert!(after.contains(" ws_shade(") && !before.contains(" ws_shade("));
        // Its shadow and its haze come after the holes too.
        assert!(after.contains(" ws_in_light(") && !before.contains(" ws_in_light("));
        assert!(shadows.contains("{ discard; return") && !shadows.contains(" ws_shade("));
        assert!(!group(&shaders, Alpha::Solid).contains("discard;"));
    }

    #[test]
    fn only_shaders_that_read_the_screen_carry_its_code() {
        let mut water = shader("water", false);
        assert!(!group(&[water.clone()], Alpha::Blend).contains("ws_mirror_picture"));
        water.wgsl = water
            .wgsl
            .replace("ws_live(0u)", "ws_screen(p, vec2f(0.1, 0.0)).x");
        let night = ZoneShader {
            name: "night".into(),
            wgsl: "fn surface_night(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(p.nrm * m.p[0].x, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }".into(),
            moves: false,
        };
        let under = group_under(Some(&night), std::slice::from_ref(&water), Alpha::Solid);
        check(&under);
        // In a mirror stands the world's sky, and not the zone's own.
        assert!(under.contains("return ws_heaven(d, 0.004)") && !under.contains("surface_night"));
        let code = group(&[water], Alpha::Blend);
        check(&code);
        assert!(code.contains("ws_mirrors = ") && code.contains("ws_mirror_picture"));
    }

    /// The other zones pay nothing for it: not a line of it is in their text.
    #[test]
    fn only_shaders_that_read_a_whole_picture_carry_its_code() {
        let mut lamps = shader("lamps", false);
        assert!(!group(&[lamps.clone()], Alpha::Solid).contains("ws_whole"));
        lamps.wgsl = lamps.wgsl.replace(
            "ws_live(0u)",
            "select(0.0, (ws_whole_at(m, 0u, p.uv) + ws_whole_between(m, 0u, p.uv)).x, ws_whole(m, 0u))",
        );
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            let code = group(std::slice::from_ref(&lamps), alpha);
            check(&code);
            assert!(code.contains("var ws_whole_picture"));
        }
    }

    /// As with the whole picture: who doesn't ask for it has none of it.
    #[test]
    fn only_shaders_that_read_the_table_once_carry_its_code() {
        let mut wall = shader("wall", false);
        assert!(!group(&[wall.clone()], Alpha::Solid).contains("ws_once"));
        wall.wgsl = wall.wgsl.replace(
            "ws_live(0u)",
            "(ws_near(ws_spot(ws_once(m, 0u, 1u), p.uv), p.uv) + ws_near(ws_spot_sure(ws_other(ws_once(m, 1u, 0u), 2u), p.uv), p.uv * ws_size(ws_once(m, 1u, 0u)))).x",
        );
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            let code = group(std::slice::from_ref(&wall), alpha);
            check(&code);
            assert!(code.contains("struct WsSpot") && !code.contains("ws_whole"));
        }
    }

    #[test]
    fn a_zone_with_a_haze_of_its_own_has_it_wherever_it_draws() {
        let plain = ZoneShader {
            name: "dusk".into(),
            wgsl: "fn dusk_thick(p: PixelIn) -> f32 { return p.dist * 0.001; }\nfn dusk_unused(a: f32) -> f32 { return a; }\n\
                   fn surface_dusk(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(p.nrm * m.p[0].x, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }".into(),
            moves: false,
        };
        let mut dusk = plain.clone();
        dusk.wgsl += "\nfn haze_dusk(light: vec3f, p: PixelIn, m: MaterialRow, z: ZoneRow) -> vec3f { return mix(light, m.p[0].xyz, dusk_thick(p)); }";
        let mut water = shader("water", false);
        for (screen, alpha) in [(false, Alpha::Solid), (false, Alpha::Mask), (true, Alpha::Solid), (true, Alpha::Blend)] {
            if screen {
                water.wgsl = water.wgsl.replace("ws_live(0u)", "ws_screen(p, vec2f(0.1, 0.0)).x");
            }
            let own = std::slice::from_ref(&water);
            let code = group_under(Some(&dusk), own, alpha);
            check(&code);
            assert!(code.contains("light = ws_zone_fog(light, p, z);") && !code.contains("light = ws_fog("));
            assert!(code.contains("fn dusk_thick(") && !code.contains("fn dusk_unused("));
            assert!(!code.contains("fn surface_dusk("), "nobody asks for its sky, not even a mirror");
            // Its text may have come with the group already.
            let mut both = water.clone();
            both.wgsl = format!("{}\n{}", dusk.wgsl, water.wgsl);
            check(&group_under(Some(&ZoneShader { wgsl: String::new(), ..dusk.clone() }), &[both], alpha));
            // Without one, all stays as it was.
            let same = group_under(Some(&plain), own, alpha);
            assert!(!same.contains("ws_zone_fog") && (screen || same == group(own, alpha)));
        }
        let far = far_under(Some(&dusk), &[], false);
        check(&far);
        assert!(far.contains("light = ws_zone_fog(light, p, z);"));
        assert_eq!(far_under(Some(&plain), &[], false), group(&[], Alpha::Solid));
    }

    #[test]
    fn every_module_of_a_zone_can_do_without_what_it_has_no_use_for() {
        let own = [shader("own", true)];
        let mut codes = vec![sky(None), sky(own.first()), group(&[], Alpha::Solid)];
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            codes.push(group(&own, alpha));
        }
        for code in codes {
            assert_eq!(Uses::ALL.code(&code), code);
            for bits in 0..Uses::ALL_BITS as u8 {
                let uses = Uses::from_bits(bits);
                assert!(uses.changes().all(|(from, _)| code.matches(from).count() == 1));
                let less = uses.code(&code);
                assert_eq!(less == code, uses == Uses::ALL);
                assert!(uses.changes().all(|(from, to)| !less.contains(from) && less.contains(to)));
                // With an `override` naga works the module over for each pipeline, and refuses some.
                assert!(check(&less).overrides.is_empty());
            }
            // Whatever reads the numbers asks first, or the compiler couldn't leave it out.
            let reads = code.lines().filter(|l| l.contains("textureSampleLevel(ws_numbers"));
            assert!(reads.into_iter().all(|l| l.contains("if (ws_has_numbers && ")));
        }
        for bits in 0..Uses::ALL_BITS as u8 {
            assert_eq!(Uses::from_bits(bits).bits(), bits);
        }
        assert_eq!(Uses::ALL.bits() as usize + 1, Uses::ALL_BITS);
    }

    /// What wgpu does with a module for each pipeline: it leaves one entry point, works out the constants and checks what
    /// has come of it. Only that last look finds some faults: a module can be read and checked, and still be refused.
    fn pipeline(code: &str, given: &[(&str, f64)]) -> Result<(), String> {
        let (module, info) = (check(code), module_info(&check(code)));
        let given = given.iter().map(|&(name, v)| (name.to_string(), v)).collect();
        module.entry_points.iter().try_for_each(|e| {
            let at = Some((e.stage, e.name.as_str()));
            naga::back::pipeline_constants::process_overrides(&module, &info, at, &given)
                .map(|_| ())
                .map_err(|e| format!("{e:?}"))
        })
    }

    #[test]
    fn every_shader_of_the_engine_becomes_a_pipeline() {
        let all = own();
        let one = all.iter().filter(|o| !o.name.ends_with("pages in two")).count();
        assert_eq!(one, 180, "a text more or less than before: is every one that the engine makes a module of in `own`?");
        for Own { name, code, given, .. } in all {
            pipeline(&code, given).unwrap_or_else(|e| panic!("{name}: {e}"));
        }
        // And it sees the fault that naga has with a constant and part of a vector: four looks of one zone had it.
        let fault = "@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let w = vec2f(0.94, 0.342);
  return vec4f(vec2f(w.y, w.x) * p.xy, select(0.0, 1.0, on), 1.0);
}";
        assert_eq!(pipeline(&format!("const on = true;\n{fault}"), &[]), Ok(()));
        let said = pipeline(&format!("override on: bool = true;\n{fault}"), &[]);
        assert!(said.is_err_and(|e| e.contains("ExpressionAlreadyInScope")), "naga is cured: `override` may come back");
    }

    /// Some of a zone's own, as `looks` in the client puts them together.
    fn of_a_zone() -> Vec<(String, String)> {
        let sky = ZoneShader { name: "dusk".into(), wgsl: "fn sky_dusk(ray: vec3f, z: ZoneRow) -> vec3f { return ray; }\nfn haze_dusk(light: vec3f, p: PixelIn, m: MaterialRow, z: ZoneRow) -> vec3f { return light * m.p[0].x; }".into(), moves: false };
        let mut all = Vec::new();
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            for (what, group) in [("one", vec![shader("rock", false)]), ("two", vec![shader("rock", false), shader("leaf", true)])] {
                all.push((format!("{what}, {alpha:?}"), group_under(None, &group, alpha)));
                all.push((format!("{what} in haze, {alpha:?}"), group_under(Some(&sky), &group, alpha)));
            }
        }
        all
    }

    /// The program that one entry point is, without what it doesn't use: how often each word is in what naga says of its functions and
    /// variables. Its lists begin with what the text says first, so their numbers don't count. And it keeps each constant and struct
    /// with a name, used or not, so those are left out here: that each one stays word for word is looked at in the text.
    fn program(code: &str, entry: &str) -> std::collections::BTreeMap<String, u32> {
        of_module(check(code), entry)
    }
    fn of_module(mut module: naga::Module, entry: &str) -> std::collections::BTreeMap<String, u32> {
        module.entry_points.retain(|e| e.name == entry);
        naga::compact::compact(&mut module, naga::compact::KeepUnused::No);
        let mut all = std::collections::BTreeMap::new();
        let parts = format!("{:?} {:?} {:?}", module.functions, module.entry_points, module.global_variables);
        let mut last = "";
        for word in parts.split([' ', ',', '(', ')', '{', '}']).filter(|w| !w.is_empty() && !w.starts_with('[')) {
            // Where in the text a statement stands isn't what it does.
            if !matches!(last, "start:" | "end:") {
                *all.entry(word.to_string()).or_default() += 1;
            }
            last = word;
        }
        all
    }

    /// Whether each piece of `less` stands word for word in `code`, in the same order.
    fn only_left_out(code: &str, less: &str) -> bool {
        let mut pieces = crate::parts::top_level(code).into_iter();
        crate::parts::top_level(less).iter().all(|p| pieces.any(|q| q == *p))
    }
    /// The module of a text, if it is one at all: a broken cut mostly isn't.
    fn fits(code: &str) -> Option<naga::Module> {
        let module = naga::front::wgsl::parse_str(code).ok()?;
        naga::valid::Validator::new(naga::valid::ValidationFlags::all(), naga::valid::Capabilities::all()).validate(&module).ok()?;
        Some(module)
    }

    /// The two looks of the test below see a cut that went wrong and still is a valid shader. On a real zone's text: one statement gone,
    /// for each one that is a line of its own, and a constant with another value. And a function gone that has the name of a built-in one.
    #[test]
    fn a_wrong_cut_is_seen() {
        let (name, code) = of_a_zone().swap_remove(0);
        let (mut gone, mut unseen) = (0, Vec::new());
        for entry in ["vs", "fs"] {
            let (cut, is) = (crate::parts::only(&code, Some(&[entry])), program(&code, entry));
            assert!(only_left_out(&code, &cut) && program(&cut, entry) == is, "{name}, {entry}: the cut itself is right");
            let lines: Vec<&str> = cut.lines().collect();
            for (i, line) in lines.iter().enumerate() {
                let text = line.trim();
                let sets = line.starts_with(' ') && text.ends_with(';') && text.matches(';').count() == 1 && text.split_once('=').is_some_and(|(to, _)| !to.contains([' ', '(']) || to.trim_end_matches([' ', '+', '*', '-', '/']).chars().all(|c| c.is_alphanumeric() || "_.[]".contains(c)));
                if !sets {
                    continue;
                }
                let less = [&lines[..i], &lines[i + 1..]].concat().join("\n");
                if let Some(module) = fits(&less) {
                    gone += 1;
                    if of_module(module, entry) == is || only_left_out(&code, &less) {
                        unseen.push(format!("{entry}, line {i}: {text}"));
                    }
                }
            }
        }
        println!("{name}: {gone} statements taken out one by one, {} not seen", unseen.len());
        assert!(gone >= 10 && unseen.is_empty(), "{name}: {gone} tried, not seen: {unseen:#?}");
        // What a constant is, naga's functions don't say. That each piece is there word for word does.
        let text = "const FAR: f32 = 2.0;\n@fragment fn fs(@location(0) x: f32) -> @location(0) vec4f { return vec4f(x * FAR); }";
        assert!(only_left_out(text, text) && !only_left_out(text, &text.replace("2.0", "3.0")));
        let own = "fn saturate(x: f32) -> f32 { return x * 2.0; }\n@fragment fn fs(@location(0) x: f32) -> @location(0) vec4f { return vec4f(saturate(x)); }";
        let without = own.split_once('\n').unwrap().1;
        assert!(only_left_out(own, without) && program(own, "fs") != program(without, "fs"), "the built-in one in its place");
        assert_eq!(crate::parts::only(own, None).matches("fn saturate").count(), 1);
    }

    /// `parts::only` leaves out nothing that is used, and changes nothing else: what is left of every entry point is the same program.
    #[test]
    fn a_shader_with_only_its_parts_is_the_same_program() {
        let ours = own().into_iter().map(|o| (o.name, o.code));
        // What a phone changes turns whole pieces into comments.
        let on_a_phone = |(name, code): (String, String)| (format!("{name}, on a phone"), tight(&with_one_mip(&with_cheap_haze(&without_sun(&code)))));
        let phones: Vec<_> = of_a_zone().into_iter().chain([("every look".to_string(), every_look())]).map(on_a_phone).collect();
        let (mut entries, mut before, mut after) = (0, 0, 0);
        for (name, code) in ours.chain(of_a_zone()).chain(phones) {
            let all = crate::parts::only(&code, None);
            assert_eq!(all, crate::parts::only(&all, None), "{name}: there was more to leave out");
            for e in &check(&code).entry_points {
                let one = crate::parts::only(&code, Some(&[&e.name]));
                let is = program(&code, &e.name);
                for less in [&all, &one] {
                    assert!(only_left_out(&code, less), "{name}, {}: a piece isn't as it was", e.name);
                    let now = program(less, &e.name);
                    let other: Vec<_> = is.keys().chain(now.keys()).filter(|w| is.get(*w) != now.get(*w)).map(|w| (w, is.get(w), now.get(w))).take(12).collect();
                    assert!(other.is_empty(), "{name}, {}: {other:?}", e.name);
                }
                (entries, before, after) = (entries + 1, before + code.len(), after + one.len());
            }
        }
        let (all, from) = (of_a_zone(), std::time::Instant::now());
        for (_, code) in &all {
            std::hint::black_box(crate::parts::only_each(code, [Some(&["vs"][..]), Some(&["fs"][..])]));
        }
        let each = from.elapsed().as_secs_f64() * 1000.0 / all.len() as f64;
        println!("{entries} entry points, {before} letters before and {after} after, {each:.2} ms to cut one");
        assert!(entries > 200 && after < before);
    }

    /// Whoever changes one thing makes only those anew that use it. Before, one more function was a new name for all after it.
    #[test]
    fn a_change_reaches_only_what_uses_it() {
        let only = |code: &str, entry: &str| crate::parts::only(code, Some(&[entry]));
        for (name, code) in of_a_zone() {
            let more = format!("fn ws_nobody_asks(a: f32) -> f32 {{ let b = a * 2.0; return b; }} // new\n{code}");
            for entry in ["vs", "fs"] {
                assert_eq!(only(&code, entry), only(&more, entry), "{name}, {entry}");
            }
        }
        // Whatever its surface is, what doesn't move has the same corners.
        let corners = |shaders: &[ZoneShader], alpha| only(&group(shaders, alpha), "vs");
        let rock = corners(&[shader("rock", false)], Alpha::Solid);
        assert_eq!(rock, corners(&[shader("sand", false), shader("wood", false)], Alpha::Solid));
        assert_ne!(rock, corners(&[shader("leaf", true)], Alpha::Solid));
    }

    /// What stands there until a cut-out shader is ready goes by the word in the last picture's place, and stays while it comes in.
    #[test]
    fn a_material_says_what_stands_there_meanwhile() {
        use crate::rows::MaterialRow;
        let [nothing, whole] = MaterialRow::MEANWHILE;
        assert_eq!([format::NONE, nothing, whole, 0, 200_000].map(MaterialRow::is_word), [true, true, true, false, false]);
        for (word, answer) in [(nothing, "{ return 0.0; }"), (whole, "|| m.tex[0] == NONE) { return 1.0; }")] {
            let line = PICTURE.lines().find(|l| l.contains(&format!("{:#x}u", word >> 16))).unwrap();
            assert!(line.ends_with(answer), "{line}");
            for part in [0.0, 0.25, 1.0] {
                let now = MaterialRow::comes(word, part);
                assert_eq!((now >> 16, MaterialRow::is_word(now)), (word >> 16, true));
                assert!(((now & 0xffff) as f32 / 65535.0 - part).abs() < 1.0e-4);
            }
            // By itself the word says that the shader is all in, as `NONE` does.
            assert_eq!(MaterialRow::comes(word, 1.0), word);
        }
        assert_eq!(MaterialRow::comes(format::NONE, 1.0), format::NONE);
        // The look that every zone shares asks for it, and the one that comes in softly.
        assert!(cut_by_picture().contains(PICTURE) && comes_softly()[3].1.contains(PICTURE));
    }

    #[test]
    fn variants_survive_packing() {
        for bits in 0..8 {
            assert_eq!(Variant::from_bits(bits).bits(), bits);
        }
    }

    #[test]
    fn rows_match_the_shader_records() {
        let module = check(&group(&[], Alpha::Solid));
        let size = |name: &str| {
            let t = module
                .types
                .iter()
                .find(|(_, t)| t.name.as_deref() == Some(name))
                .unwrap();
            t.1.inner.size(module.to_ctx()) as usize
        };
        assert_eq!(size("Frame"), size_of::<crate::rows::FrameRow>());
        assert_eq!(size("ZoneRow"), size_of::<crate::rows::ZoneRow>());
        assert_eq!(size("MaterialRow"), size_of::<crate::rows::MaterialRow>());
        assert_eq!(size("InstanceRow"), size_of::<crate::rows::InstanceRow>());
        assert_eq!(size("PlacedRow"), size_of::<crate::rows::PlacedRow>());
        assert_eq!(size("SeenRow"), size_of::<crate::rows::SeenRow>());
        assert_eq!(size("LampRow"), size_of::<crate::rows::LampRow>());
    }

    #[test]
    fn the_cut_agrees_on_its_tables() {
        use crate::rows::*;
        let has = |text: &str, line: String| assert!(text.contains(&line), "{line}");
        has(CELL_TABLE, format!("CELLS_AT = {TABLE_CELLS}u"));
        has(CELL_TABLE, format!("MODELS_AT = {TABLE_MODELS}u"));
        has(CUT, format!("SKIP = {SKIP:#x}u"));
        has(
            GROW,
            format!("SHAPES_AT = {}u", FIELD_ROWS * FIELD_ROW_WORDS),
        );
        has(GROW, format!("BLOCK_ROW = {}u", FIELD_BLOCK[0]));
        let step = FIELD_BLOCK.map(|b| b - 1);
        has(
            GROW,
            format!("BLOCK_STEP = vec2u({}u, {}u)", step[0], step[1]),
        );
        assert_eq!((size_of::<CellRow>(), size_of::<ModelRow>()), (64, 32));
        has(CELL_TABLE, format!("SHAPES_FROM = {TABLE_SHAPES}u"));
        assert_eq!((size_of::<PartShape>(), size_of::<PartRow>()), (20, 12));
        assert_eq!(TABLE_CELLS - TABLE_MATERIALS, PoolSizes::LAPTOP.materials);
    }

    /// A page can hold both clusters in the painted look and others. The near page has zeros for the
    /// painted ones, so their opacity has to come from the copy they belong to. When it came from the
    /// near page, a sea seen from 1 km had holes.
    /// So no zone's shader is compiled anew for it.
    #[test]
    fn only_the_painted_look_lays_a_veil() {
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            let count = |s: &[ZoneShader]| group(s, alpha).matches(VEIL).count();
            assert_eq!((count(&[]), count(&[shader("water", false)])), (1, 0));
        }
        assert_eq!(floored().matches(VEIL).count(), 1);
        assert!(SHADE.contains("if (z.sun_fog.w <= 0.0 ||"), "a veil is no colour towards the sun");
    }

    #[test]
    fn painted_clusters_keep_their_own_opacity() {
        assert_eq!(format::NearPoint::default().color, [0; 4]);
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            let code = group(&[shader("water", false)], alpha);
            let own = code.find("v.col = vec4f(baked.rgb, inst.tint.a);").unwrap();
            let guard = "if (near < MISSING && c.material != BAKED) {";
            let near = code
                .find(guard)
                .expect("only the others read the near page");
            assert!(own < near);
            let reads = |text: &str| text.matches("= ws_near_point(near, ").count();
            let (before, after) = code.split_at(near);
            let inside = &after[..after.find("\n  }").unwrap()];
            assert_eq!((reads(before), reads(inside), reads(after)), (0, 1, 1));
        }
    }

    /// Footprints are black, and their own shader says how little of that one sees. In the painted look, which phones wear, they
    /// were black holes in the sand.
    #[test]
    fn a_mark_that_only_darkens_stays_soft_when_painted() {
        assert!(ENTRY.contains(&format!("const SEEN_THROUGH = {}u;", format::cluster_flags::BLEND)));
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            let code = group(&[shader("water", false)], alpha);
            let [painted, soft, own] = ["v.col = vec4f(baked.rgb, inst.tint.a);", "v.col.a *= SHADE_ONLY;", "if (near < MISSING && c.material != BAKED) {"]
                .map(|text| code.find(text).expect(text));
            assert!(painted < soft && soft < own, "a zone's own shader keeps its own opacity");
        }
    }

    /// After a quick turn a cliff was nearly black: its shape was there before its near page, and the
    /// zone's own shader took zeros for its colours. Now the painted look stays until the page is there.
    #[test]
    fn no_shader_works_without_its_near_page() {
        for (name, n) in [
            ("NONE", crate::rows::NONE),
            ("MISSING", crate::rows::MISSING),
        ] {
            assert!(WORLD.contains(&format!("const {name} = {n:#x}u;")));
        }
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            let code = group(&[shader("cliff", false)], alpha);
            let place = |text: &str| code.find(text).unwrap_or_else(|| panic!("no {text}"));
            let (told, points) = code.split_at(place("@fragment"));
            assert!(told.contains("let bare = near == MISSING && c.material != BAKED;"));
            assert!(told.contains("select(0u, BARE, bare)"));
            assert!(points.contains("let keep = select(live, 0.0, bare);"));
            assert!(place("let keep = select(live, 0.0, bare);") < place("if (keep > 0.0) {"));
            // What is cut out is cut by the picture even then, though it wears the painted colours.
            let cut = "case 0u: { there = surface_cliff(p, m, z).alpha; }";
            assert_eq!(code.contains(cut), alpha == Alpha::Mask);
            assert!(code.contains("light = mix(light, ws_shade(s, p, z), keep);"));
        }
    }

    /// `ws_cluster` in world.wgsl reads these by number.
    #[test]
    fn page_records_are_where_the_shader_looks() {
        use core::mem::offset_of;
        use format::{Cluster, NearPoint, PageHeader, Point, cluster_flags};
        assert_eq!(size_of::<PageHeader>(), 64);
        assert_eq!(offset_of!(PageHeader, cluster_offset), 16);
        assert_eq!(offset_of!(PageHeader, point_offset), 18);
        assert_eq!(offset_of!(PageHeader, triangle_offset), 20);
        assert_eq!(size_of::<Cluster>(), 64);
        assert_eq!(offset_of!(Cluster, center), 0);
        assert_eq!(offset_of!(Cluster, radius), 12);
        assert_eq!(offset_of!(Cluster, origin), 16);
        assert_eq!(offset_of!(Cluster, grid_log2), 28);
        assert_eq!(offset_of!(Cluster, uv_log2), 29);
        assert_eq!(offset_of!(Cluster, uv_offset), 32);
        assert_eq!(offset_of!(Cluster, cone), 40);
        assert_eq!(offset_of!(Cluster, first_point), 44);
        assert_eq!(offset_of!(Cluster, first_triangle), 46);
        assert_eq!(offset_of!(Cluster, triangle_count), 49);
        assert_eq!(offset_of!(Cluster, material), 50);
        assert_eq!(offset_of!(Cluster, space), 31);
        assert_eq!(offset_of!(Cluster, group), 52);
        assert_eq!(offset_of!(Cluster, source), 56);
        assert_eq!(offset_of!(PageHeader, mover), 28);
        assert_eq!(offset_of!(PageHeader, stamp), 32);
        assert_eq!(offset_of!(Cluster, flags), 60);
        assert_eq!((size_of::<Point>(), size_of::<NearPoint>()), (20, 16));
        assert_eq!((cluster_flags::FLAT, cluster_flags::UNLIT), (2, 4));
    }
}
