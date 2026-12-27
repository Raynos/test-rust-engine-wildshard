// The people who live in a zone. Their bones, their ground light and the spots under their feet are a crowd's
// (hero_crowd_steps.wgsl, hero_crowd.wgsl), but every one has a shape of their own, and most of their colours lie on the
// corners. It follows hero.wgsl and spirit.wgsl. In their row `board.x` is how tall they are, `board.y` whose look they have.

struct FolkLook {
  what: vec4f,                // x = shape, y = tall, z = below 0 without a picture, w = an eye's radius
  dyes: array<vec4f, 7>,      // or the hair at its roots and tips, the iris and the ring round it
  eyes: array<vec4f, 2>,      // the middle of each
  skin: vec4f,                // where in the sheet: left, top, width, height
  locks: vec4f,
}
@group(1) @binding(5) var<storage, read> folk_looks: array<FolkLook>;

struct FolkCorner {
  @location(0) place: vec4u,    // in the box; w = kind, dye and weave
  @location(1) facing: vec2f,
  @location(2) uv: vec2f,
  @location(3) bones: vec4u,
  @location(4) weights: vec4f,
  @location(5) colour: vec4f,
  @location(6) stuff: vec4f,    // metal, roughness, how worn
}
struct FolkBody {
  @builtin(position) clip: vec4f,
  @location(0) pos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(perspective, centroid) colour: vec4f,
  @location(4) stuff: vec3f,
  @location(5) rest: vec3f,
  @location(6) @interpolate(flat) who: u32,
  @location(7) @interpolate(flat) kind: u32,
}
const FOLK_CLOTH = 0u;
const FOLK_SKIN = 1u;
const FOLK_EYE = 2u;
const FOLK_HAIR = 3u;

@vertex fn vs_folk(v: FolkCorner, @builtin(instance_index) i: u32) -> FolkBody {
  let who = crowd_order[i];
  crowd_is(who);
  let row = who & 511u;
  let tall = crowd_rows[row].board.x;
  let look = u32(crowd_rows[row].board.y);
  let s = hero_skin(Corner(v.place, v.facing, v.uv, v.bones, v.weights, vec4f(0.0)));
  let kind = v.place.w & 3u;
  let dye = (v.place.w >> 2u) & 7u;
  var o: FolkBody;
  o.pos = s.pos * tall;
  o.nrm = s.nrm;
  o.clip = ws_frame.view_proj * vec4f(o.pos + hero.rel.xyz, 1.0);
  o.clip.z *= HERO_RAISED;
  o.uv = v.uv;
  o.colour = v.colour;
  if (kind == FOLK_CLOTH && dye > 0u) { o.colour = vec4f(v.colour.rgb * folk_looks[look].dyes[dye - 1u].rgb, v.colour.a); }
  o.stuff = v.stuff.xyz;
  o.rest = crowd_kind.low.xyz + vec3f(v.place.xyz) / 65535.0 * crowd_kind.size.xyz;
  o.who = who;
  o.kind = kind | (look << 2u);
  return o;
}
// A picture that goes round, out of the sheet that holds them all. The way over its edge isn't one of its own.
fn folk_seen(uv: vec2f, tile: vec4f, dx: vec2f, dy: vec2f) -> vec4f {
  let texel = 0.75 / (vec2f(textureDimensions(hero_picture)) * tile.zw);
  return textureSampleGrad(hero_picture, hero_smooth, tile.xy + clamp(fract(uv), texel, 1.0 - texel) * tile.zw, dx * tile.zw, dy * tile.zw);
}
fn folk_noise(p: vec3f) -> f32 { return sin(p.x * 1.7 + sin(p.y * 2.3)) * sin(p.y * 1.9 + sin(p.z * 2.1)) * sin(p.z * 1.6 + sin(p.x * 2.6)); }

struct Coloured { color: vec3f, metal: f32, rough: f32, sky: f32, there: bool }
// The room's own sums for each.
fn folk_colour(v: FolkBody, front: bool) -> Coloured {
  let look = v.kind >> 2u;
  let kind = v.kind & 3u;
  let dx = dpdx(v.uv);
  let dy = dpdy(v.uv);
  let c = clamp(v.colour, vec4f(0.0), vec4f(1.0));
  if (kind == FOLK_CLOTH) {
    let lin = c.rgb * c.rgb * (c.rgb * 0.305 + 0.683) + c.rgb * 0.0125;
    let blot = 0.6 * folk_noise(v.rest * 28.0) + 0.4 * folk_noise(v.rest * 90.0);
    let worn = v.stuff.z;
    let dyed = lin * (1.0 + 0.13 * blot);
    let dusty = mix(dyed, dyed * 0.55 + vec3f(0.16, 0.075, 0.04) * 0.55, clamp(worn + blot * 0.3 * worn, 0.0, 0.8));
    return Coloured(dusty * mix(select(0.32, 0.6, front), 1.0, v.stuff.x), v.stuff.x, clamp(v.stuff.y, 0.12, 1.0), c.a, true);
  }
  if (kind == FOLK_SKIN) {
    let sky = c.a;
    if (c.b > 0.5) { return Coloured(vec3f(0.3, 0.075, 0.06) * (0.3 + 0.5 * sky), 0.0, 0.4, sky, true); }
    let seen = folk_seen(v.uv, folk_looks[look].skin, dx, dy).rgb;
    return Coloured(seen * mix(vec3f(0.46, 0.58, 0.8), vec3f(0.62, 0.7, 0.75), c.r), 0.0, 0.55, max(sky, 0.1), true);
  }
  if (kind == FOLK_EYE) {
    let r = length((fract(v.uv) - 0.5) * 0.04) / 0.0059;
    let across = clamp(abs(v.rest.x - folk_looks[look].eyes[u32(c.g + 0.5)].x) / max(folk_looks[look].what.w, 1e-4), 0.0, 1.0);
    let white = mix(vec3f(0.46, 0.415, 0.375), vec3f(0.4, 0.22, 0.18), 0.7 * smoothstep(0.62, 0.98, across));
    let near = 1.0 - smoothstep(0.5, 1.02, r);
    let edge = 1.0 - smoothstep(0.8, 1.0, r);
    let iris = mix(folk_looks[look].dyes[3].rgb, folk_looks[look].dyes[2].rgb, near) * (0.28 + 0.72 * edge) * smoothstep(0.33, 0.41, r);
    return Coloured(mix(white, iris, 1.0 - smoothstep(0.94, 1.06, r)) * 0.8, 0.0, 0.2, 0.85, true);
  }
  let column = floor(c.r * 255.0 + 0.5);
  let at = vec2f((min(column, 7.0) + fract(v.uv.x) * 0.96 + 0.02) / 8.0, v.uv.y);
  let lock = folk_seen(at, folk_looks[look].locks, vec2f(dx.x * 0.12, dx.y), vec2f(dy.x * 0.12, dy.y));
  let hue = mix(folk_looks[look].dyes[0].rgb, folk_looks[look].dyes[1].rgb, clamp(0.6 * smoothstep(0.05, 0.9, v.uv.y) + 0.4 * c.g, 0.0, 1.0));
  // What lies under the locks is whole.
  return Coloured(hue * (lock.r * lock.r * 1.2 + 0.18) * (0.4 + 0.6 * lock.g), 0.0, 0.62, c.a, column > 7.0 || lock.a > 0.24);
}
@fragment fn fs_folk(v: FolkBody, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  crowd_is_lit(v.who);
  let c = folk_colour(v, front);
  if (!c.there || crowd_leaves_out(v.clip.xy)) { discard; }
  let z = ws_zones[hero.place.x];
  ws_first_live = ws_own(z).x;
  ws_lamps_here = hero_light.lamps.xyz;
  let nrm = normalize(v.nrm) * select(-1.0, 1.0, front);
  var p = hero_pixel(v.pos, nrm, v.clip.xy, hero_gets().x);
  // Their own folds keep some of the sky off, as the room has painted them in.
  p.sky *= HERO_FILL * c.sky;
  var light = ws_shade(Surface(c.color, 1.0, nrm, clamp(c.rough, 0.2, 1.0), vec3f(0.0), c.metal, 0.0), p, z);
  let grey = vec3f(0.2126, 0.7152, 0.0722);
  let has = dot(mix(z.amb_down.rgb, z.amb_up.rgb, 0.5), grey) * p.sky * z.sun_col.w;
  light += c.color * max(THEIR_LEAST - has, 0.0) * (0.7 + 0.3 * nrm.y) / (PI * max(z.sun_col.w, 1e-3));
  light += c.color * c.metal * ws_space_sky(reflect(-p.view, nrm), z) * p.sky * (1.0 - 0.5 * c.rough);
  return vec4f(ws_fog(light, p, z) * z.sun_col.w, z.sky_ground.w);
}
