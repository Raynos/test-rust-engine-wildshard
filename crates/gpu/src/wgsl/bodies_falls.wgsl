// What the shadows of bodies fall on. It follows hero_crowd_steps.wgsl and bodies_sun.wgsl.

// An indirect draw, and then four words for each triangle: its corners, and whose shadows.
struct LivingFalls { corners: atomic<u32>, copies: u32, first: u32, first_copy: u32, list: array<u32> }
@group(1) @binding(10) var<storage, read_write> living_falls_on: LivingFalls;

@compute @workgroup_size(1)
fn living_none() {
  atomicStore(&living_falls_on.corners, 0u);
  living_falls_on.copies = 1u;
}

@compute @workgroup_size(4)
fn living_falls(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) thread: u32) {
  let id = (wg.y * FILL_ROW + wg.x) * 4u + thread + WARM_CLUSTERS;
  if (id >= min(WARM_CLUSTERS + ws_lists.seen, arrayLength(&ws_seen))) { return; }
  let seen = ws_seen[id];
  // As below, but before it is opened: of all that is in sight most is farther away than any shadow of theirs.
  if (ws_begins(seen.bits) > SUN_FAR) { return; }
  if ((seen.bits & 0x8008u) != 0u || (ws_pages[seen.cluster + 15u] & NOT_SOLID) != 0u) { return; }
  let c = ws_cluster(seen.cluster);
  let inst = ws_instances[seen.instance];
  let base = hero_base(inst);
  let centre = vec4f(c.center, 1.0);
  let away = vec3f(dot(inst.r0, centre), dot(inst.r1, centre), dot(inst.r2, centre)) + base;
  let sx = vec3f(inst.r0.x, inst.r1.x, inst.r2.x);
  let sy = vec3f(inst.r0.y, inst.r1.y, inst.r2.y);
  let sz = vec3f(inst.r0.z, inst.r1.z, inst.r2.z);
  let radius = c.radius * sqrt(max(dot(sx, sx), max(dot(sy, sy), dot(sz, sz))));
  if (length(away) - radius > SUN_FAR) { return; }
  var near = 0u;
  for (var k = 0u; k < min(living_suns.many.x, SUNS); k++) {
    let s = living_in_sun(k, away);
    let more = radius / (SUN_WIDE * living_suns.to[k].w);
    let before = SUN_BEFORE * living_suns.to[k].w;
    if (max(abs(s.x), abs(s.y)) < 1.0 + more && s.z > -before - radius && s.z < HERO_LONG + radius) { near |= 1u << k; }
  }
  if (near == 0u) { return; }
  let weight = f32(seen.material >> 16u) / 65535.0;
  for (var t = 0u; t < min(c.triangles, 96u); t++) {
    let tri = ws_tri(c, t);
    let p = hero_corner(c, tri & 63u, weight, inst, base);
    let q = hero_corner(c, (tri >> 8u) & 63u, weight, inst, base);
    let r = hero_corner(c, (tri >> 16u) & 63u, weight, inst, base);
    // As in `find` of hero_light.wgsl: a back that the world doesn't draw takes no shadow. Here all counts from the camera.
    if ((c.flags & DOUBLE_SIDED) == 0u && dot(cross(q.pos - p.pos, r.pos - p.pos), p.pos) >= 0.0) { continue; }
    var whose = 0u;
    for (var left = near; left != 0u; left &= left - 1u) {
      let k = firstTrailingBit(left);
      if (dot(p.nrm + q.nrm + r.nrm, living_suns.to[k].xyz) <= 0.0) { continue; }
      let a = living_in_sun(k, p.pos);
      let b = living_in_sun(k, q.pos);
      let d = living_in_sun(k, r.pos);
      let low = min(a, min(b, d));
      let high = max(a, max(b, d));
      if (all(low < vec3f(1.0, 1.0, HERO_LONG)) && all(high > vec3f(-1.0, -1.0, -SUN_BEFORE * living_suns.to[k].w))) { whose |= 1u << k; }
    }
    if (whose == 0u) { continue; }
    let at = atomicAdd(&living_falls_on.corners, 3u) / 3u * 4u;
    if (at + 4u > arrayLength(&living_falls_on.list)) { continue; }
    living_falls_on.list[at] = (id << 6u) | (tri & 63u);
    living_falls_on.list[at + 1u] = (id << 6u) | ((tri >> 8u) & 63u);
    living_falls_on.list[at + 2u] = (id << 6u) | ((tri >> 16u) & 63u);
    living_falls_on.list[at + 3u] = whose;
  }
}
