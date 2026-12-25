// How high water is drawn that its zone's own shader moves. The solid world and the pages know only its calm height, so
// this is put behind the module of the group that draws it (`heave_code` in hero.rs), whose vertex stage says where three
// corners are now. Between `find` and `keep` of hero_light.wgsl, for the one cluster that `find` came upon.
@group(1) @binding(0) var<storage, read_write> heave_found: array<atomic<u32>, 13>;   // `Found`
@group(1) @binding(1) var<uniform> heave_hero: array<vec4f, 6>;   // the first rows of `HeroRow`: at, rel, .. place

const HEAVE_WET = 11u;
const HEAVE_WAVES = 12u;

fn heave_across(a: vec2f, b: vec2f) -> f32 { return a.x * b.y - a.y * b.x; }

@compute @workgroup_size(1) fn heave() {
  let wet = atomicLoad(&heave_found[HEAVE_WET]);
  if (wet == NONE) { return; }
  let id = wet & 0x7ffffu;
  let seen = ws_seen[id];
  // Some frames ago the water here was on the list that this module draws. Now it may be another one.
  let list = bitcast<vec4u>(heave_hero[5]).z;
  if ((seen.bits & 8u) == 0u || ((seen.bits >> 4u) & 0x3ffu) + 1u != list) { return; }
  let c = ws_cluster(seen.cluster);
  let inst = ws_instances[seen.instance];
  let cell = vec2f(ws_home(inst) - ws_frame.cam_cell.xy) * CELL;
  let base = vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz - heave_hero[1].xyz;
  // The triangle around the feet, as it lies at rest.
  var best = -0.05;
  var tri = 0u;
  for (var t = 0u; t < min(c.triangles, 96u); t++) {
    let one = ws_pages[c.triangles_at + t];
    var q: array<vec2f, 3>;
    for (var k = 0u; k < 3u; k++) {
      let local = vec4f(c.origin + ws_point(c.points_at + ((one >> (8u * k)) & 63u) * 5u).pos * c.step, 1.0);
      q[k] = vec2f(dot(inst.r0, local), dot(inst.r2, local)) + base.xz;
    }
    let area = heave_across(q[1] - q[0], q[2] - q[0]);
    if (abs(area) < 1e-7) { continue; }
    let u = heave_across(-q[0], q[2] - q[0]) / area;
    let v = heave_across(q[1] - q[0], -q[0]) / area;
    let inside = min(min(u, v), 1.0 - u - v);
    if (inside > best) { best = inside; tri = one + 1u; }
  }
  if (tri == 0u) { return; }
  tri -= 1u;
  var p: array<vec3f, 3>;
  for (var k = 0u; k < 3u; k++) { p[k] = -vs((id << 6u) | ((tri >> (8u * k)) & 63u)).to_eye - heave_hero[1].xyz; }
  let q = p[1] - p[0];
  let r = p[2] - p[0];
  let area = heave_across(q.xz, r.xz);
  if (abs(area) < 1e-7) { return; }
  let u = heave_across(-p[0].xz, r.xz) / area;
  let v = heave_across(q.xz, -p[0].xz) / area;
  atomicStore(&heave_found[HEAVE_WAVES], bitcast<u32>(p[0].y + q.y * u + r.y * v));
}
