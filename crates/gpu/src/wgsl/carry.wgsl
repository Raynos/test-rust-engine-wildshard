// Every placed zone of a kind shows its movers in the same poses. The page writes them once for the kind, and this
// carries them to each of its zones: `Carry` in rows.rs. A workgroup takes up to 64 movers of one zone.
const AWAY = 5000.0;
struct Carry { first: u32, count: u32, to: u32, space: u32, cell: vec2i, away: vec2u }
@group(0) @binding(3) var<storage, read> ws_poses: array<vec4f>;   // three rows to a pose
@group(0) @binding(4) var<storage, read> ws_carries: array<Carry>;
@group(0) @binding(5) var<storage, read_write> ws_instances: array<InstanceRow>;

@compute @workgroup_size(64)
fn carry(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) i: u32) {
  let c = ws_carries[wg.x];
  if (i >= c.count) { return; }
  let at = (c.first + i) * 3u;
  var up = ws_poses[at + 1u];
  if (((c.away[i >> 5u] >> (i & 31u)) & 1u) == 1u) { up.w -= AWAY; }
  ws_instances[c.to + i] = InstanceRow(ws_poses[at], up, ws_poses[at + 2u], vec4f(1.0), c.cell, c.space, 0.5);
}
