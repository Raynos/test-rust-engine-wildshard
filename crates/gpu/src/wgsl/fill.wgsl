// One workgroup writes the triangles of four seen clusters into their lists, 32 threads to each.
@group(0) @binding(3) var<storage, read_write> ws_lists: Lists;
@group(0) @binding(4) var<storage, read> ws_seen: array<SeenRow>;
@group(0) @binding(5) var<storage, read_write> ws_indices: array<u32>;
var<workgroup> wg_at: array<u32, 4>;

@compute @workgroup_size(128)
fn fill(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) thread: u32) {
  let which = thread >> 5u;
  let me = thread & 31u;
  let id = (wg.y * FILL_ROW + wg.x) * 4u + which + WARM_CLUSTERS;
  let seen = ws_seen[id];
  let c = ws_cluster(seen.cluster);
  // The last group may have less than four to do.
  let triangles = select(0u, min(c.triangles, 96u), id < WARM_CLUSTERS + atomicLoad(&ws_lists.seen));
  let sheet = seen.tie >> 8u;
  if (me == 0u && triangles > 0u) {
    var place = NONE;
    if (sheet > 0u) { place = ws_lists.sheet[sheet - 1u].start; }
    if (place == NONE) { place = atomicAdd(&ws_lists.rows[(seen.bits >> 4u) & 0x3ffu], triangles * 3u); }
    wg_at[which] = place;
  }
  workgroupBarrier();
  let start = wg_at[which];
  if (start > INDICES || start + triangles * 3u > INDICES - WARM_CLUSTERS * 3u) { return; }
  for (var t = me; t < triangles; t += 32u) {
    let tri = ws_pages[c.triangles_at + t];
    let o = start + t * 3u;
    ws_indices[o] = (id << 6u) | (tri & 63u);
    ws_indices[o + 1u] = (id << 6u) | ((tri >> 8u) & 63u);
    ws_indices[o + 2u] = (id << 6u) | ((tri >> 16u) & 63u);
  }
}
