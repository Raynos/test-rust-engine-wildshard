// How points and triangles lie in a page: the only text that knows. All others ask here.
// Point `i` of a cluster. `end` is what it turns into, a number for `ws_raw` of the same cluster and nothing else.
struct Raw { grid: vec3u, look: u32, light: u32, uv: u32, end: u32 }
// What all points of a cluster share. Whoever reads more than one of them asks once: packed, it's eight words.
struct Tail { none: u32 }
fn ws_tail(c: Cluster) -> Tail { return Tail(0u); }
fn ws_lie(c: ptr<function, Cluster>, page: u32, w11: u32) {
  (*c).points_at = page + (ws_pages[page + 4u] >> 16u) / 4u + (w11 & 1023u) * 5u;
  (*c).triangles_at = page + (ws_pages[page + 5u] & 0xffffu) / 4u + ((w11 >> 10u) & 4095u);
}
// An end is a point of the page, before the cluster's first one or after it: the sum may go round, and comes out right.
fn ws_raw(c: Cluster, i: u32) -> Raw { return ws_raw_of(c, ws_tail(c), i); }
fn ws_raw_of(c: Cluster, t: Tail, i: u32) -> Raw {
  let at = c.points_at + i * 5u;
  let w0 = ws_pages[at];
  let w1 = ws_pages[at + 1u];
  return Raw(vec3u(w0 & 0x3ffffu, (w0 >> 18u) | ((w1 & 15u) << 14u), (w1 >> 4u) & 0x3ffffu),
             ws_pages[at + 2u], ws_pages[at + 3u], ws_pages[at + 4u], (w1 >> 22u) - c.first_point);
}
// The end alone.
fn ws_end(c: Cluster, i: u32) -> u32 { return ws_end_of(c, ws_tail(c), i); }
fn ws_end_of(c: Cluster, t: Tail, i: u32) -> u32 { return (ws_pages[c.points_at + i * 5u + 1u] >> 22u) - c.first_point; }
// The author's colour and extra value of a point, four halves each, from a near page: two in a word. `i` counts all points of the page.
fn ws_near_point(near: u32, i: u32) -> vec4u {
  let at = near + 16u + i * 4u;
  return vec4u(ws_pages[at], ws_pages[at + 1u], ws_pages[at + 2u], ws_pages[at + 3u]);
}
// The three corners of a triangle, a byte each: numbers of the cluster's points.
fn ws_tri(c: Cluster, t: u32) -> u32 { return ws_pages[c.triangles_at + t]; }
