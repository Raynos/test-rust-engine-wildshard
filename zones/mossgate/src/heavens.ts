// One picture of all that stands beyond the zone at half past eight: the blue, the room's cloud banks and its far ranges.
// The arithmetic is the room's (render/sky.ts, render/cloud-bank.ts and the far country in world/terrainMesh.ts).
import { pixels } from '@engine2/sdk';
import type { Texture } from 'three';
import { AIR, DAY } from '../shaders/common.ts';
import { HIGH, LOW } from '../shaders/sky.ts';
import { asIs, blend, mix, reader, screen, smooth, times, type C } from './maps.ts';
import { fbm, ridged } from './room/core/math.ts';
import { G } from './room/render/globals.ts';

const fract = (v: number): number => v - Math.floor(v), clamp = (v: number): number => Math.min(1, Math.max(0, v)), TURN = Math.PI * 2;
const hash = (x: number, y: number, z: number): number => { let p = [fract(x * .1031), fract(y * .1031), fract(z * .1031)]; const d = p[0] * (p[2] + 31.32) + p[1] * (p[1] + 31.32) + p[2] * (p[0] + 31.32); p = p.map((v) => v + d); return fract((p[0] + p[1]) * p[2]); };

export function heavens(width = 4096, height = 1024): Texture {
  const N = reader(G.uNoiseTex.value as Texture, true), sun = DAY.towards, out = new Uint8Array(width * height * 4);
  const puff = times(DAY.cloudShade, [.83, .9, 1.1]), half = blend(puff, DAY.cloudLit, .37);
  /** One row of billows that share a level foot (cloud-bank.ts). */
  const bank = (behind: C, d: readonly number[], count: number, base: number, seed: number): C => {
    const u = (Math.atan2(d[2], d[0]) / TURN + .5) * count; let h = (d[1] - base) * count / TURN;
    if (h < -.15 || h > 1.4) return behind;
    const ux = d[0] * count / TURN, uz = d[2] * count / TURN, g = N(ux * .44 + d[1] * .8, uz * .44 + seed), g0 = g[0] - .5, g1 = g[1] - .5; h += g0 * .1;
    let field = -2, top = 0; const lean = sun[0] * -d[2] + sun[2] * d[0];
    for (let i = -1; i <= 1; i++) {
      const cell = Math.floor(u) + i, k = ((cell % count) + count) % count, size = hash(k, seed, .27), off = hash(k + 3.4, seed + 3.4, .27 + 3.4), r = .13 + .39 * size, level = h - .13 * Math.sin(k * 1.7 + seed), x = u - cell - .22 - .54 * off - level * (.26 + .42 * off);
      const bulb = r - Math.hypot(x * (.79 + .18 * off), level - r * .43), shoulder = r * .66 - Math.hypot((x + r * .83) * .77, level - r * .23), tail = r * .5 - Math.hypot((x - r * 1.03) * .61, level - r * .16);
      const lift = r * .3 - Math.hypot((x + r * .31) * .86, level - r * (1.08 + .36 * off)), cap = Math.max(r * .48 - Math.hypot(x - r * .14, level - r * (.83 + .24 * off)), lift - 1);
      const shape = Math.max(bulb, shoulder, cap, tail) - (1 - smooth(.16, .66, DAY.cover + size * .67)) * .43;
      field = Math.max(field, Math.min(shape, h * 1.4 + r * .17)); top = Math.max(top, smooth(r * .3, r * 1.45, level + x * lean * .5) * smooth(-.05, .06, shape));
    }
    const line = N(ux * .93 + d[1] * 2.3, uz * .93 + seed)[2] - .5, a = smooth(-.007, .012, field + line * .096), billow = top + g1 * .47 + line * .11;
    return blend(behind, blend(blend(DAY.cloudShade, half, smooth(.12, .26, billow)), DAY.cloudLit, smooth(.42, .53, billow)), a);
  };
  const blue = (d: readonly number[]): C => {
    const h = d[1], s = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2], sd = clamp(s);
    let c = blend(blend(DAY.horizon, DAY.horizonSun, clamp(s * .5 + .5) ** 3), DAY.zenith, Math.sqrt(clamp(h * 1.05 + .02)));
    const glow = sd ** 48 * .32 + sd ** 7 * .12; c = c.map((v, i) => v + DAY.disk[i] * glow) as C;
    c = blend(c, times(DAY.zenith, [.78, .93, 1.05]), smooth(.01, .23, h) * .72); c = times(c, blend([1, 1, 1], [.85, .91, 1.01], smooth(.01, .56, h)));
    if (h > -.02) { c = bank(c, d, 39, .046, 12.6); c = bank(c, d, 46, .107, 34.8); c = bank(c, d, 33, .151, 5.8); c = bank(c, d, 29, .264, 18.4); }
    return blend(blend(c, DAY.fog, 1 - smooth(-.1, .03, h)), blend(DAY.fog, AIR, .45), 1 - smooth(-.09, .015, h));
  };

  // ---- the ranges: the room's middle hills and its high divide. Its foothills are left out, for other zones stand there. ----
  const eye = 262, land = (x: number, z: number): number => {
    const o = Math.hypot(Math.max(Math.abs(x) - 250, 0), Math.max(Math.abs(z) - 250, 0)), a = Math.atan2(z, x), crest = (at: number, w: number): number => Math.max(0, 1 - Math.abs(o - at) / w);
    const middle = crest(386 + 78 * Math.sin(5 * a + .8), 170), range = crest(765 + 145 * Math.sin(3 * a - .6), 305), fold = ridged(x * .0022, z * .0022, 4, 611);
    const spill = a * 13 + .98 * Math.sin(a * 7 - .5) + .62 * Math.sin(a * 4 + 1.6), ph = (spill + o * .0029 + .43 * Math.sin(spill * 2 + o * .0041)) / Math.PI, across = ph - Math.floor(ph), cut = (Math.min(across / .36, (1 - across) / .64) - .92) * (18 * middle + 42 * range);
    const erosion = (cut - smooth(.38, .94, Math.sin(a + .12)) * (18 * middle + 26 * range)) * smooth(245, 465, o);
    return mix(140, 182 + erosion + fbm(x * .003, z * .003, 4, 601) * 59 + middle * (52 + fold * 111) + range * (146 + fold * 178), smooth(120, 330, o));
  };
  const FINE = 8, COLS = 1440, dist: number[] = []; for (let o = 130; o < 1300; o += o < 700 ? 9 : 14) dist.push(o);
  const at = (r: number, k: number): number => r * COLS + ((k + COLS) % COLS), P = new Float32Array(dist.length * COLS * 3);
  dist.forEach((o, r) => { for (let k = 0; k < COLS; k++) { const a = k / COLS * TURN, c = Math.cos(a), s = Math.sin(a), R = 250 / Math.max(Math.abs(c), Math.abs(s)) + o; P.set([c * R, land(c * R, s * R), s * R], at(r, k) * 3); } });
  const low = blend(DAY.fog, AIR, .45), haze = blend(DAY.fog, AIR, .9);
  const paint = (x: number, y: number, z: number, n: readonly number[]): C => {
    const o = Math.max(Math.abs(x), Math.abs(z)) - 250, far = smooth(130, 690, o), wash = N((.8 * x + .6 * z) * .009, (-.6 * x + .8 * z) * .021)[1], r3 = N((x + y * .58) * .063, (z + y * .81) * .063)[1];
    const l = Math.hypot(sun[0], .34, sun[2]), face = (n[0] * sun[0] + n[1] * .34 + n[2] * sun[2]) / l;
    let wood = blend([.026, .08, .077], [.067, .164, .112], smooth(-.24, .13, face)); wood = blend(wood, [.217, .29, .108], smooth(.05, .41, face + (wash - .5) * .16));
    let off = blend([.067, .128, .258], [.125, .204, .368], smooth(-.22, -.04, face)); off = blend(off, [.205, .282, .398], smooth(.18, .38, face + (wash - .5) * .05));
    const cx = x * .0013 + n[0] * .052, cz = z * .0013 + n[2] * .052, grove = N(cx, cz)[0] * .64 + N(cx * 3.4, cz * 3.4)[1] * .26 + r3 * .1, belt = smooth(.46, .55, grove - .14 * n[1] + .095);
    wood = times(wood, blend([1.3, 1.24, .93], [.57, .78, .92], belt)); off = times(off, blend([1.13, 1.12, 1.01], [.78, .89, 1], belt));
    const sx = .82 * x - .57 * z, sz = .57 * x + .82 * z, br = N(x * .0053, z * .0053)[1], st = N(sx * .0034 + .14 * br, y * .016 + sx * .0038 - sz * .0025 + .22 * br)[0];
    off = times(off, 1 + smooth(140, 455, o) * (.12 - .3 * smooth(.44, .56, st + .28 * (br - .5) - .12 * n[1]) + .13 * smooth(.56, .69, st) * (1 - smooth(.73, .82, st))));
    return blend(times(blend(wood, off, far), DAY.sky.map((v, i) => v * .76 + DAY.sun[i] * .43)), haze, .035 + .13 * far);
  };

  for (let i = 0; i < width; i++) {
    const a = ((i + .5) / width - .5) * TURN, c = Math.cos(a), s = Math.sin(a), hills = new Float32Array(height * 3), share = new Float32Array(height), k = ((a / TURN + 1) % 1) * COLS, k0 = Math.floor(k), kf = k - k0;
    // Rows run from the top down; hills fill from the bottom up. Their edge is found at FINE places across the column, and a texel takes the part of it they cover.
    const lowest = new Float32Array(FINE).fill(height); let last: number[] | null = null, before: number[][] | null = null;
    for (let r = 0; r < dist.length; r++) {
      const p = at(r, k0) * 3, q = at(r, k0 + 1) * 3, here = [0, 1, 2].map((m) => mix(P[p + m], P[q + m], kf));
      const e = P.subarray(at(r, k0 + 2) * 3), w = P.subarray(at(r, k0 - 1) * 3), f = P.subarray(at(Math.min(dist.length - 1, r + 1), k0) * 3), b = P.subarray(at(Math.max(0, r - 1), k0) * 3);
      const A = [e[0] - w[0], e[1] - w[1], e[2] - w[2]], B = [f[0] - b[0], f[1] - b[1], f[2] - b[2]]; let n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]; const len = Math.hypot(...n) * (n[1] < 0 ? -1 : 1); n = n.map((v) => v / len);
      const now = [...here, ...n], parts = last ? 8 : 1, fine = Array.from({ length: FINE }, (_, j) => { const f = kf + ((j + .5) / FINE - .5) * COLS / width; return [0, 1, 2].map((m) => mix(P[p + m], P[q + m], f)); });
      for (let t = 1; t <= parts; t++) {
        const v = last ? now.map((w2, m) => mix(last![m], w2, t / parts)) : now, sine = (v[1] - eye) / Math.hypot(v[0], v[1] - eye, v[2]); let colour: C | null = null;
        for (let j = 0; j < FINE; j++) {
          const e = fine[j], o = before?.[j] ?? e, g = t / parts, x = mix(o[0], e[0], g), y = mix(o[1], e[1], g) - eye, z = mix(o[2], e[2], g), edge = Math.max(0, (HIGH - y / Math.hypot(x, y, z)) / (HIGH - LOW) * height), foot = lowest[j]; if (edge >= foot) continue;
          colour ??= blend(low, paint(v[0], v[1], v[2], v.slice(3)), smooth(-.09, .015, sine));   // (from high up you see past the zone's edge, where other zones or only air stand)
          for (let y = Math.floor(edge); y < foot; y++) { const part = (Math.min(foot, y + 1) - Math.max(edge, y)) / FINE; share[y] += part; for (let m = 0; m < 3; m++) hills[y * 3 + m] += colour[m] * part; }
          lowest[j] = edge;
        }
      }
      last = now; before = fine;
    }
    for (let y = 0; y < height; y++) {
      const up = HIGH - (y + .5) / height * (HIGH - LOW), flat = Math.sqrt(1 - up * up), sky = share[y] < .999 ? blue([c * flat, up, s * flat]) : null, v = [0, 1, 2].map((m) => hills[y * 3 + m] + (sky ? sky[m] * (1 - share[y]) : 0));
      out.set([screen(v[0]), screen(v[1]), screen(v[2]), 255], (y * width + i) * 4);
    }
  }
  return asIs(pixels(out, width, height, { srgb: true, wrap: 'repeat', name: 'heavens' }));
}
