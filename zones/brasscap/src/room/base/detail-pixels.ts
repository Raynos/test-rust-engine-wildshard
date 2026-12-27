// Detail the ground and the rock read up close, made once in code as one
// tiling texture. Style A wants crisp shapes inside each facet, not soft
// noise, so the channels are hard-edged:
//   r  joints: 1 on the line between two blocks of rock (or two clods of earth)
//   g  the block's own tone, flat across it, 0..1
//   b  stones: scattered pebbles, each a flat disc; 0.5 is bare ground, above
//      it a pale stone, below it a dark one
//   a  grain: fine speckle
import { hash2 } from '../core/noise.ts';
export const SIZE = 512;
const CELLS = 16;

function hash(i: number, j: number, k: number): number {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function detailPixels() {
  const d = new Uint8Array(SIZE * SIZE * 4);
  const wrap = (i: number) => ((i % CELLS) + CELLS) % CELLS;
  // stones: a few to a cell, on a finer grid
  const SC = 32;
  const swrap = (i: number) => ((i % SC) + SC) % SC;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      // blocks: nearest and second-nearest feature points of a wrapped jittered grid
      const u = (x / SIZE) * CELLS;
      const v = (y / SIZE) * CELLS;
      const ci = Math.floor(u);
      const cj = Math.floor(v);
      let f1 = 9;
      let f2 = 9;
      let tone = 0;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const wi = wrap(ci + a);
          const wj = wrap(cj + b);
          const px = ci + a + 0.15 + 0.7 * hash(wi, wj, 1);
          const py = cj + b + 0.15 + 0.7 * hash(wi, wj, 2);
          const dist = Math.hypot(px - u, py - v);
          if (dist < f1) {
            f2 = f1;
            f1 = dist;
            tone = hash(wi, wj, 3);
          } else if (dist < f2) f2 = dist;
        }
      }
      const edge = f2 - f1; // 0 on a joint
      const joint = 1 - Math.min(1, Math.max(0, (edge - 0.015) / 0.05));
      // stones
      const su = (x / SIZE) * SC;
      const sv = (y / SIZE) * SC;
      const si = Math.floor(su);
      const sj = Math.floor(sv);
      let stone = 0.5;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const wi = swrap(si + a);
          const wj = swrap(sj + b);
          if (hash(wi, wj, 4) > 0.42) continue; // most cells are bare
          const px = si + a + hash(wi, wj, 5);
          const py = sj + b + hash(wi, wj, 6);
          const r = 0.1 + 0.26 * hash(wi, wj, 7) ** 2;
          // a little squashed and turned, so they are not coins
          const ang = hash(wi, wj, 8) * Math.PI;
          const dx = (px - su) * Math.cos(ang) + (py - sv) * Math.sin(ang);
          const dy = (-(px - su) * Math.sin(ang) + (py - sv) * Math.cos(ang)) * 1.5;
          if (dx * dx + dy * dy < r * r) stone = hash(wi, wj, 9) > 0.45 ? 0.62 + 0.38 * hash(wi, wj, 10) : 0.38 * hash(wi, wj, 10);
        }
      }
      const o = (y * SIZE + x) * 4;
      d[o] = Math.round(joint * 255);
      d[o + 1] = Math.round(tone * 255);
      d[o + 2] = Math.round(stone * 255);
      d[o + 3] = Math.round(hash(x, y, 11) * 255);
    }
  }
  return d;
}

// Cloud, for the sky. Three tiling fields, each stretched to the full range:
//   r  billow: soft-edged masses, five octaves
//   g  wisp: ridged, the torn fibres of high cloud
//   b  a second billow, unrelated to the first, for warping and breaking up
export const CSIZE = 512;
export function cloudPixels() {
  const val = (x: number, y: number, cells: number, seed: number): number => {
    const u = x * cells;
    const v = y * cells;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fx = u - i;
    const fy = v - j;
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const w = (a: number) => ((a % cells) + cells) % cells;
    const a = hash(w(i), w(j), seed);
    const b = hash(w(i + 1), w(j), seed);
    const c = hash(w(i), w(j + 1), seed);
    const e = hash(w(i + 1), w(j + 1), seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy;
  };
  const f = [new Float32Array(CSIZE * CSIZE), new Float32Array(CSIZE * CSIZE), new Float32Array(CSIZE * CSIZE)];
  for (let y = 0; y < CSIZE; y++) {
    for (let x = 0; x < CSIZE; x++) {
      const u = x / CSIZE;
      const v = y / CSIZE;
      let r = 0;
      let g = 0;
      let b = 0;
      let amp = 0.5;
      for (let o = 0; o < 6; o++) {
        const cells = 4 << o;
        r += amp * val(u, v, cells, 20 + o);
        g += amp * (1 - Math.abs(val(u, v, cells, 40 + o) * 2 - 1));
        b += amp * val(u, v, cells, 60 + o);
        amp *= 0.5;
      }
      const k = y * CSIZE + x;
      f[0][k] = r;
      f[1][k] = g;
      f[2][k] = b;
    }
  }
  const d = new Uint8Array(CSIZE * CSIZE * 4);
  f.forEach((ch, c) => {
    let lo = 9;
    let hi = -9;
    for (let k = 0; k < ch.length; k++) {
      if (ch[k]! < lo) lo = ch[k]!;
      if (ch[k]! > hi) hi = ch[k]!;
    }
    for (let k = 0; k < ch.length; k++) d[k * 4 + c] = Math.round(((ch[k]! - lo) / (hi - lo)) * 255);
  });
  for (let k = 0; k < CSIZE * CSIZE; k++) d[k * 4 + 3] = 255;
  return d;
}

function tileNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number) => hash2(((a % period) + period) % period + seed * 131, ((b % period) + period) % period - seed * 57);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function tileFbm(x: number, y: number, period: number, oct: number, seed: number): number {
  let s = 0;
  let a = 0.5;
  let n = 0;
  let p = period;
  for (let i = 0; i < oct; i++) {
    s += a * tileNoise((x * p) / period, (y * p) / period, p, seed + i);
    n += a;
    a *= 0.5;
    p *= 2;
  }
  return s / n;
}

export function noisePixels() {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const o = (y * S + x) * 4;
      const u = x / S;
      const v = y / S;
      data[o] = Math.round(tileFbm(u * 4, v * 4, 4, 5, 1) * 255);
      data[o + 1] = Math.round(tileFbm(u * 16, v * 16, 16, 4, 2) * 255);
      data[o + 2] = Math.round(tileFbm(u * 64, v * 64, 64, 2, 3) * 255);
      data[o + 3] = Math.round(hash2(x + 911, y - 373) * 255);
    }
  }
  return data;
}
