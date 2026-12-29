// How points and triangles lie in a packed page: `format::tight` says it and has the same reader in Rust. Takes the place of points.wgsl.
// Here `points_at` is the cluster's tail and `triangles_at` the first word of its bits, and an end is a number in the cluster's own list.
struct Raw { grid: vec3u, look: u32, light: u32, uv: u32, end: u32 }
fn ws_lie(c: ptr<function, Cluster>, page: u32, w11: u32) {
  (*c).points_at = page + (ws_pages[page + 4u] >> 16u) / 4u + (w11 >> 22u) * 8u;
  (*c).triangles_at = page + ((w11 >> 10u) & 4095u);
}
// `n` bits, 0 to 32, from bit `bit` after the word `at` on. In two shifts, since one by 32 would be one by 0.
fn ws_take(at: u32, bit: u32, n: u32) -> u32 {
  let i = at + (bit >> 5u);
  let s = bit & 31u;
  return extractBits((ws_pages[i] >> s) | ((ws_pages[i + 1u] << 1u) << (31u - s)), 0u, n);
}
// Four numbers of up to 8 bits, added to the lowest ones. No byte runs over into the next.
fn ws_four(at: u32, bit: u32, wide: vec4u, low: u32) -> u32 {
  let after = vec3u(wide.x, wide.x + wide.y, wide.x + wide.y + wide.z);
  let v = ws_take(at, bit, after.z + wide.w);
  return low + (extractBits(v, 0u, wide.x) | (extractBits(v, after.x, wide.y) << 8u) | (extractBits(v, after.y, wide.z) << 16u)
                | (extractBits(v, after.z, wide.w) << 24u));
}
fn ws_raw(c: Cluster, i: u32) -> Raw {
  let t = c.points_at;
  let at = c.triangles_at;
  let geo = (vec4u(ws_pages[t]) >> vec4u(0u, 5u, 10u, 25u)) & vec4u(31u, 31u, 31u, 7u);   // x, y, z, end
  let map = (vec2u(ws_pages[t]) >> vec2u(15u, 20u)) & vec2u(31u);
  let look = (vec4u(ws_pages[t + 1u]) >> vec4u(0u, 4u, 8u, 12u)) & vec4u(15u);
  let light = (vec4u(ws_pages[t + 1u]) >> vec4u(16u, 20u, 24u, 28u)) & vec4u(15u);
  let l0 = ws_pages[t + 2u];
  let l1 = ws_pages[t + 3u];
  let lies = ws_pages[t + 7u];
  let b0 = ((lies >> 8u) & 4095u) + i * (lies & 255u);
  let b1 = b0 + geo.x;
  let b2 = b1 + geo.y;
  let b3 = b2 + geo.z;
  let b4 = b3 + geo.w;
  let b5 = b4 + map.x;
  let b6 = b5 + map.y;
  let b7 = b6 + look.x + look.y + look.z + look.w;
  let low = vec3u(l0 & 0x3ffffu, (l0 >> 18u) | ((l1 & 15u) << 14u), (l1 >> 4u) & 0x3ffffu);
  return Raw(low + vec3u(ws_take(at, b0, geo.x), ws_take(at, b1, geo.y), ws_take(at, b2, geo.z)),
             ws_four(at, b6, look, ws_pages[t + 5u]), ws_four(at, b7, light, ws_pages[t + 6u]) ^ 0x8080u,
             ws_pages[t + 4u] + (ws_take(at, b4, map.x) | (ws_take(at, b5, map.y) << 16u)),
             select(ws_take(at, b3, geo.w), i, geo.w == 0u || i >= c.points));
}
fn ws_end(c: Cluster, i: u32) -> u32 {
  let wide = ws_pages[c.points_at];
  let lies = ws_pages[c.points_at + 7u];
  let n = (wide >> 25u) & 7u;
  if (n == 0u || i >= c.points) { return i; }
  return ws_take(c.triangles_at, ((lies >> 8u) & 4095u) + i * (lies & 255u) + (wide & 31u) + ((wide >> 5u) & 31u) + ((wide >> 10u) & 31u), n);
}
fn ws_tri(c: Cluster, t: u32) -> u32 {
  let n = (ws_pages[c.points_at] >> 28u) & 7u;
  let v = ws_take(c.triangles_at, t * 3u * n, 3u * n);
  return extractBits(v, 0u, n) | (extractBits(v, n, n) << 8u) | (extractBits(v, 2u * n, n) << 16u);
}
fn ws_two(at: u32, bit: u32, x: u32, y: u32) -> u32 {
  let v = ws_take(at, bit, x + y);
  return extractBits(v, 0u, x) | (extractBits(v, x, y) << 16u);
}
fn ws_near_point(near: u32, i: u32) -> vec4u {
  let block = near + 16u + (i >> 5u) * 6u;
  let own = ws_pages[block + 4u];
  let a = (vec4u(own) >> vec4u(0u, 5u, 10u, 15u)) & vec4u(31u);
  let b = (vec4u(ws_pages[block + 5u]) >> vec4u(0u, 5u, 10u, 15u)) & vec4u(31u);
  let two = vec4u(a.x + a.y, a.z + a.w, b.x + b.y, b.z + b.w);
  let at = near + (own >> 20u);
  let b0 = (i & 31u) * (two.x + two.y + two.z + two.w);
  let b1 = b0 + two.x;
  let b2 = b1 + two.y;
  let b3 = b2 + two.z;
  return vec4u(ws_pages[block], ws_pages[block + 1u], ws_pages[block + 2u], ws_pages[block + 3u])
       + vec4u(ws_two(at, b0, a.x, a.y), ws_two(at, b1, a.z, a.w), ws_two(at, b2, b.x, b.y), ws_two(at, b3, b.z, b.w));
}
