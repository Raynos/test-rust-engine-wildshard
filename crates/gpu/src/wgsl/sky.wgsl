const HOLE = vec4f(60000.0, 0.0, 60000.0, 0.0);   // the tone pass turns this into magenta

struct SkyVarying { @builtin(position) clip: vec4f, @location(0) dir: vec3f }

@vertex fn vs(@builtin(vertex_index) i: u32) -> SkyVarying {
  let at = vec2f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0);
  let dir = ws_frame.forward.xyz + ws_frame.right.xyz * at.x + ws_frame.up.xyz * at.y;
  return SkyVarying(vec4f(at, 0.0, 1.0), dir);   // depth 0 is infinitely far
}

@fragment fn fs(v: SkyVarying) -> @location(0) vec4f {
  let d = normalize(v.dir);
  // Before any branch, as WGSL demands.
  let across = dpdx(d);
  let down = dpdy(d);
  let z = ws_zones[ws_frame.cam_cell.z];
  ws_first_live = ws_own(z).x;
  // Looking for holes: no sky where the ground should have been.
  if (ws_frame.cam_cell.w != 0 && d.y < 0.0 && ws_frame.cam_pos.y > 0.0) {
    let hit = d.xz * (ws_frame.cam_pos.y / -d.y);
    if (all(hit > ws_frame.world.xy) && all(hit < ws_frame.world.zw)) { return HOLE; }
  }
//@SKY
  return vec4f(light * z.sun_col.w, z.sky_ground.w);
}
