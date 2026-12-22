// One workgroup looks at one placed cluster. If any of it can be seen, its triangles go
// into its group's draw list. A list has room for all its clusters, so it can't overflow.

struct DrawArgs { count: atomic<u32>, instances: u32, first: u32, base: i32, first_instance: u32 }

@group(0) @binding(5) var<storage, read_write> ws_indices: array<u32>;
@group(0) @binding(6) var<storage, read_write> ws_args: array<DrawArgs>;

@group(0) @binding(7) var<uniform> ws_cull: vec4u;   // x = placed clusters

var<workgroup> wg_at: u32;

@compute @workgroup_size(32)
fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) me: u32) {
  let id = wg.x + wg.y * 65535u;
  if (id >= ws_cull.x || id < WARM_CLUSTERS) { return; }
  let placed = ws_placed[id];
  let c = ws_cluster(placed.cluster);
  let triangles = min(c.triangles, 96u);
  if (me == 0u) {
    let inst = ws_instances[placed.instance];
    let centre = vec4f(c.center, 1.0);
    let cell = vec2f(inst.cell - ws_frame.cam_cell.xy) * CELL;
    let at = vec3f(dot(inst.r0, centre), dot(inst.r1, centre), dot(inst.r2, centre))
           + vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz;
    let sx = vec3f(inst.r0.x, inst.r1.x, inst.r2.x);
    let sy = vec3f(inst.r0.y, inst.r1.y, inst.r2.y);
    let sz = vec3f(inst.r0.z, inst.r1.z, inst.r2.z);
    let grow = sqrt(max(dot(sx, sx), max(dot(sy, sy), dot(sz, sz))));
    let radius = c.radius * grow + select(0.0, 2.0, (placed.bits & 8u) != 0u);
    var seen = true;
    for (var i = 0; i < 5; i++) {
      seen = seen && dot(ws_frame.planes[i], vec4f(at, 1.0)) > -radius;
    }
    // Turned away from the eye. The cone doesn't hold for clusters a shader moves.
    if (c.cone.w < 1.0 && (placed.bits & 8u) == 0u) {
      let axis = normalize(vec3f(dot(cross(inst.r1.xyz, inst.r2.xyz), c.cone.xyz),
                                 dot(cross(inst.r2.xyz, inst.r0.xyz), c.cone.xyz),
                                 dot(cross(inst.r0.xyz, inst.r1.xyz), c.cone.xyz)));
      seen = seen && dot(at, axis) < c.cone.w * length(at) + radius;
    }
    let list = (placed.bits >> 4u) & 0x3ffu;
    wg_at = NONE;
    if (seen) {
      wg_at = ws_args[list].first + atomicAdd(&ws_args[list].count, triangles * 3u);
    }
  }
  let start = workgroupUniformLoad(&wg_at);
  if (start == NONE) { return; }
  for (var t = me; t < triangles; t += 32u) {
    let tri = ws_pages[c.triangles_at + t];
    let o = start + t * 3u;
    ws_indices[o] = (id << 6u) | (tri & 63u);
    ws_indices[o + 1u] = (id << 6u) | ((tri >> 8u) & 63u);
    ws_indices[o + 2u] = (id << 6u) | ((tri >> 16u) & 63u);
  }
}
