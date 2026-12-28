// Shafts of sun, for a zone whose original has them: what is far brighter than white is drawn out over the picture, away from
// where the sun stands. Three steps between the glow's way down and its way up: `bright` at an eighth of the size, `rays` at a
// quarter, and `lay`, which adds them to the glow's largest picture. Where no zone in view has any, none of them is drawn.
@group(0) @binding(0) var ws_from: texture_2d<f32>;
@group(0) @binding(1) var ws_linear: sampler;
// xy = the sun's place in the picture, 0 to 1 from its top left, and often outside; z = strength; w = width over height.
// Then the size of the picture in pixels, which may fill only the top left of its texture, and the near plane.
@group(0) @binding(2) var<uniform> ws_sun: array<vec4f, 2>;
@group(0) @binding(3) var ws_depth: texture_depth_multisampled_2d;

// The numbers below are the original's, for light before its exposure of 1.36. Ours has that in it already.
const EXPOSED = 1.36;
const STEPS = 32;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

// The size of the picture, halved a few times.
fn ws_part(halved: u32) -> vec2f { return max(floor(ws_sun[1].xy / f32(1u << halved)), vec2f(1.0)); }
// `uv` goes over the picture, and `size` of its texture's pixels are drawn.
fn ws_at(uv: vec2f, size: vec2f) -> vec3f {
  let at = clamp(uv * size, vec2f(0.5), size - 0.5) / vec2f(textureDimensions(ws_from));
  return textureSampleLevel(ws_from, ws_linear, at, 0.0).rgb;
}

// Every pixel counts: 16 looks, each the mean of four.
@fragment fn bright(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let size = ws_part(3u);
  var sum = vec3f(0.0);
  for (var i = 0; i < 16; i++) {
    let uv = (floor(at.xy) + (vec2f(vec2i(i & 3, i >> 2u)) + 0.5) * 0.25) / size;
    // One pixel that is no number, or without end, would become a bar across the whole picture.
    let c = clamp(ws_at(uv, ws_sun[1].xy), vec3f(0.0), vec3f(16384.0)) / EXPOSED;
    let most = max(c.r, max(c.g, c.b));
    sum += c * (smoothstep(0.75, 2.4, most) / (1.0 + most * 0.55));
  }
  return vec4f(sum / 16.0, 1.0);
}

@fragment fn rays(@builtin(position) at: vec4f) -> @location(0) vec4f {
  var uv = at.xy / ws_part(2u);
  var step = ws_sun[0].xy - uv;
  let away = length(step * vec2f(ws_sun[0].w, 1.0));
  step *= min(1.0, 0.85 / max(away, 1e-3)) / f32(STEPS);
  uv += step * 0.5;
  let size = ws_part(3u);
  var sum = vec3f(0.0);
  var all = 0.0;
  var share = 1.0;
  for (var i = 0; i < STEPS; i++) {
    // Open haze throws none.
    sum += max(ws_at(uv, size) - 0.7, vec3f(0.0)) * share;
    all += share;
    share *= 0.975;
    uv += step;
  }
  return vec4f(sum / all * (1.0 - smoothstep(0.05, 1.5, away)) * ws_sun[0].z, 1.0);
}

fn ws_laid(at: vec4f, share: f32) -> vec4f {
  let rays = ws_at(at.xy / ws_part(1u), ws_part(2u));
  // However bright it is, it never turns the picture white.
  return vec4f(rays / (1.0 + dot(rays, vec3f(0.34)) * 0.9) * share * EXPOSED, 0.0);
}
// Less lies on what is near: somebody in front of the sun stays dark.
@fragment fn lay(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let depth = textureLoad(ws_depth, min(vec2u(at.xy) * 2u, vec2u(ws_sun[1].xy) - 1u), 0);
  let metres = ws_sun[1].z / max(depth, 1e-6);
  return ws_laid(at, mix(0.12, 0.88, smoothstep(0.45, 14.0, metres)));
}
// Where the world's depth isn't kept.
@fragment fn lay_blind(@builtin(position) at: vec4f) -> @location(0) vec4f { return ws_laid(at, 0.7); }
