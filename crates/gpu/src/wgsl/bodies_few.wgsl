// A bone at one moment, in the three words that phones have of it: `few` in crates/format/src/life/body.rs. `moment`: the
// first bone of that moment, and over it how many there are. Whatever isn't there is nothing.
fn few_bone(moment: u32, bone: u32) -> Three {
  if (bone >= moment >> 24u) { return Three(vec4f(0.0), vec4f(0.0), vec4f(0.0)); }
  let at = ((moment & 0xffffffu) + bone) * 3u;
  let a = few_moments[at];
  let b = few_moments[at + 1u];
  let c = few_moments[at + 2u];
  let v = (vec3f(vec3u(a >> 2u, a >> 14u, b) & vec3u(4095u)) - 2047.0) / 2894.8951;
  let w = sqrt(max(1.0 - dot(v, v), 0.0));
  var q = vec4f(v, w);
  switch (a & 3u) {
    case 0u: { q = vec4f(w, v); }
    case 1u: { q = vec4f(v.x, w, v.yz); }
    case 2u: { q = vec4f(v.xy, w, v.z); }
    default: {}
  }
  let size = f32((a >> 26u) | (((b >> 12u) & 15u) << 6u)) / 256.0;
  let s = vec3f(vec3i(vec3u(b, c << 16u, c)) >> vec3u(16u)) * crowd_kind.on.z;
  let t = q.xyz * 2.0;
  return Three(
    vec4f(vec3f(1.0 - q.y * t.y - q.z * t.z, q.x * t.y - q.w * t.z, q.x * t.z + q.w * t.y) * size, s.x),
    vec4f(vec3f(q.x * t.y + q.w * t.z, 1.0 - q.x * t.x - q.z * t.z, q.y * t.z - q.w * t.x) * size, s.y),
    vec4f(vec3f(q.x * t.z - q.w * t.y, q.y * t.z + q.w * t.x, 1.0 - q.x * t.x - q.y * t.y) * size, s.z));
}
