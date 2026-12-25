// One pixel, drawn only if nothing solid stands before the sky there. The card is asked for each of them whether it was: `open.rs`.
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> @builtin(position) vec4f {
  // Evenly spread, however many there are.
  let spot = floor(fract(f32(n) * vec2f(0.75487766, 0.56984029) + 0.5) * ws_frame.screen.xy);
  let at = spot + vec2f(f32(i & 1u) * 2.0, f32(i >> 1u) * 2.0);
  return vec4f(at.x * ws_frame.screen.z * 2.0 - 1.0, 1.0 - at.y * ws_frame.screen.w * 2.0, 0.0, 1.0);
}
@fragment fn fs() -> @location(0) vec4f { return vec4f(0.0); }
