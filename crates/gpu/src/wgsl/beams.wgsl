// Sunbeams through the air, for a zone that asks for them: `beams.rs`. The air between the eye and what stands there gives back a
// little of the sun wherever that reaches it, and the live shadow picture knows where. `march` finds at a quarter of the size what
// share of the way lies in the sun, and `lay` adds the light of it to the glow's largest picture, along the edges of things.
@group(0) @binding(0) var ws_depth: texture_depth_multisampled_2d;
@group(0) @binding(1) var<uniform> ws_air: Air;
@group(0) @binding(2) var ws_sun_picture: texture_depth_2d_array;
@group(0) @binding(3) var ws_sun_nearer: sampler_comparison;
@group(0) @binding(4) var ws_marched: texture_2d<f32>;

struct Air {
  right: vec4f,      // a pixel at the right edge lies so far to the side for each metre ahead; w: the size of the picture in pixels,
  up: vec4f,         // and its height
  ahead: vec4f,      // w: the near plane
  sun: array<vec4f, 4>,      // as in the frame's record: where the shadow picture lies
  strips: array<vec4f, 11>,
  light: vec4f,      // of a metre of sunny air, from any side; w: how much more of it straight towards the sun
  reach: vec4f,      // from where to where, in metres from the eye; the height of the eye; above this height there is less of it,
  high: vec4f,       // and none above that
}

const STEPS = 8;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

fn ws_size() -> vec2f { return vec2f(ws_air.right.w, ws_air.up.w); }
fn ws_part(halved: u32) -> vec2f { return max(floor(ws_size() / f32(1u << halved)), vec2f(1.0)); }
// The way of the look through a place of the picture, a metre ahead.
fn ws_way(uv: vec2f) -> vec3f {
  return ws_air.ahead.xyz + ws_air.right.xyz * (uv.x * 2.0 - 1.0) + ws_air.up.xyz * (1.0 - uv.y * 2.0);
}
// Metres from the eye to what stands there, or to where the air ends.
fn ws_far(uv: vec2f, long: f32) -> f32 {
  let size = ws_size();
  let depth = textureLoad(ws_depth, vec2u(min(uv * size, size - 1.0)), 0);
  return min(ws_air.ahead.w / max(depth, 1e-6) * long, ws_air.reach.y);
}

// `ws_sun` in entry.wgsl, for a place in the air: one look.
fn ws_lit(rel: vec3f) -> f32 {
  let at = vec4f(rel, 1.0);
  let to_sun = ws_air.sun[3];
  let across = dot(ws_air.sun[0], at);
  let which = clamp(floor(across / ws_air.sun[2].x), 0.0, 10.0);
  let strip = ws_air.strips[u32(which)];
  let to = vec2f((across - which * ws_air.sun[2].x) / to_sun.w + ws_air.sun[2].w,
                 ws_air.sun[2].y - (dot(ws_air.sun[1].xyz, at.xyz) + strip.x) / to_sun.w);
  let depth = dot(to_sun.xyz, at.xyz) * ws_air.sun[2].z + strip.y;
  let size = vec2f(textureDimensions(ws_sun_picture));
  return strip.w * textureSampleCompareLevel(ws_sun_picture, ws_sun_nearer, to / size, u32(strip.z), depth);
}

// x: the share of the way that lies in the sun; y: how long the way is.
@fragment fn march(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = at.xy / ws_part(2u);
  let way = ws_way(uv);
  let long = length(way);
  let far = ws_far(uv, long);
  let first = ws_air.reach.x;
  if (far <= first) { return vec4f(0.0, far, 0.0, 1.0); }
  let look = way / long;
  let step = (far - first) / f32(STEPS);
  // Nine pixels begin at nine places, always the same ones, and `lay` takes nine together: 72 steps, and nothing swims.
  let p = vec2u(at.xy) % 3u;
  let begins = (f32((p.x * 3u + p.y * 7u + p.x * p.y * 2u) % 9u) + 0.5) / 9.0;
  var sum = 0.0;
  for (var i = 0; i < STEPS; i++) {
    let rel = look * (first + (f32(i) + begins) * step);
    let there = 1.0 - smoothstep(ws_air.reach.w, ws_air.high.x, rel.y + ws_air.reach.z);
    if (there > 0.0) { sum += there * ws_lit(rel); }
  }
  return vec4f(sum / f32(STEPS), far, 0.0, 1.0);
}

@fragment fn lay(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = at.xy / ws_part(1u);
  let way = ws_way(uv);
  let long = length(way);
  let far = ws_far(uv, long);
  let metres = far - ws_air.reach.x;
  if (metres <= 0.0) { return vec4f(0.0); }
  let last = vec2i(ws_part(2u)) - 1;
  let middle = vec2i(uv * ws_part(2u));
  // Only from what stands about as far away, or a beam would run over the edge of a trunk.
  let near = 1.0 / (0.3 + far * 0.08);
  var sum = vec2f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let m = textureLoad(ws_marched, clamp(middle + vec2i(x, y), vec2i(0), last), 0).xy;
      sum += vec2f(m.x, 1.0) * max(1.0 - abs(m.y - far) * near, 0.002);
    }
  }
  let towards = pow(max(dot(way / long, ws_air.sun[3].xyz), 0.0), 5.0);
  return vec4f(ws_air.light.rgb * (sum.x / sum.y * metres * (1.0 + ws_air.light.w * towards)), 0.0);
}
