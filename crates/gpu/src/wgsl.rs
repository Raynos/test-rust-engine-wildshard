//! Puts a zone's own functions inside the engine's shader code.
//!
//! A zone ships only `surface_<name>` and maybe `move_<name>`. Up to eight of them share
//! one pipeline, and a flat number picks the right one for each cluster.

use std::fmt::Write;

const WORLD: &str = include_str!("wgsl/world.wgsl");
const SHADE: &str = include_str!("wgsl/shade.wgsl");
const SCREEN: &str = include_str!("wgsl/screen.wgsl");
const ENTRY: &str = include_str!("wgsl/entry.wgsl");
/// Noise and hashes. The shader tools run this same file, so their pictures match ours.
const HELPERS: &str = include_str!("../../../packages/shader/prelude/helpers.wgsl");
const SKY: &str = include_str!("wgsl/sky.wgsl");
const CUT: &str = include_str!("wgsl/cut.wgsl");
const CELL_TABLE: &str = include_str!("wgsl/cells.wgsl");
const OFFER: &str = include_str!("wgsl/offer.wgsl");
const CUT_PAGES: &str = include_str!("wgsl/cut_pages.wgsl");
const CUT_COPIES: &str = include_str!("wgsl/cut_copies.wgsl");
const CUT_PARTS: &str = include_str!("wgsl/cut_parts.wgsl");
const HIDDEN: &str = include_str!("wgsl/hidden.wgsl");
const COVER: &str = include_str!("wgsl/cover.wgsl");
const TRUNKS: &str = include_str!("wgsl/trunks.wgsl");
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
pub const BLOOM: &str = concat!(
    include_str!("wgsl/looks.wgsl"),
    include_str!("wgsl/bloom.wgsl")
);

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
}

impl Uses {
    pub const ALL: Uses = Uses { numbers: true };
    /// How many there are of `bits`.
    pub const ALL_BITS: usize = 2;

    pub fn bits(self) -> u8 {
        self.numbers as u8
    }

    pub fn from_bits(bits: u8) -> Uses {
        Uses {
            numbers: bits & 1 != 0,
        }
    }

    /// The words of shade.wgsl to replace, each with what stands there instead. As it is written a module has all.
    pub fn changes(self) -> impl Iterator<Item = (&'static str, &'static str)> {
        let numbers = (
            "const ws_has_numbers: bool = true;",
            "const ws_has_numbers: bool = false;",
        );
        [(self.numbers, numbers)]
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
    /// Its text has `far_<name>` too.
    pub far: bool,
}

/// The painted look of a zone that has looks which keep their picture far away. `looks`: the shader of each, whose text
/// also has `far_<name>`; one that has come in another's text already brings none.
pub fn far(looks: &[ZoneShader]) -> String {
    assert!(looks.len() <= 2, "a zone has two such looks at most");
    let mut wear = String::from(
        "  let kept = v.extra.yz * (1.0 - smoothstep(FAR_LOOK_ENDS.x, FAR_LOOK_ENDS.y, p.dist));\n",
    );
    for (look, x) in looks.iter().zip(["x", "y"]) {
        let row = if x == "x" { "z" } else { "w" };
        writeln!(
            wear,
            "  if (kept.{x} > 0.004 && z.light.{row} > 0.0) {{ ws_far_now = true; \
             ws_wear(far_{}(ws_facing(p), ws_materials[u32(z.light.{row}) - 1u], z), kept.{x}, p, z); }}",
            look.name
        )
        .unwrap();
    }
    assemble(None, &[], looks, Alpha::Solid, &wear, false)
}

/// Where a zone's own shader gives way to the painted look, as entry.wgsl has it, and for a look that keeps its picture.
/// That one is nearly the same picture, so it needs no long way over, on which each pixel pays for both. Clusters on
/// that way have a text of their own (`band`); its own shader draws the others and never fades.
const LIVE: &str = "  let live = 1.0 - smoothstep(ws_frame.blend.x, ws_frame.blend.y, p.dist);\n";
const BAND: &str = "  let live = 1.0 - smoothstep(ws_frame.blend.y * 0.9, ws_frame.blend.y, p.dist);\n";
const NEAR: &str = "  let live = select(1.0 - smoothstep(ws_frame.blend.x, ws_frame.blend.y, p.dist), 1.0, (v.ids.z & 0x30000u) != 0u);\n";

/// A picture is read in two sizes and blended, each time. The far look reads one where that is nearly all of it, for it
/// asks for many pictures and is worn by much of what one sees. Only in texts that wear one.
const SIZES: &str = "  let low = u32(lod);
  let a = ws_tile(first_mip, mips, flags, at, low);
  let between = fract(lod);\n";
const ONE_SIZE: &str = "  var low = u32(lod);
  var between = fract(lod);
  if (ws_far_now) {
    between = saturate((between - 0.35) / 0.3);
    if (between >= 1.0) { low += 1u; between = 0.0; }
  }
  let a = ws_tile(first_mip, mips, flags, at, low);\n";

/// Added to texts that wear one. A far look that takes its pictures from the sides of the world reads each from two, and
/// the second counts for next to nothing on most of a cliff. So it is told a normal that lies on a side sooner: what
/// is less than half of the largest part of it is none.
const FACING: &str = "var<private> ws_far_now: bool = false;
fn ws_facing(p: PixelIn) -> PixelIn {
  let a = abs(p.nrm);
  var q = p;
  q.nrm = normalize(sign(p.nrm) * saturate(a / max(a.x, max(a.y, a.z)) * 2.0 - 1.0));
  return q;
}\n";

/// How much a point is of each look. It slides as all else does, but each by itself.
const KEPT: &str = "  if (c.material == BAKED && (c.flags & HAS_UV) == 0u) {
    var kept = ws_kept(ws_pages[at + 4u] >> 16u);
    if (weight != 65535u) {
      kept = mix(kept, ws_kept(ws_pages[c.page_points + (ws_pages[at + 1u] >> 22u) * 5u + 4u] >> 16u), 1.0 - f32(weight) / 65535.0);
    }
    o.extra.y = kept.x; o.extra.z = kept.y;
  }
  // Past the end of its own shader a shape of that material is all of its look.
  if (c.material != BAKED) { o.extra.y = f32((placed.bits >> 16u) & 1u); o.extra.z = f32((placed.bits >> 17u) & 1u); }
";

/// The whole module for a group. With no shaders it is the baked look.
pub fn group(shaders: &[ZoneShader], alpha: Alpha) -> String {
    group_under(None, shaders, alpha)
}

/// A group whose mirrors show `sky`, the sky shader of its zone.
pub fn group_under(sky: Option<&ZoneShader>, shaders: &[ZoneShader], alpha: Alpha) -> String {
    assemble(sky, shaders, &[], alpha, "", false)
}

/// The same group for its clusters on the way over to a look that keeps its picture: it knows both.
pub fn band(sky: Option<&ZoneShader>, shaders: &[ZoneShader]) -> String {
    assemble(sky, shaders, &[], Alpha::Solid, "", true)
}

/// `text`: shaders whose text goes in, though the painted look draws. `wear`: what that look does before it draws.
/// `band`: see there.
fn assemble(
    sky: Option<&ZoneShader>,
    shaders: &[ZoneShader],
    text: &[ZoneShader],
    alpha: Alpha,
    wear: &str,
    band: bool,
) -> String {
    assert!(
        shaders.len() <= GROUP_SIZE,
        "a group holds up to {GROUP_SIZE} shaders"
    );
    let ends = alpha == Alpha::Solid && shaders.iter().any(|s| s.far);
    let wears = ends && band;
    let mut moves = String::new();
    let mut surfaces = String::new();
    if shaders.is_empty() {
        surfaces.push_str("  let baked = ws_baked(v.baked, v.col.a, unlit, ws_finish(v.ids), p);\n  light = ws_shade(baked, p, z);\n");
        surfaces.push_str("  alpha = baked.alpha;\n");
    } else {
        surfaces.push_str("  if (keep < 1.0) {\n");
        if wears {
            // The picture has to be there before its own shader is gone, or a ring without it would go with the eye.
            surfaces.push_str(
                "    let kept = 1.0 - smoothstep(FAR_LOOK_ENDS.x, FAR_LOOK_ENDS.y, p.dist);\n    \
                 if ((v.ids.z & 0x30000u) != 0u && kept > 0.004) {\n      let m = ws_materials[v.ids.y];\n      \
                 ws_far_now = true;\n      switch (v.ids.z & 7u) {\n",
            );
            for (i, s) in shaders.iter().enumerate().filter(|(_, s)| s.far) {
                writeln!(surfaces, "        case {i}u: {{ ws_wear(far_{}(ws_facing(p), m, z), kept, p, z); }}", s.name).unwrap();
            }
            surfaces.push_str("        default: {}\n      }\n      ws_far_now = false;   // its own shader reads as ever\n    }\n");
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
                "      case {i}u: {{ s = surface_{}(p, m, z); }}",
                s.name
            )
            .unwrap();
            if s.moves {
                writeln!(
                    moves,
                    "      case {i}u: {{ offset = move_{}(v, m, z); }}",
                    s.name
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
    let cut = match alpha {
        // A solid pixel has no use for alpha, so it carries `Looks::code`.
        Alpha::Solid | Alpha::Mask => "  alpha = z.sky_ground.w;\n",
        Alpha::Blend | Alpha::Add => "",
    };
    let mist = match alpha {
        // Two looks can't be mixed in one pixel, so each pixel has one of them.
        Alpha::Solid | Alpha::Mask => {
            "      let sky = ws_sky_behind(v.clip.xy);\n      \
             light = mix(sky.rgb, mix(ws_fog_color(p.view, z) * z.sun_col.w, light, clear), clear);\n      \
             if (ws_grain(v.clip.xy) >= clear) { alpha = sky.a; }\n"
        }
        Alpha::Blend | Alpha::Add => "      alpha *= clear;\n",
    };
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
        .replace("//@MIST\n", mist);
    let mut entry = if ends { entry.replace(LIVE, if band { BAND } else { NEAR }) } else { entry };
    if alpha == Alpha::Mask {
        // For the shadow picture: nothing but the holes, so that leaves throw the shadows of leaves.
        entry.push_str(&SUN_HOLES.replace("//@HOLE\n", &hole(shaders).replace("return vec4f(0.0);", "return;")));
    }
    let all = join(if text.is_empty() { shaders } else { text }, sky, &entry);
    if wears || !wear.is_empty() { all.replacen(SIZES, ONE_SIZE, 1) + FACING } else { all }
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

/// The sky: the engine's own gradient, or a zone's sky shader.
pub fn sky(shader: Option<&ZoneShader>) -> String {
    let body = match shader {
        None => "  let light = ws_space_sky(d, z);\n".to_string(),
        Some(s) => format!(
            "  let m = ws_materials[u32(own.y)];\n  \
             let eye = ws_frame.cam_pos.xyz - vec3f(own.z, 0.0, own.w);\n  \
             let p = PixelIn(eye, d, vec2f(0.0), vec4f(1.0), vec4f(0.0), -d, 1e6, 1.0, 1.0, \
             ws_frame.cam_pos.w, 0.0, vec2f(0.0), vec2f(0.0), \
             across, down, vec3f(0.0), true, v.clip.xy, 1e6);\n  \
             let s = surface_{}(p, m, z);\n  let light = s.color + s.glow;\n",
            s.name
        ),
    };
    join(
        shader.map_or(&[][..], std::slice::from_ref),
        None,
        &SKY.replace("//@SKY\n", &body),
    )
}

/// How many workgroups of `fill` go in one row, since they may be more than fit.
pub(crate) const FILL_ROW: &str = "const FILL_ROW = 4096u;\n";

/// The steps from the streamer's list of pages to the draws, in order. Each is one small
/// compute shader: pages, copies of models, their parts, plants, clusters, what to do if not all
/// fits, sizes of the draw lists, the order in them, indices. The first five may run twice.
pub fn cut_steps(sizes: &crate::rows::PoolSizes) -> [(&'static str, String); 11] {
    let sizes = format!(
        "const INDICES = {}u;\nconst SEEN = {}u;\nconst PLACED = {}u;\n\
         const SPOTS = {}u;\nconst CHORES = {}u;\n{FILL_ROW}",
        sizes.indices, sizes.seen, sizes.placed, sizes.spots, sizes.chores
    );
    [
        (
            "main",
            format!("{WORLD}{CUT}{HIDDEN}{CELL_TABLE}{OFFER}{CUT_PAGES}"),
        ),
        (
            "place",
            format!("{WORLD}{HELPERS}{CUT}{HIDDEN}{CELL_TABLE}{CUT_COPIES}"),
        ),
        (
            "choose",
            format!("{WORLD}{CUT}{CELL_TABLE}{OFFER}{CUT_PARTS}"),
        ),
        (
            "grow",
            format!("{WORLD}{HELPERS}{CUT}{HIDDEN}{CELL_TABLE}{OFFER}{PLANT}{GROW}"),
        ),
        ("cull", format!("{WORLD}{CUT}{HIDDEN}{CELL_TABLE}{CULL}")),
        ("crowd", format!("{sizes}{WORLD}{CUT}{CROWD}")),
        ("share", format!("{sizes}{WORLD}{CUT}{SHARE}")),
        ("sheets", format!("{WORLD}{CUT}{IN_ORDER}")),
        ("order", format!("{sizes}{WORLD}{CUT}{ORDER}{BUCKETS}")),
        ("sums", format!("{WORLD}{CUT}{SUMS}")),
        ("fill", format!("{sizes}{WORLD}{CUT}{FILL}{BUCKETS}")),
    ]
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

/// The rule for where plants stand, for a test that compares it with the cook's.
pub fn plant_rule() -> String {
    format!("{HELPERS}{PLANT}")
}

fn uses_screen(shaders: &[ZoneShader]) -> bool {
    shaders.iter().any(|s| s.wgsl.contains("ws_screen"))
}

/// What a mirror shows where it has no picture: `sky`, or the engine's gradient.
fn far_sky(sky: Option<&ZoneShader>) -> String {
    let mut far = "fn ws_far_sky(d: vec3f, z: ZoneRow) -> vec3f {\n".to_string();
    if let Some(s) = sky {
        // A sky's derivatives only pick a mip. A mirror's are rough anyway, so a fixed size does.
        write!(
            far,
            "  let sky = ws_own(z).y;\n  if (sky > 0u) {{\n    let m = ws_materials[sky - 1u];\n    \
             let p = PixelIn(ws_frame.cam_pos.xyz, d, vec2f(0.0), vec4f(1.0), vec4f(0.0), -d, 1e6, \
             1.0, 1.0, ws_frame.cam_pos.w, 0.0, vec2f(0.0), vec2f(0.0), vec3f(0.002), \
             vec3f(0.002), vec3f(0.0), true, vec2f(0.0), 1e6);\n    \
             let s = surface_{}(p, m, z);\n    return s.color + s.glow;\n  }}\n",
            s.name
        )
        .unwrap();
    }
    far.push_str("  return ws_space_sky(d, z);\n}\n");
    far
}

fn join(shaders: &[ZoneShader], sky: Option<&ZoneShader>, entry: &str) -> String {
    let zone: usize = shaders.iter().map(|s| s.wgsl.len() + 1).sum();
    let ours = WORLD.len() + HELPERS.len() + SHADE.len() + SCREEN.len() + entry.len();
    let mut out = String::with_capacity(ours + zone);
    out.push_str(WORLD);
    out.push_str(HELPERS);
    out.push_str(SHADE);
    if uses_screen(shaders) {
        out.push_str(SCREEN);
        out.push_str(sky.map_or("", |s| &s.wgsl));
        out.push('\n');
        out.push_str(&far_sky(sky));
    }
    for s in shaders {
        out.push_str(&s.wgsl);
        out.push('\n');
    }
    out.push_str(entry);
    out
}

/// A shader of the engine's own.
pub struct Own {
    pub name: String,
    pub code: String,
    /// Values for the constants that the page works out from the card.
    pub given: &'static [(&'static str, f64)],
}

/// Every text that the engine makes a module of by itself. A check that asks all browsers asks for these. What makes a new
/// module belongs in here.
pub fn own() -> Vec<Own> {
    use crate::rows::PoolSizes;
    let mut all = Vec::new();
    let mut put = |name, code| all.push(Own { name, code, given: &[] });
    for bits in 0..Uses::ALL_BITS as u8 {
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            put(format!("painted look, {alpha:?}, uses {bits}"), Uses::from_bits(bits).code(&group(&[], alpha)));
        }
    }
    put("sky".into(), sky(None));
    put("heroes".into(), crate::hero::code());
    put("light of a hero".into(), crate::hero::light_code());
    put("a hero's picture, halved".into(), crate::hero::HALVE.into());
    put("crowd".into(), crate::crowd::code());
    put("steps of the crowd".into(), crate::crowd::steps_code());
    put("names".into(), crate::names::code());
    put("what hides".into(), cover_draw());
    put("trunks that hide".into(), trunks());
    put("pyramid".into(), PYRAMID.into());
    put("bloom".into(), BLOOM.into());
    put("tone".into(), TONE.into());
    for (pools, sizes) in [
        ("large", PoolSizes::LAPTOP),
        ("middle", PoolSizes::MIDDLE),
        ("small", PoolSizes::SMALL),
        ("tiny", PoolSizes::TINY),
    ] {
        for (step, code) in cut_steps(&sizes) {
            put(format!("{step}, {pools} pools"), code);
        }
    }
    all.push(Own { name: "cover".into(), code: cover(), given: &[("LEAST", 0.05), ("MOST", 9.0)] });
    all
}

/// Names a group by its code (FNV-1a, 64 bits). The cook may supply a stronger hash.
pub fn content_hash(wgsl: &str) -> u64 {
    wgsl.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ b as u64).wrapping_mul(0x0000_0100_0000_01b3)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The rule of `format::far::worn`, by which the cook's check says what gets lost.
    #[test]
    fn far_looks_are_worn_as_the_cook_thinks() {
        use format::types::cluster_flags as f;
        let number = |name: &str| -> u32 {
            let start = format!("const {name} = ");
            let line = [CULL, WORLD, CUT].iter().find_map(|t| t.split(&start).nth(1)).expect(name);
            line.split(['u', ';']).next().unwrap().parse().expect(name)
        };
        assert!(CULL.contains("(c.flags & (FAR_LOOK | LOOSE | SEE_THROUGH | CUT_OUT)) == FAR_LOOK"));
        assert!(CULL.contains("cell.open >> select(8u, 18u, (c.flags & DOUBLE_SIDED) != 0u)) & 1023u") && CULL.contains("own_band = ((bits >> 18u) & 15u) | ((bits >> 24u) & 0xf0u);") && CULL.contains("bits &= 0x0fc3ffffu;") && CULL.contains("ws_frame.blend.y * 0.9)") && BAND.contains("ws_frame.blend.y * 0.9,"));
        let names = ["FAR_LOOK", "LOOSE", "SEE_THROUGH", "CUT_OUT", "DOUBLE_SIDED"].map(number);
        assert_eq!(names, [f::FAR_LOOK, f::LOOSE, f::BLEND | f::ADD, f::MASK, f::DOUBLE_SIDED]);
    }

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
            s.far = true;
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
            assert!(code.contains(ONE_SIZE) && !code.contains(SIZES));
        }
        // On the way over a text knows both. Its own shader alone doesn't pay for the look, and doesn't fade.
        let both = [shader("sand", false), far("rock", true)];
        let near = group(&both, Alpha::Solid);
        check(&near);
        assert!(near.contains(NEAR) && !near.contains(LIVE) && !near.contains("ws_far_now") && !near.contains("ws_wear(far_"));
        let own = band(None, &both);
        check(&own);
        assert!(own.contains("case 1u: { ws_wear(far_rock(ws_facing(p), m, z), kept, p, z); }") && !own.contains("far_sand"));
        assert!(own.contains(ONE_SIZE) && own.contains("ws_far_now = false;") && group(&[], Alpha::Solid).contains(SIZES));
        assert!(own.contains(BAND) && !own.contains(LIVE));
        assert!(!group(&one, Alpha::Mask).contains("ws_wear(far_") && group(&one, Alpha::Mask).contains(LIVE));
        assert!(!group(&[shader("sand", false)], Alpha::Solid).contains("ws_wear(far_"));
        assert!(CULL.contains(&format!("const KEEPS = {:#x}u;", crate::rows::PlacedRow::KEEPS.iter().sum::<u32>())));
        let plain = group(&[], Alpha::Solid);
        assert!(!plain.contains("//@") && !plain.contains("ws_far_now") && !plain.contains("ws_wear(far_") && !plain.contains("ws_kept(ws_pages"));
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
            far: false,
        }
    }

    #[test]
    fn engine_shaders_are_valid() {
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            check(&group(&[], alpha));
        }
        check(&sky(None));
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
        for ((entry, code), asks) in cut_steps(&crate::rows::PoolSizes::LAPTOP)
            .into_iter()
            .zip(ASKS)
        {
            assert_eq!(code.contains("fn ws_hidden("), asks, "{entry}");
        }
        for code in [cover(), cover_draw(), trunks(), PYRAMID.into()] {
            check(&code);
        }
        check(TONE);
        check(BLOOM);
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
            far: false,
        };
        let under = group_under(Some(&night), std::slice::from_ref(&water), Alpha::Solid);
        check(&under);
        assert!(under.contains("surface_night(p, m, z)"));
        let code = group(&[water], Alpha::Blend);
        check(&code);
        assert!(code.contains("ws_mirrors = ") && code.contains("ws_mirror_picture"));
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
        assert_eq!(all.len(), 65, "a text more or less than before: is every one that the engine makes a module of in `own`?");
        for Own { name, code, given } in all {
            pipeline(&code, given).unwrap_or_else(|e| panic!("{name}: {e}"));
        }
        // And it sees the fault that naga has with a constant and part of a vector: four looks of Signal Dunes had it.
        let fault = "@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let w = vec2f(0.94, 0.342);
  return vec4f(vec2f(w.y, w.x) * p.xy, select(0.0, 1.0, on), 1.0);
}";
        assert_eq!(pipeline(&format!("const on = true;\n{fault}"), &[]), Ok(()));
        let said = pipeline(&format!("override on: bool = true;\n{fault}"), &[]);
        assert!(said.is_err_and(|e| e.contains("ExpressionAlreadyInScope")), "naga is cured: `override` may come back");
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
            let reads = |text: &str| text.matches("near * PAGE_WORDS").count();
            let (before, after) = code.split_at(near);
            let inside = &after[..after.find("\n  }").unwrap()];
            assert_eq!((reads(before), reads(inside), reads(after)), (0, 1, 1));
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
