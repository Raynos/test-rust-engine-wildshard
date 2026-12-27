// How high water is drawn that its zone's own shader moves. The solid world and the pages know only its calm height, so
// this is put behind the module of the group that draws it (`heave_code` in hero.rs), whose `ws_corner` says where three
// corners are now. Between `find` and `keep` of hero_light.wgsl, for the one cluster that `find` came upon.
@group(1) @binding(0) var<storage, read_write> heave_found: array<atomic<u32>, 14>;   // `Found`
@group(1) @binding(1) var<uniform> heave_hero: array<vec4f, 6>;   // the first rows of `HeroRow`: at, rel, .. place

const HEAVE_WET = 11u;
const HEAVE_TRI = 12u;
const HEAVE_WAVES = 13u;

fn heave_across(a: vec2f, b: vec2f) -> f32 { return a.x * b.y - a.y * b.x; }

@compute @workgroup_size(1) fn heave() {
  let wet = atomicLoad(&heave_found[HEAVE_WET]);
  if (wet == NONE) { return; }
  let id = ((wet & 127u) << 12u) | ((wet >> 7u) & 0xfffu);   // `hero_wet`
  let seen = ws_seen[id];
  // Some frames ago the water here was on the list that this module draws. Now it may be another one.
  let list = bitcast<vec4u>(heave_hero[5]).z;
  if ((seen.bits & 8u) == 0u || ((seen.bits >> 4u) & 0x3ffu) + 1u != list) { return; }
  // Two waters equally high there may have left the triangle of the other one. Then this frame does without.
  let which = atomicLoad(&heave_found[HEAVE_TRI]);
  if (((which ^ wet) & 0x7ff80u) != 0u) { return; }
  let c = ws_cluster(seen.cluster);
  let tri = ws_pages[c.triangles_at + (which & 127u)];
  var p: array<vec3f, 3>;
  for (var k = 0u; k < 3u; k++) { p[k] = -ws_corner((id << 6u) | ((tri >> (8u * k)) & 63u)).to_eye - heave_hero[1].xyz; }
  let q = p[1] - p[0];
  let r = p[2] - p[0];
  let area = heave_across(q.xz, r.xz);
  if (abs(area) < 1e-7) { return; }
  let u = heave_across(-p[0].xz, r.xz) / area;
  let v = heave_across(q.xz, -p[0].xz) / area;
  atomicStore(&heave_found[HEAVE_WAVES], bitcast<u32>(p[0].y + q.y * u + r.y * v));
}
