// Somebody with bones: the body in the light of the zone it is in, a depth picture of it as the sun
// sees it, and the shadow that this lays on the ground. It follows world.wgsl, the helpers and shade.wgsl.

struct HeroRow {
  at: vec4f,        // the feet, in metres of the zone's cell; w = cosine of the turn
  rel: vec4f,       // the feet, from the camera; w = sine of the turn
  low: vec4f,       // the box round the resting surface; w = how much of the body to draw
  size: vec4f,      // w = how much sun gets there
  ground: vec4f,    // the ground's normal, and metres from the feet down to it; far below 0: none
  lamps: vec4u,     // as in SeenRow: two words, then the first lamp; w = the space
  sky: vec4f,       // x = how much sky gets there
  paints: array<vec4f, 64>,   // w = 1 for hair and cloth
  bones: array<vec4f, 216>,   // three rows for each
}
@group(1) @binding(0) var<uniform> hero: HeroRow;
@group(2) @binding(0) var hero_picture: texture_2d<f32>;
@group(2) @binding(1) var hero_smooth: sampler;
@group(2) @binding(2) var hero_shadow: texture_depth_2d;
@group(2) @binding(3) var hero_nearer: sampler_comparison;

struct Corner {
  @location(0) place: vec4u,      // in the box; w = paint
  @location(1) facing: vec2f,
  @location(2) uv: vec2f,
  @location(3) bones: vec4u,
  @location(4) weights: vec4f,
  @location(5) finish: vec4f,     // metal, roughness, light of its own
}
struct Skinned { pos: vec3f, nrm: vec3f }   // from the feet, in the world's directions

fn hero_turned(v: vec3f) -> vec3f {
  let c = hero.at.w;
  let s = hero.rel.w;
  return vec3f(c * v.x + s * v.z, v.y, c * v.z - s * v.x);
}
fn hero_skin(v: Corner) -> Skinned {
  let rest = vec4f(hero.low.xyz + vec3f(v.place.xyz) / 65535.0 * hero.size.xyz, 1.0);
  var n = vec3f(v.facing, 1.0 - abs(v.facing.x) - abs(v.facing.y));
  let t = max(-n.z, 0.0);
  n = vec3f(n.xy - select(vec2f(-t), vec2f(t), n.xy >= vec2f(0.0)), n.z);
  var r0 = vec4f(0.0);
  var r1 = vec4f(0.0);
  var r2 = vec4f(0.0);
  for (var i = 0u; i < 4u; i++) {
    let b = v.bones[i] * 3u;
    r0 += hero.bones[b] * v.weights[i];
    r1 += hero.bones[b + 1u] * v.weights[i];
    r2 += hero.bones[b + 2u] * v.weights[i];
  }
  return Skinned(hero_turned(vec3f(dot(r0, rest), dot(r1, rest), dot(r2, rest))),
                 normalize(hero_turned(vec3f(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n)))));
}

// ---- the sun's picture: a square of this many metres to each side of the middle of the body ----
const HERO_WIDE = 1.9;
const HERO_DEEP = 4.0;
const HERO_MIDDLE = vec3f(0.0, 1.1, 0.0);
const HERO_TEXEL = 1.0 / 512.0;

struct SunSide { right: vec3f, up: vec3f, to: vec3f }
fn hero_sun() -> SunSide {
  let to = normalize(ws_zones[hero.lamps.w].sun_dir.xyz + vec3f(0.0, 1e-5, 0.0));
  let right = normalize(cross(select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(to.y) > 0.99), to));
  return SunSide(right, cross(to, right), to);
}
// `pos` counts from the feet. z grows away from the sun, from 0 to 1.
fn hero_in_sun(pos: vec3f) -> vec3f {
  let s = hero_sun();
  let d = pos - HERO_MIDDLE;
  return vec3f(dot(d, s.right) / HERO_WIDE, dot(d, s.up) / HERO_WIDE, 0.5 - dot(d, s.to) / (2.0 * HERO_DEEP));
}
// How much sun passes the body: 1 where nothing is in between. `soft` in texels.
fn hero_unshaded(at: vec3f, soft: f32) -> f32 {
  let uv = vec2f(at.x, -at.y) * 0.5 + 0.5;
  var sum = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      sum += textureSampleCompareLevel(hero_shadow, hero_nearer, uv + vec2f(f32(x), f32(y)) * soft * HERO_TEXEL, at.z);
    }
  }
  return sum / 9.0;
}
@vertex fn vs_sun(v: Corner) -> @builtin(position) vec4f {
  return vec4f(hero_in_sun(hero_skin(v).pos), 1.0);
}

// ---- the body ----
struct Body {
  @builtin(position) clip: vec4f,
  @location(0) pos: vec3f,          // from the feet
  @location(1) nrm: vec3f,
  @location(2) uv: vec2f,
  @location(3) finish: vec3f,
  @location(4) @interpolate(flat) paint: vec4f,
}
@vertex fn vs_body(v: Corner) -> Body {
  let s = hero_skin(v);
  var o: Body;
  o.clip = ws_frame.view_proj * vec4f(s.pos + hero.rel.xyz, 1.0);
  o.pos = s.pos;
  o.nrm = s.nrm;
  o.uv = v.uv;
  o.finish = v.finish.xyz;
  o.paint = hero.paints[min(v.place.w, 63u)];
  return o;
}
fn hero_pixel(pos: vec3f, nrm: vec3f, px: vec2f, sun: f32) -> PixelIn {
  let z = ws_zones[hero.lamps.w];
  let to_eye = -(pos + hero.rel.xyz);
  let dist = length(to_eye);
  let view = to_eye / max(dist, 1e-4);
  let at = pos + hero.at.xyz;
  var p: PixelIn;
  p.pos = at;
  p.nrm = nrm;
  p.view = view;
  p.dist = dist;
  p.sun = sun;
  p.sky = hero.sky.x;
  p.time = ws_frame.cam_pos.w;
  p.px = px;
  p.air = ws_air(at, view, dist, z.box_min.xyz, z.box_max.xyz);
  return p;
}
@fragment fn fs_body(v: Body, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let seen = textureSample(hero_picture, hero_smooth, v.uv);
  let cloth = v.paint.w > 0.5;
  // Fades in a pattern, so that it needs no order.
  let grain = fract(52.9829189 * fract(dot(floor(v.clip.xy), vec2f(0.06711056, 0.00583715))));
  if ((cloth && seen.a < 0.45) || grain >= hero.low.w) { discard; }
  let painted = select(smoothstep(0.02, 0.9, seen.a), 1.0, cloth);
  let color = seen.rgb * mix(vec3f(1.0), v.paint.rgb, painted);
  let nrm = normalize(v.nrm) * select(1.0, -1.0, cloth && !front);
  let z = ws_zones[hero.lamps.w];
  ws_first_live = ws_own(z).x;
  ws_lamps_here = hero.lamps.xyz;

  let to_sun = z.sun_dir.xyz;
  // Looked up a little above the surface, or it would shade itself.
  let lift = nrm * (0.015 + 0.02 * (1.0 - max(dot(nrm, to_sun), 0.0)));
  let shade = hero_unshaded(hero_in_sun(v.pos + lift), 1.0);
  let p = hero_pixel(v.pos, nrm, v.clip.xy, hero.size.w * shade);
  let metal = mix(1.0, v.finish.x, painted);
  let s = Surface(color, 1.0, nrm, clamp(v.finish.y, 0.2, 1.0), color * v.finish.z, metal, 0.0);
  var light = ws_shade(s, p, z);
  // Metal shows the sky, which `ws_shade` leaves out.
  light += color * metal * ws_space_sky(reflect(-p.view, nrm), z) * hero.sky.x * (1.0 - 0.5 * s.rough);
  // Alpha is the look of the final colours, as on everything solid.
  return vec4f(ws_fog(light, p, z) * z.sun_col.w, z.sky_ground.w);
}

// ---- its shadow: a flat piece of the ground, which this darkens ----
struct Ground { @builtin(position) clip: vec4f, @location(0) pos: vec3f }
@vertex fn vs_ground(@builtin(vertex_index) i: u32) -> Ground {
  let s = hero_sun();
  let n = hero.ground.xyz;
  let side = vec2f(f32((0x32u >> i) & 1u), f32((0x2cu >> i) & 1u)) * 2.0 - 1.0;
  var o: Ground;
  // Along the sun's light to the ground. A low sun would stretch it without end.
  let corner = HERO_MIDDLE + (s.right * side.x + s.up * side.y) * HERO_WIDE;
  let base = vec3f(0.0, -hero.ground.w, 0.0);
  o.pos = corner - s.to * dot(corner - base, n) / max(dot(s.to, n), 0.12);
  o.clip = ws_frame.view_proj * vec4f(o.pos + hero.rel.xyz, 1.0);
  // Depth is 1 / distance: this lets it win against ground that is up to 1.5% nearer.
  o.clip.z *= 1.015;
  if (hero.ground.w < 0.0) { o.clip = vec4f(0.0, 0.0, 0.0, 1.0); }
  return o;
}
// What is there is multiplied by this.
@fragment fn fs_ground(v: Ground) -> @location(0) vec4f {
  let z = ws_zones[hero.lamps.w];
  let n = hero.ground.xyz;
  let high = hero.ground.w;
  let level = dot(z.sun_dir.xyz, n);
  let sun = z.sun_col.rgb * max(level, 0.0) * hero.size.w;
  var sky = mix(z.amb_down.rgb, z.amb_up.rgb, n.y * 0.5 + 0.5) * hero.sky.x;
  let at = hero_in_sun(v.pos);
  // Away from the body the edge of the shadow is softer, and at last it is gone.
  let edge = 1.0 - smoothstep(0.85, 1.0, max(abs(at.x), abs(at.y)));
  let gone = (1.0 - smoothstep(2.0, 7.0, high)) * smoothstep(0.12, 0.25, level) * edge;
  let shade = (1.0 - hero_unshaded(vec3f(at.xy, min(at.z, 0.999)), 1.5 + high * 3.0)) * gone;
  let all = max(sun + sky, vec3f(1e-4));
  // The body also keeps the sky from the ground right under it.
  let near = length(v.pos - vec3f(0.0, -high, 0.0));
  sky *= 1.0 - 0.45 * exp(-near * near * 9.0) * (1.0 - smoothstep(0.0, 1.0, high)) * edge;
  let left = (sun * (1.0 - shade) + sky) / all;
  return vec4f(mix(vec3f(1.0), left, hero.low.w), 1.0);
}
