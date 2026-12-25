// `share` gives each draw list its part of the index buffer, now that their sizes are known.
struct DrawArgs { count: u32, instances: u32, first: u32, base: u32, first_instance: u32 }
const LISTS = 253u;   // the last three rows of the draws are notes for the CPU

@group(0) @binding(3) var<storage, read_write> ws_lists: Lists;
@group(0) @binding(4) var<storage, read_write> ws_args: array<DrawArgs>;
@group(0) @binding(5) var<storage, read_write> ws_fill_next: Steps;
@group(0) @binding(6) var<storage, read> ws_clusters_done: array<u32, 8>;
@group(0) @binding(7) var<storage, read> ws_spots_done: array<u32, 8>;
@group(0) @binding(8) var<storage, read> ws_chores_done: array<u32, 8>;

@compute @workgroup_size(1)
fn share() {
  // The last few indices belong to the hidden first draws.
  let room = INDICES - WARM_CLUSTERS * 3u;
  var first = 0u;
  var lost = atomicLoad(&ws_lists.lost) + ws_clusters_done[5] + ws_spots_done[5] + ws_chores_done[5];
  for (var i = 0u; i < LISTS; i++) {
    var count = atomicLoad(&ws_lists.rows[i]);
    if (first + count > room) {
      lost += (first + count - room) / 3u;
      count = room - first;
    }
    ws_args[i] = DrawArgs(count, 1u, first, 0u, 0u);
    atomicStore(&ws_lists.rows[i], first);
    var next = first;
    for (var k = i * STEPS; k < (i + 1u) * STEPS; k++) { next += atomicExchange(&ws_lists.steps[k], next); }
    first += count;
  }
  // The nearest sheets get an order, whole rings of them.
  var ring = 0u;
  for (var sheets = 0u; ring < RINGS; ring++) {
    sheets += atomicLoad(&ws_lists.rings[ring]);
    if (sheets > IN_ORDER) { break; }
  }
  ws_lists.rings_in_order = ring;
  let seen = min(atomicLoad(&ws_lists.seen), SEEN - WARM_CLUSTERS);
  // More workgroups than fit in one row, so they come in rows of FILL_ROW.
  let groups = (seen + 3u) / 4u;
  atomicStore(&ws_fill_next.x, min(groups, FILL_ROW));
  ws_fill_next.y = (groups + FILL_ROW - 1u) / FILL_ROW;
  ws_args[LISTS] = DrawArgs(ws_clusters_done[6], ws_clusters_done[7], ws_chores_done[7], 0u, ws_spots_done[6]);
  ws_args[LISTS + 1u] = DrawArgs(ws_spots_done[3], atomicLoad(&ws_lists.seen), lost, ws_clusters_done[3], ws_chores_done[4]);
  ws_args[LISTS + 2u] = DrawArgs(atomicLoad(&ws_lists.hidden[0]), atomicLoad(&ws_lists.hidden[1]), 0u, 0u, 0u);
}
