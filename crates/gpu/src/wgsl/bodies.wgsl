// Whatever lives in a zone. Its bones, its ground light and the shade under it are a crowd's (hero_crowd_steps.wgsl,
// hero_crowd.wgsl), but every one may have a shape of its own. What colour it is says the zone, in `body_look`: that text
// comes from its `.wslife` and stands after this one. In a row `board.x` is how large somebody is, `board.y` whose look
// they have, and `board.z` its three small numbers: 256 steps for each, the first in the lowest bits.

struct BodyNumbers { p: array<vec4f, 12> }
@group(1) @binding(5) var<storage, read> body_looks: array<BodyNumbers>;

struct BodyCorner {
  @location(0) place: vec4u,    // in the box; w = its kind
  @location(1) facing: vec2f,
  @location(2) uv: vec2f,
  @location(3) bones: vec4u,
  @location(4) weights: vec4f,
  @location(5) colour: vec4f,
  @location(6) stuff: vec4f,
}
struct BodySeen {
  @builtin(position) clip: vec4f,
  @location(0) pos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(perspective, centroid) colour: vec4f,
  @location(4) stuff: vec3f,
  @location(5) rest: vec3f,
  @location(6) @interpolate(flat) who: u32,
  @location(7) @interpolate(flat) kind: u32,   // the corner's in the lower half, the look over it
  @location(8) @interpolate(flat) does: vec3f, // own, talks and mouth, as in BodyIn
}

// How much of its gloss a surface has. `bodies.rs` puts it into `ws_light_from`, for these alone.
var<private> ws_gloss: f32 = 1.0;

// ---- what a zone's `fn body_look(b: BodyIn) -> BodyOut` gets and gives

struct BodyIn {
  rest: vec3f,       // the place in the resting body, in metres
  uv: vec2f,
  du: vec2f,         // how uv changes across a pixel, and down
  dv: vec2f,
  colour: vec4f,     // the corner's seven numbers
  stuff: vec3f,
  kind: u32,         // bit 0: it has a place in the picture. The rest is the zone's own
  front: bool,
  nrm: vec3f,        // which way it looks, in the world
  to_eye: vec3f,
  dist: f32,         // to the eye, in metres
  to_sun: vec3f,
  sun: f32,          // how much of the sun gets there
  open: f32,         // how much of the sky is seen from there
  clock: f32,        // seconds, the same for everybody
  own: f32,          // from 0 to 1, another one for everybody and always the same
  talks: f32,        // how much they talk or listen, 0 to 1
  mouth: f32,        // how loud their voice is just now, 0 to 1
}
struct BodyOut {
  color: vec3f,
  metal: f32,
  rough: f32,
  sky: f32,          // times the zone's sky light: what its own folds let through, and what a zone adds
  glow: vec3f,       // light on top, colour and all
  there: bool,       // false: there is a hole
  gloss: f32,        // how much of the usual gloss it has: 1 is all, as three.js' specularIntensity
}
var<private> body_whose: u32;
// Number `i` of the twelve that the look of whoever is drawn has.
fn body_number(i: u32) -> vec4f { return body_looks[body_whose].p[i]; }
// A picture that goes round, out of the one that holds them all: `tile` is its left, top, width and height there. The way
// over its edge isn't one of its own. `wide`: how much of it one unit of the body's own uv is.
fn body_picture(b: BodyIn, uv: vec2f, tile: vec4f, wide: vec2f) -> vec4f {
  let texel = 0.75 / (vec2f(textureDimensions(hero_picture)) * tile.zw);
  let size = tile.zw * wide;
  return textureSampleGrad(hero_picture, hero_smooth, tile.xy + clamp(fract(uv), texel, 1.0 - texel) * tile.zw, b.du * size, b.dv * size);
}

@vertex fn vs_living(v: BodyCorner, @builtin(instance_index) i: u32) -> BodySeen {
  let who = crowd_order[i];
  crowd_is(who);
  let row = who & 511u;
  let tall = crowd_rows[row].board.x;
  let s = hero_skin(Corner(v.place, v.facing, v.uv, v.bones, v.weights, vec4f(0.0)));
  var o: BodySeen;
  o.pos = s.pos * tall;
  o.nrm = s.nrm;
  o.clip = ws_frame.view_proj * vec4f(o.pos + hero.rel.xyz, 1.0);
  o.clip.z *= HERO_RAISED;
  o.uv = v.uv;
  o.colour = v.colour;
  o.stuff = v.stuff.xyz;
  o.rest = crowd_kind.low.xyz + vec3f(v.place.xyz) / 65535.0 * crowd_kind.size.xyz;
  o.who = who;
  o.kind = v.place.w | (u32(crowd_rows[row].board.y) << 16u);
  let small = u32(crowd_rows[row].board.z);
  o.does = vec3f(vec3u(small, small >> 8u, small >> 16u) & vec3u(255u)) / 255.0;
  return o;
}
@fragment fn fs_living(v: BodySeen, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  crowd_is_lit(v.who);
  body_whose = v.kind >> 16u;
  let z = ws_zones[hero.place.x];
  let nrm = normalize(v.nrm) * select(-1.0, 1.0, front);
  var p = hero_pixel(v.pos, nrm, v.clip.xy, hero_gets().x);
  // Nothing dims the light of sky and ground here, as in entry.wgsl: by the cook's share they would stand there black.
  if (z.light.x == 1.0) { p.sky = 1.0; }
  let c = body_look(BodyIn(v.rest, v.uv, dpdx(v.uv), dpdy(v.uv), v.colour, v.stuff, v.kind & 0xffffu, front, nrm, p.view, p.dist, z.sun_dir.xyz, p.sun, p.sky, p.time, v.does.x, v.does.y, v.does.z));
  if (!c.there || crowd_leaves_out(v.clip.xy)) { discard; }
  ws_first_live = ws_own(z).x;
  ws_lamps_here = hero_light.lamps.xyz;
  p.sky *= c.sky;
  ws_gloss = c.gloss;
  var light = ws_shade(Surface(c.color, 1.0, nrm, clamp(c.rough, 0.2, 1.0), c.glow, c.metal, 0.0), p, z);
  light += c.color * c.metal * ws_space_sky(reflect(-p.view, nrm), z) * p.sky * (1.0 - 0.5 * c.rough);
  return vec4f(ws_fog(light, p, z) * z.sun_col.w, ws_look_here(v.clip.xy, z));
}
