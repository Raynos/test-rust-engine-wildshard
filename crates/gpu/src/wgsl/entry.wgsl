struct Varying {
  @builtin(position) clip: vec4f,
  @location(0) pos: vec3f,           // zone metres
  @location(1) to_eye: vec3f,
  @location(2) nrm: vec3f,
  @location(3) uv: vec2f,
  @location(4) col: vec4f,           // the author's point colour x tint
  @location(5) extra: vec4f,
  @location(6) baked: vec4f,         // the baked colour x tint, and glow
  @location(7) light: vec2f,         // baked sun, baked sky
  @location(8) @interpolate(flat) ids: vec4u,   // space, material, bits | cluster flags << 24, instance
}

fn ws_oct(e: vec2f) -> vec3f {
  let n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0);
  return normalize(vec3f(n.xy - select(vec2f(-t), vec2f(t), n.xy >= vec2f(0.0)), n.z));
}

@vertex fn vs(@builtin(vertex_index) index: u32) -> Varying {
  let placed = ws_placed[index >> 6u];
  let c = ws_cluster(placed.cluster);
  let inst = ws_instances[placed.instance];
  let z = ws_zones[inst.space];
  let m = ws_materials[placed.material];
  let at = c.points_at + (index & 63u) * 5u;
  let w0 = ws_pages[at];
  let w1 = ws_pages[at + 1u];
  let w2 = ws_pages[at + 2u];
  let w3 = ws_pages[at + 3u];

  var v: VertexIn;
  let steps = vec3u(w0 & 0x3ffffu, (w0 >> 18u) | ((w1 & 15u) << 14u), (w1 >> 4u) & 0x3ffffu);
  let local = vec4f(c.origin + vec3f(steps) * c.step, 1.0);
  v.pos = vec3f(dot(inst.r0, local), dot(inst.r1, local), dot(inst.r2, local));
  let n = ws_oct(unpack4x8snorm(w3).xy);
  v.nrm = normalize(vec3f(dot(cross(inst.r1.xyz, inst.r2.xyz), n),
                          dot(cross(inst.r2.xyz, inst.r0.xyz), n),
                          dot(cross(inst.r0.xyz, inst.r1.xyz), n)));
  let w4 = ws_pages[at + 4u];
  v.uv = c.uv_offset + vec2f(vec2u(w4 & 0xffffu, w4 >> 16u)) * c.uv_step;
  let stored = unpack4x8unorm(w2);           // square roots
  let baked = vec4f(stored.rgb * stored.rgb * inst.tint.rgb, stored.a * stored.a * 16.0);
  v.col = vec4f(baked.rgb, inst.tint.a);
  let near = ws_near_page[placed.cluster / PAGE_WORDS];
  if (near != NONE) {
    let e = near * PAGE_WORDS + 16u + (c.first_point + (index & 63u)) * 4u;
    v.col = vec4f(unpack2x16float(ws_pages[e]), unpack2x16float(ws_pages[e + 1u])) * inst.tint;
    v.extra = vec4f(unpack2x16float(ws_pages[e + 2u]), unpack2x16float(ws_pages[e + 3u]));
  }
  v.origin = vec3f(inst.r0.w, inst.r1.w, inst.r2.w);
  v.seed = inst.seed;
  v.time = ws_frame.cam_pos.w;
  let cell = vec2f(inst.cell - ws_frame.cam_cell.xy) * CELL;
  let base = vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz;
  v.eye = -base;

  if ((placed.bits & 8u) != 0u) {
    var offset = vec3f(0.0);
    switch (placed.bits & 7u) {
//@MOVES
      default: {}
    }
    let keep = 1.0 - smoothstep(ws_frame.blend.x, ws_frame.blend.y, length(v.pos + base));
    let far = length(offset);
    v.pos += offset * keep * min(1.0, 2.0 / max(far, 1e-4));   // never more than 2 m
  }
  let rel = v.pos + base;

  var o: Varying;
  o.clip = ws_frame.view_proj * vec4f(rel, 1.0);
  if ((index >> 6u) < WARM_CLUSTERS) {   // a hidden first draw covers its whole target
    o.clip = vec4f(f32(index & 1u) * 4.0 - 1.0, f32((index >> 1u) & 1u) * 4.0 - 1.0, 0.5, 1.0);
  }
  o.pos = v.pos;
  o.to_eye = -rel;
  o.nrm = v.nrm;
  o.uv = v.uv;
  o.col = v.col;
  o.extra = v.extra;
  o.baked = baked;
  o.light = unpack4x8unorm(w3).zw;
  o.ids = vec4u(inst.space, placed.material, placed.bits | (c.flags << 24u), placed.instance);
  return o;
}

// `dx` and `dy` are how far the surface moves across a pixel. They come from `to_eye`, which is
// small near the camera, so they stay exact where zone metres would have run out of digits.
fn ws_pixel(v: Varying, front: bool, ddx: vec2f, ddy: vec2f, dx: vec3f, dy: vec3f) -> PixelIn {
  let dist = length(v.to_eye);
  let view = v.to_eye / max(dist, 1e-4);
  var nrm = normalize(v.nrm) * select(-1.0, 1.0, front);
  if (((v.ids.z >> 24u) & FLAT) != 0u) {
    let n = normalize(cross(dx, dy));
    nrm = n * select(-1.0, 1.0, dot(n, view) >= 0.0);
  }
  // Only read for shaders that use them; the compiler drops them from the rest.
  let r0 = ws_instances[v.ids.w].r0.w;
  let r1 = ws_instances[v.ids.w].r1.w;
  let r2 = ws_instances[v.ids.w].r2.w;
  return PixelIn(v.pos, nrm, v.uv, v.col, v.extra, view, dist,
                 v.light.x, v.light.y, ws_frame.cam_pos.w, ws_instances[v.ids.w].seed,
                 ddx, ddy, dx, dy, vec3f(r0, r1, r2), front, v.clip.xy);
}

@fragment fn fs(v: Varying, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let p = ws_pixel(v, front, dpdx(v.uv), dpdy(v.uv), -dpdx(v.to_eye), -dpdy(v.to_eye));
  let unlit = ((v.ids.z >> 24u) & UNLIT) != 0u;
  let z = ws_zones[v.ids.x];
  let keep = 1.0 - smoothstep(ws_frame.blend.x, ws_frame.blend.y, p.dist);
//@SCREEN
  var light = vec3f(0.0);
  var alpha = 1.0;
//@SURFACES
//@ALPHA
  if ((v.ids.z & NO_FOG) == 0u) { light = ws_fog(light, p, z); }
  return vec4f(light * z.sun_col.w, alpha);
}
