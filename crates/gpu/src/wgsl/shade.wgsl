@group(0) @binding(5) var<storage, read> ws_zones: array<ZoneRow>;
@group(0) @binding(6) var<storage, read> ws_materials: array<MaterialRow>;
@group(0) @binding(7) var<storage, read> ws_live_values: array<f32>;
@group(0) @binding(8) var<storage, read> ws_tex_table: array<vec4u>;
@group(0) @binding(9) var ws_tiles: texture_2d_array<f32>;
@group(0) @binding(10) var ws_linear: sampler;
@group(0) @binding(11) var ws_tiles_srgb: texture_2d_array<f32>;   // the same tiles, read as sRGB

// A lamp, in the metres of its zone. `cone` holds the cosines of the inner and outer half angles;
// an outer one of -2 means it shines all round.
struct LampRow { pos: vec3f, range: f32, color: vec3f, live: i32, dir: vec3f, pulse_min: f32, cone: vec2f, pulse_rate: f32, slower: f32 }
@group(0) @binding(12) var ws_sky_picture: texture_2d<f32>;   // a small picture of nothing but the sky, while there is mist
@group(0) @binding(14) var<storage, read> ws_lamps: array<LampRow>;
@group(0) @binding(17) var ws_numbers: texture_2d_array<f32>;   // tiles of numbers, not colours: one channel, no loss
// Small pictures that repeat, each 512 wide with all its sizes, and what looks into them. Behind such a one's flags stands 16
// + its layer << 5 once all of it is there: client/src/small.rs.
@group(0) @binding(24) var ws_small: texture_2d_array<f32>;
@group(0) @binding(25) var ws_round: sampler;
// What a zone uses of all this: `wgsl::Uses` writes it in here before the module is made. Where it is false the card's
// compiler leaves that code out, so a zone that has no use for it doesn't pay for it. No `override`: with one, naga refuses
// some correct shaders ("ExpressionAlreadyInScope"), and Firefox and the Mac app read WGSL with naga.
const ws_has_numbers: bool = true;   // some of its textures are tiles of numbers
const ws_has_small: bool = true;     // some of them may lie in `ws_small`
const ws_has_air: bool = true;       // it has some of the world's air: `ZoneRow::air`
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
//   a texture, 4 words:  where its mips start; mips; flags (1 sRGB, 2 repeats, 4 numbers, 8 read by place: then the upper
//                        28 bits are what it gives without its tile); width | height << 16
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
  if ((flags & 8u) != 0u) { return vec4f(vec4u(flags >> 4u, flags >> 11u, flags >> 18u, flags >> 25u) & vec4u(127u)) / 127.0; }
  return vec4f(0.5, 0.5, 0.5, 1.0);
}
// A picture whose texels are numbers, at its own size and between its edges: a smaller one holds other numbers. Below 0
// while the tile isn't on the card, and then the shader has to do without.
fn ws_sure(m: MaterialRow, slot: u32, uv: vec2f) -> vec4f {
  let id = ws_slot(m, slot);
  if (id == NONE) { return vec4f(-1.0); }
  let row = ws_tex_table[id];
  return ws_tile_here(row.x, row.z, clamp(uv, vec2f(0.0), vec2f(1.0)));
}
fn ws_tile_here(first_mip: u32, flags: u32, uv: vec2f) -> vec4f {
  let row = ws_tex_table[first_mip >> 2u];
  let texel = uv * vec2f(vec2u(row.w & 0xffffu, row.w >> 16u));
  let tile = min(vec2u(texel) / 120u, vec2u(max(vec2f(vec2u(row.w & 0xffffu, row.w >> 16u)), vec2f(1.0)) - 1.0) / 120u);
  let slot = ws_tile_slot(row.x + tile.y * row.y + tile.x);
  if (slot == NONE) { return vec4f(-1.0); }
  let place = vec2f(f32(slot & 3u), f32((slot >> 2u) & 1u)) * 128.0;
  let spot = (place + vec2f(vec2u(row.z & 0xffffu, row.z >> 16u)) + texel - vec2f(tile * 120u)) / vec2f(512.0, 256.0);
  if (ws_has_numbers && (flags & 4u) != 0u) { return vec4f(textureSampleLevel(ws_numbers, ws_linear, spot, slot >> 3u, 0.0).rrr, 1.0); }
  return textureSampleLevel(ws_tiles, ws_linear, spot, slot >> 3u, 0.0);
}
// The picture in one of the material's slots. Not `m.tex[slot]`: with a slot worked out while drawing, Apple's compiler
// keeps the row in every pixel's own memory. One zone's land took 1,072 bytes a pixel for that and takes 112 now, and the
// driver sets room aside for the hungriest shader: docs/memory.md. A slot that is fixed in the text costs nothing here.
fn ws_slot(m: MaterialRow, slot: u32) -> u32 {
  var id = select(m.tex[0], m.tex[1], slot == 1u);
  id = select(id, m.tex[2], slot == 2u); id = select(id, m.tex[3], slot == 3u); id = select(id, m.tex[4], slot == 4u);
  id = select(id, m.tex[5], slot == 5u); id = select(id, m.tex[6], slot == 6u); id = select(id, m.tex[7], slot == 7u);
  id = select(id, m.tex[8], slot == 8u); id = select(id, m.tex[9], slot == 9u); id = select(id, m.tex[10], slot == 10u);
  id = select(id, m.tex[11], slot == 11u); id = select(id, m.tex[12], slot == 12u); id = select(id, m.tex[13], slot == 13u);
  id = select(id, m.tex[14], slot == 14u);
  return select(id, m.tex[15], slot >= 15u);
}
fn ws_tex(m: MaterialRow, slot: u32, uv: vec2f, ddx: vec2f, ddy: vec2f) -> vec4f {
  let id = ws_slot(m, slot);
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
  if (ws_has_small && (flags & 24u) == 16u) { return textureSampleLevel(ws_small, ws_round, at * size.x / 512.0, flags >> 5u, lod); }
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
// The sky behind a pixel, with its look in alpha.
fn ws_sky_behind(at: vec2f) -> vec4f {
  let edge = 0.5 / vec2f(textureDimensions(ws_sky_picture));
  let sky = textureSampleLevel(ws_sky_picture, ws_linear, clamp(at * ws_frame.screen.zw, edge, 1.0 - edge), 0.0);
  return vec4f(sky.rgb, ws_frame.blend.z);
}
// Evenly spread over neighbouring pixels, 0 to 1.
fn ws_grain(at: vec2f) -> f32 { return fract(52.9829189 * fract(dot(floor(at), vec2f(0.06711056, 0.00583715)))); }
// How much of this pixel `ws_beyond` has turned into haze or sky.
var<private> ws_gone: f32 = 0.0;
// Light that is added to what is behind it. There the sky is already, so this only gets less.
var<private> ws_adds: bool = false;
// Metres of full haze up to a height: whole in the lower half, and from there it thins to nothing at `top`, or whoever
// rises out of it would see all the land beyond come at once.
fn ws_haze_below(y: f32, top: f32) -> f32 {
  let up = clamp(y - top * 0.5, 0.0, top * 0.5);
  return min(y, top * 0.5) + up - up * up / top;
}
// How much of a thing still shows through a zone's haze. `depth` is of the fog that is the same everywhere, `low` of that in
// the valleys, and `least` always stays. A zone's own things and what stands past its border are both counted by this.
fn ws_left(depth: f32, low: f32, least: f32) -> f32 {
  return max(exp(-depth * depth - low), least);
}
// A zone may say that its haze also lies on what stands past its border: `zone.fog({ beyond })`. It is as thick there as the
// line of sight is long inside the zone's square; on the border that is none. Like the zone's own far things, such a pixel goes
// over into the haze's colour, and only what is all but gone into the sky behind.
fn ws_beyond(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  if (ws_frame.up.w == 0.0) { return color; }
  let look = -p.view;
  // The middle of the zone that this belongs to, in the camera's cell. What is the night zone's own has its haze already.
  let home = ws_frame.cam_pos.xz + look.xz * p.dist - p.pos.xz;
  if (ws_frame.up.w == 1.0 && all(abs(home - ws_frame.haze_at[0].xy) < vec2f(10.0))) { return color; }
  let way = select(look.xz, vec2f(1e-6), abs(look.xz) < vec2f(1e-6));
  let ahead = way > vec2f(0.0);
  var gone = 0.0;
  var hazy = vec3f(0.0);   // the light of the haze, after exposure
  var clear = 0.0;         // how much of the sky shows,
  var brightest = 0.0;     // and how bright that may be
  for (var i = 0u; i < u32(ws_frame.up.w); i++) {
    // Here and below: what is the same for the whole picture `FrameRow::hazes` has worked out.
    let here = ws_frame.haze_at[i];
    if (all(abs(home - here.xy) < vec2f(10.0))) { continue; }
    let haze = ws_frame.beyond[i];
    let sides = ws_frame.haze_sides[i];
    let out = select(sides.xy, sides.zw, ahead) / way;
    let to_there = min(min(out.x, out.y), p.dist);
    var from_there = 0.0;
    if (here.w == 0.0) {   // seen from outside
      let into = select(sides.zw, sides.xy, ahead) / way;
      from_there = max(max(into.x, into.y), 0.0);
    }
    if (to_there <= from_there) { continue; }
    var y0 = ws_frame.cam_pos.y;
    var below = here.z;
    if (from_there > 0.0) {
      y0 += look.y * from_there;
      below = ws_haze_below(y0, haze.w);
    }
    let y1 = ws_frame.cam_pos.y + look.y * to_there;
    var thick: f32;
    if (abs(y1 - y0) < 0.05) { thick = clamp(2.0 - 2.0 * y0 / haze.w, 0.0, 1.0); } else { thick = (ws_haze_below(y1, haze.w) - below) / (y1 - y0); }
    let depth = haze.y * max(0.0, (to_there - from_there) * thick - haze.z);
    let to_sun = ws_frame.haze_sun[i];
    let low = ws_low_fog(y0, y1, to_there - from_there, ws_frame.haze_low[i].x, ws_frame.haze_low[i].y);
    let left = ws_left(depth, low, to_sun.w);
    let part = haze.x * (1.0 - left);
    let sky = 1.0 - smoothstep(0.002, 0.015, left);
    // As `ws_fog_color`, which wants a whole ZoneRow, and after exposure.
    let fog = ws_frame.haze_light[i];
    let warm = ws_frame.haze_warm[i];
    let toward = dot(look, to_sun.xyz);
    var tint = fog.rgb;
    if (warm.w > 0.0 && toward > 0.0) { tint = mix(tint, warm.rgb, min(pow(toward, warm.w), 1.0)); }
    tint *= fog.w;
    gone += part;
    hazy += part * (1.0 - sky) * tint;
    if (sky > 0.0) {
      clear += part * sky;
      // The disc of a sun or moon is many times as bright as white: a hundredth of it would shine through whatever stands in front.
      brightest += part * sky * max(tint.r, max(tint.g, tint.b)) * max(2.0, 0.002 / max(left, 1e-6));
    }
  }
  if (gone <= 0.0) { return color; }
  ws_gone = min(gone, 1.0);
  if (ws_adds) { return color * (1.0 - ws_gone); }
  var shown = vec3f(0.0);
  if (clear > 0.0) {
    // By its place and not by `p.px`: people are also drawn into a picture of another size.
    let clip = ws_frame.view_proj * vec4f(look * p.dist, 1.0);
    let at = (vec2f(clip.x, -clip.y) / max(clip.w, 1e-6) * 0.5 + 0.5) * ws_frame.screen.xy;
    let sky = ws_sky_behind(at).rgb;
    // Bent and not cut off, or the edge of what is held back would stand round the moon as a disc.
    let over = clear * max(sky.r, max(sky.g, sky.b)) / max(brightest, 1e-6);
    shown = sky * clear / sqrt(sqrt(1.0 + min(over * over * over * over, 1e30)));
  }
  // Whoever calls this multiplies by the exposure of its own zone afterwards. Haze and sky have theirs already.
  return color * (1.0 - ws_gone) + (hazy + shown) / max(z.sun_col.w, 1e-6);
}
// The code of a solid pixel's look, for its alpha, after `ws_fog` or `ws_beyond`. What is all but gone has the sky's
// throughout. In between the last step mixes both looks, by the share that looks.wgsl reads out of a number below zero.
// The grain only spreads what a 31st leaves over.
fn ws_look_here(at: vec2f, z: ZoneRow) -> f32 {
  let own = z.sky_ground.w;
  let sky = ws_frame.blend.z;
  if (ws_gone <= 0.0 || own == sky) { return own; }
  if (ws_gone > 0.97) { return sky; }
  let share = u32(ws_gone * 31.0 + ws_grain(at));
  if (share == 0u) { return own; }
  // The binary digits of the look's number stand there in base 5: `Looks::code_of`.
  let code = u32(own);
  let number = code % 5u + code / 5u % 5u * 2u + code / 25u % 5u * 4u + code / 125u % 5u * 8u + code / 625u * 16u;
  return -2048.0 - 2.0 * f32(number * 32u + share);
}
// The zone's own haze, and that of zones beside it.
fn ws_own_fog(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  let depth = z.fog.w * max(0.0, p.air - z.sun_dir.w);
  let low = ws_low_fog(p.pos.y + p.view.y * p.air, p.pos.y, p.air, z.sky_zenith.w, z.sky_horizon.w);
  let tone = ws_haze_tone(p, z);
  return ws_beyond(mix(ws_fog_color(p.view, z) * tone.rgb, color, ws_left(depth * tone.w, low * tone.w, z.amb_up.w)), p, z);
}
// ---- the world's air, for a zone that asks for it, `z.air`: the numbers are `AIR` in rows.rs ----

// The world's sky in a direction, as heaven.wgsl paints it, but for its clouds and the disc of the sun. Below the horizon it is
// the horizon's: land that is far away goes over into what stands right above it.
// `level`: only for what lies low, whose way ends in the horizon's colour however one looks.
fn ws_sky_air(look: vec3f, level: bool) -> vec3f {
  let d = normalize(vec3f(look.x, select(max(look.y, 0.0), 0.0, level), look.z));
  let sun = ws_frame.heaven[3].xyz;
  let sd = max(dot(d, sun), 0.0);
  let az = dot(d.xz, sun.xz) / max(length(d.xz) * length(sun.xz), 1e-4) * 0.5 + 0.5;
  let down = 1.0 - d.y;
  let az4 = az * az * az * az;
  let sd4 = sd * sd * sd * sd;
  let sd16 = sd4 * sd4 * sd4 * sd4;
  let low = mix(ws_frame.heaven[1].rgb, ws_frame.heaven[2].rgb, az4 * az4 * az4 * az4 * down * down * down);
  var c = low + ws_frame.heaven[4].rgb * (sd16 * sd4 * 0.16);
  if (!level) { c = mix(low, ws_frame.heaven[0].rgb, 1.0 - down * down * sqrt(down)) + ws_frame.heaven[4].rgb * (sd16 * sd4 * 0.16); }
  let haze = ws_frame.heaven[7];
  let warm = ws_frame.heaven[8];
  var much = haze.w;
  if (!level) { much *= exp(-d.y * ws_frame.heaven[1].w); }
  return mix(c, mix(haze.rgb, warm.rgb, pow(sd, max(warm.w, 1.0))), much);
}
// A sine to within 6 %, from two parabolas: a fraction of its price.
fn ws_wave(x: f32) -> f32 { let t = fract(x * 0.15915494) * 2.0 - 1.0; return 4.0 * t * (abs(t) - 1.0); }
// How much a cloud takes of the sun at a place of the world, 0 to 1: patches that drift with the wind.
fn ws_cloud_shade(at: vec2f) -> f32 {
  let wind = ws_frame.cam_pos.w * 9.0 + ws_frame.air[2].w;
  let w = (at - vec2f(0.94, 0.34) * wind) * (3.1416 / max(ws_frame.air[1].z, 1.0));
  let n = ws_wave(w.x + 1.6 * ws_wave(w.y * 0.73 + 0.5)) + ws_wave(w.y * 1.17 + 1.3 * ws_wave(w.x * 0.61 + 2.1))
    + 0.45 * ws_wave((w.x + w.y) * 2.3 + 1.7 * ws_wave(w.x * 1.9));
  return smoothstep(-0.1, 0.6, n);
}
// How much of a wood a zone is, by how thick its own haze is: 0 in the open.
fn ws_wood(z: ZoneRow) -> f32 { return smoothstep(0.0035, 0.006, z.fog.w + z.sky_zenith.w); }
// How a zone's own haze looks with one air. In the open as it is: every zone keeps its colours. In a wood warm towards the sun and cool
// on the other side. w: how much of it there is; a wood has none on the first metres, so what is near stays dark against it.
fn ws_haze_tone(p: PixelIn, z: ZoneRow) -> vec4f {
  let how = ws_frame.air[4];
  if (!ws_has_air || ws_frame.air[0].x <= 0.0 || z.air.y <= 0.0) { return vec4f(1.0); }
  let wood = ws_wood(z);
  if (how.x <= 0.0 || wood <= 0.0) { return vec4f(1.0); }
  // Over the crowns it is as it was, only thinner: a bright one would be a white wall.
  let under = 1.0 - smoothstep(18.0, 45.0, p.pos.y + p.view.y * p.dist);
  let toward = max(-dot(p.view, z.sun_dir.xyz), 0.0);
  let tint = mix(mix(vec3f(1.0), vec3f(0.84, 0.97, 1.12), how.y), 1.0 + how.x * mix(0.25, 1.0, under) * vec3f(1.1, 0.75, 0.25), toward * toward);
  // Brighter with every metre: the end of a path is a gap full of light.
  let gap = mix(1.0, mix(1.1, ws_frame.air[5].w, under), smoothstep(15.0, 110.0, p.air));
  return mix(vec4f(1.0), vec4f(tint * gap, (1.0 - min(9.0 / max(p.air, 1.0), 1.0)) * mix(0.65, 1.0, under)), wood * z.air.y);
}
// Warm where the sun falls and cool where it doesn't, with a soft step between the two. Leaves glow yellow-green when the sun is
// behind them, and what stands against it has a rim.
fn ws_two_lights(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  let how = ws_frame.air[1];
  let to_sun = z.sun_dir.xyz;
  let faces = dot(p.nrm, to_sun);
  // What a wood gets it has for who is in it, not for who sees it over a meadow.
  let wood = ws_wood(z) * (1.0 - 0.8 * saturate((p.dist - p.air - 30.0) / 270.0));
  var cloud = 0.0;
  let shade = how.y * z.air.w * (1.0 - wood);
  if (shade > 0.0) {
    // Where on the land the shade of a cloud falls that hides the sun here.
    let there = vec2f(ws_frame.cam_cell.xy) * CELL + ws_frame.cam_pos.xz - p.view.xz * p.dist - to_sun.xz * (p.pos.y / max(to_sun.y, 0.2));
    cloud = shade * ws_cloud_shade(there);
  }
  let sunny = p.sun * saturate(faces * 1.8 + 0.27);
  let sun = vec3f(1.12, 1.03, 0.82) * mix(ws_frame.air[3].w, ws_frame.air[5].y, wood);
  // Far off less: a brown cliff in the shade stays brown.
  let lit = smoothstep(0.05, 0.75, sunny * (1.0 - 0.85 * cloud));
  let tone = mix(vec3f(1.0), mix(vec3f(0.87, 0.94, 1.04), sun, lit), how.x * 1.0 - 0.55 * saturate((p.dist - 80.0) / 270.0));
  let shone = color * max(tone, vec3f(0.0)) * (1.0 - 0.7 * cloud * sunny);
  let bright = mix(1.0, ws_frame.air[5].x, wood);
  let toward = max(-dot(p.view, to_sun), 0.0);
  // With the sun behind one there is no rim, and no leaf glows.
  if (toward <= 0.0) { return shone * bright; }
  let edge = 1.0 - abs(dot(p.nrm, p.view));
  let rim = how.w * toward * toward * toward * p.sun * (1.0 - cloud) * 2.5 * edge * edge * edge;
  // Leaves of a crown, and whatever is as green as one.
  let most = max(max(color.r, color.g), max(color.b, 1e-4));
  let green = saturate((color.g - max(color.r, color.b)) / most * 4.0 - 0.4);
  let leaf = select(0.6 * green, 1.0, ws_in_crown) * ws_frame.air[5].z * toward * toward * mix(0.3, 1.0, p.sun) * saturate(0.56 - 0.62 * faces);
  // All but by its own light and shade, or a branch would be one flat patch: the needles stay in it.
  let through = (color / most * 0.008 + color * 0.8) * vec3f(0.9, 1.15, 0.3) * z.sun_col.rgb * (leaf * (1.0 - cloud) * mix(0.5, 1.0, wood));
  return (shone * (1.0 + rim * vec3f(1.15, 1.0, 0.62)) + through) * bright;
}
// The low mist, and over it the air of the whole way: into the colour of the sky behind. The disc of a zone's border stops neither.
fn ws_one_air(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  let how = ws_frame.air[0];
  let mist = ws_frame.air[2];
  let way = p.dist - ws_frame.air[4].w;
  var far = 0.0;
  if (way > 0.0 && how.y > 0.0 && z.air.x > 0.0) { far = z.air.x * how.x * (1.0 - exp(-way / how.y)); }
  var low = 0.0;
  if (mist.x > 0.0 && z.air.z > 0.0) {
    let eye = p.pos.y + p.view.y * p.dist;
    low = 1.0 - exp(-ws_low_fog(max(eye - mist.y, 0.0), max(p.pos.y - mist.y, 0.0), max(p.dist - 10.0, 0.0), mist.x * z.air.z, mist.z));
  }
  let left = (1.0 - far) * (1.0 - low);
  // Less than a 500th is nothing that a screen shows.
  if (left > 0.998) { return color; }
  if (ws_adds) { return color * left; }
  let look = -p.view;
  var sky = ws_sky_air(look, far <= 0.0);
  // Near the horizon and under the sun it is warmer than the sky itself.
  let sun = ws_frame.heaven[3].xyz;
  let under = max(dot(look.xz, sun.xz) / max(length(look.xz) * length(sun.xz), 1e-4), 0.0);
  sky *= mix(vec3f(1.0), vec3f(1.3, 1.05, 0.78), how.z * under * under * under * (1.0 - min(abs(look.y) * 2.0, 1.0)));
  // It takes contrast, and leaves a part of the hue: orange rock goes pale and not pink.
  let bright = ws_bright(color);
  let hue = mix(vec3f(1.0), min(color / max(bright, 1e-4), vec3f(3.0)), ws_frame.air[3].z * smoothstep(0.0, 0.02, bright));
  ws_gone = 1.0 - (1.0 - ws_gone) * left;
  return color * left + sky * ((far * hue + low * (1.0 - far) * 1.2) / max(z.sun_col.w, 1e-6));
}
fn ws_fog(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  if (!ws_has_air || ws_frame.air[0].x <= 0.0 || all(z.air <= vec4f(0.0))) { return ws_own_fog(color, p, z); }
  var lit = color;
  if (ws_frame.air[3].w > 0.0 && z.air.y > 0.0) { lit = mix(color, ws_two_lights(color, p, z), z.air.y); }
  // Who looks at a zone from far outside sees it through the world's air more than through its own.
  let own = ws_frame.air[0].w * mix(1.0, ws_frame.air[4].z, z.air.x * smoothstep(30.0, 300.0, p.dist - p.air));
  return ws_one_air(mix(lit, ws_own_fog(lit, p, z), own), p, z);
}
// three.js light: diffuse is albedo / PI, highlights are GGX. `strength` arrives from `to`.
fn ws_light_from(to: vec3f, strength: vec3f, s: Surface, view: vec3f) -> vec3f {
  let ndl = dot(s.nrm, to);
  if (ndl <= 0.0) { return vec3f(0.0); }
  // Matt, says `format::far::rough`: no highlight at all. The formula below has one up to 1, and no root to take above.
  if (s.rough > 50.0) { return strength * ndl * s.color * (1.0 - s.metal) / PI; }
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
// Falls off as 1 / d2, or slower where its zone says so, and smoothly to nothing at the lamp's range, as in three.js.
fn ws_lamp(l: LampRow, s: Surface, p: PixelIn) -> vec3f {
  let away = l.pos - p.pos;
  let d2 = dot(away, away);
  let near = d2 / (l.range * l.range);
  if (near >= 1.0) { return vec3f(0.0); }
  let to = away / sqrt(max(d2, 1e-6));
  let edge = 1.0 - near * near;
  var strength = l.color * (edge * edge / max(d2, 0.01));
  if (l.slower > 0.0) { strength *= pow(max(d2, 0.01), l.slower); }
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
    let lamp = ws_lamp_row(ws_lamps_here, i);
    if (lamp == 0u) { break; }
    light += ws_lamp(ws_lamps[lamp - 1u], s, p);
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
// The underside of a plant of a field: it gets the light of its top. `BOTH_SIDES` in wgsl.rs says why, for what is cut out by
// its picture. The coarsest shapes of a plant have no holes any more, and a fern of one triangle was a black splinter.
var<private> ws_underside: bool = false;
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
  return Surface(mix(baked.rgb * ws_far_tone, ground.rgb, ground.a), alpha, normalize(select(p.nrm, vec3f(p.nrm.x, -p.nrm.y, p.nrm.z), ws_underside) - ws_far_bend), finish.x, glow, finish.y, 0.0);
}
// A standard material keeps these two in its row; everything else gets a plain matt finish.
fn ws_finish(ids: vec4u) -> vec2f {
  // Its shader may have said so: `format::far::rough`.
  let finish = (ids.z >> 8u) & 31u;
  if (finish != 0u) { return vec2f(select(f32(finish) / 16.0, 100.0, finish == 31u), 0.0); }
  if ((ids.z & 16u) == 0u) { return vec2f(0.9, 0.0); }
  return vec2f(ws_materials[ids.y].p[0].w, ws_materials[ids.y].p[1].w);
}
