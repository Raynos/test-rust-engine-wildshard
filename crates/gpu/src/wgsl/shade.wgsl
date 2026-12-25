@group(0) @binding(5) var<storage, read> ws_zones: array<ZoneRow>;
@group(0) @binding(6) var<storage, read> ws_materials: array<MaterialRow>;
@group(0) @binding(7) var<storage, read> ws_live_values: array<f32>;
@group(0) @binding(8) var<storage, read> ws_tex_table: array<vec4u>;
@group(0) @binding(9) var ws_tiles: texture_2d_array<f32>;
@group(0) @binding(10) var ws_linear: sampler;
@group(0) @binding(11) var ws_tiles_srgb: texture_2d_array<f32>;   // the same tiles, read as sRGB

// A lamp, in the metres of its zone. `cone` holds the cosines of the inner and outer half angles;
// an outer one of -2 means it shines all round.
struct LampRow { pos: vec3f, range: f32, color: vec3f, live: i32, dir: vec3f, pulse_min: f32, cone: vec2f, pulse_rate: f32, spare: f32 }
@group(0) @binding(12) var ws_sky_picture: texture_2d<f32>;   // a small picture of nothing but the sky, while there is mist
@group(0) @binding(14) var<storage, read> ws_lamps: array<LampRow>;
var<private> ws_lamps_here: vec3u;   // the lamps that reach this cluster, as in SeenRow

struct VertexIn {
  pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f,
  origin: vec3f, seed: f32, time: f32, eye: vec3f,
}
struct PixelIn {
  pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f,
  view: vec3f, dist: f32, sun: f32, sky: f32, time: f32, seed: f32,
  ddx_uv: vec2f, ddy_uv: vec2f, ddx_pos: vec3f, ddy_pos: vec3f, origin: vec3f, front: bool, px: vec2f,
  air: f32,
}
struct Surface { color: vec3f, alpha: f32, nrm: vec3f, rough: f32, glow: vec3f, metal: f32, lit: f32 }

// ---- helpers a zone may call; the noise ones are in packages/shader/prelude ----

var<private> ws_first_live: u32;     // of the zone being drawn
fn ws_live(index: u32) -> f32 {
  return ws_live_values[ws_first_live + index];
}
// What ZoneRow::own packed: the zone's first live value, and 1 + the row of the sky's material.
fn ws_own(z: ZoneRow) -> vec2u {
  let own = u32(z.amb_down.w);
  return vec2u(own >> 14u, own & 0x3fffu);
}

// A texture is cut into 128 x 128 tiles: 120 useful texels and a gutter of 4, so filtering
// never needs a neighbour. The table holds, in words:
//   a texture, 4 words:  where its mips start; mips; flags (1 sRGB, 2 repeats); width | height << 16
//   a mip, 4 words:      where its tile entries start; tiles across; first texel x | y << 16;
//                        width | height << 16
//   a tile entry:        its slot in the pool, or NONE while it isn't loaded
// The first two begin on a multiple of four, so each is one read. Reads that wait for each other are most of what a
// leaf costs.
// While a tile is missing, the next smaller mip stands in.
fn ws_tile_slot(at: u32) -> u32 { return ws_tex_table[at >> 2u][at & 3u]; }
fn ws_tile(first_mip: u32, mips: u32, flags: u32, uv: vec2f, want: u32) -> vec4f {
  for (var mip = want; mip < min(mips, 16u); mip++) {
    let row = ws_tex_table[(first_mip >> 2u) + mip];
    let dim = vec2f(vec2u(row.w & 0xffffu, row.w >> 16u));
    let corner = vec2f(vec2u(row.z & 0xffffu, row.z >> 16u));
    let texel = uv * dim;
    let tile = min(vec2u(texel) / 120u, vec2u(max(dim, vec2f(1.0)) - 1.0) / 120u);
    let slot = ws_tile_slot(row.x + tile.y * row.y + tile.x);
    if (slot != NONE) {
      let place = vec2f(f32(slot & 3u), f32((slot >> 2u) & 1u)) * 128.0;
      let spot = (place + corner + texel - vec2f(tile * 120u)) / vec2f(512.0, 256.0);
      if ((flags & 1u) != 0u) { return textureSampleLevel(ws_tiles_srgb, ws_linear, spot, slot >> 3u, 0.0); }
      return textureSampleLevel(ws_tiles, ws_linear, spot, slot >> 3u, 0.0);
    }
  }
  return vec4f(0.5, 0.5, 0.5, 1.0);
}
fn ws_tex(m: MaterialRow, slot: u32, uv: vec2f, ddx: vec2f, ddy: vec2f) -> vec4f {
  let id = m.tex[min(slot, 15u)];
  if (id == NONE) { return vec4f(1.0); }
  let row = ws_tex_table[id];
  let first_mip = row.x;
  let mips = row.y;
  let flags = row.z;
  let size = vec2f(vec2u(row.w & 0xffffu, row.w >> 16u));
  let at = select(clamp(uv, vec2f(0.0), vec2f(1.0)), fract(uv), (flags & 2u) != 0u);
  let dx = ddx * size;
  let dy = ddy * size;
  let lod = clamp(0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-12)), 0.0, f32(max(mips, 1u) - 1u));
  let low = u32(lod);
  let a = ws_tile(first_mip, mips, flags, at, low);
  let between = fract(lod);
  if (between < 0.02) { return a; }
  return mix(a, ws_tile(first_mip, mips, flags, at, low + 1u), between);
}

// ---- the picture of the ground: docs/format.md section 6 ----

var<private> ws_ground_seen: vec4f;    // its colour here, and how much it covers the points' own
var<private> ws_ground_light: vec3f;   // what light does to it where a surface lights itself

// Its mips are always the same: 60 texels in one tile, then 120 in one, then 240 in 2 x 2. Knowing
// that saves the five chained reads that `ws_tile` needs to look it up.
fn ws_ground_mip(tiles: u32, at: vec2f, want: u32) -> vec3f {
  for (var mip = want; mip < 3u; mip++) {
    let texel = at * f32(240u >> mip);
    let tile = min(vec2u(texel) / 120u, vec2u(select(0u, 1u, mip == 0u)));
    let slot = ws_tile_slot(tiles + 2u - mip + tile.y * 2u + tile.x);
    if (slot != NONE) {
      let place = vec2f(f32(slot & 3u), f32((slot >> 2u) & 1u)) * 128.0;
      let spot = (place + 4.0 + texel - vec2f(tile * 120u)) / vec2f(512.0, 256.0);
      return textureSampleLevel(ws_tiles_srgb, ws_linear, spot, slot >> 3u, 0.0).rgb;
    }
  }
  return vec3f(0.0);   // never seen: `box_max.w` is 0 while no mip is there
}

// `weight` is how much this spot is ground, `at` its place in the picture. Reads nothing where
// the picture doesn't show.
fn ws_ground(weight: f32, at: vec2f, dist: f32, z: ZoneRow) {
  ws_ground_seen = vec4f(0.0);
  let s = weight * smoothstep(3000.0, 4000.0, dist) * z.box_max.w;
  if (s <= 0.0) { return; }
  // Its row in the table: where the entries of its tiles start, then that light.
  let row = ws_tex_table[(u32(z.box_min.w) - 1u) >> 2u];
  let tiles = row.x;
  ws_ground_light = bitcast<vec3f>(row.yzw);
  // 0 to 2, and whole nearly everywhere, so one read does.
  let mip = smoothstep(9000.0, 12000.0, dist) + smoothstep(18000.0, 23000.0, dist);
  let spot = clamp(at, vec2f(0.0), vec2f(1.0));
  let low = u32(mip);
  var color = ws_ground_mip(tiles, spot, low);
  if (fract(mip) > 0.0) { color = mix(color, ws_ground_mip(tiles, spot, low + 1u), fract(mip)); }
  ws_ground_seen = vec4f(color, min(s, 1.0));
}

// ---- cracks and layers of far rock ----
// A far shape knows only the colours at its points, which are metres apart. So where it is rock, the picture of
// beds and joints that the zone's own rock wears near by is laid over it, at the same place and size.

var<private> ws_rock_glow: f32;     // TRIAL: what the bent normal does to the sun that is kept as glow
var<private> ws_rock_seen: vec4f;   // how it bends the normal, and what it does to the colour
// TRIAL: where Signal Dunes has rock, seen from above, 64 x 64 squares over its cell.
const ws_rock_chart = array<u32, 128>(0x0u, 0x0u, 0x0u, 0x0u, 0x0u, 0x0u, 0xfffffff8u, 0x1fffffffu, 0x8u, 0x10000000u, 0x8u, 0x10000600u, 0x200008u, 0x10000200u, 0xf80208u, 0x11000040u, 0xf81008u, 0x10820000u, 0x2d80808u, 0x1380a140u, 0xf80008u, 0x100cc000u, 0xf00408u, 0x16800200u, 0x8u, 0x16a38000u, 0x20008u, 0x1207c080u, 0x8u, 0x1001a180u, 0x8u, 0x1180c180u, 0x8u, 0x10900040u, 0x8u, 0x10300880u, 0x108u, 0x10460900u, 0x112088u, 0x10004400u, 0x820008u, 0x13cb0000u, 0x2008u, 0x1ffbd000u, 0x8u, 0x1ffff060u, 0x8u, 0x1e3ff1f0u, 0x8u, 0x1c3f71b0u, 0x8u, 0x1e3d38f0u, 0x8u, 0x1f7cf8e0u, 0x8u, 0x1ffff800u, 0x3c000008u, 0x1ffff000u, 0xfc000008u, 0x1fffc003u, 0xf6000008u, 0x1ff82001u, 0x3e000008u, 0x1c270000u, 0x1c000008u, 0x13ff8000u, 0x8u, 0x1fff8000u, 0x308u, 0x1fffc000u, 0x108u, 0x1ffdc000u, 0x208u, 0x1ef8c000u, 0x8u, 0x1f38c000u, 0x8u, 0x1d3dc000u, 0x8u, 0x1c3cc000u, 0x8u, 0x1e7fc000u, 0x8u, 0x1fffc000u, 0x40008u, 0x1ff780c0u, 0xe0008u, 0x17e304c0u, 0x1c0008u, 0x12000000u, 0x180008u, 0x10000000u, 0x8u, 0x10000000u, 0x8u, 0x10000000u, 0x8u, 0x10000000u, 0x10008u, 0x10000000u, 0x8u, 0x10000000u, 0x8u, 0x10000000u, 0x8u, 0x10000000u, 0x8u, 0x10000000u, 0x1000008u, 0x10000000u, 0x1000008u, 0x10000000u, 0x8u, 0x10000000u, 0x8u, 0x10000000u, 0x8u, 0x10000000u, 0x8u, 0x10000000u, 0xfffffff8u, 0x1fffffffu, 0x0u, 0x0u, 0x0u, 0x0u, 0x0u, 0x0u);
fn ws_rock_bit(x: i32, y: i32) -> f32 {
  if (x < 0 || y < 0 || x > 63 || y > 63) { return 0.0; }
  return f32((ws_rock_chart[y * 2 + (x >> 5u)] >> (u32(x) & 31u)) & 1u);
}
fn ws_rock_at(at: vec2f) -> f32 {
  let q = (at / CELL + 0.5) * 64.0 - 0.5; let i = vec2i(floor(q)); let f = q - floor(q);
  return mix(mix(ws_rock_bit(i.x, i.y), ws_rock_bit(i.x + 1, i.y), f.x), mix(ws_rock_bit(i.x, i.y + 1), ws_rock_bit(i.x + 1, i.y + 1), f.x), f.y);
}
fn ws_side(axis: i32, q: vec3f) -> vec2f { return select(select(q.xy, q.xz, axis == 1), q.zy, axis == 0); }
fn ws_unside(axis: i32, t: vec2f) -> vec3f { return select(select(vec3f(t.x, t.y, 0.0), vec3f(t.x, 0.0, t.y), axis == 1), vec3f(0.0, t.y, t.x), axis == 0); }
struct RockSides { a: i32, b: i32, wa: f32, wb: f32 }
fn ws_rock_noise(m: MaterialRow, t: RockSides, p: PixelIn, s: f32) -> vec4f {
  return ws_tex(m, 0u, ws_side(t.a, p.pos) * s, ws_side(t.a, p.ddx_pos) * s, ws_side(t.a, p.ddy_pos) * s) * t.wa
    + ws_tex(m, 0u, ws_side(t.b, p.pos) * s, ws_side(t.b, p.ddx_pos) * s, ws_side(t.b, p.ddy_pos) * s) * t.wb;
}
struct RockBed { slope: vec3f, tone: vec2f }
fn ws_rock_bed(m: MaterialRow, t: RockSides, p: PixelIn, q: vec3f, s: vec3f) -> RockBed {
  let push = array<vec2f, 3>(vec2f(0.0), vec2f(0.27, 0.45), vec2f(0.17, 0.0)); let dx = p.ddx_pos * s; let dy = p.ddy_pos * s;
  let a = ws_tex(m, 1u, ws_side(t.a, q) + push[t.a], ws_side(t.a, dx), ws_side(t.a, dy)); let b = ws_tex(m, 1u, ws_side(t.b, q) + push[t.b], ws_side(t.b, dx), ws_side(t.b, dy));
  let g = (ws_unside(t.a, a.rg - 0.5) * t.wa + ws_unside(t.b, b.rg - 0.5) * t.wb) * 4.24;
  return RockBed(g - p.nrm * dot(p.nrm, g), a.ba * t.wa + b.ba * t.wb);
}
fn ws_rock(look: u32, seen: PixelIn, z: ZoneRow) {
  ws_rock_glow = 1.0; let knobs = u32(z.light.w); let gain = f32(knobs % 1000u) * 0.01; let loud = f32(knobs / 1000u % 1000u) * 0.01; let sharp = knobs / 1000000u;
  var p = seen; let finer = exp2(-0.25 * f32(sharp & 7u)); p.ddx_pos *= finer; p.ddy_pos *= finer;
  ws_rock_seen = vec4f(0.0, 0.0, 0.0, 1.0);
  if (z.light.z <= 0.0) { return; }
  let m = ws_materials[u32(z.light.z) - 1u];
  var weight = 1.0 - smoothstep(1300.0, 1700.0, p.dist);
  if (look == 0xffffu) {
    weight *= smoothstep(0.18, 0.42, 1.0 - abs(p.nrm.y)) * smoothstep(0.1, 0.5, ws_rock_at(p.pos.xz));
  } else if (ws_materials[look].tex[1] != m.tex[1]) { return; }
  if (weight <= 0.0) { return; }
  let n = p.nrm; let w = pow(abs(n), vec3f(5.0)); var t: RockSides;
  if (w.x >= w.y && w.x >= w.z) { t.a = 0; t.b = select(2, 1, w.y >= w.z); } else if (w.y >= w.z) { t.a = 1; t.b = select(2, 0, w.x >= w.z); } else { t.a = 2; t.b = select(1, 0, w.x >= w.y); }
  let ka = select(select(w.z, w.y, t.a == 1), w.x, t.a == 0); let kb = select(select(w.z, w.y, t.b == 1), w.x, t.b == 0);
  t.wa = ka / (ka + kb); t.wb = 1.0 - t.wa;
  // The place, bent as the zone's own shader bends it, or the cracks would move where the one takes over from the other.
  let low = ws_rock_noise(m, t, p, 0.017); let mid = ws_rock_noise(m, t, p, 0.066); let strata = m.p[2].w;
  let sy = (p.pos.y + dot(p.pos.xz, vec2f(0.034, 0.019)) + (mid.b - 0.5) * 0.71 + (ws_tex(m, 0u, p.pos.xz * 0.021, p.ddx_pos.xz * 0.021, p.ddy_pos.xz * 0.021).r - 0.5) * 3.6) * strata;
  let bed = vec3f(p.pos.x, sy, p.pos.z); let vein = (low.rgb - 0.5) * vec3f(6.67, 1.84, 5.03) + (mid.brg - 0.5) * vec3f(0.91, 0.25, 0.75);
  let s1 = vec3f(0.024, 0.030, 0.024); let s2 = vec3f(0.083, 0.106, 0.083);
  let main = ws_rock_bed(m, t, p, (bed + vein) * s1, s1); let chip = ws_rock_bed(m, t, p, (bed + vein * 0.34) * s2 + 0.37, s2);
  let mineral = mix(main.tone.y, chip.tone.y, 0.42); let lichen = 0.97 + (mineral - 0.5) * 1.32 + (chip.tone.y - 0.54) * 0.51;
  let cavity = clamp(main.tone.x * 0.78 + chip.tone.x * 0.41 - 0.10, 0.06, 1.0);
  let dark = max(0.25, lichen) * (0.49 + 0.62 * cavity) * (0.42 + 0.72 * smoothstep(0.21, 0.91, cavity));
  // 1.33 is what the mean of the picture comes to, and that much is in the points' colours already.
  let bend = (main.slope * 0.94 + chip.slope * 0.64) * (0.48 + 0.42 * (1.0 - abs(n.y))) * weight * gain;
  ws_rock_seen = vec4f(bend, mix(1.0, pow(max(dark / 1.33, 0.01), loud), weight));
  if ((sharp & 8u) != 0u) {
    let l = z.sun_dir.xyz; let flat_on = max(dot(n, l), 0.0); let bent = max(dot(normalize(n - bend), l), 0.0);
    ws_rock_glow = mix(1.0, min(bent / max(flat_on, 0.1), 2.0), p.sun * smoothstep(0.05, 0.3, flat_on) * 0.75);
  }
}

// ---- light, fog and sky ----

fn ws_space_sky(dir: vec3f, z: ZoneRow) -> vec3f {
  return ws_sky(z.sky_zenith.rgb, z.sky_horizon.rgb, z.sky_ground.rgb, dir);
}
// Haze that lies in the valleys: density * exp(-y / height), summed along the line of sight.
fn ws_low_fog(eye_y: f32, y: f32, dist: f32, density: f32, height: f32) -> f32 {
  if (density <= 0.0 || height <= 0.0) { return 0.0; }
  let x = abs(y - eye_y) / height;
  // Counted from the lower end, where it is thickest. The second form is for a nearly level
  // line, where the first would divide nothing by nothing.
  let mean = select((1.0 - exp(-x)) / max(x, 0.02), 1.0 - x * (0.5 - x / 6.0), x < 0.02);
  let thickest = exp(min(-min(y, eye_y) / height, 40.0));
  return density * dist * thickest * mean;
}
// How much of the line from the surface to the eye runs through the zone's own air. A zone's
// fog fills its own box and nothing else. Counted from the surface, even if that sticks out of
// the box a little, so an eye inside the box gets exactly the whole distance.
fn ws_air(pos: vec3f, view: vec3f, dist: f32, low: vec3f, high: vec3f) -> f32 {
  let way = select(view, vec3f(1e-6), abs(view) < vec3f(1e-6));
  let a = (low - pos) / way;
  let b = (high - pos) / way;
  let into = min(a, b);
  let out = max(a, b);
  let leaves = min(out.x, min(out.y, out.z));
  if (leaves < max(into.x, max(into.y, into.z))) { return 0.0; }   // it misses the box
  return clamp(leaves, 0.0, dist);
}
// Haze in front of the sun has a colour of its own. With power 0 the zone's one colour stays, to the bit.
fn ws_fog_color(view: vec3f, z: ZoneRow) -> vec3f {
  let toward = -dot(view, z.sun_dir.xyz);
  if (z.sun_fog.w <= 0.0 || toward <= 0.0) { return z.fog.rgb; }
  return mix(z.fog.rgb, z.sun_fog.rgb, min(pow(toward, z.sun_fog.w), 1.0));
}
// How much mist lies on something of the zone in this cell. Only what rises above the eye can have the sky behind it,
// so the land below stays, and it goes over into mist as a mountain does. Near by there is none. The eye is where it
// was when the flight began: what was seen from there never goes back into mist.
fn ws_mist(cell: vec2i, p: PixelIn) -> f32 {
  let at = cell - ws_frame.mist_from.xy;
  if (any(at < vec2i(0)) || any(at > vec2i(15))) { return 0.0; }
  let i = u32(at.y * 16 + at.x);
  let amount = f32((ws_frame.mist[i >> 4u][(i >> 2u) & 3u] >> ((i & 3u) * 8u)) & 255u) / 255.0;
  let rel = -p.view * p.dist - ws_frame.mist_eye.xyz;
  let away = length(rel);
  return amount * smoothstep(-0.01, 0.02, rel.y / max(away, 1.0)) * smoothstep(150.0, 300.0, away);
}
// The sky behind a pixel, with its look in alpha.
fn ws_sky_behind(at: vec2f) -> vec4f {
  let edge = 0.5 / vec2f(textureDimensions(ws_sky_picture));
  let sky = textureSampleLevel(ws_sky_picture, ws_linear, clamp(at * ws_frame.screen.zw, edge, 1.0 - edge), 0.0);
  return vec4f(sky.rgb, ws_frame.blend.z);
}
// Evenly spread over neighbouring pixels, 0 to 1.
fn ws_grain(at: vec2f) -> f32 { return fract(52.9829189 * fract(dot(floor(at), vec2f(0.06711056, 0.00583715)))); }
fn ws_fog(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  let depth = z.fog.w * max(0.0, p.air - z.sun_dir.w);
  let low = ws_low_fog(p.pos.y + p.view.y * p.air, p.pos.y, p.air, z.sky_zenith.w, z.sky_horizon.w);
  return mix(ws_fog_color(p.view, z), color, max(exp(-depth * depth - low), z.amb_up.w));
}
// three.js light: diffuse is albedo / PI, highlights are GGX. `strength` arrives from `to`.
fn ws_light_from(to: vec3f, strength: vec3f, s: Surface, view: vec3f) -> vec3f {
  let ndl = dot(s.nrm, to);
  if (ndl <= 0.0) { return vec3f(0.0); }
  let h = normalize(to + view);
  let ndv = max(dot(s.nrm, view), 1e-3);
  let ndh = max(dot(s.nrm, h), 0.0);
  let rough = max(s.rough, 0.05);
  let a2 = rough * rough * rough * rough;
  let d = ndh * ndh * (a2 - 1.0) + 1.0;
  let vis = 0.5 / max(ndl * sqrt(a2 + (1.0 - a2) * ndv * ndv) + ndv * sqrt(a2 + (1.0 - a2) * ndl * ndl), 1e-5);
  let f0 = mix(vec3f(0.04), s.color, s.metal);
  let fresnel = f0 + (1.0 - f0) * pow(1.0 - max(dot(view, h), 0.0), 5.0);
  return strength * ndl * (s.color * (1.0 - s.metal) + fresnel * (vis * a2 / (d * d))) / PI;
}
// Falls off as 1 / d2, and smoothly to nothing at the lamp's range, as in three.js.
fn ws_lamp(l: LampRow, s: Surface, p: PixelIn) -> vec3f {
  let away = l.pos - p.pos;
  let d2 = dot(away, away);
  let near = d2 / (l.range * l.range);
  if (near >= 1.0) { return vec3f(0.0); }
  let to = away / sqrt(max(d2, 1e-6));
  let edge = 1.0 - near * near;
  var strength = l.color * (edge * edge / max(d2, 0.01));
  strength *= smoothstep(l.cone.y, l.cone.x, dot(-to, l.dir));
  strength *= mix(1.0, l.pulse_min, 0.5 - 0.5 * cos(p.time * l.pulse_rate));
  if (l.live >= 0) { strength *= ws_live_values[l.live]; }
  return ws_light_from(to, strength, s, p.view);
}
// The light of sky and ground on a surface that looks `up` and sees `sky` of the whole sky.
fn ws_sky_light(up: f32, sky: f32, z: ZoneRow) -> vec3f {
  let facing = up * 0.5 + 0.5;
  if (z.light.x < 1.5) { return mix(z.amb_down.rgb, z.amb_up.rgb, facing) * sky; }
  // `sky` counts already which way the surface looks. The ground's light comes on top of the sky's, and a
  // quarter of it reaches even where no sky does.
  let open = min(sky / max(facing, 0.05), 1.0);
  return z.amb_up.rgb * facing * open + z.amb_down.rgb * (0.55 - 0.45 * up) * (0.25 + 0.75 * open);
}
fn ws_shade(s: Surface, p: PixelIn, z: ZoneRow) -> vec3f {
  if (s.lit >= 0.5) { return s.color + s.glow; }
  let ambient = ws_sky_light(s.nrm.y, p.sky, z);
  var light = s.color * (1.0 - s.metal) * ambient / PI;
  light += ws_light_from(z.sun_dir.xyz, z.sun_col.rgb * p.sun, s, p.view);
  for (var i = 0u; i < 8u; i++) {
    let lamp = (ws_lamps_here[i >> 2u] >> ((i & 3u) * 8u)) & 255u;
    if (lamp == 0u) { break; }
    light += ws_lamp(ws_lamps[ws_lamps_here.z + lamp - 1u], s, p);
  }
  return light + s.glow;
}
fn ws_bright(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
// A point keeps how many times its colour it glows: 16 on black, nearly 0 on paint. Between the two a pixel would get the
// mean of each, and their product is many times what either point has. So how bright it glows goes across a triangle.
fn ws_glow_across(kept: vec4f) -> vec4f { return vec4f(kept.rgb, kept.a * ws_bright(kept.rgb)); }
fn ws_glow(across: vec4f) -> vec3f { return across.rgb * (across.a / max(ws_bright(across.rgb), 1e-5)); }
// The baked look: what the build painted onto the points. `baked.a` is how bright it glows.
// `finish` is how rough and how metallic it is.
fn ws_baked(baked: vec4f, alpha: f32, unlit: bool, finish: vec2f, p: PixelIn) -> Surface {
  let glow = ws_glow(baked) * ws_rock_seen.w * ws_rock_glow;
  let ground = ws_ground_seen;
  if (unlit) {
    let seen = mix(glow, ground.rgb * ws_ground_light, ground.a);
    return Surface(seen, alpha, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
  }
  return Surface(mix(baked.rgb * ws_rock_seen.w, ground.rgb, ground.a), alpha, normalize(p.nrm - ws_rock_seen.xyz), finish.x, glow, finish.y, 0.0);
}
// A standard material keeps these two in its row; everything else gets a plain matt finish.
fn ws_finish(ids: vec4u) -> vec2f {
  if ((ids.z & 16u) == 0u) { return vec2f(0.9, 0.0); }
  return vec2f(ws_materials[ids.y].p[0].w, ws_materials[ids.y].p[1].w);
}
