// The forest floor, from the room's src/world/terrain.ts: litter, moss, trodden earth and granite, mixed by four numbers on each point, with wheel ruts and
// puddles in the cart roads. It has rained a while ago: SOIL is how wet the earth still is.
import type { Texture } from 'three';
import { surface, wgsl, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { BED } from '../src/bed.ts';
import { TRACK_LAMPS } from '../src/room/world/terrain.ts';
import { SKYLIGHT } from './light.ts';

const SOIL = 0.55, soil = (at0: number, at1: number): string => (at0 + (at1 - at0) * SOIL).toFixed(4);
const posts = TRACK_LAMPS.map(([x, z]) => `length(w.xz - vec2f(${x.toFixed(2)}, ${z.toFixed(2)}))`).join(', ');
export const LAYERS = ['needA', 'needN', 'mossA', 'mossN', 'dirtA', 'dirtN', 'rockA', 'rockN', 'roadX', 'roadZ', 'trunks'] as const;
const ground: Shader = wgsl({
  name: 'pine_ground', textures: LAYERS, extra: ['splat'],
  code: /* wgsl */ `
fn pine_ground_shade(m: MaterialRow, at: vec2f, dx: vec2f, dy: vec2f) -> f32 { return ws_tex(m, $trunks, at / ${BED.side}.0 + 0.5, dx / ${BED.side}.0, dy / ${BED.side}.0).r; }
fn surface_pine_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.pos; let gn = p.nrm; let k = p.extra; let uv = w.xz * 0.31; let dx = p.ddx_pos.xz * 0.31; let dy = p.ddy_pos.xz * 0.31;
  let macro_ = ws_noise2(w.xz * 0.045) * 0.6 + ws_noise2(w.xz * 0.17 + 7.0) * 0.4; let fine = ws_noise2(w.xz * 1.9);
  let third = vec3f(0.33); let crack = ws_noise2(w.xz * 8.1 + 7.0);
  // Every picture is read only where it shows: a look costs more than all the sums around it. So what lies on top is worked out first.
  var wT = smoothstep(0.0, 0.3, k.g + (fine - 0.5) * 0.47 + (crack - 0.5) * 0.15 - 0.34);
  let wR = smoothstep(0.2, 0.42, 1.0 - gn.y + k.b * 0.5 + (macro_ - 0.5) * 0.12);
  var col = vec3f(0.0); var nra = vec4f(0.5, 0.5, 1.0, 1.0); var stone = 0.0; var dirt = vec3f(0.0); var pebbles = vec4f(0.5, 0.5, 1.0, 1.0);
  // The cart road: how far its middle is, two wheels' marks 0.79 m to each side of it, their lips, moss between them and grass along its edge.
  var toward = vec2f(0.0); var axle = 0.0; var wheel = 0.0; var lip = 0.0; var worn = 0.0;
  let level = k.a + (crack - 0.5) * 0.05; let shore = 1.0 - smoothstep(0.075, 0.285, level);
  if (wT > 0.0 || shore > 0.0) { dirt = ws_tex(m, $dirtA, uv * 1.5, dx * 1.5, dy * 1.5).rgb; }
  if (wT > 0.0) {
    pebbles = ws_tex(m, $dirtN, uv * 1.5, dx * 1.5, dy * 1.5); stone = smoothstep(0.14, 0.265, dot(dirt, third));
    let at = w.xz / ${BED.side}.0 + 0.5; let bx = p.ddx_pos.xz / ${BED.side}.0; let by = p.ddy_pos.xz / ${BED.side}.0;
    toward = (vec2f(ws_tex(m, $roadX, at, bx, by).r, ws_tex(m, $roadZ, at, bx, by).r) * 255.0 - 128.0) / 25.0; let centre = length(toward); let road = 1.0 - smoothstep(3.3, 3.74, centre);
    worn = ws_noise2(w.xz * 0.71 + 7.0) * 0.5 + fine * 0.35 + crack * 0.15; axle = centre - 0.79 - (fine - 0.5) * 0.118 - 0.29 * (macro_ - 0.5) - (crack - 0.5) * 0.112;
    wheel = road * (1.0 - smoothstep(0.055, 0.25, abs(axle))) * smoothstep(0.16, 0.53, worn); lip = road * (1.0 - smoothstep(0.0, 0.115, abs(abs(axle) - 0.23)));
    let seam = road * (1.0 - smoothstep(0.085, 0.6, centre)) * smoothstep(0.35, 0.82, worn); let verge = road * smoothstep(1.05, 2.1, centre) * smoothstep(0.32, 0.72, worn + (0.5 - stone) * 0.14);
    wT *= 1.0 - max(0.72 * seam, 0.9 * verge);
  }
  // Moss in cushions wherever the ground is left alone; a trodden track is damp earth with pale stones in it.
  if (wT < 1.0 && wR < 1.0) {
    let cush = smoothstep(0.46, 0.74, ws_noise2(w.xz * 0.8 + 13.0) * 0.6 + ws_noise2(w.xz * 2.7 + 5.0) * 0.4);
    let aN = ws_tex(m, $needA, uv * 1.7, dx * 1.7, dy * 1.7).rgb; let aM = ws_tex(m, $mossA, uv * 0.83 + 0.37, dx * 0.83, dy * 0.83).rgb;
    let wM = smoothstep(0.0, 0.28, k.r + cush * 0.25 + (macro_ - 0.5) * 0.5 + (dot(aM, third) - dot(aN, third)) * 0.6 - 0.16);
    col = mix(aN * vec3f(0.92, 0.86, 0.76) * (0.66 + 0.6 * macro_), aM * vec3f(0.52, 0.66, 0.38) * (0.62 + 0.6 * fine), wM);
    if (wM < 1.0) { nra = ws_tex(m, $needN, uv * 1.7, dx * 1.7, dy * 1.7); }
    if (wM > 0.0) { nra = mix(nra, ws_tex(m, $mossN, uv * 0.83 + 0.37, dx * 0.83, dy * 0.83), wM); }
  }
  let rut = smoothstep(0.5, 0.95, k.g) * (0.55 + 0.45 * ws_noise2(w.xz * 0.7 + 3.0));
  col = mix(col, dirt * mix(vec3f(1.5, 1.32, 1.12) * (1.0 - 0.3 * rut), vec3f(1.5, 1.46, 1.4), stone), wT); nra = mix(nra, pebbles, wT);
  col *= (1.0 - (wheel * ${soil(0.16, 0.32)} - lip * 0.19) * (1.0 - stone * 0.86)) * mix(1.0, 0.64 + crack * 0.52 + fine * 0.26, wT);
  // Water stands where wheels have pressed the bed down; the earth round it stays dark. Steep ground has drained, and the packing round a lamp's foot holds none.
  let foot = max(length(p.ddx_pos.xz), length(p.ddy_pos.xz)); var pud = 0.0; var soak = 0.0; var post = 0.0;
  if (wT > 0.0) {
    let head = ws_noise2(w.xz * 0.78 + 21.0) * 0.38 + fine * 0.3 + crack * 0.18 + pebbles.a * 0.14 + wheel * 0.24 - stone * 0.29 - lip * 0.1 + ${soil(0, 0.19)} - 0.847 - (1.0 - gn.y) * 3.2;
    let edge = min(0.085, 0.028 + foot * 0.66); post = 1.0 - smoothstep(0.082, 0.32, min(${posts}) + (crack - 0.5) * 0.105);
    let basin = wT * smoothstep(0.9, 0.99, gn.y) * (1.0 - post); pud = basin * smoothstep(-edge, edge, head); soak = basin * smoothstep(-0.19, -0.018, head);
  }
  // Steep ground turns to granite, laid on from three sides, each only where it has a fiftieth of the look.
  let bump = (nra.xy * 2.0 - 1.0) * (1.0 - 0.36 * wheel) - toward * wheel * axle * 2.35; var n = normalize(gn + vec3f(bump.x, 0.0, bump.y) * 0.9);
  if (pud > 0.0) { n = normalize(mix(n, vec3f((crack - 0.5) * 0.009, 1.0, (fine - 0.5) * 0.009), pud)); }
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
  // Damp by the water's edge, a little everywhere level, and dark at the foot of every trunk.
  let wet = max(shore, 0.72 * (1.0 - smoothstep(0.17, 0.75, level))); let rain = max(soak, ${SOIL} * smoothstep(0.58, 0.94, gn.y) * (0.46 + 0.44 * fine)); let under = pine_ground_shade(m, w.xz, p.ddx_pos.xz, p.ddy_pos.xz);
  col = mix(col, dirt * vec3f(0.98, 0.9, 0.72), shore * 0.78) * (1.0 - 0.68 * under) * (1.0 - 0.59 * post) * (1.0 - 0.23 * rain) * mix(1.0, 0.55, wet) * (1.0 - 0.43 * pud);
  ao = mix(ao * (1.0 - 0.62 * under) * (1.0 - 0.57 * post), 1.0, pud);
  rough = mix(rough, 0.21, max(rain, wet) * 0.91); rough = mix(rough, ${soil(0.62, 0.33)}, wT * (0.5 + 0.5 * rut) * (1.0 - stone) * 0.8); rough = mix(mix(rough, ${soil(0.54, 0.22)}, 0.74 * wheel * (1.0 - stone)), 0.15, pud);
  var s: Surface;
  s.color = col * mix(1.0, ao, 0.5); s.nrm = n; s.alpha = 1.0; s.rough = rough; s.metal = 0.0; s.lit = 0.0; s.glow = vec3f(0.0);
  ${SKYLIGHT}
  // A puddle shows the gaps between the crowns, the trunks round it and the sun. The gaps are noise as wide as the room's, and as open as the bake finds the sky here.
  let pool = pud * (1.0 - smoothstep(0.018, 0.106, foot));
  if (pool > 0.01) {
    let ray = reflect(-p.view, n); let up = ray.xz / max(0.27, ray.y); let gap = smoothstep(0.3, 0.72, ws_noise2((w.xz + up * 11.0) * 0.23) * 0.55 + ws_noise2((w.xz + up * 21.0) * 0.31 + 9.0) * 0.45) * mix(0.55, 1.0, p.sky);
    let step_ = ray.xz * min(1.72, 1.15 / max(0.25, ray.y)); var trunk = 0.0;
    for (var i = 1; i <= 5; i++) { trunk = max(trunk, pine_ground_shade(m, w.xz + step_ * f32(i) * 2.0, vec2f(1.0, 0.0), vec2f(0.0, 1.0))); }
    let seen = mix(vec3f(0.046, 0.063, 0.058), vec3f(0.79, 0.91, 1.02), gap) * (1.0 - 0.78 * smoothstep(0.07, 0.6, trunk)) + vec3f(1.0, 0.82, 0.53) * pow(max(0.0, dot(ray, z.sun_dir.xyz)), 17.0) * 0.36;
    let much = pool * (0.05 + 0.92 * pow(1.0 - clamp(dot(p.view, n), 0.0, 1.0), 4.0)) * 0.82; s.color *= 1.0 - much; s.glow = mix(s.glow, seen, much);
  }
  return s;
}`,
});
export const groundMaterial = (maps: Record<(typeof LAYERS)[number], Texture>): SurfaceMaterial => surface(ground, maps, { name: 'forest floor' });
