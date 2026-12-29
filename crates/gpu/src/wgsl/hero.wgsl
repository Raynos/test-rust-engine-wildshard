// Somebody with bones: the body in the light of the zone it is in, a depth picture of it as the sun
// sees it, and the shadow that this lays on the ground. It follows world.wgsl, the helpers, shade.wgsl,
// hero_row.wgsl, and hero_own.wgsl or hero_crowd.wgsl.

@group(2) @binding(0) var hero_picture: texture_2d<f32>;
@group(2) @binding(1) var hero_smooth: sampler;

struct Corner {
  @location(0) place: vec4u,      // in the box; w = paint
  @location(1) facing: vec2f,
  @location(2) uv: vec2f,
  @location(3) bones: vec4u,
  @location(4) weights: vec4f,
  @location(5) finish: vec4f,     // metal, roughness, light of its own, 1 on an outline
}
// How much sun and how much sky gets there: the zone's own baked light, less what solid things take away
// between the body and the sun.
fn hero_gets() -> vec2f {
  let l = hero_light.light;
  return vec2f(hero.size.w * select(1.0, l.x, l.z > 0.5), select(hero.sky.x, l.y, l.w > 0.5));
}
struct Skinned { pos: vec3f, nrm: vec3f }   // from the feet, in the world's directions

fn hero_turned(v: vec3f) -> vec3f {
  let c = hero.at.w;
  let s = hero.rel.w;
  return vec3f(c * v.x + s * v.z, v.y, c * v.z - s * v.x);
}
fn hero_skin(v: Corner) -> Skinned {
  let rest = vec4f(hero.low.xyz + vec3f(v.place.xyz) / 65535.0 * hero.size.xyz, 1.0);
  let n = hero_oct(v.facing);
  var r0 = vec4f(0.0);
  var r1 = vec4f(0.0);
  var r2 = vec4f(0.0);
  for (var i = 0u; i < 4u; i++) {
    let b = v.bones[i] * 3u;
    r0 += hero_bone(b) * v.weights[i];
    r1 += hero_bone(b + 1u) * v.weights[i];
    r2 += hero_bone(b + 2u) * v.weights[i];
  }
  return Skinned(hero_turned(vec3f(dot(r0, rest), dot(r1, rest), dot(r2, rest))),
                 normalize(hero_turned(vec3f(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n)))));
}

// ---- the sun's picture ----
@vertex fn vs_sun(v: Corner) -> @builtin(position) vec4f {
  // An outline lies round the whole body, and would keep the sun off it.
  if (v.finish.w > 0.5) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  return vec4f(hero_in_sun(hero_skin(v).pos), 1.0);
}

// ---- the body ----
struct Body {
  @builtin(position) clip: vec4f,
  @location(0) pos: vec3f,          // from the feet
  @location(1) nrm: vec3f,
  @location(2) uv: vec2f,
  @location(3) finish: vec4f,
  @location(4) @interpolate(flat) paint: vec4f,
}
@vertex fn vs_body(v: Corner) -> Body { return hero_vertex(v); }
fn hero_vertex(v: Corner) -> Body {
  let s = hero_skin(v);
  var o: Body;
  o.clip = ws_frame.view_proj * vec4f(s.pos + hero.rel.xyz, 1.0);
  o.clip.z *= HERO_RAISED;
  o.pos = s.pos;
  o.nrm = s.nrm;
  o.uv = v.uv;
  o.finish = v.finish;
  o.paint = hero_paint(v.place.w);
  return o;
}
// The ground all round throws light back at somebody, which the two colours of a zone's sky leave out. On a
// wall in the shade nobody misses it, on a body that one looks at all the time everybody does.
const HERO_FILL = 1.45;
// And one must see one's own hero in the darkest night: at least so much light comes from all round, in the
// sky's colour, though half white, or red cloth would be black.
const HERO_LEAST = 0.9;
// Others don't need that, or a crowd would glow in the dark.
const THEIR_LEAST = 0.3;
fn hero_pixel(pos: vec3f, nrm: vec3f, px: vec2f, sun: f32) -> PixelIn {
  let z = ws_zones[hero.place.x];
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
  p.sky = hero_gets().y;
  p.time = ws_frame.cam_pos.w;
  p.px = px;
  p.air = ws_air(at, view, dist, z.box_min.xyz, z.box_max.xyz);
  return p;
}
// ---- one body turns into another: from the feet up the next takes the place of the last ----
// Over so many metres the two fade into each other, and so high the light is that runs along there.
const HERO_SOFT = 0.09;
const HERO_SEAM = 0.07;
// How much of the body is there, so high over its feet.
fn hero_there(high: f32) -> f32 {
  let c = hero.change;
  return smoothstep(c.x - HERO_SOFT, c.x + HERO_SOFT, high) * (1.0 - smoothstep(c.y - HERO_SOFT, c.y + HERO_SOFT, high));
}
fn hero_seam(high: f32) -> vec3f {
  let d = (vec2f(high) - hero.change.xy) / HERO_SEAM;
  return vec3f(0.2, 0.23, 0.29) * (exp(-d.x * d.x) + exp(-d.y * d.y));
}
// The shape of a body in nothing but light. The colours are the film's on the screen, by height over the feet: a
// greyish blue at the feet, lavender at the hips, nearly white from the chest up. It has almost no form of its own
// there, only an edge: paler than the legs, and darker than the head, so that both can be told from what is behind.
const HERO_HIGH = array<f32, 5>(0.1, 0.5, 0.92, 1.28, 1.65);
const HERO_LIT = array<vec3f, 5>(vec3f(0.07, 0.15, 0.34), vec3f(0.16, 0.23, 0.43), vec3f(0.42, 0.42, 0.55),
                                 vec3f(0.75, 0.69, 0.72), vec3f(0.87, 0.78, 0.73));
const HERO_EDGE = array<vec3f, 5>(vec3f(0.24, 0.37, 0.61), vec3f(0.33, 0.44, 0.67), vec3f(0.53, 0.56, 0.75),
                                  vec3f(0.6, 0.6, 0.74), vec3f(0.6, 0.58, 0.7));
fn hero_shape(v: Body, nrm: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  var lit = HERO_LIT[0];
  var rim = HERO_EDGE[0];
  for (var i = 1; i < 5; i++) {
    let t = clamp((v.pos.y - HERO_HIGH[i - 1]) / (HERO_HIGH[i] - HERO_HIGH[i - 1]), 0.0, 1.0);
    lit = mix(lit, HERO_LIT[i], t);
    rim = mix(rim, HERO_EDGE[i], t);
  }
  let away = 1.0 - clamp(abs(dot(nrm, p.view)), 0.0, 1.0);
  let c = mix(lit, rim, 0.75 * away * away) * (0.94 + 0.06 * nrm.y) + hero_seam(v.pos.y);
  // No halo that hides it at night: less of all of it, or the colour would go.
  let shown = spirit_shown(c);
  let most = max(max(shown.r, shown.g), max(shown.b, SPIRIT_HEAD));
  let haze = ws_fog(vec3f(0.0), p, z);
  return shown * (SPIRIT_HEAD / most) * (ws_fog(vec3f(1.0), p, z) - haze) + haze * z.sun_col.w;
}
@fragment fn fs_body_edge(v: Body, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let seen = textureSample(hero_picture, hero_smooth, v.uv);
  let there = hero_there(v.pos.y);
  let cloth = v.paint.w > 0.5;
  // An outline would be a second light round the first.
  if (there <= 0.0 || there >= 1.0 || v.finish.w > 0.5 || (cloth && seen.a < 0.45)) { discard; }
  let nrm = normalize(v.nrm) * select(1.0, -1.0, cloth && !front);
  let light = hero_shape(v, nrm, hero_pixel(v.pos, nrm, v.clip.xy, 1.0), ws_zones[hero.place.x]);
  return vec4f(light, 1.0) * (there * hero.low.w);
}
@fragment fn fs_body(v: Body, @builtin(front_facing) front: bool) -> @location(0) vec4f { return hero_body(v, front); }
fn hero_body(v: Body, front: bool) -> vec4f {
  let seen = textureSample(hero_picture, hero_smooth, v.uv);
  let cloth = v.paint.w > 0.5;
  // A spirit's board is drawn by this too, and stays as it is.
  let changes = hero.heart.w == 0.0;
  // An outline is a second skin turned inside out: one sees only what sticks out behind the body.
  let inside = v.finish.w > 0.5 && !front;
  if ((cloth && seen.a < 0.45) || inside || hero_grain(v.clip.xy) >= hero_shown() || (changes && hero_leaves_out(v.pos.y, v.clip.xy)) || hero_is_in_the_way(v.pos, v.clip.xy)) { discard; }
  let painted = select(smoothstep(0.02, 0.9, seen.a), 1.0, cloth);
  let color = seen.rgb * mix(vec3f(1.0), v.paint.rgb, painted);
  let nrm = normalize(v.nrm) * select(1.0, -1.0, cloth && !front);
  let z = ws_zones[hero.place.x];
  ws_first_live = ws_own(z).x;
  ws_lamps_here = hero_light.lamps.xyz;

  let to_sun = z.sun_dir.xyz;
  // Looked up a little above the surface, or it would shade itself.
  let lift = nrm * (0.015 + 0.02 * (1.0 - max(dot(nrm, to_sun), 0.0)));
  let shade = hero_unshaded(hero_in_sun(v.pos + lift), 1.0);
  var p = hero_pixel(v.pos, nrm, v.clip.xy, hero_gets().x * shade);
  p.sky *= HERO_FILL;
  let metal = mix(1.0, v.finish.x, painted);
  let s = Surface(color, 1.0, nrm, clamp(v.finish.y, 0.2, 1.0), color * v.finish.z, metal, 0.0);
  var light = ws_shade(s, p, z);
  let grey = vec3f(0.2126, 0.7152, 0.0722);
  let sky = z.sky_zenith.rgb + z.sky_horizon.rgb;
  let tint = mix(vec3f(1.0), sky / max(dot(sky, grey), 1e-4), 0.35);
  let round = 0.7 + 0.3 * nrm.y;
  let has = dot(mix(z.amb_down.rgb, z.amb_up.rgb, 0.5), grey) * p.sky * z.sun_col.w;
  light += color * tint * max(select(HERO_LEAST, THEIR_LEAST, hero.place.y == 1u) - has, 0.0) * round / (PI * max(z.sun_col.w, 1e-3));
  // Metal shows the sky, which `ws_shade` leaves out.
  light += color * metal * ws_space_sky(reflect(-p.view, nrm), z) * p.sky * (1.0 - 0.5 * s.rough);
  light = ws_fog(light, p, z) * z.sun_col.w;
  // Its own colours come up from the ground.
  let shape = max(hero.change.w, smoothstep(hero.change.z - 0.25, hero.change.z + 0.25, v.pos.y));
  if (changes && shape > 0.0) { light = mix(light, hero_shape(v, nrm, p, z), shape); }
  // Alpha is the look of the final colours, as on everything solid.
  return vec4f(light, ws_look_here(v.clip.xy, z));
}

// ---- its shadow, on whatever of the zone it falls: `find` lists those triangles, and they are drawn once
// more, a little nearer, to darken what is there ----
@group(0) @binding(3) var<storage, read> ws_seen: array<SeenRow>;
@group(0) @binding(4) var<storage, read> ws_instances: array<InstanceRow>;
struct FallsOn { draw: vec4u, corners: array<u32> }
@group(1) @binding(2) var<storage, read> hero_falls_on: FallsOn;

// Depth is 1 / distance. This much nearer lets it win against the same surface, and darkens the grass right
// above it too. The body gets the same, or the ground would cover its soles.
const HERO_RAISED = 1.008;

// `centroid`, as in entry.wgsl: at an edge the middle of a pixel may lie outside the triangle, and the light read there
// can be less than none.
struct Fallen {
  @builtin(position) @invariant clip: vec4f,
  @location(0) @interpolate(perspective, centroid) pos: vec3f,          // from the feet
  @location(1) @interpolate(perspective, centroid) nrm: vec3f,
  @location(2) @interpolate(perspective, centroid) light: vec2f,
}
@vertex fn vs_fallen(@builtin(vertex_index) i: u32) -> Fallen {
  let index = hero_falls_on.corners[i];
  let seen = ws_seen[index >> 6u];
  let inst = ws_instances[seen.instance];
  let s = hero_corner(ws_cluster(seen.cluster), index & 63u, f32(seen.material >> 16u) / 65535.0, inst, hero_base(inst));
  var o: Fallen;
  o.clip = ws_frame.view_proj * vec4f(s.pos + hero.rel.xyz, 1.0);
  o.clip.z *= HERO_RAISED;
  o.pos = s.pos;
  o.nrm = s.nrm;
  o.light = s.light;
  return o;
}
// First only the depth, so that where two surfaces lie close to each other only the nearer one darkens.
@fragment fn fs_nothing() -> @location(0) vec4f { return vec4f(1.0); }
// What is there is multiplied by this.
@fragment fn fs_fallen(v: Fallen) -> @location(0) vec4f {
  let z = ws_zones[hero.place.x];
  let n = normalize(v.nrm);
  let level = dot(z.sun_dir.xyz, n);
  // Never less than none: the sum of both divides below. Two bodies that each multiply by a large number below zero, as
  // when somebody gets off a mount, would leave a pixel thousands of times as bright.
  let light = max(v.light, vec2f(0.0));
  let sky = mix(z.amb_down.rgb, z.amb_up.rgb, n.y * 0.5 + 0.5) * light.y;
  let at = hero_in_sun(v.pos);
  // Away from the body the edge of the shadow is softer, and at last it is gone.
  let behind = dot(HERO_MIDDLE - v.pos, hero.sun.xyz);
  let edge = 1.0 - smoothstep(0.85, 1.0, max(abs(at.x), abs(at.y)));
  let gone = (1.0 - smoothstep(0.5 * HERO_LONG, HERO_LONG, behind)) * smoothstep(0.0, 0.1, level) * edge;
  var shade = (1.0 - hero_unshaded(vec3f(at.xy, min(at.z, 0.999)), 1.2 + max(behind - 1.0, 0.0) * 0.9)) * gone;
  // The body also keeps the sky from the ground right under it.
  let under = 0.45 * exp(-dot(v.pos, v.pos) * 9.0);
  // A spirit's shadow is thinner, and its heart lights the ground around it.
  var glow = vec3f(0.0);
  if (hero.heart.w > 0.0) {
    let to = hero.heart.xyz - v.pos;
    let d2 = dot(to, to);
    let around = 1.0 - smoothstep(0.35, 0.9, length(at.xy));
    glow = vec3f(1.0, 0.74, 0.42) * (0.3 * max(dot(n, to), 0.0) / (sqrt(d2) * (d2 + 0.2)) * around / max(z.sun_col.w, 1e-3));
    shade *= 0.7;
  }
  // The sun that is there, as the ground's own pixel asks for it: in the shade of a tree there is none to take away, though
  // the cook's light says so. Nobody asks where nothing of all this gets to.
  var there = light.x;
  if (shade > 0.0 || under > 1e-4 || hero.heart.w > 0.0) { there = ws_sun(light.x, v.pos + hero.rel.xyz, n, hero.place.x, 0u); }
  let sun = z.sun_col.rgb * max(level, 0.0) * there * hero.size.w;
  // What is taken away, and not what is left: where neither sun nor sky gets to, nothing changes.
  let left = 1.0 - (sun * shade + sky * under - glow) / max(sun + sky, vec3f(1e-4));
  // On ground that the haze of the zone one stands in has turned into sky there is no shadow either.
  var p: PixelIn;
  let to_eye = -(v.pos + hero.rel.xyz);
  p.pos = v.pos + hero.at.xyz;
  p.dist = length(to_eye);
  p.view = to_eye / max(p.dist, 1e-4);
  ws_beyond(vec3f(0.0), p, z);
  return vec4f(mix(vec3f(1.0), left, hero.low.w * hero.sun.w * (1.0 - ws_gone)), 1.0);
}
