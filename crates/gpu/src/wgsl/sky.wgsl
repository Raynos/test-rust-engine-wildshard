struct SkyVarying { @builtin(position) clip: vec4f, @location(0) dir: vec3f }

@vertex fn vs(@builtin(vertex_index) i: u32) -> SkyVarying {
  let at = vec2f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0);
  let dir = ws_frame.forward.xyz + ws_frame.right.xyz * at.x + ws_frame.up.xyz * at.y;
  return SkyVarying(vec4f(at, 0.0, 1.0), dir);   // depth 0 is infinitely far
}

@fragment fn fs(v: SkyVarying) -> @location(0) vec4f {
  let d = normalize(v.dir);
  let z = ws_zones[ws_frame.cam_cell.z];
//@SKY
  return vec4f(light * z.sun_col.w, z.sky_ground.w);
}
