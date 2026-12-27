// `share` gives each draw list its part of the index buffer, now that their sizes are known, and each step of it
// a row of buckets: see order.wgsl. A thread for each list: one alone would wait for the card's memory a thousand times.
struct DrawArgs { count: u32, instances: u32, first: u32, base: u32, first_instance: u32 }
const LISTS = 253u;   // the last three rows of the draws are notes for the CPU

@group(0) @binding(3) var<storage, read_write> ws_lists: Lists;
@group(0) @binding(4) var<storage, read_write> ws_args: array<DrawArgs>;
@group(0) @binding(5) var<storage, read_write> ws_fill_next: Steps;
@group(0) @binding(6) var<storage, read> ws_clusters_done: array<u32, 8>;
@group(0) @binding(7) var<storage, read> ws_spots_done: array<u32, 8>;
@group(0) @binding(8) var<storage, read> ws_chores_done: array<u32, 8>;

var<workgroup> wg_rows: array<u32, 256>;      // the indices of each list
var<workgroup> wg_buckets: array<u32, 256>;   // how many buckets it has
var<workgroup> wg_rings: array<u32, RINGS>;
var<workgroup> wg_lost: atomic<u32>;
var<workgroup> wg_in_order: atomic<u32>;

@compute @workgroup_size(256)
fn share(@builtin(local_invocation_index) i: u32) {
  let list = i < LISTS;
  if (list) { wg_rows[i] = atomicLoad(&ws_lists.rows[i]); }
  if (i < RINGS) { wg_rings[i] = atomicLoad(&ws_lists.rings[i]); }
  workgroupBarrier();

  // The last few indices belong to the hidden first draws.
  let room = INDICES - WARM_CLUSTERS * 3u;
  let own = wg_rows[i];
  var before = 0u;
  var all = 0u;
  for (var k = 0u; k < LISTS; k++) {
    if (k == i) { before = all; }
    all += wg_rows[k];
  }
  // The nearest sheets get an order, whole rings of them.
  if (i < RINGS) {
    var sheets = 0u;
    for (var k = 0u; k <= i; k++) { sheets += wg_rings[k]; }
    if (sheets <= IN_ORDER) { atomicAdd(&wg_in_order, 1u); }
  }
  // So many indices to a bucket, about one cluster, or more if there are too many.
  let each = max(all / (BUCKETS - 2u * LISTS * STEPS) + 1u, 192u);
  var buckets = vec4u(0u);
  if (list) {
    let first = min(before, room);
    let count = min(own, room - first);
    if (count < own) { atomicAdd(&wg_lost, (own - count) / 3u); }
    ws_args[i] = DrawArgs(count, 1u, first, 0u, 0u);
    atomicStore(&ws_lists.rows[i], first);
    for (var k = 0u; k < STEPS; k++) {
      let indices = atomicLoad(&ws_lists.steps[i * STEPS + k]);
      buckets[k] = select(0u, indices / each + 2u, indices > 0u);
    }
    wg_buckets[i] = buckets.x + buckets.y + buckets.z + buckets.w;
  }
  workgroupBarrier();

  if (list) {
    var bucket = 0u;
    for (var k = 0u; k < i; k++) { bucket += wg_buckets[k]; }
    for (var k = 0u; k < STEPS; k++) {
      atomicStore(&ws_lists.steps[i * STEPS + k], bucket);
      bucket += buckets[k];
    }
    if (i == LISTS - 1u) { atomicStore(&ws_lists.steps[LISTS * STEPS], bucket); }
  }
  if (i > 0u) { return; }
  let lost = atomicLoad(&wg_lost) + atomicLoad(&ws_lists.lost) + ws_clusters_done[5] + ws_spots_done[5] + ws_chores_done[5];
  ws_lists.rings_in_order = atomicLoad(&wg_in_order);
  let seen = min(atomicLoad(&ws_lists.seen), SEEN - WARM_CLUSTERS);
  // More workgroups than fit in one row, so they come in rows of FILL_ROW.
  let groups = (seen + 3u) / 4u;
  atomicStore(&ws_fill_next.x, min(groups, FILL_ROW));
  ws_fill_next.y = (groups + FILL_ROW - 1u) / FILL_ROW;
  // The same three numbers for `order`, which takes 64.
  atomicStore(&ws_fill_next.instances, (seen + 63u) / 64u);
  atomicStore(&ws_fill_next.lost, 1u);
  atomicStore(&ws_fill_next.of_copies, 1u);
  ws_args[LISTS] = DrawArgs(ws_clusters_done[6], ws_clusters_done[7], ws_chores_done[7], 0u, ws_spots_done[6]);
  ws_args[LISTS + 1u] = DrawArgs(max(ws_spots_done[3], ws_spots_done[7]), atomicLoad(&ws_lists.seen), lost, ws_clusters_done[3], ws_chores_done[4]);
  ws_args[LISTS + 2u] = DrawArgs(atomicLoad(&ws_lists.hidden[0]), atomicLoad(&ws_lists.hidden[1]), max(ws_chores_done[3], ws_chores_done[6]), 0u, 0u);
}
