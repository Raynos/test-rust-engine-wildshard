// How Mossgate's people are painted: the sums of that game's "cel" look for whatever is alive (its render/toon.ts and render/look.ts),
// at the zone's one hour. Two painted tones, a cool shade and the sun, are laid on as light of their own: the engine adds nothing.
//
// A corner's kind: bit 1 is the ink round the body, bit 2 shines by itself. Its colour has the square root's sort of steps, and in alpha
// how much brighter than 1 it is. A look: 0 = the light under the hills, and 1 there; 1 = the way to the nearest fire, and its strength.
const INK = 2u;
const SHINES = 4u;
const INKED = vec3f(0.0242, 0.0152, 0.0091);
const SUN = vec3f(2.5783, 2.3527, 1.8294);
const SKY = vec3f(0.2548, 0.4426, 0.7518);
const GROUND = vec3f(0.0818, 0.1261, 0.0376);
// The air's warm part towards the sun: the zone's own shaders add the same (shaders/common.ts, `end`).
const WARM = vec3f(0.1077, 0.0685, -0.0881);
const HAZE = 0.001245;

fn bright(c: vec3f) -> f32 { return dot(c, vec3f(0.299, 0.587, 0.114)); }
fn dabbed(b: BodyIn, uv: vec2f, wide: f32) -> f32 {
  var at = b;
  let f = b.dist * 0.0011 * wide;
  at.du = vec2f(f, 0.0);
  at.dv = vec2f(0.0, f);
  return body_picture(at, uv, vec4f(0.0, 0.0, 1.0, 1.0), vec2f(1.0)).r;
}
fn by_day(b: BodyIn, c: vec3f) -> vec3f {
  let up = b.nrm.y * 0.5 + 0.5;
  let ndl = dot(b.nrm, b.to_sun);
  let raw = mix(GROUND, SKY, 0.35 + up * 0.65);
  let fill = mix(bright(raw) * vec3f(0.8, 0.95, 1.12), raw, 0.43);
  let lit = fill * 0.74 + SUN * vec3f(0.78, 0.76, 0.69) * mix(0.69, 1.0, smoothstep(0.35, 0.79, ndl));
  let cool = fill * 0.77 + SUN * vec3f(0.035, 0.042, 0.063) + SUN * vec3f(0.12, 0.12, 0.095) * up * up;
  let shade = max(cool, bright(lit) * 0.34 * vec3f(1.04, 0.98, 0.91));
  let turned = pow(1.0 - max(dot(b.nrm, b.to_eye), 0.0), 3.0);
  let edge = (SUN * smoothstep(-0.2, 0.5, ndl) * b.sun + SKY * 0.35) * turned * 0.35 * 0.5;
  return c * mix(shade, lit, smoothstep(-0.045, 0.21, ndl) * smoothstep(0.18, 0.78, b.sun)) + edge;
}
fn by_fire(b: BodyIn, c: vec3f) -> vec3f {
  let cave = body_number(0u).rgb;
  let fire = body_number(1u);
  var room = max(vec3f(0.0), cave * 1.36 - bright(cave) * 0.36);
  room = mix(room, vec3f(bright(room)), 0.22) / (1.0 + 1.45 * bright(room));
  let face = dot(b.nrm, normalize(vec3f(-0.61, 0.66, 0.43)));
  let key = smoothstep(-0.18, 0.18, face) * mix(0.52, 1.0, smoothstep(0.22, 0.84, face));
  let near = vec3f(1.0, 0.5, 0.17) * fire.w * smoothstep(0.0, 0.5, dot(b.nrm, fire.xyz) * 0.6 + 0.4);
  let turned = pow(1.0 - max(dot(b.nrm, b.to_eye), 0.0), 3.0);
  return c * (vec3f(0.16, 0.145, 0.15) + mix(room, vec3f(bright(room)), 0.52) * (0.35 + key) + near) + cave * 0.5 * turned * 0.35 * 0.5;
}

fn body_look(b: BodyIn) -> BodyOut {
  // Black metal without a shine takes no light from the engine.
  var o = BodyOut(vec3f(0.0), 1.0, 1.0, 1.0, vec3f(0.0), true, 0.0);
  let under = body_number(0u).w > 0.5;
  if ((b.kind & INK) != 0u) {
    o.there = !b.front;
    o.glow = INKED;
  } else {
    let hot = 1.0 + b.colour.a * 8.0;
    var c = pow(b.colour.rgb, vec3f(2.2));
    if ((b.kind & SHINES) != 0u) {
      o.glow = c * hot;
      return o;
    }
    let shines = max(0.0, hot - 1.2) * step(0.004, b.colour.a);
    if (shines == 0.0) {
      let a = b.stuff;   // how its resting surface looks along each axis
      let cloth = dabbed(b, b.rest.xy * 0.83 + b.rest.z * 0.61, 1.0);
      let hp = select(select(b.rest.xy, b.rest.zy, a.x > a.z), b.rest.xz, a.y > max(a.x, a.z));
      let brush = dabbed(b, vec2f(hp.x * 2.6, hp.y * 0.21) + 0.43, 2.6);
      c *= (1.0 + (cloth - 0.5) * 0.2) * (1.0 + (brush - 0.5) * 0.42 * (1.0 - smoothstep(16.0, 34.0, b.dist)));
    }
    if (under) { o.glow = by_fire(b, c); } else { o.glow = by_day(b, c); }
    o.glow += c * shines * 1.6;
  }
  if (!under) {
    let s = max(-dot(b.to_eye, b.to_sun), 0.0);
    o.glow = max(o.glow + WARM * pow(s, 6.0) * (min(exp(b.dist * HAZE), 12.5) - 1.0), vec3f(0.0));
  }
  return o;
}
