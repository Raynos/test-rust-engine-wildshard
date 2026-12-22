// The last step: light becomes screen colours.
@group(0) @binding(0) var ws_light: texture_2d<f32>;
@group(0) @binding(1) var ws_glow: texture_2d<f32>;   // a single black pixel when bloom is off
@group(0) @binding(2) var ws_linear: sampler;
// For test tools: x 1 = paint the frame's number, 2 = show holes, 4 = as it is; y = the number;
// z = the size of a block in pixels. w is where the text panel starts, in pixels from the
// top left, or 0 for no panel.
@group(0) @binding(3) var<uniform> ws_test: vec4u;
@group(0) @binding(4) var ws_panel: texture_2d<f32>;   // finished colours x opacity

// The spaces' own tables of final colours, one behind the other.
@group(0) @binding(5) var ws_grades: texture_3d<f32>;
@group(0) @binding(6) var<uniform> ws_looks: array<vec4f, 36>;   // looks.wgsl

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

// ACES as three.js has it (Stephen Hill's fit), so rooms can be compared with their zone.
fn aces(c: vec3f) -> vec3f {
  let a = mat3x3f(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  let b = mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  let v = a * (c / 0.6);
  return clamp(b * ((v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)), vec3f(0.0), vec3f(1.0));
}

// Entry i of a table stands for light exp2(i / 31 * 16 - 10) - exp2(-10).
fn ws_grade(light: vec3f, place: u32) -> vec3f {
  let at = clamp((log2(max(light, vec3f(0.0)) + exp2(-10.0)) + 10.0) * (31.0 / 16.0), vec3f(0.0), vec3f(31.0));
  let to = at + vec3f(0.5, 0.5, 0.5 + f32(place - 1u) * 32.0);
  return textureSampleLevel(ws_grades, ws_linear, to / vec3f(textureDimensions(ws_grades)), 0.0).rgb;
}

fn ws_final(light: vec3f, place: u32) -> vec3f {
  if (place != 0u) { return ws_grade(light, place); }
  let c = aces(light);
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

// The look of a pixel. On an edge between two spaces, that of a pixel beside it.
fn ws_look(at: vec2i, here: f32) -> u32 {
  var look = ws_look_of(here);
  if (look < LOOKS) { return look; }
  let last = vec2i(textureDimensions(ws_light)) - 1;
  const beside = array(vec2i(-1, 0), vec2i(1, 0), vec2i(0, -1), vec2i(0, 1));
  for (var i = 0u; i < 4u; i++) {
    look = ws_look_of(textureLoad(ws_light, clamp(at + beside[i], vec2i(0), last), 0).a);
    if (look < LOOKS) { return look; }
  }
  return ws_nearest_look(here);
}

@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  if ((ws_test.x & 1u) != 0u) {
    let block = vec2u(at.xy) / max(ws_test.z, 1u);
    if (block.y == 0u && block.x < 16u) { return vec4f(vec3f(f32((ws_test.y >> block.x) & 1u)), 1.0); }
  }
  let seen = textureLoad(ws_light, vec2u(at.xy), 0);
  let light = seen.rgb;
  if ((ws_test.x & 2u) != 0u && light.r > 50000.0 && light.b > 50000.0 && light.g < 10000.0) {
    return vec4f(1.0, 0.0, 1.0, 1.0);
  }
  if ((ws_test.x & 4u) != 0u) { return vec4f(light, 1.0); }
  let uv = at.xy / vec2f(textureDimensions(ws_light));
  let glow = textureSampleLevel(ws_glow, ws_linear, uv, 0.0).rgb;
  let look = ws_look(vec2i(at.xy), seen.a);
  var srgb = vec3f(0.0);
  if (look == SKY_LOOK) {
    for (var i = LOOKS; i < LOOKS + 4u; i++) {
      let one = ws_looks[i];
      if (one.y > 0.0) { srgb += ws_final(light + glow, u32(one.x)) * one.y; }
    }
  } else {
    srgb = ws_final(light + glow, u32(ws_looks[look].x));
  }
  let dither = (fract(52.9829189 * fract(dot(at.xy, vec2f(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  let spot = vec2u(at.xy) - vec2u(ws_test.w);   // wraps to something huge above and left of it
  if (ws_test.w != 0u && all(spot < textureDimensions(ws_panel))) {
    let text = textureLoad(ws_panel, spot, 0);
    return vec4f(text.rgb + srgb * (1.0 - text.a), 1.0);
  }
  return vec4f(srgb + dither, 1.0);
}
