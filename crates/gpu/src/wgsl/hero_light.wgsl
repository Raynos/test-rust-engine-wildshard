// How much of the zone's baked light gets to somebody with bones: what the ground under the feet has.
// `find` looks for that ground among the clusters in view, and for what the body's shadow may fall on.
// `keep` lets what is known of the light follow the ground slowly.
// Nothing of it goes through the CPU. It follows world.wgsl and hero_row.wgsl.
@group(0) @binding(3) var<storage, read> ws_lists: SeenLists;
@group(0) @binding(4) var<storage, read> ws_seen: array<SeenRow>;
@group(0) @binding(5) var<storage, read> ws_instances: array<InstanceRow>;
@group(0) @binding(6) var<storage, read_write> hero_found: Found;
@group(0) @binding(7) var<storage, read_write> hero_light: HeroLight;
@group(0) @binding(8) var<uniform> hero: HeroRow;
@group(0) @binding(9) var<storage, read_write> hero_falls_on: FallsOn;

// `Lists` of cut.wgsl, once it is done.
struct SeenLists { rows: array<u32, 256>, seen: u32, lost: u32 }
// The least of each is the first ground below a point. `light`: how far down, sun << 8, sky.
// `cluster`: how far down, 0 if its lamps are the body's already, then its place in `ws_seen`, which is another in
// every frame: where two clusters meet, the lamps would take turns. `water`: how far up, in millimetres. Under a
// board the highest water counts: how far it is below the most that water may be up.
// `wet`: the same height, coarser, << 19, and that water's place in `ws_seen`, its last 12 bits first. `tri`: that height
// again, those 12 bits, and which triangle of it. So of two waters that meet right here, both name the same one. `waves`: metres from the feet up to where its own shader draws it, as a float: heave.wgsl.
struct Found { light: array<atomic<u32>, POINTS>, cluster: atomic<u32>, water: atomic<u32>, wet: atomic<u32>, tri: atomic<u32>, waves: atomic<u32> }
// The triangles that the shadow may fall on, as an indirect draw and then its corners, as in `fill`.
struct FallsOn { corners: atomic<u32>, copies: u32, first: u32, first_copy: u32, list: array<u32> }

const POINTS = 9u;
const AROUND = 0.7;      // metres from the feet to the outer points
const ABOVE = 0.6;       // the ground may be this far above the feet, and
const DEEP = 8.0;        // is looked for so many metres down from there
// Nothing that counts is so far from the feet: neither ground, nor water, nor a dot of their shadow, which ends `HERO_LONG`
// from their middle.
const LOOKS_ROUND = 24.0;
const SEEN_BITS = 19u;
const OTHER = 1u << SEEN_BITS;
const NOT_SOLID = 56u;   // cut out, blended or added: ws_cluster's flags. Ground that lights itself is ground
const DOUBLE_SIDED = 1u;
// Water is a mirror, or blended. As deep as this the second may be water; more, and it is mist or a roof.
const BLENDED = 16u;
const MIRROR = 0x8000u;
const WADES = array(1.7, 3.0);
const NO_WATER = -1e6;

fn hero_wet(id: u32) -> u32 { return ((id & 0xfffu) << 7u) | (id >> 12u); }

fn hero_point(i: u32) -> vec2f {
  if (i == 0u) { return vec2f(0.0); }
  let turn = f32(i) * PI * 0.25;
  return vec2f(cos(turn), sin(turn)) * AROUND * select(1.0, 0.5, (i & 1u) == 0u);
}
// The same for a cluster of a copy in every frame, for as long as its page stays.
fn hero_name(seen: SeenRow) -> u32 { return seen.cluster ^ (seen.instance * 0x9e3779b9u); }
fn hero_across(a: vec2f, b: vec2f) -> f32 { return a.x * b.y - a.y * b.x; }

// As many workgroups as `fill` has, which also takes four clusters at a time.
@compute @workgroup_size(4)
fn find(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) thread: u32) {
  let id = (wg.y * FILL_ROW + wg.x) * 4u + thread + WARM_CLUSTERS;
  if (id >= min(WARM_CLUSTERS + ws_lists.seen, arrayLength(&ws_seen))) { return; }
  let seen = ws_seen[id];
  if (ws_begins(seen.bits) > length(hero.rel.xyz) + LOOKS_ROUND) { return; }
  let flags = ws_pages[seen.cluster + 15u];
  let mirror = (seen.bits & MIRROR) != 0u;
  let wet = mirror || (flags & BLENDED) != 0u;
  if (!wet && ((seen.bits & 8u) != 0u || (flags & NOT_SOLID) != 0u)) { return; }
  let c = ws_cluster(seen.cluster);
  let inst = ws_instances[seen.instance];
  let base = hero_base(inst);
  let centre = vec4f(c.center, 1.0);
  let away = vec3f(dot(inst.r0, centre), dot(inst.r1, centre), dot(inst.r2, centre)) + base;
  let sx = vec3f(inst.r0.x, inst.r1.x, inst.r2.x);
  let sy = vec3f(inst.r0.y, inst.r1.y, inst.r2.y);
  let sz = vec3f(inst.r0.z, inst.r1.z, inst.r2.z);
  let radius = c.radius * sqrt(max(dot(sx, sx), max(dot(sy, sy), dot(sz, sz))));
  if (wet) {
    let most = WADES[select(0u, 1u, mirror)];
    let board = hero.sky.w != 0.0;
    let least = select(0.1, -abs(hero.sky.w), board);
    // Heights here count from where the feet would be without waves.
    let lifted = bitcast<f32>(hero.place.w);
    if (length(away.xz) > radius || away.y + lifted + radius < least || away.y + lifted - radius > most) { return; }
    let weight = f32(seen.material >> 16u) / 65535.0;
    for (var t = 0u; t < min(c.triangles, 96u); t++) {
      let tri = ws_tri(c, t);
      let p = hero_corner(c, tri & 63u, weight, inst, base).pos;
      let q = hero_corner(c, (tri >> 8u) & 63u, weight, inst, base).pos - p;
      let r = hero_corner(c, (tri >> 16u) & 63u, weight, inst, base).pos - p;
      let n = cross(q, r);
      if (abs(n.y) < 0.8 * length(n) || abs(n.y) < 1e-7) { continue; }
      let area = hero_across(q.xz, r.xz);
      let u = hero_across(-p.xz, r.xz) / area;
      let v = hero_across(q.xz, -p.xz) / area;
      let high = p.y + q.y * u + r.y * v + lifted;
      if (u < 0.0 || v < 0.0 || u + v > 1.0 || high < least || high > most) { continue; }
      let off = select(high, WADES[1] - high, board);
      atomicMin(&hero_found.water, u32(off * 1000.0));
      let coarse = min(u32(off * 500.0), 8190u) << SEEN_BITS;
      atomicMin(&hero_found.wet, coarse | hero_wet(id));
      atomicMin(&hero_found.tri, coarse | ((id & 0xfffu) << 7u) | t);
    }
    return;
  }
  let below = (c.flags & DOUBLE_SIDED) == 0u && length(away.xz) <= radius + AROUND
    && away.y - radius <= ABOVE && away.y + radius >= ABOVE - DEEP;
  let sun = hero_in_sun(away) * vec3f(HERO_WIDE, HERO_WIDE, 1.0);
  let behind = dot(HERO_MIDDLE - away, hero.sun.xyz);
  let falls = max(abs(sun.x), abs(sun.y)) < HERO_WIDE + radius && behind > -1.5 - radius && behind < HERO_LONG + radius;
  if (!below && !falls) { return; }

  let weight = f32(seen.material >> 16u) / 65535.0;
  for (var t = 0u; t < min(c.triangles, 96u); t++) {
    let tri = ws_tri(c, t);
    let p = hero_corner(c, tri & 63u, weight, inst, base);
    let q = hero_corner(c, (tri >> 8u) & 63u, weight, inst, base);
    let r = hero_corner(c, (tri >> 16u) & 63u, weight, inst, base);
    // The world doesn't draw the back of what has only one side. Laid there, the shadow's depth alone would stay and keep the
    // sky out: a black wall. `-hero.rel` is the camera, from the feet.
    let shows = (c.flags & DOUBLE_SIDED) != 0u || dot(cross(q.pos - p.pos, r.pos - p.pos), -hero.rel.xyz - p.pos) > 0.0;
    if (falls && shows && dot(p.nrm + q.nrm + r.nrm, hero.sun.xyz) > 0.0) {
      let a = hero_in_sun(p.pos).xy;
      let b = hero_in_sun(q.pos).xy;
      let d = hero_in_sun(r.pos).xy;
      if (all(min(a, min(b, d)) < vec2f(1.0)) && all(max(a, max(b, d)) > vec2f(-1.0))) {
        let at = atomicAdd(&hero_falls_on.corners, 3u);
        if (at + 3u <= arrayLength(&hero_falls_on.list)) {
          hero_falls_on.list[at] = (id << 6u) | (tri & 63u);
          hero_falls_on.list[at + 1u] = (id << 6u) | ((tri >> 8u) & 63u);
          hero_falls_on.list[at + 2u] = (id << 6u) | ((tri >> 16u) & 63u);
        }
      }
    }
    let area = hero_across(q.pos.xz - p.pos.xz, r.pos.xz - p.pos.xz);
    if (!below || abs(area) < 1e-7) { continue; }
    for (var i = 0u; i < POINTS; i++) {
      let at = hero_point(i);
      let u = hero_across(at - p.pos.xz, r.pos.xz - p.pos.xz) / area;
      let v = hero_across(q.pos.xz - p.pos.xz, at - p.pos.xz) / area;
      if (u < 0.0 || v < 0.0 || u + v > 1.0) { continue; }
      let down = ABOVE - (p.pos.y + (q.pos.y - p.pos.y) * u + (r.pos.y - p.pos.y) * v);
      if (down < 0.0 || down >= DEEP) { continue; }
      let light = clamp(p.light + (q.light - p.light) * u + (r.light - p.light) * v, vec2f(0.0), vec2f(1.0));
      let both = vec2u(light * 255.0 + 0.5);
      atomicMin(&hero_found.light[i], (u32(down / DEEP * 65535.0) << 16u) | (both.x << 8u) | both.y);
      if (i == 0u) {
        let other = select(OTHER, 0u, hero_name(seen) == hero_light.lamps.w);
        atomicMin(&hero_found.cluster, (u32(down / DEEP * 4095.0) << (SEEN_BITS + 1u)) | other | id);
      }
    }
  }
}

@compute @workgroup_size(1)
fn keep() {
  atomicMin(&hero_falls_on.corners, arrayLength(&hero_falls_on.list));
  let middle = atomicLoad(&hero_found.light[0]);
  let level = f32(middle >> 16u) / 65535.0 * DEEP;
  var sum = vec3f(0.0);
  for (var i = 0u; i < POINTS; i++) {
    let found = atomicExchange(&hero_found.light[i], NONE);
    // Another floor, or a roof next to the feet, is none of theirs.
    if (found == NONE || abs(f32(found >> 16u) / 65535.0 * DEEP - level) > 0.6) { continue; }
    sum += vec3f(f32((found >> 8u) & 255u) / 255.0, f32(found & 255u) / 255.0, 1.0);
  }
  let cluster = atomicExchange(&hero_found.cluster, NONE);
  let first = hero.sky.y >= 1.0;
  if (first) { hero_light = HeroLight(vec4f(1.0, 1.0, 0.0, 0.0), vec4u(0u), vec4f(NO_WATER, 0.0, 0.0, 0.0)); }
  // If neither water nor ground is in view, what was known holds.
  let high = atomicExchange(&hero_found.water, NONE);
  let wet = atomicExchange(&hero_found.wet, NONE);
  atomicStore(&hero_found.tri, NONE);
  let waves = atomicExchange(&hero_found.waves, NONE);
  if (high != NONE) {
    let up = f32(high) / 1000.0;
    let calm = select(up, WADES[1] - up, hero.sky.w != 0.0) - bitcast<f32>(hero.place.w);
    hero_light.water.x = hero.at.y + select(calm, bitcast<f32>(waves), waves != NONE);
    // Whose shader has to be asked for its waves: 1 + the draw list, or 0.
    let bits = ws_seen[((wet & 127u) << 12u) | ((wet >> 7u) & 0xfffu)].bits;
    hero_light.water.y = f32(select(0u, ((bits >> 4u) & 0x3ffu) + 1u, (bits & 8u) != 0u));
  } else if (middle != NONE) {
    hero_light.water = vec4f(NO_WATER, 0.0, 0.0, 0.0);
  }
  if (middle == NONE || cluster == NONE) { return; }
  let had = hero_light.light;
  let light = sum.xy / sum.z;
  // `z` and `w` say which of the two is known at all.
  let follow = select(vec2f(hero.sky.y), vec2f(1.0), had.zw == vec2f(0.0));
  var now = vec4f(mix(had.xy, light, follow), 1.0, 1.0);
  // Something solid keeps the sun from the feet alone. That says nothing about the rest.
  if (hero.sky.z < 0.5) { now = vec4f(had.x, now.y, had.z, 1.0); }
  let seen = ws_seen[cluster & (OTHER - 1u)];
  hero_light.light = now;
  hero_light.lamps = vec4u(seen.lamps, seen.lamp_base, hero_name(seen));
}
