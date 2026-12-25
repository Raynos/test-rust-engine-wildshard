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
@group(0) @binding(17) var ws_numbers: texture_2d_array<f32>;   // tiles of numbers, not colours: one channel, no loss
// What a zone uses of all this, as its pipelines are made with: `wgsl::Uses`. Where it is false the card's compiler leaves
// that code out, so a zone that has no use for it doesn't pay for it.
override ws_has_numbers: bool = true;   // some of its textures are tiles of numbers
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
//   a texture, 4 words:  where its mips start; mips; flags (1 sRGB, 2 repeats, 4 numbers); width | height << 16
//   a mip, 4 words:      where its tile entries start; tiles across; first texel x | y << 16;
//                        width | height << 16
//   a tile entry:        its slot in the pool, or NONE while it isn't loaded. Tiles of numbers have a pool of their own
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
      if (ws_has_numbers && (flags & 4u) != 0u) { return vec4f(textureSampleLevel(ws_numbers, ws_linear, spot, slot >> 3u, 0.0).rrr, 1.0); }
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

// ---- looks that keep their picture far away ----
// A far shape knows only the colours at its points, which are metres apart. Where it is a look that a zone's author
// has marked, `far_<name>` says what the picture does to those colours and to the normal: see format::far.

// `bend` is taken off the normal. `tone` multiplies the colour; its mean over the picture has to be 1, since that much
// is in the points already. `sun`: the part of the light a point keeps as glow that comes from the sun and turns with the
// normal, 0 to 1.
struct Far { bend: vec3f, tone: vec3f, sun: f32 }
// Between these two, in metres, it goes. The page has the pictures and the shader for at least so far.
const FAR_LOOK_ENDS = vec2f(700.0, 1100.0);
var<private> ws_far_bend: vec3f = vec3f(0.0);
var<private> ws_far_tone: vec3f = vec3f(1.0);
var<private> ws_far_sun: f32 = 1.0;
// How much a point is of the zone's two looks, from what it stores. Taken apart before anything is averaged.
fn ws_kept(stored: u32) -> vec2f { return vec2f(vec2u(stored, stored >> 6u) & vec2u(63u)) / 63.0; }
fn ws_wear(f: Far, share: f32, p: PixelIn, z: ZoneRow) {
  let bend = f.bend * share;
  ws_far_bend += bend;
  ws_far_tone *= mix(vec3f(1.0), f.tone, share);
  // The sun in a point's glow fell on the smooth face. A face that hardly sees it has none to turn.
  let to_sun = z.sun_dir.xyz;
  let flat_on = max(dot(p.nrm, to_sun), 0.0);
  let bent = max(dot(normalize(p.nrm - bend), to_sun), 0.0);
  ws_far_sun *= mix(1.0, min(bent / max(flat_on, 0.1), 2.0), p.sun * smoothstep(0.05, 0.3, flat_on) * f.sun);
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
// How deep a neighbour's side is in the clouds of a zone that is open below: `View::open_below`. `home` is the cell of
// what is drawn. The open zone's own islands stay, from wherever one looks.
const SUNK_FROM = -60.0;   // metres; the foot of the rock under the roads
const SUNK_ALL = -115.0;
const SUNK_HALF = 281.25;  // from a zone's middle to its edge
// Driftwood's side, the only one that is a wall, stands 30.2 to 31.3 m behind the edge, below the roads. Up to there
// the eye is still out in the open, and behind it in the neighbour itself, which has caves.
const SUNK_FACE = vec2f(30.2, 31.7);
fn ws_sunk(p: PixelIn, home: vec2i) -> f32 {
  if (ws_frame.mist_eye.w <= 0.0 || p.pos.y >= SUNK_FROM) { return 0.0; }
  if (all(home == vec2i(i32(ws_frame.right.w), i32(ws_frame.up.w)))) { return 0.0; }
  let eye = abs(p.pos.xz + p.view.xz * p.dist);
  let inside = SUNK_HALF - max(eye.x, eye.y);
  let at = vec2f(p.pos.x + p.pos.z, p.pos.y) * vec2f(0.013, 0.021);
  let heaps = ws_noise2(at) * 0.7 + ws_noise2(at * 3.0 + 7.0) * 0.3;
  let down = saturate((SUNK_FROM - p.pos.y) / (SUNK_FROM - SUNK_ALL));
  let deep = saturate(down + (heaps - 0.5) * 2.4 * down * (1.0 - down));
  return ws_frame.mist_eye.w * smoothstep(0.0, 1.0, deep) * (1.0 - smoothstep(SUNK_FACE.x, SUNK_FACE.y, inside));
}
// So many pixels of the finished picture lie in one of the small picture of the sky, each way: `SKY_SMALLER` in renderer.rs.
const SKY_SMALLER = 4.0;
// The sky behind a pixel, with its look in alpha.
fn ws_sky_behind(at: vec2f) -> vec4f {
  let last = floor(ws_frame.screen.xy / SKY_SMALLER) - 0.5;
  let to = clamp(at / SKY_SMALLER, vec2f(0.5), max(last, vec2f(0.5))) / vec2f(textureDimensions(ws_sky_picture));
  let sky = textureSampleLevel(ws_sky_picture, ws_linear, to, 0.0);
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
// Only in zones that somebody has looked at with it: `ZoneRow.light.y`. In the others the product comes as it always did.
var<private> ws_glows: bool = false;
// A leaf of a crown whose share of sun isn't what the cook stored: `ws_sun` in entry.wgsl.
var<private> ws_in_crown: bool = false;
// The baked look: what the build painted onto the points. `baked.a` is how bright it glows, or how many
// times its colour.
// `finish` is how rough and how metallic it is.
fn ws_baked(baked: vec4f, alpha: f32, unlit: bool, finish: vec2f, p: PixelIn) -> Surface {
  var glow = select(baked.rgb * baked.a, ws_glow(baked), ws_glows) * ws_far_tone * ws_far_sun;
  // What shines through a leaf was painted in full sun. A fifteenth of it comes from the sky.
  if (ws_in_crown) { glow *= mix(0.07, 1.0, p.sun); }
  let ground = ws_ground_seen;
  if (unlit) {
    let seen = mix(glow, ground.rgb * ws_ground_light, ground.a);
    return Surface(seen, alpha, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
  }
  return Surface(mix(baked.rgb * ws_far_tone, ground.rgb, ground.a), alpha, normalize(p.nrm - ws_far_bend), finish.x, glow, finish.y, 0.0);
}
// A standard material keeps these two in its row; everything else gets a plain matt finish.
fn ws_finish(ids: vec4u) -> vec2f {
  if ((ids.z & 16u) == 0u) { return vec2f(0.9, 0.0); }
  return vec2f(ws_materials[ids.y].p[0].w, ws_materials[ids.y].p[1].w);
}
