// A bone at one moment, in the four words that computers have of it: `tight` in crates/format/src/life/body.rs. Then the three rows
// that `unturned` makes there. Whatever isn't there is nothing, and stays that.
fn tight_bone(at: u32) -> Three {
  let p = tight_moments[at];
  let q = vec4f(vec4i(vec4u(p.x << 16u, p.x, p.y << 16u, p.y)) >> vec4u(16u)) / 8192.0;
  let s = vec3f(vec3i(vec3u(p.z << 11u, ((p.z >> 21u) | (p.w << 11u)) << 11u, p.w << 1u)) >> vec3u(11u)) / 4096.0;
  let v = q * q;
  return Three(
    vec4f(v.w + v.x - v.y - v.z, 2.0 * (q.x * q.y - q.w * q.z), 2.0 * (q.x * q.z + q.w * q.y), s.x),
    vec4f(2.0 * (q.x * q.y + q.w * q.z), v.w - v.x + v.y - v.z, 2.0 * (q.y * q.z - q.w * q.x), s.y),
    vec4f(2.0 * (q.x * q.z - q.w * q.y), 2.0 * (q.y * q.z + q.w * q.x), v.w - v.x - v.y + v.z, s.z));
}
