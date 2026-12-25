// The straw of a roof as a picture that repeats: the film's own number of straws, laid down the slope one over the other.
import type { Texture } from 'three';
import { paint } from '@engine2/sdk';
import { hex } from '../trailer/mesh.js';
import { noise } from '../trailer/noise.js';
import { rng } from '../trailer/rng.js';
import { STRAW_MOST } from '../shaders/index.ts';
import { smooth } from './land.ts';

/** Metres across, straws on a square metre, and how many rows of bundles there are down it. */
const SIDE = 1.6, PER_M2 = 170, ROWS = 2;
type C = readonly number[];
const own = hex(0x8a6e44) as C, over = (c: C): C => c.map((v, i) => v / own[i]), STRAW = over(hex(0xb08f56)), PALE = over(hex(0xd9bd80)), EVEN: C = [1, 1, 1];
const srgb = (v: number): number => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);

export function strawPicture(size: number): Texture {
  const r = rng('thatch') as (() => number) & { range(a: number, b: number): number }, at = new Float32Array(size * size * 3), px = size / SIDE, turn = (v: number): number => ((v % size) + size) % size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const k = 0.72 + 0.2 * noise((x / size) * 6, (y / size) * 6, 6); at.fill(k, (y * size + x) * 3, (y * size + x) * 3 + 3); }
  for (let i = 0, n = Math.round(PER_M2 * SIDE * SIDE); i < n; i++) {
    const x0 = r() * SIDE, y0 = r() * SIDE, length = r.range(0.22, 0.5), lean = r.range(-0.1, 0.1) + r.range(-0.12, 0.12), half = r.range(0.006, 0.014);
    const row = 0.86 + 0.16 * smooth(0.2, 0.9, ((y0 / SIDE) * ROWS + 0.12 * noise((x0 / SIDE) * 8, 3, 8)) % 1), k = r.range(0.72, 1.3) * row, col = r() < 0.16 ? PALE : r() < 0.2 ? EVEN.map((v) => v * 0.8) : STRAW;
    // A soft shadow to one side, then the straw: dark where it comes out, light at its tip.
    for (let y = Math.floor(y0 * px), to = Math.ceil((y0 + length) * px); y < to; y++) {
      const t = (y / px - y0) / length; if (t < 0 || t > 1) continue;
      const mid = x0 + lean * t * length, wide = half * (1 - 0.4 * t);
      for (let x = Math.floor((mid - wide) * px) - 1, last = Math.ceil((mid + wide + 0.012) * px) + 1; x <= last; x++) {
        const off = (x + 0.5) / px - mid, on = Math.min(1, Math.max(0, (wide - Math.abs(off)) * px + 0.5)), shade = off > 0 ? 0.3 * (1 - smooth(wide, wide + 0.012, off)) : 0, o = (turn(y) * size + turn(x)) * 3, light = k * (0.8 + 0.2 * t) * (1 - 0.18 * Math.abs(off) / wide);
        for (let c = 0; c < 3; c++) { const under = at[o + c] * (1 - shade); at[o + c] = under + (col[c] * light - under) * on; }
      }
    }
  }
  // Rows here run down the roof, and a picture's first row is at v = 1.
  return paint(size, size, (_u, _v, x, y) => { const o = ((size - 1 - y) * size + x) * 3; return [0, 1, 2].map((c) => srgb(at[o + c] / STRAW_MOST)) as [number, number, number]; }, { name: 'straw' });
}
