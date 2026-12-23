// Draws the hiders into a depth picture of half the size. The points stand exactly where
// entry.wgsl puts them.
@group(0) @binding(3) var<storage, read> ws_hiders: array<PlacedRow>;
@group(0) @binding(4) var<storage, read> ws_instances: array<InstanceRow>;

fn ws_grid(at: u32) -> vec3f {
  let w0 = ws_pages[at];
  let w1 = ws_pages[at + 1u];
  return vec3f(vec3u(w0 & 0x3ffffu, (w0 >> 18u) | ((w1 & 15u) << 14u), (w1 >> 4u) & 0x3ffffu));
}
@vertex fn vs(@builtin(vertex_index) n: u32, @builtin(instance_index) which: u32) -> @builtin(position) vec4f {
  let nowhere = vec4f(0.0, 0.0, 0.0, 1.0);
  if (which >= arrayLength(&ws_hiders)) { return nowhere; }
  let placed = ws_hiders[which];
  let c = ws_cluster(placed.cluster);
  if (n / 3u >= c.triangles) { return nowhere; }
  let at = c.points_at + ((ws_pages[c.triangles_at + n / 3u] >> ((n % 3u) * 8u)) & 63u) * 5u;
  var pos = ws_grid(at);
  let weight = placed.material >> 16u;
  if (weight != 65535u) {
    let to = ws_grid(c.page_points + (ws_pages[at + 1u] >> 22u) * 5u);
    pos += (to - pos) * (1.0 - f32(weight) / 65535.0);
  }
  let inst = ws_instances[placed.instance];
  let local = vec4f(c.origin + pos * c.step, 1.0);
  let cell = vec2f(ws_home(inst) - ws_frame.cam_cell.xy) * CELL;
  let rel = vec3f(dot(inst.r0, local), dot(inst.r1, local), dot(inst.r2, local))
          + (vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz);
  return ws_frame.view_proj * vec4f(rel, 1.0);
}
