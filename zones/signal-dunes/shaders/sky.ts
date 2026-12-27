// The room's sky (src/render/air.ts, clouds.ts) at the zone's one hour, and its last colour step (src/render/post.ts).
import { wgsl, type Shader } from '@engine2/sdk';
import { AMB_SKY, FOG, FOG_SUN, HORIZON, MOOD, STARS, SUN, WIND, ZENITH, f, v3 } from './common.ts';

/** What the coming night takes from a thing in the sky. */
const less = (k: number): string => (STARS ? ` * ${f(1 - k * STARS)}` : '');
const wind = `vec2f(${f(WIND.x)}, ${f(WIND.z)})`;
export const sky: Shader = wgsl({
  name: 'dunes_sky', textures: ['cloud'],
  code: /* wgsl */ `
fn dunes_sky_rand(p: vec2f) -> f32 { var q = fract(p.xyx * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn dunes_sky_at(m: MaterialRow, uv: vec2f, dx: vec2f, dy: vec2f, s: vec2f) -> vec4f { return ws_tex(m, $cloud, uv, dx * s, dy * s); }
fn dunes_sky_vapour(m: MaterialRow, uv: vec2f, dx: vec2f, dy: vec2f) -> f32 {
  return dunes_sky_at(m, uv, dx, dy, vec2f(1.0)).r * 0.55 + dunes_sky_at(m, uv * vec2f(2.74, 3.38) + 0.35, dx, dy, vec2f(2.74, 3.38)).g * 0.3 + dunes_sky_at(m, uv * vec2f(8.75, 9.56) + 0.27, dx, dy, vec2f(8.75, 9.56)).a * 0.15;
}
fn dunes_sky_moon(under: vec3f, d: vec3f, axis: vec3f, size: f32, tint: vec3f, phase: f32, sun: vec3f) -> vec3f {
  let r = length(d - axis) / size; if (r > 1.0) { return under; }
  let right = normalize(cross(axis, vec3f(0.0, 1.0, 0.0))); let up = cross(right, axis); let q = vec2f(dot(right, d), dot(up, d)) / size;
  let n = normalize(right * q.x + up * q.y - axis * sqrt(max(0.0, 1.0 - dot(q, q))));
  let k = max(0.0, dot(n, sun) + phase); let half = smoothstep(-0.13, 0.1, dot(n, sun) + phase);
  return mix(under, tint * 0.45 * (0.004 + (pow(k, 0.56) * 1.08 + 0.085) * half) * ${f(0.62 + 1.47 * STARS)} + under${less(0.94)}, (1.0 - smoothstep(0.96, 1.0, r)) * smoothstep(0.01, 0.18, d.y));
}
// A rank of round heads along the skyline.
fn dunes_sky_heads(bearing: f32, y: f32, n: f32, base: f32, seed: f32) -> f32 {
  let w = 6.2831853 / n; let u = bearing * n; var best = -2.0;
  for (var i = -1; i <= 1; i++) {
    let k = floor(u) + f32(i); let key = vec2f(k - n * floor(k / n), seed);
    let r = (0.43 + 0.78 * dunes_sky_rand(key)) * w; let x = (u - k - 0.2 - dunes_sky_rand(key + 6.37) * 0.56) * w;
    let a = 1.0 - length(vec2f(x, y - base - r * 0.17)) / r;
    let b = 1.0 - length(vec2f(x + (dunes_sky_rand(key + 1.2) - 0.5) * r, y - base - 0.81 * r)) / (r * 0.6);
    best = max(best, max(a, b));
  }
  return best;
}
fn surface_dunes_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = normalize(p.nrm); let sun = z.sun_dir.xyz; let sd = max(dot(d, sun), 0.0); let h = max(d.y, 0.0);
  let c0 = max(0.0, dot(normalize(d.xz + 1e-5), normalize(sun.xz))); let s = c0 * c0 * c0 * 0.76 + 0.24 * pow(sd, 16.0);
  let SUNC = ${v3(SUN)}; let ZEN = ${v3(ZENITH)}; let HOR = ${v3(HORIZON)}; let FOGS = ${v3(FOG_SUN)};
  let rim = mix(HOR, FOGS, s) * (1.0 + 0.19 * s);
  var c = mix(ZEN, mix(ZEN, ${v3(FOG)}, 0.68) * 1.16, exp(-h * 3.6)); c = mix(c, rim, exp(-h * 10.5));
  c += smoothstep(0.0, 0.21, h) * FOGS * (pow(sd, 5.0) * 0.22 + pow(sd, 38.0) * 0.41);
  c = dunes_sky_moon(c, d, normalize(vec3f(0.52, 0.5, -0.69)), 0.046, vec3f(1.0, 0.95, 0.89), -0.038, sun);
  c = dunes_sky_moon(c, d, normalize(vec3f(0.2, 0.74, -0.64)), 0.021, vec3f(0.69, 0.78, 1.0), 0.31, sun);
  c += mix(SUNC, FOGS * 2.0, 0.32) * (pow(sd, 70.0) * 0.22 + pow(sd, 790.0) * 0.64 + (1.0 - smoothstep(0.016, 0.018, length(d - sun))) * 8.4);
  if (d.y > 0.0) {
    let low = 1.0 - smoothstep(0.075, 0.3, sun.y); const w = ${wind}; let right = vec2f(-w.y, w.x); let k = 1.0 / (d.y + 0.35);
    let q = vec2f(dot(w, d.xz), dot(right, d.xz)) * k; let dx = vec2f(dot(w, p.ddx_pos.xz), dot(right, p.ddx_pos.xz)) * k; let dy = vec2f(dot(w, p.ddy_pos.xz), dot(right, p.ddy_pos.xz)) * k;
    // Cirrus, combed along the wind.
    var a = q; a.x -= p.time * 0.0022; let group = dunes_sky_at(m, a * 0.26 + 0.27, dx, dy, vec2f(0.26)); let warp = dunes_sky_at(m, a * 0.4 + 0.66, dx, dy, vec2f(0.4)).ba - 0.5;
    let t = (a + warp * 0.042 + (group.ga - 0.5) * 0.087) * vec2f(1.41, 8.76);
    let fibres = 0.65 * dunes_sky_at(m, t, dx, dy, vec2f(1.41, 8.76)).g + 0.35 * dunes_sky_at(m, t * vec2f(3.7, 2.2), dx, dy, vec2f(5.2, 19.3)).b; let fine = dunes_sky_at(m, t * vec2f(6.8, 3.2) + 0.18, dx, dy, vec2f(9.6, 28.0)).r;
    let strength = smoothstep(0.425, 0.702, fibres + 0.35 * (fine - 0.5)) * smoothstep(0.43, 0.69, group.g * 0.58 + group.b * 0.42) * (0.32 + 0.85 * smoothstep(0.36, 0.62, group.r));
    c = mix(c, mix(HOR, SUNC * 0.7, 0.57) * (1.0 + s * 0.37), strength * (0.15 + 0.09 * s) * smoothstep(0.03, 0.22, d.y) * (1.0 - 0.63 * smoothstep(0.25, 0.69, d.y)) * (1.0 - low * 0.57)${less(0.91)});
    // One thin deck, lit from the sun's side.
    let g = vec2f(0.32, 0.73); var uv = q * g; uv.x -= p.time * 0.0022; let drift = normalize(vec2f(dot(sun.xz, w), dot(sun.xz, right))) * vec2f(0.78, 1.3);
    let mm = dunes_sky_at(m, uv * 0.4 + 0.34, dx, dy, g * 0.4); uv += (mm.gb - 0.5) * 0.27; let th = 0.562 + (1.0 - mm.g) * 0.052 - low * 0.057;
    let body = smoothstep(th, th + 0.109, dunes_sky_vapour(m, uv, dx * g, dy * g)); let alpha = body * smoothstep(0.012, 0.095, d.y) * ${f(0.75 - 0.33 * STARS)} * (1.0 - 0.64 * smoothstep(0.12, 0.55, d.y));
    let thick = max(0.0, dunes_sky_vapour(m, uv + drift * 0.021, dx * g, dy * g) - th) + max(0.0, dunes_sky_vapour(m, uv + drift * 0.067, dx * g, dy * g) - th); let light = exp(-thick * 16.0) * (1.0 - body * 0.29);
    let under = mix(${v3(AMB_SKY.map((v, i) => v * 0.45 + FOG[i] * 0.29))}, c, 0.36);
    c = mix(c, mix(under, mix(HOR, SUNC * 0.5, 0.54) * (1.16 + s * 0.41), light) + FOGS * pow(s, 10.0) * pow(1.0 - body, 2.0) * 0.94, alpha);
    // Heaps on the skyline.
    if (d.y > 0.004 && d.y < 0.44) {
      let u = atan2(d.z, d.x) / 6.2831853 + p.time * 0.000104; let v = vec2f(u, d.y * 0.15915494); let none = vec2f(0.0);
      let mass = ws_tex(m, $cloud, v * 4.0, none, none); let on = smoothstep(0.49, 0.668, mass.b * 0.74 + mass.g * 0.26); let rolls = ws_tex(m, $cloud, v * 29.0, none, none); let grain = ws_tex(m, $cloud, v * 79.0, none, none);
      let billow = (rolls.g - 0.5) * 1.13 + (grain.r - 0.5) * 0.69; let base = 0.056 + mass.a * 0.04;
      let shape = max(dunes_sky_heads(u, d.y, 74.0, base, 0.7), dunes_sky_heads(u + 0.126, d.y, 51.0, base + 0.014, 11.0) - 0.19) + billow * 0.81 + (on - 1.0) * 0.98; let rise = (d.y - base) * 8.75;
      let edges = smoothstep(-0.14, 0.086, shape) * smoothstep(-0.32, 0.035, rise + billow * 0.3); let kk = clamp(0.27 + rise * 0.6 + billow * 0.72 + rolls.b * 0.14, 0.0, 1.0);
      let bodyC = mix(mix(c * 0.71, ${v3(FOG)}, 0.33), (HOR * 0.54 + SUNC * 0.47) * (0.94 + s * 0.32), kk * kk);
      c = mix(c, bodyC, edges * on * (0.49 + low * 0.18) * (1.0 - smoothstep(0.077, 0.24, d.y) * 0.72)${less(0.72)});
    }
  }
  // Far country past the square: a rank of mesas in the haze and one of dunes before it. The room has them as land.
  if (d.y < 0.085 && d.y > -0.03) {
    let u = atan2(d.z, d.x) / 6.2831853; let none = vec2f(0.0); let far = ws_tex(m, $cloud, vec2f(u * 5.0, 0.13), none, none); let mid = ws_tex(m, $cloud, vec2f(u * 3.0, 0.61), none, none); let aa = max(0.0008, length(vec2f(p.ddx_pos.y, p.ddy_pos.y)));
    let mesa = 0.012 + 0.034 * smoothstep(0.49, 0.6, far.g) + 0.01 * smoothstep(0.5, 0.62, far.r) + 0.004 * far.a; let dune = 0.004 + 0.034 * smoothstep(0.3, 0.75, mid.r * 0.7 + far.b * 0.3);
    let haze = mix(HOR, FOGS, s * 0.8); c = mix(c, haze * vec3f(0.74, 0.71, 0.76), (1.0 - smoothstep(mesa - aa, mesa + aa, d.y)) * 0.5); c = mix(c, haze * vec3f(0.72, 0.62, 0.55), (1.0 - smoothstep(dune - aa, dune + aa, d.y)) * 0.85);
  }
  var o: Surface; o.color = c; o.alpha = 1.0; o.nrm = p.nrm; o.rough = 1.0; o.glow = vec3f(0.0); o.metal = 0.0; o.lit = 1.0; return o;
}`,
});

const aces = (x: number): number => Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const LUMA = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** The room's tone curve, contrast, cool shade and warm light. Its vignette, grain, rays and sharpening depend on the screen and stay behind. */
export const grade = (light: readonly number[]): readonly number[] => {
  const x = light.map((v) => Math.max(v, 0)), m = Math.max(...x, 1e-4), k = aces(m) / m, white = smooth(3, 14, m) * 0.6;
  let c = x.map((v) => mix(mix(v * k, aces(v), 0.3), 1, white));
  const l0 = Math.min(0.99999, Math.max(0.00001, LUMA(c))), mid = smooth(0.008, 0.17, l0), odds = Math.pow((l0 * 2.55) / (1 - l0), MOOD.contrast + 0.064 - 0.039 * STARS), lift = odds / (2.55 + odds) / l0, warm = smooth(0.02, 0.59, l0);
  const cool = [0.88, 0.99, 1.09].map((v, i) => mix(v, [0.8, 0.98, 1.14][i], STARS)), sunny = [1.015, 1.008, 0.996].map((v, i) => v * MOOD.tint[i]);
  c = c.map((v, i) => v * lift * mix(cool[i], sunny[i], warm));
  const l = LUMA(c), top = Math.max(...c), range = (top - Math.min(...c)) / Math.max(1e-4, top), sat = mix(0.89, MOOD.saturation * 1.03, mid) + 0.12 * mid * (1 - range);
  const s = c.map((v) => { const k = Math.min(1, Math.max(0, mix(l, v, sat))); return k < 0.0031308 ? k * 12.92 : 1.055 * Math.pow(k, 1 / 2.4) - 0.055; }), dark = Math.pow(1 - Math.min(1, Math.max(0, LUMA(s))), 4);
  return s.map((v, i) => v + mix([0.022, 0.026, 0.034][i], [0.025, 0.043, 0.084][i], STARS) * dark);
};
