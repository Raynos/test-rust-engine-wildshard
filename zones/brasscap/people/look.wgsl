// How Brasscap's people are coloured: the sums of that game's own shaders for cloth, skin, eyes and hair.
//
// A corner's kind: bits 0 to 2 say what it is, 3 to 5 which dye it takes (0: none), 6 to 8 how it is woven.
// A look: 0 = an eye's radius; 1 to 7 = the dyes, or the hair at its roots and tips, the iris and the ring round it;
// 8 and 9 = the middle of each eye; 10 = the skin in the picture; 11 = the locks of hair there.
const CLOTH = 0u;
const SKIN = 1u;
const EYE = 3u;

fn blots(p: vec3f) -> f32 { return sin(p.x * 1.7 + sin(p.y * 2.3)) * sin(p.y * 1.9 + sin(p.z * 2.1)) * sin(p.z * 1.6 + sin(p.x * 2.6)); }

// ---- the light that game gives whatever moves (its base/light.ts and base/rim.ts). The zone's own sky light is (0.62, 0.41, 0.54)
// from above and SKY's ground from below; there it is 1.8 times that, and more where little of the sky is seen.
const SKY_TIMES = 1.8;
// The sun's light off the country. Here it is what the open plain has, as the zone keeps none for each place.
const BOUNCE = vec3f(4.1, 2.0, 1.45);
const BOUNCED = vec3f(0.02, 0.2, 0.03);
// The low sun's edge on a body, for those that nobody fights.
const EDGE = vec3f(4.4, 2.7, 1.25) * 0.22;
const EDGE_TAKES = 1.1;
const EDGE_FLOOR = 0.13;
const EDGE_MOST = 1.9;

// The way to the sun as the picture has it: its part along the line of sight taken out, and a little from above.
fn edge_way(b: BodyIn) -> vec3f { return normalize(b.to_sun - b.to_eye * dot(b.to_sun, b.to_eye) + vec3f(0.0, 0.12, 0.0)); }
// What is left of a colour on the side that looks away from it.
fn edge_fall(b: BodyIn, to: vec3f) -> f32 { return 1.0 - smoothstep(-0.2, 0.75, -dot(b.nrm, to)) * min(EDGE.r * 0.2, 0.5); }
fn edge_on(b: BodyIn, way: vec3f, own: vec3f, sky: f32) -> vec3f {
  let far = smoothstep(3.0, 14.0, b.dist);
  let to = dot(b.nrm, way);
  let side = smoothstep(mix(0.32, 0.2, far), mix(0.96, 0.8, far), to);
  let thin = smoothstep(0.55, 1.0, 1.0 - max(dot(b.nrm, b.to_eye), 0.0)) * smoothstep(0.0, 0.85, to);
  let face = mix(own * EDGE_TAKES, vec3f(1.0), EDGE_FLOOR) * side * side;
  let line = mix(own * EDGE_TAKES, vec3f(1.0), 0.17) * thin * 0.7;
  let edge = EDGE * max(face, line) * (smoothstep(0.8, 3.6, b.dist) * 0.55 + 0.45);
  return edge * min(EDGE_MOST / max(max(edge.r, edge.g), max(edge.b, 1e-3)), 1.0) * smoothstep(0.1, 0.6, sky);
}
// The surface's own folds are in `sky` already. Cloth alone falls off on the side that looks away; of the edge skin has
// 0.8, hair 0.45 and an eye none.
// ---- indoors. The zone's lamps are painted onto its walls and floors, so whoever stands between them brings the same lamps along, and
// what comes in of the sky (that game's `roofed`, `Lamps`). It all goes into `glow`: the light the zone knows there is none.
struct Indoors { mid: vec3f, half: vec3f, front: vec3f, fill: vec2f, first: u32, end: u32 }
struct Lamp { at: vec3f, radius: f32, color: vec3f }
const ROOMS = array<Indoors, @rooms_many>(@rooms);
const LAMPS = array<Lamp, @lamps_many>(@lamps);
const ROOM_TINT = vec3f(1.08, 0.98, 0.92);
const SKY_ABOVE = vec3f(0.62, 0.41, 0.54);
const SKY_BELOW = vec3f(@ground);
fn in_a_room(b: BodyIn, made: BodyOut, room: Indoors, at: vec3f) -> BodyOut {
  var o = made;
  let up = b.nrm.y * 0.5 + 0.5;
  let away = max(-dot(b.nrm.xz, normalize(b.to_sun.xz)), 0.0);
  let down = max(-b.nrm.y, 0.0);
  let bounced = BOUNCED.x * away * away + BOUNCED.y * down * down + BOUNCED.z * (1.0 - away * away - down * down);
  let fill = mix(room.fill.y, room.fill.x, smoothstep(-1.0, 1.1, dot(at - room.mid, room.front)));
  var light = (mix(SKY_BELOW, SKY_ABOVE, up * up * (3.0 - 2.0 * up)) * SKY_TIMES + BOUNCE * bounced) * ROOM_TINT * (fill * o.sky);
  for (var i = room.first; i < room.end; i++) {
    let lamp = LAMPS[i];
    let to = lamp.at - at;
    let far = max(length(to), 0.35);
    let left = max(1.0 - pow(far / lamp.radius, 4.0), 0.0);
    light += lamp.color * (max(dot(b.nrm, to) / far, 0.0) * left * left * pow(far, -1.6));
  }
  o.glow += o.color * (1.0 - 0.5 * o.metal) * light;
  o.sky = 0.0;
  return o;
}

fn in_that_light(b: BodyIn, made: BodyOut, kind: u32) -> BodyOut {
  let at = body_place(b) + 250.0;
  for (var i = 0u; i < @rooms_manyu; i++) {
    if (all(abs(at - ROOMS[i].mid) < ROOMS[i].half)) { return in_a_room(b, made, ROOMS[i], at); }
  }
  var o = made;
  let sky = o.sky;
  let away = max(-dot(b.nrm.xz, normalize(b.to_sun.xz)), 0.0);
  let down = max(-b.nrm.y, 0.0);
  let bounced = BOUNCED.x * away * away + BOUNCED.y * down * down + BOUNCED.z * (1.0 - away * away - down * down);
  let sees = b.open + smoothstep(0.0, 0.1, b.open) * 0.5 * (1.0 - b.open);
  let way = edge_way(b);
  if (kind == CLOTH) { o.color *= edge_fall(b, way); }
  var edge = vec3f(0.0);
  if (kind != EYE) { edge = edge_on(b, way, o.color * select(1.0, 0.6, kind == CLOTH), sky) * select(select(0.45, 0.8, kind == SKIN), 1.0, kind == CLOTH); }
  o.sky = sky * SKY_TIMES * sees / max(b.open, 0.02);
  o.glow += o.color * (1.0 - o.metal) * BOUNCE * bounced * sky + edge;
  return o;
}

fn body_look(b: BodyIn) -> BodyOut { return in_that_light(b, body_made(b), b.kind & 7u); }
fn body_made(b: BodyIn) -> BodyOut {
  let kind = b.kind & 7u;
  let dye = (b.kind >> 3u) & 7u;
  // The gloss of each is what that game calls its specularIntensity: less where little of the sky is seen.
  var o = BodyOut(vec3f(0.0), 0.0, 1.0, 1.0, vec3f(0.0), true, 1.0);
  if (kind == CLOTH) {
    var c = b.colour;
    if (dye > 0u) { c = vec4f(c.rgb * body_number(dye).rgb, c.a); }
    c = clamp(c, vec4f(0.0), vec4f(1.0));
    let lin = c.rgb * c.rgb * (c.rgb * 0.305 + 0.683) + c.rgb * 0.0125;
    let blot = 0.6 * blots(b.rest * 28.0) + 0.4 * blots(b.rest * 90.0);
    let worn = b.stuff.z;
    let dyed = lin * (1.0 + 0.13 * blot);
    let dusty = mix(dyed, dyed * 0.55 + vec3f(0.16, 0.075, 0.04) * 0.55, clamp(worn + blot * 0.3 * worn, 0.0, 0.8));
    o.color = dusty * mix(select(0.32, 0.6, b.front), 1.0, b.stuff.x);
    o.metal = b.stuff.x;
    o.rough = clamp(b.stuff.y, 0.12, 1.0);
    o.sky = c.a;
    o.gloss = mix(0.5 * c.a, 1.0, b.stuff.x);
    return o;
  }
  let c = clamp(b.colour, vec4f(0.0), vec4f(1.0));
  if (kind == SKIN) {
    o.sky = c.a;
    // The painted hair over the skull.
    if (c.b > 0.5) {
      o.color = vec3f(0.3, 0.075, 0.06) * (0.3 + 0.5 * c.a);
      o.rough = 0.4;
      o.gloss = 0.8 * max(c.a, 0.1);
      return o;
    }
    o.color = body_picture(b, b.uv, body_number(10u), vec2f(1.0)).rgb * mix(vec3f(0.46, 0.58, 0.8), vec3f(0.62, 0.7, 0.75), c.r);
    o.rough = 0.55;
    o.sky = max(c.a, 0.1);
    o.gloss = 0.8 * o.sky;
    return o;
  }
  if (kind == EYE) {
    let r = length((fract(b.uv) - 0.5) * 0.04) / 0.0059;
    let across = clamp(abs(b.rest.x - body_number(8u + u32(c.g + 0.5)).x) / max(body_number(0u).x, 1e-4), 0.0, 1.0);
    let white = mix(vec3f(0.46, 0.415, 0.375), vec3f(0.4, 0.22, 0.18), 0.7 * smoothstep(0.62, 0.98, across));
    let near = 1.0 - smoothstep(0.5, 1.02, r);
    let edge = 1.0 - smoothstep(0.8, 1.0, r);
    let iris = mix(body_number(4u).rgb, body_number(3u).rgb, near) * (0.28 + 0.72 * edge) * smoothstep(0.33, 0.41, r);
    o.color = mix(white, iris, 1.0 - smoothstep(0.94, 1.06, r)) * 0.8;
    o.rough = 0.2;
    o.sky = 0.85;
    return o;
  }
  let column = floor(c.r * 255.0 + 0.5);
  let at = vec2f((min(column, 7.0) + fract(b.uv.x) * 0.96 + 0.02) / 8.0, b.uv.y);
  let lock = body_picture(b, at, body_number(11u), vec2f(0.12, 1.0));
  let hue = mix(body_number(1u).rgb, body_number(2u).rgb, clamp(0.6 * smoothstep(0.05, 0.9, b.uv.y) + 0.4 * c.g, 0.0, 1.0));
  o.color = hue * (lock.r * lock.r * 1.2 + 0.18) * (0.4 + 0.6 * lock.g);
  o.rough = 0.62;
  o.gloss = 0.2;
  o.sky = c.a;
  // What lies under the locks is whole.
  o.there = column > 7.0 || lock.a > 0.24;
  return o;
}
