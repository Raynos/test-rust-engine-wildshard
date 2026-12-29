@group(0) @binding(3) var<storage, read> ws_seen: array<SeenRow>;
@group(0) @binding(4) var<storage, read> ws_instances: array<InstanceRow>;

@group(0) @binding(15) var ws_sun_picture: texture_depth_2d_array;
@group(0) @binding(16) var ws_sun_nearer: sampler_comparison;

// What a corner hands on to its pixels. The card keeps all of it, for every triangle that is in view and faces us, until
// the picture is done, and there are millions. So whatever is the same all over a cluster is fetched again by the pixel,
// and what needs no more goes as half floats. A number that a shader never reads takes no room. docs/memory.md.
struct Packed {
  @builtin(position) clip: vec4f,
  // With several samples the middle of a pixel may lie outside the triangle, and what is read
  // there is no colour or normal of it: stray pixels on far things. `centroid` stays inside.
  @location(0) @interpolate(perspective, centroid) to_eye: vec4f,   // and baked sky
  @location(1) @interpolate(perspective, centroid) uv: vec2f,
  @location(2) @interpolate(perspective, centroid) nrm: Half4,      // and baked sun
  @location(3) @interpolate(perspective, centroid) col: Half4,
  @location(4) @interpolate(perspective, centroid) extra: Half4,
  @location(5) @interpolate(perspective, centroid) baked: Half4,
  @location(6) @interpolate(flat) ids: vec2u,   // its row in `ws_seen`; space | cluster flags << 16 | PACKED_BARE | PACKED_GROUND
}
alias Half4 = vec4f;   // half floats where the device has them: `wgsl::HALVES`
const PACKED_BARE = 0x1000000u;
const PACKED_GROUND = 0x2000000u;   // it wears the picture of the ground, so its material is `BAKED`

// The same as all else here uses it.
struct Varying {
  clip: vec4f,
  pos: vec3f,      // zone metres
  to_eye: vec3f,
  nrm: vec3f,
  uv: vec2f,
  col: vec4f,      // the author's point colour x tint
  extra: vec4f,
  baked: vec4f,    // the baked colour x tint, and glow
  light: vec2f,    // baked sun, baked sky
  ids: vec4u,      // space, material, bits | finish << 8 | cluster flags << 24, instance
  lamps: vec3u,    // as in SeenRow
}

fn ws_pack(v: Varying, row: u32) -> Packed {
  let ids = v.ids.x | ((v.ids.z >> 24u) << 16u) | select(0u, PACKED_BARE, (v.ids.z & BARE) != 0u) | select(0u, PACKED_GROUND, v.ids.y == BAKED);
  return Packed(v.clip, vec4f(v.to_eye, v.light.y), v.uv, Half4(vec4f(v.nrm, v.light.x)), Half4(v.col), Half4(v.extra), Half4(v.baked), vec2u(row, ids));
}
fn ws_unpack(p: Packed) -> Varying {
  let seen = ws_seen[p.ids.x];
  let inst = ws_instances[seen.instance];
  let look = select(seen.material & 0xffffu, BAKED, (p.ids.y & PACKED_GROUND) != 0u);
  let bits = ws_bits(seen.bits, (p.ids.y & PACKED_BARE) != 0u) | ((p.ids.y & 0xff0000u) << 8u);
  return Varying(p.clip, -p.to_eye.xyz - ws_base(inst), p.to_eye.xyz, vec3f(p.nrm.xyz), p.uv, vec4f(p.col), vec4f(p.extra), vec4f(p.baked),
                 vec2f(f32(p.nrm.w), p.to_eye.w), vec4u(p.ids.y & 0xffffu, look, bits, seen.instance), vec3u(seen.lamps, seen.lamp_base));
}
// From the eye to the corner of the zone that a copy belongs to.
fn ws_base(inst: InstanceRow) -> vec3f {
  let cell = vec2f(ws_home(inst) - ws_frame.cam_cell.xy) * CELL;
  return vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz;
}
// The draw list isn't needed any more; bit 4 now says the material has standard numbers, and 6 and 7 are KEEPS.
// 8 to 12 are the finish, whose bits lie apart in the row.
fn ws_bits(placed: u32, bare: bool) -> u32 {
  return (placed & 0xffc00fu) | select(0u, 16u, (placed & STANDARD) != 0u) | select(0u, BARE, bare) | ((placed & KEEPS) >> 22u)
    | (((placed >> 24u) & 7u) << 8u) | ((placed >> 30u) << 11u);
}

fn ws_oct(e: vec2f) -> vec3f {
  let n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0);
  return normalize(vec3f(n.xy - select(vec2f(-t), vec2f(t), n.xy >= vec2f(0.0)), n.z));
}

const BAKED = 0xffffu;   // the material number of the engine's own look
const OVER_ROOT = 0.25;   // metres
const TWO_SIDED = 1u;    // of a cluster: seen from both sides, as blades and leaves are
const BARE = 32u;        // in `ids.z`: its near page isn't here yet, so it wears the painted look
const HAS_UV = 64u;      // a cluster whose points keep a texture's u and v
const SEEN_THROUGH = 16u; // of a cluster: one sees through it
// How dark a mark is that only darkens what lies under it, as a footprint does. How dark it was is in its own shader alone.
const SHADE_ONLY = 0.27;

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

@vertex fn vs(@builtin(vertex_index) index: u32) -> Packed { return ws_pack(ws_corner(index), index >> 6u); }

fn ws_corner(index: u32) -> Varying {
  let placed = ws_seen[index >> 6u];
  let c = ws_cluster(placed.cluster);
  let inst = ws_instances[placed.instance];
  let space = (inst.space & 0x7fffu) + c.space;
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
    let stride = (c.flags >> 8u) & 63u;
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
    if (z.light.y >= 2.0) {
      own.col = mix(ws_glow_across(own.col), ws_glow_across(to.col), k);
      own.col.a /= max(ws_bright(own.col.rgb), 1e-5);
    } else { own.col = mix(own.col, to.col, k); }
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
  // Paint knows a colour, and not how far one sees through it. Black that one sees through is a soft mark, and whole it would be a hole.
  if ((c.flags & SEEN_THROUGH) != 0u && all(own.col.rgb <= vec3f(0.0))) { v.col.a *= SHADE_ONLY; }
  if (z.light.y >= 2.0) { baked = ws_glow_across(baked); }
  let page = ws_page_of(placed.cluster);
  var near = ws_near_page(page);
  // For test tools: a fault on purpose, in one page of twenty.
  if ((ws_frame.cam_cell.w & 4) != 0 && near != NONE && ws_pcg(page / PIECE_WORDS) % 20u == 0u) { near = MISSING; }
  // Without its near page a zone's own shader would get zeros for colours. The painted look needs none.
  let bare = near == MISSING && c.material != BAKED;
  // A near page has only zeros for clusters in the painted look, and would take their opacity.
  if (near < MISSING && c.material != BAKED) {
    let e = near + 16u + (c.first_point + (index & 63u)) * 4u;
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

  var o: Varying;
  o.clip = ws_frame.view_proj * vec4f(rel, 1.0);
  o.clip.z *= 1.0 + f32(placed.tie & 0xffu) * exp2(-23.0);   // at most 3 cm at 1 km, in depth alone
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
  o.light = own.light * unpack4x8unorm(inst.space).zw;
  // The baked look has no use for `uv` and `extra`, and a cluster that never had another look keeps
  // in its u how much it is ground. So `uv` becomes the place in the picture of the ground, `extra.x`
  // that weight, and the material's number says so. The place is taken before the cell's turn, since
  // the picture lies in the zone's own metres.
  var look = material;
  // A far shape that wears a shader all the same has that one's material: `by_near` in cull.wgsl.
  if (z.box_min.w > 0.0 && c.material == BAKED && (c.flags & HAS_UV) == 0u && (material == 0u || (placed.bits & KEEPS) == 0u)) {
    look = BAKED;
    o.extra.x = v.uv.x;
    // Only a far record counts in steps this fine. It slides into a block of zones, which can't
    // wear a picture, so the picture goes as the block comes.
    if (c.uv_step.x < 2e-5) { o.extra.x *= f32(weight) / 65535.0; }
    o.uv = local.xz / CELL + 0.5;
  }
//@KEPT
  o.ids = vec4u(space, look, ws_bits(placed.bits, bare) | (c.flags << 24u), placed.instance);
  o.lamps = vec3u(placed.lamps, placed.lamp_base);
  if (ws_frame.cam_cell.z != 0) {
    // For test tools: a colour for this cluster of this copy, the same in every frame.
    let page = ws_page_of(placed.cluster);
    let shape = ws_pcg(ws_pages[page + 1u] * 1024u + (placed.cluster - page) / 16u + (space << 25u));
    let name = ws_pcg(shape ^ ws_pcg(bitcast<u32>(inst.r0.w) ^ ws_pcg(bitcast<u32>(inst.r2.w)))
                      ^ (u32(ws_home(inst).x * 4096 + ws_home(inst).y) * 0x9e3779b1u));
    o.baked = vec4f(vec3f((vec3u(name) >> vec3u(0u, 8u, 16u)) & vec3u(255u)) / 255.0, 1.0);
  }
  return o;
}

// How much sun gets to a point. `baked` has it from the cook, stored at the corners of a triangle only. A zone may
// take it from the shadow picture instead, as far as that reaches: one or the other, never both.
fn ws_sun(stored: f32, rel: vec3f, nrm: vec3f, space: u32, flags: u32) -> f32 {
  let to_sun = ws_frame.sun[3];
  let own_sun = ws_zones[space].sun_dir.xyz;
  let look = ws_zones[space].light.y;
  var baked = stored;
  // A tree that stands in many places is stored once, without the shade its leaves throw on each other. So a leaf
  // gets as much sun as those on the outside of a crown do that face the same way.
  let crown = fract(look);
  ws_in_crown = crown > 0.0 && (flags & LOOSE) != 0u;
  if (ws_in_crown) { baked = min(baked, crown * (0.5 + 0.5 * dot(nrm, own_sun))); }
  if (to_sun.w == 0.0 || (u32(look) & 1u) == 0u || distance(own_sun, to_sun.xyz) > 1e-4) { return baked; }
  // How far to the side of the camera, and not of a strip's middle: that one jumps when it is drawn again. So much
  // of them is always there: `there` in sun.rs.
  let reach = ws_frame.blend.w;
  let aside = length(rel - to_sun.xyz * dot(rel, to_sun.xyz));
  if (aside >= reach) { return baked; }
  // A little off the surface, more where the sun only grazes it.
  let off = to_sun.w * (1.0 + 2.0 * (1.0 - saturate(dot(nrm, to_sun.xyz))));
  let at = vec4f(rel + nrm * off, 1.0);
  let across = dot(ws_frame.sun[0], at);
  let which = clamp(floor(across / ws_frame.sun[2].x), 0.0, 10.0);
  let strip = ws_frame.strips[u32(which)];
  if (strip.w == 0.0) { return baked; }
  let layer = u32(strip.z);
  // In pixels.
  let to = vec2f((across - which * ws_frame.sun[2].x) / to_sun.w + ws_frame.sun[2].w,
                 ws_frame.sun[2].y - (dot(ws_frame.sun[1].xyz, at.xyz) + strip.x) / to_sun.w);
  let size = vec2f(textureDimensions(ws_sun_picture));
  let depth = dot(to_sun.xyz, at.xyz) * ws_frame.sun[2].z + strip.y;
  // Where the camera goes over to a zone with another sun, all of it fades into the baked one: `View::sun_there`.
  let part = max(smoothstep(0.7, 1.0, aside / reach), 1.0 - strip.w);
  // Blades and leaves are thinner than the soft edge of a shadow, and many lie in front of each other. One look does.
  if ((flags & TWO_SIDED) != 0u) {
    return mix(textureSampleCompareLevel(ws_sun_picture, ws_sun_nearer, to / size, layer, depth), baked, part);
  }
  // Three by three pixels, the middle ones counting most, from four looks that each blend four pixels.
  let corner = floor(to + 0.5);
  let s = to + 0.5 - corner;
  let near = 3.0 - 2.0 * s;
  let far = 1.0 + 2.0 * s;
  let a = (corner - 0.5 + (2.0 - s) / near - 1.0) / size;
  let b = (corner - 0.5 + s / far + 1.0) / size;
  let sun = near.x * near.y * textureSampleCompareLevel(ws_sun_picture, ws_sun_nearer, a, layer, depth)
    + far.x * near.y * textureSampleCompareLevel(ws_sun_picture, ws_sun_nearer, vec2f(b.x, a.y), layer, depth)
    + near.x * far.y * textureSampleCompareLevel(ws_sun_picture, ws_sun_nearer, vec2f(a.x, b.y), layer, depth)
    + far.x * far.y * textureSampleCompareLevel(ws_sun_picture, ws_sun_nearer, b, layer, depth);
  return mix(sun / 16.0, baked, part);
}

// `dx` and `dy` are how far the surface moves across a pixel. They come from `to_eye`, which is
// small near the camera, so they stay exact where zone metres would have run out of digits.
// Without the shadow and the haze: `ws_in_light` adds those, and a hole never asks for them.
fn ws_pixel(v: Varying, front: bool, ddx: vec2f, ddy: vec2f, dx: vec3f, dy: vec3f) -> PixelIn {
  ws_glows = ws_zones[v.ids.x].light.y >= 2.0;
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
                 v.light.x, select(v.light.y, 1.0, ws_zones[v.ids.x].light.x == 1.0), ws_frame.cam_pos.w, fract(ws_instances[v.ids.w].seed),
                 ddx, ddy, dx, dy, vec3f(r0, r1, r2), front, v.clip.xy, 0.0);
}

// The shadow and the haze. In a wood more than half of all pixels drawn are holes in leaves, so these wait until it is
// known that there is something to light.
fn ws_in_light(v: Varying, seen: PixelIn) -> PixelIn {
  var p = seen;
  var rel = -v.to_eye;
  // The lowest centimetres of a blade lie in the shade of the land it stands on, and its normal, which hardly looks up, doesn't
  // lift them out. So they ask for the sun as high over the root as here. Copies that the card itself puts there come last.
  if (v.ids.w >= ws_frame.counts.z && ((v.ids.z >> 24u) & TWO_SIDED) != 0u) {
    rel.y += clamp(ws_instances[v.ids.w].r1.w + OVER_ROOT - v.pos.y, 0.0, OVER_ROOT + 0.05);
  }
  p.sun = ws_sun(v.light.x, rel, p.nrm, v.ids.x, v.ids.z >> 24u);
  p.air = ws_air(v.pos, p.view, p.dist, ws_zones[v.ids.x].box_min.xyz, ws_zones[v.ids.x].box_max.xyz);
  return p;
}

@fragment fn fs(packed: Packed, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let v = ws_unpack(packed);
  var p = ws_pixel(v, front, dpdx(v.uv), dpdy(v.uv), -dpdx(v.to_eye), -dpdy(v.to_eye));
  let unlit = ((v.ids.z >> 24u) & UNLIT) != 0u;
  let z = ws_zones[v.ids.x];
  ws_first_live = ws_own(z).x;
  let bare = (v.ids.z & BARE) != 0u;
  let live = 1.0 - smoothstep(ws_frame.blend.x, ws_frame.blend.y, p.dist);
  let keep = select(live, 0.0, bare);
  ws_lamps_here = v.lamps;
//@SCREEN
//@HOLE
  p = ws_in_light(v, p);
  ws_underside = p.nrm.y < 0.0 && (ws_instances[v.ids.w].space & GROWN) != 0u;
  ws_ground(select(0.0, v.extra.x, v.ids.y == BAKED), v.uv, p.dist, z);
//@FAR
  var light = vec3f(0.0);
  var alpha = 1.0;
//@SURFACES
//@ALPHA
  if (ws_frame.cam_cell.z != 0) { return vec4f(v.baked.rgb, 1.0); }
  // For test tools: the tone pass turns this into cyan.
  if (bare && live > 0.0 && (ws_frame.cam_cell.w & 2) != 0) { return vec4f(0.0, 60000.0, 60000.0, 1.0); }
  if ((v.ids.z & NO_FOG) == 0u) { light = ws_fog(light, p, z); } else { light = ws_beyond(light, p, z); }
//@LOOK
  light *= z.sun_col.w;
  if (ws_frame.mist_from.z != 0) {
    let mist = ws_mist(ws_home(ws_instances[v.ids.w]), p);
    if (mist > 0.0) {
      // First the sky, then its own zone's mist, and out of that it comes itself.
      let clear = 1.0 - mist;
//@MIST
    }
  }
  return vec4f(light, alpha);
}
