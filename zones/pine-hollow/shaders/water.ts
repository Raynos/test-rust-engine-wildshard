// The waterfall and its spray, from the room's src/world/water.ts.
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { SKYLIGHT } from './light.ts';

/** `runs`: the pattern is pushed along for as long as the page is open, so it begins again every 289 squares. Some thousand squares out a number on the
 *  graphics card has too few digits left for the sum: after half an hour the waterfall moved a third less, and after two hours it nearly stood still. */
export const NOISE = (name: string, runs = false): string => /* wgsl */ `
fn ${name}_h(at: vec2f) -> f32 { let q = ${runs ? 'at - 289.0 * trunc(at / 289.0)' : 'at'}; var p = fract(q * vec2f(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
fn ${name}_n(p: vec2f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(${name}_h(i), ${name}_h(i + vec2f(1.0, 0.0)), f.x), mix(${name}_h(i + vec2f(0.0, 1.0)), ${name}_h(i + vec2f(1.0, 1.0)), f.x), f.y);
}
fn ${name}_f(p: vec2f) -> f32 { return ${name}_n(p) * 0.6 + ${name}_n(p * 2.13 + 7.1) * 0.3 + ${name}_n(p * 4.7 + 3.3) * 0.1; }`;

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
