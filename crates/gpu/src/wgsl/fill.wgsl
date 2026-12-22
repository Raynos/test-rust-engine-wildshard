// One workgroup writes one seen cluster's triangles into its list.
@group(0) @binding(3) var<storage, read_write> ws_lists: Lists;
@group(0) @binding(4) var<storage, read> ws_seen: array<SeenRow>;
@group(0) @binding(5) var<storage, read_write> ws_indices: array<u32>;
var<workgroup> wg_at: u32;

@compute @workgroup_size(32)
fn fill(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) me: u32) {
  let id = wg.x + WARM_CLUSTERS;
  let seen = ws_seen[id];
  let c = ws_cluster(seen.cluster);
  let triangles = min(c.triangles, 96u);
  if (me == 0u) { wg_at = atomicAdd(&ws_lists.rows[(seen.bits >> 4u) & 0x3ffu], triangles * 3u); }
  let start = workgroupUniformLoad(&wg_at);
  if (start + triangles * 3u > INDICES - WARM_CLUSTERS * 3u) { return; }
  for (var t = me; t < triangles; t += 32u) {
    let tri = ws_pages[c.triangles_at + t];
    let o = start + t * 3u;
    ws_indices[o] = (id << 6u) | (tri & 63u);
    ws_indices[o + 1u] = (id << 6u) | ((tri >> 8u) & 63u);
    ws_indices[o + 2u] = (id << 6u) | ((tri >> 16u) & 63u);
  }
}
