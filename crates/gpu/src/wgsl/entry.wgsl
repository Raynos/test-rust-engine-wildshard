@group(0) @binding(3) var<storage, read> ws_seen: array<SeenRow>;
@group(0) @binding(4) var<storage, read> ws_instances: array<InstanceRow>;

// Half floats where the browser has them: see `wgsl::with_halves`.
alias Half4 = vec4f;

// What goes from the points to the pixels. The card writes all of it to memory for every point before it draws
// anything, and there are millions of points, so it is packed: colours, normals and light need no more than halves.
struct Packed {
  @builtin(position) clip: vec4f,
  // With several samples the middle of a pixel may lie outside the triangle, and what is read
  // there is no colour or normal of it: stray pixels on far things. `centroid` stays inside.
  @location(0) @interpolate(perspective, centroid) to_eye: vec4f,        // and baked sky
  @location(1) @interpolate(perspective, centroid) uv: vec2f,
  @location(2) @interpolate(perspective, centroid) nrm: Half4,           // and baked sun
  @location(3) @interpolate(perspective, centroid) col: Half4,           // the author's point colour x tint
  @location(4) @interpolate(perspective, centroid) extra: Half4,
  @location(5) @interpolate(perspective, centroid) baked: Half4,         // the baked colour x tint, and glow
  @location(6) @interpolate(flat) ids: vec3u,   // space | material << 16, bits | cluster flags << 24, instance
  @location(7) @interpolate(flat) lamps: vec3u, // as in SeenRow
}
// The same as a pixel uses it.
struct Varying {
  clip: vec4f,
  pos: vec3f,      // zone metres
  to_eye: vec3f,
  nrm: vec3f,
  uv: vec2f,
  col: vec4f,
  extra: vec4f,
  baked: vec4f,
  light: vec2f,    // baked sun, baked sky
  ids: vec4u,      // space, material, bits | cluster flags << 24, instance
  lamps: vec3u,
}
fn ws_unpack(o: Packed) -> Varying {
  let inst = ws_instances[o.ids.z];
  return Varying(o.clip, -ws_base(inst) - o.to_eye.xyz, o.to_eye.xyz, vec3f(o.nrm.xyz), o.uv, vec4f(o.col), vec4f(o.extra),
                 vec4f(o.baked), vec2f(f32(o.nrm.w), o.to_eye.w),
                 vec4u(o.ids.x & 0xffffu, o.ids.x >> 16u, o.ids.y, o.ids.z), o.lamps);
}
// From the eye to the corner of the zone that a copy belongs to.
fn ws_base(inst: InstanceRow) -> vec3f {
  let cell = vec2f(ws_home(inst) - ws_frame.cam_cell.xy) * CELL;
  return vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz;
}

fn ws_oct(e: vec2f) -> vec3f {
  let n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0);
  return normalize(vec3f(n.xy - select(vec2f(-t), vec2f(t), n.xy >= vec2f(0.0)), n.z));
}

const BAKED = 0xffffu;   // the material number of the engine's own look
const BARE = 32u;        // in `ids.z`: its near page isn't here yet, so it wears the painted look
const HAS_UV = 64u;      // a cluster whose points keep a texture's u and v

// One point's numbers, as stored. Positions are in grid steps.
struct Stored { pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, light: vec2f }
fn ws_point(at: u32) -> Stored {
  let w0 = ws_pages[at];
  let w1 = ws_pages[at + 1u];
  let w3 = ws_pages[at + 3u];
  let w4 = ws_pages[at + 4u];
  let root = unpack4x8unorm(ws_pages[at + 2u]);
  return Stored(vec3f(vec3u(w0 & 0x3ffffu, (w0 >> 18u) | ((w1 & 15u) << 14u), (w1 >> 4u) & 0x3ffffu)),
                ws_oct(unpack4x8snorm(w3).xy), vec2f(vec2u(w4 & 0xffffu, w4 >> 16u)),
                vec4f(root.rgb * root.rgb, root.a * root.a * 16.0), unpack4x8unorm(w3).zw);
}

@vertex fn vs(@builtin(vertex_index) index: u32) -> Packed {
  let placed = ws_seen[index >> 6u];
  let c = ws_cluster(placed.cluster);
  let inst = ws_instances[placed.instance];
  let space = (inst.space & 0xffffu) + c.space;
  let material = placed.material & 0xffffu;
  let z = ws_zones[space];
  ws_first_live = ws_own(z).x;
  let m = ws_materials[material];
  let at = c.points_at + (index & 63u) * 5u;
  var own = ws_point(at);
  // Slide towards the coarser shape. Written so that a point that stays gives the same number
  // at every weight, or neighbours at other weights would show a crack.
  let weight = placed.material >> 16u;
  if (weight != 65535u) {
    let to = ws_point(c.page_points + (ws_pages[at + 1u] >> 22u) * 5u);
    let k = 1.0 - f32(weight) / 65535.0;
    var slide = k;
    let stride = (c.flags >> 8u) & 255u;
    if ((c.flags & LOOSE) != 0u && stride >= 3u) {
      // Dropped leaves send every corner to one point. Kept ones scale
      // about their centre. Interpolate area, then recover the width.
      let first = c.points_at + ((index & 63u) / stride) * stride * 5u;
      let gone = (ws_pages[first + 1u] >> 22u) == (ws_pages[first + 6u] >> 22u);
      let s = select(f32(c.flags >> 16u) / 4096.0, 0.0, gone);
      // (sqrt(mix(1, s*s, k)) - 1) / (s - 1), stable even at s = 1.
      slide = k * (1.0 + s) / (1.0 + sqrt(mix(1.0, s * s, k)));
    }
    own.pos += (to.pos - own.pos) * slide;
    own.nrm = mix(own.nrm, to.nrm, k);
    own.uv += (to.uv - own.uv) * k;
    own.col = mix(own.col, to.col, k);
    own.light = mix(own.light, to.light, k);
  }

  var v: VertexIn;
  let local = vec4f(c.origin + own.pos * c.step, 1.0);
  v.pos = vec3f(dot(inst.r0, local), dot(inst.r1, local), dot(inst.r2, local));
  // A narrow tree keeps the light of its full width.
  let n = own.nrm * vec3f(1.0, 1.0 / ws_copy_wide(inst), 1.0);
  v.nrm = normalize(vec3f(dot(cross(inst.r1.xyz, inst.r2.xyz), n),
                          dot(cross(inst.r2.xyz, inst.r0.xyz), n),
                          dot(cross(inst.r0.xyz, inst.r1.xyz), n)));
  v.uv = c.uv_offset + own.uv * c.uv_step;
  var baked = vec4f(own.col.rgb * inst.tint.rgb, own.col.a);
  // Finished light was painted for full sun. A copy in the shade of something else gets less.
  if ((c.flags & UNLIT) != 0u) { baked = vec4f(baked.rgb * (1.0 - ws_dark(inst, v.nrm, z.sun_dir.xyz)), baked.a); }
  v.col = vec4f(baked.rgb, inst.tint.a);
  var near = ws_near_page[placed.cluster / PAGE_WORDS];
  // For test tools: a fault on purpose, in one page of twenty.
  if ((ws_frame.cam_cell.w & 4) != 0 && near != NONE && ws_pcg(placed.cluster / PAGE_WORDS) % 20u == 0u) { near = MISSING; }
  // Without its near page a zone's own shader would get zeros for colours. The painted look needs none.
  let bare = near == MISSING && c.material != BAKED;
  // A near page has only zeros for clusters in the painted look, and would take their opacity.
  if (near < MISSING && c.material != BAKED) {
    let e = near * PAGE_WORDS + 16u + (c.first_point + (index & 63u)) * 4u;
    v.col = vec4f(unpack2x16float(ws_pages[e]), unpack2x16float(ws_pages[e + 1u])) * inst.tint;
    v.extra = vec4f(unpack2x16float(ws_pages[e + 2u]), unpack2x16float(ws_pages[e + 3u]));
  }
  v.origin = vec3f(inst.r0.w, inst.r1.w, inst.r2.w);
  v.seed = fract(inst.seed);
  v.time = ws_frame.cam_pos.w;
  let base = ws_base(inst);
  v.eye = -base;

  if ((placed.bits & 8u) != 0u) {
    var offset = vec3f(0.0);
    switch (placed.bits & 7u) {
//@MOVES
      default: {}
    }
    let keep = select(1.0 - smoothstep(ws_frame.blend.x, ws_frame.blend.y, length(v.pos + base)), 0.0, bare);
    let far = length(offset);
    v.pos += offset * keep * min(1.0, 2.0 / max(far, 1e-4));   // never more than 2 m
  }
  let rel = v.pos + base;

  var o: Packed;
  o.clip = ws_frame.view_proj * vec4f(rel, 1.0);
  o.clip.z *= 1.0 + f32(placed.tie & 0xffu) * exp2(-23.0);   // at most 3 cm at 1 km, in depth alone
  if ((index >> 6u) < WARM_CLUSTERS) {   // a hidden first draw covers its whole target
    o.clip = vec4f(f32(index & 1u) * 4.0 - 1.0, f32((index >> 1u) & 1u) * 4.0 - 1.0, 0.5, 1.0);
  }
  let light = own.light * unpack4x8unorm(inst.space).zw;
  o.to_eye = vec4f(-rel, light.y);
  o.nrm = Half4(vec4f(v.nrm, light.x));
  o.uv = v.uv;
  o.col = Half4(v.col);
  o.baked = Half4(baked);
  // The baked look has no use for `uv` and `extra`, and a cluster that never had another look keeps
  // in its u how much it is ground. So `uv` becomes the place in the picture of the ground, `extra.x`
  // that weight, and the material's number says so. The place is taken before the cell's turn, since
  // the picture lies in the zone's own metres.
  var look = material;
  if (z.box_min.w > 0.0 && c.material == BAKED && (c.flags & HAS_UV) == 0u) {
    look = BAKED;
    v.extra.x = v.uv.x;
    // Only a far record counts in steps this fine. It slides into a block of zones, which can't
    // wear a picture, so the picture goes as the block comes.
    if (c.uv_step.x < 2e-5) { v.extra.x *= f32(weight) / 65535.0; }
    o.uv = local.xz / CELL + 0.5;
  }
  // The draw list isn't needed any more; bit 4 now says the material has standard numbers.
  let bits = (placed.bits & 0xffc00fu) | select(0u, 16u, (placed.bits & STANDARD) != 0u) | select(0u, BARE, bare);
  o.extra = Half4(v.extra);
  o.ids = vec3u(space | (look << 16u), bits | (c.flags << 24u), placed.instance);
  o.lamps = vec3u(placed.lamps, placed.lamp_base);
  if (ws_frame.cam_cell.z != 0) {
    // For test tools: a colour for this cluster of this copy, the same in every frame.
    let page = placed.cluster & ~(PAGE_WORDS - 1u);
    let shape = ws_pcg(ws_pages[page + 1u] * 1024u + (placed.cluster - page) / 16u + (space << 25u));
    let name = ws_pcg(shape ^ ws_pcg(bitcast<u32>(inst.r0.w) ^ ws_pcg(bitcast<u32>(inst.r2.w)))
                      ^ (u32(ws_home(inst).x * 4096 + ws_home(inst).y) * 0x9e3779b1u));
    o.baked = Half4(vec4f(vec3f((vec3u(name) >> vec3u(0u, 8u, 16u)) & vec3u(255u)) / 255.0, 1.0));
  }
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
  let air = ws_air(v.pos, view, dist, ws_zones[v.ids.x].box_min.xyz, ws_zones[v.ids.x].box_max.xyz);
  return PixelIn(v.pos, nrm, v.uv, v.col, v.extra, view, dist,
                 v.light.x, v.light.y, ws_frame.cam_pos.w, fract(ws_instances[v.ids.w].seed),
                 ddx, ddy, dx, dy, vec3f(r0, r1, r2), front, v.clip.xy, air);
}

@fragment fn fs(o: Packed, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let v = ws_unpack(o);
  let p = ws_pixel(v, front, dpdx(v.uv), dpdy(v.uv), -dpdx(v.to_eye), -dpdy(v.to_eye));
  let unlit = ((v.ids.z >> 24u) & UNLIT) != 0u;
  let z = ws_zones[v.ids.x];
  ws_first_live = ws_own(z).x;
  let bare = (v.ids.z & BARE) != 0u;
  let live = 1.0 - smoothstep(ws_frame.blend.x, ws_frame.blend.y, p.dist);
  let keep = select(live, 0.0, bare);
  ws_lamps_here = v.lamps;
  ws_ground(select(0.0, v.extra.x, v.ids.y == BAKED), v.uv, p.dist, z);
//@SCREEN
  var light = vec3f(0.0);
  var alpha = 1.0;
//@SURFACES
//@ALPHA
  if (ws_frame.cam_cell.z != 0) { return vec4f(v.baked.rgb, 1.0); }
  // For test tools: the tone pass turns this into cyan.
  if (bare && live > 0.0 && (ws_frame.cam_cell.w & 2) != 0) { return vec4f(0.0, 60000.0, 60000.0, 1.0); }
  if ((v.ids.z & NO_FOG) == 0u) { light = ws_fog(light, p, z); }
  return vec4f(light * z.sun_col.w, alpha);
}
