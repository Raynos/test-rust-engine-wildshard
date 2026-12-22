// The last step: light becomes screen colours.
@group(0) @binding(0) var ws_light: texture_2d<f32>;
@group(0) @binding(1) var ws_glow: texture_2d<f32>;   // a single black pixel when bloom is off
@group(0) @binding(2) var ws_linear: sampler;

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

@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = at.xy / vec2f(textureDimensions(ws_light));
  let glow = textureSampleLevel(ws_glow, ws_linear, uv, 0.0).rgb;
  let c = aces(textureLoad(ws_light, vec2u(at.xy), 0).rgb + glow);
  let srgb = select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
  let dither = (fract(52.9829189 * fract(dot(at.xy, vec2f(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  return vec4f(srgb + dither, 1.0);
}
