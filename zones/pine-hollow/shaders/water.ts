// River, pond and waterfall, from the room's src/world/water.ts.
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { SKYLIGHT } from './light.ts';

/** `runs`: the pattern is pushed along y for as long as the page is open, so it begins again every 289 squares. Some thousand squares out a number on the
 *  graphics card has too few digits left for the sum: after half an hour the waterfall moved a third less, and after two hours it nearly stood still. */
const NOISE = (name: string, runs = false): string => /* wgsl */ `
fn ${name}_h(at: vec2f) -> f32 { let q = ${runs ? 'vec2f(at.x, at.y - 289.0 * trunc(at.y / 289.0))' : 'at'}; var p = fract(q * vec2f(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
fn ${name}_n(p: vec2f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(${name}_h(i), ${name}_h(i + vec2f(1.0, 0.0)), f.x), mix(${name}_h(i + vec2f(0.0, 1.0)), ${name}_h(i + vec2f(1.0, 1.0)), f.x), f.y);
}
fn ${name}_f(p: vec2f) -> f32 { return ${name}_n(p) * 0.6 + ${name}_n(p * 2.13 + 7.1) * 0.3 + ${name}_n(p * 4.7 + 3.3) * 0.1; }`;

/** Seconds that one of two passes is pushed for. */
const TURN = '4.0';
/** `extra` is the depth in metres and the way the water runs. It mirrors a painted sky and treeline, as the room's does. That way changes from place to place,
 *  and a pattern that is pushed by it for good gets squeezed into stripes, more with every second the page runs. So two take turns, each pushed for `TURN`
 *  seconds and then set back while it can't be seen. Everywhere: the cook joins triangles without looking at `extra`, so a mark on some of them wouldn't last. */
const water: Shader = wgsl({
  name: 'pine_water', params: { fallX: 0, fallZ: 0, fallWide: 6 }, extra: ['aWater'],
  code: /* wgsl */ `${NOISE('pine_water')}
/** How steep the noise is at a place. Worked out, which takes four corners of one square; to feel for it takes three samples of four. */
fn pine_water_s(p: vec2f) -> vec2f {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let v = 6.0 * f * (1.0 - f);
  let a = pine_water_h(i); let b = pine_water_h(i + vec2f(1.0, 0.0)); let c = pine_water_h(i + vec2f(0.0, 1.0)); let d = pine_water_h(i + vec2f(1.0, 1.0));
  return v * vec2f(mix(b - a, d - c, u.y), mix(c - a, d - b, u.x));
}
/** The same for the three sizes together. The finer ones count a little less, as they did when it was felt for 0.12 apart. */
fn pine_water_steep(p: vec2f) -> vec2f { return pine_water_s(p) * 0.6 + pine_water_s(p * 2.13 + 7.1) * 0.623 + pine_water_s(p * 4.7 + 3.3) * 0.418; }
/** How the ripples lean, pushed for so long; t is for what drifts alike everywhere. */
fn pine_water_lean(at: vec2f, run: vec2f, t: f32) -> vec2f {
  let q1 = at * 0.55 - run * 2.2 + vec2f(t * 0.05, t * 0.03); let q2 = at * 1.3 - run * 3.4 - vec2f(t * 0.07, -t * 0.05); let q3 = at * 3.1 - run * 4.0 + vec2f(-t * 0.11, t * 0.09);
  return -(pine_water_steep(q1 + 0.06) + pine_water_steep(q2 + 0.06) * 0.5 + pine_water_steep(q3 + 0.06) * 0.22);
}
/** The two that take turns: how long each has been pushed, from the middle of its turn, how much it counts, and where on the pattern it is this time. */
struct pine_water_two { t: vec2f, much: vec2f, a: vec2f, b: vec2f }
fn pine_water_turn(t: f32) -> pine_water_two {
  // The places begin again after 64 turns, for the same reason as the waterfall's.
  let u = vec2f(t / ${TURN}, t / ${TURN} + 0.5); let f = fract(u); let k = floor(u) - 64.0 * floor(u / 64.0); let w = 1.0 - abs(f * 2.0 - 1.0);
  // Two patterns mixed are flatter than one: made up for here.
  return pine_water_two((f - 0.5) * ${TURN}, w / length(w), k.x * vec2f(7.31, 3.17), k.y * vec2f(7.31, 3.17) + 19.7);
}
/** A pattern pushed along, from 0 to 1. */
fn pine_water_go(at: vec2f, push: vec2f, two: pine_water_two) -> f32 {
  return 0.5 + (pine_water_f(at - push * two.t.x + two.a) - 0.5) * two.much.x + (pine_water_f(at - push * two.t.y + two.b) - 0.5) * two.much.y;
}
fn surface_pine_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let deep = max(p.extra.x, 0.0); let fl = p.extra.yz; let at = p.pos.xz; let t = p.time; let fall = vec2f($fallX, $fallZ);
  let two = pine_water_turn(t); var lean = vec2f(0.0);
  // Ripples finer than a pixel flatten out, or far water glitters.
  let calm = 1.0 - smoothstep(0.25, 1.5, max(length(p.ddx_pos.xz), length(p.ddy_pos.xz)));
  if (calm > 0.0) { lean = pine_water_lean(at + two.a, fl * two.t.x, t) * two.much.x + pine_water_lean(at + two.b, fl * two.t.y, t) * two.much.y; }
  let amp = (0.05 + length(fl) * 0.2 + 0.12 * smoothstep($fallWide * 2.2, $fallWide * 0.3, length(at - fall))) * calm;
  let n = normalize(vec3f(lean.x * amp, 1.0, lean.y * amp));

  var r = reflect(-p.view, normalize(vec3f(n.x * 3.5, n.y, n.z * 3.5))); r.y = abs(r.y);
  let f = 0.03 + 0.97 * pow(1.0 - max(dot(n, p.view), 0.0), 5.0);
  let sky = mix(vec3f(1.05, 0.9, 0.68), vec3f(0.3, 0.42, 0.6), pow(r.y, 0.55)); let az = atan2(r.z, r.x);
  let line = 0.36 + 0.34 * pine_water_n(vec2f(az * 5.0, 1.7)) + 0.1 * pine_water_n(vec2f(az * 23.0, 4.1));
  let trees = mix(vec3f(0.009, 0.017, 0.014), vec3f(0.045, 0.07, 0.035), smoothstep(0.0, line, r.y));
  let gap = smoothstep(0.3, 0.75, pine_water_n(vec2f(az * 9.0, r.y * 13.0)));
  var mirror = mix(trees, sky * 0.62, smoothstep(line - 0.1, line + 0.26, r.y) * mix(0.3, 1.0, gap));
  let to = fall - at; let far = length(to);
  let column = smoothstep(0.965, 0.998, dot(normalize(r.xz + 1e-4), to / max(far, 0.01))) * smoothstep(0.02, 0.16, r.y) * (1.0 - smoothstep(0.35, 0.95, r.y)) * (1.0 - smoothstep(12.0, 70.0, far));
  mirror = mix(mirror, vec3f(0.78, 0.85, 0.87), column * 0.85);

  let speed = length(fl);
  var lace = (1.0 - smoothstep(0.06, 0.2, deep)) * smoothstep(0.0, 0.05, deep); var streak = smoothstep(0.35, 0.9, speed);
  if (lace > 0.0) { lace *= smoothstep(0.35, 0.75, pine_water_go(at * 2.4, fl * 3.0, two)); }
  if (streak > 0.0) { streak *= smoothstep(0.72, 0.95, pine_water_go(at * 1.6, fl * 5.0, two)); }
  var churn = smoothstep($fallWide * 1.5, $fallWide * 0.25, far);
  if (churn > 0.0) { churn *= smoothstep(0.3, 0.62, pine_water_go(at * 1.5, to / max(far, 0.1) * -0.8, two) + 0.55 * smoothstep($fallWide * 0.7, 0.0, far)); }
  let foam = clamp(lace * (0.25 + speed) + streak * 0.5 + churn, 0.0, 1.0);

  let bed = mix(vec3f(0.16, 0.15, 0.09), vec3f(0.007, 0.019, 0.018), smoothstep(0.0, 1.6, deep));
  let sunlit = dot(bed * z.sun_col.rgb, vec3f(0.33)) * max(dot(n, z.sun_dir.xyz), 0.0) * p.sun / 3.14159;
  var s: Surface;
  s.color = bed * (1.0 - f) * (1.0 - foam); s.nrm = n; s.rough = 0.07; s.metal = 0.0; s.lit = 0.0;
  s.glow = mirror * f * (1.0 - foam) + vec3f(0.85, 0.9, 0.9) * (0.35 + 0.65 * 6.0 * sunlit) * foam;
  s.alpha = max(max(mix(0.3, 0.93, smoothstep(0.0, 1.1, deep)), f), foam) * smoothstep(0.0, 0.14, deep);
  return s;
}`,
});
export const waterMaterial = (fall: { x: number; z: number; wide: number }): SurfaceMaterial => surface(water, { fallX: fall.x, fallZ: fall.z, fallWide: fall.wide }, { name: 'water', alpha: 'blend' });

/** Three sheets one behind another; u counts 0 to 1 across each and 2 more per sheet. */
const fall: Shader = wgsl({
  name: 'pine_fall',
  code: /* wgsl */ `${NOISE('pine_fall', true)}
fn surface_pine_fall(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let u = p.uv; let t = p.time; let sheet = floor(u.x * 0.5); let across = fract(u.x * 0.5) * 2.0; let pace = 2.4 + sheet * 0.5;
  let strands = pine_fall_f(vec2f(u.x * 34.0, u.y * 2.6 - t * pace)) * 0.5 + pine_fall_f(vec2f(u.x * 95.0, u.y * 5.5 - t * pace * 1.5)) * 0.3 + pine_fall_f(vec2f(u.x * 9.0 + 3.0, u.y * 1.1 - t * pace * 0.6)) * 0.34;
  let rag = 0.1 + 0.1 * pine_fall_f(vec2f(u.y * 3.0 - t * 0.7, sheet * 7.0)); let edge = smoothstep(0.0, rag, across) * smoothstep(1.0, 1.0 - rag, across);
  let tear = mix(0.16, 0.44, smoothstep(0.05, 0.9, u.y)) + sheet * 0.05; let white = smoothstep(tear + 0.06, tear + 0.3, strands);
  var s: Surface;
  s.color = mix(vec3f(0.36, 0.48, 0.5), vec3f(1.15, 1.18, 1.2), white) * vec3f(0.738, 0.855, 0.855);
  s.alpha = edge * smoothstep(tear, tear + 0.22, strands) * mix(0.5, 0.96, white) * smoothstep(0.0, 0.04, u.y) * mix(1.0, 0.8, sheet * 0.5);
  s.nrm = p.nrm; s.rough = 0.35; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${SKYLIGHT}
  return s;
}`,
});
export const fallMaterial = (): SurfaceMaterial => surface(fall, {}, { name: 'waterfall', alpha: 'blend', side: 'double' });

/** Each puff has two still, crossed cards, `SPRAY` metres wide and tall, and is a soft ball that rises, grows and thins out inside them. */
export const SPRAY = { wide: 9, tall: 10 };
const spray: Shader = wgsl({
  name: 'pine_spray',
  code: /* wgsl */ `
fn surface_pine_spray(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let strong = 0.5 + 0.5 * fract(p.seed * 7.13); let life = fract(p.seed + p.time * (0.07 + 0.05 * strong));
  let size = (2.6 + 3.2 * fract(p.seed * 3.71)) * (0.6 + 0.9 * life); let at = p.pos - p.origin;
  let r = length(vec2f((p.uv.x - 0.5) * ${SPRAY.wide}.0 - sin(p.seed * 40.0 + p.time * 0.3) * 0.5 * life, at.y - life * (2.2 + 2.6 * strong))) * 2.0 / size;
  var s: Surface;
  s.color = vec3f(0.86, 0.9, 0.9); s.lit = 1.0; s.nrm = p.nrm; s.rough = 1.0; s.metal = 0.0; s.glow = vec3f(0.0);
  // Half each, since two cards cross.
  s.alpha = pow(max(0.0, 1.0 - r), 1.7) * strong * smoothstep(0.0, 0.15, life) * (1.0 - life) * smoothstep(1.5, 5.0, p.dist) * 0.3;
  return s;
}`,
});
export const sprayMaterial = (): SurfaceMaterial => surface(spray, {}, { name: 'spray', alpha: 'blend', side: 'double' });
