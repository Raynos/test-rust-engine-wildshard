// From the triangles in each 32 buckets to those in all before them: see order.wgsl.
@group(0) @binding(3) var<storage, read_write> ws_order: array<u32>;
const BEFORE = 2u * BUCKETS;   // where `Order::before` starts
const EACH = BUCKETS / 32u / 128u;
var<workgroup> wg_sums: array<u32, 128>;

@compute @workgroup_size(128)
fn sums(@builtin(local_invocation_index) thread: u32) {
  let mine = BEFORE + thread * EACH;
  var sum = 0u;
  for (var i = 0u; i < EACH; i++) { sum += ws_order[mine + i]; }
  wg_sums[thread] = sum;
  workgroupBarrier();
  var next = 0u;
  for (var i = 0u; i < thread; i++) { next += wg_sums[i]; }
  for (var i = 0u; i < EACH; i++) {
    let own = ws_order[mine + i];
    ws_order[mine + i] = next;
    next += own;
  }
}
