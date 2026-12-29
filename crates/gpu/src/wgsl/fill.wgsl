// One workgroup writes the triangles of four seen clusters into their lists, 32 threads to each.
struct Order {
  triangles: array<u32, BUCKETS>, first: array<u32, BUCKETS>, before: array<u32, BUCKETS / 32u>, next: array<u32>,
}
@group(0) @binding(3) var<storage, read_write> ws_lists: Lists;
@group(0) @binding(4) var<storage, read> ws_seen: array<SeenRow>;
@group(0) @binding(5) var<storage, read_write> ws_indices: array<u32>;
@group(0) @binding(6) var<storage, read> ws_order: Order;
@group(0) @binding(7) var<storage, read> ws_instances: array<InstanceRow>;
var<workgroup> wg_before: array<atomic<u32>, 4>;   // the triangles before its own

// Of two with the same key, does `a` come first? A copy has a number of 16 bits, so now and then two that stand
// beside each other share it. Then it goes by where they stand, and by their place in the file.
fn ws_comes_first(a: u32, b: u32) -> bool {
  let ones = array<u32, 2>(a, b);
  var words: array<array<u32, 4>, 2>;
  for (var i = 0u; i < 2u; i++) {
    let seen = ws_seen[ones[i]];
    let inst = ws_instances[seen.instance];
    words[i] = array<u32, 4>(bitcast<u32>(inst.r0.w), bitcast<u32>(inst.r2.w), bitcast<u32>(inst.r1.w), seen.cluster);
  }
  for (var k = 0u; k < 4u; k++) {
    if (words[0][k] != words[1][k]) { return words[0][k] < words[1][k]; }
  }
  return a < b;
}

@compute @workgroup_size(128)
fn fill(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) thread: u32) {
  let which = thread >> 5u;
  let me = thread & 31u;
  let id = (wg.y * FILL_ROW + wg.x) * 4u + which + WARM_CLUSTERS;
  let seen = ws_seen[id];
  let c = ws_cluster(seen.cluster);
  // The last group may have less than four to do, and what the first pass has drawn is done.
  let due = id >= WARM_CLUSTERS + ws_lists.already && id < WARM_CLUSTERS + atomicLoad(&ws_lists.seen);
  let triangles = select(0u, min(c.triangles, 96u), due);
  var key = 0u;
  // The shadow picture has only depth, so there each takes the next free place in its list.
  let any_order = ws_frame.soft.w < 0.0;
  if (any_order && me == 0u && triangles > 0u) {
    atomicStore(&wg_before[which], atomicAdd(&ws_lists.rows[(seen.bits >> 4u) & 0xffu], triangles * 3u) / 3u);
  }
  if (triangles > 0u && !any_order) {
    key = ws_key_now(seen.tie);
    if (key != 0u) {
      // In front of it: all before these 32 buckets, those of the 32 before its own, and in that the smaller keys.
      let bucket = ws_bucket(seen.bits, key);
      let one = (bucket & ~31u) + me;
      var before = 0u;
      if (one < bucket) { before = ws_order.triangles[one]; }
      if (me == 0u) {
        before += ws_order.before[bucket >> 5u];
        var other = ws_order.first[bucket];
        while (other != 0u) {
          let link = ws_order.next[other];
          if (other == id) { other = link & 0xfffffu; continue; }
          let its = ws_key_now(ws_seen[other].tie);
          if (its < key || (its == key && ws_comes_first(other, id))) { before += link >> 20u; }
          other = link & 0xfffffu;
        }
      }
      if (before > 0u) { atomicAdd(&wg_before[which], before); }
    }
  }
  workgroupBarrier();
  var start = atomicLoad(&wg_before[which]) * 3u;
  if (triangles > 0u && key == 0u && !any_order) { start = ws_lists.sheet[(seen.tie >> 8u) - 1u].start; }
  if (start > INDICES || start + triangles * 3u > INDICES - WARM_CLUSTERS * 3u) { return; }
  for (var t = me; t < triangles; t += 32u) {
    let tri = ws_pages[c.triangles_at + t];
    let o = start + t * 3u;
    ws_indices[o] = (id << 6u) | (tri & 63u);
    ws_indices[o + 1u] = (id << 6u) | ((tri >> 8u) & 63u);
    ws_indices[o + 2u] = (id << 6u) | ((tri >> 16u) & 63u);
  }
}
