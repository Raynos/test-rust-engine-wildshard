// The forest floor, from the room's src/world/terrain.ts: litter, moss, trodden earth and granite, mixed by four numbers on each point.
import type { Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { SKYLIGHT } from './light.ts';

export const LAYERS = ['needA', 'needN', 'mossA', 'mossN', 'dirtA', 'dirtN', 'rockA', 'rockN'] as const;
const ground: Shader = wgsl({
  name: 'pine_ground', textures: LAYERS, extra: ['splat'],
  code: /* wgsl */ `
fn surface_pine_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.pos; let gn = p.nrm; let k = p.extra; let uv = w.xz * 0.31; let dx = p.ddx_pos.xz * 0.31; let dy = p.ddy_pos.xz * 0.31;
  let macro_ = ws_noise2(w.xz * 0.045) * 0.6 + ws_noise2(w.xz * 0.17 + 7.0) * 0.4; let fine = ws_noise2(w.xz * 1.9);
  let third = vec3f(0.33);
  // Every picture is read only where it shows: a look costs more than all the sums around it. So what lies on top is worked out first.
  let wT = smoothstep(0.0, 0.3, k.g + (fine - 0.5) * 0.35 - 0.3);
  let wR = smoothstep(0.2, 0.42, 1.0 - gn.y + k.b * 0.5 + (macro_ - 0.5) * 0.12);
  var col = vec3f(0.0); var nra = vec4f(0.5, 0.5, 1.0, 1.0); var stone = 0.0;
  // Moss in cushions wherever the ground is left alone; a trodden track is damp earth with pale stones in it.
  let cush = smoothstep(0.46, 0.74, ws_noise2(w.xz * 0.8 + 13.0) * 0.6 + ws_noise2(w.xz * 2.7 + 5.0) * 0.4);
  if (wT < 1.0 && wR < 1.0) {
    let aN = ws_tex(m, $needA, uv * 1.7, dx * 1.7, dy * 1.7).rgb; let aM = ws_tex(m, $mossA, uv * 0.83 + 0.37, dx * 0.83, dy * 0.83).rgb;
    let wM = smoothstep(0.0, 0.28, k.r + cush * 0.25 + (macro_ - 0.5) * 0.5 + (dot(aM, third) - dot(aN, third)) * 0.6 - 0.16);
    col = mix(aN * vec3f(0.92, 0.86, 0.76) * (0.66 + 0.6 * macro_), aM * vec3f(0.52, 0.66, 0.38) * (0.62 + 0.6 * fine), wM);
    if (wM < 1.0) { nra = ws_tex(m, $needN, uv * 1.7, dx * 1.7, dy * 1.7); }
    if (wM > 0.0) { nra = mix(nra, ws_tex(m, $mossN, uv * 0.83 + 0.37, dx * 0.83, dy * 0.83), wM); }
  }
  if (wT > 0.0) {
    let aT = ws_tex(m, $dirtA, uv * 1.5, dx * 1.5, dy * 1.5).rgb; let rut = smoothstep(0.5, 0.95, k.g) * (0.55 + 0.45 * ws_noise2(w.xz * 0.7 + 3.0)); stone = smoothstep(0.2, 0.3, dot(aT, third));
    col = mix(col, aT * mix(vec3f(1.5, 1.32, 1.12) * (1.0 - 0.3 * rut), vec3f(1.5, 1.46, 1.4), stone), wT);
    if (wR < 1.0) { nra = mix(nra, ws_tex(m, $dirtN, uv * 1.5, dx * 1.5, dy * 1.5), wT); }
  }
  let pud = wT * smoothstep(0.7, 0.95, k.g) * smoothstep(0.6, 0.7, ws_noise2(w.xz * 0.42 + 21.0) * 0.7 + ws_noise2(w.xz * 1.3 + 4.0) * 0.3) * (1.0 - stone);
  // Steep ground turns to granite, laid on from three sides, each only where it has a fiftieth of the look.
  var n = normalize(vec3f(gn.x + (nra.x * 2.0 - 1.0) * 0.9 * (1.0 - pud), gn.y, gn.z + (nra.y * 2.0 - 1.0) * 0.9 * (1.0 - pud)));
  col *= 0.78 + macro_ * 0.42; var ao = nra.a; var rough = nra.b;
  if (wR > 0.0) {
    var b = pow(abs(gn), vec3f(5.0)); b *= step(vec3f(0.02 * (b.x + b.y + b.z)), b); b /= b.x + b.y + b.z;
    let r = w * 0.16; let rx = p.ddx_pos * 0.16; let ry = p.ddy_pos * 0.16;
    var rock = vec3f(0.0); var kx = vec4f(0.0); var ky = vec4f(0.0); var kz = vec4f(0.0);
    if (b.x > 0.0) { rock += ws_tex(m, $rockA, r.zy, rx.zy, ry.zy).rgb * b.x; kx = ws_tex(m, $rockN, r.zy, rx.zy, ry.zy); }
    if (b.y > 0.0) { rock += ws_tex(m, $rockA, r.xz, rx.xz, ry.xz).rgb * b.y; ky = ws_tex(m, $rockN, r.xz, rx.xz, ry.xz); }
    if (b.z > 0.0) { rock += ws_tex(m, $rockA, r.xy, rx.xy, ry.xy).rgb * b.z; kz = ws_tex(m, $rockN, r.xy, rx.xy, ry.xy); }
    let tx = kx.xy * 2.0 - 1.0; let ty = ky.xy * 2.0 - 1.0; let tz = kz.xy * 2.0 - 1.0;
    n = normalize(mix(n, normalize(vec3f(0.0, tx.y, tx.x) * b.x * 1.4 + vec3f(ty.x, 0.0, ty.y) * b.y * 1.4 + vec3f(tz.x, tz.y, 0.0) * b.z * 1.4 + gn), wR));
    col = mix(col, rock * vec3f(0.9, 0.9, 0.86) * (0.8 + macro_ * 0.3), wR);
    let kk = kx * b.x + ky * b.y + kz * b.z; ao = mix(ao, kk.a, wR); rough = mix(rough, kk.b, wR);
  }
  col *= mix(1.0, 0.55, k.a) * (1.0 - 0.4 * pud); rough = mix(mix(rough, 0.28, k.a * 0.8), 0.06, pud);
  var s: Surface;
  s.color = col * mix(1.0, mix(ao, 1.0, pud), 0.5); s.nrm = n; s.alpha = 1.0; s.rough = rough; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${SKYLIGHT}
  return s;
}`,
});
export const groundMaterial = (maps: Record<(typeof LAYERS)[number], Texture>): SurfaceMaterial => surface(ground, maps, { name: 'forest floor' });
