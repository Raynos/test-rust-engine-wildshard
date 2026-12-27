// Date palms and reeds, from the room's src/world/dressing/groveLight.ts: cut trunks, whole fronds from a picture, loose leaflets, dates and reeds.
import type { Texture } from 'three';
import { aroundWgsl, surface, wgsl, type Around, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { AMBS, SKYH, SKYZ, SUNC, WIND, f } from './common.ts';

const wind = `vec2f(${f(WIND.x)}, ${f(WIND.z)})`;
/** `aPalm`: how far it bends, its own beat, how loose it hangs, and how much sun the land alone lets through to it (src/hill.ts): that much shines through a leaf. A gust crosses the whole basin. */
const move = (name: string): string => /* wgsl */ `
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let w = v.extra.x; let front = dot(v.pos.xz, ${wind}) * 0.215 - v.time * 1.59; let phase = front + w * 1.84; let beat = sin(phase) * 0.65 + sin(phase * 1.71 + 1.62) * 0.35;
  let bend = ${f(0.33 + 0.49 * WIND.gust)} * w; let loose = sin(3.63 * front + v.extra.y + v.pos.y * 2.14); let push = ${wind} * (0.33 + 0.29 * beat + 0.057 * loose * v.extra.z) * bend;
  return vec3f(push.x, bend * (0.16 * beat + 0.061 * loose) * v.extra.z, push.y);
}`;
const END = (glow: string): string => `var s: Surface; s.color = c; s.alpha = 1.0; s.nrm = n; s.rough = 1.0; s.glow = ${glow}; s.metal = 0.0; s.lit = 0.0; return s;`;

export const bark: Shader = wgsl({
  name: 'dunes_palm_bark', matt: true, params: { crown: 0 }, textures: ['noise'], extra: ['aPalm'], maxOffset: 1.5,
  code: /* wgsl */ `${move('dunes_palm_bark')}
fn dunes_palm_bark_n(p: PixelIn, m: MaterialRow, uv: vec2f, s: vec2f) -> vec4f { return ws_tex(m, $noise, uv, p.ddx_uv * s, p.ddy_uv * s); }
fn surface_dunes_palm_bark(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let uv = p.uv; var c = p.col.rgb; let s0 = vec2f(0.153, 0.069); let s1 = vec2f(0.779, 0.353); let s2 = vec2f(4.32, 1.38); let s3 = vec2f(10.51, 0.94);
  let soil = dunes_palm_bark_n(p, m, uv * s0, s0); let grain = dunes_palm_bark_n(p, m, uv * s1 + soil.rb * 0.29, s1); let pit = dunes_palm_bark_n(p, m, uv * s2 + grain.rg * 0.41, s2); let hairs = dunes_palm_bark_n(p, m, uv * s3 + pit.ar * 0.28 + grain.gr * 0.38, s3);
  // Old cuts follow two crossing spirals.
  let torn = vec2f(uv.x, uv.y * 0.51) + 0.44 * (soil.gr - 0.5) + 0.21 * (grain.ag - 0.5) + 0.066 * (pit.br - 0.5); let cell = fract(vec2f(torn.x + torn.y, torn.x - torn.y)); let wide = max(length(vec2f(p.ddx_uv.x, p.ddy_uv.x)), length(vec2f(p.ddx_uv.y, p.ddy_uv.y)));
  var hole = 1.0 - smoothstep(0.006, 0.095, min(min(cell.x, cell.y), min(1.0 - cell.x, 1.0 - cell.y))); var lip = 1.0 - smoothstep(0.017, 0.166, abs(min(1.0 - cell.x, cell.y) - 0.134));
  hole *= select(0.74, 0.23, $crown > 0.5); lip *= select(0.58, 0.27, $crown > 0.5); let k = 1.0 - smoothstep(0.135, 0.64, wide); let close = 1.0 - smoothstep(0.012, 0.39, wide);
  let split = (1.0 - smoothstep(0.013, 0.088, abs(hairs.g * 0.64 + pit.b * 0.36 - 0.529))) * smoothstep(0.316, 0.72, pit.g); let shape = (1.0 - 0.24 * abs(cell.x + cell.y - 1.0)) * (1.0 - 0.17 * (cell.x - cell.y));
  c *= clamp(0.11 + grain.r * 0.43 + pit.r * 0.84 + 0.7 * hairs.a + 0.58 * (soil.b - 0.5), 0.23, 1.89) * mix(1.0, shape * (1.0 - 0.79 * hole) * (0.86 + 0.8 * lip), k) * (1.0 - 0.45 * split * close);
  c = mix(c, vec3f(0.57, 0.363, 0.213) * (0.43 + 0.88 * hairs.g), smoothstep(0.56, 0.76, soil.b * 0.45 + pit.a * 0.35 + grain.a * 0.31) * 0.33); c += vec3f(0.038, 0.021, 0.01) * k * lip * pit.a;
  let s4 = vec2f(32.0, 4.3); let cords = dunes_palm_bark_n(p, m, uv * s4 + hairs.rr * 0.53 + pit.ba * 0.77, s4); c *= 1.0 + (0.83 * ((0.5 - cords.g) * 0.85 + 0.3 * (cords.b - 0.5)) - 0.44 * (1.0 - smoothstep(0.013, 0.072, abs(cords.r - 0.37))) * step(0.473, cords.a)) * close;
  let n = normalize(p.nrm + vec3f(pit.r - 0.5, (cell.y - 0.5) * k, pit.g - 0.5) * 0.5 * close); ${END('vec3f(0.0)')}
}` });

export const frond: Shader = wgsl({
  name: 'dunes_palm_frond', matt: true, textures: ['spray'], extra: ['aPalm'], maxOffset: 1.5,
  code: /* wgsl */ `${move('dunes_palm_frond')}
fn surface_dunes_palm_frond(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = ws_tex(m, $spray, p.uv, p.ddx_uv, p.ddy_uv); let fib = t.rgb / max(t.a, 0.083); let L = z.sun_dir.xyz; let V = p.view; let SUNC = ${SUNC};
  // Smaller copies of the picture blur the leaflets into gaps: ask for less cover there, or far crowns go bald.
  let lod = max(0.0, 0.5 * log2(max(1e-5, max(dot(p.ddx_uv, p.ddx_uv), dot(p.ddy_uv, p.ddy_uv)) * 1048576.0))); let need = mix(0.36, 0.224, smoothstep(2.0, 5.3, lod));
  var c = p.col.rgb; let n = normalize(p.nrm + vec3f(0.37, 0.16, 0.2) * (fib.b - 0.5)); c = mix(c, c * vec3f(1.46, 1.05, 0.61), clamp(fib.g, 0.0, 1.0)) * (0.38 + fib.r * 1.08);
  let g = (c * vec3f(1.0, 1.01, 0.48) * (0.21 + 0.184 * pow(max(0.0, dot(-V, L)), 3.2)) * max(0.0, dot(-p.nrm, L)) + vec3f(0.094, 0.091, 0.056) * pow(max(0.0, dot(reflect(-L, p.nrm), V)), 18.0)) * SUNC * p.extra.w;
  var s: Surface; s.color = c; s.alpha = t.a * 0.36 / need; s.nrm = n; s.rough = 1.0; s.glow = g; s.metal = 0.0; s.lit = 0.0; return s;
}` });

/** $kind: 3 dates, 4 loose leaflets, 5 stalks, 6 blossom, 7 reeds, 8 reed heads. */
export const green: Shader = wgsl({
  name: 'dunes_palm_green', matt: true, params: { kind: 4 }, textures: ['noise'], extra: ['aPalm'], maxOffset: 1.5,
  code: /* wgsl */ `${move('dunes_palm_green')}
fn dunes_palm_green_n(p: PixelIn, m: MaterialRow, uv: vec2f, s: vec2f) -> vec4f { return ws_tex(m, $noise, uv, p.ddx_uv * s, p.ddy_uv * s); }
fn surface_dunes_palm_green(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let uv = p.uv; var c = p.col.rgb; var n = p.nrm; var g = vec3f(0.0); let wN = p.nrm; let L = z.sun_dir.xyz; let V = p.view; let SUNC = ${SUNC}; let through = max(0.0, dot(-wN, L)); let wide = length(vec2f(p.ddx_uv.x, p.ddy_uv.x));
  if ($kind < 3.5) { let u = vec2f(uv.x + 0.5 * floor(uv.y), uv.y); let q = fract(u) - 0.5; c *= 0.42 + 0.84 * (1.0 - smoothstep(0.33, 0.59, length(q))); c += vec3f(0.27, 0.096, 0.023) * (1.0 - smoothstep(0.045, 0.23, length(q - 0.14))); }
  else if ($kind < 4.5) {
    let a = vec2f(uv.x * 0.52, uv.y); let s1 = vec2f(0.35, 0.057); let s2 = vec2f(1.09, 0.22); let grain = dunes_palm_green_n(p, m, a * s1, s1); let hairs = dunes_palm_green_n(p, m, a * s2 + grain.ra * 0.36, s2); let screen = 1.0 - smoothstep(0.06, 0.35, wide * 0.52); let rim = smoothstep(0.74, 0.99, abs(uv.x));
    c *= 1.0 + (hairs.a - 0.5) * 0.48 + (0.66 * (1.0 - smoothstep(0.012, 0.11, abs(uv.x))) + 0.25 * rim) * screen + 0.52 * (grain.g - 0.5); c = mix(c, c * vec3f(1.6, 1.05, 0.65), rim * smoothstep(0.39, 0.63, grain.r)); 
    g = (c * vec3f(1.0, 1.01, 0.48) * (0.21 + 0.184 * pow(max(0.0, dot(-V, L)), 3.2)) * through + vec3f(0.094, 0.091, 0.056) * pow(max(0.0, dot(reflect(-L, wN), V)), 18.0)) * SUNC * p.extra.w;
  } else if ($kind > 6.5) {
    let s1 = vec2f(0.33, 0.081); let grain = dunes_palm_green_n(p, m, uv * s1 + p.pos.xz * 0.065, s1); let rim = smoothstep(0.69, 0.98, abs(uv.x)); let local = 1.0 - smoothstep(0.18, 0.97, wide); let wet = 1.0 - smoothstep(-14.09, -13.963, p.pos.y + (grain.g - 0.5) * 0.085);
    if ($kind < 7.5) { c *= 1.0 + 0.37 * (grain.a - 0.5) + (0.5 * (1.0 - smoothstep(0.016, 0.129, abs(uv.x))) + 0.46 * rim) * local - 0.18 * (1.0 - uv.y); c = mix(c, c * vec3f(1.51, 0.96, 0.71), rim * local * smoothstep(0.41, 0.63, grain.r)); } else { c *= 0.48 + grain.g * 0.97; }
    c *= 1.0 - 0.52 * wet; g = SUNC * p.extra.w * (c * vec3f(1.0, 0.97, 0.53) * through * (0.23 + 0.29 * pow(max(0.0, dot(V, -L)), 2.1)) + vec3f(0.13, 0.114, 0.072) * pow(max(0.0, dot(reflect(-L, wN), V)), 26.0) * (0.87 + wet));
  } else if ($kind > 5.5) {
    c *= 0.76 + 0.58 * dunes_palm_green_n(p, m, uv * 0.57 + p.pos.yx * 0.29, vec2f(0.57)).a - 0.17 * smoothstep(0.61, 1.0, uv.y); g = SUNC * (0.16 * pow(max(0.0, dot(reflect(-L, wN), V)), 16.0) * vec3f(1.0, 0.82, 0.61) + pow(max(0.0, dot(-L, V)), 3.0) * through * 0.41 * c) * p.extra.w;
  }
  ${END('g')}
}` });

/** The four stone and brass towers. $kind is what a piece is made of, by the room's own numbers (src/render/resonatorLight.ts); `aShade` is painted shade. */
export const casting: Shader = wgsl({
  name: 'dunes_casting', params: { kind: 0, hue: '#ffffff', foot: 0 }, textures: ['noise'], extra: ['aShade'],
  code: /* wgsl */ `
fn dunes_casting_n(p: PixelIn, m: MaterialRow, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return ws_tex(m, $noise, uv, dx, dy); }
fn surface_dunes_casting(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wn = p.nrm; let V = p.view; let L = z.sun_dir.xyz; let SUNC = ${SUNC}; let a = abs(wn); let lid = a.y > max(a.x, a.z); let q = p.pos - p.origin; let k = $kind;
  let uv = select(select(q.xy, q.zy, a.x > a.z), q.xz, lid) + vec2f(0.174 * q.z + 0.092 * q.y, 0.121 * q.x); let dx = select(select(p.ddx_pos.xy, p.ddx_pos.zy, a.x > a.z), p.ddx_pos.xz, lid); let dy = select(select(p.ddy_pos.xy, p.ddy_pos.zy, a.x > a.z), p.ddy_pos.xz, lid);
  let T = mat2x2f(0.891, -0.454, 0.454, 0.891); let stone = dunes_casting_n(p, m, uv * 0.087 + vec2f(4.5, 3.312), dx * 0.087, dy * 0.087); let age = dunes_casting_n(p, m, T * uv * 0.682 + stone.ba * 0.275, dx * 0.682, dy * 0.682); let chip = dunes_casting_n(p, m, uv * 3.108 + age.ga * 0.083, dx * 3.108, dy * 3.108);
  let pixel = max(length(p.ddx_pos), length(p.ddy_pos)); let close = 1.0 - smoothstep(0.019, 0.17, pixel); let wash = stone.b * 0.43 + age.r * 0.41 + chip.r * 0.16; let mined = smoothstep(0.328, 0.707, wash); let polish = smoothstep(0.319, 0.67, age.b * 0.49 + stone.g * 0.38 + chip.r * 0.13); let pit = smoothstep(0.652, 0.834, chip.g + age.a * 0.135);
  var c = mix(vec3f(0.008, 0.046, 0.055), vec3f(0.049, 0.214, 0.18), mined); var metal = 0.0; var hollow = p.extra.x; let y = p.pos.y - $foot;
  if (k < 1.5) {
    let pitch = select(vec2f(1.78, 0.741), vec2f(1.45, 0.964), lid); var course = (uv + (age.bg - 0.5) * 0.036 + (chip.rg - 0.5) * 0.023) / pitch; course.x += 0.5 * fract(floor(course.y) * 0.5) * 2.0; let d = (0.5 - abs(fract(course) - 0.5)) * pitch; let edge = min(min(d.x, d.y), 0.707 * (d.x + d.y - 0.083 * mined)) - 0.018 * pit;
    hollow *= 1.0 - (1.0 - smoothstep(-0.002 - pixel * 0.47, 0.03 + pixel * 0.39, edge)) * 0.64 * close; c = mix(select(vec3f(0.051, 0.047, 0.056), vec3f(0.197, 0.113, 0.071), k < 0.5), select(vec3f(0.213, 0.17, 0.136), vec3f(0.54, 0.378, 0.23), k < 0.5), mined) * (0.821 + 0.34 * ws_hash2(floor(course)));
    c += vec3f(0.132, 0.083, 0.051) * smoothstep(-0.01, 0.014, edge) * (1.0 - smoothstep(0.02, 0.06, edge)) * close;
  } else if (k < 2.5) { c = mix(vec3f(0.44, 0.256, 0.142), vec3f(0.865, 0.611, 0.324), mined); }
  else if (k < 3.5 || abs(k - 9.0) < 0.5) {
    let gold = k > 8.0; let green = smoothstep(0.575, 0.779, wash + pit * 0.17) * select(1.0, 0.0, gold); metal = 0.69 - green * 0.352;
    c = mix(mix(select(vec3f(0.123, 0.054, 0.032), vec3f(0.427, 0.178, 0.042), gold), select(vec3f(0.492, 0.206, 0.054), vec3f(0.957, 0.569, 0.175), gold), polish), mix(vec3f(0.033, 0.067, 0.071), vec3f(0.12, 0.269, 0.218), mined), green);
  } else if (k < 4.5) { c = 0.068 * $hue; metal = 0.41; } else if (abs(k - 6.0) < 0.5) { c = mix(vec3f(0.117, 0.081, 0.058), vec3f(0.434, 0.308, 0.179), mined); }
  else if (abs(k - 10.0) < 0.5) { c = mix(vec3f(0.01, 0.02, 0.049), vec3f(0.041, 0.066, 0.082), mined); } else if (abs(k - 11.0) < 0.5) { c = mix(vec3f(0.076, 0.024, 0.018), vec3f(0.33, 0.104, 0.044), mined); } else if (k > 11.5) { c = vec3f(0.014, 0.009, 0.008); }
  let inlay = select(0.0, 1.0, k > 3.5 && k < 4.5); let rd = reflect(-V, wn); let dirt = clamp(0.5 * max(wn.y, 0.0) * (1.0 - polish) + 0.75 * (1.0 - smoothstep(0.24, 0.8, y - 0.07 * stone.g)), 0.0, 0.73);
  c = mix(c, vec3f(0.596, 0.329, 0.13), dirt * select(0.8, select(0.47, 0.0, inlay > 0.5), metal > 0.1)); c *= clamp(0.972 + 0.724 * (chip.a - 0.5) + 0.357 * (age.g - 0.5) - 0.42 * pit, 0.36, 1.45) * hollow; let rim = pow(1.0 - clamp(dot(V, wn), 0.0, 1.0), 4.0);
  var g = mix(vec3f(0.364, 0.212, 0.103) * (${AMBS} + 0.166 * SUNC), z.sky_horizon.rgb, smoothstep(-0.17, 0.129, rd.y)) * (c * 0.73 + rim * 0.31) * metal * polish * hollow;
  // The old signal still shows in the inlay, faintly.
  g += mix($hue, vec3f(0.391, 0.928, 0.847), smoothstep(23.0, 32.0, y)) * inlay * (0.133 + rim * 0.41);
  let n = normalize(wn + close * vec3f(chip.r - 0.5, age.b - 0.5, chip.g - 0.5) * 0.5); var s: Surface; s.color = c; s.alpha = 1.0; s.nrm = n; s.rough = clamp(select(0.7, 0.35, metal > 0.1) + 0.12 * (1.0 - polish), 0.18, 0.93); s.glow = g; s.metal = metal; s.lit = 0.0; return s;
}` });

/** The well's two pools (src/world/dressing/water.ts). `aDepth` is the metres of water under a point. */
export const pool: Shader = wgsl({
  name: 'dunes_pool', params: { shallow: '#3fa39a', deep: '#0d3b46', wall: [0, 0, 1, 1], tall: [0, 1, 0.01, 0] }, textures: ['noise', 'round'], extra: ['aDepth'],
  code: /* wgsl */ `${aroundWgsl('dunes_pool', 'round')}
fn surface_dunes_pool(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let V = p.view; let L = z.sun_dir.xyz; let SUNC = ${SUNC}; let d = max(0.0, p.extra.x); let wind = ${f(0.48 + 0.59 * WIND.gust)}; let t = p.time * ${f(0.78 + 0.24 * (0.48 + 0.59 * WIND.gust))}; const w = ${wind}; let al = vec2f(-w.y, w.x); let q0 = vec2f(dot(p.pos.xz, w), dot(p.pos.xz, al));
  let dx = p.ddx_pos.xz; let dy = p.ddy_pos.xz; let n1 = ws_tex(m, $noise, q0 * 0.089 - vec2f(0.024, 0.009) * t, dx * 0.089, dy * 0.089).rgb; let n2 = ws_tex(m, $noise, q0 * 0.32 + vec2f(-0.033, 0.027) * t, dx * 0.32, dy * 0.32).rgb; let n3 = ws_tex(m, $noise, p.pos.xz * 0.971 + vec2f(-0.055, 0.021) * t, dx * 0.971, dy * 0.971).rgb;
  let near = 1.0 - smoothstep(0.034, 0.22, max(length(dx), length(dy))); let q = q0 + 0.32 * (n1.rg - 0.5) + 0.106 * (n2.gb - 0.5);
  var gr = vec2f(1.0, 0.12) * sin(dot(q, vec2f(5.6, 0.672)) - 3.25 * t) * 0.019 + vec2f(0.854, -0.52) * sin(dot(q, vec2f(10.9, -6.64)) - 5.43 * t) * 0.016 + vec2f(0.83, 0.55) * sin(dot(q, vec2f(18.65, 12.32)) - 7.62 * t) * 0.012 + vec2f(0.38, 0.92) * sin(dot(q, vec2f(15.73, 38.07)) - 10.41 * t) * 0.008 * near;
  gr += (n2.rb - 0.5) * 0.044 + (n3.gr - 0.5) * 0.036 * near; let sl = (gr.x * w + gr.y * al) * wind * smoothstep(0.0, 0.29, d); let N = normalize(vec3f(sl.x, 1.0, sl.y));
  let ndv = max(dot(N, V), 0.0); let fres = 0.045 + 0.88 * pow(1.0 - ndv, 4.4); let sd = max(dot(reflect(-V, N), L), 0.0); let light = ${AMBS} * 0.78 + SUNC * max(0.045, L.y) * p.sun * 0.77;
  let trans = exp(-vec3f(2.46, 1.04, 1.18) * d * (1.0 + 0.97 * smoothstep(0.49, 1.15, d)) / max(0.72, ndv)); let ca = (1.0 - smoothstep(0.015, 0.071, abs(0.5 - mix(n3.b, n2.r, 0.49)))) * smoothstep(0.37, 0.66, n1.r) * p.sun;
  let body = mix($deep * light * 1.28, $shallow * light * (0.6 + 1.07 * n3.r + 0.35 * n2.b) + SUNC * ca * 0.113, trans);
  // The room draws grove, houses and bank once more upside down for this; here they are a picture (src/convert.ts), pulled about by the ripples as little as there.
  let R = reflect(-V, N); let sky = mix(${SKYH}, ${SKYZ}, pow(clamp(abs(R.y), 0.0, 1.0), 0.43)) * 0.79; let Rm = reflect(-V, normalize(vec3f(sl.x * 0.2, 1.0, sl.y * 0.2)));
  let stands = dunes_pool_around(m, p.pos, vec3f(Rm.x, max(Rm.y, 0.005), Rm.z), $wall, $tall, length(p.ddx_pos) / max(p.dist, 1.0));
  var s: Surface; s.color = mix(body, mix(sky, stands.rgb, stands.a), fres) + SUNC * (pow(sd, 4200.0) * 24.0 + pow(sd, 220.0) * 0.085) * p.sun * (1.0 - stands.a); s.alpha = mix(1.0 - exp(-d * 3.8), 1.0, fres) * smoothstep(0.0, 0.048, d); s.nrm = N; s.rough = 0.1; s.glow = vec3f(0.0); s.metal = 0.0; s.lit = 1.0; return s;
}` });

export const barkMaterial = (noise: Texture, crown: number): SurfaceMaterial => surface(bark, { noise, crown }, { name: crown ? 'palm crown' : 'palm trunk', side: 'double' });
export const frondMaterial = (spray: Texture): SurfaceMaterial => surface(frond, { spray }, { name: 'palm frond', alpha: 'mask', cutoff: 0.36, side: 'double' });
export const greenMaterial = (noise: Texture, kind: number): SurfaceMaterial => surface(green, { noise, kind }, { name: `palm ${['dates', 'leaflets', 'stalks', 'blossom', 'reeds', 'reed heads', 'reed roots'][kind - 3]}`, side: 'double' });
export const castingMaterial = (noise: Texture, kind: number, hue: import('three').Color, foot: number): SurfaceMaterial => surface(casting, { noise, kind, hue, foot }, { name: `tower ${kind} ${hue.getHexString()}` });
export const poolMaterial = (noise: Texture, shallow: import('three').Color, deep: import('three').Color, bank: Around): SurfaceMaterial => surface(pool, { noise, shallow, deep, round: bank.picture, wall: bank.wall, tall: bank.tall }, { name: 'pool', alpha: 'blend' });
