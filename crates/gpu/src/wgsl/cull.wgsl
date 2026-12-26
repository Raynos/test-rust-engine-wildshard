// `cull` looks at one cluster that may be drawn. If any of it can be seen, it goes on the list
// of seen ones and its triangles are counted for its draw list.
@group(0) @binding(3) var<storage, read> ws_placed: array<PlacedRow>;
@group(0) @binding(4) var<storage, read> ws_tables: array<u32>;
@group(0) @binding(5) var<storage, read> ws_instances: array<InstanceRow>;
@group(0) @binding(6) var<storage, read> ws_lamps: array<vec4f>;            // LampRow, 4 to a lamp
@group(0) @binding(7) var<storage, read> ws_clusters_done: array<u32, 8>;
@group(0) @binding(8) var<storage, read_write> ws_seen: array<SeenRow>;
@group(0) @binding(9) var<storage, read_write> ws_lists: Lists;

// The draw list for a cluster with the baked look, by how it is blended and its sides.
const CUT_OUT = 8u;
const FAR_LOOK = 256u;
const FAR_LOOK_END = 1100.0;   // FAR_LOOK_ENDS.y in shade.wgsl
const KEEPS = 0x30000u;        // in a material's bits: its look keeps its picture far away, PlacedRow::KEEPS
fn ws_baked_list(flags: u32) -> u32 {
  var variant = select(0u, 1u, (flags & CUT_OUT) != 0u);
  variant = select(variant, 2u, (flags & 16u) != 0u);
  variant = select(variant, 3u, (flags & 32u) != 0u);
  return ws_tables[variant + select(0u, 4u, (flags & DOUBLE_SIDED) != 0u)];
}

// The number of a cluster in its file, and of the copy.
fn ws_name(at: u32, seed: f32) -> u32 {
  let page = at & ~(PAGE_WORDS - 1u);
  return ws_pages[page + 1u] * 261u + (at - page) / 16u + u32(fract(seed) * 65536.0) * 4099u;
}

// Where two surfaces lie in the same place, the one with the larger number wins: 0 to 255. The card fills
// the lists in a different order in every frame, so the order can't settle it. Nor may the place of the
// page, or another sheet would win when the page comes back. So the material comes first, which a sheet
// keeps through all its detail, and then the place in the file and the copy.
fn ws_tie(at: u32, material: u32, seed: f32) -> u32 {
  let which = ws_name(at, seed);
  return select(((material & 15u) << 4u) | (which & 15u), (which * 0x9e3779b1u) >> 24u, material == BAKED);
}

// By this a cluster of a copy has its place in its list: see order.wgsl. The same in every picture, wherever its page
// and its copy lie on the card.
fn ws_key(at: u32, inst: InstanceRow) -> u32 {
  let page = at & ~(PAGE_WORDS - 1u);
  let home = inst.cell & vec2i(0xffff);
  let parts = vec4u(ws_pages[page + 1u] * 1024u + (at - page) / 16u, bitcast<u32>(fract(inst.seed)),
                    bitcast<u32>(home.x | (home.y << 16u)), inst.space & 0xffffu);
  var key = 0u;
  for (var i = 0u; i < 4u; i++) {
    key = (key ^ parts[i]) * 0x9e3779b1u;
    key = (key ^ (key >> 15u)) * 0x85ebca6bu;
    key ^= key >> 13u;
  }
  return key;
}

// The same for the points themselves. A ball round a flat piece of ground reaches far above it and past its ends, so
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

@compute @workgroup_size(64)
fn cull(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= min(ws_clusters_done[3], arrayLength(&ws_placed))) { return; }
  let placed = ws_placed[id.x];
  let c = ws_cluster(placed.cluster);
  let triangles = min(c.triangles, 96u);
  if (triangles == 0u) { return; }
  let inst = ws_instances[placed.instance];

  var bits = placed.bits;
  var material = placed.material & 0xffffu;
  var lamps_at = 0u;
  var lamps = 0u;
  var baked = c.material == BAKED;
  var far_list = 0u;
  var own_far = 0u;   // the same for one that has its own shader, for where that ends
  var own_band = 0u;  // and for the way over to it: its own shader and the look in one
  if (bits == FROM_TABLE) {
    let cell = ws_cell_row(material);
    lamps_at = cell.lamps;
    lamps = cell.lamp_count;
    // The zone has two pipelines for this, by how many sides a shape has. Neither has holes.
    let far_wear = (cell.open >> select(8u, 18u, (c.flags & DOUBLE_SIDED) != 0u)) & 1023u;
    if (baked && (c.flags & (FAR_LOOK | LOOSE | SEE_THROUGH | CUT_OUT)) == FAR_LOOK) { far_list = far_wear; }
    baked = baked || cell.materials == NONE;
    if (baked) {
      bits = (ws_baked_list(c.flags) << 4u) | select(0u, 0x800000u, (c.flags & CUT_OUT) != 0u);
      material = 0u;
    } else {
      material = cell.materials + c.material;
      bits = ws_tables[8u + material];
      // `PlacedRow::band` put the list for the way over into bits that only what is cut out has a use for.
      if ((bits & KEEPS) != 0u && (c.flags & (LOOSE | SEE_THROUGH | CUT_OUT)) == 0u) {
        own_far = far_wear;
        own_band = ((bits >> 18u) & 15u) | ((bits >> 24u) & 0xf0u);
        bits &= 0x0fc3ffffu;
      }
    }
  }

  // The sun doesn't see what throws no shadow in its room.
  if (ws_frame.soft.w < 0.0 && (c.flags & NO_SHADOW) != 0u) { return; }
  let centre = vec4f(c.center, 1.0);
  let stands = vec3f(dot(inst.r0, centre), dot(inst.r1, centre), dot(inst.r2, centre));
  let cell = vec2f(ws_home(inst) - ws_frame.cam_cell.xy) * CELL;
  let base = vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz;
  let at = stands + base;
  let sx = vec3f(inst.r0.x, inst.r1.x, inst.r2.x);
  let sy = vec3f(inst.r0.y, inst.r1.y, inst.r2.y);
  let sz = vec3f(inst.r0.z, inst.r1.z, inst.r2.z);
  let grow = sqrt(max(dot(sx, sx), max(dot(sy, sy), dot(sz, sz))));
  // Nothing moves past the blend: see `keep` in entry.wgsl.
  let moves = (bits & 8u) != 0u && length(at) - c.radius * grow < ws_frame.blend.y;
  let room = select(0.0, 2.0, moves);
  let radius = c.radius * grow + room;
  for (var i = 0; i < 5; i++) {
    if (dot(ws_frame.planes[i], vec4f(at, 1.0)) <= -radius) { return; }
  }
  // Turned away from the eye. The cone doesn't hold for clusters a shader moves, nor in a narrow tree. And what is
  // turned away from the eye throws shadows all the same.
  if (ws_frame.soft.w >= 0.0 && c.cone.w < 1.0 && !moves && inst.seed < 1.0 && (c.flags & DOUBLE_SIDED) == 0u) {
    let axis = normalize(vec3f(dot(cross(inst.r1.xyz, inst.r2.xyz), c.cone.xyz),
                               dot(cross(inst.r2.xyz, inst.r0.xyz), c.cone.xyz),
                               dot(cross(inst.r0.xyz, inst.r1.xyz), c.cone.xyz)));
    if (dot(at, axis) >= c.cone.w * length(at) + radius) { return; }
  }
  // Behind near ground and buildings. The steps before asked for ground with 2 m to spare, and for copies and plants
  // as a whole. Here each cluster is asked for by itself, and has room to move only if a shader moves it.
  if (ws_hidden(at, radius) || ws_points_hidden(c, inst, base, placed.material >> 16u, room)) {
    atomicAdd(&ws_lists.hidden[0], 1u);
    atomicAdd(&ws_lists.hidden[1], triangles);
    return;
  }
  // Past the blend its own shader would do nothing, so the cheap baked one draws it. But what one sees
  // through is drawn in the order of the lists, and a sheet must not be on one with half of its clusters
  // and on another with the rest. So there the whole zone changes, once it is no neighbour any more.
  // What its shader cuts out by a picture stays there too: the baked one would draw whole squares.
  let beside = all(abs(ws_home(inst) - ws_frame.cam_cell.xy) <= vec2i(1));
  if (placed.bits == FROM_TABLE && !baked && length(at) - radius > ws_frame.blend.y && (c.flags & CUT_OUT) == 0u
      && !(beside && (c.flags & SEE_THROUGH) != 0u)) {
    // One whose look keeps its picture goes on wearing it there, as the painted shapes beside it do.
    let wears = own_far != 0u && ws_frame.soft.w >= 0.0 && length(at) - radius < FAR_LOOK_END;
    bits = (bits & ~0x3ff0u) | (select(ws_baked_list(c.flags), own_far, wears) << 4u);
  }

  // On the way over both looks are in each pixel. A shader that knows both costs more even where it shows one, so it
  // draws only the clusters that reach into the way: `BAND` in wgsl.rs.
  let far_side = length(at) + radius;
  if (own_far != 0u && own_band != 0u && ws_frame.soft.w >= 0.0 && length(at) - radius <= ws_frame.blend.y
      && far_side > ws_frame.blend.y * 0.9) {
    bits = (bits & ~0x3ff0u) | (own_band << 4u);
  }

  // For the picture of what the sun sees the shape is enough.
  if (far_list != 0u && ws_frame.soft.w >= 0.0 && length(at) - radius < FAR_LOOK_END) { bits = far_list << 4u; }

  var near = vec2u(0u);
  if ((c.flags & UNLIT) == 0u && ws_frame.soft.w >= 0.0) {   // the shadow picture has no use for lamps
    var n = 0u;
    for (var i = 0u; i < min(lamps, 255u) && n < 8u; i++) {
      let lamp = ws_lamps[(lamps_at + i) * 4u];
      let away = lamp.xyz - stands;
      if (dot(away, away) < (lamp.w + radius) * (lamp.w + radius)) {
        near[n >> 2u] |= (i + 1u) << ((n & 3u) * 8u);
        n++;
      }
    }
  }

  let mine = WARM_CLUSTERS + atomicAdd(&ws_lists.seen, 1u);
  if (mine >= arrayLength(&ws_seen)) { atomicAdd(&ws_lists.lost, 1u); return; }
  if ((c.flags & SEE_THROUGH) == 0u) { bits |= ws_list_step(length(at) - radius) << 12u; }
  let list = (bits >> 4u) & 0xffu;
  atomicAdd(&ws_lists.rows[list], triangles * 3u);
  atomicAdd(&ws_lists.steps[ws_step_of(bits)], triangles * 3u);
  let key = ws_key(placed.cluster, inst);
  var place = KEYED | (key >> 9u);
  if (beside && (c.flags & BLENDED) != 0u) {
    let sheet = atomicAdd(&ws_lists.sheets, 1u);
    if (sheet < SHEETS) {
      let far = length(at);
      atomicAdd(&ws_lists.rings[ws_ring(far)], 1u);
      ws_lists.sheet[sheet] = Sheet(far, key, list | (triangles << 16u), NONE);
      place = sheet + 1u;
    }
  }
  let tie = ws_tie(placed.cluster, c.material, inst.seed) | (place << 8u);
  ws_seen[mine] = SeenRow(placed.cluster, placed.instance, material | (placed.material & 0xffff0000u), bits, near, lamps_at, tie);
}
