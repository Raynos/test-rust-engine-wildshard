const HOLE = vec4f(60000.0, 0.0, 60000.0, 0.0);   // the tone pass turns this into magenta

// Drawn once for each sky the camera sees; the pipeline's blend mixes them by their shares.
struct SkyVarying {
  @builtin(position) clip: vec4f,
  @location(0) dir: vec3f,
  @location(1) @interpolate(flat) which: u32,
}

@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) which: u32) -> SkyVarying {
  let at = vec2f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0);
  let dir = ws_frame.forward.xyz + ws_frame.right.xyz * at.x + ws_frame.up.xyz * at.y;
  return SkyVarying(vec4f(at, 0.0, 1.0), dir, which);   // depth 0 is infinitely far
}

@fragment fn fs(v: SkyVarying) -> @location(0) vec4f {
  var d = normalize(v.dir);
  // Before any branch, as WGSL demands.
  var across = dpdx(d);
  var down = dpdy(d);
  // In the small picture (sky_small.wgsl) they are those of a pixel of the finished one, so both see the same clouds.
  let wide = length(dpdx(v.dir));
  let finer = select(1.0, 2.0 * length(ws_frame.right.xyz) * ws_frame.screen.z / max(wide, 1e-9), ws_frame.mist_from.w != 0);
  across *= finer;
  down *= finer;
  let own = ws_frame.skies[v.which & 3u];
  let z = ws_zones[u32(own.x)];
  ws_first_live = ws_own(z).x;
  // Looking for holes: no sky where the ground should have been.
  if ((ws_frame.cam_cell.w & 1) != 0 && d.y < 0.0 && ws_frame.cam_pos.y > 0.0) {
    let hit = d.xz * (ws_frame.cam_pos.y / -d.y);
    if (all(hit > ws_frame.world.xy) && all(hit < ws_frame.world.zw)) { return HOLE; }
  }
  let looks = d;
  let sea = ws_sea_share(looks);
  if (sea > 0.0) { d = ws_sea_level(looks, sea); }
  // A sky is dear, and most of the sea shows nothing of it.
  var light = z.sky_horizon.rgb;
  if (!ws_sea_hides(looks, sea)) {
//@SKY
  }
  if (ws_frame.cam_cell.z != 0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  return vec4f(ws_sea(light, looks, sea, z) * z.sun_col.w, ws_frame.blend.z);
}
