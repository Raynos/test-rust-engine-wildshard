// The sky from its small picture, behind all that is there. A zone's sky can take more time than the whole land: on an
// iPhone 13 a picture of nothing but Sky Reach's sky took 250 ms.
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);   // depth 0 is infinitely far
}

@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { return ws_sky_behind(at.xy); }
