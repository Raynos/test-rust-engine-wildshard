// The glow round bright things: halve the picture a few times, then add the sizes back up.
@group(0) @binding(0) var ws_from: texture_2d<f32>;
@group(0) @binding(1) var ws_linear: sampler;
@group(0) @binding(2) var<uniform> ws_looks: array<vec4f, 37>;   // looks.wgsl

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

fn ws_at(uv: vec2f) -> vec4f { return textureSampleLevel(ws_from, ws_linear, uv, 0.0); }

// What is brighter than white in one pixel, times the strength its space asked for: alpha says
// which look that is.
fn ws_over(at: vec2i, size: vec2i) -> vec3f {
  let c = textureLoad(ws_from, clamp(at, vec2i(0), size - 1), 0);
  let most = max(c.r, max(c.g, c.b));
  if (most <= 1.0) { return vec3f(0.0); }
  var number = ws_look_of(c.a);
  if (number == LOOKS) { number = ws_nearest_look(c.a); }
  return c.rgb * ((most - 1.0) / most * ws_looks[number].y);
}
// Four pixels from `at` on. Each is judged alone: their mean would be white or not by how a thin
// lamp happens to fall between them, and its glow would come and go.
fn ws_bright(at: vec2i, size: vec2i) -> vec4f {
  // Nothing beyond the edge can glow, so what comes near it fades first, or the glow of a lamp
  // would go in a single frame.
  let uv = (vec2f(at) + 1.0) / vec2f(size);
  let inside = smoothstep(vec2f(0.0), vec2f(0.05), min(uv, 1.0 - uv));
  let sum = ws_over(at, size) + ws_over(at + vec2i(1, 0), size)
    + ws_over(at + vec2i(0, 1), size) + ws_over(at + 1, size);
  let over = sum * 0.25 * inside.x * inside.y;
  // Very bright pixels count for less, or a single one would flicker as the camera moves.
  return vec4f(over, 1.0) / (1.0 + max(over.r, max(over.g, over.b)));
}
@fragment fn first(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let size = vec2i(ws_looks[PICTURE].xy);
  let p = vec2i(at.xy) * 2;
  let sum = ws_bright(p + vec2i(-1, -1), size) + ws_bright(p + vec2i(1, -1), size)
    + ws_bright(p + vec2i(-1, 1), size) + ws_bright(p + vec2i(1, 1), size);
  return vec4f(sum.rgb / max(sum.a, 1e-4), 1.0);
}
// The wide glow of a zone whose original has one, like a lamp in mist: only from pixels of that zone, and only while the
// camera is in it. Where it starts is three.js' UnrealBloomPass at a threshold of 0.55. Its picture has as many rows on every
// screen, so the glow is as wide a part of the picture on a phone as on a big screen: it begins about where the other ends on
// 1440 rows. Each pixel looks at 16 x 16 places of its part of the light.
struct Wide { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn vs_wide(@builtin(vertex_index) i: u32) -> Wide {
  let at = vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
  return Wide(at, vec2f(at.x * 0.5 + 0.5, 0.5 - at.y * 0.5));
}
@fragment fn wide(v: Wide) -> @location(0) vec4f {
  let size = vec2i(ws_looks[PICTURE].xy);
  let cell = fwidth(v.uv) * vec2f(size);
  let corner = v.uv * vec2f(size) - cell * 0.5;
  var sum = vec3f(0.0);
  for (var i = 0; i < 256; i++) {
    let to = min(vec2i(corner + (vec2f(vec2i(i & 15, i >> 4u)) + 0.5) / 16.0 * cell), size - 1);
    let c = textureLoad(ws_from, to, 0);
    let bright = smoothstep(0.55, 0.56, dot(c.rgb, vec3f(0.299, 0.587, 0.114)));
    if (bright == 0.0) { continue; }
    var number = ws_look_of(c.a);
    if (number == LOOKS) { number = ws_nearest_look(c.a); }
    if (ws_looks[number].w <= 0.0) { continue; }
    let uv = (vec2f(to) + 0.5) / vec2f(size);
    let inside = smoothstep(vec2f(0.0), vec2f(0.05), min(uv, 1.0 - uv));
    sum += min(c.rgb, vec3f(8.0)) * bright * inside.x * inside.y;
  }
  return vec4f(sum / 256.0 * ws_looks[LOOKS + 1u].z, 1.0);
}
@fragment fn down(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let texel = 1.0 / vec2f(textureDimensions(ws_from));
  let uv = at.xy * 2.0 * texel;
  let sum = ws_at(uv) * 4.0 + ws_at(uv - texel) + ws_at(uv + texel)
    + ws_at(uv + vec2f(texel.x, -texel.y)) + ws_at(uv + vec2f(-texel.x, texel.y));
  return vec4f(sum.rgb / 8.0, 1.0);
}
@fragment fn up(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let texel = 1.0 / vec2f(textureDimensions(ws_from));
  let uv = at.xy * 0.5 * texel;
  let h = texel * 0.5;
  let sum = ws_at(uv + vec2f(-2.0 * h.x, 0.0)) + ws_at(uv + vec2f(2.0 * h.x, 0.0))
    + ws_at(uv + vec2f(0.0, -2.0 * h.y)) + ws_at(uv + vec2f(0.0, 2.0 * h.y))
    + (ws_at(uv + vec2f(-h.x, h.y)) + ws_at(uv + h) + ws_at(uv + vec2f(h.x, -h.y)) + ws_at(uv - h)) * 2.0;
  return vec4f(sum.rgb / 12.0, 1.0);
}
// From the wide glow's own sizes into the smallest of the others, whose rows are not twice as many.
@fragment fn join(v: Wide) -> @location(0) vec4f {
  let h = 0.5 / vec2f(textureDimensions(ws_from));
  let sum = ws_at(v.uv + vec2f(-2.0 * h.x, 0.0)) + ws_at(v.uv + vec2f(2.0 * h.x, 0.0))
    + ws_at(v.uv + vec2f(0.0, -2.0 * h.y)) + ws_at(v.uv + vec2f(0.0, 2.0 * h.y))
    + (ws_at(v.uv + vec2f(-h.x, h.y)) + ws_at(v.uv + h) + ws_at(v.uv + vec2f(h.x, -h.y)) + ws_at(v.uv - h)) * 2.0;
  return vec4f(sum.rgb / 12.0, 1.0);
}
