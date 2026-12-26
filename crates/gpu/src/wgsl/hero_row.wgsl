// What the CPU says of somebody with bones: `HeroRow` in hero.rs.
struct HeroRow {
  at: vec4f,        // the feet, in metres of the zone's cell; w = cosine of the turn
  rel: vec4f,       // the feet, from the camera; w = sine of the turn
  low: vec4f,       // the box round the resting surface; w = how much of the body to draw
  size: vec4f,      // w = how much sun gets there
  sun: vec4f,       // the way to the sun; w = how much of its shadow it lays
  place: vec4u,     // x = the space; y = 1 for others, who fade in a pattern; z = 1 + the list of the water here, if it moves
  // x = how much sky gets there, unless the ground says so; y = how far what is kept follows the ground in
  // this frame, 1 at first; z = 1 if nothing solid keeps the sun from the feet; w = on a board, how many metres
  // below it water is looked for, else 0.
  sky: vec4f,
  heart: vec4f,     // of a spirit, from the feet; w = how tall it is, or 0 for any other body
  face: vec4f,
  // While one body turns into another, in metres over the feet: it is there from x up to y, and above z it is
  // nothing but light; w = how much of all of it is light.
  change: vec4f,
  // Whom the camera follows, from the camera. w = metres over the feet: what is higher doesn't hide them; 0: it may.
  clear: vec4f,
  paints: array<vec4f, 64>,   // w = 1 for hair and cloth, from 2 on parts of a spirit
  bones: array<vec4f, 216>,   // three rows for each
}
// The light that the zone baked into the ground under them, as hero_light.wgsl keeps it.
struct HeroLight {
  light: vec4f,     // baked sun and sky, then 1 for each of them that is known
  lamps: vec4u,     // as in SeenRow: two words, then the first lamp; w = whose they are
  water: vec4f,     // x = the height of the water that they stand in; far down: none; y = 1 + its list, if it moves
}

fn hero_oct(e: vec2f) -> vec3f {
  let n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0);
  return vec3f(n.xy - select(vec2f(-t), vec2f(t), n.xy >= vec2f(0.0)), n.z);
}

// ---- the sun's picture: a square of this many metres to each side of the middle of the body ----
const HERO_WIDE = 1.9;
const HERO_DEEP = 4.0;
const HERO_LONG = 14.0;   // and its shadow reaches so far
const HERO_MIDDLE = vec3f(0.0, 1.1, 0.0);

struct SunSide { right: vec3f, up: vec3f, to: vec3f }
fn hero_sun() -> SunSide {
  let to = hero.sun.xyz;
  let right = normalize(cross(select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(to.y) > 0.99), to));
  return SunSide(right, cross(to, right), to);
}
// `pos` counts from the feet. z grows away from the sun, from 0 to 1.
fn hero_in_sun(pos: vec3f) -> vec3f {
  let s = hero_sun();
  let d = pos - HERO_MIDDLE;
  return vec3f(dot(d, s.right) / HERO_WIDE, dot(d, s.up) / HERO_WIDE, 0.5 - dot(d, s.to) / (2.0 * HERO_DEEP));
}

// ---- the zone's own surfaces, from the feet ----
fn hero_base(inst: InstanceRow) -> vec3f {
  let cell = vec2f(ws_home(inst) - ws_frame.cam_cell.xy) * CELL;
  return vec3f(cell.x, 0.0, cell.y) - ws_frame.cam_pos.xyz - hero.rel.xyz;
}
// A corner from the feet, and its baked sun and sky. As entry.wgsl has them.
struct Lit { pos: vec3f, nrm: vec3f, light: vec2f }
fn hero_corner(c: Cluster, which: u32, weight: f32, inst: InstanceRow, base: vec3f) -> Lit {
  let at = c.points_at + which * 5u;
  let to = c.page_points + (ws_pages[at + 1u] >> 22u) * 5u;
  var pos = hero_grid(at);
  let bytes = ws_pages[at + 3u];
  var light = unpack4x8unorm(bytes).zw;
  if (weight < 1.0) {
    pos = mix(hero_grid(to), pos, weight);
    light = mix(unpack4x8unorm(ws_pages[to + 3u]).zw, light, weight);
  }
  let n = hero_oct(unpack4x8snorm(bytes).xy);
  let local = vec4f(c.origin + pos * c.step, 1.0);
  return Lit(vec3f(dot(inst.r0, local), dot(inst.r1, local), dot(inst.r2, local)) + base,
             normalize(vec3f(dot(cross(inst.r1.xyz, inst.r2.xyz), n), dot(cross(inst.r2.xyz, inst.r0.xyz), n),
                             dot(cross(inst.r0.xyz, inst.r1.xyz), n))),
             light * unpack4x8unorm(inst.space).zw);
}
fn hero_grid(at: u32) -> vec3f {
  let w0 = ws_pages[at];
  let w1 = ws_pages[at + 1u];
  return vec3f(vec3u(w0 & 0x3ffffu, (w0 >> 18u) | ((w1 & 15u) << 14u), (w1 >> 4u) & 0x3ffffu));
}
