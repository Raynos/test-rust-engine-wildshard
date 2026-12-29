// The order in which a list draws its clusters, the same in every picture. The card's workers list what is seen
// in another order each time. Where two surfaces are equally far, the one drawn first shows, and light that is
// added up is rounded in the order it comes. So single pixels in leaves flickered while nothing moved.
//
// Each cluster has a key that stays the same: `ws_key` in cull.wgsl. `share` gives every step of a list a row of
// buckets, about one for each cluster. `order` puts each cluster in the bucket its key says, and buckets that come
// later have larger keys. `sums` adds up what lies before each 32 buckets, and `fill` counts the rest.
struct Order {
  triangles: array<atomic<u32>, BUCKETS>,
  first: array<atomic<u32>, BUCKETS>,         // the last cluster that came in, 0 for none
  before: array<atomic<u32>, BUCKETS / 32u>,  // the triangles in each 32 buckets, then in all before them
  next: array<u32>,                           // for each cluster the one that came before it, and its own triangles << 20
}
@group(0) @binding(3) var<storage, read_write> ws_lists: Lists;
@group(0) @binding(4) var<storage, read> ws_seen: array<SeenRow>;
@group(0) @binding(5) var<storage, read_write> ws_order: Order;

@compute @workgroup_size(64)
fn order(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < ws_lists.already || id.x >= min(atomicLoad(&ws_lists.seen), SEEN - WARM_CLUSTERS)) { return; }
  let mine = id.x + WARM_CLUSTERS;
  let seen = ws_seen[mine];
  let triangles = min(ws_cluster(seen.cluster).triangles, 96u);
  let key = ws_key_now(seen.tie);
  let bucket = ws_bucket(seen.bits, key);
  atomicAdd(&ws_order.triangles[bucket], triangles);
  atomicAdd(&ws_order.before[bucket >> 5u], triangles);
  if (key != 0u) { ws_order.next[mine] = atomicExchange(&ws_order.first[bucket], mine) | (triangles << 20u); }
}
