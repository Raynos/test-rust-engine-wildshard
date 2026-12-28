// Is a cluster hidden? The same as `ws_hidden` for its points themselves. A ball round a flat piece of ground reaches far above it and past its ends, so
// most of what is hidden showed over the edge of what hides it. `inst` and `base` put them where entry.wgsl does, and
// a shader may move them `room` metres from there.
fn ws_points_hidden(c: Cluster, inst: InstanceRow, base: vec3f, weight: u32, room: f32) -> bool {
  if (ws_frame.soft.w <= 0.0) { return false; }   // off in this frame
  var lo = vec2f(1e9);
  var hi = vec2f(-1e9);
  var near = 1e9;
  let wide = room / vec2f(length(ws_frame.right.xyz), length(ws_frame.up.xyz));
  // While it slides, a point is somewhere between its two places, so both count.
  let ends = select(2u, 1u, weight == 65535u);
  let points = min(c.points, 64u);
  for (var i = 0u; i < points; i++) {
    let own = c.points_at + i * 5u;
    for (var k = 0u; k < ends; k++) {
      var at = own;
      if (k == 1u) { at = c.page_points + (ws_pages[own + 1u] >> 22u) * 5u; }
      let local = vec4f(c.origin + ws_grid(at) * c.step, 1.0);
      let rel = vec3f(dot(inst.r0, local), dot(inst.r1, local), dot(inst.r2, local)) + base;
      let clip = ws_frame.view_proj * vec4f(rel, 1.0);
      if (clip.w - room < 1.0) { return false; }
      let ends = ws_ends(clip.xy, wide, clip.w - room, clip.w + room);
      lo = min(lo, ends.xy);
      hi = max(hi, ends.zw);
      near = min(near, clip.w - room);
      // One point in the open is enough. Most clusters that show end here, at their first.
      if (i % 8u == 0u && !ws_covered(ends.xy, ends.zw, clip.w - room)) { return false; }
    }
  }
  return points > 0u && ws_covered(lo, hi, near);
}
