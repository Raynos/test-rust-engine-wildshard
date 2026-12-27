
// The floors of the zones near by, seen from above, a layer for each zone: format::floor. Only the low graphics have them.
@group(0) @binding(19) var ws_floors: texture_2d_array<f32>;
// How grounds look from close by, a small tile for each, and what begins again at a tile's edge: format::grain.
@group(0) @binding(20) var ws_grains: texture_2d_array<f32>;
@group(0) @binding(21) var ws_again: sampler;
// Metres of a tile, and where the grain is finer than a pixel of a phone.
const GRAIN_METRES = 3.2;
const GRAIN_ENDS = vec2f(25.0, 50.0);
// In metres. Further away the points are no further apart than pixels.
const FLOOR_ENDS = vec2f(160.0, 220.0);

// The colour and glow that the points have here, or the picture's where this is a floor: `v.baked` in `ws_baked`.
fn ws_floor(v: Varying, p: PixelIn, unlit: bool) -> vec4f {
  let layer = (v.ids.z >> 16u) & 255u;
  if (layer == 0u) { return v.baked; }
  // The row's numbers are for the zone's own shader, which doesn't run: `Floor::wear` has put these there.
  let place = ws_materials[v.ids.y].p[5];
  let more = ws_materials[v.ids.y].p[6];
  let part = ws_materials[v.ids.y].p[7];
  let at = p.pos.xz * place.xy + place.zw;
  if (p.dist >= FLOOR_ENDS.y || p.pos.y < more.x || any(at < part.xy) || any(at > part.zw)) { return v.baked; }
  let seen = textureSampleGrad(ws_floors, ws_linear, at, layer - 1u, p.ddx_pos.xz * place.xy, p.ddy_pos.xz * place.xy);
  let share = smoothstep(0.1, 0.24, seen.a) * smoothstep(0.4, 0.6, abs(p.nrm.y))
    * (1.0 - smoothstep(FLOOR_ENDS.x, FLOOR_ENDS.y, p.dist));
  let strong = saturate((seen.a - 0.25) / 0.75);
  var glow = select(more.y * strong * strong, more.z, unlit);
  if (ws_glows) { glow *= ws_bright(seen.rgb); }
  var color = seen.rgb;
  if (more.w >= 1.0 && p.dist < GRAIN_ENDS.y) {
    let by = 1.0 / GRAIN_METRES;
    let grain = textureSampleGrad(ws_grains, ws_again, p.pos.xz * by, u32(more.w) - 1u, p.ddx_pos.xz * by, p.ddy_pos.xz * by).r;
    color *= mix(1.0, grain * (255.0 / 128.0), 1.0 - smoothstep(GRAIN_ENDS.x, GRAIN_ENDS.y, p.dist));
  }
  return mix(v.baked, vec4f(color, glow), share);
}
