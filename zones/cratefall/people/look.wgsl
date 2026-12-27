// How Cratefall's people are painted: that game's own sums for skin, cloth, hair and eyes (its gfx/models.ts), in its light at ten past
// eight (gfx/material.ts and three.js's standard light, with the numbers that src/light.ts reads there). The light is finished here: the
// engine adds only the air, the shade and the picture's own tones.
//
// A corner's kind: bit 0 has a place in the picture (without it the colour is all of its paint), 1 a face, 2 hair, 3 what one carries, 4 belongs to the head. Its colour is the dye,
// as the root of 0.8 of it. A face and an eye keep where they are on the head as it was drawn, from -0.2 to 0.2 m, in stuff.x, colour.a
// and stuff.z; on everything else those are how metallic it is and how bright it shines. stuff.y is how rough it is.
// A look: 0 = how deep the shade of the hat's brim is.
const FACE = 2u;
const HAIR = 4u;
const CARRIED = 8u;
const HEAD = 16u;

const SUN = vec3f(3.31685, 1.95878, 0.8888);
const UP = vec3f(0.54548, 0.78576, 1.11678);
const DOWN = vec3f(1.52807, 1.02001, 0.60327);
const ZENITH = vec3f(0.03692, 0.0818, 0.13656);
const HORIZON = vec3f(0.31179, 0.26707, 0.19815);
const FLOOR = vec3f(0.33621, 0.25046, 0.16403);
const FILL = vec3f(0.16584, 0.18006, 0.23692);
const KEY_RIM = vec3f(0.29, 0.22055, 0.139);
const RIM = vec3f(0.72, 0.69, 0.59) * 0.075;
const GLOWS = 0.95;

fn hump(x: f32, wide: f32) -> f32 { return exp(-(x / wide) * (x / wide)); }
fn sky_seen(d: vec3f, rough: f32) -> vec3f {
  let up = mix(HORIZON, ZENITH, pow(clamp(d.y * mix(1.5, 0.6, rough) + rough * 0.12, 0.0, 1.0), 0.6));
  return mix(up, FLOOR, smoothstep(0.05 + 0.5 * rough, -0.12 - 0.5 * rough, d.y));
}
// three.js's standard light, as the zone's own shaders have it (shaders/common.ts, `lit`).
fn standard(alb: vec3f, rough: f32, metal: f32, b: BodyIn) -> vec3f {
  let nn = b.nrm;
  let nl = max(dot(nn, b.to_sun), 0.0);
  let nv = clamp(dot(nn, b.to_eye), 0.02, 1.0);
  let r = clamp(rough, 0.06, 1.0);
  let f0 = mix(vec3f(0.04), alb, metal);
  let dif = alb * (1.0 - metal);
  let a2 = r * r * r * r;
  let h = normalize(b.to_sun + b.to_eye);
  let nh = max(dot(nn, h), 0.0);
  let d = nh * nh * (a2 - 1.0) + 1.0;
  let vis = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-4);
  let e = 1.0 - max(dot(b.to_eye, h), 0.0);
  let F = f0 + (1.0 - f0) * (e * e * e * e * e);
  var c = SUN * (nl * b.sun) * (dif + F * min(vis * a2 / (d * d), 40.0)) * 0.3183099;
  c += dif * mix(DOWN, UP, nn.y * 0.5 + 0.5) * 0.3183099;
  let q = vec4f(1.0 - r, 0.0425 - 0.0275 * r, 1.04 - 0.572 * r, 0.022 * r - 0.04);
  let g = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y;
  return c + sky_seen(reflect(-b.to_eye, nn), r) * (f0 * (q.z - 1.04 * g) + (q.w + 1.04 * g));
}

fn body_look(b: BodyIn) -> BodyOut {
  // Black metal without a shine takes no light from the engine.
  var o = BodyOut(vec3f(0.0), 1.0, 1.0, 1.0, vec3f(0.0), true, 0.0);
  let dye = b.colour.rgb * b.colour.rgb * 1.25;
  let tex = select(vec4f(1.0), body_picture(b, b.uv, vec4f(0.0, 0.0, 1.0, 1.0), vec2f(1.0)), (b.kind & 1u) != 0u);
  if ((b.kind & CARRIED) != 0u) {
    o.glow = standard(dye * tex.rgb, b.stuff.y, b.stuff.x, b) + dye * tex.rgb * b.colour.a * 4.0 * GLOWS;
    return o;
  }
  let on_head = (b.kind & HEAD) != 0u;
  let face = (b.kind & FACE) != 0u;
  let q = (vec3f(b.stuff.x, b.colour.a, b.stuff.z) - 0.5) * 0.4;
  var paint = smoothstep(0.02, 0.9, tex.a);
  if ((b.kind & HAIR) != 0u) {
    // Fibres near by. Further off a pixel has the mean of them, and what is left of a lock would be holes.
    if (tex.a < mix(0.42, 0.2, smoothstep(4.0, 16.0, b.dist))) { o.there = false; return o; }
    paint = 1.0;
  }
  var alb = tex.rgb * mix(vec3f(1.0), dye, paint);
  var metal = select(b.stuff.x, 0.0, on_head);
  metal = max(metal, 1.0 - paint);
  var rough = mix(0.42, b.stuff.y, paint);
  let brim = body_number(0u).x * smoothstep(-0.12, 0.01, q.y);
  if (face) {
    alb *= mix(vec3f(1.0), vec3f(0.27, 0.22, 0.24), brim);
    let ax = abs(q.x);
    let front = smoothstep(0.03, 0.075, q.z);
    let lx = q.x / 0.042;
    let ly = q.x / 0.039;
    let upper = step(-0.0925, q.y) * smoothstep(0.0, 0.003, -0.0925 + 0.0118 * pow(max(0.0, 1.0 - lx * lx), 0.8) - q.y);
    let lower = step(q.y, -0.0925) * smoothstep(0.0, 0.003, q.y - (-0.0925 - 0.0138 * pow(max(0.0, 1.0 - ly * ly), 0.7)));
    let lips = front * max(upper, lower);
    let lid = front * hump(ax - 0.061, 0.03) * hump(q.y - 0.004, 0.011);
    let hollow = front * hump(ax - 0.058, 0.03) * hump(q.y + 0.036, 0.011);
    let cheek = front * hump(ax - 0.088, 0.036) * hump(q.y + 0.062, 0.026);
    let oily = front * max(hump(q.x, 0.02) * hump(q.y + 0.045, 0.03), 0.8 * hump(q.x, 0.06) * hump(q.y - 0.075, 0.03));
    let socket = front * hump(ax - 0.056, 0.036) * hump(q.y - 0.008, 0.015);
    let under_nose = front * hump(q.x, 0.022) * hump(q.y + 0.071, 0.008);
    let under_lip = front * hump(q.x, 0.03) * hump(q.y + 0.121, 0.01);
    let nose_side = front * hump(ax - 0.021, 0.008) * hump(q.y + 0.04, 0.026);
    let under_cheek = hump(ax - 0.078, 0.03) * hump(q.y + 0.092, 0.03);
    alb *= mix(vec3f(1.0), vec3f(0.56, 0.5, 0.52), min(1.0, 0.62 * socket + 0.5 * under_nose + 0.42 * under_lip + 0.3 * nose_side + 0.26 * under_cheek));
    alb *= mix(vec3f(1.0), vec3f(0.9, 0.66, 0.64), 0.55 * lips);
    alb *= mix(vec3f(1.0), vec3f(0.86, 0.8, 0.86), 0.5 * hollow);
    alb *= mix(vec3f(1.0), vec3f(1.07, 0.9, 0.87), 0.45 * cheek);
    rough = clamp(rough - 0.3 * lips - 0.2 * lid - 0.14 * oily + 0.1 * cheek + 0.05 * hollow, 0.2, 1.0);
  }
  var c = standard(alb, rough, metal, b);
  let nv = clamp(dot(b.nrm, b.to_eye), 0.0, 1.0);
  c += RIM * (pow(1.0 - nv, 3.0) * (0.35 + 0.65 * clamp(b.nrm.y * 0.5 + 0.7, 0.0, 1.0)));
  c += KEY_RIM * (pow(1.0 - nv, 2.4) * smoothstep(-0.25, 0.75, dot(b.nrm, b.to_sun))) * (0.45 + 1.1 * alb);
  c += alb * FILL * (0.6 + 0.4 * clamp(b.nrm.y * 0.5 + 0.5, 0.0, 1.0));
  if (!on_head) { c += dye * tex.rgb * (b.colour.a * 4.0 * GLOWS); }
  // An eye: wet, set back in its socket, and in the shade of its lid and of a brim.
  if (on_head && !face && b.stuff.y < 0.16) {
    let bright = dot(alb, vec3f(0.3, 0.6, 0.1));
    let shut = body_number(0u).x * smoothstep(-0.12, 0.01, q.y);
    c *= mix(1.0, 0.52, shut) * mix(1.0, 0.5, smoothstep(-0.0115, -0.0045, q.y));
    c += alb * 0.3 * (1.0 - smoothstep(0.2, 0.55, bright));
    c *= mix(1.0, 0.74, smoothstep(0.45, 0.8, bright));
    let side = normalize(cross(vec3f(0.0, 1.0, 0.0), b.to_eye));
    let glint = smoothstep(0.4, 0.8, pow(clamp(dot(b.nrm, normalize(-0.2 * side + 0.08 * cross(b.to_eye, side) + 0.98 * b.to_eye)), 0.0, 1.0), 260.0));
    c = mix(c, vec3f(0.95, 0.93, 0.9), glint * 0.65 * (1.0 - 0.62 * shut));
  }
  o.glow = max(c, vec3f(0.0));
  return o;
}
