
// Trees far away, each a picture on one upright square that turns with the eye. `far_trees.rs` has the rows, `place` in
// cut_copies.wgsl lists the copies, and the painted look's own module stands before this: a picture holds what the
// painted points held, so light, shade and haze are the same.
struct FarKind { middle: f32, wide: f32, half: f32, wood: u32 }
struct FarTrees {
  vertices: u32, trees: u32, first: u32, from_tree: u32,
  // From so many metres on there is only the picture. It comes in from nine tenths of that.
  whole_at: f32, room: u32, above: f32, shown: f32,
  kinds: array<FarKind, 32>,
  rows: array<vec2u>,   // the instance; the kind, and above it how much of the picture is there
}
@group(1) @binding(0) var<storage, read> far_trees: FarTrees;
@group(1) @binding(1) var far_colours: texture_2d_array<f32>;
@group(1) @binding(2) var far_shapes: texture_2d_array<f32>;
@group(1) @binding(3) var far_glows: texture_2d_array<f32>;
@group(1) @binding(4) var far_smooth: sampler;

struct FarOut {
  @builtin(position) at: vec4f,
  @location(0) pos: vec3f,
  @location(1) to_eye: vec3f,
  @location(2) uv: vec3f,                               // of two sides, and one height
  @location(3) @interpolate(flat) ids: vec3u,           // instance, kind, space
  @location(4) @interpolate(flat) shares: vec2f,        // of the second side, and of the whole picture
  @location(5) @interpolate(flat) wood: vec3f,          // the root of its colour. The list is for this stage alone
}

@vertex fn vs_far_tree(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> FarOut {
  // What found no room is counted as well. `place` drew those as ever.
  if (i >= far_trees.room) { return FarOut(); }
  let row = far_trees.rows[i];
  let inst = ws_instances[row.x];
  let kind = far_trees.kinds[row.y & 0xffffu];
  let size = length(vec3f(inst.r0.y, inst.r1.y, inst.r2.y));
  let middle = vec3f(inst.r0.y, inst.r1.y, inst.r2.y) * kind.middle + vec3f(inst.r0.w, inst.r1.w, inst.r2.w);
  let cell = vec2f(ws_home(inst) - ws_frame.cam_cell.xy) * CELL;
  let base = vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz;
  let rel = middle + base;
  // From which of its sides one sees it: pictures were taken all round.
  let x = normalize(vec3f(inst.r0.x, inst.r1.x, inst.r2.x));
  let z = normalize(vec3f(inst.r0.z, inst.r1.z, inst.r2.z));
  let side = fract(atan2(dot(-rel, x), dot(-rel, z)) / (2.0 * PI)) * FAR_SIDES;
  let first = floor(side);
  let flat_way = normalize(vec3f(-rel.x, 0.0, -rel.z));
  let right = vec3f(flat_way.z, 0.0, -flat_way.x);
  let to = flat_way * cos(far_trees.above) + vec3f(0.0, sin(far_trees.above), 0.0);
  let up = cross(to, right);
  let by = vec2f(f32(corner & 1u) * 2.0 - 1.0, 1.0 - f32(corner >> 1u) * 2.0);
  let off = (right * by.x * kind.wide + up * by.y * kind.half) * size;
  var o: FarOut;
  o.pos = middle + off;
  o.to_eye = -(rel + off);
  o.at = ws_frame.view_proj * vec4f(rel + off, 1.0);
  // In depth it stands as near as the tree's own front.
  let away = length(rel);
  o.at.z *= away / max(away - 0.7 * kind.wide * size, 1.0);
  let across = by.x * 0.5 + 0.5;
  o.uv = vec3f((first + across) / FAR_SIDES, (fract((first + 1.0) / FAR_SIDES) * FAR_SIDES + across) / FAR_SIDES, 0.5 - by.y * 0.5);
  o.ids = vec3u(row.x, row.y & 0xffffu, inst.space & 0xffffu);
  o.wood = unpack4x8unorm(kind.wood).rgb;
  o.shares = vec2f(side - first, f32(row.y >> 16u) / 255.0);
  return o;
}

fn far_mix(maps: texture_2d_array<f32>, v: FarOut, dx: vec2f, dy: vec2f, second: f32) -> vec4f {
  return mix(textureSampleGrad(maps, far_smooth, v.uv.xz, v.ids.y, dx, dy), textureSampleGrad(maps, far_smooth, v.uv.yz, v.ids.y, dx, dy), second);
}

/// Two numbers from 0 to 1 for the tuft of leaves at a place of the picture, 24 beside and 48 above each other.
fn far_tuft(at: vec2f, seed: f32) -> vec2f {
  let cell = vec2u(at * vec2f(24.0, 48.0));
  let one = ws_pcg(cell.x + cell.y * 24u + u32(fract(seed) * 65536.0) * 1152u);
  return vec2f(ws_unit(one), ws_unit(ws_pcg(one)));
}

@fragment fn fs_far_tree(o: FarOut) -> @location(0) vec4f {
  let dx = dpdx(o.uv.xz);
  let dy = dpdy(o.uv.xz);
  let move_x = -dpdx(o.to_eye);
  let move_y = -dpdy(o.to_eye);
  let a = textureSampleGrad(far_colours, far_smooth, o.uv.xz, o.ids.y, dx, dy);
  let b = textureSampleGrad(far_colours, far_smooth, o.uv.yz, o.ids.y, dx, dy);
  let cover = mix(a.a, b.a, o.shares.x);
  // Where only one of the two sides has leaves, they would all come at the same moment, halfway. So each tuft has a moment of
  // its own, and it is the tree's and not the screen's: nothing crawls when the eye moves. The picture itself comes in so too.
  let inst = ws_instances[o.ids.x];
  let tuft = far_tuft(vec2f(fract(o.uv.x * FAR_SIDES), o.uv.z), inst.seed);
  if (cover < 0.5 + 0.8 * (tuft.x - 0.5) * abs(a.a - b.a) || tuft.y >= o.shares.y) { discard; }
  // Of each side as much as it has there.
  let second = o.shares.x * b.a / cover;
  let root = mix(a.rgb, b.rgb, second);
  let shape = far_mix(far_shapes, o, dx, dy, second);
  let glow = far_mix(far_glows, o, dx, dy, second).rg;
  // Leaves have their light painted on already, wood has not and is one colour. Each gets what it needs, and then they mix.
  let leaves = shape.z;
  let n = ws_oct(shape.xy * 255.0 / 127.0 - 1.0);
  let z = ws_zones[o.ids.z];
  ws_first_live = ws_own(z).x;
  var v: Varying;
  v.clip = o.at;
  v.pos = o.pos;
  v.to_eye = o.to_eye;
  v.nrm = normalize(vec3f(dot(cross(inst.r1.xyz, inst.r2.xyz), n), dot(cross(inst.r2.xyz, inst.r0.xyz), n), dot(cross(inst.r0.xyz, inst.r1.xyz), n)));
  v.baked = vec4f(root * root * inst.tint.rgb, glow.r * glow.r * 16.0);
  if (z.light.y >= 2.0) { v.baked = ws_glow_across(v.baked); }
  v.col = vec4f(v.baked.rgb, inst.tint.a);
  v.light = vec2f(glow.g, shape.w) * unpack4x8unorm(inst.space).zw;
  v.ids = vec4u(o.ids.z, BAKED, (LOOSE | TWO_SIDED) << 24u, o.ids.x);
  var p = ws_pixel(v, true, vec2f(0.0), vec2f(0.0), move_x, move_y);
  p = ws_in_light(v, p);
  ws_ground(0.0, v.uv, p.dist, z);
  var light = vec3f(0.0);
  if (leaves < 1.0) {
    light = ws_shade(ws_baked(vec4f(o.wood * o.wood * inst.tint.rgb, 0.0), v.col.a, false, vec2f(0.9, 0.0), p), p, z);
  }
  if (leaves > 0.0) {
    let done = vec4f(v.baked.rgb * (1.0 - ws_dark(inst, v.nrm, z.sun_dir.xyz)), v.baked.a);
    light = mix(light, ws_shade(ws_baked(done, v.col.a, true, vec2f(0.9, 0.0), p), p, z), leaves);
  }
  light = ws_fog(light, p, z) * z.sun_col.w;
  var alpha = z.sky_ground.w;
  if (ws_frame.mist_from.z != 0) {
    let clear = 1.0 - ws_mist(ws_home(inst), p);
    if (clear < 1.0) {
      let sky = ws_sky_behind(v.clip.xy);
      light = mix(sky.rgb, mix(ws_fog_color(p.view, z) * z.sun_col.w, light, clear), clear);
      if (ws_grain(v.clip.xy) >= clear) { alpha = sky.a; }
    }
  }
  return vec4f(light, alpha);
}
