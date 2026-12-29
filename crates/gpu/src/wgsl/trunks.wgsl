// The second round of hiders: of what is placed, copies of models too, what is solid, near and large on the screen.
// Each is drawn by the vertex shader the picture itself uses, so it stands, sways and slides exactly as there.
struct HideDraw { count: atomic<u32>, instances: u32, first: u32, base: u32, first_instance: u32 }
struct Hide {
  // Two to each slot, for large ones and for the rest: or many thin trunks would take the room of a thick one.
  draws: array<HideDraw, HIDE_DRAWS>, taken: array<atomic<u32>, HIDE_DRAWS>,
  asked: atomic<u32>,   // how many there were, for the reports
  // The least radius as a share of half the screen's height, that of a large one, and the furthest in metres.
  limits: vec4f,
  // For each draw list the slot of its shader + 1. Slot 0 is for all that no shader moves.
  slot_of: array<u32, 256>,
}
@group(0) @binding(3) var<storage, read> ws_placed: array<PlacedRow>;
@group(0) @binding(4) var<storage, read> ws_tables: array<u32>;
@group(0) @binding(5) var<storage, read> ws_instances: array<InstanceRow>;
@group(0) @binding(6) var<storage, read> ws_clusters_done: array<u32, 8>;
@group(0) @binding(7) var<storage, read_write> ws_stand: array<SeenRow>;
@group(0) @binding(8) var<storage, read_write> ws_stand_indices: array<u32>;
@group(0) @binding(9) var<storage, read_write> ws_hide: Hide;

// In the table of materials only, `PlacedRow::ENDS`: nothing of it is drawn where its own look has begun to end.
const ENDS = 0x1000000u;

@compute @workgroup_size(64)
fn trunks(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= min(ws_clusters_done[3], arrayLength(&ws_placed))) { return; }
  let placed = ws_placed[id.x];
  if (placed.bits != FROM_TABLE) { return; }
  let c = ws_cluster(placed.cluster);
  if ((c.flags & (DOUBLE_SIDED | 56u)) != 0u || c.triangles == 0u) { return; }   // cut out, blended or added
  let inst = ws_instances[placed.instance];
  let centre = vec4f(c.center, 1.0);
  let cell = vec2f(ws_home(inst) - ws_frame.cam_cell.xy) * CELL;
  let at = vec3f(dot(inst.r0, centre), dot(inst.r1, centre), dot(inst.r2, centre)) + vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz;
  let sx = vec3f(inst.r0.x, inst.r1.x, inst.r2.x);
  let sy = vec3f(inst.r0.y, inst.r1.y, inst.r2.y);
  let sz = vec3f(inst.r0.z, inst.r1.z, inst.r2.z);
  let radius = c.radius * sqrt(max(dot(sx, sx), max(dot(sy, sy), dot(sz, sz))));
  if (length(at) - radius > ws_hide.limits.z) { return; }
  let one = length(ws_frame.up.xyz) * max(dot(at, ws_frame.forward.xyz), 1e-3);
  if (radius < ws_hide.limits.x * one) { return; }
  if (!ws_ball_in_view(at, radius)) { return; }

  let zone = ws_cell_row(placed.material & 0xffffu);
  var bits = 0u;
  var material = 0u;
  var slot = 0u;
  if (c.material != BAKED && zone.materials != NONE) {
    material = zone.materials + c.material;
    bits = ws_tables[8u + material];
    if ((bits & ENDS) != 0u && length(at) - radius >= ws_frame.blend.x) { return; }
    bits &= ~ENDS;
    // Past the blend nothing moves: see `keep` in entry.wgsl.
    if ((bits & 8u) != 0u && length(at) - radius < ws_frame.blend.y) {
      let own = ws_hide.slot_of[(bits >> 4u) & 0xffu];
      if (own == 0u) { return; }
      slot = own - 1u;
    } else { bits &= ~15u; }
  }
  slot = slot * 2u + select(1u, 0u, radius >= ws_hide.limits.y * one);
  atomicAdd(&ws_hide.asked, 1u);
  let mine = atomicAdd(&ws_hide.taken[slot], 1u);
  if (mine >= HIDE_ROOM) { return; }
  let place = slot * HIDE_ROOM + mine;
  let row = WARM_CLUSTERS + place;
  ws_stand[row] = SeenRow(placed.cluster, placed.instance, material | (placed.material & 0xffff0000u), bits, vec2u(0u), 0u, 0u);
  let triangles = min(c.triangles, 96u);
  for (var t = 0u; t < 96u; t++) {
    // What it lacks in triangles are points.
    var tri = 0u;
    if (t < triangles) { tri = ws_pages[c.triangles_at + t]; }
    let o = (place * 96u + t) * 3u;
    ws_stand_indices[o] = (row << 6u) | (tri & 63u);
    ws_stand_indices[o + 1u] = (row << 6u) | ((tri >> 8u) & 63u);
    ws_stand_indices[o + 2u] = (row << 6u) | ((tri >> 16u) & 63u);
  }
  atomicAdd(&ws_hide.draws[slot].count, 288u);
}
