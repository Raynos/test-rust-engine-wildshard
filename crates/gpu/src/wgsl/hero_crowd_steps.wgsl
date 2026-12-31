// What the card works out for a crowd before it is drawn: `crowd_bones` adds up the moments that each body is made
// of, `crowd_find` and `crowd_keep` look for the light of the ground under a few of them. It follows world.wgsl,
// hero_row.wgsl and hero_crowd_row.wgsl.

@group(1) @binding(0) var<uniform> crowd_kind: CrowdKind;
@group(1) @binding(1) var<storage, read> crowd_rows: array<CrowdRow>;
@group(1) @binding(2) var<storage, read> crowd_moments: array<vec4f>;
@group(1) @binding(3) var<storage, read_write> crowd_out: array<vec4f>;
@group(1) @binding(4) var<storage, read_write> crowd_light: array<HeroLight>;
@group(1) @binding(5) var<storage, read_write> crowd_found: array<CrowdFound, ASKED>;
@group(1) @binding(6) var<uniform> crowd_asks: CrowdAsks;

// Whose light is looked for in this frame. `rows`: their rows, and in `lights` where theirs is kept; `many.x` of them.
// `many.y`: an f32, metres from the eye. What begins beyond has no ground under any of them.
struct CrowdAsks { many: vec4u, rows: array<vec4u, 2>, lights: array<vec4u, 2> }
const ASKED = 8u;

struct Three { x: vec4f, y: vec4f, z: vec4f }
fn crowd_turned(q: vec4f, m: Three) -> Three {
  let t = 2.0 * q.xyz;
  let a = vec3f(1.0 - q.y * t.y - q.z * t.z, q.x * t.y - q.w * t.z, q.x * t.z + q.w * t.y);
  let b = vec3f(q.x * t.y + q.w * t.z, 1.0 - q.x * t.x - q.z * t.z, q.y * t.z - q.w * t.x);
  let c = vec3f(q.x * t.z - q.w * t.y, q.y * t.z + q.w * t.x, 1.0 - q.x * t.x - q.y * t.y);
  return Three(a.x * m.x + a.y * m.y + a.z * m.z, b.x * m.x + b.y * m.y + b.z * m.z, c.x * m.x + c.y * m.y + c.z * m.z);
}
// One workgroup for each body.
@compute @workgroup_size(64)
fn crowd_bones(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) bone: u32) {
  let bones = u32(crowd_kind.low.w);
  if (bone >= bones) { return; }
  // Not the whole row at once: that would be as much as all of a bone's moments.
  let many = min(crowd_rows[wg.x].place.y, 16u);
  var m = Three(vec4f(0.0), vec4f(0.0), vec4f(0.0));
  for (var i = 0u; i < many; i++) {
    let moment = crowd_rows[wg.x].moments[i];
    let first_of = (moment.x * bones + bone) * 3u;
    let weight = bitcast<f32>(moment.y);
    m.x += crowd_moments[first_of] * weight;
    m.y += crowd_moments[first_of + 1u] * weight;
    m.z += crowd_moments[first_of + 2u] * weight;
  }
  if (f32(bone) == crowd_kind.wheel.w) {
    // First it turns round its axle, on the resting board.
    let k = crowd_kind.axle.xyz;
    let c = crowd_rows[wg.x].board.y;
    let s = crowd_rows[wg.x].board.z;
    let a = vec3f(c, 0.0, 0.0) + k.x * k * (1.0 - c) + vec3f(0.0, -k.z, k.y) * s;
    let b = vec3f(0.0, c, 0.0) + k.y * k * (1.0 - c) + vec3f(k.z, 0.0, -k.x) * s;
    let d = vec3f(0.0, 0.0, c) + k.z * k * (1.0 - c) + vec3f(-k.y, k.x, 0.0) * s;
    let p = crowd_kind.wheel.xyz;
    let by = p - vec3f(dot(a, p), dot(b, p), dot(d, p));
    let r = Three(vec4f(a, by.x), vec4f(b, by.y), vec4f(d, by.z));
    let last = vec4f(0.0, 0.0, 0.0, 1.0);
    m = Three(m.x.x * r.x + m.x.y * r.y + m.x.z * r.z + m.x.w * last, m.y.x * r.x + m.y.y * r.y + m.y.z * r.z + m.y.w * last,
              m.z.x * r.x + m.z.y * r.y + m.z.z * r.z + m.z.w * last);
  }
  if (f32(bone) == crowd_kind.on.y || f32(bone) == crowd_kind.wheel.w) {
    let comes = crowd_rows[wg.x].board.x;
    m.y.w += BOARD_COMES.y * comes;
    m.z.w += BOARD_COMES.z * comes;
  }
  m = crowd_turned(crowd_rows[wg.x].turn, m);
  let first = crowd_first(wg.x, bones);
  crowd_out[first + bone * 3u] = m.x;
  crowd_out[first + bone * 3u + 1u] = m.y;
  crowd_out[first + bone * 3u + 2u] = m.z;
  // As seen from the feet, in the world's directions: `hero_turned`.
  if (f32(bone) == crowd_kind.on.x) { crowd_out[first + bones * 3u] = crowd_place(wg.x, m, crowd_kind.heart.xyz); }
  if (f32(bone) == crowd_kind.face.w) { crowd_out[first + bones * 3u + 1u] = crowd_place(wg.x, m, crowd_kind.face.xyz); }
}
const BOARD_COMES = vec3f(0.0, -0.2, -1.5);
fn crowd_place(row: u32, m: Three, rest: vec3f) -> vec4f {
  let cosine = crowd_rows[row].at.w;
  let sine = crowd_rows[row].rel.w;
  let p = vec4f(rest, 1.0);
  let v = vec3f(dot(m.x, p), dot(m.y, p), dot(m.z, p));
  return vec4f(cosine * v.x + sine * v.z, v.y, cosine * v.z - sine * v.x, 0.0);
}

// ---- the ground under some of them, as hero_light.wgsl finds it for one, but at fewer points and without water ----
@group(0) @binding(3) var<storage, read> ws_lists: SeenLists;
@group(0) @binding(4) var<storage, read> ws_seen: array<SeenRow>;
@group(0) @binding(5) var<storage, read> ws_instances: array<InstanceRow>;
struct SeenLists { rows: array<u32, 256>, seen: u32, lost: u32 }
const AROUND_THEM = 5u;
struct CrowdFound { light: array<atomic<u32>, AROUND_THEM>, cluster: atomic<u32> }
const APART = 0.35;
const ABOVE = 0.6;
const SEEN_BITS = 19u;
const NOT_SOLID = 56u;   // as in hero_light.wgsl
const DOUBLE_SIDED = 1u;

fn crowd_point(i: u32) -> vec2f {
  if (i == 0u) { return vec2f(0.0); }
  return select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), i < 3u) * select(-APART, APART, (i & 1u) == 1u);
}
fn crowd_across(a: vec2f, b: vec2f) -> f32 { return a.x * b.y - a.y * b.x; }

@compute @workgroup_size(4)
fn crowd_find(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) thread: u32) {
  let id = (wg.y * FILL_ROW + wg.x) * 4u + thread + WARM_CLUSTERS;
  if (id >= min(WARM_CLUSTERS + ws_lists.seen, arrayLength(&ws_seen))) { return; }
  let seen = ws_seen[id];
  if (ws_begins(seen.bits) > bitcast<f32>(crowd_asks.many.y)) { return; }
  let flags = ws_pages[seen.cluster + 15u];
  if ((seen.bits & 0x8008u) != 0u || (flags & (NOT_SOLID | DOUBLE_SIDED)) != 0u) { return; }
  let c = ws_cluster(seen.cluster);
  let inst = ws_instances[seen.instance];
  let from_camera = hero_base(inst);
  let centre = vec4f(c.center, 1.0);
  let away = vec3f(dot(inst.r0, centre), dot(inst.r1, centre), dot(inst.r2, centre)) + from_camera;
  let sx = vec3f(inst.r0.x, inst.r1.x, inst.r2.x);
  let sy = vec3f(inst.r0.y, inst.r1.y, inst.r2.y);
  let sz = vec3f(inst.r0.z, inst.r1.z, inst.r2.z);
  let radius = c.radius * sqrt(max(dot(sx, sx), max(dot(sy, sy), dot(sz, sz))));
  let weight = f32(seen.material >> 16u) / 65535.0;
  for (var k = 0u; k < min(crowd_asks.many.x, ASKED); k++) {
    let row = crowd_asks.rows[k >> 2u][k & 3u];
    let feet = crowd_rows[row].rel.xyz;
    let deep = crowd_rows[row].board.w;
    let off = away - feet;
    if (length(off.xz) > radius + APART || off.y - radius > ABOVE || off.y + radius < ABOVE - deep) { continue; }
    for (var t = 0u; t < min(c.triangles, 96u); t++) {
      let tri = ws_tri(c, t);
      let base = from_camera - feet;
      let p = hero_corner(c, tri & 63u, weight, inst, base);
      let q = hero_corner(c, (tri >> 8u) & 63u, weight, inst, base);
      let r = hero_corner(c, (tri >> 16u) & 63u, weight, inst, base);
      let area = crowd_across(q.pos.xz - p.pos.xz, r.pos.xz - p.pos.xz);
      if (abs(area) < 1e-7) { continue; }
      for (var i = 0u; i < AROUND_THEM; i++) {
        let at = crowd_point(i);
        let u = crowd_across(at - p.pos.xz, r.pos.xz - p.pos.xz) / area;
        let v = crowd_across(q.pos.xz - p.pos.xz, at - p.pos.xz) / area;
        if (u < 0.0 || v < 0.0 || u + v > 1.0) { continue; }
        let down = ABOVE - (p.pos.y + (q.pos.y - p.pos.y) * u + (r.pos.y - p.pos.y) * v);
        if (down < 0.0 || down >= deep) { continue; }
        let light = clamp(p.light + (q.light - p.light) * u + (r.light - p.light) * v, vec2f(0.0), vec2f(1.0));
        let both = vec2u(light * 255.0 + 0.5);
        atomicMin(&crowd_found[k].light[i], (u32(down / deep * 65535.0) << 16u) | (both.x << 8u) | both.y);
        if (i == 0u) { atomicMin(&crowd_found[k].cluster, (u32(down / deep * 4095.0) << SEEN_BITS) | id); }
      }
    }
  }
}
// How much of what was known goes, each time that somebody is asked about: that is some times a second.
const FOLLOWS = 0.6;
@compute @workgroup_size(ASKED)
fn crowd_keep(@builtin(local_invocation_index) k: u32) {
  var found: array<u32, AROUND_THEM>;
  for (var i = 0u; i < AROUND_THEM; i++) { found[i] = atomicExchange(&crowd_found[k].light[i], NONE); }
  let cluster = atomicExchange(&crowd_found[k].cluster, NONE);
  if (k >= crowd_asks.many.x) { return; }
  let row = crowd_asks.rows[k >> 2u][k & 3u];
  let to = crowd_asks.lights[k >> 2u][k & 3u];
  let first = crowd_rows[row].place.w == 1u;
  if (first) { crowd_light[to] = HeroLight(vec4f(1.0, 1.0, 0.0, 0.0), vec4u(0u), vec4f(0.0)); }
  if (found[0] == NONE || cluster == NONE) { return; }
  let deep = crowd_rows[row].board.w;
  let level = f32(found[0] >> 16u) / 65535.0 * deep;
  var sum = vec3f(0.0);
  var high = array<f32, AROUND_THEM>(0.0, 0.0, 0.0, 0.0, 0.0);
  for (var i = 0u; i < AROUND_THEM; i++) {
    let down = f32(found[i] >> 16u) / 65535.0 * deep;
    if (found[i] == NONE || abs(down - level) > 0.5) { continue; }
    high[i] = level - down;
    sum += vec3f(f32((found[i] >> 8u) & 255u) / 255.0, f32(found[i] & 255u) / 255.0, 1.0);
  }
  let had = crowd_light[to].light;
  let light = mix(had.xy, sum.xy / sum.z, select(FOLLOWS, 1.0, had.z == 0.0));
  let seen = ws_seen[cluster & ((1u << SEEN_BITS) - 1u)];
  // Where the ground is, in metres of the zone's cell, and how it rises along x and z.
  let ground = vec3f(crowd_rows[row].at.y + ABOVE - level, (high[1] - high[2]) / (2.0 * APART), (high[3] - high[4]) / (2.0 * APART));
  crowd_light[to] = HeroLight(vec4f(light, 1.0, 1.0), vec4u(seen.lamps, seen.lamp_base, 0u), vec4f(ground, 1.0));
}
