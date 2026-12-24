// What people are called, over their heads: one small upright picture for each, all in one draw. `names.rs` has the
// rows, and `world.wgsl` stands before this.
struct NameRow {
  at: vec4f,     // the middle of its lower edge, seen from the camera; w = how much of it shows
  look: vec4f,   // its row in the picture, how much of that row's width it takes, and its height in pixels
}
@group(1) @binding(0) var<uniform> names: array<NameRow, NAMES>;
// Red: the letters. Green: they and the dark edge round them.
@group(1) @binding(1) var name_picture: texture_2d<f32>;
@group(1) @binding(2) var name_smooth: sampler;

// White on the screen, and not so bright that it glows.
const NAME_LIGHT = vec3f(1.0, 0.98, 0.94);
// Enough for a name before a white wall in the sun.
const NAME_EDGE = 0.82;

struct NameOut {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) shows: f32,
}

@vertex fn vs_name(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> NameOut {
  let n = names[i];
  let to = vec2f(f32(corner & 1u), f32(corner >> 1u));   // right and up
  let high = n.look.z;
  let wide = high * f32(NAME_WIDE) / f32(NAME_HIGH) * n.look.y;
  var out: NameOut;
  out.at = ws_frame.view_proj * vec4f(n.at.xyz, 1.0);
  // It stays as large on the screen as it is told, whatever is behind it.
  let by = vec2f((to.x - 0.5) * wide, to.y * high) * 2.0 * ws_frame.screen.zw;
  out.at = vec4f(out.at.xy + by * out.at.w, out.at.zw);
  // The letters lie in the middle of their row.
  out.uv = vec2f(0.5 + (to.x - 0.5) * n.look.y, (n.look.x + 1.0 - to.y) / f32(NAMES));
  out.shows = n.at.w;
  return out;
}

@fragment fn fs_name(v: NameOut) -> @location(0) vec4f {
  let seen = textureSample(name_picture, name_smooth, v.uv).rg;
  return vec4f(NAME_LIGHT * seen.r, max(seen.r, seen.g * NAME_EDGE)) * v.shows;
}
