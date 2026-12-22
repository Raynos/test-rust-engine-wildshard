@group(0) @binding(5) var<storage, read> ws_zones: array<ZoneRow>;
@group(0) @binding(6) var<storage, read> ws_materials: array<MaterialRow>;
@group(0) @binding(7) var<storage, read> ws_live_values: array<f32>;
@group(0) @binding(8) var<storage, read> ws_tex_table: array<u32>;
@group(0) @binding(9) var ws_tiles: texture_2d_array<f32>;
@group(0) @binding(10) var ws_linear: sampler;
@group(0) @binding(11) var ws_tiles_srgb: texture_2d_array<f32>;   // the same tiles, read as sRGB

struct VertexIn {
  pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f,
  origin: vec3f, seed: f32, time: f32, eye: vec3f,
}
struct PixelIn {
  pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f,
  view: vec3f, dist: f32, sun: f32, sky: f32, time: f32, seed: f32,
  ddx_uv: vec2f, ddy_uv: vec2f, ddx_pos: vec3f, ddy_pos: vec3f, origin: vec3f, front: bool, px: vec2f,
}
struct Surface { color: vec3f, alpha: f32, nrm: vec3f, rough: f32, glow: vec3f, metal: f32, lit: f32 }

// ---- helpers a zone may call; the noise ones are in packages/shader/prelude ----

fn ws_live(index: u32) -> f32 {
  return ws_live_values[index];
}

// A texture is cut into 128 x 128 tiles: 120 useful texels and a gutter of 4, so filtering
// never needs a neighbour. The table holds, in words:
//   a texture, 4 words:  where its mips start; mips; flags (1 sRGB, 2 repeats); width | height << 16
//   a mip, 4 words:      where its tile entries start; tiles across; first texel x | y << 16;
//                        width | height << 16
//   a tile entry:        its slot in the pool, or NONE while it isn't loaded
// While a tile is missing, the next smaller mip stands in.
fn ws_tile(first_mip: u32, mips: u32, flags: u32, uv: vec2f, want: u32) -> vec4f {
  for (var mip = want; mip < min(mips, 16u); mip++) {
    let at = first_mip + mip * 4u;
    let dim = vec2f(vec2u(ws_tex_table[at + 3u] & 0xffffu, ws_tex_table[at + 3u] >> 16u));
    let corner = vec2f(vec2u(ws_tex_table[at + 2u] & 0xffffu, ws_tex_table[at + 2u] >> 16u));
    let texel = uv * dim;
    let tile = min(vec2u(texel) / 120u, vec2u(max(dim, vec2f(1.0)) - 1.0) / 120u);
    let slot = ws_tex_table[ws_tex_table[at] + tile.y * ws_tex_table[at + 1u] + tile.x];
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
  let first_mip = ws_tex_table[id * 4u];
  let mips = ws_tex_table[id * 4u + 1u];
  let flags = ws_tex_table[id * 4u + 2u];
  let packed = ws_tex_table[id * 4u + 3u];
  let size = vec2f(vec2u(packed & 0xffffu, packed >> 16u));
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
fn ws_fog(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  let depth = z.fog.w * max(0.0, p.dist - z.sun_dir.w);
  let low = ws_low_fog(p.pos.y + p.view.y * p.dist, p.pos.y, p.dist, z.sky_zenith.w, z.sky_horizon.w);
  return mix(z.fog.rgb, color, exp(-depth * depth - low));
}
// three.js light: diffuse is albedo / PI, highlights are GGX.
fn ws_shade(s: Surface, p: PixelIn, z: ZoneRow) -> vec3f {
  if (s.lit >= 0.5) { return s.color + s.glow; }
  let ndl = max(dot(s.nrm, z.sun_dir.xyz), 0.0);
  let sun = z.sun_col.rgb * (ndl * p.sun);
  let ambient = mix(z.amb_down.rgb, z.amb_up.rgb, s.nrm.y * 0.5 + 0.5) * p.sky;
  var light = s.color * (1.0 - s.metal) * (sun + ambient) / PI;
  if (ndl > 0.0) {
    let h = normalize(z.sun_dir.xyz + p.view);
    let ndv = max(dot(s.nrm, p.view), 1e-3);
    let ndh = max(dot(s.nrm, h), 0.0);
    let rough = max(s.rough, 0.05);
    let a2 = rough * rough * rough * rough;
    let d = ndh * ndh * (a2 - 1.0) + 1.0;
    let vis = 0.5 / max(ndl * sqrt(a2 + (1.0 - a2) * ndv * ndv) + ndv * sqrt(a2 + (1.0 - a2) * ndl * ndl), 1e-5);
    let f0 = mix(vec3f(0.04), s.color, s.metal);
    let fresnel = f0 + (1.0 - f0) * pow(1.0 - max(dot(p.view, h), 0.0), 5.0);
    light += sun * fresnel * (vis * a2 / (PI * d * d));
  }
  return light + s.glow;
}
// The baked look: what the build painted onto the points. `baked.a` is glow.
fn ws_baked(baked: vec4f, alpha: f32, unlit: bool, p: PixelIn) -> Surface {
  let glow = baked.rgb * baked.a;
  if (unlit) { return Surface(glow, alpha, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }
  return Surface(baked.rgb, alpha, p.nrm, 0.9, glow, 0.0, 0.0);
}
