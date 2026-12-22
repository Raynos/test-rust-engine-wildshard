// Paints a zone's pictures from its seed. They all tile. Each one mixes a few layers that no other picture has.
import { sat, type RGB, type Rng } from './core.ts';

export interface Picture { data: Uint8Array; size: number; kind: string }
type Kind = 'grit' | 'planks' | 'bricks' | 'cobbles' | 'strata' | 'weave' | 'ornament' | 'mural' | 'bark' | 'leaves' | 'plates' | 'cracks';
export const KINDS: Record<string, readonly Kind[]> = {
  ground: ['grit', 'cobbles', 'cracks'], cliff: ['strata', 'cracks', 'grit'], rock: ['cracks', 'strata', 'grit'], bark: ['bark', 'cracks'], leaf: ['leaves', 'grit'],
  wall: ['bricks', 'planks', 'mural', 'ornament', 'cracks', 'plates'], roof: ['ornament', 'planks', 'grit', 'plates'], deck: ['planks', 'cobbles', 'bricks', 'plates'],
  metal: ['plates', 'cracks', 'grit'], cloth: ['weave', 'ornament', 'mural'], crystal: ['cracks', 'grit'],
};

const T = 256;
/** Smooth tiling noise as a table of bytes, so that a pixel costs a few lookups. */
function table(r: Rng, base: number, octaves: number): Uint8Array {
  const out = new Float32Array(T * T);
  let amp = 1, total = 0;
  for (let o = 0, n = base; o < octaves; o++, n *= 2, amp *= 0.55) {
    const v = Float32Array.from({ length: n * n }, () => r.next()); total += amp;
    for (let y = 0; y < T; y++) {
      const fy = (y * n) / T, j = Math.floor(fy), q = fy - j, t = q * q * (3 - 2 * q), a = (j % n) * n, b = ((j + 1) % n) * n;
      for (let x = 0; x < T; x++) {
        const fx = (x * n) / T, i = Math.floor(fx), p = fx - i, s = p * p * (3 - 2 * p), i1 = (i + 1) % n;
        out[y * T + x] += amp * ((v[a + i] * (1 - s) + v[a + i1] * s) * (1 - t) + (v[b + i] * (1 - s) + v[b + i1] * s) * t);
      }
    }
  }
  return Uint8Array.from(out, (v) => Math.min(255, (v / total) * 256));
}

export class Painter {
  readonly #soft: Uint8Array[]; readonly #r: Rng; #count = 0;
  constructor(r: Rng) { this.#r = r; this.#soft = [table(r, 4, 5), table(r, 9, 4), table(r, 32, 3)]; }

  paint(role: string, size: number, tint: readonly RGB[]): Picture {
    const r = this.#r.fork(`picture ${this.#count++}`), kind = r.pick(KINDS[role] ?? ['grit']), data = new Uint8Array(size * size * 4), k = T / size, [A, B, C] = r.shuffle(this.#soft);
    const ax = r.int(0, 255), ay = r.int(0, 255), bx = r.int(0, 255), by = r.int(0, 255), fine = r.int(2, 5), warp = r.range(4, 26);
    /** A table at a pixel. Whole steps keep the tiling. */
    const at = (t: Uint8Array, x: number, y: number): number => t[((y & 255) << 8) | (x & 255)] / 255;
    const flat = (t: Uint8Array, x: number, y: number): number => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = at(t, i, j), b = at(t, i + 1, j), c = at(t, i, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + at(t, i + 1, j + 1)) * u * v; };
    const main = r.pick(tint), other = r.pick(tint), third = r.pick(tint), n = r.int(3, 9), m = r.int(5, 16), lean = r.pick([0, 0.5, 0.33]), petals = r.int(3, 9), rings = r.range(2, 7), edge = r.range(0.03, 0.09), found = { d: 0, edge: 0, id: 0 }, mix = r.range(0.2, 0.7), ids = Float32Array.from({ length: 1024 }, () => r.next());
    // the scattered points repeat every n cells, because the place is wrapped before it is asked for
    const px = Float32Array.from({ length: n * n }, () => r.range(0.15, 0.85)), py = Float32Array.from({ length: n * n }, () => r.range(0.15, 0.85));
    const scattered = (u: number, v: number): void => {
      const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y); let d1 = 9, d2 = 9;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = ((j + b + n) % n) * n + ((i + a + n) % n), dx = i + a + px[q] - x, dy = j + b + py[q] - y, d = Math.sqrt(dx * dx + dy * dy); if (d < d1) { d2 = d1; d1 = d; found.id = ids[q]; } else if (d < d2) d2 = d; }
      found.d = d1; found.edge = d2 - d1;
    };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const X = x * k, Y = y * k, a = flat(A, X + ax, Y + ay), g = at(B, x * fine + bx, y * fine + by), w = flat(C, X + by, Y + ax) - 0.5, u = x / size, v = y / size;
      let light = 0.8, share = 0, gap = 0;       // how bright, how much of the second colour, how deep in a joint
      switch (kind) {
        case 'grit': light = 0.62 + a * 0.45; share = sat((a - 0.55) * 4) * mix; break;
        case 'planks': { const row = Math.floor(v * m), f = v * m - row, cut = (u + ids[row]) % 1, id = ids[(row * 7 + (cut > 0.5 ? 1 : 0)) & 1023]; gap = sat((Math.abs(f - 0.5) - 0.44) * 18) + sat((edge * 0.2 - Math.abs(cut - 0.5)) * 200); light = 0.6 + id * 0.3 + (flat(A, X * 1 + ax, Y * 6 + ay) - 0.5) * 0.4; share = id > 0.7 ? mix : 0; break; }
        case 'bricks': { const row = Math.floor(v * m * 2), q = u * m + (row & 1) * lean, col = Math.floor(q), fx = q - col, fy = v * m * 2 - row, id = ids[(row * 31 + (col % m)) & 1023]; gap = Math.max(sat((Math.abs(fx - 0.5) - 0.46) * 25), sat((Math.abs(fy - 0.5) - 0.42) * 14)); light = 0.62 + id * 0.35 + (a - 0.5) * 0.2; share = id > 0.8 ? mix : id * 0.2; break; }
        case 'cobbles': scattered(u + w * 0.03, v + w * 0.03); gap = sat(1 - found.edge * 7); light = 0.6 + found.id * 0.35 + (1 - found.d) * 0.12; share = found.id > 0.7 ? mix : 0; break;
        case 'cracks': scattered(u + w * 0.12, v + (a - 0.5) * 0.12); gap = sat(1 - found.edge * 14) * 0.8; light = 0.7 + a * 0.3; share = found.id * mix; break;
        case 'strata': { const q = v * m + w * 3 + (a - 0.5) * 2, f = q - Math.floor(q), id = ids[((Math.floor(q) % m) + m) % m]; light = 0.58 + id * 0.4 + f * 0.08; share = id * mix; break; }
        case 'weave': { const p = u * m * 4, q = v * m * 4, over = (Math.floor(p) + Math.floor(q)) & 1, f = over ? p % 1 : q % 1; light = 0.65 + Math.sin(f * 3.14159) * 0.3; share = ids[Math.floor(over ? v * m : u * m)] > 0.55 ? 1 : 0; break; }
        case 'ornament': { const p = (u * n) % 1 - 0.5, q = (v * n) % 1 - 0.5, d = Math.sqrt(p * p + q * q), t = Math.atan2(q, p), s = Math.sin(t * petals + Math.floor(d * rings * 2) * 1.57) * 0.11 + 0.3; share = d < s ? (d < s * 0.45 ? 0.25 : 1) : 0; gap = Math.abs(d - s) < edge * 0.5 ? 0.5 : 0; light = 0.8 + a * 0.2; break; }
        case 'mural': { const p = flat(A, X + ax + w * warp * 4, Y + ay + w * warp * 4), q = Math.floor(p * n) / n; share = q > 0.62 ? 1 : q > 0.42 ? 0.4 : 0; light = 0.68 + q * 0.4; gap = p * n - Math.floor(p * n) < edge ? 0.35 : 0; break; }
        case 'bark': { const p = flat(A, X * 3 + ax + w * warp, Y + ay); gap = sat(0.42 - p) * 1.5; light = 0.55 + p * 0.5; share = a * mix * 0.6; break; }
        case 'leaves': scattered(u + w * 0.05, v + w * 0.05); light = 0.55 + found.id * 0.4 + found.edge * 0.15; share = found.id > 0.6 ? mix : 0; gap = sat(0.12 - found.edge) * 3; break;
        case 'plates': { const col = Math.floor(u * n), row = Math.floor(v * n), fx = u * n - col, fy = v * n - row, id = ids[(row * 13 + col) & 1023], bx1 = Math.min(fx, 1 - fx), by1 = Math.min(fy, 1 - fy); gap = Math.min(bx1, by1) < edge * 0.4 ? 0.7 : 0; const rx = bx1 - 0.1, ry = by1 - 0.1; light = 0.7 + id * 0.25 + (rx * rx + ry * ry < 0.0008 ? 0.2 : 0) + (a - 0.5) * 0.15; share = id > 0.8 ? mix : 0; break; }
      }
      light = (light + (g - 0.5) * 0.14) * (1 - gap * 0.55);
      const o = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) { const q = main[c] + ((g > 0.93 ? third[c] : other[c]) - main[c]) * share; data[o + c] = Math.max(0, Math.min(255, Math.sqrt(Math.max(0, q)) * light * 255)); }
      data[o + 3] = 255;
    }
    return { data, size, kind };
  }
}

/** Colours for a role's pictures: pale versions, since the shape's own colour shows through. */
export const tints = (list: readonly RGB[]): RGB[] => list.map(([r, g, b]) => { const top = Math.max(r, g, b, 0.05), k = 0.62 / top; return [0.25 + r * k * 0.75, 0.25 + g * k * 0.75, 0.25 + b * k * 0.75] as RGB; });
