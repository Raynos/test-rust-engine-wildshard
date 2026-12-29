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
const ASKS = true;   // what hides it
// In the table of materials only, `PlacedRow::ENDS`: nothing of it is drawn where its own look has begun to end.
const ENDS = 0x1000000u;
const FAR_LOOK = 256u;
// How rough a cluster's painted look is: `format::far::finish`. Loose leaves only say matt.
fn ws_finish_of(flags: u32) -> u32 {
  return select((flags >> 9u) & 31u, select(0u, 31u, (flags & 0x4000u) != 0u), (flags & LOOSE) != 0u);
}
const FAR_LOOK_END = 1100.0;   // FAR_LOOK_ENDS.y in shade.wgsl
fn ws_baked_list(flags: u32) -> u32 {
  var variant = select(0u, 1u, (flags & CUT_OUT) != 0u);
  variant = select(variant, 2u, (flags & 16u) != 0u);
  variant = select(variant, 3u, (flags & 32u) != 0u);
  return ws_tables[variant + select(0u, 4u, (flags & DOUBLE_SIDED) != 0u)];
}

// The number of a cluster in its file, and of the copy.
fn ws_name(at: u32, seed: f32) -> u32 {
  let page = ws_page_of(at);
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
  let page = ws_page_of(at);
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

@compute @workgroup_size(64)
fn cull(@builtin(global_invocation_id) id: vec3u) {
  //@begin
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
  var kept_list = 0u;   // the same for one that still has its own material
  var ends = false;     // its thing ends where its own look does
  var hazed = false;    // its zone has a haze of its own, so all that is far there is on that list
  var by_near = false;  // it wears its near shader at any distance: `CellRow::BY_NEAR`
  if (bits == FROM_TABLE) {
    let cell = ws_cell_row(material);
    lamps_at = cell.lamps;
    lamps = cell.lamp_count;
    hazed = (cell.open & 4u) != 0u;
    let whole = (c.flags & (LOOSE | DOUBLE_SIDED | SEE_THROUGH | CUT_OUT)) == 0u;
    let listed = (cell.open & 8u) == 0u;
    let kept = ws_far_list(cell) - 1u;
    by_near = !listed && whole && select(c.material == kept, (c.flags & FAR_LOOK) != 0u, baked);
    // The zone's pipeline for this has one side, and no holes.
    if (listed && baked && ((c.flags | select(0u, FAR_LOOK, hazed)) & (FAR_LOOK | LOOSE | DOUBLE_SIDED | SEE_THROUGH | CUT_OUT)) == FAR_LOOK) { far_list = ws_far_list(cell); }
    baked = (baked && !by_near) || cell.materials == NONE;
    if (listed && whole) { kept_list = ws_far_list(cell); }
    if (baked) {
      bits = (ws_baked_list(c.flags) << 4u) | select(0u, 0x800000u, (c.flags & CUT_OUT) != 0u);
      material = 0u;
    } else {
      material = cell.materials + select(c.material, kept, by_near);
      bits = ws_tables[8u + material];
      ends = (bits & ENDS) != 0u;
      bits &= ~ENDS;
      // Past the blend this one goes there too, though its own file has not made it painted yet.
      if ((bits & KEEPS) != 0u) { far_list = kept_list; }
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
  // Its shader has sunk it by then, and the painted look would show it where it was.
  if (ends && length(at) - c.radius * grow >= ws_frame.blend.x) { return; }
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
  //@first
  if (ASKS && (ws_hidden(at, radius) || ws_points_hidden(c, inst, base, placed.material >> 16u, room))) {
    atomicAdd(&ws_lists.hidden[0], 1u);
    atomicAdd(&ws_lists.hidden[1], triangles);
    return;
  }
  //@second
  // Past the blend its own shader would do nothing, so the cheap baked one draws it. But what one sees
  // through is drawn in the order of the lists, and a sheet must not be on one with half of its clusters
  // and on another with the rest. So there the whole zone changes, once it is no neighbour any more.
  // What its shader cuts out by a picture stays there too: the baked one would draw whole squares.
  let beside = all(abs(ws_home(inst) - ws_frame.cam_cell.xy) <= vec2i(1));
  // So does what has two sides in a zone with a haze of its own: the baked one for that knows only the common fog.
  if (placed.bits == FROM_TABLE && !baked && !by_near && length(at) - radius > ws_frame.blend.y && (c.flags & CUT_OUT) == 0u
      && !(hazed && (c.flags & DOUBLE_SIDED) != 0u)
      && !(beside && (c.flags & SEE_THROUGH) != 0u)) {
    // A wall so large and flat that its coarser shape waits for long goes on with its picture meanwhile.
    if ((bits & KEEPS) != 0u || hazed) { far_list = kept_list; }
    bits = (bits & ~0x3ff0u) | (ws_baked_list(c.flags) << 4u);
    baked = true;
  }

  // For the picture of what the sun sees the shape is enough.
  if (baked && far_list != 0u && ws_frame.soft.w >= 0.0 && (hazed || length(at) - radius < FAR_LOOK_END)) {
    bits = (bits & select(KEEPS, ~0x3ff0u, hazed)) | (far_list << 4u);
  }

  var near = vec3u(0u);
  if ((c.flags & UNLIT) == 0u && ws_frame.soft.w >= 0.0) {   // the shadow picture has no use for lamps
    var n = 0u;
    // The first eight of all that reach it, as the cook reckons too: `format::zone::light::lamps_shown`.
    // The nearest eight would need every such zone cooked anew, for a jump of at most 12 of 255 in one with 240 lamps.
    var last = lamps;
    for (var i = 0u; i < last && n < 8u; i++) {
      let lamp = ws_lamps[(lamps_at + i) * 4u];
      let away = lamp.xyz - stands;
      if (dot(away, away) < (lamp.w + radius) * (lamp.w + radius)) {
        if (n == 0u) {
          near.z = lamps_at + i + 1u;
          last = min(lamps, i + LAMPS_AHEAD + 1u);
        } else {
          near |= ws_lamp_put(n, lamps_at + i + 1u - (near.z & 0x3fffu));
        }
        n++;
      }
    }
  }

  //@drawn
  let mine = WARM_CLUSTERS + atomicAdd(&ws_lists.seen, 1u);
  if (mine >= arrayLength(&ws_seen)) { atomicAdd(&ws_lists.lost, 1u); return; }
  if ((c.flags & SEE_THROUGH) == 0u) { bits |= ws_list_step(length(at) - radius) << 12u; }
  // How it is finished goes in the bits that nothing else has, and `ws_bits` puts them together again. Only here, since the
  // far looks above write the whole row anew. The step for trunks doesn't write it: what it draws is depth, without a colour.
  let finish = ws_finish_of(c.flags);
  bits |= ((finish & 7u) << 24u) | ((finish >> 3u) << 30u);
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
  ws_seen[mine] = SeenRow(placed.cluster, placed.instance, material | (placed.material & 0xffff0000u), bits, near.xy, near.z, tie);
}
